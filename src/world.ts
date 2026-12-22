import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type Biome, biomeAt, random } from './biomes';
import {
  beastFragment, beastVertex, dropFragment, groundFragment, mossFragment, mossVertex, mushroomFragment, mushroomVertex, plainVertex, plantFragment, plantVertex, puffVertex,
  skyFragment, sporeFragment, sporeVertex, threadFragment, threadVertex,
} from './glsl';
import { BEETLES, BODIES, FRUITS, PLANTS, Sim, SNAILS } from './sim';

// Every world has the same measure: a drop of radius ROOM with an island in it, and at DROP, under the rim of the
// tallest mushroom, a drop SHRINK times smaller that holds the next world.
export const SHRINK = 1 / 30, ROOM = 21;
export const DROP = new THREE.Vector3(2.0, 4.5, 4.1);
export const DROP_SIZE = ROOM * SHRINK;
const FOOT = { x: 0.4, z: -0.2 }, CAP = Math.hypot(DROP.x - FOOT.x, DROP.z - FOOT.z), RIM = 6.35;
const TAU = Math.PI * 2;
const color = (hex: string, power = 1): THREE.Vector3 => new THREE.Vector3(...new THREE.Color(hex).toArray()).multiplyScalar(power);

const grid = (nu: number, nv: number, at: (u: number, v: number) => [number, number, number], extra: Record<string, number> = {}): THREE.BufferGeometry => {
  const position: number[] = [], uv: number[] = [], index: number[] = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    position.push(...at(i / nu, j / nv));
    uv.push(i / nu, j / nv);
    if (i < nu && j < nv) { const a = j * (nu + 1) + i, b = a + nu + 1; index.push(a, b, a + 1, b, b + 1, a + 1); }
  }
  const made = new THREE.BufferGeometry();
  made.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  made.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  for (const [name, value] of Object.entries(extra)) made.setAttribute(name, new THREE.Float32BufferAttribute(new Array<number>(position.length / 3).fill(value), 1));
  made.setIndex(index);
  made.computeVertexNormals();
  return made;
};
const ball = (x: number, y: number, z: number, rx: number, ry: number, rz: number, part: number, n = 16): THREE.BufferGeometry =>
  grid(n, Math.ceil(n * 0.6), (u, v) => { const a = u * TAU, b = v * Math.PI; return [x + Math.cos(a) * Math.sin(b) * rx, y + Math.cos(b) * ry, z + Math.sin(a) * Math.sin(b) * rz]; }, { part });
const tube = (points: THREE.Vector3[], r: number, part: number): THREE.BufferGeometry => {
  const made = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 8, r, 5);
  made.setAttribute('part', new THREE.Float32BufferAttribute(new Array<number>(made.getAttribute('position').count).fill(part), 1));
  return made;
};
const v3 = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);

