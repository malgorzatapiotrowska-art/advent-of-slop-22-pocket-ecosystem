// The loop of life in one world. It is sealed: matter only ever moves from one pool to another, and the sum stays the same.
//   soil -> plants -> snails -> beetles -> remains -> mycelium -> soil
import { random } from './biomes';

export const MATTER = 1000;
export const PLANTS = 78, SNAILS = 14, BEETLES = 5, BODIES = 12, FRUITS = 16;

export type Plant = { x: number; z: number; mass: number; full: number; age: number; life: number; wait: number; seed: number; kind: number; dew: number };
export type Beast = { x: number; z: number; yaw: number; mass: number; age: number; life: number; phase: number; seed: number; hide: number; rest: number; prey: number };
export type Body = { x: number; z: number; yaw: number; mass: number; first: number; age: number; seed: number; beetle: boolean };
export type Fruit = { x: number; z: number; mass: number; full: number; age: number; life: number; seed: number; puff: number };
export type Pulse = { route: number[]; step: number; at: number; mass: number };
export type Thread = { a: number; b: number; long: number };
export type Pools = { soil: number; plants: number; animals: number; remains: number; mycelium: number };
export type Happening = 'sprout' | 'birth' | 'death' | 'fruit';

const SIZE = 7.6; // how far from the middle anything lives

export class Sim {
  private readonly next: () => number;
  private readonly free: (x: number, z: number) => boolean;
  soil = MATTER;
  web = 0;                       // matter held by the mycelium
  plants: Plant[] = [];
  snails: Beast[] = [];
  beetles: Beast[] = [];
  bodies: Body[] = [];
  fruits: Fruit[] = [];
  pulses: Pulse[] = [];
  nodes: { x: number; z: number }[] = [];
  threads: Thread[] = [];
  happened: Happening[] = [];
  time = 0;
  private beat = 0;
  private links: { to: number; thread: number }[][] = [];

  constructor(level: number, free: (x: number, z: number) => boolean) {
    this.free = free;
    this.next = random(level * 7919 + 13);
    this.weave();
    this.web = this.take(130);
    for (let i = 0; i < PLANTS; i++) {
      const plant: Plant = { x: 0, z: 0, mass: 0, full: 0, age: 0, life: 0, wait: this.between(0, 14), seed: 0, kind: 0, dew: 0 };
      this.sow(plant);
      if (i % 5 !== 0) { plant.wait = 0; plant.mass = this.take(plant.full * this.between(0.4, 1)); plant.age = this.between(0, plant.life * 0.8); }
      this.plants.push(plant);
    }
    for (let i = 0; i < 8; i++) this.snails.push(this.beast(this.between(6, 12)));
    for (let i = 0; i < 2; i++) this.beetles.push(this.beast(13));
    for (let i = 0; i < 130; i++) this.step(0.5);
    this.happened = [];
  }

  private between(a: number, b: number): number { return a + (b - a) * this.next(); }
  private take(amount: number): number { const got = Math.max(0, Math.min(amount, this.soil)); this.soil -= got; return got; }
  private spot(): { x: number; z: number } {
    for (let i = 0; i < 40; i++) {
      const a = this.next() * Math.PI * 2, r = Math.sqrt(this.next()) * SIZE, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (this.free(x, z)) return { x, z };
    }
    return { x: -4, z: 3 };
  }
  private sow(plant: Plant): void {
    Object.assign(plant, this.spot(), { mass: 0, full: this.between(3.2, 8.5), age: 0, life: this.between(80, 190), seed: this.next(), kind: this.next() < 0.6 ? 0 : 1, dew: 0 });
  }
  private beast(mass: number, near?: { x: number; z: number }): Beast {
    const { x, z } = near ?? this.spot();
    return { x, z, yaw: this.next() * 6.28, mass: this.take(mass), age: this.between(0, 20), life: this.between(110, 230), phase: 0, seed: this.next(), hide: 0, rest: 0, prey: -1 };
  }

