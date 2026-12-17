// 중앙 거대섬: 층진 암반 + 섬 한가운데 솟은 거대한 탑(집, house.js). 탑 꼭대기 랜턴이 장면의 키 라이트.
// 사람 크기 폐허·절벽 계단·등불로 섬과 탑의 크기를 읽게 합니다. 남은 크리스탈은 모두 작게.
import * as THREE from 'three';
import { WORLD, PALETTE } from './theme.js';
import { addCrystalLight } from './glsl.js';
import { islandGeometry, stoneBox, mergeRock, rockMaterial } from './terrain.js';
import { crystalMaterial, crystalCluster, burst, motes, lamps } from './crystal.js';
import { mistFall } from './clouds.js';
import { createHouse } from './house.js';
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

  /* --- 크리스탈: 모두 작게 (탑 높이의 20% 이하). 주 광원은 탑 꼭대기 랜턴 --- */
  const items = [];
  // 고원 가장자리 쪽 작은 결정 무리 (테라스 바깥, 윗면에 빛 웅덩이)
  for (let c = 0; c < 5; c++) {
    const a = rand() * Math.PI * 2, r = R * (0.72 + rand() * 0.16);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    items.push(...burst(rand, { center: V(x, body.surface(x, z).y - 1, z), count: 5, minLen: 4, maxLen: 14, rad: 1.8, spread: 0.7, ring: 2, pow: 0.7 }));
  }
  // 아래로 매달린 결정: 구름을 아래에서 물들임
  for (let i = 0; i < 5; i++) {
    const a = rand() * Math.PI * 2, u = 0.2 + rand() * 0.3;
    const r = R * body.underside(u) * 0.7;
    items.push({ pos: V(Math.cos(a) * r, TOP - cfg.depth * u, Math.sin(a) * r), dir: V(Math.cos(a) * 0.45, -1, Math.sin(a) * 0.45), len: 12 + rand() * 18, rad: 2.6 + rand() * 2, pow: 0.9 });
  }
  group.add(new THREE.Mesh(crystalCluster(rand, items), crystalMaterial(cfg.power)));

  /* --- 빛 --- */
  const glow = PALETTE.crystal.glow;
  const lights = [
    addCrystalLight(V(0, TOP - cfg.depth * 0.42, 0), glow, 1.6, 85), // 아래 매달린 결정 → 구름을 아래에서 물들임
  ];

  // 빛 입자: 랜턴 주변에서 떠오르고, 섬 아래 결정 주변에서도
  const lanternW = house.lanternLocal.clone().add(house.group.position);
  group.add(motes(rand, { sources: [{ pos: lanternW.clone().setY(lanternW.y - 8), radius: 14, height: 46 }, { pos: V(0, TOP - cfg.depth * 0.6, 0), radius: 40, height: 110 }], perSource: mobile ? 40 : 80, size: 0.9 }));
  group.add(lamps(rand, lampPts, { size: 0.9, strength: 2.6 }));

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
  };
}
