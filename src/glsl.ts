// Shaders. Everything is computed in the world's own units, so a world looks the same however small it is drawn.
const noise = /* glsl */ `
  float hash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) { return .5 * noise(p) + .25 * noise(p * 2.03) + .125 * noise(p * 4.1) + .0625 * noise(p * 8.3); }
`;

export const head = /* glsl */ `
  uniform float uTime, uNight, uSeed;
  uniform vec3 uSun, uSunCol, uHigh, uLow, uGlow, uEye;
`;

export const light = /* glsl */ `
  ${head}
  ${noise}
  uniform sampler2D uShadow; uniform mat4 uShadowMat; uniform float uShadowOn;
  float sunlit(vec3 p, vec3 n) {
    if (uShadowOn < .5) return 1.;
    vec4 q = uShadowMat * vec4(p + n * .05, 1.); vec3 c = q.xyz * .5 + .5;
    if (c.x < 0. || c.x > 1. || c.y < 0. || c.y > 1.) return 1.;
    float turn = hash(p * 91.) * 6.28, sum = 0.;
    for (int i = 0; i < 6; i++) {
      float a = turn + float(i) * 2.4, r = sqrt((float(i) + .5) / 6.) * .0032;
      sum += step(c.z - .0022, texture2D(uShadow, c.xy + vec2(cos(a), sin(a)) * r).r);
    }
    return sum / 6.;
  }
  // thin: how much sun comes through from behind, as in a leaf or a gill.
  vec3 shade(vec3 skin, vec3 n, vec3 p, float thin, float gloss) {
    vec3 view = normalize(uEye - p);
    float lit = sunlit(p, n);
    float face = max(dot(n, uSun), 0.), behind = max(dot(-n, uSun), 0.);
    vec3 sky = mix(mix(uLow * .30, uSunCol * .03, .3), mix(uLow, uHigh, .5) * .85, n.y * .5 + .5);
    vec3 col = skin * (uSunCol * lit * (face + behind * thin) + sky * .62);
    float rim = pow(1. - max(dot(n, view), 0.), 3.);
    col += skin * rim * mix(uLow, uSunCol, .3) * .5 * (.4 + thin);
    vec3 h = normalize(view + uSun);
    col += uSunCol * lit * gloss * pow(max(dot(n, h), 0.), 60.) + uLow * gloss * rim * .5;
    return col;
  }
  vec3 aired(vec3 c, vec3 p) {
    float d = distance(p, uEye);
    return mix(c, mix(uLow, uHigh, .25) * .82, (1. - exp(-pow(max(d - 9., 0.) * .019, 1.5))) * .8);
  }
  void finish(vec3 c, vec3 p) { gl_FragColor = vec4(clamp(aired(c, p), 0., 24.), 1.); }
  vec3 facing(vec3 n, vec3 p) { n = normalize(n + 1e-5); return dot(n, uEye - p) < 0. ? -n : n; }
`;

export const plainVertex = /* glsl */ `
  varying vec3 vP, vN; varying vec2 vUv;
  void main() { vP = position; vN = normal; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }
`;

