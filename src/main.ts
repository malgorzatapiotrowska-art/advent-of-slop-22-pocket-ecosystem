import '@fontsource/averia-serif-libre/latin-400.css';
import './style.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { biomeAt, nameAt } from './biomes';
import { film, lens, smoothing } from './glsl';
import { MATTER, type Pools, type Sim } from './sim';
import { Sound } from './sound';
import { DROP, ROOM, SHRINK, World } from './world';

const app = document.querySelector<HTMLElement>('#app');
if (app === null) throw new Error('Missing #app in index.html');

const pools: [keyof Pools, string, string][] = [['soil', 'soil', '#b98a5e'], ['plants', 'plants', '#9fce5b'], ['animals', 'animals', '#ffb84d'], ['remains', 'remains', '#e56b5d'], ['mycelium', 'mycelium', '#fff3dc']];
app.innerHTML = `
  <header class="where"><h1></h1><p></p></header>
  <div class="loop" role="img" aria-label="The loop: soil feeds plants, plants feed animals, their remains feed the mycelium, and the mycelium feeds the soil. The total never changes.">
    <svg viewBox="0 0 200 176"><defs><marker id="tip" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0 6 3 0 6z" fill="#fff8ea"/></marker></defs>
    <g class="ring"></g><text x="100" y="86" text-anchor="middle" style="font-size:17px">1000</text><text x="100" y="101" text-anchor="middle">always</text></svg>
  </div>
  <p class="hint" aria-live="polite"></p>
  <div class="tools"><button class="up" type="button">Climb out</button><button class="dive" type="button">Fall in</button><button class="drift" type="button">Hold still</button><button class="sound" type="button">Sound on</button></div>`;
const find = <T extends Element>(what: string): T => app.querySelector<T>(what)!;
const title = find('h1'), depthLine = find('.where p'), hint = find<HTMLElement>('.hint'), ring = find<SVGGElement>('.ring');

// The loop, drawn as one ring. Each arc is as long as its share of the matter.
const svg = (name: string, more: Record<string, string>): SVGElement => {
  const made = document.createElementNS('http://www.w3.org/2000/svg', name);
  for (const [key, value] of Object.entries(more)) made.setAttribute(key, value);
  ring.append(made);
  return made;
};
const arcs = pools.map(([, label, stroke]) => {
  const arc = svg('path', { fill: 'none', stroke, 'stroke-width': '7', 'marker-end': 'url(#tip)' }), text = svg('text', { 'text-anchor': 'middle' }), number = svg('text', { 'text-anchor': 'middle', class: 'number' });
  text.textContent = label;
  return { arc, text, number };
});
const drawLoop = (now: Pools): void => {
  let from = -Math.PI * 0.78;
  const spot = (a: number, r: number): string => `${(100 + Math.cos(a) * r).toFixed(1)} ${(88 + Math.sin(a) * r).toFixed(1)}`;
  pools.forEach(([key], i) => {
    const { arc, text, number } = arcs[i]!, share = 0.055 + (now[key] / MATTER) * 0.725, to = from + share * Math.PI * 2, middle = (from + to) / 2;
    arc.setAttribute('d', `M${spot(from + 0.06, 46)}A46 46 0 ${share > 0.5 ? 1 : 0} 1 ${spot(to - 0.09, 46)}`);
    const side = Math.cos(middle), x = 100 + side * 60, y = 88 + Math.sin(middle) * 66;
    for (const word of [text, number]) word.setAttribute('text-anchor', side > 0.35 ? 'start' : side < -0.35 ? 'end' : 'middle');
    text.setAttribute('x', x.toFixed(1)); text.setAttribute('y', y.toFixed(1));
    number.setAttribute('x', x.toFixed(1)); number.setAttribute('y', (y + 11).toFixed(1));
    number.textContent = String(Math.round(now[key]));
    from = to;
  });
};

