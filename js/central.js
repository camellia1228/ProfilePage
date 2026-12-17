// 중앙 거대섬: 층진 암반 + 고원을 뚫고 솟은 거대 크리스탈 첨탑(장면의 키 라이트)
// + 사람 크기 폐허·계단·등불(첨탑의 약 1/50)로 섬의 크기를 읽게 합니다.
import * as THREE from 'three';
import { WORLD, PALETTE } from './theme.js';
import { addCrystalLight } from './glsl.js';
import { islandGeometry, rockPrism, stoneBox, mergeRock, rockMaterial } from './terrain.js';
import { crystalMaterial, crystalCluster, burst, godRays, motes, halo, lamps } from './crystal.js';
import { mistFall } from './clouds.js';
import { rng } from './utils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const STONE = '#4A4F5A'; // 다듬은 돌: 자연 바위보다 한 톤 밝게 (형태가 읽히도록)

// 상자를 (위치, y축 회전)으로 놓아 목록에 추가
function put(list, geo, pos, rotY = 0, tilt = 0) {
  geo.applyMatrix4(new THREE.Matrix4().compose(pos, new THREE.Quaternion().setFromEuler(new THREE.Euler(tilt, rotY, tilt * 0.5)), V(1, 1, 1)));
  list.push(geo);
}

