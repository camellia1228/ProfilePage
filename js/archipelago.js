// 프로젝트 섬 군도 + 배경 실루엣 섬 + 섬 사이 사슬·돌다리 잔해 + 첫 화면 근경 섬.
// 프로젝트 섬은 config.js PROJECTS 개수만큼. 중앙섬과 같은 바위 재질·건물 재질·크리스탈 광원 규칙을 씁니다.
//  드로우콜: 바위 1 + 건물 1 + 섬별 크리스탈 N + 등불 1 + 빛 입자 1 + 사슬 1 + 실루엣 2
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD, PALETTE } from './theme.js';
import { SHARED, NOISE, ATMOSPHERE, addCrystalLight, MAX_LIGHTS } from './glsl.js';
import { islandGeometry, mergeRock, rockMaterial, makeRockMaterial } from './terrain.js';
import { crystalMaterial, crystalCluster, burst, motes, lamps } from './crystal.js';
import { finalize, box, at, COL } from './house.js';
import { rng } from './utils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

/*
 * 배치 슬롯: 첫 화면(중앙섬 오른쪽 1/3) 기준으로 손으로 잡은 무리.
 *  [x, y(윗면 높이), z, 반지름]  — 중앙섬 반지름 112의 1/5 ~ 1/8
 *  왼쪽 위 높은 무리(0, 4) · 왼쪽 가운데 낮은 무리(1, 5) · 오른쪽/뒤 무리(2, 3: 3은 중앙섬 뒤에 일부 가려짐)
 */
const SLOTS = [
  // 첫 화면 카메라에서 500~1100 거리: 안개가 약한 중간 거리라 불 켜진 섬으로 또렷이 보임
  [-281, 237, 151, 36],    // 왼쪽 위, 중앙섬보다 높음
  [-151, 135, 313, 26],    // 텍스트와 탑 사이, 사슬로 중앙섬에 매달림
  [195, 282, -166, 31],    // 탑 오른쪽, 중앙섬보다 높음
  [103, 82, -268, 30],     // 중앙섬 뒤, 일부 가려짐
  [-434, 426, -55, 38],    // 왼쪽 위 멀리, 가장 높음
  [-127, 33, 392, 24],     // 탑 아래 앞쪽, 끊긴 돌다리

  // PROJECTS가 늘어날 때를 위한 여분
  [470, 260, -620, 16],
  [-760, 140, -260, 18],
];

/* ---------- 작은 도우미 ---------- */
const cyl = (rt, rb, h, seg, hex, k, emit) => finalize(new THREE.CylinderGeometry(rt, rb, h, seg), hex, k, emit);
const cone = (r, h, seg, hex, k) => finalize(new THREE.ConeGeometry(r, h, seg), hex, k);
// z축 회전까지 (풍차 날개, 기운 망원경)
function atE(geo, x, y, z, rx, ry, rz) {
  geo.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), V(1, 1, 1)));
  return geo;
}
// 박공지붕 두 장
const gable = (w, d, y, pitch = 0.6, hex = COL.roof) =>
  [-1, 1].map((s) => at(box(w + 0.8, 0.5, d * 0.62, hex), 0, y + d * 0.17, s * d * 0.24, 0, -s * pitch));
// 창 하나 (불 켜짐 여부) + 창틀
const win = (w, h, x, y, z, ry, lit) => [
  at(box(w + 0.5, h + 0.5, 0.25, COL.trim), x, y, z, ry),
  at(box(w, h, 0.4, COL.door, 1, lit ? 1 : 0), x, y, z, ry),
];

