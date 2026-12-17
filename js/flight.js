// 비행 물리: 선택한 섬 주위 선회(자동) / 직접 조종 / 충돌 처리
import { clamp, damp, wrapAngle } from './utils.js';

const ORBIT_GAP = 7;          // 섬 가장자리에서 선회 궤도까지 거리
const ORBIT_SPEED = 9;
const TRANSIT_SPEED = 20;
const FAR_SPEED = 36;
const HELM_CRUISE = 12;
const HELM_BOOST = 30;
const MIN_Y = -30, MAX_Y = 80;
const WORLD_RADIUS = 280;

export function createFlight(start) {
  return {
    x: start.x, y: start.y, z: start.z,
    heading: start.heading ?? 0,
    speed: 0, targetSpeed: 0,
    targetY: start.y, vy: 0,
    turn: 0,        // 현재 선회율 (기울기 표현용)
    boost: 1,
  };
}

function turnToward(F, desired, dt, maxRate = 1.5) {
  const diff = wrapAngle(desired - F.heading);
  const rate = clamp(diff * 2.2, -maxRate, maxRate);
  F.heading += rate * dt;
  F.turn += (rate - F.turn) * damp(4, dt);
}

/**
 * 섬 주위를 반시계 방향으로 선회합니다.
 * 멀리 있으면 순항 고도로 올라가 나선을 그리며 다가오고, 가까워지면 섬 높이로 내려옵니다.
 */
export function orbit(F, isl, dt, cruiseAlt, extraRadius = 0) {
  const R = isl.r + ORBIT_GAP + extraRadius;
  const vx = F.x - isl.x, vz = F.z - isl.z;
  const d = Math.hypot(vx, vz) || 0.001;
  const ux = vx / d, uz = vz / d;           // 섬 → 배 방향
  const tx = -uz, tz = ux;                  // 궤도 접선
  const pull = clamp(((R - d) / R) * 2.2, -1.6, 1.6);
  turnToward(F, Math.atan2(tx + ux * pull, tz + uz * pull), dt);

  const far = d > R * 2.2;
  F.targetY = far ? cruiseAlt : isl.y + isl.top + 3.5;
  F.targetSpeed = far ? (d > 160 ? FAR_SPEED : TRANSIT_SPEED) : ORBIT_SPEED;
}

/** 직접 조종. input = { steer: -1..1, climb: -1..1, boost: bool } */
export function freeFly(F, input, dt) {
  F.heading += input.steer * 1.5 * dt;
  F.turn += (input.steer * 1.5 - F.turn) * damp(4, dt);
  F.targetY = clamp(F.targetY + input.climb * 14 * dt, MIN_Y, MAX_Y);

  const boosting = input.boost && F.boost > 0.02;
  if (boosting) F.boost = Math.max(0, F.boost - dt * 0.45);
  else F.boost = Math.min(1, F.boost + dt * 0.15);
  F.targetSpeed = boosting ? HELM_BOOST : HELM_CRUISE;
}

/** 속도·고도 적용, 섬 충돌, 세계 경계 */
export function integrate(F, islands, dt) {
  F.speed += (F.targetSpeed - F.speed) * damp(1.6, dt);
  const prevY = F.y;
  F.y += (F.targetY - F.y) * damp(1.1, dt);
  F.vy = (F.y - prevY) / Math.max(dt, 1e-4);

  F.x += Math.sin(F.heading) * F.speed * dt;
  F.z += Math.cos(F.heading) * F.speed * dt;

  for (const isl of islands) {
    const dx = F.x - isl.x, dz = F.z - isl.z, d = Math.hypot(dx, dz) || 0.001;
    const min = isl.r + 2;
    const inHeight = F.y < isl.y + isl.top + 2.5 && F.y > isl.y - isl.r * 1.9;
    if (d < min && inHeight) {
      F.x = isl.x + (dx / d) * min;
      F.z = isl.z + (dz / d) * min;
      F.speed *= 0.92;
    }
  }

  const far = Math.hypot(F.x, F.z);
  if (far > WORLD_RADIUS) { F.x *= WORLD_RADIUS / far; F.z *= WORLD_RADIUS / far; }
}

/** 배가 이 섬 근처에 있는지 (방문 판정, 도착 알림용) */
export function isNear(F, isl, extra = 12) {
  return Math.hypot(F.x - isl.x, F.z - isl.z) < isl.r + extra;
}
