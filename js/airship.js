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
// 경로 = 출발 선회호 → 직선 → 목표 궤도 원에 접선으로 합류 (Dubins 방식, 수평면).
//  - 출발 방향·진입 방향이 정확히 이어지고, 회전은 정해진 반경으로만 → 홱 돌거나 맴돌지 않음
//  - 궤도 원 자체가 경로의 마지막 곡선이라 진입 순간 끊김이 없음
//  - 속도: 거리 기반 가속·감속, 진입할 때 궤도 속도와 같아짐
//  - 높이: 경로 길이에 걸쳐 부드럽게 (가운데가 살짝 솟음)
//  - 비행 중 목표가 바뀌면 지금 위치·방향·속도에서 새 경로
const wrap0 = (a) => ((a % TAU) + TAU) % TAU;

/**
 * avoid: 피해 갈 큰 덩어리 {center, radius} (가운데 탑). 직선 구간이 이 원기둥을 지나는 경로는 피함
 */
export function createAirship(scene, { mat, scale = 0.8, avoid = null, still = false }) {
  const { group, prop } = buildModel(mat);
  group.scale.setScalar(scale);
  scene.add(group);
  const trail = makeTrail(still ? 1 : 360, scale * 0.6);
  scene.add(trail.mesh);

  const CRUISE = 210, ACCEL = 100, DECEL = 80;  // 순항 속도, 가속·감속 (단위/초, 단위/초²)
  const LAT = 110;                               // 선회호에서 원심 가속 한계 → 호 위 최고 속도 = √(LAT·r)
  const R_TURN = 90;                             // 출발 선회 반경 (비행선답게 넓게, 초당 ~60도)
  const BOB = 0.035;                             // 궤도 위아래 출렁임 (반지름 비율)

  let orbit = null, theta = 0, plan = null, s = 0, speed = 0;
  const pos = V(0, 0, 0), prev = V(0, 0, 0), dir = V(0, 0, 1), tmp = V(0, 0, 0);
  let yaw = 0, pitch = 0, roll = 0, yawPrev = null, spawnAcc = 0;

  const orbitY = (o, th) => o.center.y + o.h + Math.sin(th * 1.7) * o.R * BOB;
  const orbitPoint = (o, th, out) => out.set(o.center.x + Math.cos(th) * o.R, orbitY(o, th), o.center.z + Math.sin(th) * o.R);

  // 직선 구간이 탑 원기둥을 지나는지
  function crossesTower(o, p1, p2) {
    if (!avoid || o.center === avoid.center) return false;
    const ax = p2.x - p1.x, az = p2.z - p1.z, L2 = ax * ax + az * az || 1;
    const t = clamp(((avoid.center.x - p1.x) * ax + (avoid.center.z - p1.z) * az) / L2, 0, 1);
    return Math.hypot(p1.x + ax * t - avoid.center.x, p1.z + az * t - avoid.center.z) < avoid.radius;
  }

  /** 현재 위치·방향에서 궤도 o로 합류하는 최단 경로 (선회 방향 2가지 × 접선 2가지 × 반경 2가지 중) */
  function planTo(o) {
    const ux = Math.sin(yaw), uz = Math.cos(yaw);
    let best = null;
    for (const r1 of [R_TURN]) {
      for (const s1 of [1, -1]) {
        // 선회원 중심: 진행 방향의 왼쪽/오른쪽
        const c1x = pos.x - r1 * s1 * uz, c1z = pos.z + r1 * s1 * ux;
        const dx = o.center.x - c1x, dz = o.center.z - c1z, D = Math.hypot(dx, dz);
        const k = o.R - r1 * s1;                       // 목표 궤도는 항상 각도 증가 방향 (s2 = +1)
        if (D < 1e-3 || Math.abs(k) > D) continue;
        const beta = Math.atan2(dz, dx), as = Math.asin(k / D);
        for (const a of [beta - as, beta - Math.PI + as]) {
          const ex = Math.cos(a), ez = Math.sin(a);    // 직선 방향
          const px = -ez, pz = ex;                     // 직선 방향의 수직
          const p1 = { x: c1x - r1 * s1 * px, z: c1z - r1 * s1 * pz };
          const p2 = { x: o.center.x - o.R * px, z: o.center.z - o.R * pz };
          const L = (p2.x - p1.x) * ex + (p2.z - p1.z) * ez;
          if (L < -1e-3) continue;
          const phiS = Math.atan2(pos.z - c1z, pos.x - c1x);
          const phi1 = Math.atan2(p1.z - c1z, p1.x - c1x);
          const dphi = wrap0(s1 * (phi1 - phiS));
          const arc = r1 * dphi;
          const cost = arc + Math.max(L, 0) + (crossesTower(o, p1, p2) ? 1e5 : 0);
          if (!best || cost < best.cost) {
            best = { cost, c1x, c1z, r1, s1, phiS, arc, p1, ex, ez, L: Math.max(L, 0), phi2: Math.atan2(p2.z - o.center.z, p2.x - o.center.x) };
          }
        }
      }
    }
    if (!best) return null;
    best.total = best.arc + best.L;
    best.y0 = pos.y;
    best.y1 = orbitY(o, best.phi2);
    best.lift = Math.min(45, best.total * 0.05);
    return best;
  }

  // 경로 위 거리 d의 수평 위치·방향
  function evalPlan(P, d, out, outDir) {
    if (d < P.arc) {
      const phi = P.phiS + P.s1 * d / P.r1;
      out.set(P.c1x + P.r1 * Math.cos(phi), 0, P.c1z + P.r1 * Math.sin(phi));
      outDir.set(-P.s1 * Math.sin(phi), 0, P.s1 * Math.cos(phi));
    } else {
      const t = Math.min(d, P.total) - P.arc;
      out.set(P.p1.x + P.ex * t, 0, P.p1.z + P.ez * t);
      outDir.set(P.ex, 0, P.ez);
    }
    const u = P.total > 0 ? clamp(d / P.total, 0, 1) : 1;
    out.y = P.y0 + (P.y1 - P.y0) * (u * u * (3 - 2 * u)) + P.lift * Math.sin(Math.PI * u);
  }

  function fly(o) {
    if (!orbit) {
      orbit = o; theta = Math.PI * 0.5; speed = o.w * o.R;
      orbitPoint(o, theta, pos);
      yaw = Math.atan2(-Math.sin(theta), Math.cos(theta));
      return;
    }
    if (orbit === o) return;
    orbit = o;
    if (still) { plan = null; theta = Math.atan2(pos.z - o.center.z, pos.x - o.center.x); return; }
    plan = planTo(o);
    s = 0;
    if (!plan) theta = Math.atan2(pos.z - o.center.z, pos.x - o.center.x);   // 경로가 없으면(겹친 원) 바로 궤도
  }

  function update(dt) {
    const o = orbit;
    if (!o) return;
    prev.copy(pos);
    const vo = o.w * o.R;
    if (still) {
      orbitPoint(o, theta, pos);
      dir.set(-Math.sin(theta), 0, Math.cos(theta));
    } else if (plan) {
      // 속도: 가속 한계 / 선회호 위 원심 한계 / 남은 거리 브레이크(궤도 속도까지만)
      let want = Math.min(CRUISE, Math.sqrt(vo * vo + 2 * DECEL * Math.max(0, plan.total - s)));
      if (s < plan.arc) want = Math.min(want, Math.sqrt(LAT * plan.r1));
      speed += clamp(want - speed, -DECEL * 1.2 * dt, ACCEL * dt);
      speed = Math.max(speed, Math.min(vo, 8));
      s += speed * dt;
      if (s >= plan.total) {
        theta = plan.phi2 + (s - plan.total) / o.R;   // 남은 거리는 궤도 위에서 이어서
        plan = null;
        orbitPoint(o, theta, pos);
        dir.set(-Math.sin(theta), 0, Math.cos(theta));
      } else {
        evalPlan(plan, s, pos, dir);
      }
    } else {
      speed += clamp(vo - speed, -DECEL * dt, ACCEL * dt);
      theta += (speed / o.R) * dt;
      orbitPoint(o, theta, pos);
      dir.set(-Math.sin(theta), 0, Math.cos(theta));
    }

    // 방향: 수평은 경로 접선을 살짝 감쇠해 따라감(선회호↔직선 경계에서 회전이 딱 끊기지 않게),
    //       기수 각도는 높이 변화율, 기울기는 수평 회전 속도로
    const pathYaw = Math.atan2(dir.x, dir.z);
    yaw = yawPrev === null || still ? pathYaw : wrapAngle(yaw + wrapAngle(pathYaw - yaw) * damp(6, dt));
    const hv = Math.hypot(pos.x - prev.x, pos.z - prev.z);
    const targetPitch = hv > 1e-4 ? clamp(Math.atan2(pos.y - prev.y, hv), -0.35, 0.35) : 0;
    pitch += (targetPitch - pitch) * damp(4, dt);
    const yawRate = dt > 0 && yawPrev !== null ? wrapAngle(yaw - yawPrev) / dt : 0;
    yawPrev = yaw;
    roll += (clamp(-yawRate * 0.9, -0.5, 0.5) - roll) * damp(2.5, dt);
    group.position.copy(pos);
    group.rotation.set(-pitch, yaw, roll, 'YXZ');
    prop.rotation.z += dt * (still ? 0 : 6 + speed * 0.08);

    // 꼬리 뒤 빛 자국: 이동 거리마다 하나씩 → 빨리 날아도 구슬처럼 끊기지 않음
    spawnAcc += pos.distanceTo(prev);
    if (!still && spawnAcc > 0.7 * scale) {
      spawnAcc = 0;
      tmp.set(Math.sin(yaw), 0, Math.cos(yaw));
      trail.push(tmp.multiplyScalar(-13.5 * scale).add(pos));
    }
  }

  return {
    group, fly, update,
    get position() { return pos; },
    get state() { return { speed, onPath: !!plan, s, total: plan?.total ?? 0, orbit: orbit && [orbit.center.toArray(), orbit.R] }; },
  };
}

/** 섬 선회 궤도 */
export const orbitFor = (center, r, extra = {}) => { const R = r * 1.8 + 34; return { center, R, h: r * 0.6 + 16, w: 15 / R, ...extra }; };