export function createCentralIsland(scene, { mobile = false } = {}) {
  const cfg = WORLD.central;
  const R = cfg.radius, TOP = cfg.top;
  const rand = rng(4242);
  const group = new THREE.Group();
  group.name = 'central';

  /* --- 바위 --- */
  const body = islandGeometry({ seed: 11, radius: R, depth: cfg.depth, top: TOP, segs: mobile ? 96 : 144, rings: 14, levels: mobile ? 44 : 64, bands: 7, lobes: 3, crown: 7, plateau: 0.05, taper: 1.5, cliff: 0.12, rough: 0.14, flute: 9 });
  const rocks = [body.geo];

  // 아래로 매달린 첨봉: 길이가 제각각인 갈래
  [
    { a: 0.4, r: 0.52, rad: 0.26, len: 1.05 },
    { a: 1.6, r: 0.58, rad: 0.2, len: 0.7 },
    { a: 2.6, r: 0.48, rad: 0.24, len: 0.9 },
    { a: 3.7, r: 0.6, rad: 0.17, len: 0.55 },
    { a: 5.0, r: 0.5, rad: 0.22, len: 0.8 },
  ].forEach((p, i) => {
    const sub = islandGeometry({ seed: 30 + i, radius: R * p.rad, depth: cfg.depth * p.len, top: 0, segs: 40, levels: 26, bands: 5, lobes: 2, capTop: false, cliff: 0, taper: 2.0, rough: 0.16, flute: 5 });
    sub.geo.translate(Math.cos(p.a) * R * p.r, TOP - cfg.depth * 0.12, Math.sin(p.a) * R * p.r);
    rocks.push(sub.geo);
  });

  // 첨탑 밑동을 둘러싼 깨진 지각 조각: 크리스탈이 땅을 뚫고 나온 흔적
  const crownY = body.surface(0, 0).y;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + rand() * 0.3;
    const r = 16 + rand() * 12;
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const s = rockPrism(rand, { sides: 5, len: 6 + rand() * 12, rad: 2.5 + rand() * 3.5, tip: 2 + rand() * 3, bury: 0.4, jitter: 0.25, taper: 0.7 });
    const tilt = 0.4 + rand() * 0.5;
    s.applyMatrix4(new THREE.Matrix4().compose(V(x, body.surface(x, z).y - 1, z),
      new THREE.Quaternion().setFromUnitVectors(UP, V(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt))), V(1, 1, 1)));
    rocks.push(s);
  }

  /* --- 사람 크기 구조물: 첨탑(≈175)의 1/50 ≈ 3.5 = 사람 키 --- */
  const lampPts = [];
  const front = 1.7;                       // 첫 화면 카메라 쪽 각도
  const rimAt = (a, t = 0.97) => {
    const r = body.outlineAt(a) * t, x = Math.cos(a) * r, z = Math.sin(a) * r;
    return V(x, body.surface(x, z).y, z);
  };
  const tangentRot = (a) => -a - Math.PI / 2; // 상자의 x축을 가장자리 접선 방향으로

  // 1) 아치 문: 가장자리에 선 문 하나 (높이 9 ≈ 사람 2.5명)
  {
    const a = front - 0.32, p = rimAt(a, 0.95), rot = tangentRot(a);
    const tx = -Math.sin(a), tz = Math.cos(a);
    for (const s of [-1, 1]) put(rocks, stoneBox(1.4, 9, 1.4, STONE), V(p.x + tx * s * 3.2, p.y + 4.3, p.z + tz * s * 3.2), rot);
    put(rocks, stoneBox(8.6, 1.3, 1.7, STONE), V(p.x, p.y + 9.3, p.z), rot);
    lampPts.push(V(p.x, p.y + 1.2, p.z));
  }
  // 2) 열주: 가장자리를 따라 선 기둥들, 일부는 부러짐
  for (let i = 0; i < 9; i++) {
    const a = front - 0.12 + i * 0.045, p = rimAt(a, 0.955);
    const broken = rand() < 0.35;
    const h = broken ? 2 + rand() * 3 : 6.5;
    put(rocks, stoneBox(1.1, h, 1.1, STONE), V(p.x, p.y + h / 2 - 0.3, p.z), tangentRot(a), broken ? (rand() - 0.5) * 0.3 : 0);
    if (!broken && i % 2 === 0 && i < 8) {
      const q = rimAt(a + 0.0225, 0.955);
      put(rocks, stoneBox(5.2, 0.8, 1.3, STONE), V(q.x, q.y + 6.6, q.z), tangentRot(a + 0.0225));
    }
  }
  // 3) 부서진 관측탑: 가장자리 오른쪽, 위가 깨진 탑 + 창 불빛
  {
    const a = front + 0.55, p = rimAt(a, 0.9);
    const rot = tangentRot(a);
    put(rocks, stoneBox(6, 3, 6, STONE, 0.9), V(p.x, p.y + 1.2, p.z), rot);
    put(rocks, stoneBox(4.4, 16, 4.4, STONE), V(p.x, p.y + 10, p.z), rot);
    put(rocks, stoneBox(5.2, 1, 5.2, STONE, 1.1), V(p.x, p.y + 18.4, p.z), rot);
    put(rocks, stoneBox(1.4, 4, 1.4, STONE), V(p.x + 1.6, p.y + 20.5, p.z + 1.2), rot, 0.15);
    lampPts.push(V(p.x + Math.cos(a) * 2.3, p.y + 12, p.z + Math.sin(a) * 2.3), V(p.x + Math.cos(a) * 2.3, p.y + 6, p.z + Math.sin(a) * 2.3));
  }
  // 4) 절벽 계단: 가장자리에서 절벽 면을 지그재그로 타고 내려감
  {
    let a = front + 0.08, dirA = 1;
    const steps = mobile ? 48 : 72;
    for (let k = 0; k < steps; k++) {
      const u = 0.004 + k * 0.0042;
      if (k > 0 && k % 16 === 0) dirA *= -1;   // 층계참에서 방향 전환
      a += dirA * 0.0105;
      const { r, y } = body.side(a, u);
      const x = Math.cos(a) * (r + 0.9), z = Math.sin(a) * (r + 0.9);
      put(rocks, stoneBox(2.6, 0.55, 1.8, STONE, 0.95), V(x, y, z), tangentRot(a));
      if (k % 8 === 4) lampPts.push(V(Math.cos(a) * (r + 2.4), y + 1.4, Math.sin(a) * (r + 2.4)));
    }
  }
  // 5) 첨탑으로 오르는 제단 계단 (투어에서 가까이 볼 때)
  {
    const a = front - 0.05;
    for (let k = 0; k < 10; k++) {
      const r = 34 - k * 1.5, x = Math.cos(a) * r, z = Math.sin(a) * r;
      put(rocks, stoneBox(9 - k * 0.3, 0.7, 1.6, STONE, 0.95), V(x, body.surface(x, z).y + k * 0.55, z), tangentRot(a));
    }
  }

  const rockMesh = new THREE.Mesh(mergeRock(rocks), rockMaterial());
  group.add(rockMesh);

  /* --- 크리스탈 --- */
  const items = [];
  // 거대 첨탑: 살짝 기울고 결이 거친 결정 + 옆구리에 붙은 크기 다른 보조 결정
  const spireDir = V(0.13, 1, 0.06).normalize();
  const spireBase = V(0, crownY - 8, 0);
  items.push({ pos: spireBase, dir: spireDir, len: cfg.spire, rad: 18, tip: 42, jitter: 0.17, taper: 0.84, pow: 1.9 });
  const side = V(1, 0, 0).cross(spireDir).normalize();
  for (let i = 0; i < 6; i++) {
    const h = 12 + rand() * 62;
    const ang = rand() * Math.PI * 2;
    const out = side.clone().applyAxisAngle(spireDir, ang);
    const pos = spireBase.clone().addScaledVector(spireDir, h).addScaledVector(out, 11);
    const dir = spireDir.clone().multiplyScalar(1).addScaledVector(out, 0.55 + rand() * 0.5).normalize();
    const len = 22 + rand() * 50 * (1 - h / 90);
    items.push({ pos, dir, len, rad: 3.5 + len * 0.1, tip: 6 + len * 0.18, jitter: 0.15, pow: 1.45 });
  }
  items.push({ pos: V(9, crownY - 4, -6), dir: V(0.32, 1, -0.15), len: 105, rad: 11, tip: 25, jitter: 0.14, pow: 1.25 });
  items.push({ pos: V(-11, crownY - 4, 5), dir: V(-0.38, 1, 0.1), len: 72, rad: 9, tip: 20, jitter: 0.14, pow: 1.15 });
  items.push(...burst(rand, { center: V(0, crownY - 3, 0), count: 12, minLen: 18, maxLen: 70, rad: 7.5, spread: 0.85, ring: 14, pow: 0.8 }));
  // 고원 여기저기 작은 결정 (윗면에 빛 웅덩이)
  for (let c = 0; c < 4; c++) {
    const a = rand() * Math.PI * 2, r = R * (0.45 + rand() * 0.35);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    items.push(...burst(rand, { center: V(x, body.surface(x, z).y - 1, z), count: 5, minLen: 4, maxLen: 14, rad: 1.8, spread: 0.7, ring: 2, pow: 0.7 }));
  }
  // 아래로 매달린 결정: 구름을 아래에서 물들임
  for (let i = 0; i < 5; i++) {
    const a = rand() * Math.PI * 2, u = 0.2 + rand() * 0.3;
    const r = R * body.underside(u) * 0.7;
    items.push({ pos: V(Math.cos(a) * r, TOP - cfg.depth * u, Math.sin(a) * r), dir: V(Math.cos(a) * 0.45, -1, Math.sin(a) * 0.45), len: 14 + rand() * 26, rad: 3 + rand() * 2.5, pow: 0.9 });
  }
  group.add(new THREE.Mesh(crystalCluster(rand, items), crystalMaterial(cfg.power)));

  /* --- 빛 --- */
  const glow = PALETTE.crystal.glow;
  const lights = [
    addCrystalLight(V(0, crownY + 75, 0), glow, 2.8, 150),  // 첨탑 중간: 장면의 키 라이트
    addCrystalLight(V(0, crownY + 12, 0), glow, 1.5, 60),   // 밑동: 고원 윗면과 가장자리를 물들임
    addCrystalLight(V(0, TOP - cfg.depth * 0.42, 0), glow, 1.6, 85), // 아래 매달린 결정
  ];

  group.add(godRays(rand, { origin: V(0, crownY + 60, 0), count: mobile ? 6 : 10, length: [180, 380], width: [26, 60], strength: 0.045 }));
  group.add(motes(rand, { sources: [{ pos: V(0, crownY, 0), radius: 46, height: 160 }, { pos: V(0, TOP - cfg.depth * 0.6, 0), radius: 40, height: 110 }], perSource: mobile ? 50 : 100, size: 1.1 }));
  group.add(halo({ pos: V(0, crownY + 90, 0), size: 190, strength: 0.06 }));
  group.add(lamps(rand, lampPts, { size: 0.9, strength: 2.6 }));

  // 안개 폭포 + 떨어지는 빛 알갱이: 고원 가장자리에서 구름 속으로
  {
    const a = front + 0.3, r = body.outlineAt(a) * 1.0 + 2;
    const top = V(Math.cos(a) * r, body.rimY - 1, Math.sin(a) * r);
    group.add(mistFall({ top, bottom: WORLD.cloudY - 10, width: 7, spread: 4.5 }));
    group.add(motes(rand, { sources: [{ pos: top, radius: 3, height: top.y - WORLD.cloudY }], perSource: mobile ? 20 : 40, size: 0.7, fall: true }));
  }

  scene.add(group);
  return {
    group,
    pickable: rockMesh,
    spireTip: spireBase.clone().addScaledVector(spireDir, cfg.spire + 42),
    radius: R,
    top: TOP,
    lights,
  };
}
