// 중앙섬의 집: 섬 한가운데 솟은 거대한 팔각 탑. 장면에서 가장 큰 실루엣이자 주 광원(꼭대기 크리스탈 랜턴).
//  기단(3단 테라스 + 바깥으로 벌어진 석조 기단 + 경사 버팀벽) → 몸통 4개 층(돌출창·발코니·덩굴, 외부 나선 계단)
//  → 머리 3층(거실·서재·작업실, 둘레 회랑) → 마녀모자 지붕(지붕창·굴뚝) → 꼭대기 첨탑 → 크리스탈 랜턴(풍향계).
// 열림 연출(house-interaction.js)을 위해 지붕판·첨탑·랜턴·머리 정면 벽판은 처음부터 독립 메시로,
// 각 메시의 원점을 경첩 위치에 둡니다. 나머지는 한 메시로 합쳐 드로우콜을 아낍니다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from './theme.js';
import { makeRockMaterial } from './terrain.js';
import { crystalMaterial, crystalCluster, lamps, halo } from './crystal.js';
import { addCrystalLight } from './glsl.js';
import { rng } from './utils.js';

const OCT = 8, STEP = (Math.PI * 2) / OCT, HALF = STEP / 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 치수 (사람 키 ≈ 3.5, 문 높이 ≈ 11)
export const HOUSE = {
  terrace: [72, 62, 50],      // 3단 테라스 반지름 (아래 → 위), 단마다 높이 3
  terraceH: 3,
  skirt: [46, 39.5, 10],      // 바깥으로 벌어진 석조 기단: 아래 반지름, 위 반지름, 높이
  shaftR: 33,                 // 몸통 팔각형 꼭짓점 반지름 (꼭대기 기준)
  stories: [26, 28, 26, 30],  // 몸통 4개 층
  batter: 0.18,               // 몸통 아래가 18% 넓은 사다리꼴
  headR: 37,                  // 머리(방 3개) 반지름: 몸통보다 넓게 내밂
  floors: [22, 20, 20],       // 머리: 거실 · 서재 · 작업실
  wall: 1.6,
  eave: 10,
  roofH: 78,
  finial: 14,
  lantern: { R: 10, H: 28 },
  openSides: [7, 0, 1],       // 실내를 들여다볼 정면 쪽 면 (머리 벽판이 열림)
  litRatio: 0.6,
};

export const COL = {
  stone: '#4A4F5A', stone2: '#41464F', trim: '#5C626E', dark: '#2A2E37', quoin: '#565C68',
  roof: '#232834', roof2: '#2C3240', rib: '#3A404C', door: '#14161C',
  vine: '#28382E', leaf: '#33503D', cloth: '#8C93A6',
};

/* ---------- 지오메트리 도우미: 모든 조각은 position · normal · color · emit ---------- */
export function finalize(geo, hex, k = 1, emit = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g.attributes.uv) g.deleteAttribute('uv');
  if (!g.attributes.normal) g.computeVertexNormals();
  const n = g.attributes.position.count;
  const c = new THREE.Color(hex).multiplyScalar(k);
  const col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('emit', new THREE.BufferAttribute(new Float32Array(n).fill(emit), 1));
  return g;
}
export const box = (w, h, d, hex, k, emit) => finalize(new THREE.BoxGeometry(w, h, d), hex, k, emit);
export function at(geo, x, y, z, ry = 0, rx = 0) {
  geo.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')), V(1, 1, 1)));
  return geo;
}
// 팔각 판/뿔대 (꼭짓점이 벽 모서리와 맞도록 회전), y = 아랫면
const octFrustum = (rTop, rBot, h, y, hex, k) => at(finalize(new THREE.CylinderGeometry(rTop, rBot, h, OCT, 1, false, Math.PI / 2 - HALF), hex, k), 0, y + h / 2, 0);
const octSlab = (r, h, y, hex, k) => octFrustum(r, r, h, y, hex, k);

const sideAngle = (i) => i * STEP;
const faceRot = (i) => Math.PI / 2 - sideAngle(i);   // 상자의 +Z를 면 i의 바깥으로
const apothem = (R) => R * Math.cos(HALF);
const sideW = (R) => 2 * R * Math.sin(HALF);
// 면 i, 반지름 d에 놓기
const onSide = (geo, i, d, y) => at(geo, Math.cos(sideAngle(i)) * d, y, Math.sin(sideAngle(i)) * d, faceRot(i));