const start = (): void => {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const light = matchMedia('(pointer: coarse)').matches || innerWidth < 700;
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'A floating island of moss and mushrooms. From the tallest one hangs a dewdrop with another such world inside. Use the up and down arrows to climb out or fall in.');
  app.prepend(canvas);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, 1, 100), pixel = { value: 1 };
  const worlds = [0, 1, 2, 3].map(() => new World(scene, pixel, light)), sims = new Map<number, Sim>(), left = new Map<number, number>();

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType) });
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }));
  const focus = new ShaderPass(lens), even = new ShaderPass(smoothing), last = new ShaderPass(film), look = focus.uniforms as Record<string, THREE.IUniform>, print = last.uniforms as Record<string, THREE.IUniform>;
  look.tScene!.value = target.texture;
  look.tDepth!.value = target.depthTexture;
  composer.addPass(focus);
  const evenLook = even.uniforms as Record<string, THREE.IUniform>;
  evenLook.tDepth!.value = target.depthTexture;
  for (const name of ['uNear', 'uFar', 'uFocus', 'uPower', 'uAspect']) evenLook[name] = look[name]!;
  even.material.uniforms = evenLook;
  composer.addPass(even);
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.32, 0.7, 0.95));
  composer.addPass(last);

  // The one point that stays where it is when a world is replaced by the world in its drop. The camera falls towards it.
  const still = DROP.clone().divideScalar(1 - SHRINK);
  let ratio = Math.min(devicePixelRatio, light ? 1.5 : 1.75), far = 25, aside = new THREE.Vector3();
  const fit = (): void => {
    const w = innerWidth, h = innerHeight, aspect = w / h;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    target.setSize(Math.round(w * ratio), Math.round(h * ratio));
    composer.setPixelRatio(ratio);
    composer.setSize(w, h);
    camera.aspect = aspect;
    camera.fov = aspect < 0.8 ? 58 : aspect < 1.3 ? 48 : 42;
    far = aspect < 0.8 ? 27 : 25;
    aside = aspect < 0.8 ? new THREE.Vector3(-1.5, -1.5, 0) : new THREE.Vector3(-1.9, -1.75, 0);
    look.uAspect!.value = aspect;
    pixel.value = (ratio * h) / 60 * (42 / camera.fov);
  };
  fit();
  addEventListener('resize', fit);

  let depth = 0.06, speed = 0, goal: number | null = null, drifting = !calm, yaw = -0.28, pitch = 0.27, wantYaw = yaw, wantPitch = pitch, time = 0, fade = 0, inside = NaN, hinted = false;
  const mod = (x: number): number => x - Math.floor(x);
  const scaleAt = (level: number, base: number): number => SHRINK ** (level - base);
  const originAt = (level: number, base: number): THREE.Vector3 => still.clone().multiplyScalar(1 - scaleAt(level, base));
  const at = (level: number): World | undefined => worlds.find((world) => world.level === level);

  const prepare = (level: number): void => {
    const need = [level - 1, level, level + 1, level + 2];
    const spare = worlds.filter((world) => !need.includes(world.level));
    for (const wanted of need) {
      if (at(wanted)) continue;
      const world = spare.pop()!;
      if (!Number.isNaN(world.level)) left.set(world.level, time);
      world.become(wanted, sims);
      // Life went on while nobody looked.
      for (let gone = Math.min(90, time - (left.get(wanted) ?? time)); gone > 0; gone -= 0.25) world.sim.step(0.25);
      world.sim.happened = [];
      world.update(0);
    }
    for (const wanted of need) { const outer = at(wanted - 1); at(wanted)!.hangIn(biomeAt(wanted - 1), (outer ?? at(wanted)!).own.uSun!.value as THREE.Vector3); }
    // Remember the worlds nearby; the others will grow again from their seed.
    for (const key of sims.keys()) if (Math.abs(key - level) > 24) { sims.delete(key); left.delete(key); }
  };

  const sound = new Sound();
  let hintTimer = 0;
  const tell = (text: string, seconds: number): void => {
    hint.textContent = text;
    hint.classList.add('on');
    clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => hint.classList.remove('on'), seconds * 1000);
  };
  const driftButton = find<HTMLButtonElement>('.drift'), soundButton = find<HTMLButtonElement>('.sound');
  const drift = (on: boolean): void => { drifting = on; driftButton.textContent = on ? 'Hold still' : 'Drift'; };
  drift(drifting);
  const go = (way: number): void => {
    sound.start();
    // The island of the next world stands fully in view a little after its drop is entered.
    const here = (goal ?? depth) - 0.06;
    goal = (way > 0 ? Math.floor(here + 0.02) + 1 : Math.ceil(here - 0.02) - 1) + 0.06;
  };
  driftButton.addEventListener('click', () => { drift(!drifting); goal = null; speed = 0; });
  find('.up').addEventListener('click', () => go(-1));
  find('.dive').addEventListener('click', () => go(1));
  soundButton.addEventListener('click', () => { sound.turn(!sound.on); sound.start(); soundButton.textContent = sound.on ? 'Sound on' : 'Sound off'; });

  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    goal = null;
    hinted = true;
    speed = THREE.MathUtils.clamp(speed - event.deltaY * (event.deltaMode === 1 ? 16 : 1) * (event.ctrlKey ? 0.006 : 0.0011), -0.9, 0.9);
  }, { passive: false });
  addEventListener('keydown', (event) => {
    if (event.target instanceof HTMLButtonElement) return;
    if (event.key === 'ArrowDown' || event.key === 'Enter') go(1);
    else if (event.key === 'ArrowUp' || event.key === 'Escape') go(-1);
    else if (event.key === 'ArrowLeft') wantYaw -= 0.25;
    else if (event.key === 'ArrowRight') wantYaw += 0.25;
    else if (event.key === ' ') drift(!drifting);
    else return;
    event.preventDefault();
  });

  const fingers = new Map<number, { x: number; y: number }>(), ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  let moved = 0, spread = 0;
  const rayIn = (world: World, event: { clientX: number; clientY: number }): THREE.Ray => {
    mouse.set((event.clientX / innerWidth) * 2 - 1, 1 - (event.clientY / innerHeight) * 2);
    ray.setFromCamera(mouse, camera);
    return ray.ray.clone().applyMatrix4(world.group.matrixWorld.clone().invert());
  };
  const here = (): World => at(inside) ?? worlds[0]!;
  const tap = (event: PointerEvent): void => {
    sound.start();
    const world = here(), hit = world.touch(rayIn(world, event)), pan = THREE.MathUtils.clamp(mouse.x, -1, 1), { sim } = world;
    if (hit.what === 'drop') { go(1); sound.pluck(0, 2, 0.2, pan); }
    else if (hit.what === 'hero') { world.heroPuff = 0; sound.pluck(0, 0, 0.35, pan); }
    else if (hit.what === 'fruit') { sim.fruits[hit.index]!.puff = 0; sound.pluck(hit.index, 1, 0.25, pan); }
    else if (hit.what === 'beast') { sim.snails[hit.index]!.hide = 4; sound.pluck(hit.index, 2, 0.15, pan); }
    else if (hit.what === 'ground') {
      (world.own.uRing!.value as THREE.Vector4).set(hit.at.x, hit.at.z, 0, 0);
      sim.water(hit.at.x, hit.at.z);
      sound.pluck(Math.round(hit.at.x), 1, 0.22, pan);
    }
  };
  canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture(event.pointerId);
    fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (fingers.size === 1) moved = 0; else { moved = 99; spread = 0; }
  });
  canvas.addEventListener('pointermove', (event) => {
    const finger = fingers.get(event.pointerId);
    if (!finger) { if (event.pointerType === 'mouse') { const { what } = here().touch(rayIn(here(), event)); canvas.classList.toggle('over', what !== 'none' && what !== 'ground'); } return; }
    const dx = event.clientX - finger.x, dy = event.clientY - finger.y;
    finger.x = event.clientX; finger.y = event.clientY;
    moved += Math.abs(dx) + Math.abs(dy);
    if (fingers.size === 1) {
      if (moved < 8) return;
      wantYaw -= (dx / innerHeight) * 3.2;
      wantPitch = THREE.MathUtils.clamp(wantPitch + (dy / innerHeight) * 2.2, -0.45, 1.05);
    } else {
      const [a, b] = [...fingers.values()] as [{ x: number; y: number }, { x: number; y: number }], now = Math.hypot(a.x - b.x, a.y - b.y);
      if (spread > 0) { goal = null; hinted = true; const change = Math.log(now / spread) / -Math.log(SHRINK); depth += change; speed = change * 18; }
      spread = now;
    }
  });
  const lift = (event: PointerEvent): void => {
    const was = fingers.delete(event.pointerId);
    spread = 0;
    if (was && fingers.size === 0 && moved < 8 && event.type === 'pointerup') tap(event);
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);

  const eye = new THREE.Vector3(), aim = new THREE.Vector3(), way = new THREE.Vector3();
  let base = NaN, before = performance.now(), slow = 0, frames = 0, loopAt = 0, turn = 0;
  const frame = (now: number): void => {
    const real = (now - before) / 1000, dt = Math.min(real, 0.05);
    before = now;
    time += dt;
    const ease = (rate: number): number => 1 - Math.exp(-dt * rate);

    // Fall. Slower while a whole island is in view, faster on the way to its drop.
    const part = mod(depth);
    if (goal !== null) {
      const gap = goal - depth;
      speed += (THREE.MathUtils.clamp(gap * 1.6, -0.34, 0.34) - speed) * ease(3);
      if (Math.abs(gap) < 0.002) { goal = null; speed = 0; }
    } else {
      const cruise = drifting && fingers.size === 0 ? 0.010 + 0.030 * THREE.MathUtils.smoothstep(part, 0.22, 0.5) * (1 - THREE.MathUtils.smoothstep(part, 0.86, 1)) : 0;
      speed += (cruise - speed) * ease(1.5);
    }
    depth += speed * dt;
    if (drifting && fingers.size === 0) wantYaw += dt * 0.022;
    yaw += (wantYaw - yaw) * ease(6);
    pitch += (wantPitch - pitch) * ease(6);

    const level = Math.floor(depth);
    if (level !== base) { base = level; prepare(level); }
    const small = SHRINK ** (depth - level), away = far * small;
    way.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    eye.copy(way).multiplyScalar(away).add(still);
    aim.set(aside.x * Math.cos(yaw), aside.y, -aside.x * Math.sin(yaw)).multiplyScalar(small).add(still);

    // While the camera is still outside a drop, the world around it shows behind.
    const outside = eye.distanceTo(originAt(level, level)) > ROOM * 0.98;
    const looking = Math.floor(depth + 0.1);
    if (looking !== inside) {
      inside = looking;
      title.textContent = nameAt(inside);
      depthLine.textContent = inside === 0 ? 'The world you started in' : `${Math.abs(inside)} ${Math.abs(inside) === 1 ? 'world' : 'worlds'} further ${inside > 0 ? 'in' : 'out'}`;
      loopAt = 0;
    }

    turn++;
    for (const world of worlds) {
      const gap = world.level - level, shown = gap >= 0 ? gap < 2 || small < 0.3 : outside;
      world.group.visible = shown;
      if (!shown) continue;
      if (gap < 2) {
        world.sim.step(dt);
        if (world.level === inside) {
          const event = world.sim.happened.pop();
          if (event && Math.random() < 0.5) sound.pluck(Math.floor(Math.random() * 5), event === 'death' ? 0 : event === 'fruit' ? 1 : 2, event === 'death' ? 0.13 : 0.05, Math.random() - 0.5);
        }
        world.sim.happened.length = 0;
      }
      world.update(dt);
      if (gap === 0 || gap === 1 && (turn % 3 === 0 || small < 0.15)) world.castShadow(renderer, scene);
    }
    for (const world of worlds) {
      const s = scaleAt(world.level, level), o = originAt(world.level, level);
      world.group.position.copy(o);
      world.group.scale.setScalar(s);
      world.group.updateMatrixWorld(true);
      (world.own.uEye!.value as THREE.Vector3).copy(eye).sub(o).divideScalar(s);
    }

    camera.position.copy(eye);
    camera.lookAt(aim);
    camera.near = away * 0.035;
    camera.far = outside ? 5200 : Math.max(75, away * 4);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    look.uNear!.value = camera.near;
    look.uFar!.value = camera.far;
    look.uFocus!.value = away * 0.985;
    look.uPower!.value = 0.75 + 0.9 * THREE.MathUtils.smoothstep(part, 0.1, 0.45) * (1 - THREE.MathUtils.smoothstep(part, 0.8, 1));
    print.uClock!.value = time;
    fade = Math.min(1, fade + dt / 1.6);
    print.uFade!.value = fade;
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    composer.render();

    sound.fall(depth);
    loopAt -= dt;
    if (loopAt <= 0) { loopAt = 0.5; drawLoop(here().sim.pools()); }
    if (!hinted && time > 2.2) { hinted = true; tell(matchMedia('(pointer: coarse)').matches ? 'Pinch to fall into the dewdrop' : 'Scroll to fall into the dewdrop', 9); }

    if (real < 0.25 && ++frames > 50) {
      slow = Math.max(0, slow + (real > 0.026 ? 1 : -0.5));
      if (slow > 45 && ratio > 0.7) { ratio = Math.max(0.7, ratio * 0.82); slow = 0; frames = 0; fit(); }
    }
  };
  const asked = new URLSearchParams(location.search).get('depth');
  if (asked !== null && Number.isFinite(Number(asked))) depth = Number(asked);
  renderer.setAnimationLoop(frame);
};

try {
  start();
} catch (error) {
  console.error(error);
  const sorry = document.createElement('p');
  sorry.className = 'sorry';
  sorry.textContent = 'These worlds need WebGL, and this browser has it switched off. Try another browser, or turn on hardware acceleration.';
  app.append(sorry);
}
