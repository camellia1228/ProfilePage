// 중앙섬의 집: 섬 한가운데 솟은 거대한 팔각 탑. 장면에서 가장 큰 실루엣이자 주 광원(꼭대기 크리스탈 랜턴).
//  기단(3단 테라스 + 정면 계단) → 몸통(4개 층, 외부 나선 계단) → 머리(거실·서재·작업실 3층, 몸통보다 넓게 내밈)
//  → 마녀모자 지붕 → 꼭대기 첨탑 → 크리스탈 랜턴. 테라스 가장자리에 부속 건물 2채.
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

// 치수 (사람 키 ≈ 3.5, 문 높이 ≈ 10)
export const HOUSE = {
  terrace: [72, 62, 50],      // 3단 기단 반지름 (아래 → 위), 단마다 높이 3
  terraceH: 3,
  shaftR: 33,                 // 몸통 팔각형 꼭짓점 반지름
  stories: [30, 30, 30, 30],  // 몸통 4개 층
  headR: 37,                  // 머리(방 3개) 반지름: 몸통보다 넓게 내밂
  floors: [22, 20, 20],       // 머리: 거실 · 서재 · 작업실
  batter: 0.18,               // 몸통 아래가 18% 넓은 사다리꼴
  wall: 1.6,
  eave: 10,
  roofH: 78,
  finial: 14,
  openSides: [7, 0, 1],       // 실내를 들여다볼 정면 쪽 면 (머리 벽판이 열림)
};

const COL = {
  stone: '#4A4F5A', stone2: '#41464F', trim: '#5C626E', dark: '#2A2E37',
  roof: '#232834', roof2: '#2C3240', door: '#14161C',
};

/* ---------- 지오메트리 도우미: 모든 조각은 position · normal · color · emit ---------- */
function finalize(geo, hex, k = 1, emit = 0) {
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
const box = (w, h, d, hex, k, emit) => finalize(new THREE.BoxGeometry(w, h, d), hex, k, emit);
function at(geo, x, y, z, ry = 0) {
  geo.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), V(1, 1, 1)));
  return geo;
}
// 팔각 판 (꼭짓점이 벽 모서리와 맞도록 회전), y = 아랫면
const octSlab = (r, h, y, hex, k) => at(finalize(new THREE.CylinderGeometry(r, r, h, OCT, 1, false, Math.PI / 2 - HALF), hex, k), 0, y + h / 2, 0);

const sideAngle = (i) => i * STEP;
const faceRot = (i) => Math.PI / 2 - sideAngle(i);   // 상자의 +Z를 면 i의 바깥으로
const apothem = (R) => R * Math.cos(HALF);
const sideW = (R) => 2 * R * Math.sin(HALF);

/**
 * 벽판 하나 (원점 = 아래 가운데, +Z가 바깥).
 * kind: 'door' | 'slit'(몸통) | 'arch'(거실·서재) | 'wide'(작업실) | 'round'(정면 둥근 창) | 'blank'
 * lit: 창 불빛 세기 (0이면 꺼진 창)
 */
