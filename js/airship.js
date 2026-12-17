// 하늘배: 꼬리 프로펠러가 달린 작은 비행선.
//  - 선택한 섬 주위를 선회 (선회 중 안쪽으로 몸체 기울기)
//  - 섬 사이 이동은 CatmullRomCurve3 경로 (출발 방향으로 조금 나아갔다가 위로 솟아 넘어가서 선회 궤도에 접선으로 진입)
//  - 뒤로 희미한 빛 자국 (InstancedMesh 1회)
// 재질은 탑과 같은 다듬은 돌/천 재질(창 불빛 포함)이라 한 세계처럼 보입니다.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from './theme.js';
import { SHARED } from './glsl.js';
import { finalize, box, at, COL } from './house.js';
import { halo } from './crystal.js';
import { clamp, damp, wrapAngle } from './utils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;
const ENVELOPE = '#6E6878', RIB = '#2C2A34', WOOD = '#3A3026';

/* ---------- 모델 (원점 = 기낭 중심, +z = 앞) ---------- */
function buildModel(mat) {
  const p = [];
  // 기낭: 앞이 둥글고 뒤가 가늘어지는 회전체
  const prof = [];
  for (let i = 0; i <= 14; i++) {
    const u = i / 14, z = -11 + u * 22;
    const r = 4.3 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.85)), 0.75);
    prof.push(new THREE.Vector2(Math.max(r, 0.05), z));
  }
  const env = new THREE.LatheGeometry(prof, 14).rotateX(Math.PI / 2);
  p.push(finalize(env, ENVELOPE, 0.9));
  // 기낭을 두르는 띠 (뼈대)
  for (const z of [-6, -1, 4, 8]) {
    const u = (z + 11) / 22, r = 4.3 * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.85)), 0.75) + 0.12;
    p.push(at(finalize(new THREE.TorusGeometry(r, 0.18, 4, 16), RIB), 0, 0, z));
  }
  // 꼬리 날개 4장
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2;
    const f = box(0.25, 3.6, 4.2, RIB, 1.2).translate(0, 4.6, -8.2);
    f.applyMatrix4(new THREE.Matrix4().makeRotationZ(a));
    p.push(f);
  }
  // 곤돌라: 나무 선실 + 불 켜진 창 줄 + 앞 등불
  p.push(at(box(2.6, 1.9, 7.2, WOOD), 0, -6.1, 0.4));
  p.push(at(box(3, 0.35, 7.8, COL.trim), 0, -5.05, 0.4), at(box(2.8, 0.3, 7.6, RIB), 0, -7.15, 0.4));
  for (const s of [-1, 1]) for (let k = 0; k < 4; k++) p.push(at(box(0.15, 0.9, 1.1, COL.door, 1, 1), s * 1.33, -5.9, -2.3 + k * 1.75));
  p.push(at(box(1.8, 0.9, 0.15, COL.door, 1, 1), 0, -5.9, 4.05));   // 앞 유리창
  // 매다는 줄
  for (const [x, z] of [[-1.1, -2.6], [1.1, -2.6], [-1.1, 3.4], [1.1, 3.4]]) p.push(at(box(0.12, 2.6, 0.12, RIB), x, -4, z));
  // 꼬리 축
  p.push(at(finalize(new THREE.CylinderGeometry(0.25, 0.4, 2.4, 6).rotateX(Math.PI / 2), RIB), 0, 0, -11.6));
  const body = new THREE.Mesh(mergeGeometries(p, false), mat);

  // 꼬리 프로펠러: 따로 돌림
  const blades = [];
  for (let k = 0; k < 3; k++) {
    const b = box(0.5, 3.4, 0.12, WOOD, 1.3).translate(0, 1.8, 0);
    b.applyMatrix4(new THREE.Matrix4().makeRotationZ((k / 3) * TAU));
    blades.push(b);
  }
  blades.push(finalize(new THREE.CylinderGeometry(0.45, 0.45, 0.6, 8).rotateX(Math.PI / 2), RIB));
  const prop = new THREE.Mesh(mergeGeometries(blades, false), mat);
  prop.position.set(0, 0, -12.9);

  const group = new THREE.Group();
  group.add(body, prop);
  // 곤돌라 앞 작은 크리스탈 등불: 모델에 붙는 후광 (뷰 공간 빌보드라 부모 위치를 따라감)
  // 뷰 공간 빌보드라 부모 scale이 크기에 적용되지 않음 → 크기를 직접 작게
  const lamp = halo({ pos: V(0, -6.4, 4.6), size: 7, strength: 0.8, color: PALETTE.crystal.glow, round: true });
  // 항해등: 기수(차가운 흰색)와 꼬리(핑크) 작은 발광점
  const navFront = halo({ pos: V(0, 0, 11.4), size: 4.5, strength: 1.4, color: PALETTE.crystal.hi, round: true });
  const navTail = halo({ pos: V(0, 4.9, -9.6), size: 4, strength: 1.3, color: PALETTE.crystal.glow, round: true });
  group.add(lamp, navFront, navTail);
  return { group, prop };
}

