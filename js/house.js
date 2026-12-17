// 중앙섬의 집: 3층 팔각 탑 (1층 거실 · 2층 서재 · 3층 작업실) + 꽃잎처럼 열리는 지붕 + 크리스탈 랜턴.
// 열림 연출(house-interaction.js)을 위해 지붕판·첨탑·랜턴·정면 위층 벽판은 처음부터 독립 메시로,
// 각 메시의 원점을 경첩 위치에 둡니다. 나머지 정적인 부분은 한 메시로 합쳐 드로우콜을 아낍니다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from './theme.js';
import { makeRockMaterial } from './terrain.js';
import { crystalMaterial, crystalCluster, lamps } from './crystal.js';
import { addCrystalLight } from './glsl.js';
import { rng } from './utils.js';

const OCT = 8, STEP = (Math.PI * 2) / OCT, HALF = STEP / 2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 치수 (사람 키 ≈ 3.5 기준)
export const HOUSE = {
  R: 8,                     // 팔각형 꼭짓점 반지름
  plinth: 2.1,              // 기단 높이
  floors: [10, 9, 9],       // 1층 거실 · 2층 서재 · 3층 작업실
  wall: 0.7,                // 벽 두께
  eave: 1.9,                // 처마 내밈
  roofH: 19,                // 지붕 높이 (마녀모자형)
  finial: 6,                // 꼭대기 첨탑
  openSides: [7, 0, 1],     // 실내를 들여다볼 정면 쪽 면 (위층 벽판이 열림)
};

const COL = {
  stone: '#4A4F5A', trim: '#5C626E', dark: '#2A2E37', roof: '#232834', roof2: '#2C3240', door: '#14161C',
};