function wallPanel(R, h, kind, { shade = 1, lit = 1 } = {}) {
  const t = HOUSE.wall, fz = t / 2;
  const parts = [at(box(sideW(R) + 0.4, h, t, COL.stone, shade), 0, h / 2, 0)];
  const glass = (w, hh, x, y) => parts.push(at(box(w, hh, 0.2, COL.door, 1, lit), x, y, fz + 0.04));
  const trim = (w, hh, d, x, y, z = 0.3) => parts.push(at(box(w, hh, d, COL.trim), x, y, fz + z));
  if (kind === 'door') {
    // 큰 두짝 문 (사람 키의 약 3배) + 문틈 빛 + 아치 테두리
    parts.push(at(box(7, 11, 0.5, COL.door), 0, 5.5, fz + 0.05));
    glass(0.35, 10, 0, 5.2);
    glass(4.2, 1.6, 0, 12.1);
    trim(9.6, 1.4, 1.2, 0, 13.6, 0.5);
    for (const s of [-1, 1]) trim(1.2, 12.8, 1.1, s * 4.2, 6.4, 0.45);
  } else if (kind === 'slit') {
    const wh = h * 0.42, wy = h * 0.52;
    glass(2.4, wh, 0, wy);
    glass(1.4, 1.4, 0, wy + wh / 2 + 0.7);
    trim(3.8, 0.8, 1.2, 0, wy - wh / 2 - 0.4, 0.5);
    trim(1.2, 1.4, 1.0, 0, wy + wh / 2 + 2.0, 0.4);
  } else if (kind === 'arch') {
    const wh = h * 0.46, wy = h * 0.5;
    glass(5, wh, 0, wy);
    glass(3.4, 1.6, 0, wy + wh / 2 + 0.8);
    glass(1.8, 1.2, 0, wy + wh / 2 + 2.1);
    trim(0.4, wh, 0.4, 0, wy, 0.12);
    trim(1.6, 2, 1.1, 0, wy + wh / 2 + 3.4, 0.4);
    trim(6.8, 0.8, 1.3, 0, wy - wh / 2 - 0.4, 0.55);
  } else if (kind === 'wide') {
    const wh = h * 0.46, wy = h * 0.54;
    glass(12, wh, 0, wy);
    for (const x of [-2, 2]) trim(0.5, wh, 0.5, x, wy, 0.12);
    trim(12, 0.4, 0.4, 0, wy + wh * 0.18, 0.12);
    trim(13.6, 0.9, 1.4, 0, wy - wh / 2 - 0.45, 0.6);
    trim(13.2, 1.2, 1.0, 0, wy + wh / 2 + 0.6, 0.4);
  } else if (kind === 'round') {
    const r = 6, wy = h * 0.55;
    parts.push(at(finalize(new THREE.CylinderGeometry(r, r, 0.2, 20).rotateX(Math.PI / 2), COL.door, 1, lit), 0, wy, fz + 0.04));
    parts.push(at(finalize(new THREE.TorusGeometry(r + 0.5, 0.9, 6, 20), COL.trim), 0, wy, fz + 0.4));
    trim(r * 2, 0.5, 0.5, 0, wy, 0.15);
    trim(0.5, r * 2, 0.5, 0, wy, 0.15);
  }
  return mergeGeometries(parts, false);
}

/** 볼록 육면체(아래 4점 + 바깥으로 두께). 면 방향은 늘 바깥을 향하게 */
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

/** 마녀모자형 지붕 한 면 (i번 면), 단 수 tiers. 반환: 처마 가운데 기준이 아닌 원래 좌표 */
function roofFace(i, R, eaveY, roofH, tiers, rand, extra) {
  const a = sideAngle(i);
  const prof = (ang, s) => {
    const rr = R * Math.pow(1 - s, 1.35);
    return V(Math.cos(ang) * rr, eaveY + s * roofH, Math.sin(ang) * rr);
  };
  const parts = [];
  for (let k = 0; k < tiers; k++) {
    const s0 = k / tiers, s1 = Math.min(0.985, (k + 1) / tiers + 0.035);
    const L0 = prof(a - HALF, s0), R0 = prof(a + HALF, s0), L1 = prof(a - HALF, s1), R1 = prof(a + HALF, s1);
    const nrm = new THREE.Vector3().subVectors(R0, L0).cross(new THREE.Vector3().subVectors(L1, L0)).normalize();
    if (nrm.y < 0) nrm.negate();
    const lip = nrm.clone().multiplyScalar(R * 0.022);
    parts.push(finalize(slabQuad(L0.add(lip), R0.add(lip), R1, L1, nrm, R * 0.045), k % 2 ? COL.roof2 : COL.roof, 1 + (rand() - 0.5) * 0.15));
  }
  if (extra) parts.push(...extra(prof, a));
  const L = prof(a - HALF, 0), Rr = prof(a + HALF, 0);
  return { geo: mergeGeometries(parts, false), mid: L.clone().add(Rr).multiplyScalar(0.5), hinge: Rr.sub(L).normalize(), out: V(Math.cos(a), 0, Math.sin(a)) };
}