// Ground: moss above, cut soil at the rim, roots below. Around the dead the mycelium spreads as a white star.
export const groundFragment = /* glsl */ `
  ${light}
  uniform vec3 uMoss, uSoil; uniform vec4 uBodies[12]; uniform vec4 uRing;
  varying vec3 vP, vN; varying vec2 vUv;
  void main() {
    vec3 n = facing(vN, vP);
    float top = smoothstep(1.02, .97, vUv.y);
    float a = fbm(vP * 1.3 + uSeed), b = noise(vP * 9.);
    vec3 moss = uMoss * (.16 + .75 * a + .3 * b) * mix(vec3(1.), vec3(1.15, 1., .6), noise(vP * .7 + 9.));
    float layer = noise(vec3(vP.x * .5, vP.y * 5. + a * 2., vP.z * .5));
    vec3 soil = uSoil * (.35 + .9 * layer + .5 * b);
    soil = mix(soil, vec3(.62, .58, .5) * (.4 + b * .7), smoothstep(.68, .74, noise(vP * 2.6 + 4.)) * .7);
    vec3 skin = mix(soil, moss, top);
    vec3 nn = normalize(n + (vec3(noise(vP * 7.), noise(vP * 7. + 5.), noise(vP * 7. + 11.)) - .5) * .8);
    vec3 col = shade(skin, nn, vP, 0., 0.);
    // Threads in the cut soil.
    float w = noise(vP * 1.5 + noise(vP * 3.)), t = pow(1. - abs(w * 2. - 1.), 26.);
    float w2 = noise(vP * 3.6 + 7.), t2 = pow(1. - abs(w2 * 2. - 1.), 24.);
    float run = pow(.5 + .5 * sin(w2 * 14. + vP.y * 2.2 - uTime * 1.3), 6.);
    col += (1. - top) * (t + t2 * .5) * (mix(uLow, vec3(1., .96, .88), .5) * .40 + uGlow * (.25 + run) * (.35 + uNight));
    for (int i = 0; i < 12; i++) {
      vec4 body = uBodies[i]; if (body.w <= 0.) continue;
      vec2 d = vP.xz - body.xy; float r = length(d); if (r > body.z * 1.25) continue;
      float an = atan(d.y, d.x), wob = noise(vec3(d * 3.2, float(i))) * 1.6;
      float arms = pow(abs(sin(an * 4.5 + wob * 1.8 + float(i))), 14.) + .7 * pow(abs(sin(an * 10. + wob * 3.4)), 10.) * smoothstep(.2, .7, r);
      float edge = smoothstep(body.z, body.z * .72, r);
      col = mix(col, vec3(1., .97, .9) * (uSunCol * .3 + uLow * .5) + uGlow * uNight * .5, clamp(arms * edge * body.w, 0., .85) * top);
      col += uGlow * exp(-r * 1.6) * body.w * (.05 + uNight * .3) * top;
    }
    float ring = distance(vP.xz, uRing.xy) - uRing.z * 2.2;
    col += uGlow * exp(-ring * ring * 26.) * exp(-uRing.z * 1.8) * step(0., uRing.z) * .8;
    finish(col, vP);
  }
`;

export const mossVertex = /* glsl */ `
  ${head}
  attribute vec3 base; attribute vec4 info; varying vec3 vP; varying float vT, vSeed;
  void main() {
    float t = position.y, a = info.x * 6.28;
    vec3 p = base; float h = info.y;
    float bend = info.z * .5 + sin(uTime * 1.2 + base.x * .9 + base.z * .7) * .05;
    p.xz += vec2(cos(a), sin(a)) * position.x * (1. - t * .85) * .035 * (1. + h) + vec2(sin(a), -cos(a)) * bend * t * t * h;
    p.y += t * h;
    vP = p; vT = t; vSeed = info.w;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
  }
`;
export const mossFragment = /* glsl */ `
  ${light}
  uniform vec3 uMoss; varying vec3 vP; varying float vT, vSeed;
  void main() {
    vec3 skin = uMoss * (.12 + .92 * vT) * (.45 + 1.15 * fbm(vec3(vP.x, 0., vP.z) * .55 + uSeed)) * mix(vec3(.8, 1., .7), vec3(1.35, 1.1, .6), vSeed);
    vec3 n = normalize(vec3(0., 1., 0.) + (vec3(vSeed, .5, fract(vSeed * 7.)) - .5));
    vec3 col = shade(skin, n, vP, .5, 0.) + uMoss * uSunCol * vT * vT * .10;
    finish(col + uGlow * step(.965, vSeed) * smoothstep(.85, 1., vT) * (.3 + uNight), vP);
  }
`;

