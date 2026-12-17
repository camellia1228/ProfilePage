// 캔버스 클릭·호버: 보이지 않는 판정 덩어리에만 레이캐스트 (무거운 지형 메시는 건드리지 않음).
// 섬 이름표(DOM)도 여기서 매 프레임 화면 위치를 맞춥니다. 이름표 레이어는 pointer-events:none, 이름표만 클릭 가능.
import * as THREE from 'three';
import { esc, pad } from './utils.js';

/**
 * targets: [{ object, id }]  — id: 'home' 또는 섬 번호
 * labels: [{ id, name, num, anchor(Vector3) }]
 */
/**
 * first: 먼저 물어보는 처리기 (열린 탑 실내). { hover(ray) → 물건 위면 true, click(ray) → 처리했으면 true }
 */
export function createInteract({ canvas, camera, targets, labels, layer, onHover, onSelect, onEmpty, first = null }) {
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const objects = targets.map((t) => t.object);
  let moved = false, inside = false, hoverId = null;

  /* --- 이름표 --- */
  layer.innerHTML = labels.map((l) => `<button type="button" class="isle-label" data-id="${l.id}"><span class="n">${pad(l.num)}</span>${esc(l.name)}</button>`).join('');
  const els = [...layer.querySelectorAll('.isle-label')];
  els.forEach((el, i) => {
    el.addEventListener('click', () => onSelect(labels[i].id));
    el.addEventListener('pointerenter', () => setHover(labels[i].id));
    el.addEventListener('pointerleave', () => setHover(null));
  });

  function setHover(id) {
    if (id === hoverId) return;
    hoverId = id;
    canvas.style.cursor = id === null ? '' : 'pointer';
    els.forEach((el, i) => el.classList.toggle('hover', labels[i].id === id));
    onHover(id);
  }

  function pick() {
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(objects, false)[0];
    return hit ? targets[objects.indexOf(hit.object)].id : null;
  }

  /* --- 포인터: 끌기와 클릭 구분 (6px 이하, 0.5초 이내만 클릭) --- */
  let down = null;
  const toNdc = (e) => ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { toNdc(e); moved = true; inside = true; } });
  canvas.addEventListener('pointerleave', () => { inside = false; setHover(null); });
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return;
    const ok = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 500;
    down = null;
    if (!ok) return;
    toNdc(e);
    ray.setFromCamera(ndc, camera);
    if (first?.click(ray)) return;
    const id = pick();
    if (id !== null) onSelect(id);
    else onEmpty?.();
  });

  const v = new THREE.Vector3();
  return {
    /** 매 프레임: 호버 판정(마우스가 움직였을 때만) + 이름표 위치 */
    update({ active = null, visited = new Set(), hidden = false } = {}) {
      if (moved && inside) {
        moved = false;
        ray.setFromCamera(ndc, camera);
        setHover(first?.hover(ray) ? 'interior' : pick());
      }
      const w = innerWidth, h = innerHeight;
      for (let i = 0; i < els.length; i++) {
        const l = labels[i], el = els[i];
        v.copy(l.anchor).project(camera);
        // 화면 가장자리에 걸치면 잘려 보이므로 안쪽에 있을 때만 (이름표 반폭 ≈ 50px)
        const mx = 1 - 110 / w;
        const on = !hidden && v.z < 1 && Math.abs(v.x) < mx && v.y < 0.95 && v.y > -1 && l.id !== active;
        el.classList.toggle('off', !on);
        el.classList.toggle('visited', visited.has(l.id));
        if (on) el.style.transform = `translate3d(${((v.x + 1) / 2 * w).toFixed(1)}px, ${((1 - v.y) / 2 * h).toFixed(1)}px, 0)`;
      }
    },
    get hover() { return hoverId; },
  };
}