// Shapes used by every world.
const mushroomShape = (around: number, fine: number): THREE.BufferGeometry => mergeGeometries([
  grid(Math.ceil(around / 3), fine, (u, v) => [u, v, 0]), grid(around, fine, (u, v) => [u, v, 1]), grid(around, fine, (u, v) => [u, v, 2]),
]);
const leafShape = mergeGeometries(Array.from({ length: 8 }, (_, k) => grid(2, 9, (u, v) => [u * 2 - 1, v, k / 8])));
const snailShape = mergeGeometries([
  grid(12, 18, (u, v) => {
    const a = u * TAU, w = Math.sin(Math.PI * v ** 0.75) ** 0.6, z = -0.75 + v * 1.65, lift = Math.max(0, v - 0.72) ** 1.3 * 1.5;
    return [Math.cos(a) * w * 0.22, 0.10 + Math.max(-0.07, Math.sin(a) * w * 0.17) + lift, z];
  }, { part: 0 }),
  grid(12, 74, (u, v) => {
    const a = u * TAU, turn = v * TAU * 2.7, k = Math.exp(-(1 - v) * 2.5), R = 0.33 * k, r = 0.27 * k + 0.004;
    return [(1 - v) * 0.18 * (1 - v) + Math.sin(a) * r * 0.92, 0.53 + Math.cos(turn - 2.1) * (R + Math.cos(a) * r), -0.13 - Math.sin(turn - 2.1) * (R + Math.cos(a) * r)];
  }, { part: 1 }),
  ...[-1, 1].flatMap((s) => [tube([v3(s * 0.06, 0.36, 0.72), v3(s * 0.12, 0.5, 0.84), v3(s * 0.17, 0.66, 0.9)], 0.021, 0), ball(s * 0.17, 0.68, 0.905, 0.042, 0.042, 0.042, 2, 8), tube([v3(s * 0.05, 0.27, 0.84), v3(s * 0.08, 0.25, 0.93), v3(s * 0.1, 0.22, 0.98)], 0.015, 0)]),
]);
const beetleShape = mergeGeometries([
  ball(0, 0.27, -0.12, 0.33, 0.25, 0.47, 1, 24), ball(0, 0.25, 0.4, 0.24, 0.17, 0.17, 1, 16), ball(0, 0.22, 0.6, 0.15, 0.11, 0.13, 0, 12),
  ...[-1, 1].flatMap((s) => [
    ball(s * 0.11, 0.26, 0.66, 0.035, 0.035, 0.035, 2, 8),
    tube([v3(s * 0.05, 0.28, 0.7), v3(s * 0.16, 0.42, 0.9), v3(s * 0.32, 0.4, 1.02)], 0.011, 0),
    tube([v3(s * 0.05, 0.18, 0.68), v3(s * 0.12, 0.17, 0.82), v3(s * 0.03, 0.17, 0.9)], 0.025, 0),
    ...[0, 1, 2].map((k) => tube([v3(s * 0.15, 0.2, 0.32 - k * 0.3), v3(s * 0.42, 0.33, 0.4 - k * 0.38), v3(s * 0.6, 0.02, 0.5 - k * 0.52)], 0.026, 3 + k * 2 + (s > 0 ? 1 : 0))),
  ]),
]);
const heroShape = mushroomShape(132, 26), fruitShape = mushroomShape(44, 12);
const bladeShape = (() => {
  const made = new THREE.BufferGeometry();
  made.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 0.5, 0, 1, 0.5, 0, 0, 1, 0], 3));
  made.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]);
  return made;
})();
const ballShape = new THREE.SphereGeometry(ROOM, 64, 40);

// One shape drawn many times, with a few numbers for each.
class Many {
  readonly mesh: THREE.Mesh;
  readonly data: Record<string, THREE.InstancedBufferAttribute> = {};
  private readonly geometry = new THREE.InstancedBufferGeometry();
  constructor(shape: THREE.BufferGeometry, material: THREE.Material, count: number, fields: Record<string, number>) {
    this.geometry.index = shape.index;
    for (const [name, attribute] of Object.entries(shape.attributes)) this.geometry.setAttribute(name, attribute);
    for (const [name, size] of Object.entries(fields)) {
      const made = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size);
      made.setUsage(THREE.DynamicDrawUsage);
      this.data[name] = made;
      this.geometry.setAttribute(name, made);
    }
    this.geometry.instanceCount = 0;
    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
  }
  set(name: string, i: number, ...values: number[]): void { (this.data[name]!.array as Float32Array).set(values, i * this.data[name]!.itemSize); }
  show(count: number): void { this.geometry.instanceCount = count; for (const field of Object.values(this.data)) field.needsUpdate = true; }
}

const blank = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
blank.needsUpdate = true;
const RINGS = 30, AROUND = 128, THREADS = 64;

export class World {
  readonly group = new THREE.Group();
  readonly shadow: THREE.WebGLRenderTarget;
  level = NaN;
  biome: Biome = biomeAt(0);
  sim!: Sim;
  readonly own: Record<string, THREE.IUniform>;
  readonly glass: THREE.Mesh;
  private readonly glassLook: Record<string, THREE.IUniform>;
  private readonly sky: THREE.Mesh;
  private readonly ground: THREE.Mesh;
  private threads: THREE.Mesh;
  private roots: THREE.LineSegments;
  private readonly string: THREE.Mesh;
  private readonly moss: Many; private readonly hero: Many; private readonly fruits: Many; private readonly plants: Many;
  private readonly snails: Many; private readonly beetles: Many;
  private readonly spores: THREE.Points; private readonly puffs: Many2;
  private readonly hidden: THREE.Object3D[];
  private readonly sunCamera = new THREE.OrthographicCamera(-12.5, 12.5, 12.5, -12.5, 1, 46);
  private readonly flow = new THREE.DataTexture(new Float32Array(THREADS * 4), THREADS, 1, THREE.RGBAFormat, THREE.FloatType);
  private bumps: [number, number, number, number][] = [];
  private seed = 0;
  heroPuff = 99;
  heroHeight = 6;