// A mushroom of any age: position carries (turn, along, part), and the shader opens the cap as it grows.
export const mushroomVertex = /* glsl */ `
  ${head}
  uniform vec4 uForm;
  attribute vec3 base; attribute vec4 info; attribute vec3 lean;
  varying vec3 vP, vN; varying vec3 vAt; varying float vGrow, vSeed, vPuff;
  vec3 shape(float a, float v, float part) {
    float g = info.z, seed = info.w * 40., open = smoothstep(.2, 1., g);
    float H = info.x * pow(g, .75), R = info.y * mix(.34, 1., open) * pow(g, .55);
    float stem = R * uForm.w * mix(1.8, 1., open), curl = uForm.y + (1. - open) * .85;
    float wob = 1. + open * (.035 * sin(a * 3. + seed) + .018 * sin(a * 8. + seed * 2.));
    vec3 p;
    if (part < .5) {
      float r = stem * (1. + .75 * exp(-v * 7.) - .22 * v + .5 * pow(v, 12.)) * (1. + .05 * sin(a * 5. + v * 6. + seed));
      p = vec3(cos(a) * r, v * H, sin(a) * r);
    } else {
      float q = part < 1.5 ? v : sin(v * 1.5708);
      float r = part < 1.5 ? mix(stem * 1.0, R, q) : R * q;
      float k = r / R;
      float y = H + R * (.18 * (1. - (1. - k) * (1. - k)) - curl * k * k * k + uForm.z * k * k);
      if (part > 1.5) y += uForm.x * R * pow(max(0., 1. - pow(q, 2.6)), .55);
      y += R * .035 * open * sin(a * 4. + seed) * k * k;
      p = vec3(cos(a) * r * wob, y, sin(a) * r * wob);
    }
    float s = p.y / max(H, .01);
    p.xz += lean.xy * s * s * H + vec2(sin(s * 3.1416 + seed), cos(s * 3.1416 + seed)) * .035 * H * sin(clamp(s, 0., 1.) * 3.1416);
    p.xz += sin(uTime * .8 + seed) * .006 * H * s * s;
    return p;
  }
  void main() {
    float a = position.x * 6.28318, v = position.y;
    vec3 p = shape(a, v, position.z);
    vec3 pa = shape(a + .02, v, position.z), pv = shape(a, v > .5 ? v - .01 : v + .01, position.z);
    vN = normalize(cross(pa - p, pv - p) * (v > .5 ? -1. : 1.) + vec3(0., 1e-6, 0.));
    vP = p + base; vAt = position; vGrow = info.z; vSeed = info.w; vPuff = lean.z;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.);
  }
`;
export const mushroomFragment = /* glsl */ `
  ${light}
  uniform vec3 uCap, uGill; uniform float uSpots;
  varying vec3 vP, vN; varying vec3 vAt; varying float vGrow, vSeed, vPuff;
  void main() {
    vec3 n = facing(vN, vP); float a = vAt.x * 6.28318, v = clamp(vAt.y, 0., 1.);
    vec3 col; float puff = exp(-vPuff * 1.1);
    if (vAt.z < .5) {
      float f = noise(vec3(cos(a) * 9., v * 5., sin(a) * 9.) + vSeed * 9.);
      vec3 skin = mix(uGill, vec3(.95, .9, .8), .4) * (.5 + .55 * f) * mix(vec3(.55, .5, .4), vec3(1.), smoothstep(0., .25, v));
      col = shade(skin, n, vP, .25, .02) + uGlow * uNight * .16 * v;
    } else if (vAt.z < 1.5) {
      float g = vAt.x * 72.; float w = fwidth(g);
      float l = pow(abs(fract(g) - .5) * 2., 1.7), l2 = pow(abs(fract(g + .5) - .5) * 2., 3.) * smoothstep(.35, .55, v);
      float ridge = mix(max(l, l2), .5, smoothstep(.4, 1., w));
      vec3 skin = uGill * (.38 + .7 * ridge);
      col = shade(skin, n, vP, .5, 0.);
      col += uGill * uSunCol * .10 * (.4 + ridge) * (1. - v * .4) + mix(uGill, uGlow, .5) * uNight * ridge * (.45 + .2 * sin(uTime * .9 - v * 5.)) ;
      col += uGlow * puff * ridge * .7;
    } else {
      vec3 q = vec3(cos(a) * v, 0., sin(a) * v) * 5. + vSeed * 30.;
      float cloud = fbm(q * 1.2);
      vec3 skin = uCap * (.55 + .8 * cloud) * mix(1.15, .78, smoothstep(.5, 1., v));
      vec2 cell = vec2(vAt.x * floor(4. + 12. * v), v * 6.); 
      float wart = 0.;
      for (int k = 0; k < 2; k++) {
        vec3 z = q * (1.3 + float(k) * 1.1) + float(k) * 7.; vec3 i = floor(z); 
        vec2 c = i.xz + .5 + (vec2(hash(i), hash(i + 3.)) - .5) * .6;
        wart = max(wart, smoothstep(.30, .22, distance(z.xz, c) * (1. + .3 * noise(z * 6.))) * step(.35, hash(i + 8.)));
      }
      wart *= uSpots * smoothstep(1., .9, v);
      skin = mix(skin, vec3(.96, .9, .78), wart);
      vec3 nn = normalize(n + (vec3(noise(q * 5.), noise(q * 5. + 3.), noise(q * 5. + 6.)) - .5) * (.12 + wart * .5));
      col = shade(skin, nn, vP, .18, mix(.55, .05, wart));
      col += uCap * uSunCol * smoothstep(.75, 1., v) * .10 + mix(uCap, uGlow, .3) * uNight * (.10 + .25 * smoothstep(.5, 1., v) + wart * .3);
    }
    finish(col, vP);
  }
`;