/* ---------- 랜드마크 6종: 실루엣이 서로 다르게. 로컬 좌표, 지면 y=0, 정면 +z ---------- */
const LANDMARKS = [
  // 0) 관측대: 둥근 석조 몸통 + 돔 + 기운 망원경
  function observatory(rand) {
    const p = [];
    p.push(at(cyl(6, 6.6, 7, 14, COL.stone), 0, 3.5, 0));
    p.push(at(cyl(6.7, 6.7, 0.8, 14, COL.trim), 0, 7.3, 0));
    p.push(at(finalize(new THREE.SphereGeometry(6.1, 14, 6, 0, TAU, 0, Math.PI / 2), COL.roof2), 0, 7.6, 0));
    p.push(atE(cyl(0.8, 1.2, 10, 8, COL.rib), 1.8, 12.5, 1.2, 0.85, 0.4, 0));
    for (let i = 0; i < 4; i++) {
      const a = -0.9 + i * 0.6;
      p.push(...win(1.3, 2.4, Math.sin(a) * 6.35, 4, Math.cos(a) * 6.35, a, i !== 2));
    }
    p.push(at(box(6, 4, 5, COL.stone2), -7, 2, -1), at(box(6.6, 0.5, 5.8, COL.roof), -7, 4.4, -1, 0, 0), ...win(1.2, 1.6, -7, 2.4, 1.6, 0, true));
    return { parts: p, lamps: [V(2.5, 1.3, 7.5), V(-9.5, 1.3, 2.2)], top: 16 };
  },
  // 1) 종탑: 네모난 탑 + 기둥 사이로 보이는 종 + 뾰족 지붕
  function bellTower(rand) {
    const p = [];
    p.push(at(box(5.6, 17, 5.6, COL.stone), 0, 8.5, 0));
    for (const y of [0.4, 8.5, 16.6]) p.push(at(box(6.4, 0.7, 6.4, COL.trim), 0, y, 0));
    for (const [x, z] of [[-2.5, -2.5], [2.5, -2.5], [-2.5, 2.5], [2.5, 2.5]]) p.push(at(box(1, 6, 1, COL.stone2), x, 20, z));
    p.push(at(box(6.4, 0.8, 6.4, COL.trim), 0, 23.3, 0));
    p.push(at(cyl(1.2, 2, 2.8, 10, '#5A4A3C'), 0, 20.2, 0));
    p.push(at(finalize(new THREE.ConeGeometry(4.8, 7, 4, 1).rotateY(Math.PI / 4), COL.roof), 0, 27.2, 0));
    p.push(at(box(0.3, 2.4, 0.3, COL.rib), 0, 31.6, 0));
    p.push(...win(1, 2.6, 0, 6, 2.85, 0, true), ...win(1, 2.6, 0, 12, 2.85, 0, false), ...win(1, 2.6, 2.85, 12, 0, Math.PI / 2, true));
    p.push(at(box(2, 3.6, 0.4, COL.door), 0, 1.8, 2.85));
    // 옆 작은 집
    p.push(at(box(7, 5, 6, COL.stone2), 6.8, 2.5, -1.5), ...gable(7, 6, 5, 0.6).map((g) => g.translate(6.8, 0, -1.5)), ...win(1.2, 1.6, 6.8, 2.6, 1.6, 0, true));
    return { parts: p, lamps: [V(1.8, 4.2, 3.4), V(0, 20.2, 0)], top: 32 };
  },
  // 2) 아치 문 + 오두막: 반원 아치가 실루엣
  function archCottage(rand) {
    const p = [];
    for (const s of [-1, 1]) p.push(at(box(1.8, 10, 1.8, COL.stone), s * 4.6, 5, 5));
    p.push(at(finalize(new THREE.TorusGeometry(4.6, 0.9, 4, 12, Math.PI), COL.stone), 0, 10, 5));
    p.push(at(box(9, 6, 7, COL.stone2), 0, 3, -4), at(box(9.6, 0.6, 7.6, COL.trim), 0, 6.2, -4));
    p.push(...gable(9, 7, 6.2, 0.62).map((g) => g.translate(0, 0, -4)));
    p.push(at(box(1.4, 4, 1.4, COL.stone), 3, 9, -5.5));
    p.push(...win(1.4, 1.8, -2.5, 3.4, -0.45, 0, true), ...win(1.4, 1.8, 2.5, 3.4, -0.45, 0, true), at(box(1.8, 3.4, 0.4, COL.door), 0, 1.7, -0.45));
    for (const s of [-1, 1]) p.push(at(box(4, 1.3, 0.9, COL.stone2, 0.9), s * 8, 0.65, 5));
    return { parts: p, lamps: [V(-4.6, 10.6, 5.8), V(4.6, 10.6, 5.8)], top: 15 };
  },
  // 3) 등대: 가늘고 높은 팔각 탑 + 불 켜진 등실
  function lighthouse(rand) {
    const p = [];
    p.push(at(cyl(2.6, 3.9, 22, 8, COL.stone), 0, 11, 0));
    for (const y of [7, 14.5]) p.push(at(cyl(3.6 - y * 0.05, 3.7 - y * 0.05, 0.6, 8, COL.trim), 0, y, 0));
    p.push(at(cyl(4.4, 4.4, 0.7, 8, COL.trim), 0, 22.3, 0));
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; p.push(at(box(0.25, 1.4, 0.25, COL.rib), Math.cos(a) * 4.1, 23.3, Math.sin(a) * 4.1)); }
    p.push(at(cyl(2.4, 2.4, 3.4, 8, COL.door, 1, 1), 0, 24.4, 0));
    p.push(at(cone(3.1, 3.6, 8, COL.roof), 0, 27.9, 0), at(box(0.25, 2, 0.25, COL.rib), 0, 30.6, 0));
    p.push(...win(0.9, 1.8, 0, 5, 3.6, 0, true), ...win(0.9, 1.8, 3.2, 11, 0.6, 1.4, true), ...win(0.9, 1.8, -1.2, 17, 2.75, -0.4, false));
    p.push(at(box(6, 4, 5, COL.stone2), -6.5, 2, 1), at(box(6.6, 0.5, 5.8, COL.roof), -6.5, 4.4, 1), ...win(1.2, 1.6, -6.5, 2.2, 3.6, 0, true));
    return { parts: p, lamps: [V(0, 24.4, 0), V(2, 1.3, 5)], top: 31, beacon: V(0, 24.4, 0) };
  },
  // 4) 정자 + 섬 밖으로 끊긴 돌다리
  function pavilionBridge(rand, r) {
    const p = [];
    p.push(at(box(9, 0.8, 9, COL.trim), 0, 0.4, 0));
    for (const [x, z] of [[-3.6, -3.6], [3.6, -3.6], [-3.6, 3.6], [3.6, 3.6]]) p.push(at(box(0.8, 7, 0.8, COL.stone2), x, 4.3, z));
    p.push(at(box(9.4, 0.8, 9.4, COL.trim), 0, 8, 0));
    p.push(at(finalize(new THREE.ConeGeometry(7.2, 5, 4, 1).rotateY(Math.PI / 4), COL.roof), 0, 10.9, 0));
    p.push(at(box(2.2, 1.4, 2.2, COL.door, 1, 1), 0, 1.5, 0)); // 안쪽 불빛 상자
    // 다리: 섬 가장자리에서 바깥(+x)으로 뻗다가 끊김, 마지막 조각은 기울어 떨어지는 중
    const x0 = r * 0.55;
    for (let k = 0; k < 6; k++) {
      const x = x0 + k * 4.2, drop = k * k * 0.06;
      if (k === 4) continue;                              // 빠진 조각
      p.push(atE(box(4, 1.1, 4.2, COL.stone2, 0.95), x, -0.5 - drop, 9, 0, 0, k === 5 ? -0.25 : 0));
      if (k < 4) for (const s of [-1, 1]) p.push(at(box(0.5, 1.4, 0.5, COL.stone), x, 0.6 - drop, 9 + s * 1.9));
    }
    p.push(at(box(2, 9, 2, COL.stone), x0 + 6, -5.5, 9)); // 다리 아래 기둥 하나
    return { parts: p, lamps: [V(x0, 2.2, 7), V(0, 6, 0)], top: 13 };
  },
  // 5) 풍차: 원뿔 지붕 + 날개 네 장
  function windmill(rand) {
    const p = [];
    p.push(at(cyl(2.6, 4.1, 12, 8, COL.stone), 0, 6, 0));
    p.push(at(cyl(3, 3, 0.6, 8, COL.trim), 0, 12.2, 0));
    p.push(at(cone(3.5, 4, 8, COL.roof), 0, 14.5, 0));
    p.push(at(cyl(0.5, 0.5, 2.4, 6, COL.rib).rotateX(Math.PI / 2), 0, 12.6, 3));
    const hub = V(0, 12.6, 3.6);
    for (let k = 0; k < 4; k++) {
      const a = k * Math.PI / 2 + 0.35;
      p.push(atE(box(1.8, 9, 0.25, COL.cloth, 0.55), hub.x + Math.sin(a) * 5, hub.y + Math.cos(a) * 5, hub.z, 0, 0, -a));
      p.push(atE(box(0.3, 10, 0.3, COL.rib), hub.x + Math.sin(a) * 5, hub.y + Math.cos(a) * 5, hub.z + 0.2, 0, 0, -a));
    }
    p.push(...win(1, 1.8, 0, 4, 3.8, 0, true), ...win(1, 1.6, 0, 9, 3.1, 0, true), at(box(1.8, 3, 0.4, COL.door), 0, 1.5, 3.9).translate(1.8, 0, 0));
    p.push(at(box(3, 2, 2.4, '#3A3026'), 5, 1, 3));
    return { parts: p, lamps: [V(2.8, 3.6, 4.6)], top: 22 };
  },
];

