// 진입점: 모듈 조립 + 프레임 루프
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
import { PROJECTS } from './config.js';

const stage = createStage($('#scene'));
const { renderer, scene, camera } = stage;
renderer.info.autoReset = false;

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
const debris = createDebris(scene, rng(321), [{
  center: new THREE.Vector3(0, 0, 0),
  edge: central.radius, reach: 260, yBand: [central.top - 110, central.top + 130],
  rocks: stage.mobile ? 12 : 20, shards: stage.mobile ? 10 : 18,
}, ...arch.islands.map((it) => ({
  center: it.center, edge: it.radius, reach: 40, yBand: [-25, 20],
  rocks: stage.mobile ? 2 : 4, shards: 2,
}))]);
const still = reducedMotion();

// 임시 고정 카메라 (5단계에서 camera-rig.js로 교체)
const HERO = stage.mobile
  ? { pos: [-50, 60, 1300], look: [-5, 110, 0] }   // 모바일: 탑은 위쪽 중앙, 아래 40%는 텍스트 자리
  : { pos: WORLD.heroCam, look: [-195, 192, 0] };
camera.position.set(...HERO.pos);
camera.lookAt(...HERO.look);

const timer = new THREE.Timer();
timer.connect(document);
function frame(now) {
  timer.update(now);
  const t = timer.getElapsed();
  SHARED.uTime.value = t;
  sky.update(camera);
  debris.update(t, still);
  banks.update(camera);
  arch.update(timer.getDelta());
  renderer.info.reset();
  stage.render(t);
  requestAnimationFrame(frame);
}

// 셰이더 컴파일이 실제로 끝난 뒤에 로더를 걷습니다
renderer.compileAsync(scene, camera).then(() => {
  frame();
  requestAnimationFrame(() => document.body.classList.add('ready'));
  // 디버그: 스크린샷 도구가 카메라를 옮겨 볼 때 사용
  window.__scene = scene;
  window.__cam =(x, y, z, lx, ly, lz) => { camera.position.set(x, y, z); camera.lookAt(lx, ly, lz); };
  window.__stats = () => ({ calls: renderer.info.render.calls, tris: renderer.info.render.triangles, programs: renderer.info.programs.length });
  // 월드 좌표 → 화면 비율 (0~1, 위쪽이 0). 구도 맞출 때 사용
  window.__proj = (x, y, z) => { const p = new THREE.Vector3(x, y, z).project(camera); return [+((p.x + 1) / 2).toFixed(3), +((1 - p.y) / 2).toFixed(3), +p.z.toFixed(3)]; };
  window.__arch = arch;
  window.__unproj = (sx, sy, dist) => { const v = new THREE.Vector3(sx * 2 - 1, 1 - sy * 2, 0.5).unproject(camera).sub(camera.position).normalize(); return camera.position.clone().addScaledVector(v, dist).toArray().map(Math.round); };
});