// Leaves: position is (across, along, which leaf).
export const plantVertex = /* glsl */ `
  ${head}
  attribute vec3 base; attribute vec4 info; varying vec3 vP, vN; varying vec2 vAt; varying float vKind, vWilt, vSeed;
  vec3 leaf(float x, float t, float k) {
    float g = info.x, seed = info.y * 50., kind = info.z, wilt = info.w;
    float turn = k * 6.28318 * 1.0 + seed + sin(k * 40. + seed) * .4;
    float size = sqrt(g) * (.40 + .16 * fract(sin(k * 91. + seed) * 43.));
    float wide = kind < .5 ? .30 : kind < 1.5 ? .34 : .07;
    float w = kind < 1.5 ? pow(sin(3.1416 * pow(clamp(t, 0., 1.), kind < .5 ? .62 : 1.15)), .8) * wide : wide * (1. - t * .5) + smoothstep(.86, .97, t) * .16;
    float rise = kind < .5 ? 1.25 : kind < 1.5 ? .95 : 1.75, out1 = kind < 1.5 ? .95 : .35;
    float drop = (kind < 1.5 ? .85 : .25) + wilt * 1.2;
    float y = (rise * t - drop * t * t) * size, r = out1 * t * size + .02;
    r += sin(uTime * 1.1 + seed + k * 9.) * .03 * t * t * size;
    float fold = abs(x) * w * size * .35;
    vec2 d = vec2(cos(turn), sin(turn)), s = vec2(-d.y, d.x);
    vec3 p; p.xz = d * r + s * x * w * size * (1. - wilt * .5); p.y = y + fold;
    return p;
  }
  void main() {
    vec3 p = leaf(position.x, position.y, position.z);
    vec3 a = leaf(position.x + .1, position.y, position.z), b = leaf(position.x, position.y + .02, position.z);
    vN = normalize(cross(b - p, a - p) + vec3(0., 1e-6, 0.));
    vP = p + base; vAt = position.xy; vKind = info.z; vWilt = info.w; vSeed = info.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.);
  }
`;
export const plantFragment = /* glsl */ `
  ${light}
  uniform vec3 uLeaf, uCap; varying vec3 vP, vN; varying vec2 vAt; varying float vKind, vWilt, vSeed;
  void main() {
    float x = abs(vAt.x), t = vAt.y;
    if (vKind < .5) { float comb = abs(fract(t * 13. - x * 1.1) - .5) * 2.; if (x > .10 && comb > .80 - x * .25) discard; }
    vec3 n = facing(vN, vP);
    vec3 skin = uLeaf * (.55 + .7 * t) * mix(vec3(.8, 1., .8), vec3(1.25, 1.1, .7), vSeed);
    skin = mix(skin, uLeaf * 1.7 + .05, smoothstep(.09, .02, x) * .6);
    if (vKind > .5 && vKind < 1.5) skin *= .85 + .3 * smoothstep(.35, .5, abs(fract(t * 7. - x * .9) - .5));
    skin = mix(skin, vec3(.34, .20, .08), vWilt * .85);
    vec3 col = shade(skin, n, vP, .8, .10);
    if (vKind > 1.5) { float bud = smoothstep(.85, .93, t); col = mix(col, shade(mix(uCap, uGlow, .5), n, vP, .6, .2) + uGlow * (.18 + uNight * .8), bud * (1. - vWilt)); }
    finish(col, vP);
  }
`;