  // The mycelium: the shortest net that joins every node, and a few more threads so that it has loops.
  private weave(): void {
    this.nodes = [{ x: 0.4, z: -0.2 }];
    for (let tries = 0; this.nodes.length < 26 && tries < 4000; tries++) {
      const a = this.next() * 6.283, r = Math.sqrt(this.next()) * 8.3, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (this.nodes.every((node) => Math.hypot(node.x - x, node.z - z) > 1.75)) this.nodes.push({ x, z });
    }
    const far = (a: number, b: number): number => Math.hypot(this.nodes[a]!.x - this.nodes[b]!.x, this.nodes[a]!.z - this.nodes[b]!.z);
    const inside = new Set([0]);
    while (inside.size < this.nodes.length) {
      let best = { a: 0, b: -1, long: Infinity };
      for (const a of inside) this.nodes.forEach((_, b) => { if (!inside.has(b) && far(a, b) < best.long) best = { a, b, long: far(a, b) }; });
      inside.add(best.b);
      this.threads.push(best);
    }
    for (let a = 0; a < this.nodes.length; a++) {
      for (let b = a + 1; b < this.nodes.length; b++) {
        const long = far(a, b);
        if (long < 3 && this.next() < 0.42 && !this.threads.some((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a))) this.threads.push({ a, b, long });
      }
    }
    this.links = this.nodes.map(() => []);
    this.threads.forEach(({ a, b }, thread) => { this.links[a]!.push({ to: b, thread }); this.links[b]!.push({ to: a, thread }); });
  }
  private nearest(x: number, z: number): number {
    let best = 0, far = Infinity;
    this.nodes.forEach((node, i) => { const d = Math.hypot(node.x - x, node.z - z); if (d < far) { far = d; best = i; } });
    return best;
  }
  // A route through the net, as threads numbered from 1 and negative when walked backwards.
  private route(from: number, to: number): number[] {
    const came = new Map<number, { node: number; thread: number }>([[from, { node: -1, thread: 0 }]]);
    const queue = [from];
    for (let node = queue.shift(); node !== undefined && node !== to; node = queue.shift()) {
      for (const link of this.links[node]!) if (!came.has(link.to)) { came.set(link.to, { node, thread: link.thread }); queue.push(link.to); }
    }
    const route: number[] = [];
    for (let node = to; node !== from;) {
      const step = came.get(node);
      if (!step) return [];
      route.unshift(this.threads[step.thread]!.a === step.node ? step.thread + 1 : -(step.thread + 1));
      node = step.node;
    }
    return route;
  }

  private die(beast: Beast, mass: number, beetle: boolean): void {
    if (this.bodies.length >= BODIES) { this.web += mass; return; }
    this.bodies.push({ x: beast.x, z: beast.z, yaw: beast.yaw, mass, first: mass, age: 0, seed: beast.seed, beetle });
    this.happened.push('death');
  }
  // Keep a little distance from one's own kind.
  private part(herd: Beast[], room: number, dt: number): void {
    for (const one of herd) for (const other of herd) {
      const dx = one.x - other.x, dz = one.z - other.z, d = Math.hypot(dx, dz);
      if (one === other || d > room) continue;
      const push = ((room - d) * dt * 0.55) / Math.max(d, 0.05), x = one.x + dx * push, z = one.z + dz * push;
      if (this.free(x, z)) { one.x = x; one.z = z; }
    }
  }
  private walk(beast: Beast, x: number, z: number, speed: number, dt: number): void {
    const want = Math.atan2(x - beast.x, z - beast.z);
    let turn = want - beast.yaw;
    turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
    beast.yaw += turn * Math.min(1, dt * 2.4);
    const go = speed * Math.max(0.15, Math.cos(turn)) * dt;
    let nx = beast.x + Math.sin(beast.yaw) * go, nz = beast.z + Math.cos(beast.yaw) * go;
    if (!this.free(nx, nz)) { const slide = Math.atan2(nx - 0.4, nz + 0.2); nx = beast.x + Math.sin(slide) * go; nz = beast.z + Math.cos(slide) * go; }
    beast.x = nx; beast.z = nz;
    beast.phase += go;
  }