/* ---------- 빛 자국: 지나간 자리에 남는 입자, 서서히 커지며 사라짐 ---------- */
function makeTrail(count = 64, scale = 1) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const aT = new Float32Array(count * 4).fill(-999);
  const attr = new THREE.InstancedBufferAttribute(aT, 4).setUsage(THREE.DynamicDrawUsage);
  quad.setAttribute('aT', attr);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: SHARED.uTime, uLife: { value: 2.6 }, uScale: { value: scale }, uColor: { value: new THREE.Color(PALETTE.crystal.glow) }, uHi: { value: new THREE.Color(PALETTE.crystal.hi) } },
    vertexShader: /* glsl */`
      attribute vec4 aT;
      uniform float uTime, uLife, uScale;
      varying vec2 vUv; varying float vA;
      void main() {
        float age = (uTime - aT.w) / uLife;
        vA = (1. - clamp(age, 0., 1.)) * step(0., age) * step(age, 1.);
        vec4 mv = viewMatrix * vec4(aT.xyz + vec3(0., age * 1.5, 0.), 1.);
        mv.xy += position.xy * (2.4 + age * 5.) * uScale;
        vUv = uv;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor, uHi;
      varying vec2 vUv; varying float vA;
      void main() {
        float r = length(vUv - .5) * 2.;
        float a = exp(-r * r * 3.5) * vA * vA;
        gl_FragColor = vec4(mix(uColor, uHi, vA * .5) * a * .085, 1.);
      }`,
  });
  const mesh = new THREE.InstancedMesh(quad, mat, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  let head = 0;
  return {
    mesh,
    push(p) { aT.set([p.x, p.y, p.z, SHARED.uTime.value], head * 4); head = (head + 1) % count; attr.needsUpdate = true; },
  };
}

/* ---------- 비행 ---------- */
/**
 * avoid: 피해 갈 큰 덩어리 {center, radius} (중앙섬·탑). 이동 경로의 중간점을 바깥으로 밀어냄
 */
export function createAirship(scene, { mat, scale = 0.8, avoid = null, still = false }) {
  const { group, prop } = buildModel(mat);
  group.scale.setScalar(scale);
  scene.add(group);
  const trail = makeTrail(still ? 1 : 360, scale * 0.6);
  scene.add(trail.mesh);

  let orbit = null;        // { center, R, h, w(각속도) }
  let theta = 0;
  let path = null, pathT = 0, pathDur = 1;
  const pos = V(0, 0, 0), prev = V(0, 0, 0), tangent = V(0, 0, 1), tmp = V(0, 0, 0);
  let roll = 0, yawPrev = 0, spawnAcc = 0;

  const orbitPoint = (o, th, out = V(0, 0, 0)) =>
    out.set(o.center.x + Math.cos(th) * o.R, o.center.y + o.h + Math.sin(th * 1.7) * o.R * 0.035, o.center.z + Math.sin(th) * o.R);
  const orbitTangent = (th, out = V(0, 0, 0)) => out.set(-Math.sin(th), 0, Math.cos(th));

  function fly(o) {
    if (!orbit) { orbit = o; theta = Math.PI * 0.5; orbitPoint(o, theta, pos); return; }
    if (orbit === o) return;
    // 진입 각도: 현재 위치에서 본 대상 방향보다 조금 앞 → 궤도에 접선으로 붙음
    const th0 = Math.atan2(pos.z - o.center.z, pos.x - o.center.x) + 0.7;
    const entry = orbitPoint(o, th0);
    const entryT = orbitTangent(th0);
    const ahead = pos.clone().addScaledVector(tangent, 26 * scale + 10);
    const mid = ahead.clone().lerp(entry, 0.5);
    mid.y = Math.max(ahead.y, entry.y) + 25 + ahead.distanceTo(entry) * 0.08;
    if (avoid && o.center !== avoid.center) {
      // 가운데 탑을 가로지르지 않게 중간점을 바깥으로
      tmp.set(mid.x - avoid.center.x, 0, mid.z - avoid.center.z);
      const d = tmp.length();
      if (d < avoid.radius) mid.addScaledVector(tmp.normalize(), avoid.radius - d);
    }
    const pts = [pos.clone(), ahead, mid, entry.clone().addScaledVector(entryT, -o.R * 0.7), entry];
    path = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    pathDur = clamp(path.getLength() / 120, 2.2, 7);
    pathT = 0;
    orbit = o;
    theta = th0;
  }

  function update(dt) {
    prev.copy(pos);
    if (path) {
      pathT += dt / pathDur;
      const u = clamp(pathT, 0, 1);
      const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;   // ease-in-out
      path.getPointAt(e, pos);
      if (u >= 1) path = null;
    } else if (orbit) {
      theta += (still ? 0 : orbit.w) * dt;
      orbitPoint(orbit, theta, pos);
    }
    if (pos.distanceToSquared(prev) > 1e-6) tangent.copy(pos).sub(prev).normalize();
    else if (orbit) orbitTangent(theta, tangent);

    // 방향 + 기울기: 수평 회전 속도만큼 안쪽으로 눕힘
    const yaw = Math.atan2(tangent.x, tangent.z);
    const yawRate = dt > 0 ? wrapAngle(yaw - yawPrev) / dt : 0;
    yawPrev = yaw;
    roll += (clamp(-yawRate * 0.9, -0.55, 0.55) - roll) * damp(3, dt);
    group.position.copy(pos);
    group.lookAt(tmp.copy(pos).add(tangent));
    group.rotateZ(roll);
    prop.rotation.z += dt * (still ? 0 : 16);

    // 꼬리 뒤 빛 자국: 시간이 아니라 이동 거리마다 하나씩 → 빨리 날아도 구슬처럼 끊기지 않음
    spawnAcc += pos.distanceTo(prev);
    if (!still && spawnAcc > 0.7 * scale) {
      spawnAcc = 0;
      trail.push(tmp.copy(pos).addScaledVector(tangent, -13.5 * scale));
    }
  }

  return { group, fly, update, get position() { return pos; } };
}

/** 섬 선회 궤도 */
export const orbitFor = (center, r, extra = {}) => { const R = r * 1.8 + 34; return { center, R, h: r * 0.6 + 16, w: 15 / R, ...extra }; };