// Snails and beetles. attribute part: 0 body, 1 shell, 2 eyes, 3+ legs.
export const beastVertex = /* glsl */ `
  ${head}
  attribute float part; attribute vec4 place; attribute vec4 state; attribute vec3 up;
  varying vec3 vP, vN, vAt; varying float vPart, vSeed, vDead; varying vec2 vUv;
  void main() {
    vec3 p = position; float size = state.x, phase = state.y, hide = state.z;
    vDead = state.w; vSeed = fract(state.y * 0. + place.w * 0. + dot(place.xz, vec2(0.)));
    if (part < .5 || (part > 1.5 && part < 2.5)) {
      #ifdef SNAIL
        float in1 = max(hide, vDead); p.z *= mix(1. + .07 * sin(phase * 5.), .45, in1); p.y *= mix(1., .5, in1);
        p.x += sin(p.z * 3. - phase * 5.) * .03; if (part > 1.5) { p.x += sin(uTime * 1.3 + p.x * 9.) * .04 * p.y; p.y *= 1. - in1 * .7; }
      #endif
    }
    if (part > 2.5) {
      float leg = part - 3., swing = sin(phase * 9. + leg * 3.1416 + floor(leg / 2.) * 1.57);
      float out1 = abs(p.x); p.z += swing * .16 * out1 * (1. - vDead); p.y += max(0., cos(phase * 9. + leg * 3.1416 + floor(leg / 2.) * 1.57)) * .10 * out1 * (1. - vDead);
      p.y += vDead * out1 * .5;
    }
    vAt = p; p *= size;
    vec3 f = normalize(vec3(sin(place.w), 0., cos(place.w)) - up * dot(up, vec3(sin(place.w), 0., cos(place.w)))), s = cross(up, f);
    mat3 m = mat3(s, up, f);
    vP = m * p + place.xyz - up * vDead * size * .12; vN = m * normal; vPart = part; vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(vP, 1.);
  }
`;
export const beastFragment = /* glsl */ `
  ${light}
  uniform vec3 uShell, uCap; varying vec3 vP, vN, vAt; varying float vPart, vSeed, vDead; varying vec2 vUv;
  void main() {
    vec3 n = facing(vN, vP), col;
    float speck = noise(vAt * 22.);
    #ifdef SNAIL
      if (vPart > .5 && vPart < 1.5) {
        float band = smoothstep(.25, .75, .5 + .5 * sin(vUv.x * 12.566)) , rib = .75 + .25 * sin(vUv.y * 150.);
        vec3 skin = mix(uShell, uShell * .28 + vec3(.05, .02, .01), band) * rib * (.8 + .4 * speck);
        col = shade(mix(skin, vec3(.75), vDead * .5), n, vP, .15, .8);
      } else col = shade(mix(vec3(.62, .50, .36), uShell, .25) * (.6 + .6 * speck), n, vP, .5, .35) + uGlow * uNight * .10;
    #else
      vec3 view = normalize(uEye - vP); float turn = dot(n, view);
      vec3 sheen = .5 + .5 * cos(6.28 * (vec3(.0, .33, .67) + turn * .7 + .55));
      vec3 skin = vPart > .5 && vPart < 1.5 ? mix(uCap * .35, sheen, .45) * (1. - .8 * smoothstep(.03, .0, abs(vAt.x))) : vec3(.035, .03, .04);
      col = shade(mix(skin, vec3(.4), vDead * .5), n, vP, 0., 1.3);
      if (vPart > .5 && vPart < 1.5) col += uGlow * uNight * .5 * smoothstep(.55, .7, noise(vAt * 6.));
    #endif
    if (vPart > 1.5 && vPart < 2.5) col = mix(vec3(.01), col, .15) + uSunCol * pow(max(dot(n, normalize(uSun + normalize(uEye - vP))), 0.), 40.);
    finish(mix(col, vec3(.85, .83, .78) * (uLow * .5 + uSunCol * .12), vDead * smoothstep(.45, .7, speck) * .8), vP);
  }
`;

