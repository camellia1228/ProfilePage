// 중앙 거대섬: 층진 암반 + 섬 한가운데 솟은 거대한 탑(집, house.js). 탑 꼭대기 랜턴이 장면의 키 라이트.
// 사람 크기 폐허·절벽 계단·등불로 섬과 탑의 크기를 읽게 합니다. 남은 크리스탈은 모두 작게.
import * as THREE from 'three';
import { WORLD, PALETTE } from './theme.js';
import { addCrystalLight } from './glsl.js';
import { islandGeometry, stoneBox, mergeRock, rockMaterial } from './terrain.js';
import { crystalMaterial, crystalCluster, burst, motes, lamps } from './crystal.js';
import { mistFall, smoke } from './clouds.js';
import { createHouse, finalize, box, at, COL } from './house.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng } from './utils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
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
  const pinnacles = [
    { a: 0.4, r: 0.52, rad: 0.26, len: 1.05 },
    { a: 1.6, r: 0.58, rad: 0.2, len: 0.7 },
    { a: 2.6, r: 0.48, rad: 0.24, len: 0.9 },
    { a: 3.7, r: 0.6, rad: 0.17, len: 0.55 },
    { a: 5.0, r: 0.5, rad: 0.22, len: 0.8 },
  ];
  pinnacles.forEach((p, i) => {
    const sub = islandGeometry({ seed: 30 + i, radius: R * p.rad, depth: cfg.depth * p.len, top: 0, segs: 40, levels: 26, bands: 5, lobes: 2, capTop: false, cliff: 0, taper: 2.0, rough: 0.16, flute: 5 });
    sub.geo.translate(Math.cos(p.a) * R * p.r, TOP - cfg.depth * 0.12, Math.sin(p.a) * R * p.r);
    rocks.push(sub.geo);
  });

  const crownY = body.surface(0, 0).y;

  /* --- 사람 크기 구조물 (사람 키 ≈ 3.5): 섬과 탑의 크기를 읽게 하는 단서 --- */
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
  // 3) 집: 섬 한가운데 솟은 거대한 탑 (house.js). 정면(문)이 첫 화면 카메라 쪽을 봄
  const house = createHouse({ mobile });
  house.group.position.set(0, crownY - 4, 0);
  house.group.rotation.y = -Math.atan2(WORLD.heroCam[2], WORLD.heroCam[0]);
  group.add(house.group);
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
  const rockMesh = new THREE.Mesh(mergeRock(rocks), rockMaterial());
  group.add(rockMesh);

  /* --- 섬 윗면: 낮은 돌담 · 오솔길 · 등불 기둥 · 정원 · 작업 창고 · 온실 (탑과 같은 다듬은 돌 재질) --- */
  const est = [];
  const ground = (x, z) => body.surface(x, z).y;
  const polar = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
  const pathAngles = [front, front + 0.75, front - 0.85, front + Math.PI];   // 오솔길 방향 (담에 틈)
  const nearPath = (a, w) => pathAngles.some((p) => Math.abs(Math.atan2(Math.sin(a - p), Math.cos(a - p))) < w);
  // 낮은 돌담: 테라스 바깥 고리 + 바깥쪽 부분 고리, 오솔길 자리는 비움
  for (const [r, from, to] of [[84, 0, Math.PI * 2], [100, front - 1.9, front + 1.6]]) {
    for (let a = from; a < to; a += 3.2 / r) {
      if (nearPath(a, 6 / r)) continue;
      const [x, z] = polar(a, r);
      est.push(at(box(3.3, 1.5 + rand() * 0.4, 1.1, COL.stone2, 0.9 + rand() * 0.15), x, ground(x, z) + 0.6, z, -a - Math.PI / 2));
    }
  }
  // 오솔길: 판석을 지면 굴곡에 맞춰 깔고, 일정 간격으로 등불 기둥
  for (const [a, r0, r1] of [[front, 70, 104], [front + 0.75, 74, 92], [front - 0.85, 74, 92], [front + Math.PI, 72, 100]]) {
    for (let r = r0, k = 0; r < r1; r += 2.9, k++) {
      const jx = (rand() - 0.5) * 0.6;
      const [x, z] = polar(a + jx / r, r);
      est.push(at(box(3.4, 0.35, 2.4, COL.trim, 0.85 + rand() * 0.2), x, ground(x, z) + 0.1, z, -a));
      if (k % 4 === 2) {
        const [lx, lz] = polar(a + 3.2 / r, r);
        est.push(at(box(0.45, 4.6, 0.45, COL.dark, 1.4), lx, ground(lx, lz) + 2.3, lz));
        lampPts.push(V(lx, ground(lx, lz) + 4.9, lz));
      }
    }
  }
  // 정원: 관목 덤불과 작은 나무 (오솔길·건물 자리는 피함)
  const sheds = { shed: front + 0.75, green: front - 0.85 };
  for (let i = 0; i < (mobile ? 40 : 80); i++) {
    const a = rand() * Math.PI * 2, r = 76 + rand() * 26;
    if (nearPath(a, 7 / r) || Math.abs(Math.atan2(Math.sin(a - front), Math.cos(a - front))) < 0.5 && r > 95) continue;
    const [x, z] = polar(a, r), s = 1 + rand() * 1.8;
    est.push(at(finalize(new THREE.IcosahedronGeometry(s, 0).scale(1.3, 0.8, 1.2), COL.leaf, 0.7 + rand() * 0.5), x, ground(x, z) + s * 0.5, z, rand() * 6));
  }
  for (let i = 0; i < 7; i++) {
    const a = front + 1.9 + rand() * 2.4, r = 88 + rand() * 12;
    const [x, z] = polar(a, r), y = ground(x, z), h = 6 + rand() * 5;
    est.push(at(box(0.8, h, 0.8, COL.dark, 1.2), x, y + h / 2, z));
    est.push(at(finalize(new THREE.IcosahedronGeometry(3.2 + rand() * 1.5, 0).scale(1, 1.25, 1), COL.vine, 0.9 + rand() * 0.3), x, y + h + 1.5, z, rand() * 6));
  }
  // 작업 창고: 돌벽 + 박공지붕 + 불 켜진 창 + 굴뚝 + 문 앞 나무 상자
  {
    const a = sheds.shed, [x, z] = polar(a, 90), y = ground(x, z), ry = -a + Math.PI / 2;
    const parts = [
      at(box(13, 8, 9, COL.stone, 0.92), 0, 4, 0),
      at(box(13.8, 0.8, 9.8, COL.trim), 0, 8.2, 0),
      ...[-1, 1].map((s) => at(box(14.6, 0.8, 6.4, COL.roof), 0, 10.6, s * 2.6, 0, -s * 0.62)),
      at(box(2.4, 4.4, 0.3, COL.door), -3.5, 2.2, 4.6),
      at(box(2.6, 2, 0.3, COL.door, 1, 1), 2.8, 4.6, 4.6),
      at(box(3.2, 0.4, 0.8, COL.trim), 2.8, 3.4, 4.9),
      at(box(1.6, 5, 1.6, COL.stone2), 4.5, 12, -1.5),
      at(box(2, 1.6, 2, '#3A3026'), -6.5, 0.8, 6.2), at(box(1.6, 1.4, 1.6, '#3A3026'), -6.2, 2.3, 6.2),
    ];
    est.push(at(mergeGeometries(parts, false), x, y - 0.3, z, ry));
    lampPts.push(V(x + Math.cos(a) * 5.5, y + 5.5, z + Math.sin(a) * 5.5));
  }
  // 온실: 빛나는 유리벽 + 어두운 철골 격자 + 박공 유리지붕 (안에서 크리스탈 빛이 새어 나옴)
  {
    const a = sheds.green, [x, z] = polar(a, 90), y = ground(x, z), ry = -a + Math.PI / 2;
    const W = 16, D = 9, Hh = 6.5, parts = [at(box(W + 1, 1, D + 1, COL.stone2), 0, 0.5, 0)];
    parts.push(at(box(W, Hh, D, COL.door, 1, 0.55), 0, 1 + Hh / 2, 0));
    for (const s of [-1, 1]) parts.push(at(box(W + 0.4, 0.25, D * 0.62, COL.door, 1, 0.5), 0, 1 + Hh + 1.6, s * D * 0.25, 0, -s * 0.6));
    for (let k = -4; k <= 4; k++) parts.push(at(box(0.35, Hh + 0.2, D + 0.3, COL.dark, 1.3), k * W / 8, 1 + Hh / 2, 0));
    parts.push(at(box(W + 0.4, 0.4, D + 0.4, COL.dark, 1.3), 0, 1 + Hh, 0), at(box(W + 0.6, 0.4, 0.4, COL.dark, 1.3), 0, 1 + Hh + 3.2, 0));
    est.push(at(mergeGeometries(parts, false), x, y - 0.2, z, ry));
  }
  group.add(new THREE.Mesh(mergeGeometries(est, false), house.mat));

  /* --- 크리스탈: 모두 탑 높이의 20% 이하. 장면에서 가장 밝은 건 탑 꼭대기 랜턴 --- */
  const items = [];
  const glow = PALETTE.crystal.glow;
  const lights = [];
  // 1) 탑 기단 둘레 군집 4곳 (각 6~10개, 크기 섞어서)
  const baseClusters = [front + 1.05, front - 1.3, front + 2.5, front - 2.6];
  baseClusters.forEach((a, k) => {
    const r = 76 + rand() * 3, [x, z] = polar(a, r), c = V(x, ground(x, z) - 1, z);
    items.push(...burst(rand, { center: c, count: 6 + Math.floor(rand() * 5), minLen: 5, maxLen: 26, rad: 3, spread: 0.65, ring: 4, pow: 1.05 }));
    if (k < 2) lights.push(addCrystalLight(c.clone().setY(c.y + 10), glow, 1.3, 38));
  });
  // 2) 절벽 옆면에 박혀 바깥으로 튀어나온 군집 5곳
  [[front - 0.95, 0.06], [front + 0.62, 0.14], [front + 1.45, 0.08], [front - 1.75, 0.2], [front + 2.9, 0.12]].forEach(([a, u], k) => {
    const { r, y } = body.side(a, u);
    const base = V(Math.cos(a) * (r - 1.5), y, Math.sin(a) * (r - 1.5));
    const n = 5 + Math.floor(rand() * 4);
    for (let i = 0; i < n; i++) {
      const ja = a + (rand() - 0.5) * 0.08, jy = (rand() - 0.5) * 8;
      const dir = V(Math.cos(ja), -0.35 + rand() * 0.8, Math.sin(ja)).normalize();
      const len = 4 + Math.pow(rand(), 1.6) * 18;
      items.push({ pos: base.clone().add(V(0, jy, 0)), dir, len, rad: 1 + len * 0.1, pow: 1.0 });
    }
    if (k < 2) lights.push(addCrystalLight(base.clone().addScaledVector(V(Math.cos(a), 0, Math.sin(a)), 8), glow, 1.2, 34));
  });
  // 3) 섬 아래로 매달린 결정 + 매달린 첨봉 끝에서 거꾸로 자란 결정
  for (let i = 0; i < 5; i++) {
    const a = rand() * Math.PI * 2, u = 0.2 + rand() * 0.3;
    const r = R * body.underside(u) * 0.7;
    items.push({ pos: V(Math.cos(a) * r, TOP - cfg.depth * u, Math.sin(a) * r), dir: V(Math.cos(a) * 0.45, -1, Math.sin(a) * 0.45), len: 12 + rand() * 18, rad: 2.6 + rand() * 2, pow: 0.9 });
  }
  for (const k of [3, 1, 4]) {
    const p = pinnacles[k], cx = Math.cos(p.a) * R * p.r, cz = Math.sin(p.a) * R * p.r;
    const yTip = TOP - cfg.depth * 0.12 - cfg.depth * p.len * 0.8;
    for (let i = 0; i < 3; i++) {
      const dir = V((rand() - 0.5) * 0.7, -1, (rand() - 0.5) * 0.7).normalize();
      items.push({ pos: V(cx + (rand() - 0.5) * 3, yTip + 4, cz + (rand() - 0.5) * 3), dir, len: 6 + rand() * 12, rad: 1.6 + rand(), pow: 1.1 });
    }
  }
  group.add(new THREE.Mesh(crystalCluster(rand, items), crystalMaterial(cfg.power)));
  lights.push(addCrystalLight(V(0, TOP - cfg.depth * 0.42, 0), glow, 1.6, 85)); // 아래 매달린 결정 → 구름을 아래에서 물들임

  // 빛 입자: 랜턴 주변에서 떠오르고, 섬 아래 결정 주변에서도
  const lanternW = house.lanternLocal.clone().add(house.group.position);
  group.add(motes(rand, { sources: [{ pos: lanternW.clone().setY(lanternW.y - 12), radius: 18, height: 60 }, { pos: V(0, TOP - cfg.depth * 0.6, 0), radius: 40, height: 110 }], perSource: mobile ? 40 : 80, size: 0.9 }));
  group.add(lamps(rand, lampPts, { size: 0.9, strength: 2.6 }));
  // 굴뚝 연기
  house.group.updateMatrixWorld(true);
  group.add(smoke(rand, house.chimneyLocal.clone().applyMatrix4(house.group.matrix), { count: mobile ? 10 : 18 }));

  // 안개 폭포 + 떨어지는 빛 알갱이: 고원 가장자리에서 구름 속으로
  {
    const a = front + 0.3, r = body.outlineAt(a) * 1.0 + 2;
    const top = V(Math.cos(a) * r, body.rimY - 1, Math.sin(a) * r);
    group.add(mistFall({ top, bottom: WORLD.cloudY - 10, width: 7, spread: 4.5 }));
    group.add(motes(rand, { sources: [{ pos: top, radius: 3, height: top.y - WORLD.cloudY }], perSource: mobile ? 20 : 40, size: 0.7, fall: true }));
  }

  scene.add(group);
  house.addLights(new THREE.Vector3(...WORLD.heroCam));
  return {
    group,
    house,
    pickable: rockMesh,
    towerTop: lanternW,
    radius: R,
    top: TOP,
    lights,
    // 가장자리 한 점 (사슬·다리 잔해를 걸 위치). a: 각도, t: 반지름 비율
    rimPoint: (a, t = 0.98) => { const r = body.outlineAt(a) * t; return V(Math.cos(a) * r, body.rimY - 1, Math.sin(a) * r); },
  };
}