/* ---------- 배경 실루엣 섬: 안개 속 3층 깊이 (InstancedMesh, 클릭 불가) ---------- */
function silhouetteMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { ...SHARED, uRock: { value: new THREE.Color(PALETTE.rock.slate) } },
    vertexShader: /* glsl */`
      attribute float aFog;
      varying vec3 vWorld; varying vec3 vNrm; varying float vFog; varying vec3 vCol;
      void main() {
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.);
        vWorld = w.xyz; vFog = aFog; vCol = color;
        vNrm = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      ${NOISE}
      ${ATMOSPHERE}
      uniform vec3 uRock;
      varying vec3 vWorld; varying vec3 vNrm; varying float vFog; varying vec3 vCol;
      void main() {
        vec3 v = normalize(cameraPosition - vWorld);
        vec3 n = normalize(vNrm + 1e-5);
        vec3 c = vCol * .55 + uRock * .1;
        // 달 쪽 가장자리만 차갑게 → 겹친 섬들이 서로 분리되어 읽힘
        float rim = pow(1. - max(dot(n, v), 0.), 3.) * smoothstep(-.3, .6, dot(n, uMoonDir));
        c += uMoonColor * rim * .5;
        vec3 d = normalize(vWorld - cameraPosition);
        vec3 sky = skyGradient(normalize(vec3(d.x, max(d.y, 0.) * .7, d.z)));
        c = mix(c, sky, vFog);
        c = mix(c, uFogLow, smoothstep(uCloudY + 30., uCloudY - 25., vWorld.y));
        gl_FragColor = vec4(c, 1.);
      }`,
    vertexColors: true,
  });
}