// Mycelium above ground. uFlow holds, for every thread, where the light on it is and how strong.
export const threadVertex = /* glsl */ `
  ${head}
  attribute vec2 thread; varying vec3 vP, vN; varying vec2 vThread;
  void main() { vP = position; vN = normal; vThread = thread; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }
`;
export const threadFragment = /* glsl */ `
  ${light}
  uniform sampler2D uFlow; uniform float uThreads; varying vec3 vP, vN; varying vec2 vThread;
  void main() {
    vec3 n = facing(vN, vP);
    vec2 flow = texture2D(uFlow, vec2((vThread.x + .5) / uThreads, .5)).rg;
    float d = vThread.y - flow.r;
    vec3 col = shade(vec3(.92, .88, .78), n, vP, .5, .1) * .85 + uGlow * uNight * .22;
    col += mix(uGlow, uSunCol * .5, .25) * (exp(-d * d * 90.) * 3.4 + exp(-d * d * 9.) * .5) * flow.g;
    finish(col, vP);
  }
`;

// The inside of the drop is the sky of the world in it.
export const skyFragment = /* glsl */ `
  ${head} ${noise}
  uniform vec3 uCap; varying vec3 vP, vN; varying vec2 vUv;
  void main() {
    vec3 d = normalize(vP - vec3(0., 2., 0.));
    vec3 col = mix(uLow, uHigh, smoothstep(-.42, .62, d.y + .22 * fbm(d * 2.5 + uSeed)));
    col = mix(col, uLow * .55 + uHigh * .12, smoothstep(-.35, -.95, d.y));
    float s = max(dot(d, uSun), 0.);
    col += uSunCol * (pow(s, 3.) * .10 + pow(s, 14.) * .16 + pow(s, 120.) * .30);
    col *= .86 + .3 * fbm(d * vec3(2., 5., 2.) + uSeed + uTime * .01);
    // Soft discs of light, as through a lens: the garden outside, far out of focus.
    for (int i = 0; i < 26; i++) {
      float f = float(i); vec3 c = normalize(vec3(hash(vec3(f, 1., uSeed)) - .5, hash(vec3(f, 2., uSeed)) * .8 - .34, hash(vec3(f, 3., uSeed)) - .5));
      float r = mix(.03, .13, hash(vec3(f, 4., uSeed))), q = length(d - c) / r;
      float disc = smoothstep(1., .90, q) * (.6 + .4 * smoothstep(.5, 1., q));
      vec3 tint = mix(uGlow, mix(uCap, uLow * 1.4, hash(vec3(f, 5., uSeed))), .6);
      col += tint * disc * (.05 + .06 * sin(uTime * .3 + f)) * (1. + uNight);
    }
    gl_FragColor = vec4(col * .82, 1.);
  }
`;
// The skin of the drop. It belongs to the world outside, so that is the light it reflects.
export const dropFragment = /* glsl */ `
  uniform vec3 uSunCol, uHigh, uLow, uSun, uEye2; uniform float uTime, uTouch; varying vec3 vP, vN; varying vec2 vUv;
  void main() {
    vec3 n = normalize(vN), view = normalize(uEye2 - vP); float c = max(dot(n, view), 0.);
    float rim = pow(1. - c, 3.2);
    vec3 r = reflect(-view, n), h = normalize(view + uSun);
    float near = smoothstep(1., 12., distance(uEye2, vP));
    vec3 col = mix(uLow, uHigh, smoothstep(-.4, .7, r.y)) * rim * .95;
    float gleam = pow(max(dot(n, h), 0.), 420.) * 7. + pow(max(dot(n, normalize(view + vec3(-.5, .75, .45))), 0.), 90.) * .10;
    gl_FragColor = vec4(col + uSunCol * (gleam + pow(max(-r.y, 0.), 6.) * .12) + uTouch * rim, 1.) * near;
    gl_FragColor.a = rim * .55 * near;
  }
`;

