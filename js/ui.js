// 화면 UI: 섬 이름표, 방문 카운터, 지도, 도착 알림, 부스트 게이지, 로딩
import * as THREE from 'three';
import { $, esc, pad } from './utils.js';
import { THEME } from './theme.js';

/* ---------- loader ---------- */
export function createLoader() {
  let pct = 0;
  const timer = setInterval(() => {
    pct = Math.min(pct + 7 + Math.random() * 12, 92);
    $('#pct').textContent = ` ${Math.round(pct)}%`;
  }, 60);
  return {
    finish() {
      clearInterval(timer);
      $('#pct').textContent = ' 100%';
      setTimeout(() => $('#loader').classList.add('done'), 200);
    },
  };
}

/* ---------- island labels ---------- */
export function createLabels(islands, ownerName, onPick) {
  const els = islands.map((isl) => {
    const b = document.createElement('button');
    b.className = 'lbl';
    b.innerHTML = isl.home ? `<i>★</i>${esc(ownerName)}의 집` : `<i>${pad(isl.idx)}</i>${esc(isl.name)}`;
    b.onclick = () => onPick(isl.idx);
    $('#labels').appendChild(b);
    return b;
  });
  const p = new THREE.Vector3();

  return {
    markSeen(idx) { els[idx].classList.add('seen'); },
    update(camera) {
      for (const isl of islands) {
        const el = els[isl.idx];
        p.set(isl.x, isl.y + isl.top + isl.labelHeight, isl.z).project(camera);
        const dist = camera.position.distanceTo(isl.group.position);
        const show = p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1 && dist < 420;
        el.style.opacity = show ? 1 : 0;
        el.style.pointerEvents = show ? 'auto' : 'none';
        el.style.transform = `translate(${((p.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - p.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%,-100%)`;
      }
    },
  };
}

/* ---------- visit counter ---------- */
export function updateProgress(islands) {
  const projects = islands.filter((i) => !i.home);
  $('#progress').textContent = `방문 ${projects.filter((i) => i.seen).length} / ${projects.length}`;
}

/* ---------- map ---------- */
export function createChart(islands, getFlight, onPick) {
  const box = $('#chart');
  const svg = $('#chart-svg');
  const scale = 0.82;

  function open() {
    const F = getFlight();
    let html = `<circle r="104" fill="none" stroke="${THEME.ink}" stroke-opacity=".15"/>
      <circle r="70" fill="none" stroke="${THEME.ink}" stroke-opacity=".1" stroke-dasharray="2 4"/>
      <path d="M0-100V100M-100 0H100" stroke="${THEME.ink}" stroke-opacity=".08"/>`;
    for (const isl of islands) {
      const x = isl.x * scale, y = isl.z * scale, r = isl.r * scale;
      html += `<g class="isl" data-i="${isl.idx}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">
        <circle r="${r.toFixed(1)}" fill="${isl.pal[1]}" stroke="${THEME.ink}" stroke-width="1"/>
        <text y="${(r + 9).toFixed(1)}" text-anchor="middle" font-size="7.5" font-weight="700" fill="${THEME.ink}">${isl.home ? '집' : esc(isl.name)}</text>
        ${!isl.home && isl.seen ? `<circle r="2.2" cx="${(r * 0.7).toFixed(1)}" cy="${(-r * 0.7).toFixed(1)}" fill="${THEME.opera}"/>` : ''}
      </g>`;
    }
    const deg = (-F.heading * 180) / Math.PI + 180;
    html += `<g transform="translate(${(F.x * scale).toFixed(1)} ${(F.z * scale).toFixed(1)}) rotate(${deg.toFixed(1)})">
      <path d="M0-5 3.5 4 0 2.5-3.5 4z" fill="${THEME.opera}"/></g>`;
    svg.innerHTML = html;
    svg.querySelectorAll('.isl').forEach((g) => (g.onclick = () => onPick(+g.dataset.i)));
    box.classList.add('open');
  }
  const close = () => box.classList.remove('open');

  $('#btn-chart').onclick = open;
  $('#foot-chart').onclick = open;
  $('#chart-close').onclick = close;
  box.onclick = (e) => { if (e.target === box) close(); };

  return { open, close, isOpen: () => box.classList.contains('open') };
}

/* ---------- arrival toast (helm mode) ---------- */
export function createToast(onShowCard) {
  const el = $('#toast');
  let current = null;
  $('#toast-card').onclick = () => onShowCard(current);
  return {
    show(isl) {
      if (current === isl.idx) return;
      current = isl.idx;
      $('#toast-name').textContent = isl.name;
      $('#toast-io').textContent = isl.project.io;
      $('#toast-try').href = isl.project.url;
      el.classList.add('show');
    },
    hide() {
      if (current == null) return;
      current = null;
      el.classList.remove('show');
    },
  };
}

export function setBoostGauge(v) {
  $('#boost').style.transform = `scaleX(${v})`;
}
