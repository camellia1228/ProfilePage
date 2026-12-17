// 진입점: 모듈 조립 + 스크롤 투어 + 클릭/호버 + 프레임 루프
import * as THREE from 'three';
import { $, rng, reducedMotion } from './utils.js';
import { createDebris } from './debris.js';
import { SHARED } from './glsl.js';
import { WORLD } from './theme.js';
import { createStage } from './stage.js';
import { createSky } from './sky.js';
import { createClouds, createCloudBanks } from './clouds.js';
import { createCentralIsland } from './central.js';
import { createArchipelago } from './archipelago.js';
import { createAirship, orbitFor } from './airship.js';
import { buildSections } from './sections.js';
import { createTour, frameView } from './tour.js';
import { createInteract } from './interact.js';
import { createInterior } from './house-interior.js';
import { createHouseInteraction } from './house-interaction.js';
import { PROJECTS, ME } from './config.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const still = reducedMotion();

const stage = createStage($('#scene'));
const { renderer, scene, camera } = stage;
renderer.info.autoReset = false;

/* ---------- 장면 ---------- */
const sky = createSky(scene, { brightStars: stage.mobile ? 140 : 260 });
createClouds(scene, { detail: stage.mobile ? 0 : 1 });
const central = createCentralIsland(scene, { mobile: stage.mobile });
// 덩어리 구름: 섬 밑동을 감싸는 무리 + 지평선 쪽 큰 무리
const banks = (() => {
  const r = rng(99), k = stage.mobile ? 0.55 : 1;
  const list = [];
  const nIsland = Math.round(9 * k);
  for (let i = 0; i < nIsland; i++) {
    const a = (i / nIsland) * Math.PI * 2 + r() * 0.5, d = central.radius * (0.55 + r() * 0.9);
    list.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, size: 30 + r() * 26, dir: a + Math.PI / 2, y: -4 });
  }
  const nFar = Math.round(26 * k);
  for (let i = 0; i < nFar; i++) {
    // 카메라 반대편(섬 뒤쪽) 넓은 호 위, 멀리
    const a = Math.PI + (r() - 0.5) * Math.PI * 1.7, d = 650 + r() * 2200;
    list.push({ x: Math.sin(a) * d, z: Math.cos(a) * d, size: 70 + r() * 110 * (d / 2800 + 0.4), dir: r() * 0.6 - 0.3 });
  }
  return createCloudBanks(scene, list, r);
})();
const arch = createArchipelago(scene, { projects: PROJECTS, central, mobile: stage.mobile });
const house = central.house;
const headY = (y) => house.group.localToWorld(V(0, y, 0)).y;
const debris = createDebris(scene, rng(321), [{
  center: V(0, 0, 0),
  edge: central.radius, reach: 260, yBand: [central.top - 110, central.top + 130],
  rocks: stage.mobile ? 12 : 20, shards: stage.mobile ? 10 : 18,
}, ...arch.islands.map((it) => ({
  center: it.center, edge: it.radius, reach: 40, yBand: [-25, 20],
  rocks: stage.mobile ? 2 : 4, shards: 2,
}))], {
  // 탑이 열리면 중앙섬 파편이 머리 높이의 고리 3개로 정렬해 돎
  orbit: { center: V(0, 0, 0), radius: [92, 150], y: [headY(house.floorY[0]) - 20, headY(house.headTop) + 60] },
});
const interior = createInterior(house, { projects: PROJECTS, me: ME });

/* ---------- 하늘배 ---------- */
const HUB = V(0, central.top, 0);                       // 중앙섬 궤도 중심 (같은 객체 = 피해 갈 대상)
const ship = createAirship(scene, { mat: central.house.mat, scale: 1.7, avoid: { center: HUB, radius: 190 }, still });
const ORBIT = {
  wide: { center: HUB, R: 215, h: 175, w: 16 / 215 },
  home: { center: HUB, R: 175, h: 150, w: 16 / 175 },
  isle: arch.islands.map((it) => orbitFor(it.center, it.radius)),
};