function backgroundIslands(scene, rand, count, avoid = []) {
  // 모양 2종: 키 큰 섬 / 납작한 섬
  const shapes = [
    // 윗면을 둥근 언덕으로(crown): 멀리서 평평한 탁자처럼 보이지 않게
    islandGeometry({ seed: 501, radius: 1, depth: 2.2, top: 0, segs: 28, rings: 4, levels: 16, bands: 4, lobes: 2, plateau: 0.15, crown: 0.28, cliff: 0.1, taper: 1.5, rough: 0.22, flute: 5 }).geo,
    islandGeometry({ seed: 517, radius: 1, depth: 1.3, top: 0, segs: 28, rings: 4, levels: 12, bands: 3, lobes: 3, plateau: 0.2, crown: 0.18, cliff: 0.14, taper: 1.1, rough: 0.26, flute: 4 }).geo,
  ];
  // 층: [거리 범위, 크기 범위, 안개]
  const layers = [
    { d: [950, 1300], s: [14, 46], fog: 0.6, share: 0.2, h: 520 },
    { d: [1400, 2000], s: [30, 90], fog: 0.68, share: 0.35, h: 620 },
    { d: [2200, 3200], s: [60, 170], fog: 0.84, share: 0.4, h: 900 },
  ];
  const lists = [[], []];
  const dummy = new THREE.Object3D();
  let made = 0;
  layers.forEach((L, li) => {
    const n = li === layers.length - 1 ? count - made : Math.round(count * L.share);
    made += n;
    for (let i = 0; i < n; i++) {
      // 카메라 반대편(섬 뒤쪽)의 넓은 호, 일부는 옆으로
      // 각도는 층마다 어긋나게 흩고, 높이는 크게 달리 (한 줄로 늘어선 띠가 되지 않게)
      // 프로젝트 섬 가까이는 피함: 투어로 다가갔을 때 배경 섬이 코앞에 납작하게 보이지 않게
      let a, d, y, tries = 0;
      do {
        a = ((i + rand() * 0.8) / n - 0.5) * 3.4 + li * 0.21;
        d = L.d[0] + rand() * (L.d[1] - L.d[0]) + tries * 250;
        y = -15 + Math.pow(rand(), 0.9) * L.h;
        dummy.position.set(Math.sin(a) * d - 120, y, -Math.cos(a) * d);
      } while (tries++ < 4 && avoid.some((c) => c.distanceTo(dummy.position) < 420));
      const s = L.s[0] + Math.pow(rand(), 1.7) * (L.s[1] - L.s[0]);
      dummy.rotation.set((rand() - 0.5) * 0.12, rand() * TAU, (rand() - 0.5) * 0.12);
      dummy.scale.set(s * (0.7 + rand() * 0.6), s * (0.7 + rand() * 0.9), s * (0.7 + rand() * 0.6));
      dummy.updateMatrix();
      lists[rand() < 0.6 ? 0 : 1].push([dummy.matrix.clone(), L.fog + (rand() - 0.5) * 0.06]);
    }
  });
  const mat = silhouetteMaterial();
  shapes.forEach((g, k) => {
    const list = lists[k];
    if (!list.length) return;
    const geo = g.toNonIndexed();
    geo.computeVertexNormals();
    geo.setAttribute('aFog', new THREE.InstancedBufferAttribute(new Float32Array(list.map((x) => x[1])), 1));
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([mx], i) => m.setMatrixAt(i, mx));
    m.frustumCulled = false;
    m.name = 'bg-islands';
    scene.add(m);
  });
}

/* ---------- 사슬: 늘어진 현수선을 따라 고리를 엇갈려 놓음 (InstancedMesh 1회) ---------- */
function chainLinks(chains, linkLen = 4.2) {
  const mats = [];
  const q = new THREE.Quaternion(), twist = new THREE.Quaternion(), s = V(1, 1, 1);
  const UP = V(1, 0, 0);
  for (const pts of chains) {
    const curve = new THREE.CatmullRomCurve3(pts);
    const n = Math.max(2, Math.floor(curve.getLength() / (linkLen * 0.78)));
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      const p = curve.getPointAt(u), t = curve.getTangentAt(u);
      q.setFromUnitVectors(UP, t);
      twist.setFromAxisAngle(UP, i % 2 ? Math.PI / 2 : 0);
      mats.push(new THREE.Matrix4().compose(p, q.clone().multiply(twist), s));
    }
  }
  const link = finalize(new THREE.TorusGeometry(1, 0.32, 4, 10).scale(linkLen / 2.6, 1, 1), '#30333C');
  return { link, mats };
}
// a → b 사이 늘어진 현수선 점들. broken이면 중간에서 끊겨 아래로 늘어짐
function catenary(a, b, sag, broken = 0) {
  const pts = [];
  const N = 18;
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    if (broken && u > broken) break;
    const p = a.clone().lerp(b, u);
    p.y -= sag * 4 * u * (1 - u);
    pts.push(p);
  }
  if (broken) {
    const end = pts[pts.length - 1];
    for (let k = 1; k <= 4; k++) pts.push(end.clone().add(V(k * 0.6, -k * sag * 0.22, k * 0.3)));
  }
  return pts;
}

