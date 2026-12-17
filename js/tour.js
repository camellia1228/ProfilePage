// 스크롤 투어: 문서 스크롤 → 진행값 p(정류장 번호, 소수) → 카메라 경로.
//  - 섹션 안에서 앞부분은 머물고(plateau) 중간부터 다음 정류장으로 넘어감
//  - p는 목표값을 감쇠·속도 제한으로 따라감 → 멀리 점프해도 경로를 따라 부드럽게 비행
//  - 위치·시선 모두 CatmullRom 곡선 (정류장 사이를 끊김 없이)
import * as THREE from 'three';
import { clamp, damp } from './utils.js';

const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function createTour({ camera, stops, keyframes, still = false }) {
  // keyframes: 화면 비율에 따라 달라지므로 함수로 받아 크기가 바뀔 때마다 다시 만듦
  let posCurve, lookCurve;
  const last = stops.length - 1;
  let tops = [];
  const measure = () => {
    tops = stops.map((s) => s.el.offsetTop);
    const kf = keyframes();
    posCurve = new THREE.CatmullRomCurve3(kf.map((k) => k.pos), false, 'centripetal');
    lookCurve = new THREE.CatmullRomCurve3(kf.map((k) => k.look), false, 'centripetal');
  };
  measure();
  addEventListener('resize', measure);

  // 스크롤 위치 → 목표 진행값
  function scrollTarget() {
    const y = scrollY;
    let k = 0;
    while (k < last && tops[k + 1] <= y + 1) k++;
    if (k >= last) return last;
    const frac = (y - tops[k]) / Math.max(1, tops[k + 1] - tops[k]);
    return k + smooth(0.12, 0.88, frac);
  }

  let p = scrollTarget(), target = p;
  const pos = new THREE.Vector3(), look = new THREE.Vector3(), drift = new THREE.Vector3();

  function apply(t) {
    const u = p / last;
    posCurve.getPoint(u, pos);
    lookCurve.getPoint(u, look);
    // 머무는 동안에도 아주 느리게 숨쉬듯 흔들림
    if (!still) drift.set(Math.sin(t * 0.13) * 4, Math.sin(t * 0.17 + 1) * 2.5, Math.cos(t * 0.11) * 3);
    camera.position.copy(pos).add(drift);
    camera.lookAt(look);
  }

  return {
    get progress() { return p; },
    get target() { return target; },
    /** 지금 가까이 있는 정류장 번호 (도착 판정용) */
    get stop() { return Math.round(p); },
    /** 가고 있는 정류장 (하늘배는 여기로 먼저 출발) */
    get heading() { return Math.round(target); },
    update(dt, t) {
      target = scrollTarget();
      if (still) p = target;
      else {
        const maxSpeed = 1.5;                                 // 초당 정류장 수
        const step = (target - p) * damp(2.4, dt);
        p += clamp(step, -maxSpeed * dt, maxSpeed * dt);
        if (Math.abs(target - p) < 1e-4) p = target;
      }
      apply(t);
    },
    goTo(k) {
      k = clamp(k, 0, last);
      scrollTo({ top: tops[k], behavior: still ? 'auto' : 'smooth' });
    },
    measure,
  };
}

/**
 * 정류장 카메라: target을 dist 거리, 방향 dir(수평 각도), 높이 elev에서 봄.
 * right: 화면에서 대상이 오른쪽으로 갈 만큼 시선을 왼쪽으로 옮김 (텍스트 자리 확보, 화면 반폭 비율)
 * up: 대상이 위로 갈 만큼 시선을 아래로 (모바일: 텍스트가 아래 40%)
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
