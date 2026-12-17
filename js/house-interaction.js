// 탑 열림 인터랙션.
//  호버(닫힘): 창 한 단계 밝게 · 랜턴 맥동 · 파편이 살짝 탑 쪽으로 · 모노 라벨 "Enter"
//  열기(1.8초, 이징 하나): 랜턴 → 첨탑 → 지붕판 8장이 시차를 두고 들리며 바깥으로 벌어짐,
//    정면 벽판은 바깥으로 기울며 사라짐(단면), 파편은 탑 둘레 궤도로, 빛 입자가 열린 지붕 위로 솟구침,
//    카메라는 위에서 비스듬히 단면을 내려다봄
//  닫기: 같은 타임라인을 거꾸로 (역순), 카메라는 중앙섬 구도로 복귀
//  reduced-motion: 움직임 없이 짧은 페이드로 상태만 바꿈
import * as THREE from 'three';
import { SHARED } from './glsl.js';
import { PALETTE } from './theme.js';
import { clamp, damp } from './utils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ease = (u) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);   // 열림 전체에 이 이징 하나
const DURATION = 1.8;   // 전체 길이 (초)
const PART = 1.05;      // 부위 하나가 움직이는 시간

/* ---------- 열린 지붕 위로 솟구치는 빛 입자 (InstancedMesh 1회) ---------- */
function fountain(count = 140) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const a = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) a.set([Math.random(), Math.random() * Math.PI * 2, 0.4 + Math.random() * 0.6, 0.5 + Math.random()], i * 4);
  quad.setAttribute('aP', new THREE.InstancedBufferAttribute(a, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime: SHARED.uTime, uAmt: { value: 0 }, uBurst: { value: 0 }, uOrigin: { value: V(0, 0, 0) }, uR: { value: 30 },
      uColor: { value: new THREE.Color(PALETTE.crystal.glow) }, uHi: { value: new THREE.Color(PALETTE.crystal.hi) } },
    vertexShader: /* glsl */`
      attribute vec4 aP;
      uniform float uTime, uAmt, uBurst, uR; uniform vec3 uOrigin;
      varying vec2 vUv; varying float vA;
      void main() {
        float life = fract(aP.x + uTime * .22 * aP.z);
        float r = uR * (.15 + .85 * sqrt(fract(aP.x * 7.3))) * (1. + life * .6);
        vec3 p = uOrigin + vec3(cos(aP.y + life * 1.5) * r, life * (90. + uBurst * 60.) * aP.z, sin(aP.y + life * 1.5) * r);
        vA = smoothstep(0., .1, life) * (1. - smoothstep(.55, 1., life)) * uAmt;
        vec4 mv = viewMatrix * vec4(p, 1.);
        mv.xy += position.xy * aP.w * (1.4 + uBurst);
        vUv = uv;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor, uHi;
      varying vec2 vUv; varying float vA;
      void main() {
        float r = length(vUv - .5) * 2.;
        float a = exp(-r * r * 5.) * vA;
        gl_FragColor = vec4(mix(uColor, uHi, .5) * a * 2., 1.);
      }`,
  });
  const mesh = new THREE.InstancedMesh(quad, mat, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 7;
  mesh.visible = false;
  return mesh;
}

/* ---------- DOM: 라벨 · 나가기 · 설명 패널 · 알림 ---------- */
function makeDom() {
  const el = (tag, id, cls, html = '') => { const e = document.createElement(tag); e.id = id; if (cls) e.className = cls; e.innerHTML = html; document.body.appendChild(e); return e; };
  return {
    label: el('div', 'hover-label', 'mono'),
    exit: el('button', 'house-exit', 'mono', '나가기 <span aria-hidden="true">·</span> Exit'),
    panel: el('div', 'info-panel', '', '<p class="mono k"></p><p class="t"></p><p class="d"></p><button type="button" class="mono x">닫기</button>'),
    toast: el('div', 'toast', 'mono'),
  };
}