/* ---------- 본체 ---------- */
export function createArchipelago(scene, { projects, central, mobile = false }) {
  const rand = rng(2718);
  const rockGeos = [], nearGeos = [], buildGeos = [], lampPts = [], glowPts = [], moteSrc = [];
  // 프로젝트 섬 전용 재질: 중앙섬과 같은 셰이더, 림·보조광만 강하게 → 어두운 하늘에서 실루엣이 확실히 분리
  const islandRock = makeRockMaterial();
  islandRock.uniforms.uMoonRim.value = 3.2;
  islandRock.uniforms.uFill.value.set('#55608F');
  const islandBuild = makeRockMaterial({ emissive: true, strata: 0.3 });
  islandBuild.uniforms.uMoonRim.value = 3.2;
  islandBuild.uniforms.uFill.value.set('#55608F');
  islandBuild.uniforms.uEmit.value = 2.8;
  islandBuild.uniforms.uVein.value = 0;
  islandBuild.uniforms.uEmitColor.value.copy(central.house.mat.uniforms.uEmitColor.value);
  const islands = [];
  const heroCam = V(...WORLD.heroCam);

  projects.forEach((proj, i) => {
    const [sx, sy, sz, r] = SLOTS[i % SLOTS.length];
    // 슬롯이 모자라면 바깥쪽으로 밀어 겹치지 않게
    const ring = Math.floor(i / SLOTS.length);
    const center = V(sx * (1 + ring * 0.6), sy + ring * 60, sz * (1 + ring * 0.6) - ring * 200);
    // 지형 노이즈는 큰 섬 기준 주파수라, 반지름 90으로 만든 뒤 줄여서 작은 섬도 같은 굴곡·지층을 갖게 함
    const big = islandGeometry({
      seed: 130 + i * 17, radius: 90, depth: 90 * (2.1 + rand() * 0.8), top: 0, segs: mobile ? 44 : 64, rings: 8,
      levels: mobile ? 26 : 36, bands: 5, lobes: 2 + (i % 2), plateau: 0.07, cliff: 0.12, taper: 1.35 + rand() * 0.3, rough: 0.18, flute: 7, crown: 4,
    });
    const ks = r / 90;
    big.geo.scale(ks, ks, ks).translate(center.x, center.y, center.z);
    const body = {
      geo: big.geo,
      surface: (x, z) => ({ y: big.surface(x / ks, z / ks).y * ks }),
      outlineAt: (a) => big.outlineAt(a) * ks,
      side: (a, u) => { const s = big.side(a, u); return { r: s.r * ks, y: s.y * ks }; },
      underside: big.underside,
    };
    rockGeos.push(body.geo);
    const ground = (x, z) => body.surface(x - center.x, z - center.z).y + center.y; // 월드 좌표 → 윗면 높이

    // 랜드마크: 정면(+z)이 첫 화면 카메라 쪽을 보게
    const face = Math.atan2(heroCam.x - center.x, heroCam.z - center.z);
    const lm = LANDMARKS[i % LANDMARKS.length](rand, r);
    const off = V((rand() - 0.5) * r * 0.25, 0, -r * 0.12).applyAxisAngle(V(0, 1, 0), face);
    const base = V(center.x + off.x, ground(center.x + off.x, center.z + off.z) - 0.3, center.z + off.z);
    const LS = 1.3;   // 랜드마크 크기 (섬이 커진 만큼 함께)
    const m = new THREE.Matrix4().compose(base, new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), face), V(LS, LS, LS));
    lm.top *= LS;
    for (const g of lm.parts) { g.applyMatrix4(m); buildGeos.push(g); }
    for (const p of lm.lamps) lampPts.push(p.clone().applyMatrix4(m));

    // 윗면: 관목·작은 나무·판석 (빈 원판처럼 보이지 않게)
    for (let k = 0; k < (mobile ? 6 : 11); k++) {
      const a = rand() * TAU, rr = r * (0.35 + rand() * 0.5);
      const x = center.x + Math.cos(a) * rr, z = center.z + Math.sin(a) * rr, y = ground(x, z);
      if (Math.hypot(x - base.x, z - base.z) < 8) continue;           // 랜드마크 자리는 비움
      const s = 0.8 + rand() * 1.3;
      buildGeos.push(at(finalize(new THREE.IcosahedronGeometry(s, 0).scale(1.3, 0.8, 1.2), COL.leaf, 0.7 + rand() * 0.5), x, y + s * 0.4, z, rand() * 6));
    }
    for (let k = 0; k < 2; k++) {
      const a = face + 1.6 + k * 1.3 + rand() * 0.4, rr = r * 0.62;
      const x = center.x + Math.cos(a) * rr, z = center.z + Math.sin(a) * rr, y = ground(x, z), h = 3.5 + rand() * 2.5;
      buildGeos.push(at(box(0.5, h, 0.5, COL.dark, 1.2), x, y + h / 2, z));
      buildGeos.push(at(finalize(new THREE.IcosahedronGeometry(2 + rand(), 0).scale(1, 1.25, 1), COL.vine, 0.9 + rand() * 0.3), x, y + h + 1, z, rand() * 6));
    }
    for (let d = r * 0.85; d > 6; d -= 2.6) {                            // 정면 가장자리에서 랜드마크까지 판석 길
      const x = base.x + Math.sin(face) * d, z = base.z + Math.cos(face) * d;
      buildGeos.push(at(box(2.4, 0.3, 1.8, COL.trim, 0.8 + rand() * 0.2), x + (rand() - 0.5) * 0.5, ground(x, z) + 0.05, z, face));
    }

    // 가장자리 등불 몇 개 + 작은 돌무더기
    for (let k = 0; k < 3; k++) {
      const a = face + (k - 1) * 0.9 + (rand() - 0.5) * 0.3, rr = body.outlineAt(a) * 0.8;
      const x = center.x + Math.cos(a) * rr, z = center.z + Math.sin(a) * rr, y = ground(x, z);
      buildGeos.push(at(box(0.4, 3.4, 0.4, COL.dark, 1.4), x, y + 1.7, z));
      lampPts.push(V(x, y + 3.7, z));
    }

    // 크리스탈 (프로젝트 색): 윗면 가장자리 군집 + 절벽 군집 + 아래 매달린 결정
    const items = [];
    const ca = face - 1.1 - rand() * 0.6, cr = body.outlineAt(ca) * 0.72;
    const cpos = V(center.x + Math.cos(ca) * cr, 0, center.z + Math.sin(ca) * cr);
    cpos.y = ground(cpos.x, cpos.z) - 0.6;
    items.push(...burst(rand, { center: cpos, count: 6 + Math.floor(rand() * 3), minLen: 2.5, maxLen: 8, rad: 1.3, spread: 0.42, ring: 1.6 }));
    {
      const a = face + 0.7 + rand() * 0.5, { r: sr, y } = body.side(a, 0.18);
      const p = V(center.x + Math.cos(a) * (sr - 0.8), center.y + y, center.z + Math.sin(a) * (sr - 0.8));
      for (let k = 0; k < 4; k++) {
        const ja = a + (rand() - 0.5) * 0.25;
        items.push({ pos: p.clone().add(V(0, (rand() - 0.5) * 3, 0)), dir: V(Math.cos(ja), -0.2 + rand() * 0.7, Math.sin(ja)), len: 2 + rand() * 5, rad: 0.7 + rand() * 0.4 });
      }
    }
    for (let k = 0; k < 3; k++) {
      const a = rand() * TAU, rr = r * body.underside(0.35) * 0.5;
      items.push({ pos: V(center.x + Math.cos(a) * rr, center.y - r * 0.8, center.z + Math.sin(a) * rr), dir: V(Math.cos(a) * 0.3, -1, Math.sin(a) * 0.3), len: 3 + rand() * 5, rad: 1 + rand() * 0.6 });
    }
    const hex = proj.pal?.[2] ?? PALETTE.crystal.body;
    const cmat = crystalMaterial(1.35, hex);
    const crystals = new THREE.Mesh(crystalCluster(rand, items), cmat);
    crystals.name = `crystal-${proj.id}`;
    scene.add(crystals);
    // 광원은 군집 위쪽 바깥에 띄워 절벽에 진한 얼룩이 지지 않게
    const lpos = cpos.clone().add(V(Math.cos(ca) * 5, 9, Math.sin(ca) * 5));
    const light = SHARED.uLightCount.value < MAX_LIGHTS ? addCrystalLight(lpos, hex, 0.7, r * 1.6) : null;
    moteSrc.push({ pos: cpos.clone(), radius: r * 0.25, height: r * 1.6 });
    glowPts.push(cpos.clone().add(V(0, 4, 0)));

    // 아래에서 올려다봐도 불 켜진 섬으로 읽히게:
    // 1) 절벽에 파 넣은 창 (카메라 쪽 절벽면, 바깥을 향함)
    for (let k = 0; k < 6; k++) {
      const a = face + (k - 2.5) * 0.32 + (rand() - 0.5) * 0.12, u = 0.06 + rand() * 0.22;
      const { r: sr, y } = body.side(a, u);
      const ry = Math.PI / 2 - a;                     // 상자 +z를 바깥으로
      const x = center.x + Math.cos(a) * (sr - 0.2), z = center.z + Math.sin(a) * (sr - 0.2);
      const lit = k !== 3;
      const w = 1.4 + rand() * 0.8, h = 2 + rand() * 1.4;
      buildGeos.push(at(box(w + 0.7, h + 0.7, 1.2, COL.trim), x, center.y + y, z, ry));
      buildGeos.push(at(box(w, h, 1.4, COL.door, 1, lit ? 1 : 0), x, center.y + y, z, ry));
      if (lit && k % 2 === 0) lampPts.push(V(x + Math.cos(a) * 1.5, center.y + y - h * 0.6, z + Math.sin(a) * 1.5));
    }
    // 2) 가장자리에 매단 등불: 줄 + 등
    for (let k = 0; k < 3; k++) {
      const a = face + (k - 1) * 0.75 + 0.35, rr = body.outlineAt(a) * 0.98;
      const x = center.x + Math.cos(a) * rr, z = center.z + Math.sin(a) * rr, y = center.y - 1;
      const L = 5 + rand() * 5;
      buildGeos.push(at(box(0.15, L, 0.15, COL.dark), x, y - L / 2, z));
      buildGeos.push(at(box(1, 1.4, 1, COL.door, 1, 1), x, y - L - 0.6, z));
      lampPts.push(V(x, y - L - 0.6, z));
    }
    // 3) 섬 아래 매달린 크리스탈의 빛무리
    glowPts.push(V(center.x, center.y - r * 0.85, center.z));

    // 클릭 판정용 보이지 않는 덩어리 (섬 + 랜드마크를 감쌈). 레이캐스트는 visible을 보지 않음
    const hit = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial());
    hit.visible = false;
    hit.position.copy(center).add(V(0, lm.top * 0.3 - r * 0.6, 0));
    hit.scale.set(r * 1.25, r * 1.6 + lm.top * 0.5, r * 1.25);
    hit.userData.island = i;
    hit.updateMatrixWorld(true);
    scene.add(hit);

    islands.push({
      index: i, project: proj, center, radius: r, ground: center.y,
      top: V(base.x, base.y + lm.top, base.z),       // 이름표·랜드마크 꼭대기
      crystal: cpos, crystals, mat: cmat, light, hit,
      power: 1.35, hover: false, visited: false,
    });
  });

  /* --- 첫 화면 근경 섬: 왼쪽 아래 화면 밖으로 잘린 큰 어두운 덩어리 (클릭 불가) --- */
  const near = mobile ? null : (() => {
    // 윗면이 울퉁불퉁하고 오른쪽으로 기운 덩어리: 옆에서 봐도 평평한 판으로 읽히지 않게
    const b = islandGeometry({ seed: 909, radius: 70, depth: 170, top: 0, segs: 72, rings: 8, levels: 34, bands: 6, lobes: 3, plateau: 0.16, crown: 9, cliff: 0.1, taper: 1.4, rough: 0.2, flute: 7 });
    const c = V(-262, 42, 655);   // 첫 화면 왼쪽 아래 모서리 (화면 밖으로 잘림)
    const M = new THREE.Matrix4().compose(c, new THREE.Quaternion().setFromEuler(new THREE.Euler(0.06, 0.4, -0.13)), V(1, 1, 1));
    b.geo.applyMatrix4(M);
    nearGeos.push(b.geo);
    // 가까운 섬에도 사람의 흔적: 부러진 아치 문, 마른 나무, 쓰러진 기둥 (하늘을 배경으로 실루엣)
    const props = [];
    const gy = (x, z) => b.surface(x, z).y;
    { // 부러진 열주: 높이가 제각각인 기둥 셋 + 머리돌, 상인방 하나는 바닥에 떨어져 있음
      for (const [dx, h, cap] of [[0, 15, true], [7, 9, false], [14, 4.5, false]]) {
        const x = 24 + dx, z = 12 - dx * 0.3, y = gy(x, z);
        props.push(at(cyl(1.3, 1.5, h, 8, COL.stone2, 0.8), x, y + h / 2 - 0.4, z));
        if (cap) props.push(at(box(3.6, 1.2, 3.6, COL.stone2, 0.8), x, y + h, z));
      }
      const x = 34, z = 18;
      props.push(atE(box(8, 1.4, 2.4, COL.stone2, 0.7), x, gy(x, z) + 0.6, z, 0.1, 0.8, 0.05));
    }
    { // 마른 나무: 줄기 + 비튼 가지
      const x = 8, z = 24, y = gy(x, z);
      props.push(atE(box(1.4, 14, 1.4, COL.dark), x, y + 6.5, z, 0, 0, 0.08));
      for (const [h, a, l] of [[9, 0.9, 8], [11, -0.8, 6], [12.5, 0.5, 5], [6, -1.1, 5]]) props.push(atE(box(0.6, l, 0.6, COL.dark), x + Math.sin(a) * l * 0.45, y + h + Math.cos(a) * l * 0.4, z, 0, 0, -a));
    }
    { const x = 44, z = -6, y = gy(x, z); props.push(atE(box(2.4, 2.4, 12, COL.stone2, 0.75), x, y + 1, z, 0, 0.5, 0.1)); }
    for (const g of props) { g.applyMatrix4(M); g.deleteAttribute('emit'); nearGeos.push(g); }
    return c;
  })();

  /* --- 사슬·돌다리 잔해 --- */
  const chains = [];
  const toward = (p) => Math.atan2(p.z, p.x);
  const isl = (k) => islands[k];
  if (isl(1)) chains.push(catenary(central.rimPoint(toward(isl(1).center)), isl(1).center.clone().add(V(8, -3, -6)), 46));
  if (isl(0) && isl(4)) chains.push(catenary(isl(0).center.clone().add(V(-10, -2, -8)), isl(4).center.clone().add(V(12, -3, 10)), 60));
  if (isl(2)) chains.push(catenary(central.rimPoint(toward(isl(2).center) + 0.12), isl(2).center, 40, 0.45));
  if (isl(3)) chains.push(catenary(central.rimPoint(toward(isl(3).center) - 0.25), isl(3).center.clone().add(V(-6, -2, 6)), 30));
  if (isl(0) && isl(1)) chains.push(catenary(isl(1).center.clone().add(V(-6, -4, -6)), isl(0).center.clone().add(V(8, -6, 10)), 30, 0.55));
  const { link, mats } = chainLinks(chains);
  const chainMesh = new THREE.InstancedMesh(link, rockMaterial(), mats.length);
  mats.forEach((mx, i) => chainMesh.setMatrixAt(i, mx));
  chainMesh.frustumCulled = false;
  scene.add(chainMesh);

  // 돌다리 잔해: 중앙섬 가장자리에서 섬 5 쪽으로 뻗다 끊긴 아치 다리 (판석 + 난간 + 아래 아치 띠)
  if (isl(5)) {
    const a0 = toward(isl(5).center), p0 = central.rimPoint(a0, 0.96), p1 = isl(5).center.clone().setY(isl(5).ground);
    const dir = p1.clone().sub(p0), len = dir.length();
    dir.normalize();
    const ry = Math.atan2(dir.x, dir.z);
    // 이어진 상판 한 덩어리씩: [시작 거리, 끝 거리, 높이, 기울기(+면 끝이 내려감)]
    const deck = (d0, d1, y, tilt, rails = true) => {
      const L = d1 - d0, dc = (d0 + d1) / 2, x = p0.x + dir.x * dc, z = p0.z + dir.z * dc;
      buildGeos.push(at(box(6, 1.2, L, COL.stone2, 0.95), x, y, z, ry, tilt));
      if (rails) for (const s of [-1, 1]) buildGeos.push(at(box(0.6, 1.3, L, COL.stone, 0.9), x + Math.cos(ry) * s * 2.7, y + 1.2, z - Math.sin(ry) * s * 2.7, ry, tilt));
      // 상판 아래 아치 받침: 반원 띠를 거꾸로
      for (let k = 1; k * 12 < L; k++) {
        const d = d0 + k * 12, ax = p0.x + dir.x * d, az = p0.z + dir.z * d;
        buildGeos.push(at(finalize(new THREE.TorusGeometry(3.2, 0.7, 4, 10, Math.PI).rotateZ(Math.PI).rotateY(Math.PI / 2), COL.stone, 0.8), ax, y - 0.6 - Math.sin(tilt) * (d - dc), az, ry));
      }
      return [x, y, z];
    };
    const y0 = p0.y - 0.5;
    deck(0, 40, y0, 0);
    lampPts.push(V(p0.x + dir.x * 2 + Math.cos(ry) * 2.7, y0 + 3.2, p0.z + dir.z * 2 - Math.sin(ry) * 2.7));
    deck(47, 63, y0 - 2.2, 0.14);                     // 무너지다 걸린 조각
    deck(66, 72, y0 - 9, 0.5, false);                 // 떨어지는 중인 파편
    // 섬 쪽 남은 끝: 섬 가장자리에서 허공으로 조금 뻗음
    deck(len - 26, len - 6, p1.y + 0.4, -0.05);
  }

  /* --- 메시 합치기 --- */
  const rockMesh = new THREE.Mesh(mergeRock(rockGeos), islandRock);
  rockMesh.name = 'archipelago-rock';
  scene.add(rockMesh);
  if (nearGeos.length) scene.add(new THREE.Mesh(mergeRock(nearGeos), rockMaterial()));   // 근경 섬은 어둡게 (중앙섬 재질)
  const buildMesh = new THREE.Mesh(mergeGeometries(buildGeos, false), islandBuild);
  buildMesh.name = 'archipelago-build';
  scene.add(buildMesh);
  scene.add(lamps(rand, lampPts, { size: 0.9, strength: 2.8 }));
  // 섬마다 크리스탈 주변 공기가 빛나는 큰 점: 멀리서도 "불 켜진 섬"으로 읽힘 (최소 화면 크기 보장)
  const glow = lamps(rand, glowPts, { size: 5, strength: 0.55 });
  scene.add(glow);
  scene.add(motes(rand, { sources: moteSrc, perSource: mobile ? 8 : 14, size: 0.6 }));
  backgroundIslands(scene, rand, mobile ? 15 : 26, islands.map((it) => it.center));

  /* --- 상태: 호버하면 밝게, 방문하면 켜진 채로 --- */
  function update(dt) {
    const k = 1 - Math.exp(-dt * 6);
    for (const it of islands) {
      const target = it.hover ? 2.6 : it.visited ? 1.9 : 1.35;
      it.power += (target - it.power) * k;
      it.mat.uniforms.uPower.value = it.power;
      it.light?.set(it.power * 0.55);
    }
  }

  return {
    islands,
    near,
    pickables: islands.map((it) => it.hit),
    setHover(i) { islands.forEach((it) => (it.hover = it.index === i)); },
    setVisited(i) { if (islands[i]) islands[i].visited = true; },
    update,
  };
}