export const sporeVertex = /* glsl */ `
  ${head}
  uniform float uPixel; attribute vec3 info; varying float vA;
  void main() {
    vec3 p = position; float t = uTime * .25;
    p.y = mod(p.y + uTime * (.05 + info.x * .14), 13.) - 1.;
    p += vec3(sin(t + info.y * 40.), sin(t * 1.7 + info.x * 30.) * .4, cos(t * .8 + info.z * 40.)) * (.5 + info.x);
    vA = (.35 + .65 * pow(.5 + .5 * sin(uTime * (.8 + info.z) + info.y * 60.), 2.)) * smoothstep(-1., 0., p.y) * smoothstep(12., 9., p.y);
    vec4 mv = modelViewMatrix * vec4(p, 1.); float scale = length(modelMatrix[0].xyz);
    gl_PointSize = clamp(uPixel * (16. + 30. * info.z * info.z) * scale / -mv.z, 0., 26. * uPixel); vA *= smoothstep(.4, 1.6, -mv.z / scale);
    if (gl_PointSize < .35) vA = 0.;
    gl_Position = projectionMatrix * mv;
  }
`;
export const puffVertex = /* glsl */ `
  ${head}
  uniform float uPixel; attribute vec4 info; attribute vec4 from; varying float vA;
  void main() {
    // from: middle of the cap and the seconds since it let go. info: turn, distance, speed, size.
    float age = from.w - info.z * 1.6, life = clamp(age / 7., 0., 1.), a = info.x * 6.28 + age * .3;
    vec3 p = from.xyz + vec3(cos(a), 0., sin(a)) * (info.y + life * 1.6); p.y += -life * 1.1 + life * life * 2.2 + sin(age + info.x * 30.) * .12;
    vA = age < 0. ? 0. : sin(life * 3.1416) * 1.2;
    vec4 mv = modelViewMatrix * vec4(p, 1.); float scale = length(modelMatrix[0].xyz);
    gl_PointSize = vA <= 0. ? 0. : clamp(uPixel * (14. + 14. * info.w) * scale / -mv.z, 0., 16. * uPixel);
    gl_Position = projectionMatrix * mv;
  }
`;
export const sporeFragment = /* glsl */ `
  uniform vec3 uGlow; uniform float uNight; varying float vA;
  void main() { float d = length(gl_PointCoord - .5) * 2., g = exp(-d * d * 4.) - .018; if (g <= 0.) discard; gl_FragColor = vec4(uGlow * vA * g * (.55 + uNight * .8), 1.); }
`;

