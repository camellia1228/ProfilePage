// 섬 지형 생성: 고원 윗면 + 절벽 + 아래로 층층이 좁아지는 현무암 암반.
// 버텍스 컬러에 높이별 색·지층·처마 아래 AO를 굽고, 셰이더는 각진 법선 + 크리스탈 광원 + 달빛 림을 계산합니다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE, WORLD } from './theme.js';
import { SHARED, NOISE, ATMOSPHERE, LIGHTS } from './glsl.js';
import { rng } from './utils.js';

/* ---------- 시드 고정 값 노이즈 ---------- */
export function makeNoise(seed) {
  const r = rng(seed);
  const perm = new Uint8Array(512);
  const vals = new Float32Array(256);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  for (let i = 0; i < 256; i++) vals[i] = r();
  const h = (x, y, z) => vals[perm[perm[perm[x & 255] + (y & 255)] + (z & 255)]];
  const s = (t) => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  function noise(x, y, z) {
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const u = s(x - xi), v = s(y - yi), w = s(z - zi);
    return lerp(
      lerp(lerp(h(xi, yi, zi), h(xi + 1, yi, zi), u), lerp(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), u), v),
      lerp(lerp(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), u), lerp(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), u), v), w);
  }
  function fbm(x, y, z, oct = 4) {
    let a = 0.5, sum = 0, norm = 0;
    for (let i = 0; i < oct; i++) { sum += a * noise(x, y, z); norm += a; x = x * 2.03 + 1.7; y = y * 2.03 + 9.2; z = z * 2.03 + 3.1; a *= 0.5; }
    return sum / norm;
  }
  return { noise, fbm };
}

const C = (hex) => new THREE.Color(hex);
const COL = {
  moss: PALETTE.rock.moss.map(C),
  slate: C(PALETTE.rock.slate),
  slateLit: C(PALETTE.rock.slateLit),
  basalt: C(PALETTE.rock.basalt),
};
const tmp = new THREE.Color();

/**
 * 섬 하나의 지오메트리.
 * radius: 고원 반지름, depth: 아래 암반 길이, bands: 지층 수, lobes: 아래로 갈라지는 갈래 수
 */