/** 볼록 육면체(아래 4점 + normal 방향 두께). 면 방향은 늘 바깥을 향하게 */
function slabQuad(p0, p1, p2, p3, normal, t) {
  const q = [p0, p1, p2, p3].map((p) => p.clone().addScaledVector(normal, t));
  const pts = [p0, p1, p2, p3, ...q];
  const center = pts.reduce((s, p) => s.add(p), V(0, 0, 0)).multiplyScalar(1 / 8);
  const faces = [[0, 1, 2, 3], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]];
  const pos = [];
  const tri = (a, b, c) => {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    const fc = a.clone().add(b).add(c).multiplyScalar(1 / 3);
    if (n.dot(fc.sub(center)) < 0) [b, c] = [c, b];
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  for (const f of faces) { tri(pts[f[0]], pts[f[1]], pts[f[2]]); tri(pts[f[0]], pts[f[2]], pts[f[3]]); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/* ---------- 창·문 ---------- */
/**
 * 개구부 하나를 parts에 추가 (패널 로컬 좌표, +Z가 바깥, fz = 벽 바깥면).
 * o: { k: 'rect'|'arch'|'round'|'door', w, h, x, y(가운데), lit }
 */
function opening(parts, o, fz) {
  const lit = o.lit;
  const glass = (w, h, x, y) => parts.push(at(box(w, h, 0.2, COL.door, 1, lit), x, y, fz + 0.04));
  const trim = (w, h, d, x, y, z = 0.3) => parts.push(at(box(w, h, d, COL.trim), x, y, fz + z));
  const { w, h, x, y } = o;
  if (o.k === 'door') {
    parts.push(at(box(w, h, 0.5, COL.door), x, y, fz + 0.05));
    glass(0.35, h * 0.9, x, y - h * 0.03);                         // 문틈으로 새는 빛
    glass(w * 0.6, 1.5, x, y + h / 2 + 1.1);                        // 문 위 채광창
    trim(w + 2.6, 1.4, 1.2, x, y + h / 2 + 2.6, 0.5);
    for (const s of [-1, 1]) trim(1.2, h + 1.8, 1.1, x + s * (w / 2 + 0.7), y + 0.9, 0.45);
  } else if (o.k === 'round') {
    parts.push(at(finalize(new THREE.CylinderGeometry(w / 2, w / 2, 0.2, 18).rotateX(Math.PI / 2), COL.door, 1, lit), x, y, fz + 0.04));
    parts.push(at(finalize(new THREE.TorusGeometry(w / 2 + 0.35, Math.max(0.3, w * 0.07), 6, 18), COL.trim), x, y, fz + 0.3));
    if (w > 3) { trim(w, 0.35, 0.4, x, y, 0.12); trim(0.35, w, 0.4, x, y, 0.12); }
  } else {
    glass(w, h, x, y);
    if (o.k === 'arch') {                                           // 계단식 아치 머리 + 쐐기돌
      glass(w * 0.68, w * 0.28, x, y + h / 2 + w * 0.14);
      glass(w * 0.34, w * 0.2, x, y + h / 2 + w * 0.38);
      trim(Math.max(0.9, w * 0.28), w * 0.36, 0.9, x, y + h / 2 + w * 0.62, 0.35);
    } else {
      trim(w + 0.9, 0.7, 0.9, x, y + h / 2 + 0.35, 0.35);           // 인방
    }
    if (w > 2.6) trim(0.32, h, 0.35, x, y, 0.1);                    // 세로 창살
    if (h > 6) trim(w, 0.3, 0.35, x, y + h * 0.15, 0.1);            // 가로 창살
    trim(w + 1.2, 0.6, 1.1, x, y - h / 2 - 0.3, 0.5);               // 창턱
  }
}

/** 벽판 하나 (원점 = 아래 가운데, +Z가 바깥). openings: 개구부 목록 */
function wallPanel(R, h, openings, shade = 1) {
  const t = HOUSE.wall, fz = t / 2;
  const parts = [at(box(sideW(R) + 0.4, h, t, COL.stone, shade), 0, h / 2, 0)];
  for (const o of openings) opening(parts, o, fz);
  return mergeGeometries(parts, false);
}

/* ---------- 층·면별 창 배치: 바둑판 반복 없이, 층마다 모양·크기·개수가 다름 ---------- */
// 각 함수는 (면 i, 난수) → 개구부 목록. y는 패널 아래에서의 높이
const LAYOUT = {
  // 몸통 1층: 정면 문, 옆은 작은 네모 창 한 쌍, 뒤쪽은 막힌 벽
  s0: (i) => i === 0 ? [{ k: 'door', w: 7, h: 11, x: 0, y: 5.5 }]
    : i === 1 || i === 7 ? [{ k: 'rect', w: 2, h: 2.4, x: -2.4, y: 15 }, { k: 'rect', w: 2, h: 2.4, x: 2.4, y: 15 }]
    : i === 2 || i === 6 ? [{ k: 'rect', w: 1.6, h: 7, x: 0, y: 14 }]
    : i === 4 ? [{ k: 'rect', w: 2.2, h: 2.2, x: 1.5, y: 18 }] : [],
  // 몸통 2층: 정면 높은 아치창, 2·6번 면은 돌출창(별도 구조) 뒤의 큰 창, 작은 둥근 창
  s1: (i) => i === 0 ? [{ k: 'arch', w: 3.6, h: 10, x: 0, y: 14 }]
    : i === 2 || i === 6 ? [{ k: 'rect', w: 5, h: 7, x: 0, y: 12 }]
    : i === 3 || i === 5 ? [{ k: 'round', w: 3, h: 3, x: 0, y: 19 }]
    : [{ k: 'rect', w: 1.6, h: 8, x: i % 2 ? -1.8 : 1.8, y: 13 }],
  // 몸통 3층: 정면 쌍아치창, 1·5번 면 발코니 문, 나머지는 드문드문
  s2: (i) => i === 0 ? [{ k: 'arch', w: 2.2, h: 6, x: -2.6, y: 13 }, { k: 'arch', w: 2.2, h: 6, x: 2.6, y: 13 }]
    : i === 1 || i === 5 ? [{ k: 'arch', w: 3.2, h: 8, x: 0, y: 5.5 }]
    : i === 3 || i === 7 ? [{ k: 'rect', w: 2.4, h: 2.4, x: 0, y: 16 }] : i === 4 ? [{ k: 'rect', w: 1.6, h: 6, x: 0, y: 14 }] : [],
  // 몸통 4층: 짝수 면 둥근 창, 홀수 면 가는 창, 정면 세 갈래 창
  s3: (i) => i === 0 ? [-2.6, 0, 2.6].map((x, k) => ({ k: 'arch', w: 1.6, h: k === 1 ? 10 : 8, x, y: 15 }))
    : i % 2 === 0 ? [{ k: 'round', w: 4.4, h: 4.4, x: 0, y: 17 }] : [{ k: 'rect', w: 1.4, h: 9, x: 0, y: 15 }],
  // 머리: 거실 = 큰 아치창, 서재 = 좁은 창 한 쌍, 작업실 = 넓은 창 두 개(정면은 큰 둥근 창)
  h0: (i) => i === 3 || i === 5 ? [{ k: 'arch', w: 3, h: 8, x: -3.2, y: 10 }, { k: 'arch', w: 3, h: 8, x: 3.2, y: 10 }] : [{ k: 'arch', w: 5, h: 10, x: 0, y: 10 }],
  h1: () => [{ k: 'rect', w: 2, h: 8, x: -3, y: 10 }, { k: 'rect', w: 2, h: 8, x: 3, y: 10 }],
  h2: (i) => i === 0 ? [{ k: 'round', w: 11, h: 11, x: 0, y: 11 }] : [{ k: 'rect', w: 5.6, h: 9, x: -4, y: 11 }, { k: 'rect', w: 5.6, h: 9, x: 4, y: 11 }],
};
// 불 켜기: 60%만. 정면 머리층(실내를 보여줄 곳)은 켜 둠
function lightUp(list, rand, always = false) {
  return list.map((o) => ({ ...o, lit: o.k === 'door' ? 0 : always || rand() < HOUSE.litRatio ? 0.85 + rand() * 0.3 : 0.06 }));
}

/* ---------- 지붕 ---------- */
/** 마녀모자형 지붕 한 면 (i번 면). extra(prof, a)로 지붕창·굴뚝 등을 함께 붙임 */
function roofFace(i, R, eaveY, roofH, tiers, rand, extra) {
  const a = sideAngle(i);
  const prof = (ang, s) => {
    const rr = R * Math.pow(1 - s, 1.35);
    return V(Math.cos(ang) * rr, eaveY + s * roofH, Math.sin(ang) * rr);
  };
  const parts = [];
  for (let k = 0; k < tiers; k++) {
    const s0 = k / tiers, s1 = Math.min(0.985, (k + 1) / tiers + 0.03);
    const L0 = prof(a - HALF, s0), R0 = prof(a + HALF, s0), L1 = prof(a - HALF, s1), R1 = prof(a + HALF, s1);
    const nrm = new THREE.Vector3().subVectors(R0, L0).cross(new THREE.Vector3().subVectors(L1, L0)).normalize();
    if (nrm.y < 0) nrm.negate();
    const lip = nrm.clone().multiplyScalar(R * 0.02);
    parts.push(finalize(slabQuad(L0.add(lip), R0.add(lip), R1, L1, nrm, R * 0.04), k % 2 ? COL.roof2 : COL.roof, 1 + (rand() - 0.5) * 0.18));
  }
  // 모서리 마룻대: 왼쪽 모서리를 따라 처마에서 꼭대기까지 굵은 띠
  for (let k = 0; k < tiers; k++) {
    const p0 = prof(a - HALF, k / tiers), p1 = prof(a - HALF, (k + 1) / tiers);
    const len = p0.distanceTo(p1), mid = p0.clone().add(p1).multiplyScalar(0.5);
    const g = box(R * 0.05, len + 0.4, R * 0.05, COL.rib);
    g.applyMatrix4(new THREE.Matrix4().compose(mid.addScaledVector(V(Math.cos(a - HALF), 0.3, Math.sin(a - HALF)).normalize(), R * 0.04),
      new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), p1.clone().sub(p0).normalize()), V(1, 1, 1)));
    parts.push(g);
  }
  if (extra) parts.push(...extra(prof, a, i));
  const L = prof(a - HALF, 0), Rr = prof(a + HALF, 0);
  return { geo: mergeGeometries(parts, false), mid: L.clone().add(Rr).multiplyScalar(0.5), hinge: Rr.sub(L).normalize(), out: V(Math.cos(a), 0, Math.sin(a)) };
}