export function createHouseInteraction({ house, interior, debris, scene, camera, still = false, onFly, onCameraOpen, onCameraClose }) {
  const dom = makeDom();
  dom.exit.type = 'button';
  dom.panel.setAttribute('role', 'dialog');
  dom.panel.setAttribute('aria-modal', 'false');
  const fx = fountain(still ? 1 : 140);
  scene.add(fx);

  let p = 0, target = 0, hoverTower = 0, hoverWant = 0, camTimer = 0;
  let burst = 0;
  const lanternIdx = house.lanternLight?.index;
  const windowIdx = house.windowLight?.index;
  const tmp = V(0, 0, 0);
  const winBase = house.windowLightBase?.clone();
  const winOpen = house.group.localToWorld(house.windowLocal.clone());
  const crystalMat = house.lanternCrystal.material;
  const emitBase = house.mat.uniforms.uEmit.value;
  const powerBase = crystalMat.uniforms.uPower.value;
  fx.material.uniforms.uOrigin.value.copy(house.group.localToWorld(V(0, house.eaveY, 0)));
  fx.material.uniforms.uR.value = house.headR * 0.8;

  // 부위별 시작 지연 (열림 기준, 초). 닫힘은 같은 타임라인을 거꾸로 재생 → 역순
  const parts = [
    { obj: house.lantern, delay: 0, kind: 'lantern' },
    { obj: house.spire, delay: 0.1, kind: 'spire' },
    ...house.roof.map((m, i) => ({ obj: m, delay: 0.2 + ((i * 3) % 8) * 0.05, kind: 'roof' })),
    ...house.panels.map((m) => ({ obj: m, delay: 0.55 + m.userData.delay, kind: 'panel' })),
  ];
  for (const pt of parts) {
    pt.basePos = pt.obj.position.clone();
    pt.baseQuat = pt.obj.quaternion.clone();
    pt.baseRotX = pt.obj.rotation.x;
  }
  const qa = new THREE.Quaternion();
  const span = Math.max(...parts.map((x) => x.delay)) + PART;

  function apply(t) {
    const time = p * span;
    for (const pt of parts) {
      const k = ease(clamp((time - pt.delay) / PART, 0, 1));
      const o = pt.obj;
      if (pt.kind === 'lantern') {
        o.position.copy(pt.basePos).add(tmp.set(0, 95 * k, 0));
        o.rotation.y = k * 0.6 + (still ? 0 : t * 0.25 * k);
      } else if (pt.kind === 'spire') {
        o.position.copy(pt.basePos).add(tmp.set(0, 62 * k, 0));
        o.rotation.z = 0.12 * k;
      } else if (pt.kind === 'roof') {
        // 처마 경첩을 축으로 바깥으로 젖히며 들리고 밀려남 (꽃잎처럼)
        const ud = o.userData;
        qa.setFromAxisAngle(ud.hinge, -1.05 * k);
        o.quaternion.copy(pt.baseQuat).premultiply(qa);
        o.position.copy(pt.basePos).addScaledVector(ud.out, 44 * k).add(tmp.set(0, 36 * k, 0));
      } else {
        // 정면 벽판: 바깥으로 기울며 사라짐 → 세 층 단면
        o.rotation.x = pt.baseRotX + 0.55 * k;
        o.position.copy(pt.basePos);
        o.visible = k < 0.999;
      }
    }
    house.panelMat.uniforms.uAlpha.value = 1 - ease(clamp((time - 0.55) / PART, 0, 1));
    house.frontQuoins.visible = house.panelMat.uniforms.uAlpha.value > 0.002;   // 정면 모서리 석재도 벽판과 함께
    interior.group.visible = p > 0.001;
    // 랜턴 광원은 들린 랜턴을 따라감
    if (lanternIdx !== undefined) SHARED.uLightPos.value[lanternIdx].copy(house.group.localToWorld(house.lanternLocal.clone().add(tmp.set(0, 95 * ease(clamp(time / PART, 0, 1)), 0))));
    // 창 광원은 열리면 실내 가운데로 옮겨 방을 밝힘
    if (windowIdx !== undefined && winBase) {
      SHARED.uLightPos.value[windowIdx].copy(winBase).lerp(winOpen, ease(p));
      house.windowLight.set(0.35 + 0.45 * ease(p));
    }
  }

  function setOpen(open) {
    if (still) {
      // 움직임 줄이기: 짧은 화면 페이드 뒤 상태만 바꿈
      document.body.classList.add('fading');
      setTimeout(() => { target = open ? 1 : 0; p = target; apply(0); document.body.classList.remove('fading'); }, 180);
    } else {
      target = open ? 1 : 0;
    }
    if (open) {
      burst = 1;
      // 지붕이 들리며 벌어지는 모습을 먼저 보여 준 뒤 카메라가 단면 쪽으로 (움직임 줄이기면 바로)
      clearTimeout(camTimer);
      camTimer = setTimeout(() => { if (target === 1) onCameraOpen?.(); }, still ? 0 : 750);
    }
    else { clearTimeout(camTimer); onCameraClose?.(); hidePanel(); interior.setHover(null); hideLabel(); }
    dom.exit.classList.toggle('on', open);
    debris?.setOrbit?.(open ? 1 : 0);
  }

  /* --- 라벨 · 패널 · 알림 --- */
  const v = V(0, 0, 0);
  let labelText = '', labelAnchor = null;
  function showLabel(text, anchorWorld) { labelText = text; labelAnchor = anchorWorld; dom.label.textContent = text; dom.label.classList.add('on'); }
  function hideLabel() { labelAnchor = null; dom.label.classList.remove('on'); }
  function hidePanel() { dom.panel.classList.remove('on'); }
  function showPanel(a) {
    dom.panel.querySelector('.k').textContent = `Award · ${a.year ?? ''}`;
    dom.panel.querySelector('.t').textContent = a.title ?? '';
    dom.panel.querySelector('.d').textContent = a.desc ?? '';
    dom.panel.classList.add('on');
  }
  let toastTimer = 0;
  function toast(msg) {
    dom.toast.textContent = msg;
    dom.toast.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => dom.toast.classList.remove('on'), 1800);
  }
  dom.exit.addEventListener('click', () => setOpen(false));
  dom.panel.querySelector('.x').addEventListener('click', hidePanel);

  function activate(it) {
    if (it.kind === 'project') { setOpen(false); onFly?.(it.data.index); }
    else if (it.kind === 'social') window.open(it.data.url, '_blank', 'noopener');
    else if (it.kind === 'award') showPanel(it.data);
    else if (it.kind === 'card') {
      const done = () => toast(`복사됨 · ${it.data}`);
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(it.data).then(done, () => toast(it.data));
      else toast(it.data);
    }
  }

  const ray = new THREE.Raycaster();
  return {
    get isOpen() { return target === 1; },
    get progress() { return p; },
    open: () => setOpen(true),
    close: () => setOpen(false),
    /** 닫힌 탑 위에 마우스가 있는지 (창·랜턴·파편 반응 + Enter 라벨) */
    setTowerHover(on) {
      hoverWant = on && target === 0 ? 1 : 0;
      if (hoverWant) showLabel('Enter · 들어가기', house.group.localToWorld(V(0, house.headTop + 8, 0)));
      else if (!interior.hovered) hideLabel();
      debris?.setPull?.(hoverWant ? 1 : 0);
    },
    /** 열린 상태의 호버: 실내 물건. 반환값: 물건이 있으면 true */
    hover(raycaster) {
      if (target !== 1 || p < 0.6) return false;
      const hit = raycaster.intersectObjects(interior.pickables, true)[0];
      const it = hit ? interior.itemOf(hit.object) : null;
      interior.setHover(it);
      if (it) showLabel(it.label, it.mesh.getWorldPosition(V(0, 0, 0)).add(V(0, 6, 0)));
      else hideLabel();
      return !!it;
    },
    /** 열린 상태의 클릭: 실내 물건이면 실행, 아니면(바깥 하늘·섬) 닫기. 항상 소비 */
    click(raycaster) {
      if (target !== 1) return false;
      const hit = raycaster.intersectObjects(interior.pickables, true)[0];
      const it = hit ? interior.itemOf(hit.object) : null;
      if (it) activate(it);
      // 탑 몸체를 누른 건 '바깥'이 아님 → 그대로. 하늘·다른 섬 등 바깥이면 닫기
      else if (!raycaster.intersectObject(house.staticMesh, false).length) setOpen(false);
      return true;
    },
    hidePanel,
    update(dt, t) {
      if (!still) {
        const speed = 1 / DURATION;
        p = target > p ? Math.min(target, p + dt * speed) : Math.max(target, p - dt * speed);
      }
      apply(t);
      // 호버: 창 한 단계 밝게 + 랜턴 맥동
      hoverTower += (hoverWant - hoverTower) * damp(6, dt);
      house.mat.uniforms.uEmit.value = emitBase + 0.9 * Math.max(hoverTower, ease(p) * 0.6);
      crystalMat.uniforms.uPower.value = powerBase * (1 + hoverTower * (0.35 + 0.25 * Math.sin(t * 5)));
      // 빛 입자: 열린 정도 + 열리는 순간 솟구침
      burst = Math.max(0, burst - dt * 0.7);
      fx.visible = p > 0.01 && !still;
      fx.material.uniforms.uAmt.value = ease(p);
      fx.material.uniforms.uBurst.value = burst;
      interior.update(dt, t, still);
      // 라벨 위치
      if (labelAnchor) {
        v.copy(labelAnchor).project(camera);
        const on = v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1;
        dom.label.style.opacity = on ? '' : '0';
        dom.label.style.transform = `translate3d(${((v.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - v.y) / 2 * innerHeight).toFixed(1)}px, 0)`;
      }
    },
  };
}
