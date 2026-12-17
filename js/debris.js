// 떠다니는 바위 파편과 크리스탈 조각. 모양 4종(각 InstancedMesh 1회) + 크리스탈 조각 1회.
// 섬 가장자리에 몰리고 멀어질수록 드물어지며, 크기는 아주 작은 것부터 중형까지 10배 이상 차이.
import * as THREE from 'three';
import { islandGeometry, prismGeometry, rockPrism, rockMaterial, makeNoise } from './terrain.js';
import { crystalMaterial } from './crystal.js';
import { PALETTE } from './theme.js';

const dummy = new THREE.Object3D();

/* --- 모양 4종 --- */
function shapes(rand) {
  // 1) 작은 섬: 평평한 윗면 + 뾰족한 아래
  const islet = islandGeometry({ seed: 77, radius: 1, depth: 2.4, top: 0, segs: 16, rings: 3, levels: 9, bands: 3, lobes: 2, plateau: 0.12, cliff: 0.14, rough: 0.22, flute: 4, taper: 1.6 }).geo.toNonIndexed();
  // 2) 뾰족한 바위 조각: 비스듬히 깨진 5각 기둥
  const spike = rockPrism(rand, { sides: 5, len: 2.2, rad: 0.55, tip: 0.9, bury: 0.5, jitter: 0.3, taper: 0.6 });
  // 3) 둥근 바위: 노이즈로 찌그러뜨린 다면체
  const boulder = new THREE.IcosahedronGeometry(1, 1); // 다면체는 원래 비인덱스
  {
    const N = makeNoise(5), p = boulder.attributes.position;
    const col = new Float32Array(p.count * 3), c = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const k = 0.75 + 0.5 * N.noise(x * 1.7 + 3, y * 1.7, z * 1.7);
      p.setXYZ(i, x * k, y * k * 0.8, z * k);
      c.set(PALETTE.rock.slate).lerp(new THREE.Color(PALETTE.rock.slateLit), (y + 1) / 2);
      col.set([c.r, c.g, c.b], i * 3);
    }
    boulder.setAttribute('color', new THREE.BufferAttribute(col, 3));
    boulder.deleteAttribute('uv');
    boulder.computeVertexNormals();
  }
  // 4) 납작한 판: 넓고 얇은 섬 조각
  const slab = islandGeometry({ seed: 91, radius: 1, depth: 0.7, top: 0, segs: 14, rings: 2, levels: 5, bands: 2, lobes: 1, plateau: 0.05, cliff: 0.3, rough: 0.3, flute: 3, taper: 0.8 }).geo.toNonIndexed();
  return [islet, spike, boulder, slab];
}

/**
 * fields: [{ center, edge(섬 반지름), reach(가장자리 밖으로 퍼지는 거리), yBand: [min,max], rocks, shards }]
 */