/* ---------- 섹션 + 투어 ---------- */
const { stops } = buildSections($('#tour'));
const N = PROJECTS.length, HOME = N + 1;
const heroCam = V(...WORLD.heroCam);
// 시선(a→b)이 가운데 탑·섬 원기둥(반지름 135, 높이 470 이하)을 지나는지
const blocked = (a, b) => {
  for (let i = 0; i <= 12; i++) {
    const q = a.clone().lerp(b, i / 12);
    if (Math.hypot(q.x, q.z) < 135 && q.y < 470 && q.y > -120) return true;
  }
  return false;
};
const keyframes = () => {
  const m = stage.mobile || innerWidth / innerHeight < 0.9;   // 세로 화면: 대상은 위, 텍스트는 아래
  const look = (t, o) => frameView(camera, t, m ? { ...o, right: 0, up: o.up ?? 0.32, dist: o.dist * (o.mdist ?? 1.55) } : { ...o, up: 0 });
  const kf = [];
  kf.push(m ? { pos: V(-50, 60, 1300), look: V(-5, 110, 0) } : { pos: heroCam.clone(), look: V(-195, 192, 0) });
  arch.islands.forEach((it, i) => {
    // 섬 + 선회하는 하늘배 궤도가 함께 화면에 들어오는 거리
    // 카메라와 섬 사이에 가운데 탑이 끼지 않는 각도 중 첫 화면 쪽에 가장 가까운 것
    const toHero = Math.atan2(heroCam.x - it.center.x, heroCam.z - it.center.z);
    const tgt = it.center.clone().add(V(0, it.radius * 0.2, 0));
    const base = { dist: it.radius * 6.5 + 120, elev: it.radius * 1.6 + 40, right: 0.3 };
    const side = i % 2 ? 1 : -1;
    let view = null;
    for (const da of [0.45, -0.45, 0.9, -0.9, 1.4, -1.4, 2, -2, 2.6]) {
      const v = look(tgt, { ...base, angle: toHero + da * side });
      if (!blocked(v.pos, tgt)) { view = v; break; }
    }
    kf.push(view ?? look(tgt, { ...base, angle: toHero + 0.45 * side }));
  });
  const front = Math.atan2(heroCam.x, heroCam.z);
  // 중앙섬: 랜턴부터 섬 아래 암반 일부까지, 섬은 오른쪽 (왼쪽 카드와 겹치지 않게)
  kf.push(look(V(0, 205, 0), { angle: front - 0.25, dist: 980, elev: 40, right: 0.36, mdist: 1.45, up: 0.24 }));
  // 전체 목록: 군도 전체를 비스듬히 내려다보는 지도 시점
  kf.push(look(V(-180, 190, -120), { angle: front + 0.3, dist: 980, elev: 520, right: 0.26, mdist: 1.45 }));
  // 푸터: 고개를 들어 달과 별, 높은 섬 쪽 하늘
  kf.push(m ? { pos: V(-120, 200, 980), look: V(-420, 640, -300) } : { pos: V(-200, 260, 760), look: V(-560, 600, -380) });
  return kf;
};
const tour = createTour({ camera, stops, keyframes, still, avoid: { center: V(0, 0, 0), radius: 160, top: 520 } });
tour.update(0, 0);

/* ---------- 클릭·호버 ---------- */
// 판정 덩어리: 섬마다 하나(archipelago) + 가운데 탑 원기둥 + 중앙섬 몸통
const towerHit = new THREE.Mesh(new THREE.CylinderGeometry(48, 70, 1, 12), new THREE.MeshBasicMaterial());
const towerBase = central.top, towerTop = central.towerTop.y + 20;
towerHit.position.set(0, (towerBase + towerTop) / 2, 0);
towerHit.scale.y = towerTop - towerBase;
const islandHit = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 10), new THREE.MeshBasicMaterial());
islandHit.position.set(0, central.top - 60, 0);
islandHit.scale.set(central.radius * 1.05, 130, central.radius * 1.05);
for (const m of [towerHit, islandHit]) { m.visible = false; m.updateMatrixWorld(true); scene.add(m); }

const visited = new Set();
const goStop = (k) => tour.goTo(k);

/* ---------- 탑 열림 ---------- */
// 열린 탑 시점: 정면(열린 벽 쪽) 위에서 비스듬히 세 층 단면을 내려다봄
const openPose = () => {
  const m = stage.mobile || innerWidth / innerHeight < 0.9;
  // 머리 꼭대기 처마 판이 뚜껑 역할을 하므로 너무 높이 오르지 않고, 가운데 층보다 조금 위에서 비스듬히
  const tgt = house.group.localToWorld(V(0, house.floorY[1] + 6, 0));
  const front = V(1, 0, 0).applyQuaternion(house.group.quaternion);
  const angle = Math.atan2(front.x, front.z) - 0.18;
  // 내려다보는 각이 크면 위층 바닥이 뒤 벽을 가리므로 약 5도만
  return frameView(camera, tgt, m ? { angle, dist: 250, elev: 24, up: 0.3 } : { angle, dist: 158, elev: 14, right: 0.3 });
};
const houseUI = createHouseInteraction({
  house, interior, debris, scene, camera, still,
  onFly: (i) => goStop(i + 1),
  onCameraOpen: () => tour.view(openPose()),
  onCameraClose: () => tour.view(null),
});
let autoOpened = false;