// Macro lens: sharp at the point the camera travels towards, soft in front of it and behind.
export const lens = {
  uniforms: { tDiffuse: { value: null }, tScene: { value: null as unknown }, tDepth: { value: null as unknown }, uNear: { value: 1 }, uFar: { value: 10 }, uFocus: { value: 1 }, uPower: { value: 1 }, uAspect: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
  fragmentShader: /* glsl */ `
    uniform sampler2D tScene, tDepth; uniform float uNear, uFar, uFocus, uPower, uAspect; varying vec2 vUv;
    float away(vec2 p) { float d = texture2D(tDepth, p).r; return uNear * uFar / (uFar - d * (uFar - uNear)); }
    float blur(float z) { float c = (1. - uFocus / z); return clamp(max(abs(c) - .16, 0.) * uPower, 0., 1.) * .0125; }
    void main() {
      float z = away(vUv), c = blur(z);
      vec3 sum = texture2D(tScene, vUv).rgb; float all = 1.;
      float turn = fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(.0671, .00584)))) * 6.28;
      for (int i = 1; i < 28; i++) {
        float r = sqrt(float(i) / 28.) * .0125, a = float(i) * 2.39996 + turn;
        vec2 p = vUv + vec2(cos(a), sin(a) * uAspect) * r; float zs = away(p), cs = blur(zs);
        if (zs > z) cs = min(cs, c * 1.6);
        float w = smoothstep(r - .0012, r + .0012, cs);
        vec3 s = texture2D(tScene, p).rgb; w *= 1. + min(dot(s, vec3(.33)), 3.) * .35;
        sum += min(s, 8.) * w; all += w;
      }
      gl_FragColor = vec4(sum / all, 1.);
    }
  `,
};
// The lens leaves a little grain where it blurs. This smooths it, and leaves what is sharp alone.
export const smoothing = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null as unknown }, uNear: { value: 1 }, uFar: { value: 10 }, uFocus: { value: 1 }, uPower: { value: 1 }, uAspect: { value: 1 } },
  vertexShader: lens.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse, tDepth; uniform float uNear, uFar, uFocus, uPower, uAspect; varying vec2 vUv;
    void main() {
      float z = uNear * uFar / (uFar - texture2D(tDepth, vUv).r * (uFar - uNear));
      float c = clamp(max(abs(1. - uFocus / z) - .16, 0.) * uPower, 0., 1.) * .0042;
      vec3 sum = texture2D(tDiffuse, vUv).rgb * 1.2; float all = 1.2;
      for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996, r = sqrt((float(i) + 1.) / 12.) * c; sum += texture2D(tDiffuse, vUv + vec2(cos(a), sin(a) * uAspect) * r).rgb; all += 1.; }
      gl_FragColor = vec4(sum / all, 1.);
    }
  `,
};
export const film = {
  uniforms: { tDiffuse: { value: null }, uClock: { value: 0 }, uFade: { value: 0 } },
  vertexShader: lens.vertexShader,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uClock, uFade; varying vec2 vUv;
    vec3 tone(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb; vec2 q = vUv - .5;
      c *= 1. - dot(q, q) * .65;
      c = pow(tone(c * .82), vec3(1. / 2.2));
      c = mix(c, c * c * (3. - 2. * c), .25);
      c = mix(vec3(dot(c, vec3(.3, .6, .1))), c, 1.12);
      c += (fract(52.98 * fract(dot(gl_FragCoord.xy + fract(uClock) * 60., vec2(.0671, .00584)))) - .5) * .018;
      gl_FragColor = vec4(c * uFade, 1.);
    }
  `,
};