export function createDebris(scene, rand, fields, { power = 1.2, orbit = null } = {}) {
  // orbit: { center, radius: [min,max], y: [min,max] } — 첫 필드(중앙섬) 파편이 탑 열림 때 정렬할 궤도
  const geos = shapes(rand);
  const shard = prismGeometry(rand, { sides: 6, len: 1, rad: 0.18, tip: 0.45, bury: 0.6, jitter: 0.12, taper: 0.9 });
  shard.translate(0, -0.3, 0);

  const byShape = geos.map(() => []);
  const shards = [];
  const place = (f, near) => {
    const a = rand() * Math.PI * 2;
    const d = Math.pow(rand(), 2.4) * f.reach;               // 가장자리 가까이 몰림
    const r = f.edge * (near ? 0.85 : 1.05) + d;
    const yMid = (f.yBand[0] + f.yBand[1]) / 2, yHalf = (f.yBand[1] - f.yBand[0]) / 2;
    const y = yMid + (rand() * 2 - 1) * yHalf * (0.4 + d / f.reach);
    return { p: new THREE.Vector3(f.center.x + Math.cos(a) * r, f.center.y + y, f.center.z + Math.sin(a) * r), d: d / f.reach };
  };
  // 궤도 자리: 고리 3개에 나눠 같은 방향으로 돌게 (각도는 원래 자리 방향을 이어받아 이동 거리가 짧게)
  const orbitSlot = (p) => {
    if (!orbit) return null;
    const ring = Math.floor(rand() * 3);
    const r = orbit.radius[0] + (orbit.radius[1] - orbit.radius[0]) * (ring / 2) + (rand() - 0.5) * 8;
    return {
      a: Math.atan2(p.z - orbit.center.z, p.x - orbit.center.x), r,
      y: orbit.y[0] + (orbit.y[1] - orbit.y[0]) * (ring / 2) + (rand() - 0.5) * 10,
      w: 0.16 - ring * 0.03,
    };
  };
  for (const [fi, f] of fields.entries()) {
    for (let i = 0; i < f.rocks; i++) {
      const { p, d } = place(f, false);
      // 크기: 0.8 ~ 15. 가까운 곳에는 큰 조각도, 멀리는 작은 것 위주
      const s = 0.8 + Math.pow(rand(), 2.6) * 14 * (1 - d * 0.6);
      const k = Math.floor(rand() * geos.length);
      byShape[k].push({
        p, s: new THREE.Vector3(s * (0.8 + rand() * 0.5), s * (0.7 + rand() * 0.6), s * (0.8 + rand() * 0.5)),
        rot: new THREE.Euler((rand() - 0.5) * 0.6, rand() * 6.28, (rand() - 0.5) * 0.6),
        ph: rand() * 6.28, amp: 0.4 + rand() * 1.4, spin: new THREE.Vector3(0, (rand() - 0.5) * 0.04, 0),
        orb: fi === 0 ? orbitSlot(p) : null,
      });
    }
    for (let i = 0; i < f.shards; i++) {
      const { p } = place(f, true);
      const len = 2 + Math.pow(rand(), 1.5) * 9;
      shards.push({
        p, s: new THREE.Vector3(len, len, len),
        rot: new THREE.Euler(rand() * 6.28, rand() * 6.28, rand() * 6.28),
        ph: rand() * 6.28, amp: 1 + rand() * 2,
        spin: new THREE.Vector3((rand() - 0.5) * 0.12, (rand() - 0.5) * 0.2, (rand() - 0.5) * 0.1),
        orb: fi === 0 ? orbitSlot(p) : null,
      });
    }
  }

  const meshes = [];
  geos.forEach((g, k) => {
    if (!byShape[k].length) return;
    const m = new THREE.InstancedMesh(g, rockMaterial(), byShape[k].length);
    meshes.push([m, byShape[k]]);
  });
  const shardCount = shards.length;
  shard.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(shardCount).map(() => rand()), 1));
  shard.setAttribute('aPow', new THREE.InstancedBufferAttribute(new Float32Array(shardCount).fill(1), 1));
  meshes.push([new THREE.InstancedMesh(shard, crystalMaterial(power), shardCount), shards]);
  for (const [m] of meshes) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); }

  // orbitK: 궤도 정렬 정도(0~1), pullK: 탑 쪽으로 끌리는 정도(호버)
  let orbitK = 0, orbitT = 0, pullK = 0, pullT = 0, lastT = null;
  const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
  const tgt = new THREE.Vector3();
  function write(t) {
    const ko = ease(orbitK);
    for (const [mesh, list] of meshes) {
      for (let i = 0; i < list.length; i++) {
        const it = list[i];
        dummy.position.copy(it.p);
        dummy.position.y += Math.sin(t * 0.35 + it.ph) * it.amp;
        if (it.orb && (ko > 0 || pullK > 0)) {
          const o = it.orb;
          if (ko > 0) {
            const a = o.a + t * o.w;
            tgt.set(orbit.center.x + Math.cos(a) * o.r, o.y + Math.sin(t * 0.5 + it.ph) * 2, orbit.center.z + Math.sin(a) * o.r);
            dummy.position.lerp(tgt, ko);
          }
          if (pullK > 0) {
            // 호버: 탑 축 쪽으로 살짝
            tgt.set(orbit.center.x, dummy.position.y, orbit.center.z);
            dummy.position.lerp(tgt, 0.07 * pullK);
          }
        }
        dummy.rotation.set(it.rot.x + t * it.spin.x, it.rot.y + t * it.spin.y, it.rot.z + t * it.spin.z);
        dummy.scale.copy(it.s);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  write(0);
  return {
    update(t, still = false) {
      const dt = lastT === null ? 0 : Math.min(0.1, t - lastT);
      lastT = t;
      // 궤도 정렬은 탑 열림(1.8초)에 맞춰, 끌림은 빠르게
      orbitK = still ? orbitT : orbitK + clamp01(orbitT - orbitK, dt / 1.6);
      pullK += (pullT - pullK) * (1 - Math.exp(-dt * 5));
      write(still ? 0 : t);   // 움직임 줄이기: 시간을 멈춘 채 상태(궤도/제자리)만 반영
    },
    setOrbit(k) { orbitT = k; },
    setPull(k) { pullT = k; },
  };
}
const clamp01 = (d, step) => Math.max(-step, Math.min(step, d));
