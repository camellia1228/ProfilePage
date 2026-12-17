// 투어: 정류장(섹션)마다 카메라 구도 하나. 이동은 항상 "지금 카메라 → 목표 정류장" 경로 하나로 한 번에.
//  - 사용자 스크롤: 화면에 들어온 섹션을 후보로 잡고, 스크롤이 0.3초 멈춰야 목표로 확정
//    → 휠로 여러 섹션을 빠르게 넘겨도 중간 섬을 들르지 않고 마지막 목표로 바로 감
//  - 클릭(goTo): 목표를 바로 지정 + 스크롤은 즉시 이동(behavior:auto) + 잠금 → 스크롤 감지가 목표를 바꾸지 못함
//  - 비행 중 목표가 바뀌면 지금 위치에서 새 경로로 이어서 출발 (되돌아가거나 순간이동 없음)
//  - 경로: CatmullRom (출발 → 들어 올린 중간점 → 도착), 가운데 탑을 가로지르면 중간점을 바깥으로
import * as THREE from 'three';
import { clamp } from './utils.js';

const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);   // 이징 하나 (cubic in-out)

export function createTour({ camera, stops, keyframes, still = false, avoid = null }) {
  const last = stops.length - 1;
  let tops = [], kf = [];
  let current = 0, target = 0, flight = null;
  let candidate = 0, candidateAt = 0, lockUntil = 0, clock = 0;
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), drift = new THREE.Vector3();
  const curLook = new THREE.Vector3();

  // 스크롤 위치 → 화면 위쪽 절반을 넘긴 마지막 섹션
  function fromScroll() {
    const y = scrollY + innerHeight * 0.45;
    let k = 0;
    while (k < last && tops[k + 1] <= y) k++;
    return k;
  }

  function measure() {
    tops = stops.map((s) => s.el.offsetTop);
    kf = keyframes();
  }

  let override = null;   // 정류장 구도 대신 쓰는 시점 (탑이 열렸을 때 단면 내려다보기)
  const endPose = () => override ?? kf[target];

  function flyTo(k) {
    k = clamp(k, 0, last);
    if (k === target) return;
    target = k;
    override = null;
    if (still) { flight = null; current = k; return; }
    startFlight(kf[k]);
  }

  function startFlight(end) {
    const p0 = pos.clone(), l0 = curLook.clone();   // 흔들림을 뺀 현재 위치에서 출발
    const dist = p0.distanceTo(end.pos);
    const mid = p0.clone().lerp(end.pos, 0.5);
    mid.y += Math.min(160, dist * 0.12);
    if (avoid) {
      // 직선이 탑 원기둥을 지나면 중간점을 원기둥 바깥으로
      let hit = false;
      for (let i = 1; i < 8; i++) {
        const q = p0.clone().lerp(end.pos, i / 8);
        if (Math.hypot(q.x - avoid.center.x, q.z - avoid.center.z) < avoid.radius && q.y < avoid.top) hit = true;
      }
      if (hit) {
        const d = new THREE.Vector2(mid.x - avoid.center.x, mid.z - avoid.center.z);
        if (d.lengthSq() < 1) d.set(-(end.pos.z - p0.z), end.pos.x - p0.x);
        d.normalize().multiplyScalar(avoid.radius * 1.25);
        mid.x = avoid.center.x + d.x; mid.z = avoid.center.z + d.y;
      }
    }
    const lMid = l0.clone().lerp(end.look, 0.5);
    flight = {
      path: new THREE.CatmullRomCurve3([p0, mid, end.pos.clone()], false, 'centripetal'),
      look: new THREE.CatmullRomCurve3([l0, lMid, end.look.clone()], false, 'centripetal'),
      t: 0, dur: clamp(1.1 + dist / 700, 1.4, 3.4),
    };
  }

  measure();
  current = target = candidate = fromScroll();
  curLook.copy(kf[current].look);
  pos.copy(kf[current].pos);
  camera.position.copy(pos);
  addEventListener('resize', () => {
    measure();
    if (!flight) { const e = override ?? kf[current]; pos.copy(e.pos); curLook.copy(e.look); }
  });

  return {
    /** 마지막으로 도착한 정류장 */
    get stop() { return current; },
    /** 가고 있는 정류장 */
    get heading() { return target; },
    get arrived() { return !flight && current === target; },
    update(dt, t) {
      clock = t;
      // 사용자 스크롤 → 후보 → 멈추면 목표 확정 (잠금 중에는 무시)
      if (performance.now() > lockUntil) {
        const c = fromScroll();
        if (c !== candidate) { candidate = c; candidateAt = t; }
        else if (c !== target && t - candidateAt > 0.3) flyTo(c);
      }
      if (flight) {
        flight.t += dt / flight.dur;
        const e = ease(clamp(flight.t, 0, 1));
        flight.path.getPoint(e, pos);
        flight.look.getPoint(e, look);
        if (flight.t >= 1) { flight = null; current = target; }
      } else {
        current = target;
        const e = endPose();
        pos.copy(e.pos);
        look.copy(e.look);
      }
      curLook.copy(look);
      // 머무는 동안 아주 느리게 숨쉬듯 흔들림
      if (!still) drift.set(Math.sin(t * 0.13) * 3, Math.sin(t * 0.17 + 1) * 2, Math.cos(t * 0.11) * 2.5);
      camera.position.copy(pos);
      camera.lookAt(look);
      camera.position.add(drift);
    },
    /** 지금 정류장에서 시점만 바꿈 (null이면 정류장 구도로 복귀). 경로 하나로 부드럽게 */
    view(pose) {
      override = pose;
      if (!still) startFlight(endPose());
    },
    /** 클릭·버튼·Esc로 이동: 목표를 바로 지정, 스크롤은 즉시 맞추고 잠시 잠금 */
    goTo(k) {
      k = clamp(k, 0, last);
      lockUntil = performance.now() + 450;
      candidate = k; candidateAt = clock;
      flyTo(k);
      scrollTo({ top: tops[k], behavior: 'auto' });
    },
    measure,
  };
}

/**
 * 정류장 카메라: target을 dist 거리, 방향 angle(수평), 높이 elev에서 봄.
 * right: 대상이 화면 오른쪽으로 갈 만큼 시선을 왼쪽으로 (텍스트 자리, 화면 반폭 비율)
 * up: 대상이 위로 갈 만큼 시선을 아래로 (세로 화면: 텍스트가 아래 40%)
 */
export function frameView(camera, target, { angle, dist, elev, right = 0, up = 0 }) {
  const pos = new THREE.Vector3(target.x + Math.sin(angle) * dist, target.y + elev, target.z + Math.cos(angle) * dist);
  const fwd = target.clone().sub(pos).normalize();
  const side = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
  const vup = new THREE.Vector3().crossVectors(side, fwd);
  const d = pos.distanceTo(target);
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), tanH = tanV * camera.aspect;
  const look = target.clone().addScaledVector(side, -right * d * tanH).addScaledVector(vup, -up * d * tanV);
  return { pos, look };
}
