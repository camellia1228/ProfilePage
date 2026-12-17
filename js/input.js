// 키보드 · 드래그 조종 · 섬 클릭(레이캐스트)
import * as THREE from 'three';
import { clamp } from './utils.js';

const STEER_KEYS = ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd', ' '];

/**
 * @param {object} o
 * @param {HTMLCanvasElement} o.canvas
 * @param {THREE.Camera} o.camera
 * @param {THREE.Object3D[]} o.pickables   섬 메쉬들 (userData.island = 섬 번호)
 * @param {() => boolean} o.isHelm
 * @param {(idx:number) => void} o.onIslandClick
 * @param {() => void} o.onManualControl  직접 조종을 시작하면 호출 (자동 선회 해제)
 * @param {() => void} o.onEscape
 */
export function createInput(o) {
  const keys = {};
  let drag = null;

  addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { o.onEscape(); return; }
    if (!o.isHelm()) return;
    const k = e.key.toLowerCase();
    keys[k] = true;
    if (STEER_KEYS.includes(k)) { e.preventDefault(); o.onManualControl(); }
  });
  addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  const { canvas } = o;
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, moved: false };
    if (o.isHelm()) canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.moved && Math.hypot(drag.x - drag.x0, drag.y - drag.y0) > 6) {
      drag.moved = true;
      if (o.isHelm()) o.onManualControl();
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    if (drag && !drag.moved) pick(e);
    drag = null;
  });
  canvas.addEventListener('pointercancel', () => (drag = null));

  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, o.camera);
    const hit = ray.intersectObjects(o.pickables, false)[0];
    if (hit) o.onIslandClick(hit.object.userData.island);
  }

  return {
    /** 직접 조종 입력값 */
    helmInput() {
      let steer = 0, climb = 0;
      if (keys.arrowleft || keys.a) steer += 1;
      if (keys.arrowright || keys.d) steer -= 1;
      if (keys.arrowup || keys.w) climb += 1;
      if (keys.arrowdown || keys.s) climb -= 1;
      if (drag && drag.moved) {
        steer = clamp(-(drag.x - drag.x0) / 120, -1, 1);
        climb = clamp(-(drag.y - drag.y0) / 120, -1, 1);
      }
      return { steer, climb, boost: !!keys[' '] };
    },
  };
}
