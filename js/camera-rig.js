// 카메라 연출: 전체 조망(첫 화면) / 투어(섬을 보여주며 배가 주위를 돎) / 조종(배 뒤 추적)
import * as THREE from 'three';
import { damp } from './utils.js';

const UP = new THREE.Vector3(0, 1, 0);
const OVERVIEW = { distance: 205, height: 92, spin: 0.025 };

export function createCameraRig(camera) {
  const look = new THREE.Vector3();
  const posT = new THREE.Vector3();
  const lookT = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const shipPos = new THREE.Vector3();
  const offset = { x: 0, y: 0 };
  let first = true;

  return {
    update(dt, t, { mode, target, F, islands }) {
      const wide = innerWidth > 760;
      let offX = 0, offY = 0;

      if (mode === 'helm') {
        const fx = Math.sin(F.heading), fz = Math.cos(F.heading);
        posT.set(F.x - fx * 17, F.y + 7, F.z - fz * 17);
        lookT.set(F.x + fx * 7, F.y + 1, F.z + fz * 7);
      } else if (target === 'overview') {
        // 섬 전체가 보이도록 높이서 내려다보며 천천히 회전
        const a = 0.35 + t * OVERVIEW.spin;
        posT.set(Math.sin(a) * OVERVIEW.distance, OVERVIEW.height, Math.cos(a) * OVERVIEW.distance);
        lookT.set(0, -6, 0);
        if (wide) offX = -0.2; else offY = -0.1;
      } else {
        const isl = islands[target];
        lookT.set(isl.x, isl.y + isl.top * 0.3, isl.z);
        dir.copy(isl.out).applyAxisAngle(UP, 0.65);
        const D = isl.r * 2.3 + 24;
        posT.copy(lookT).addScaledVector(dir, D);
        posT.y = lookT.y + 10 + isl.r * 0.6;

        // 배가 아직 멀리 있으면 카메라를 빼서 날아오는 모습까지 보여줍니다.
        const gap = Math.hypot(F.x - isl.x, F.z - isl.z) - (isl.r + 9);
        if (gap > 6) {
          posT.addScaledVector(dir, gap * 0.45);
          posT.y += gap * 0.35;
          lookT.lerp(shipPos.set(F.x, F.y, F.z), Math.min(0.35, gap / 200));
        }
        // 카드가 가리는 쪽을 피해 섬을 화면 오른쪽(데스크톱) / 위쪽(모바일)으로
        if (wide) offX = -0.17; else offY = 0.16;
      }

      const k = first ? 1 : damp(mode === 'helm' ? 3 : 1.4, dt);
      camera.position.lerp(posT, k);
      look.lerp(lookT, k);
      camera.lookAt(look);

      offset.x += (offX - offset.x) * damp(2.5, dt);
      offset.y += (offY - offset.y) * damp(2.5, dt);
      camera.setViewOffset(innerWidth, innerHeight, offset.x * innerWidth, offset.y * innerHeight, innerWidth, innerHeight);
      first = false;
    },
  };
}