  constructor(scene: THREE.Scene, pixel: THREE.IUniform, light: boolean) {
    const size = light ? 768 : 1280;
    this.shadow = new THREE.WebGLRenderTarget(size, size, { depthTexture: new THREE.DepthTexture(size, size, THREE.UnsignedIntType) });
    const v = (): THREE.IUniform => ({ value: new THREE.Vector3() });
    this.own = {
      uTime: { value: 0 }, uNight: { value: 0 }, uSeed: { value: 0 }, uSun: v(), uSunCol: v(), uHigh: v(), uLow: v(), uGlow: v(), uEye: v(), uMoss: v(), uSoil: v(), uCap: v(), uGill: v(), uLeaf: v(), uShell: v(),
      uForm: { value: new THREE.Vector4() }, uSpots: { value: 0 }, uShadow: { value: blank }, uShadowMat: { value: new THREE.Matrix4() }, uShadowOn: { value: 0 },
      uBodies: { value: Array.from({ length: BODIES }, () => new THREE.Vector4()) }, uRing: { value: new THREE.Vector4(0, 0, -1, 0) }, uFlow: { value: this.flow }, uThreads: { value: THREADS }, uPixel: pixel,
    };
    const make = (vertexShader: string, fragmentShader: string, more: THREE.ShaderMaterialParameters = {}): THREE.ShaderMaterial =>
      new THREE.ShaderMaterial({ vertexShader, fragmentShader, side: THREE.DoubleSide, uniforms: this.own, ...more });
    const additive = { transparent: true, depthWrite: false, blending: THREE.AdditiveBlending };
    this.sky = new THREE.Mesh(ballShape, make(plainVertex, skyFragment, { side: THREE.BackSide }));
    this.ground = new THREE.Mesh(grid(AROUND, RINGS, () => [0, 0, 0]), make(plainVertex, groundFragment));
    this.moss = new Many(bladeShape, make(mossVertex, mossFragment), light ? 5200 : 9500, { base: 3, info: 4 });
    const flesh = make(mushroomVertex, mushroomFragment);
    this.hero = new Many(heroShape, flesh, 1, { base: 3, info: 4, lean: 3 });
    this.fruits = new Many(fruitShape, flesh, FRUITS, { base: 3, info: 4, lean: 3 });
    this.plants = new Many(leafShape, make(plantVertex, plantFragment), PLANTS, { base: 3, info: 4 });
    const beast = { place: 4, state: 4, up: 3 };
    this.snails = new Many(snailShape, make(beastVertex, beastFragment, { defines: { SNAIL: 1 } }), SNAILS + BODIES, beast);
    this.beetles = new Many(beetleShape, make(beastVertex, beastFragment), BEETLES + BODIES, beast);
    const web = make(threadVertex, threadFragment);
    this.threads = new THREE.Mesh(new THREE.BufferGeometry(), web);
    this.string = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 6), new THREE.ShaderMaterial({ uniforms: this.own, vertexShader: plainVertex, fragmentShader: 'uniform vec3 uGlow, uLow; varying vec3 vP; void main() { gl_FragColor = vec4(mix(uLow, uGlow, .5) * .9, 1.); }' }));
    this.roots = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      uniforms: this.own, transparent: true, depthWrite: false,
      vertexShader: 'attribute float along; varying float vT; varying vec3 vP; void main() { vT = along; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 uGlow, uLow; uniform float uTime, uNight; varying float vT; varying vec3 vP; void main() { float run = pow(.5 + .5 * sin(vP.y * 1.6 + vP.x * 3. + uTime * 1.2), 10.); gl_FragColor = vec4(mix(uLow, vec3(1.), .4) * .7 + uGlow * run * (.6 + uNight), (1. - vT) * .65); }',
    }));
    const drift = new THREE.BufferGeometry(), next = random(99), count = light ? 260 : 480;
    drift.setAttribute('position', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => { const a = next() * TAU, r = Math.sqrt(next()) * 13; return [Math.cos(a) * r, next() * 13, Math.sin(a) * r]; }).flat(), 3));
    drift.setAttribute('info', new THREE.Float32BufferAttribute(Array.from({ length: count * 3 }, () => next()), 3));
    this.spores = new THREE.Points(drift, make(sporeVertex, sporeFragment, additive));
    this.puffs = new Many2(make(puffVertex, sporeFragment, additive), FRUITS + 1, 90);
    this.glassLook = { uTime: this.own.uTime!, uSunCol: v(), uHigh: v(), uLow: v(), uSun: v(), uEye2: this.own.uEye!, uTouch: { value: 0 } };
    this.glass = new THREE.Mesh(ballShape, new THREE.ShaderMaterial({
      uniforms: this.glassLook, vertexShader: plainVertex, fragmentShader: dropFragment, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    this.glass.renderOrder = 5;
    this.hidden = [this.sky, this.glass, this.spores, this.puffs.points, this.roots];
    for (const thing of [this.sky, this.ground, this.moss.mesh, this.hero.mesh, this.fruits.mesh, this.plants.mesh, this.snails.mesh, this.beetles.mesh, this.threads, this.string, this.roots, this.spores, this.puffs.points, this.glass]) {
      thing.frustumCulled = false;
      this.group.add(thing);
    }
    scene.add(this.group);
  }

  private edge(a: number): number { return 9.3 + 0.55 * Math.sin(a * 3 + this.seed) + 0.3 * Math.sin(a * 7 + this.seed * 2) + 0.12 * Math.sin(a * 15); }
  height(x: number, z: number): number {
    let y = 1.05 - 0.0125 * (x * x + z * z);
    for (const [bx, bz, wide, tall] of this.bumps) y += tall * Math.exp(-((x - bx) ** 2 + (z - bz) ** 2) / wide);
    return y + 0.07 * Math.sin(x * 1.9 + this.seed) * Math.cos(z * 1.7);
  }
  free(x: number, z: number): boolean {
    return Math.hypot(x, z) < this.edge(Math.atan2(z, x)) - 1.1 && Math.hypot(x - FOOT.x, z - FOOT.z) > 1.25;
  }

  // Turn this object into the world at another depth.
  become(level: number, sims: Map<number, Sim>): void {
    this.level = level;
    const biome = biomeAt(level), next = random(level * 101 + 7), own = this.own;
    this.biome = biome;
    this.seed = next() * 50;
    own.uSeed!.value = this.seed;
    own.uNight!.value = biome.night;
    const paint: [string, string, number][] = [['uSunCol', biome.sun, biome.power], ['uHigh', biome.high, 1], ['uLow', biome.low, 1], ['uGlow', biome.glow, 1], ['uMoss', biome.moss, 1], ['uSoil', biome.soil, 1], ['uCap', biome.cap, 1], ['uGill', biome.gill, 1], ['uLeaf', biome.leaf, 1], ['uShell', biome.shell, 1]];
    for (const [name, hex, power] of paint) (own[name]!.value as THREE.Vector3).copy(color(hex, power));
    const turn = 2.3 + next() * 0.9;
    (own.uSun!.value as THREE.Vector3).set(Math.cos(turn) * 0.8, 0.62 + next() * 0.2, -0.15 - next() * 0.45).normalize();
    (own.uForm!.value as THREE.Vector4).set(...biome.form);
    own.uSpots!.value = biome.spots;
    (own.uRing!.value as THREE.Vector4).z = -1;
    this.heroPuff = 99;
    this.bumps = Array.from({ length: 7 }, () => { const a = next() * TAU, r = 2.5 + next() * 5.5; return [Math.cos(a) * r, Math.sin(a) * r, 1.5 + next() * 5, -0.35 + next() * 1.05]; });

    // Ground: rings 0..0.6 are the top, the rest folds under into a hanging clod.
    const position = this.ground.geometry.getAttribute('position'), uv = this.ground.geometry.getAttribute('uv');
    for (let j = 0, k = 0; j <= RINGS; j++) for (let i = 0; i <= AROUND; i++, k++) {
      const a = (i / AROUND) * TAU, rim = this.edge(a), v = (j / RINGS) / 0.6;
      if (v <= 1) {
        const r = rim * Math.sin((v * Math.PI) / 2) ** 0.9, x = Math.cos(a) * r, z = Math.sin(a) * r;
        position.setXYZ(k, x, this.height(x, z) - 0.35 * Math.max(0, v - 0.85) * 6 * (v - 0.85), z);
      } else {
        const t = (v - 1) / (1 / 0.6 - 1), lump = 1 + 0.10 * Math.sin(a * 5 + t * 7 + this.seed) + 0.07 * Math.sin(a * 11 - t * 9);
        const r = rim * (1 - t ** 1.5) * (1 - 0.12 * Math.sin(t * Math.PI)) * (1 + (lump - 1) * Math.min(1, t * 4));
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        position.setXYZ(k, x, this.height(Math.cos(a) * rim, Math.sin(a) * rim) * (1 - t) - t * 5.2 - 0.8 * Math.sin(t * Math.PI), z);
      }
      uv.setXY(k, i / AROUND, v);
    }
    position.needsUpdate = uv.needsUpdate = true;
    this.ground.geometry.computeVertexNormals();

    let sim = sims.get(level);
    if (!sim) { sim = new Sim(level, (x, z) => this.free(x, z)); sims.set(level, sim); }
    this.sim = sim;
    this.weave(next);

    // Moss leaves the threads bare, so they read as paths.
    const cells = new Uint8Array(100 * 100);
    for (const { a, b } of sim.threads) {
      const p = sim.nodes[a]!, q = sim.nodes[b]!;
      for (let t = 0; t <= 1; t += 0.03) {
        const x = p.x + (q.x - p.x) * t, z = p.z + (q.z - p.z) * t;
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) cells[Math.floor((x + 10) * 5 + dx) * 100 + Math.floor((z + 10) * 5 + dz)] = 1;
      }
    }
    const blades = this.moss.data.base!.count;
    let placed = 0;
    for (let i = 0; i < blades * 2 && placed < blades; i++) {
      const a = next() * TAU, r = this.edge(a) * Math.sqrt(next()) * 0.985, x = Math.cos(a) * r, z = Math.sin(a) * r;
      const bare = cells[Math.floor((x + 10) * 5) * 100 + Math.floor((z + 10) * 5)] === 1;
      if (bare && next() < 0.8) continue;
      const clump = 0.5 + 0.5 * Math.sin(x * 1.3 + this.seed) * Math.sin(z * 1.5 + this.seed * 2);
      this.moss.set('base', placed, x, this.height(x, z) - 0.04, z);
      this.moss.set('info', placed, next(), (bare ? 0.09 : 0.14) + 0.24 * clump * next() + 0.08 * next(), next() * 2 - 1, next());
      placed++;
    }
    this.moss.show(placed);

    // The oldest mushroom is as tall as it must be for its rim to end above the drop.
    const [, curl, funnel] = biome.form, ground = this.height(FOOT.x, FOOT.z) - 0.15;
    this.heroHeight = RIM - ground - CAP * (0.18 - curl + funnel);
    this.hero.set('base', 0, FOOT.x, ground, FOOT.z);
    this.hero.set('info', 0, this.heroHeight, CAP * 1.015, 1, next());
    this.hero.set('lean', 0, 0, 0, 99);
    this.hero.show(1);
    const top = DROP.y + DROP_SIZE;
    this.string.position.set(DROP.x, (top + RIM + 0.15) / 2, DROP.z);
    this.string.scale.y = RIM + 0.15 - top;

    // The sun sees the island from its own camera, for the shadows.
    const sun = own.uSun!.value as THREE.Vector3;
    this.sunCamera.position.copy(sun).multiplyScalar(22).add(v3(0, 1, 0));
    this.sunCamera.lookAt(0, 1, 0);
    this.sunCamera.updateMatrixWorld();
    this.sunCamera.updateProjectionMatrix();
    (own.uShadowMat!.value as THREE.Matrix4).multiplyMatrices(this.sunCamera.projectionMatrix, this.sunCamera.matrixWorldInverse);
    own.uShadowOn!.value = 0;
  }

  private weave(next: () => number): void {
    const parts: THREE.BufferGeometry[] = [];
    const strand = (points: THREE.Vector3[], id: number, from: number, to: number, r: number, steps: number): void => {
      const made = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), steps, r, 4), count = made.getAttribute('position').count, info: number[] = [];
      for (let i = 0; i < count; i++) info.push(id, from + (to - from) * (Math.floor(i / 5) / steps));
      made.setAttribute('thread', new THREE.Float32BufferAttribute(info, 2));
      parts.push(made);
    };
    this.sim.threads.forEach(({ a, b }, id) => {
      const p = this.sim.nodes[a]!, q = this.sim.nodes[b]!, bend = (next() - 0.5) * 0.5, points: THREE.Vector3[] = [];
      const at = (t: number): [number, number] => {
        const side = (Math.sin(t * Math.PI) * bend + 0.09 * Math.sin(t * 13 + id)) * Math.min(1, t * 6, (1 - t) * 6);
        return [p.x + (q.x - p.x) * t - (q.z - p.z) * side, p.z + (q.z - p.z) * t + (q.x - p.x) * side];
      };
      for (let k = 0; k <= 9; k++) { const [x, z] = at(k / 9); points.push(v3(x, this.height(x, z) + 0.075, z)); }
      strand(points, id, 0, 1, 0.05, 18);
      for (let k = 0; k < 8; k++) {
        const t = 0.08 + next() * 0.84, [x, z] = at(t), way = next() * TAU, long = 0.35 + next() * 0.7, twig: THREE.Vector3[] = [];
        for (let m = 0; m <= 3; m++) { const w = way + m * (next() - 0.5) * 0.9, d = (m / 3) * long, tx = x + Math.cos(w) * d, tz = z + Math.sin(w) * d; twig.push(v3(tx, this.height(tx, tz) + 0.07 - m * 0.012, tz)); }
        strand(twig, id, t, t, 0.02, 5);
      }
    });
    this.threads.geometry.dispose();
    this.threads.geometry = mergeGeometries(parts);
    for (const part of parts) part.dispose();
    const line: number[] = [], along: number[] = [];
    for (let i = 0; i < 150; i++) {
      const a = next() * TAU, d = next() ** 0.6 * 0.8;
      let x = Math.cos(a) * d * 9, z = Math.sin(a) * d * 9, y = -4.6 * (1 - d ** 2.2) - 0.7;
      const long = 1.2 + next() * 4.2, dx = (next() - 0.5) * 0.3, dz = (next() - 0.5) * 0.3, kink = next() * 9;
      for (let k = 0; k < 9; k++) {
        const nx = x + dx + Math.sin(k * 1.3 + kink) * 0.10, nz = z + dz + Math.cos(k * 1.1 + kink) * 0.10, ny = y - long / 9;
        line.push(x, y, z, nx, ny, nz); along.push(k / 9, (k + 1) / 9);
        x = nx; y = ny; z = nz;
      }
    }
    this.roots.geometry.dispose();
    const made = new THREE.BufferGeometry();
    made.setAttribute('position', new THREE.Float32BufferAttribute(line, 3));
    made.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
    this.roots.geometry = made;
  }

  // The drop hangs in the world outside and reflects its light.
  hangIn(outer: Biome, sun: THREE.Vector3): void {
    (this.glassLook.uSunCol!.value as THREE.Vector3).copy(color(outer.sun, outer.power));
    (this.glassLook.uHigh!.value as THREE.Vector3).copy(color(outer.high));
    (this.glassLook.uLow!.value as THREE.Vector3).copy(color(outer.low));
    (this.glassLook.uSun!.value as THREE.Vector3).copy(sun);
  }

  // Show what the simulation says.
  update(dt: number): void {
    const { sim, own } = this;
    own.uTime!.value += dt;
    this.heroPuff += dt;
    const ring = own.uRing!.value as THREE.Vector4;
    if (ring.z >= 0) ring.z = ring.z > 4 ? -1 : ring.z + dt;
    let n = 0;
    for (const { x, z, mass, seed, kind, age, life } of sim.plants) {
      if (mass < 0.03) continue;
      this.plants.set('base', n, x, this.height(x, z) - 0.03, z);
      this.plants.set('info', n++, mass, seed, this.biome.leaves[kind]!, Math.min(1, Math.max(0, (age - life) / 5)));
    }
    this.plants.show(n);
    n = 0;
    const kinds = { snail: 0, beetle: 0 };
    const put = (many: Many, i: number, x: number, z: number, yaw: number, ...state: number[]): void => {
      const e = 0.25, up = v3(this.height(x - e, z) - this.height(x + e, z), 2 * e, this.height(x, z - e) - this.height(x, z + e)).normalize();
      many.set('place', i, x, this.height(x, z) + 0.06, z, yaw);
      many.set('state', i, ...state);
      many.set('up', i, up.x, up.y, up.z);
    };
    for (const { x, z, yaw, mass, phase, hide } of sim.snails) put(this.snails, kinds.snail++, x, z, yaw, 0.42 * Math.cbrt(mass), phase, Math.min(1, hide * 2), 0);
    for (const { x, z, yaw, mass, phase } of sim.beetles) put(this.beetles, kinds.beetle++, x, z, yaw, 0.40 * Math.cbrt(mass), phase, 0, 0);
    const marks = own.uBodies!.value as THREE.Vector4[];
    marks.forEach((mark, i) => {
      const body = sim.bodies[i];
      if (!body) { mark.w = 0; return; }
      const reach = Math.min(1, body.age / 10), left = body.mass / body.first;
      mark.set(body.x, body.z, 0.3 + 1.5 * reach, Math.min(1, body.age / 4) * Math.min(1, left * 2.5));
      const size = 0.42 * Math.cbrt(body.first) * Math.min(1, 0.15 + left * 1.4), dead = Math.min(1, body.age / 3);
      if (body.beetle) put(this.beetles, kinds.beetle++, body.x, body.z, body.yaw, size, 0, 0, dead);
      else put(this.snails, kinds.snail++, body.x, body.z, body.yaw, size, 0, 1, dead);
    });
    this.snails.show(kinds.snail);
    this.beetles.show(kinds.beetle);
    sim.fruits.forEach(({ x, z, mass, full, seed, puff }, i) => {
      const g = Math.max(0.02, mass / full), y = this.height(x, z) - 0.05, tall = (0.35 + seed * 0.3) * full ** 0.62, wide = (0.24 + (1 - seed) * 0.14) * full ** 0.6;
      this.fruits.set('base', i, x, y, z);
      this.fruits.set('info', i, tall, wide, g, seed);
      this.fruits.set('lean', i, Math.sin(seed * 60) * 0.22, Math.cos(seed * 60) * 0.22, puff);
      this.puffs.set(i, x + Math.sin(seed * 60) * 0.22 * tall, y + tall * g ** 0.75, z + Math.cos(seed * 60) * 0.22 * tall, puff, wide * 0.8);
    });
    this.fruits.show(sim.fruits.length);
    for (let i = sim.fruits.length; i < FRUITS; i++) this.puffs.set(i, 0, 0, 0, 99, 1);
    this.puffs.set(FRUITS, FOOT.x, RIM - 0.2, FOOT.z, this.heroPuff, CAP * 0.95);
    this.puffs.done();
    this.hero.set('lean', 0, 0, 0, this.heroPuff);
    this.hero.show(1);

    const flow = this.flow.image.data as Float32Array;
    for (let i = 0; i < THREADS; i++) flow[i * 4 + 1]! *= Math.exp(-dt * 5);
    for (const { route, step, at, mass } of sim.pulses) {
      const way = route[step]!, i = Math.abs(way) - 1;
      flow[i * 4] = way > 0 ? at : 1 - at;
      flow[i * 4 + 1] = Math.min(1.4, 0.5 + mass * 0.25);
    }
    this.flow.needsUpdate = true;
  }

  castShadow(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    const { group, own } = this, seen = scene.children.map((child) => child.visible), wasHidden = this.hidden.map((thing) => thing.visible);
    for (const child of scene.children) child.visible = child === group;
    for (const thing of this.hidden) thing.visible = false;
    group.position.set(0, 0, 0);
    group.scale.setScalar(1);
    own.uShadow!.value = blank;
    own.uShadowOn!.value = 0;
    renderer.setRenderTarget(this.shadow);
    renderer.clear();
    renderer.render(scene, this.sunCamera);
    renderer.setRenderTarget(null);
    own.uShadow!.value = this.shadow.depthTexture;
    own.uShadowOn!.value = 1;
    this.hidden.forEach((thing, i) => { thing.visible = wasHidden[i]!; });
    scene.children.forEach((child, i) => { child.visible = seen[i]!; });
  }

  // What a line through this world touches first.
  touch(ray: THREE.Ray): { what: 'drop' | 'hero' | 'fruit' | 'beast' | 'ground' | 'none'; at: THREE.Vector3; index: number } {
    const at = v3(0, 0, 0);
    let what: ReturnType<World['touch']>['what'] = 'none', index = -1, near = Infinity;
    const ball2 = new THREE.Sphere(), hit = v3(0, 0, 0);
    const test = (kind: typeof what, i: number, x: number, y: number, z: number, r: number): void => {
      ball2.center.set(x, y, z); ball2.radius = r;
      if (!ray.intersectSphere(ball2, hit)) return;
      const d = hit.distanceTo(ray.origin);
      if (d < near) { near = d; what = kind; index = i; at.copy(hit); }
    };
    for (let t = 0; t < 70; t += 0.12) {
      hit.copy(ray.direction).multiplyScalar(t).add(ray.origin);
      if (Math.hypot(hit.x, hit.z) < 9.3 && hit.y < this.height(hit.x, hit.z) && hit.y > -0.6) { near = t; what = 'ground'; at.copy(hit); break; }
    }
    test('drop', 0, DROP.x, DROP.y, DROP.z, DROP_SIZE * 1.15);
    for (let k = 0; k < 9; k++) { const a = (k / 8) * TAU, r = k === 8 ? 0 : CAP * 0.6; test('hero', 0, FOOT.x + Math.cos(a) * r, RIM + 0.5, FOOT.z + Math.sin(a) * r, CAP * 0.36); }
    this.sim.fruits.forEach(({ x, z, full, seed, mass }, i) => test('fruit', i, x + Math.sin(seed * 60) * 0.2, this.height(x, z) + (0.35 + seed * 0.3) * full ** 0.62 * (mass / full), z, 0.42));
    this.sim.snails.forEach(({ x, z, mass }, i) => test('beast', i, x, this.height(x, z) + 0.3, z, 0.36 * Math.cbrt(mass)));
    return { what, at, index };
  }
}

// Spores that leave the caps: the same handful of points for each mushroom.
class Many2 {
  readonly points: THREE.Points;
  private readonly from: THREE.BufferAttribute; private readonly info: THREE.BufferAttribute; private readonly spread: Float32Array;
  constructor(material: THREE.Material, private readonly caps: number, private readonly each: number) {
    const next = random(5), geometry = new THREE.BufferGeometry(), count = caps * each;
    this.spread = Float32Array.from({ length: count }, () => Math.sqrt(next()));
    this.from = new THREE.BufferAttribute(new Float32Array(count * 4), 4);
    this.info = new THREE.BufferAttribute(Float32Array.from({ length: count * 4 }, () => next()), 4);
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('from', this.from);
    geometry.setAttribute('info', this.info);
    this.points = new THREE.Points(geometry, material);
  }
  set(cap: number, x: number, y: number, z: number, age: number, wide: number): void {
    for (let i = cap * this.each; i < (cap + 1) * this.each; i++) { this.from.setXYZW(i, x, y, z, age); this.info.setY(i, this.spread[i]! * wide); }
  }
  done(): void { this.from.needsUpdate = this.info.needsUpdate = true; void this.caps; }
}