  step(dt: number): void {
    this.time += dt;
    // Plants drink from the soil. Old ones wilt, and the mycelium takes them back.
    for (const plant of this.plants) {
      plant.dew = Math.max(0, plant.dew - dt);
      if (plant.wait > 0) {
        plant.wait -= dt * (plant.dew > 0 ? 8 : 1);
        if (plant.wait <= 0) { plant.mass = this.take(0.15); this.happened.push('sprout'); }
        continue;
      }
      plant.age += dt;
      if (plant.age > plant.life) {
        const gone = Math.min(plant.mass, dt * plant.full * 0.14);
        plant.mass -= gone;
        this.web += gone;
      } else if (plant.mass < plant.full) {
        plant.mass += this.take(dt * 0.085 * plant.full * (0.25 + plant.mass / plant.full) * (this.soil / (this.soil + 90)) * (plant.dew > 0 ? 6 : 1));
      }
      if (plant.mass < 0.02 && plant.age > 3) { this.web += plant.mass; this.sow(plant); plant.wait = this.between(4, 20); }
    }

    this.part(this.snails, 1.05, dt);
    this.part(this.beetles, 1.5, dt);
    // Snails graze.
    for (let i = this.snails.length - 1; i >= 0; i--) {
      const snail = this.snails[i]!;
      snail.age += dt;
      snail.hide = Math.max(0, snail.hide - dt);
      const used = Math.min(snail.mass, dt * (0.05 + snail.mass * 0.007));
      snail.mass -= used; this.soil += used;
      if (snail.mass < 1.6 || snail.age > snail.life) { this.snails.splice(i, 1); this.die(snail, snail.mass, false); continue; }
      if (snail.hide > 0) continue;
      let meal = this.plants[snail.prey];
      if (!meal || meal.mass < 0.8) {
        snail.prey = -1;
        let best = Infinity;
        this.plants.forEach((plant, k) => {
          if (plant.mass < 2) return;
          const d = Math.hypot(plant.x - snail.x, plant.z - snail.z) * (0.6 + 0.8 * ((plant.seed * 7 + snail.seed * 5) % 1)) - (plant.dew > 0 ? 3 : 0);
          if (d < best) { best = d; snail.prey = k; }
        });
        meal = this.plants[snail.prey];
      }
      if (meal) {
        if (Math.hypot(meal.x - snail.x, meal.z - snail.z) > 0.85) this.walk(snail, meal.x, meal.z, 0.42, dt);
        else if (snail.mass < 15) { const bite = Math.min(meal.mass, dt * 0.95); meal.mass -= bite; snail.mass += bite; }
      }
      if (snail.mass > 13 && snail.age > 25 && this.snails.length < SNAILS) {
        const child = this.beast(0, { x: snail.x + this.between(-0.5, 0.5), z: snail.z + this.between(-0.5, 0.5) });
        child.age = 0; child.mass = snail.mass * 0.4; snail.mass *= 0.6;
        this.snails.push(child); this.happened.push('birth');
      }
    }

    // Beetles hunt when they are hungry.
    for (let i = this.beetles.length - 1; i >= 0; i--) {
      const beetle = this.beetles[i]!;
      beetle.age += dt;
      beetle.rest = Math.max(0, beetle.rest - dt);
      const used = Math.min(beetle.mass, dt * 0.085);
      beetle.mass -= used; this.soil += used;
      if (beetle.mass < 4 || beetle.age > beetle.life * 1.3) { this.beetles.splice(i, 1); this.die(beetle, beetle.mass, true); continue; }
      let prey = -1, best = Infinity;
      if (beetle.mass < 15 && beetle.rest <= 0 && this.snails.length > 3) this.snails.forEach((snail, k) => { const d = Math.hypot(snail.x - beetle.x, snail.z - beetle.z) + snail.hide; if (d < best) { best = d; prey = k; } });
      const snail = this.snails[prey];
      if (snail) {
        this.walk(beetle, snail.x, snail.z, 0.8, dt);
        if (best < 0.5) {
          const eaten = Math.min(snail.mass * 0.55, 9);
          beetle.mass += eaten; beetle.rest = 18;
          this.snails.splice(prey, 1);
          this.die(snail, snail.mass - eaten, false);
          for (const other of this.snails) if (Math.hypot(other.x - beetle.x, other.z - beetle.z) < 2.5) other.hide = 3;
        }
      } else {
        const a = beetle.seed * 40 + Math.floor(this.time * 0.09 + beetle.seed * 9) * 2.4, r = 3.5 + 3.5 * Math.abs(Math.sin(a * 1.7));
        if (Math.hypot(Math.cos(a) * r - beetle.x, Math.sin(a) * r - beetle.z) > 0.6) this.walk(beetle, Math.cos(a) * r, Math.sin(a) * r, 0.42, dt);
      }
      if (beetle.mass > 17 && beetle.age > 40 && this.beetles.length < BEETLES - 1) {
        const child = this.beast(0, beetle);
        child.age = 0; child.mass = beetle.mass * 0.45; beetle.mass *= 0.55; beetle.rest = child.rest = 8;
        this.beetles.push(child); this.happened.push('birth');
      }
    }
    // Eggs sleep in the soil, so no kind is ever lost for good.
    if (this.snails.length < 3 && this.soil > 60) { const egg = this.beast(5); egg.age = 0; this.snails.push(egg); this.happened.push('birth'); }
    if (this.beetles.length < 1 && this.snails.length > 7 && this.soil > 60) { const egg = this.beast(9); egg.age = 0; this.beetles.push(egg); this.happened.push('birth'); }

    // The mycelium reaches the dead and takes them apart.
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const body = this.bodies[i]!;
      body.age += dt;
      const gone = Math.min(body.mass, dt * 0.34 * Math.min(1, Math.max(0, (body.age - 3) / 8)));
      body.mass -= gone; this.web += gone;
      if (body.mass < 0.05 && body.age > 6) { this.web += body.mass; this.bodies.splice(i, 1); }
      else if (body.age > 5 && this.web > 30 && this.fruits.length < FRUITS && this.next() < dt * 0.12) {
        const a = this.next() * 6.28, r = this.between(0.4, 1.2), x = body.x + Math.cos(a) * r, z = body.z + Math.sin(a) * r;
        if (this.free(x, z)) { this.fruits.push({ x, z, mass: 0, full: this.between(2.5, 9), age: 0, life: this.between(45, 90), seed: this.next(), puff: 99 }); this.happened.push('fruit'); }
      }
    }
    for (let i = this.fruits.length - 1; i >= 0; i--) {
      const fruit = this.fruits[i]!;
      fruit.age += dt; fruit.puff += dt;
      if (fruit.age < fruit.life) {
        const got = Math.min(this.web * 0.2, dt * 0.55, fruit.full - fruit.mass);
        fruit.mass += got; this.web -= got;
        if (fruit.age > fruit.life * 0.6 && fruit.puff > 60) fruit.puff = 0;
      } else {
        const gone = Math.min(fruit.mass, dt * 0.7);
        fruit.mass -= gone; this.soil += gone;
        if (fruit.mass < 0.02) { this.soil += fruit.mass; this.fruits.splice(i, 1); }
      }
    }