/** 부속 건물 (정적, 한 지오메트리): 2층 팔각 집 + 마녀모자 지붕 + 불 켜진 창 */
function annex(rand, R, floors, roofH) {
  const parts = [];
  let y = 0;
  parts.push(octSlab(R + 1.5, 2, -1, COL.dark, 1.1));
  floors.forEach((h, f) => {
    for (let i = 0; i < OCT; i++) {
      const a = sideAngle(i);
      const kind = (i + f) % 2 ? 'slit' : 'blank';
      parts.push(at(wallPanel(R, h, kind, { shade: 0.92, lit: rand() < 0.8 ? 1 : 0.1 }), Math.cos(a) * (apothem(R) - HOUSE.wall / 2), y + 1, Math.sin(a) * (apothem(R) - HOUSE.wall / 2), faceRot(i)));
    }
    y += h;
    parts.push(octSlab(R + 0.8, 1, y, COL.trim));
  });
  for (let i = 0; i < OCT; i++) parts.push(roofFace(i, R + 3, y + 1.5, roofH, 4, rand).geo);
  return mergeGeometries(parts, false);
}

export function createHouse({ mobile = false } = {}) {
  const H = HOUSE, rand = rng(808);
  const mat = makeRockMaterial({ emissive: true, strata: 0.3 });
  mat.uniforms.uMoonRim.value = 2.2;   // 하늘을 배경으로 실루엣이 또렷하게: 달 쪽 가장자리 림 강화
  mat.uniforms.uEmit.value = 2.1;      // 창 불빛이 블룸 임계값을 확실히 넘도록
  mat.uniforms.uEmitColor.value.set(PALETTE.crystal.hi).lerp(new THREE.Color(PALETTE.crystal.glow), 0.3); // 핑크빛 흰색
  const group = new THREE.Group();
  group.name = 'house';
  let st = [];

  /* --- 기단: 3단 테라스 (아래 단은 지형 굴곡을 덮도록 깊게 묻음) + 정면 계단 --- */
  const TH = H.terraceH;
  st.push(octSlab(H.terrace[0], TH + 16, -16, COL.dark, 1.15));
  st.push(octSlab(H.terrace[1], TH, TH, COL.stone2));
  st.push(octSlab(H.terrace[2], TH, TH * 2, COL.stone));
  const y0 = TH * 3;
  // 정면(0번 면) 계단: 테라스 위에서 바깥으로 내려감
  for (let k = 0; k < 20; k++) {
    const r = H.terrace[2] - 2 + k * 1.25, y = y0 - 0.45 * (k + 1);
    st.push(at(box(18 - k * 0.1, 0.9, 1.6, COL.stone, 0.95), r, y, 0, Math.PI / 2));
  }

  /* --- 몸통: 4개 층, 층마다 세로로 긴 창, 1층 정면에 큰 문 --- */
  // 몸통 부품은 따로 모았다가 아래가 넓은 사다리꼴로 기울임 (고층 빌딩이 아니라 성탑처럼)
  const SR = H.shaftR;
  const shaftParts = [];
  const mainSt = st;
  let y = y0;
  st = shaftParts;
  H.stories.forEach((h, k) => {
    for (let i = 0; i < OCT; i++) {
      const kind = k === 0 && i === 0 ? 'door' : 'slit';
      const lit = k === 0 && i !== 0 ? 0.08 : rand() < 0.78 ? 0.85 + rand() * 0.3 : 0.1;
      const a = sideAngle(i);
      st.push(at(wallPanel(SR, h, kind, { shade: 0.96 - k * 0.02, lit }), Math.cos(a) * (apothem(SR) - H.wall / 2), y, Math.sin(a) * (apothem(SR) - H.wall / 2), faceRot(i)));
    }
    y += h;
    st.push(octSlab(SR + 1.4, 1.4, y - 0.7, COL.trim));   // 층 띠
  });
  const shaftTop = y;
  // 모서리 버팀벽 (몸통 전체)
  for (let i = 0; i < OCT; i++) {
    const a = sideAngle(i) + HALF;
    st.push(at(box(3.2, shaftTop - y0, 3.2, COL.trim, 0.92), Math.cos(a) * SR, y0 + (shaftTop - y0) / 2, Math.sin(a) * SR, -a));
  }
  // 몸통 → 머리 사이 까치발 (머리가 바깥으로 내밀어 보이게)
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + HALF / 2;
    const r = SR + 1.2;
    st.push(at(box(2.4, 6, 4.6, COL.trim, 0.9), Math.cos(a) * r, shaftTop - 3, Math.sin(a) * r, -a + Math.PI / 2));
  }

  /* --- 외부 나선 계단: 테라스에서 몸통을 감아 머리 아래 회랑까지 --- */
  const lampPts = [];
  {
    const steps = mobile ? 90 : 150, turns = 1.3, r = SR + 5;
    const a0 = Math.PI * 0.35;   // 정면 옆에서 시작
    for (let k = 0; k < steps; k++) {
      const t = k / (steps - 1);
      const a = a0 + t * turns * Math.PI * 2;
      const yy = y0 + t * (shaftTop - y0 - 4);
      st.push(at(box(6, 0.9, 2.6, COL.stone, 0.95), Math.cos(a) * r, yy, Math.sin(a) * r, -a));
      if (k % 6 === 0) st.push(at(box(0.5, 3.2, 0.5, COL.trim), Math.cos(a) * (r + 2.8), yy + 1.6, Math.sin(a) * (r + 2.8), -a));
      if (k % 15 === 7) lampPts.push(V(Math.cos(a) * (r + 2.8), yy + 3.6, Math.sin(a) * (r + 2.8)));
    }
  }
  // 사다리꼴 변형: 높이에 따라 수평 크기를 줄임 (바닥 1 + batter → 꼭대기 1)
  const batter = (yy) => 1 + H.batter * (1 - THREE.MathUtils.clamp((yy - y0) / (shaftTop - y0), 0, 1));
  {
    const g = mergeGeometries(shaftParts, false), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const s = batter(p.getY(i)); p.setX(i, p.getX(i) * s); p.setZ(i, p.getZ(i) * s); }
    g.computeVertexNormals();
    lampPts.forEach((q) => { const s = batter(q.y); q.x *= s; q.z *= s; });
    st = mainSt;
    st.push(g);
  }

  /* --- 머리: 거실 · 서재 · 작업실 (정면 3면의 벽판은 열리는 독립 메시) --- */
  const HR = H.headR;
  const floorY = [shaftTop];
  for (const f of H.floors) floorY.push(floorY[floorY.length - 1] + f);
  const headTop = floorY[3];
  // 회랑: 머리 아래 바깥으로 둘러진 발코니 + 난간
  st.push(octSlab(HR + 6, 1.4, shaftTop - 1.4, COL.stone, 0.95));
  for (let i = 0; i < OCT; i++) {
    const a = sideAngle(i), rr = apothem(HR + 5.8);
    st.push(at(box(sideW(HR + 5.8), 0.5, 0.5, COL.trim), Math.cos(a) * rr, shaftTop + 2.6, Math.sin(a) * rr, faceRot(i)));
    for (let p = -1; p <= 1; p++) {
      const c = a + p * HALF * 0.66, rc = HR + 5.6;
      st.push(at(box(0.5, 2.6, 0.5, COL.trim), Math.cos(c) * rc, shaftTop + 1.3, Math.sin(c) * rc));
    }
  }
  const kindAt = (f, i) => (f === 2 ? (i === 0 ? 'round' : i % 2 ? 'wide' : 'arch') : f === 1 ? (i % 2 ? 'arch' : 'wide') : 'arch');
  for (let f = 0; f < 3; f++) {
    for (let i = 0; i < OCT; i++) {
      if (H.openSides.includes(i)) continue;
      const a = sideAngle(i);
      st.push(at(wallPanel(HR, H.floors[f], kindAt(f, i), { shade: 1 - f * 0.03 }), Math.cos(a) * (apothem(HR) - H.wall / 2), floorY[f], Math.sin(a) * (apothem(HR) - H.wall / 2), faceRot(i)));
    }
  }
  for (let i = 0; i < OCT; i++) {
    const a = sideAngle(i) + HALF;
    st.push(at(box(2.4, headTop - shaftTop + 1, 2.4, COL.trim, 0.95), Math.cos(a) * HR, shaftTop + (headTop - shaftTop) / 2, Math.sin(a) * HR, -a));
  }
  for (const yy of [floorY[1], floorY[2]]) {
    st.push(octSlab(HR - 0.6, 1.2, yy - 0.6, COL.dark, 1.2));   // 실내 바닥
    st.push(octSlab(HR + 1.0, 1.0, yy - 0.5, COL.trim));       // 바깥 층 띠
  }
  st.push(octSlab(HR - 0.6, 1.2, shaftTop - 0.6, COL.dark, 1.2));
  st.push(octSlab(HR + 1.6, 2.4, headTop, COL.trim));          // 처마 띠

  /* --- 부속 건물 2채: 아래 단 테라스에 반쯤 박혀 양옆에 (로컬 +X = 정면) --- */
  for (const [a, R, fl, rh] of [[1.45, 11, [14, 12], 22], [-1.85, 9, [12], 18]]) {
    const r = H.terrace[1];
    st.push(at(annex(rand, R, fl, rh), Math.cos(a) * r, TH, Math.sin(a) * r, -a)); // 부속 건물의 0번 면이 바깥을 봄
  }

  const staticMesh = new THREE.Mesh(mergeGeometries(st, false), mat);
  group.add(staticMesh);

  /* --- 열리는 머리 벽판: 원점 = 바닥 경첩, rotation.x로 바깥으로 눕힘 --- */
  const panels = [];
  for (let f = 0; f < 3; f++) {
    for (const i of H.openSides) {
      const m = new THREE.Mesh(wallPanel(HR, H.floors[f], kindAt(f, i), { shade: 1 - f * 0.03 }), mat);
      const a = sideAngle(i), d = apothem(HR) - H.wall / 2;
      m.position.set(Math.cos(a) * d, floorY[f], Math.sin(a) * d);
      m.rotation.order = 'YXZ';
      m.rotation.y = faceRot(i);
      m.userData = { floor: f, side: i, delay: (2 - f) * 0.08 + H.openSides.indexOf(i) * 0.05 };
      panels.push(m);
      group.add(m);
    }
  }

  /* --- 지붕판 8장: 원점 = 처마 가운데(경첩) --- */
  const roof = [];
  const eaveY = headTop + 2.6;
  const apexY = eaveY + H.roofH;
  for (let i = 0; i < OCT; i++) {
    const chimney = i === 4 ? (prof, a) => {
      const p = prof(a, 0.3);
      return [at(box(5, 20, 5, COL.stone, 0.9), p.x * 0.78, p.y + 7, p.z * 0.78), at(box(6.4, 1.6, 6.4, COL.trim), p.x * 0.78, p.y + 17, p.z * 0.78)];
    } : null;
    const f = roofFace(i, HR + H.eave, eaveY, H.roofH, 8, rand, chimney);
    f.geo.translate(-f.mid.x, -f.mid.y, -f.mid.z);
    const m = new THREE.Mesh(f.geo, mat);
    m.position.copy(f.mid);
    m.userData = { hinge: f.hinge, out: f.out, delay: 0.1 + i * 0.04, base: f.mid.clone() };
    roof.push(m);
    group.add(m);
  }

  /* --- 꼭대기 첨탑 + 크리스탈 랜턴 (장면에서 가장 밝은 광원) --- */
  const spire = new THREE.Mesh(mergeGeometries([
    at(finalize(new THREE.CylinderGeometry(1.1, 2.8, H.finial, OCT), COL.trim), 0, H.finial / 2, 0),
    at(finalize(new THREE.CylinderGeometry(4, 4, 1, OCT), COL.trim), 0, 1.2, 0),
  ], false), mat);
  spire.position.set(0, apexY - 2, 0);
  spire.userData = { delay: 0, base: spire.position.clone() };
  group.add(spire);

  const lanternY = apexY - 2 + H.finial;
  const lantern = new THREE.Group();
  lantern.position.set(0, lanternY, 0);
  // 랜턴: 기둥 4개 사이가 트여 있어 안의 크리스탈이 사방으로 보임
  const LH = 20, LR = 7;
  const cage = [];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    cage.push(at(box(0.9, LH, 0.9, COL.trim), Math.cos(a) * LR, LH / 2, Math.sin(a) * LR));
  }
  cage.push(at(finalize(new THREE.CylinderGeometry(LR + 1.4, LR + 1.4, 1.2, OCT), COL.trim), 0, 0.6, 0));
  cage.push(at(finalize(new THREE.CylinderGeometry(LR + 1.2, LR + 1.2, 0.8, OCT), COL.trim), 0, LH, 0));
  cage.push(at(finalize(new THREE.ConeGeometry(LR + 2.2, 9, OCT), COL.roof), 0, LH + 4.9, 0));
  lantern.add(new THREE.Mesh(mergeGeometries(cage, false), mat));
  const lanternCrystal = new THREE.Mesh(crystalCluster(rand, [
    { pos: V(0, 1.2, 0), dir: V(0.04, 1, 0), len: 12, rad: 2.8, tip: 4, pow: 1 },
    { pos: V(1.6, 1.2, 0.6), dir: V(0.5, 1, 0.2), len: 7, rad: 1.7, tip: 2.6, pow: 0.9 },
    { pos: V(-1.6, 1.2, -0.6), dir: V(-0.45, 1, -0.3), len: 6, rad: 1.5, tip: 2.2, pow: 0.9 },
    { pos: V(0.4, 1.2, -1.8), dir: V(0.1, 1, -0.5), len: 5, rad: 1.3, tip: 2, pow: 0.9 },
  ]), crystalMaterial(6));
  lantern.add(lanternCrystal);
  lantern.userData = { delay: 0, base: lantern.position.clone() };
  group.add(lantern);

  // 문 앞·계단 등불, 랜턴 후광 (둥글게, 크리스탈 높이에)
  const doorX = (apothem(SR) + 2) * (1 + H.batter);
  lampPts.push(V(doorX, y0 + 9, -6.5), V(doorX, y0 + 9, 6.5));
  group.add(lamps(rand, lampPts, { size: 0.9, strength: 2.4 }));
  group.add(halo({ pos: V(0, lanternY + 9, 0), size: 110, strength: 0.22, round: true }));

  const towerHeight = lanternY + LH + 9.4; // 기단 바닥(로컬 0)부터 랜턴 지붕 끝까지

  return {
    group, mat, staticMesh, panels, roof, spire, lantern, lanternCrystal,
    floorY, headTop, apexY, towerHeight,
    lanternLocal: V(0, lanternY + 8, 0),
    /** 배치 후 호출: 광원 등록 (월드 좌표 필요) */
    addLights(heroCam) {
      group.updateMatrixWorld(true);
      const w = (v) => v.clone().applyMatrix4(group.matrixWorld);
      // 랜턴: 장면의 키 라이트
      this.lanternLight = addCrystalLight(w(this.lanternLocal), PALETTE.crystal.glow, 4.2, 170);
      // 창에서 새어 나온 빛이 테라스와 머리를 물들임
      this.windowLight = addCrystalLight(w(V(0, (floorY[0] + headTop) / 2, 0)), PALETTE.crystal.hi, 0.9, 80);
      this.baseLight = addCrystalLight(w(V(0, y0 + 30, 0)), PALETTE.crystal.hi, 0.6, 70);
      // 역광 헤일로: 첫 화면 카메라 반대쪽(탑 뒤) 하늘에 차가운 빛 → 탑 실루엣이 떠오름
      if (heroCam) {
        const top = w(V(0, headTop + H.roofH * 0.5, 0));
        const away = top.clone().sub(heroCam).setY(0).normalize();
        const back = halo({ pos: top.clone().addScaledVector(away, 120), size: 520, strength: 0.06, color: PALETTE.moon.color });
        back.renderOrder = -1;
        group.parent.add(back);
      }
    },
    pickables: [staticMesh, ...panels, ...roof, spire],
  };
}