/** 지붕창(도머): 지붕면에 박힌 작은 집 모양 + 불 켜진 창 */
function dormer(prof, a, i, s, rand) {
  const p = prof(a, s), W = 7, Hh = 7, D = 9;
  const parts = [
    at(box(W, Hh, D, COL.stone, 0.92), 0, Hh / 2, -D / 2 + 1),
    at(box(W * 0.5, Hh * 0.55, 0.2, COL.door, 1, rand() < 0.75 ? 1 : 0.06), 0, Hh * 0.5, 1.12),
    at(box(W * 0.62, 0.45, 0.8, COL.trim), 0, Hh * 0.2, 1.3),
    at(finalize(new THREE.ConeGeometry(W * 0.78, 5.5, 4).rotateY(Math.PI / 4).scale(1, 1, 1.45), COL.roof), 0, Hh + 2.6, -D / 2 + 1),
  ];
  const g = mergeGeometries(parts, false);
  return at(g, p.x, p.y - 1.5, p.z, faceRot(i));
}

/* ---------- 부속 건물 ---------- */
/** 2층 팔각 집 + 마녀모자 지붕 + 불 켜진 창 (정적, 한 지오메트리) */
function annex(rand, R, floors, roofH) {
  const parts = [octSlab(R + 1.5, 2, -1, COL.dark, 1.1)];
  let y = 0;
  floors.forEach((h, f) => {
    for (let i = 0; i < OCT; i++) {
      const ops = (i + f) % 3 === 0 ? [] : [{ k: f ? 'rect' : 'arch', w: 1.8, h: f ? 3 : 4.4, x: 0, y: h * 0.55 }];
      parts.push(onSide(wallPanel(R, h, lightUp(ops, rand), 0.9 + rand() * 0.08), i, apothem(R) - HOUSE.wall / 2, y + 1));
    }
    y += h;
    parts.push(octSlab(R + 0.8, 1, y, COL.trim));
  });
  for (let i = 0; i < OCT; i++) parts.push(roofFace(i, R + 3, y + 1.5, roofH, 4, rand).geo);
  return mergeGeometries(parts, false);
}