export function islandGeometry({
  seed, radius, depth, top = 0, segs = 96, rings = 12, levels = 44, bands = 7, lobes = 3,
  plateau = 0.06, cliff = 0.09, crown = 0, taper = 1.35, rough = 0.13, flute = 14, capTop = true,
}) {
  const N = makeNoise(seed);
  const rand = rng(seed * 7 + 3);
  const pos = [], col = [], idx = [];
  const push = (x, y, z, c) => { pos.push(x, y, z); col.push(c.r, c.g, c.b); return pos.length / 3 - 1; };

  // 외곽선: 큰 굴곡 + 잔 굴곡
  const outline = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2, cx = Math.cos(a), sz = Math.sin(a);
    const big = (N.fbm(cx * 1.2 + 10, sz * 1.2, 0, 3) - 0.5) * 2;
    const small = (N.noise(cx * 5 + 3, sz * 5, 7) - 0.5) * 2;
    outline.push(radius * (1 + 0.26 * big + 0.06 * small));
  }
  const phase = rand() * Math.PI * 2;
  const lobe = (a) => Math.pow(Math.max(0, Math.cos(lobes * a + phase + 0.9 * (N.noise(Math.cos(a) * 2, Math.sin(a) * 2, 5) - 0.5))), 1.4);
  const bandJit = Array.from({ length: bands + 1 }, () => 0.94 + rand() * 0.1);

  const topH = (x, z, t) => {
    const n = (N.fbm(x * 0.018, 3.3, z * 0.018, 4) - 0.5) * 2;
    const lip = -radius * 0.02 * Math.pow(t, 6);       // 가장자리가 살짝 처짐
    const c = crown * Math.exp(-(t * t) / 0.05);        // 가운데 솟은 언덕
    return top + n * radius * plateau * (1 - Math.pow(t, 4)) + lip + c;
  };
  // 소품 배치용: (x, z)에서의 윗면 높이와 가장자리까지의 비율 t
  const outlineAt = (a) => {
    const f = (((a / (Math.PI * 2)) % 1) + 1) % 1 * segs;
    const i = Math.floor(f) % segs, k = f - Math.floor(f);
    return outline[i] * (1 - k) + outline[(i + 1) % segs] * k;
  };
  const surface = (x, z) => {
    const t = Math.min(1, Math.hypot(x, z) / outlineAt(Math.atan2(z, x)));
    return { y: topH(x, z, t), t };
  };

  /* --- 윗면: 고원 --- */
  if (capTop) {
    const mossAt = (x, z, t, out) => {
      const n1 = N.noise(x * 0.06, 1.1, z * 0.06), n2 = N.noise(x * 0.17, 4.4, z * 0.17);
      out.copy(COL.moss[0]).lerp(COL.moss[1], n1).lerp(COL.moss[2], n2 * 0.6);
      out.multiplyScalar(0.85 + 0.3 * N.noise(x * 0.4, 8.8, z * 0.4));
      out.lerp(COL.slateLit, Math.pow(t, 5) * 0.6); // 가장자리는 바위가 드러남
      return out;
    };
    const center = push(0, topH(0, 0, 0), 0, mossAt(0, 0, 0, tmp));
    const ringStart = [];
    for (let k = 1; k <= rings; k++) {
      const t = k / rings;
      ringStart.push(pos.length / 3);
      for (let i = 0; i < segs; i++) {
        const a = (i / segs) * Math.PI * 2;
        const jr = k < rings ? (N.noise(i * 0.7, k * 1.3, 2) - 0.5) * 0.04 : 0; // 격자 티 안 나게
        const x = Math.cos(a) * outline[i] * (t + jr), z = Math.sin(a) * outline[i] * (t + jr);
        push(x, topH(x, z, t), z, mossAt(x, z, t, tmp));
      }
    }
    for (let i = 0; i < segs; i++) {
      const i1 = (i + 1) % segs;
      idx.push(center, ringStart[0] + i1, ringStart[0] + i);
    }
    for (let k = 0; k < rings - 1; k++) {
      for (let i = 0; i < segs; i++) {
        const i1 = (i + 1) % segs;
        const A = ringStart[k] + i, B = ringStart[k] + i1, Cc = ringStart[k + 1] + i1, D = ringStart[k + 1] + i;
        idx.push(A, B, Cc, A, Cc, D);
      }
    }
  }

  /* --- 절벽 + 층진 암반 --- */
  // 윗면 가장자리(t=1)와 같은 높이: plateau 항은 0, lip 항만 남음
  const rimY = capTop ? top - radius * 0.02 : top;
  const g = (x) => Math.pow(Math.max(0, 1 - x), taper);
  // 큰 균열: 특정 각도에서 깊게 파인 세로 틈 (높이 구간마다 폭이 다름)
  const cracks = Array.from({ length: capTop ? 4 : 1 }, () => ({
    a: rand() * Math.PI * 2, w: 0.03 + rand() * 0.04, d: 0.12 + rand() * 0.14, u0: rand() * 0.2, u1: 0.35 + rand() * 0.5,
  }));
  const angDist = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

  /** 각도 a, 깊이 비율 u(0=가장자리 위, 1=바닥)에서 절벽 면의 반지름·높이 (+색) */
  function side(a, u, out) {
    const y = rimY - u * depth;
    let f, shade = 1;
    if (cliff > 0 && u <= cliff) {
      f = 1 - 0.05 * (u / cliff);
      out?.copy(COL.slateLit).lerp(COL.slate, u / cliff);
    } else {
      const w = (u - cliff) / (1 - cliff);
      const b = Math.min(bands - 1, Math.floor(w * bands));
      const bw = w * bands - b;
      const gs = g(b / bands) * bandJit[b], ge = g((b + 1) / bands) * bandJit[b + 1];
      f = 0.95 * (gs + (ge - gs) * THREE.MathUtils.smoothstep(bw, 0.62, 1));
      f *= 1 - (1 - (0.4 + 0.6 * lobe(a))) * Math.pow(w, 1.1); // 아래로 갈수록 갈래로 갈라짐
      out?.copy(COL.slate).lerp(COL.basalt, THREE.MathUtils.smoothstep(w, 0, 0.55));
      shade = (bw > 0.62 ? 0.6 : 1) * (bw < 0.1 ? 1.12 : 1) * (1 - 0.45 * w);
    }
    const x0 = Math.cos(a), z0 = Math.sin(a), R0 = outlineAt(a);
    // 주파수를 섞은 바위면: 큰 굴곡 + 중간 결 + 비튼 세로 홈 + 높이로만 변하는 가로 지층 턱
    const big = (N.noise(x0 * 2.2 + 5, y * 0.009, z0 * 2.2) - 0.5) * 2;
    const mid = (N.noise(x0 * R0 * 0.07, y * 0.05, z0 * R0 * 0.07) - 0.5) * 2;
    const warp = mid * 1.6 + big;
    const fl = (N.noise(x0 * flute + warp, y * 0.025, z0 * flute - warp) - 0.5) * 2;
    const strata = (N.noise(3.3, y * 0.11, 7.7) - 0.5) * 2;
    f *= 1 + rough * (0.9 * big + 0.8 * mid + 0.35 * fl) + 0.035 * strata;
    for (const c of cracks) {
      if (u < c.u0 || u > c.u1) continue;
      const k = Math.sin(Math.PI * (u - c.u0) / (c.u1 - c.u0));
      const dd = angDist(a, c.a + 0.05 * mid) / (c.w * (0.6 + 0.6 * k));
      const cut = c.d * k * Math.exp(-dd * dd);
      f *= 1 - cut;
      shade *= 1 - cut * 3; // 균열 안쪽은 어둡게
    }
    if (out) {
      // 가로 지층 색 띠 + 잔 얼룩
      const layer = N.noise(1.1, y * 0.16, 2.2);
      out.multiplyScalar(Math.max(0.15, shade) * (0.82 + 0.3 * layer) * (0.92 + 0.16 * N.noise(x0 * 7, y * 0.2, z0 * 7)));
    }
    return { r: R0 * Math.max(f, 0.02), y };
  }

  const levelStart = [];
  for (let j = 0; j <= levels; j++) {
    const u = Math.pow(j / levels, 1.12);
    levelStart.push(pos.length / 3);
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      let { r, y } = side(a, u, tmp);
      if (j === levels) r = outline[i] * 0.02;
      push(Math.cos(a) * r, y, Math.sin(a) * r, tmp);
    }
  }
  for (let j = 0; j < levels; j++) {
    for (let i = 0; i < segs; i++) {
      const i1 = (i + 1) % segs;
      const P = levelStart[j] + i, Q = levelStart[j] + i1, R = levelStart[j + 1] + i1, S = levelStart[j + 1] + i;
      idx.push(P, Q, S, Q, R, S);
    }
  }
  // 바닥 끝점: 가장 깊은 갈래 쪽으로 치우친 뾰족한 끝
  let bx = 0, bz = 0, bw = 0;
  for (let i = 0; i < segs; i++) { const a = (i / segs) * Math.PI * 2, l = lobe(a); bx += Math.cos(a) * l; bz += Math.sin(a) * l; bw += l; }
  const tip = push((bx / bw) * radius * 0.15, top - depth * 1.12, (bz / bw) * radius * 0.15, tmp.copy(COL.basalt).multiplyScalar(0.4));
  const last = levelStart[levels];
  for (let i = 0; i < segs; i++) idx.push(last + i, last + ((i + 1) % segs), tip);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return { geo, outline, outlineAt, surface, side: (a, u) => side(a, u, null), rimY, underside: (u) => g(u) };
}