    // What the mycelium has too much of travels along the threads, to where the soil needs it.
    this.beat += dt;
    if (this.beat > 0.32) {
      this.beat = 0;
      const spare = this.web - 45;
      if (spare > 0.5 && this.pulses.length < 26) {
        const body = this.bodies[Math.floor(this.next() * this.bodies.length)];
        const from = body && this.next() < 0.75 ? this.nearest(body.x, body.z) : Math.floor(this.next() * this.nodes.length);
        const route = this.route(from, Math.floor(this.next() * this.nodes.length));
        if (route.length > 0) { const mass = Math.min(4.5, 0.6 + spare * 0.05, spare); this.web -= mass; this.pulses.push({ route, step: 0, at: 0, mass }); }
      }
    }
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const pulse = this.pulses[i]!, thread = this.threads[Math.abs(pulse.route[pulse.step]!) - 1]!;
      pulse.at += (dt * 1.9) / thread.long;
      if (pulse.at >= 1) { pulse.at = 0; pulse.step++; if (pulse.step >= pulse.route.length) { this.soil += pulse.mass; this.pulses.splice(i, 1); } }
    }
  }

  water(x: number, z: number): void {
    for (const plant of this.plants) if (Math.hypot(plant.x - x, plant.z - z) < 2.4) plant.dew = 7;
  }

  pools(): Pools {
    const sum = (list: { mass: number }[]): number => list.reduce((all, { mass }) => all + mass, 0);
    return { soil: this.soil, plants: sum(this.plants), animals: sum(this.snails) + sum(this.beetles), remains: sum(this.bodies), mycelium: this.web + sum(this.pulses) + sum(this.fruits) };
  }
}