/* ---------- 지오메트리 도우미: 모든 조각은 position · normal · color · emit ---------- */
function finalize(geo, hex, k = 1, emit = 0) {
  let g = geo.index ? geo.toNonIndexed() : geo;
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
// 팔각 판 (꼭짓점이 벽 모서리와 맞도록 회전)
const octSlab = (r, h, y, hex, k) => at(finalize(new THREE.CylinderGeometry(r, r, h, OCT, 1, false, Math.PI / 2 - HALF), hex, k), 0, y + h / 2, 0);

// 면 i의 바깥 방향 각도와, 상자의 +Z를 그 방향으로 돌리는 회전
const sideAngle = (i) => i * STEP;
const faceRot = (i) => Math.PI / 2 - sideAngle(i);
const apothem = HOUSE.R * Math.cos(HALF);
const sideW = 2 * HOUSE.R * Math.sin(HALF);

/**
 * 벽판 하나 (원점 = 아래 가운데, +Z가 바깥). 층마다 창 모양이 다름:
 * kind: 'door' | 'slit'(1층 거실) | 'arch'(2층 서재) | 'wide'(3층 작업실) | 'round'(정면 둥근 창) | 'blank'
 */
function wallPanel(h, kind, shade = 1) {
  const t = HOUSE.wall, fz = t / 2;
  const parts = [at(box(sideW + 0.25, h, t, COL.stone, shade), 0, h / 2, 0)];
  const glass = (w, hh, x, y) => parts.push(at(box(w, hh, 0.12, COL.door, 1, 1), x, y, fz + 0.02));
  const trim = (w, hh, d, x, y, z = 0.15) => parts.push(at(box(w, hh, d, COL.trim), x, y, fz + z));
  if (kind === 'door') {
    parts.push(at(box(2.5, 4.3, 0.25, COL.door), 0, 2.15, fz + 0.02));             // 어두운 나무 문
    glass(0.18, 3.6, 0, 2.0);                                                       // 문틈으로 새는 빛
    trim(3.5, 0.55, 0.55, 0, 4.6, 0.2);
    for (const s of [-1, 1]) trim(0.45, 4.3, 0.45, s * 1.5, 2.15);
  } else if (kind === 'slit') {
    glass(0.7, h * 0.3, 0, h * 0.58);
    trim(1.3, 0.28, 0.5, 0, h * 0.43 - 0.14, 0.2);
  } else if (kind === 'arch') {
    const wh = h * 0.4, wy = h * 0.5;
    glass(1.5, wh, 0, wy);
    glass(1.0, 0.45, 0, wy + wh / 2 + 0.22);                                        // 아치 윗부분
    glass(0.5, 0.35, 0, wy + wh / 2 + 0.6);
    trim(0.16, wh, 0.18, 0, wy, 0.06);
    trim(0.45, 0.6, 0.45, 0, wy + wh / 2 + 1.05, 0.15);                             // 쐐기돌
    trim(2.2, 0.3, 0.55, 0, wy - wh / 2 - 0.15, 0.2);
  } else if (kind === 'wide') {
    const wh = h * 0.46, wy = h * 0.55;
    glass(3.6, wh, 0, wy);
    for (const x of [-0.6, 0.6]) trim(0.16, wh, 0.18, x, wy, 0.06);                 // 3분할 창살
    trim(4.3, 0.32, 0.6, 0, wy - wh / 2 - 0.16, 0.22);
    trim(4.1, 0.45, 0.4, 0, wy + wh / 2 + 0.22);
  } else if (kind === 'round') {
    const r = 1.7, wy = h * 0.55;
    parts.push(at(finalize(new THREE.CylinderGeometry(r, r, 0.12, 16).rotateX(Math.PI / 2), COL.door, 1, 1), 0, wy, fz + 0.02));
    parts.push(at(finalize(new THREE.TorusGeometry(r + 0.15, 0.28, 6, 16), COL.trim), 0, wy, fz + 0.15));
    trim(r * 2, 0.14, 0.16, 0, wy, 0.08);
    trim(0.14, r * 2, 0.16, 0, wy, 0.08);
  }
  return mergeGeometries(parts, false);
}
// 층·면별 창 종류: 0번 면(정면)은 1층 문, 3층 둥근 창
const windowKind = (f, i) => (f === 0 ? (i === 0 ? 'door' : i % 2 ? 'slit' : 'blank') : f === 1 ? 'arch' : i === 0 ? 'round' : i % 2 ? 'wide' : 'arch');

/** 볼록 육면체(아래 4점 + 바깥으로 두께)를 면 방향이 늘 바깥을 향하게 만든 지오메트리 */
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

export function createHouse() {
  const H = HOUSE, rand = rng(808);
  const mat = makeRockMaterial({ emissive: true, strata: 0.35 });
  const group = new THREE.Group();
  group.name = 'house';

  const floorY = [H.plinth];
  for (const f of H.floors) floorY.push(floorY[floorY.length - 1] + f);
  const wallTop = floorY[3];
  const eaveY = wallTop + 1.1;
  const apexY = eaveY + H.roofH;

  /* --- 정적인 부분 (한 메시) --- */
  const st = [];
  // 기단: 3단 팔각 계단
  st.push(octSlab(H.R + 2.4, 0.7, 0, COL.dark, 1.1), octSlab(H.R + 1.5, 0.7, 0.7, COL.stone, 0.9), octSlab(H.R + 0.7, 0.7, 1.4, COL.stone));
  // 벽: 1층은 전부 정적, 2·3층은 열리는 면만 빼고 정적
  for (let f = 0; f < 3; f++) {
    for (let i = 0; i < OCT; i++) {
      if (f > 0 && H.openSides.includes(i)) continue;
      const geo = wallPanel(H.floors[f], windowKind(f, i), 1 - f * 0.04 + (rand() - 0.5) * 0.06);
      const a = sideAngle(i);
      st.push(at(geo, Math.cos(a) * (apothem - H.wall / 2), floorY[f], Math.sin(a) * (apothem - H.wall / 2), faceRot(i)));
    }
  }
  // 모서리 기둥 (위층 벽판이 열려도 뼈대로 남음)
  for (let i = 0; i < OCT; i++) {
    const a = sideAngle(i) + HALF;
    st.push(at(box(1.1, wallTop - H.plinth + 0.4, 1.1, COL.trim, 0.95), Math.cos(a) * H.R, H.plinth + (wallTop - H.plinth) / 2, Math.sin(a) * H.R, -a));
  }
  // 층 바닥(안) + 층 띠(밖) + 3층 발코니 + 처마 띠
  for (const y of [floorY[1], floorY[2]]) {
    st.push(octSlab(H.R - 0.2, 0.6, y - 0.3, COL.dark, 1.2));
    st.push(octSlab(H.R + 0.55, 0.5, y - 0.25, COL.trim));
  }
  st.push(octSlab(H.R + 2.1, 0.45, floorY[2] - 0.45, COL.stone, 0.95));
  for (let i = 0; i < OCT; i++) {
    const a = sideAngle(i), r = (H.R + 2.0) * Math.cos(HALF);
    st.push(at(box(2 * (H.R + 2.0) * Math.sin(HALF), 0.22, 0.22, COL.trim), Math.cos(a) * r, floorY[2] + 1.15, Math.sin(a) * r, faceRot(i)));
    const c = a + HALF, rc = H.R + 2.0;
    st.push(at(box(0.25, 1.2, 0.25, COL.trim), Math.cos(c) * rc, floorY[2] + 0.6, Math.sin(c) * rc));
  }
  st.push(octSlab(H.R + 0.8, 1.1, wallTop, COL.trim));
  // 돌출 베이창: 2층 옆면(2번 면)에 붙은 작은 내닫이 + 원뿔 지붕 → 실루엣의 비대칭
  {
    const i = 2, a = sideAngle(i), d = apothem + 1.3, y = floorY[1] + 1.2;
    const bay = [
      at(box(4.4, 6.2, 2.6, COL.stone, 0.95), 0, 3.1, 0),
      at(box(3.2, 2.8, 0.12, COL.door, 1, 1), 0, 3.4, 1.32),
      at(box(0.16, 2.8, 0.18, COL.trim), 0, 3.4, 1.38),
      at(box(5.0, 0.4, 3.0, COL.trim), 0, -0.1, 0),
      at(finalize(new THREE.ConeGeometry(2.9, 3.2, 4, 1).rotateY(Math.PI / 4).scale(1.1, 1, 0.75), COL.roof), 0, 7.8, 0),
      at(finalize(new THREE.ConeGeometry(1.8, 2.4, 4).rotateY(Math.PI / 4).rotateX(Math.PI).scale(1.1, 1, 0.7), COL.stone, 0.8), 0, -1.5, 0), // 받침 까치발
    ];
    st.push(at(mergeGeometries(bay, false), Math.cos(a) * d, y, Math.sin(a) * d, faceRot(i)));
  }
  const staticMesh = new THREE.Mesh(mergeGeometries(st, false), mat);
  group.add(staticMesh);

  /* --- 열리는 위층 벽판: 원점 = 바닥 경첩, rotation.x로 바깥으로 눕힘 --- */
  const panels = [];
  for (let f = 1; f < 3; f++) {
    for (const i of H.openSides) {
      const m = new THREE.Mesh(wallPanel(H.floors[f], windowKind(f, i), 1 - f * 0.04), mat);
      const a = sideAngle(i), d = apothem - H.wall / 2;
      m.position.set(Math.cos(a) * d, floorY[f], Math.sin(a) * d);
      m.rotation.order = 'YXZ';
      m.rotation.y = faceRot(i);
      m.userData = { floor: f, side: i, delay: (f - 1) * 0.08 + H.openSides.indexOf(i) * 0.05 };
      panels.push(m);
      group.add(m);
    }
  }

  /* --- 지붕판 8장: 원점 = 처마 가운데(경첩), 경첩 축 = 처마 방향 --- */
  const roof = [];
  const TIERS = 6;
  // 마녀모자형 단면: 처마 쪽이 넓게 휘어 퍼지고 위로 갈수록 가늘게
  const prof = (a, s) => {
    const rr = (H.R + H.eave) * Math.pow(1 - s, 1.35);
    return V(Math.cos(a) * rr, eaveY + s * H.roofH, Math.sin(a) * rr);
  };
  for (let i = 0; i < OCT; i++) {
    const a = sideAngle(i);
    const cL = prof(a - HALF, 0), cR = prof(a + HALF, 0);
    const mid = cL.clone().add(cR).multiplyScalar(0.5);
    // 6단 기와: 단마다 아래 끝이 살짝 들려 겹치고 색을 엇갈려 결을 만듦
    const tiers = [];
    for (let k = 0; k < TIERS; k++) {
      const s0 = k / TIERS, s1 = Math.min(0.985, (k + 1) / TIERS + 0.04);
      const L0 = prof(a - HALF, s0), R0 = prof(a + HALF, s0), L1 = prof(a - HALF, s1), R1 = prof(a + HALF, s1);
      const nrm = new THREE.Vector3().subVectors(R0, L0).cross(new THREE.Vector3().subVectors(L1, L0)).normalize();
      if (nrm.y < 0) nrm.negate();
      const lip = nrm.clone().multiplyScalar(0.22);
      tiers.push(finalize(slabQuad(L0.add(lip), R0.add(lip), R1, L1, nrm, 0.42), k % 2 ? COL.roof2 : COL.roof, 1 + (rand() - 0.5) * 0.15));
    }
    // 굴뚝: 뒤쪽 지붕판 하나에 붙여 함께 열림
    if (i === 4) {
      const p = prof(a, 0.35);
      tiers.push(at(box(1.6, 6, 1.6, COL.stone, 0.9), p.x * 0.8, p.y + 2.2, p.z * 0.8));
      tiers.push(at(box(2.1, 0.5, 2.1, COL.trim), p.x * 0.8, p.y + 5.2, p.z * 0.8));
    }
    const geo = mergeGeometries(tiers, false);
    geo.translate(-mid.x, -mid.y, -mid.z);
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(mid);
    m.userData = { hinge: new THREE.Vector3().subVectors(cR, cL).normalize(), out: V(Math.cos(a), 0, Math.sin(a)), delay: 0.1 + i * 0.04, base: mid.clone() };
    roof.push(m);
    group.add(m);
  }

  /* --- 꼭대기 첨탑 + 크리스탈 랜턴 --- */
  const spire = new THREE.Mesh(mergeGeometries([
    at(finalize(new THREE.CylinderGeometry(0.35, 0.9, H.finial, OCT), COL.trim), 0, H.finial / 2, 0),
    at(finalize(new THREE.CylinderGeometry(1.3, 1.3, 0.35, OCT), COL.trim), 0, 0.4, 0),
  ], false), mat);
  spire.position.set(0, apexY - 0.6, 0);
  spire.userData = { delay: 0, base: spire.position.clone() };
  group.add(spire);

  const lanternY = apexY - 0.6 + H.finial;
  const lantern = new THREE.Group();
  lantern.position.set(0, lanternY, 0);
  const cage = [];
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + Math.PI / 4;
    cage.push(at(box(0.22, 4.2, 0.22, COL.trim), Math.cos(a) * 1.25, 2.1, Math.sin(a) * 1.25));
  }
  cage.push(at(finalize(new THREE.CylinderGeometry(1.6, 1.6, 0.3, OCT), COL.trim), 0, 0.15, 0));
  cage.push(at(finalize(new THREE.ConeGeometry(1.8, 1.4, OCT), COL.roof), 0, 4.9, 0));
  lantern.add(new THREE.Mesh(mergeGeometries(cage, false), mat));
  const lanternCrystal = new THREE.Mesh(crystalCluster(rand, [
    { pos: V(0, 0.3, 0), dir: V(0.05, 1, 0), len: 2.6, rad: 0.55, tip: 1.0, pow: 1.5 },
    { pos: V(0.3, 0.3, 0.1), dir: V(0.5, 1, 0.2), len: 1.6, rad: 0.35, tip: 0.6, pow: 1.4 },
    { pos: V(-0.3, 0.3, -0.1), dir: V(-0.4, 1, -0.3), len: 1.4, rad: 0.3, tip: 0.5, pow: 1.4 },
  ]), crystalMaterial(1.6));
  lantern.add(lanternCrystal);
  lantern.userData = { delay: 0, base: lantern.position.clone() };
  group.add(lantern);

  // 문 앞 등불 두 개
  const doorX = apothem + 1.2;
  group.add(lamps(rand, [V(doorX, H.plinth + 4.2, -1.9), V(doorX, H.plinth + 4.2, 1.9)], { size: 0.5, strength: 2.2 }));

  return {
    group, mat, staticMesh, panels, roof, spire, lantern, lanternCrystal,
    floorY, wallTop, apexY, lanternLocal: V(0, lanternY + 2, 0),
    /** 배치 후 호출: 랜턴 광원 등록 (월드 좌표 필요) */
    addLights() {
      group.updateMatrixWorld(true);
      const p = this.lanternLocal.clone().applyMatrix4(group.matrixWorld);
      this.lanternLight = addCrystalLight(p, PALETTE.crystal.glow, 1.3, 28);
    },
    pickables: [staticMesh, ...panels, ...roof, spire],
  };
}