/** 다듬은 돌 상자 (폐허·계단·아치용). 비인덱스 + 색 + 법선 */
export function stoneBox(w, h, d, hex = PALETTE.rock.slateLit, k = 1) {
  const geo = new THREE.BoxGeometry(w, h, d).toNonIndexed();
  geo.deleteAttribute('uv');
  const c = C(hex).multiplyScalar(k);
  const col = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < col.length; i += 3) { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

/* ---------- 각기둥 (현무암 기둥, 바위 조각, 크리스탈 공용) ---------- */
/**
 * sides각 기둥. len: 몸통 길이, rad: 반지름, tip: 끝 뾰족한 길이(0이면 평평한 뚜껑).
 * 반환 지오메트리는 비인덱스, 원점이 밑동, +Y 방향으로 자람. aH 속성 = 밑동 0 → 끝 1.
 */
export function prismGeometry(rand, { sides = 6, len, rad, tip = 0, bury = 0.15, jitter = 0.12, taper = 0.9 }) {
  const pos = [], h = [];
  const total = len + tip;
  const yb = -len * bury;
  const base = [], top = [];
  const rot = rand() * Math.PI * 2;
  for (let i = 0; i < sides; i++) {
    const a = rot + (i / sides) * Math.PI * 2;
    const rb = rad * (1 - jitter + rand() * jitter * 2);
    const rt = rb * taper * (1 - jitter * 0.5 + rand() * jitter);
    base.push([Math.cos(a) * rb, yb, Math.sin(a) * rb]);
    top.push([Math.cos(a) * rt, len * (1 - jitter * 0.3 + rand() * jitter * 0.3), Math.sin(a) * rt]);
  }
  const tipP = [(rand() - 0.5) * rad * 0.4, len + tip, (rand() - 0.5) * rad * 0.4];
  const add = (p) => { pos.push(p[0], p[1], p[2]); h.push(Math.max(0, (p[1] - yb) / (total - yb))); };
  for (let i = 0; i < sides; i++) {
    const i1 = (i + 1) % sides;
    // 바깥을 향하는 감김 (P, P', Q), (Q, P', Q')
    add(base[i]); add(top[i]); add(base[i1]);
    add(base[i1]); add(top[i]); add(top[i1]);
    if (tip > 0) { add(top[i]); add(tipP); add(top[i1]); }
  }
  if (tip <= 0) {
    // 평평한 뚜껑 (살짝 기울어진 단면)
    const c = [0, top.reduce((s, p) => s + p[1], 0) / sides, 0];
    for (let i = 0; i < sides; i++) { const i1 = (i + 1) % sides; add(c); add(top[i1]); add(top[i]); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('aH', new THREE.Float32BufferAttribute(h, 1));
  return geo;
}

/** 각기둥을 바위로: aH로 위는 밝고 밑동은 어둡게 색을 굽습니다. */
export function rockPrism(rand, opts, { from = COL.slate, to = COL.slateLit } = {}) {
  const geo = prismGeometry(rand, opts);
  const h = geo.attributes.aH.array;
  const c = new Float32Array(h.length * 3);
  for (let i = 0; i < h.length; i++) {
    tmp.copy(from).lerp(to, h[i]).multiplyScalar(0.35 + 0.65 * Math.pow(h[i], 0.6));
    c[i * 3] = tmp.r; c[i * 3 + 1] = tmp.g; c[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  geo.deleteAttribute('aH');
  geo.computeVertexNormals();
  return geo;
}

export const mergeRock = (geos) => mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false);

/* ---------- 바위 재질 ---------- */
let rockMat = null;
export function rockMaterial() {
  return rockMat ??= makeRockMaterial();
}

/**
 * 바위 셰이더 공장. emissive: 정점 속성 emit(0~1)만큼 창문 불빛처럼 빛남 (uEmit로 밝기 조절)
 * strata: 절벽 지층 띠 세기 (다듬은 돌은 약하게)
 */
export function makeRockMaterial({ emissive = false, strata = 1, fade = false, axis = null } = {}) {
  const defines = {};
  if (emissive) defines.EMIT = '';
  if (fade) defines.FADE = '';                 // uAlpha로 서서히 사라지게 (탑 열림 때 벽판)
  if (axis) defines.AXIS = '';                 // 탑 축 가까이 안쪽을 향한 면(실내 벽)에는 림을 끔
  return new THREE.ShaderMaterial({
    vertexColors: true,
    transparent: fade,
    defines,
    uniforms: {
      ...SHARED,
      uAlpha: { value: 1 },
      uAxis: { value: new THREE.Vector3(axis?.x ?? 0, axis?.r ?? 0, axis?.z ?? 0) },   // (x, 반지름, z)
      uAmbSky: { value: C(PALETTE.rock.ambientSky) },
      uAmbGround: { value: C(PALETTE.rock.ambientGround) },
      uMoonRim: { value: WORLD.moonRim },
      uFill: { value: C(PALETTE.rock.fill) },
      uStrata: { value: strata },
      uVein: { value: 1 },
      uVeinColor: { value: C(PALETTE.crystal.glow) },
      uEmit: { value: 1 },
      uEmitColor: { value: C(PALETTE.crystal.hi) },
    },
    vertexShader: /* glsl */`
      varying vec3 vWorld; varying vec3 vCol; varying vec3 vNrm;
      #ifdef EMIT
        attribute float emit;
        varying float vEmit;
      #endif
      void main() {
        #ifdef EMIT
          vEmit = emit;
        #endif
        vec4 p = vec4(position, 1.);
        vec3 nl = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
          nl = mat3(instanceMatrix) * nl;
        #endif
        vec4 w = modelMatrix * p;
        vWorld = w.xyz;
        vNrm = mat3(modelMatrix) * nl;
        vCol = color;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      ${NOISE}
      ${ATMOSPHERE}
      ${LIGHTS}
      uniform vec3 uAmbSky, uAmbGround, uFill, uEmitColor, uVeinColor;
      uniform float uMoonRim, uStrata, uEmit, uVein, uAlpha;
      uniform vec3 uAxis;
      #ifdef FADE
        #define ALPHA uAlpha
      #else
        #define ALPHA 1.
      #endif
      varying vec3 vWorld; varying vec3 vCol; varying vec3 vNrm;
      #ifdef EMIT
        varying float vEmit;
      #endif
      void main() {
        vec3 v = normalize(cameraPosition - vWorld);
        // 부드러운 법선 + 각진 법선 반반: 깎인 면은 살리되 복셀 계단처럼 보이지 않게
        float ln = length(vNrm);
        vec3 sn = ln > 1e-6 ? vNrm / ln : v;
        vec3 n = normalize(mix(sn, flatNormal(vWorld, v), .5) + 1e-5);
        // 표면 질감: 잔 얼룩 + 높이로만 변하는 가로 지층 띠 (살짝 기울고 흔들림)
        float grain = noise3(vWorld * .35) * .5 + noise3(vWorld * 1.3) * .5;
        float sy = vWorld.y + vWorld.x * .06 + noise3(vWorld * vec3(.02, .0, .02)) * 8.;
        float strata = noise3(vec3(0., sy * .32, 0.)) * .6 + noise3(vec3(2., sy * 1.1, 0.)) * .4;
        float vertical = 1. - abs(n.y);           // 절벽 면에서만 지층이 보이게
        vec3 base = vCol * (.8 + .36 * grain) * mix(1., .45 + 1.05 * strata, vertical * .9 * uStrata);

        vec3 c = base * mix(uAmbGround, uAmbSky, n.y * .5 + .5) * 2.2;
        float ndm = dot(n, uMoonDir);
        c += base * uMoonColor * (max(ndm, 0.) * 1.1 + .1);
        // 카메라 쪽 하늘 반사광: 달 반대편 절벽의 형태가 읽히도록
        vec3 fillDir = normalize(vec3(-uMoonDir.x, .35, -uMoonDir.z));
        c += base * uFill * max(dot(n, fillDir), 0.) * 1.3;
        // 림은 실루엣이 되는 세로 면에만: 비스듬히 보이는 수평 윗면 전체가 하얗게 뜨지 않게
        float rim = pow(1. - max(dot(n, v), 0.), 2.5) * smoothstep(.85, .35, n.y);
        #ifdef AXIS
          // 실내 면(벽·천장): 탑 축에서 반지름 안쪽이면서 바깥을 향하지 않는 면 → 비스듬히 봐도 하얗게 뜨지 않게
          vec2 rel = vWorld.xz - uAxis.xz;
          float dl = max(length(rel), 1e-3);
          rim *= 1. - step(dl, uAxis.y) * (1. - smoothstep(.1, .5, dot(n.xz, rel / dl)));
        #endif
        // 달 쪽을 향한 가장자리에 차가운 림 → 실루엣 분리
        c += uMoonColor * rim * smoothstep(-.4, .5, ndm) * uMoonRim * (.45 + .55 * smoothstep(-.2, .6, n.y + .3));
        c += crystalLight(base, vWorld, n, v, rim);
        // 크리스탈 맥: 절벽 면을 따라 흐르는 가는 발광 줄 (노이즈 등고선, 일부 구역에만)
        if (uVein > 0.) {
          float vn = noise3(vWorld * vec3(.022, .009, .022));
          float wid = .012 + .01 * noise3(vWorld * .06 + 7.);
          float line = 1. - smoothstep(wid * .4, wid, abs(vn - .5));
          float region = smoothstep(.52, .68, noise3(vWorld * .006 + 3.));
          float vein = line * region * smoothstep(.55, .9, vertical) * uVein;
          c += uVeinColor * vein * (1.1 + .35 * sin(uTime * .7 + vWorld.y * .04));
        }
        #ifdef EMIT
          // 창문 불빛: 안쪽에서 새어 나오는 크리스탈 빛 (안개에 덜 묻힘)
          c = mix(c, uEmitColor * uEmit * (.75 + .25 * grain), vEmit);
          gl_FragColor = vec4(applyFog(c, vWorld, 1. - vEmit * .4), ALPHA);
        #else
          gl_FragColor = vec4(applyFog(c, vWorld, 1.), ALPHA);
        #endif
      }`,
  });
}