/* ======================================================================= */
export function createHouse({ mobile = false } = {}) {
  const H = HOUSE, rand = rng(808);
  // 탑은 섬 한가운데(월드 x=z=0)에 서므로 축은 원점. 머리 반지름 안쪽의 안쪽면(실내 벽)만 림을 끔
  const mat = makeRockMaterial({ emissive: true, strata: 0.3, axis: { x: 0, z: 0, r: H.headR - 0.5 } });
  mat.uniforms.uMoonRim.value = 2.2;   // 하늘을 배경으로 실루엣이 또렷하게: 달 쪽 가장자리 림 강화
  mat.uniforms.uEmit.value = 2.1;      // 창 불빛이 블룸 임계값을 확실히 넘도록
  mat.uniforms.uVein.value = 0;        // 다듬은 돌에는 크리스탈 맥 없음
  mat.uniforms.uEmitColor.value.set(PALETTE.crystal.hi).lerp(new THREE.Color(PALETTE.crystal.glow), 0.3); // 핑크빛 흰색
  const group = new THREE.Group();
  group.name = 'house';
  const st = [];
  const lampPts = [];

  /* --- 기단: 3단 테라스 + 정면 계단 --- */
  const TH = H.terraceH;
  st.push(octSlab(H.terrace[0], TH + 16, -16, COL.dark, 1.15));
  st.push(octSlab(H.terrace[1], TH, TH, COL.stone2));
  st.push(octSlab(H.terrace[2], TH, TH * 2, COL.stone));
  const y0 = TH * 3;
  for (let k = 0; k < 20; k++) st.push(at(box(18 - k * 0.1, 0.9, 1.6, COL.stone, 0.95), H.terrace[2] - 2 + k * 1.25, y0 - 0.45 * (k + 1), 0, Math.PI / 2));
  // 바깥으로 벌어진 석조 기단 + 기단 위로 오르는 정면 계단
  const [skB, skT, skH] = H.skirt;
  st.push(octFrustum(skT, skB, skH, y0, COL.stone2, 0.95));
  st.push(octSlab(skT + 1.2, 1.2, y0 + skH - 0.6, COL.trim));
  for (let k = 0; k < 10; k++) st.push(at(box(12, 1, 1.4, COL.stone, 0.98), apothem(skB) + 1.5 - k * 0.85, y0 + 0.5 + k, 0, Math.PI / 2));

  /* --- 몸통 (사다리꼴 변형을 위해 따로 모음) --- */
  const SR = H.shaftR;
  const sh = [];
  const ys = y0 + skH;
  let y = ys;
  const storyY = [];
  H.stories.forEach((h, k) => {
    storyY.push(y);
    for (let i = 0; i < OCT; i++) {
      const ops = lightUp(LAYOUT['s' + k](i), rand);
      sh.push(onSide(wallPanel(SR, h, ops, 0.92 + rand() * 0.1 - k * 0.015), i, apothem(SR) - H.wall / 2, y));
    }
    y += h;
    sh.push(octSlab(SR + 1.5, 1.6, y - 0.8, COL.trim));       // 층 사이 돌 몰딩 띠
    sh.push(octSlab(SR + 0.8, 0.6, y - 1.6, COL.dark, 1.3));  // 띠 아래 그림자 홈
  });
  const shaftTop = y;
  // 모서리 석재: 크고 작은 돌을 엇갈려 쌓음
  for (let i = 0; i < OCT; i++) {
    const c = sideAngle(i) + HALF;
    for (let yy = ys, k = 0; yy < shaftTop - 1; yy += 3.1, k++) {
      const big = k % 2 === 0;
      sh.push(at(box(big ? 3.6 : 2.6, 2.9, big ? 2.6 : 3.6, COL.quoin, 0.92 + rand() * 0.12), Math.cos(c) * SR, yy + 1.45, Math.sin(c) * SR, -c));
    }
  }
  // 경사 버팀벽 8개: 모서리에서 바깥으로 벌어져 기단에 박힘
  for (let i = 0; i < OCT; i++) {
    const c = sideAngle(i) + HALF, d = V(Math.cos(c), 0, Math.sin(c)), t = V(-Math.sin(c), 0, Math.cos(c));
    const P = (r, yy) => d.clone().multiplyScalar(r).setY(yy).addScaledVector(t, -2);
    sh.push(finalize(slabQuad(P(SR, y0), P(SR + 12, y0), P(SR + 1.5, ys + 34), P(SR, ys + 34), t, 4), COL.stone2, 0.9));
  }
  // 돌출창(베이 윈도우): 2층의 2·6번 면
  for (const i of [2, 6]) {
    const parts = [
      at(box(8, 11, 4, COL.stone, 0.96), 0, 5.5, 0),
      at(box(5.6, 7, 0.2, COL.door, 1, 1), 0, 6, 2.05),
      at(box(0.4, 7, 0.4, COL.trim), 0, 6, 2.2),
      ...[-1, 1].map((s) => at(box(0.2, 7, 2.2, COL.door, 1, 0.9), s * 4.05, 6, 0.4)),
      at(box(9, 0.8, 5, COL.trim), 0, -0.4, 0),
      at(finalize(new THREE.ConeGeometry(4.2, 2.8, 4).rotateY(Math.PI / 4).rotateX(Math.PI).scale(1.4, 1, 0.8), COL.stone2, 0.9), 0, -2.2, 0),
      at(finalize(new THREE.ConeGeometry(6.4, 4.5, 4).rotateY(Math.PI / 4).scale(1.05, 1, 0.65), COL.roof), 0, 13.2, -0.3),
    ];
    sh.push(onSide(mergeGeometries(parts, false), i, apothem(SR) + 2, storyY[1] + 7));
  }
  // 작은 발코니: 3층의 1·5번 면 (발코니 문 앞)
  for (const i of [1, 5]) {
    const parts = [at(box(9, 0.8, 4.6, COL.trim), 0, 0, 0), at(box(9.4, 0.4, 0.4, COL.trim), 0, 3.4, 2.1)];
    for (const x of [-4.3, -2.15, 0, 2.15, 4.3]) parts.push(at(box(0.35, 3.2, 0.35, COL.trim), x, 1.8, 2.1));
    for (const s of [-1, 1]) parts.push(at(box(0.4, 0.4, 4.4, COL.trim), s * 4.5, 3.4, 0));
    for (const s of [-1, 1]) parts.push(at(box(1.2, 2.6, 2.4, COL.stone2), s * 3.4, -1.6, -0.6));
    sh.push(onSide(mergeGeometries(parts, false), i, apothem(SR) + 2.2, storyY[2] + 1.2));
    lampPts.push(V(Math.cos(sideAngle(i)) * (apothem(SR) + 4.3), storyY[2] + 5.2, Math.sin(sideAngle(i)) * (apothem(SR) + 4.3)));
  }
  // 외부 나선 계단: 테라스에서 몸통을 감아 머리 아래 회랑까지 + 바깥 난간 + 등불
  {
    const steps = mobile ? 100 : 160, turns = 1.3, r = SR + 5;
    const a0 = Math.PI * 0.35;
    let prev = null;
    for (let k = 0; k < steps; k++) {
      const tt = k / (steps - 1);
      const a = a0 + tt * turns * Math.PI * 2;
      const yy = ys + tt * (shaftTop - ys - 4);
      sh.push(at(box(6, 0.9, 2.6, COL.stone, 0.95), Math.cos(a) * r, yy, Math.sin(a) * r, -a));
      sh.push(at(box(1.2, 1.2, 1.2, COL.stone2), Math.cos(a) * (r - 1.2), yy - 1, Math.sin(a) * (r - 1.2), -a)); // 받침 돌
      const rail = V(Math.cos(a) * (r + 2.8), yy + 3, Math.sin(a) * (r + 2.8));
      if (k % 5 === 0) sh.push(at(box(0.45, 3, 0.45, COL.trim), rail.x, yy + 1.5, rail.z));
      if (prev) {                                                           // 난간대: 이전 계단과 잇는 막대
        const len = prev.distanceTo(rail), mid = prev.clone().add(rail).multiplyScalar(0.5);
        const g = box(0.3, len, 0.3, COL.trim);
        g.applyMatrix4(new THREE.Matrix4().compose(mid, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), rail.clone().sub(prev).normalize()), V(1, 1, 1)));
        sh.push(g);
      }
      prev = rail;
      if (k % 10 === 5) lampPts.push(V(rail.x, yy + 4.2, rail.z));
    }
  }
  // 사다리꼴 변형: 높이에 따라 수평 크기를 줄임 (바닥 1 + batter → 꼭대기 1)
  const batter = (yy) => 1 + H.batter * (1 - THREE.MathUtils.clamp((yy - ys) / (shaftTop - ys), 0, 1));
  {
    const g = mergeGeometries(sh, false), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const s = batter(p.getY(i)); p.setX(i, p.getX(i) * s); p.setZ(i, p.getZ(i) * s); }
    g.computeVertexNormals();
    lampPts.forEach((q) => { const s = batter(q.y); q.x *= s; q.z *= s; });
    st.push(g);
  }
  // 몸통 → 머리 사이 까치발
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + HALF / 2, r = SR + 1.2;
    st.push(at(box(2.4, 6, 4.6, COL.trim, 0.9), Math.cos(a) * r, shaftTop - 3, Math.sin(a) * r, -a + Math.PI / 2));
  }

  /* --- 머리: 거실 · 서재 · 작업실 (정면 3면의 벽판은 열리는 독립 메시) --- */
  const HR = H.headR;
  const floorY = [shaftTop];
  for (const f of H.floors) floorY.push(floorY[floorY.length - 1] + f);
  const headTop = floorY[3];
  // 둘레 회랑 + 난간 (머리 아래, 그리고 작업실 아래에도 좁은 난간 발코니)
  const gallery = (r, yy, posts) => {
    st.push(octSlab(r + 0.2, 1.4, yy - 1.4, COL.stone, 0.95));
    for (let i = 0; i < OCT; i++) {
      const a = sideAngle(i), rr = apothem(r);
      st.push(at(box(sideW(r), 0.5, 0.5, COL.trim), Math.cos(a) * rr, yy + 2.6, Math.sin(a) * rr, faceRot(i)));
      for (let p = 0; p < posts; p++) {
        const c = a - HALF + ((p + 0.5) / posts) * STEP;
        st.push(at(box(0.45, 2.6, 0.45, COL.trim), Math.cos(c) * r * 0.97, yy + 1.3, Math.sin(c) * r * 0.97));
      }
    }
  };
  gallery(HR + 6, shaftTop, 4);
  gallery(HR + 3.2, floorY[2], 5);
  const kinds = ['h0', 'h1', 'h2'];
  for (let f = 0; f < 3; f++) {
    for (let i = 0; i < OCT; i++) {
      if (H.openSides.includes(i)) continue;
      st.push(onSide(wallPanel(HR, H.floors[f], lightUp(LAYOUT[kinds[f]](i), rand), 0.95 + rand() * 0.08 - f * 0.02), i, apothem(HR) - H.wall / 2, floorY[f]));
    }
  }
  // 머리 모서리 석재. 열리는 두 면 사이 모서리(7|0, 0|1)는 따로 모아 벽판과 함께 사라지게 (단면 가운데를 가리지 않게)
  const frontQ = [];
  for (let i = 0; i < OCT; i++) {
    const c = sideAngle(i) + HALF;
    const between = H.openSides.includes(i) && H.openSides.includes((i + 1) % OCT);
    for (let yy = shaftTop, k = 0; yy < headTop; yy += 3.1, k++) {
      const big = k % 2 === 0;
      (between ? frontQ : st).push(at(box(big ? 3.2 : 2.3, 2.9, big ? 2.3 : 3.2, COL.quoin, 0.95), Math.cos(c) * HR, yy + 1.45, Math.sin(c) * HR, -c));
    }
  }
  for (const yy of [floorY[1], floorY[2]]) {
    st.push(octSlab(HR - 0.6, 1.2, yy - 0.6, COL.dark, 1.2));   // 실내 바닥
    st.push(octSlab(HR + 1.2, 1.2, yy - 0.6, COL.trim));       // 바깥 몰딩 띠
  }
  st.push(octSlab(HR - 0.6, 1.2, shaftTop - 0.6, COL.dark, 1.2));
  st.push(octSlab(HR + 1.8, 2.6, headTop, COL.trim));          // 처마 띠
  st.push(octSlab(HR + 1.0, 0.8, headTop - 0.8, COL.dark, 1.3));

  /* --- 부속 건물 2채 + 줄에 걸린 등불 --- */
  const annexes = [[1.45, 11, [14, 12], 22], [-1.85, 9, [12], 18]];
  for (const [a, R, fl, rh] of annexes) {
    const r = H.terrace[1];
    st.push(at(annex(rand, R, fl, rh), Math.cos(a) * r, TH, Math.sin(a) * r, -a));
  }
  // 회랑 난간 → 첫 부속 건물 지붕 끝으로 늘어진 줄 등불
  {
    const a = annexes[0][0], r = H.terrace[1];
    const A = V(Math.cos(0.75) * (HR + 6), shaftTop + 2.6, Math.sin(0.75) * (HR + 6));
    const B = V(Math.cos(a) * r, TH + 14 + 12 + 1.5 + annexes[0][3] * 0.6, Math.sin(a) * r);
    const N = 18, sag = 14;
    let prev = A;
    for (let k = 1; k <= N; k++) {
      const t = k / N, p = A.clone().lerp(B, t);
      p.y -= sag * 4 * t * (1 - t);
      const len = prev.distanceTo(p), mid = prev.clone().add(p).multiplyScalar(0.5);
      const g = box(0.12, len, 0.12, COL.dark);
      g.applyMatrix4(new THREE.Matrix4().compose(mid, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), p.clone().sub(prev).normalize()), V(1, 1, 1)));
      st.push(g);
      if (k < N) lampPts.push(p.clone().setY(p.y - 0.6));
      prev = p;
    }
  }

  const staticMesh = new THREE.Mesh(mergeGeometries(st, false), mat);
  group.add(staticMesh);

  /* --- 열리는 머리 벽판: 원점 = 바닥 경첩, rotation.x로 바깥으로 기울며 사라짐 --- */
  // 같은 셰이더 + 투명도(uAlpha)만 다른 재질. 밝기 관련 uniform은 탑 재질과 같은 객체를 공유 (겉모습 동일)
  const panelMat = makeRockMaterial({ emissive: true, strata: 0.3, fade: true, axis: { x: 0, z: 0, r: H.headR - 0.5 } });
  for (const k of ['uMoonRim', 'uEmit', 'uVein', 'uEmitColor', 'uFill', 'uStrata', 'uAxis']) panelMat.uniforms[k] = mat.uniforms[k];
  const panels = [];
  const frontQuoins = new THREE.Mesh(mergeGeometries(frontQ, false), panelMat);
  group.add(frontQuoins);
  for (let f = 0; f < 3; f++) {
    for (const i of H.openSides) {
      const m = new THREE.Mesh(wallPanel(HR, H.floors[f], lightUp(LAYOUT[kinds[f]](i), rand, true), 0.98 - f * 0.02), panelMat);
      const a = sideAngle(i), d = apothem(HR) - H.wall / 2;
      m.position.set(Math.cos(a) * d, floorY[f], Math.sin(a) * d);
      m.rotation.order = 'YXZ';
      m.rotation.y = faceRot(i);
      m.userData = { floor: f, side: i, delay: (2 - f) * 0.08 + H.openSides.indexOf(i) * 0.05 };
      panels.push(m);
      group.add(m);
    }
  }

  /* --- 지붕판 8장 (지붕창 3개 · 굴뚝 1개 포함): 원점 = 처마 가운데(경첩) --- */
  const roof = [];
  const eaveY = headTop + 2.6;
  const apexY = eaveY + H.roofH;
  let chimneyTop = null;
  for (let i = 0; i < OCT; i++) {
    const extra = (prof, a) => {
      const out = [];
      if (i === 1 || i === 7) out.push(dormer(prof, a, i, 0.22, rand));
      if (i === 4) out.push(dormer(prof, a, i, 0.3, rand));
      if (i === 2) {
        const p = prof(a, 0.3), x = p.x * 0.8, z = p.z * 0.8;
        out.push(at(box(5, 24, 5, COL.stone, 0.9), x, p.y + 9, z), at(box(6.6, 1.6, 6.6, COL.trim), x, p.y + 21, z), at(box(3.6, 1.2, 3.6, COL.dark), x, p.y + 22.2, z));
        chimneyTop = V(x, p.y + 23, z);
      }
      return out;
    };
    const f = roofFace(i, HR + H.eave, eaveY, H.roofH, 10, rand, extra);
    f.geo.translate(-f.mid.x, -f.mid.y, -f.mid.z);
    const m = new THREE.Mesh(f.geo, mat);
    m.position.copy(f.mid);
    m.userData = { hinge: f.hinge, out: f.out, delay: 0.1 + i * 0.04, base: f.mid.clone() };
    roof.push(m);
    group.add(m);
  }

  /* --- 꼭대기 첨탑 + 크리스탈 랜턴 + 풍향계 (랜턴이 장면에서 가장 밝은 광원) --- */
  const spire = new THREE.Mesh(mergeGeometries([
    at(finalize(new THREE.CylinderGeometry(1.4, 3.2, H.finial, OCT), COL.trim), 0, H.finial / 2, 0),
    at(finalize(new THREE.CylinderGeometry(4.8, 4.8, 1.2, OCT), COL.trim), 0, 1.4, 0),
    at(finalize(new THREE.SphereGeometry(2.2, 8, 6), COL.trim, 1.1), 0, H.finial * 0.55, 0),
  ], false), mat);
  spire.position.set(0, apexY - 2, 0);
  spire.userData = { delay: 0, base: spire.position.clone() };
  group.add(spire);

  const { R: LR, H: LH } = H.lantern;
  const lanternY = apexY - 2 + H.finial;
  const lantern = new THREE.Group();
  lantern.position.set(0, lanternY, 0);
  const cage = [];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    cage.push(at(box(1.1, LH, 1.1, COL.trim), Math.cos(a) * LR, LH / 2, Math.sin(a) * LR));
  }
  cage.push(octSlab(LR + 1.8, 1.4, 0, COL.trim), octSlab(LR + 1.5, 1, LH - 0.5, COL.trim));
  cage.push(at(finalize(new THREE.ConeGeometry(LR + 3, 12, OCT), COL.roof), 0, LH + 6.4, 0));
  // 풍향계: 꼭대기 막대 + 화살 + 꼬리 깃 + 방위 십자
  const vy = LH + 12.4;
  cage.push(at(box(0.4, 9, 0.4, COL.trim), 0, vy + 4.5, 0));
  cage.push(at(box(9, 0.35, 0.35, COL.trim), 0, vy + 7, 0, 0.6));
  cage.push(at(box(0.2, 2.4, 3, COL.trim), Math.cos(0.6) * -4.2, vy + 7, Math.sin(0.6) * 4.2, 0.6 + Math.PI / 2));
  cage.push(at(box(5, 0.25, 0.25, COL.trim), 0, vy + 3.4, 0), at(box(0.25, 0.25, 5, COL.trim), 0, vy + 3.4, 0));
  lantern.add(new THREE.Mesh(mergeGeometries(cage, false), mat));
  const lanternCrystal = new THREE.Mesh(crystalCluster(rand, [
    { pos: V(0, 1.6, 0), dir: V(0.04, 1, 0), len: 18, rad: 4, tip: 6, pow: 1 },
    { pos: V(2.4, 1.6, 0.8), dir: V(0.5, 1, 0.2), len: 10, rad: 2.4, tip: 3.6, pow: 0.9 },
    { pos: V(-2.4, 1.6, -0.8), dir: V(-0.45, 1, -0.3), len: 9, rad: 2.2, tip: 3.2, pow: 0.9 },
    { pos: V(0.6, 1.6, -2.6), dir: V(0.1, 1, -0.5), len: 7, rad: 1.9, tip: 2.8, pow: 0.9 },
    { pos: V(-0.8, 1.6, 2.6), dir: V(-0.15, 1, 0.5), len: 6, rad: 1.7, tip: 2.4, pow: 0.9 },
  ]), crystalMaterial(7));
  lantern.add(lanternCrystal);
  lantern.userData = { delay: 0, base: lantern.position.clone() };
  group.add(lantern);

  // 깃발: 위쪽 회랑 난간 한 모서리의 깃대
  {
    const a = sideAngle(1) + HALF, r = HR + 3.4, yy = floorY[2];
    const flag = [at(box(0.5, 16, 0.5, COL.trim), 0, 8, 0)];
    const shape = new THREE.Shape([new THREE.Vector2(0, 0), new THREE.Vector2(9, -2.2), new THREE.Vector2(0, -4.6)]);
    flag.push(at(finalize(new THREE.ExtrudeGeometry(shape, { depth: 0.15, bevelEnabled: false }), COL.cloth, 0.9), 0.2, 15.6, 0));
    group.add(new THREE.Mesh(at(mergeGeometries(flag, false), Math.cos(a) * r, yy, Math.sin(a) * r, -a - 0.4), mat));
  }

  // 등불 · 랜턴 후광
  const doorX = apothem(skB) + 3;
  lampPts.push(V(doorX, y0 + 4, -7.5), V(doorX, y0 + 4, 7.5));
  group.add(lamps(rand, lampPts, { size: 0.9, strength: 2.4 }));
  group.add(halo({ pos: V(0, lanternY + 12, 0), size: 160, strength: 0.26, round: true }));

  const towerHeight = lanternY + LH + 12.4 + 9;  // 기단 바닥(로컬 0)부터 풍향계 끝까지

  return {
    group, mat, panelMat, staticMesh, panels, frontQuoins, roof, spire, lantern, lanternCrystal,
    floorY, headTop, apexY, towerHeight, terraceTop: y0, headR: HR, openSides: H.openSides,
    eaveY, windowLocal: V(0, floorY[1] + 6, 0),
    lanternLocal: V(0, lanternY + 11, 0),
    chimneyLocal: chimneyTop,
    /** 배치 후 호출: 광원 등록 (월드 좌표 필요) */
    addLights(heroCam) {
      group.updateMatrixWorld(true);
      const w = (v) => v.clone().applyMatrix4(group.matrixWorld);
      // 랜턴: 장면의 키 라이트. 지붕과 머리 위쪽만 물들이도록 범위를 제한 (탑 전체가 핑크로 물들지 않게)
      this.lanternLight = addCrystalLight(w(this.lanternLocal), PALETTE.crystal.glow, 3.2, 95);
      // 창에서 새어 나온 약한 빛: 회랑과 테라스 바닥만 살짝
      this.windowLight = addCrystalLight(w(V(0, shaftTop + 4, 0)), PALETTE.crystal.hi, 0.35, 60);
      this.windowLightBase = w(V(0, shaftTop + 4, 0));   // 열리면 실내 가운데로 옮겨 방을 밝힘
      this.baseLight = addCrystalLight(w(V(0, y0 + 14, 0)), PALETTE.crystal.hi, 0.3, 55);
      if (heroCam) {
        const top = w(V(0, headTop + H.roofH * 0.5, 0));
        const away = top.clone().sub(heroCam).setY(0).normalize();
        const back = halo({ pos: top.clone().addScaledVector(away, 120), size: 520, strength: 0.06, color: PALETTE.moon.color });
        back.renderOrder = -1;
        group.parent.add(back);
      }
    },
    pickables: [staticMesh, frontQuoins, ...panels, ...roof, spire],
  };
}