const interact = createInteract({
  canvas: renderer.domElement, camera, layer: $('#labels'),
  targets: [
    ...arch.islands.map((it) => ({ object: it.hit, id: it.index })),
    { object: towerHit, id: 'home' }, { object: islandHit, id: 'home' },
  ],
  labels: arch.islands.map((it) => ({ id: it.index, num: it.index + 1, name: it.project.name, anchor: it.top.clone().add(V(0, 9, 0)) })),
  first: houseUI,                           // 탑이 열려 있으면 실내 물건·바깥 클릭(닫기)을 먼저 처리
  onHover: (id) => { arch.setHover(typeof id === 'number' ? id : -1); houseUI.setTowerHover(id === 'home'); },
  onSelect: (id) => {
    if (id !== 'home') return goStop(id + 1);
    // 탑: 이미 중앙섬 정류장이면 바로 열고, 아니면 날아가서 도착하면 자동으로 열림
    if (tour.stop === HOME && tour.arrived) houseUI.open();
    else goStop(HOME);
  },
  onEmpty: () => goStop(0),                 // 빈 하늘 클릭 → 첫 화면 전체 조망
});
// 전체 보기 버튼·로고·목록 행: data-go 정류장으로
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-go]');
  if (b) { e.preventDefault(); goStop(+b.dataset.go); }
});
// Esc: 설명 패널 → 열린 탑 → 첫 화면 순서로 한 단계씩
addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if (document.querySelector('#info-panel.on')) houseUI.hidePanel();
  else if (houseUI.isOpen) houseUI.close();
  else goStop(0);
});

/* ---------- 프레임 ---------- */
let activeStop = -1, shipStop = -1;
function shipTarget(k) {
  const s = stops[k];
  if (s.kind === 'project') return ORBIT.isle[s.index];
  if (s.kind === 'home') return ORBIT.home;
  return ORBIT.wide;
}

const timer = new THREE.Timer();
timer.connect(document);
function frame(now) {
  timer.update(now);
  const t = timer.getElapsed(), dt = Math.min(timer.getDelta(), 0.1);
  SHARED.uTime.value = t;

  tour.update(dt, t);
  // 하늘배는 가려는 정류장으로 먼저 출발
  if (tour.heading !== shipStop) { shipStop = tour.heading; ship.fly(shipTarget(shipStop)); }
  ship.update(dt);
  // 도착한 정류장: 섹션 텍스트 표시 + 방문한 섬은 불이 켜진 채로
  // 도착 = 비행이 끝나 목표 정류장에 있을 때
  const k = tour.stop, arrived = tour.arrived;
  if (k !== activeStop) {
    stops[activeStop]?.el.classList.remove('active');
    activeStop = k;
  }
  if (arrived) stops[k].el.classList.add('active');
  if (arrived && stops[k].kind === 'project' && !visited.has(stops[k].index)) { visited.add(stops[k].index); arch.setVisited(stops[k].index); }
  interact.update({ active: arrived && stops[k].kind === 'project' ? stops[k].index : null, visited, hidden: stops[k].kind === 'footer' || houseUI.isOpen });
  // 탑: 투어로 중앙섬 정류장에 도착하면 자동으로 열림, 떠나면 닫힘
  if (tour.heading !== HOME) { if (houseUI.isOpen) houseUI.close(); autoOpened = false; }
  else if (arrived && k === HOME && !autoOpened) { autoOpened = true; houseUI.open(); }
  houseUI.update(dt, t);

  sky.update(camera);
  debris.update(t, still);
  banks.update(camera);
  arch.update(dt);
  renderer.info.reset();
  stage.render(t);
  requestAnimationFrame(frame);
}

// 셰이더 컴파일이 실제로 끝난 뒤에 로더를 걷습니다
renderer.compileAsync(scene, camera).then(() => {
  frame();
  requestAnimationFrame(() => document.body.classList.add('ready'));
  // 디버그: 스크린샷 도구가 카메라·투어를 확인할 때 사용
  window.__scene = scene;
  window.__stats = () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, programs: renderer.info.programs.length });
  window.__proj = (x, y, z) => { const p = V(x, y, z).project(camera); return [+((p.x + 1) / 2).toFixed(3), +((1 - p.y) / 2).toFixed(3), +p.z.toFixed(3)]; };
  window.__tour = tour;
  window.__house = houseUI;
  window.__interior = interior;
  window.__unproj = (sx, sy, dist) => { const v = V(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(camera).sub(camera.position).normalize(); return camera.position.clone().addScaledVector(v, dist).toArray().map(Math.round); };
  window.__ship = ship;
  window.__arch = arch;
});
