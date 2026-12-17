// 탑 실내 (머리 3개 층의 단면): 아래 거실 · 가운데 서재 · 맨 위 작업실.
// 정면(로컬 +x, 열리는 벽판 쪽)에서 들여다보므로 가구는 뒤 벽(4번 면)과 뒤쪽 대각선 벽(3·5번 면)에 붙임.
// 클릭할 수 있는 물건은 각자 독립 메시 (호버 시 떠오름 + 핑크 림 + 모노 라벨):
//  - 작업실 작업대 위 섬 모형 = 프로젝트 (→ 그 섬으로 비행)
//  - 서재 벽 액자 = SNS (→ 새 탭), 책상 위 명함 = 이메일 복사
//  - 거실 선반 트로피 = 수상 기록 (→ 설명 패널)
// 데이터는 config.js의 PROJECTS, ME.socials, ME.email, ME.awards.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from './theme.js';
import { islandGeometry, prismGeometry } from './terrain.js';
import { finalize, box, at } from './house.js';
import { lamps } from './crystal.js';
import { rng, damp } from './utils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const OCT = 8, HALF = Math.PI / OCT;
const C = {
  wood: '#5B4634', woodD: '#3A2C22', floor: '#4B3A2D', rug: '#4A2236', cloth: '#6B5A70', cream: '#D8CFC0',
  brass: '#C2A468', paper: '#ECE6DA', stone: '#4A4F5A', iron: '#2A2D35', leaf: '#33503D', roof: '#232834',
  books: ['#6E3B47', '#3F4E66', '#5D5A3A', '#7A6A55', '#463650', '#2F4A45'],
};

/* 호버 림: 물체를 조금 키운 껍질에 가장자리만 빛나는 오페라색 (가산 혼합) */
function rimMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color(PALETTE.opera) }, uAmt: { value: 1 } },
    vertexShader: /* glsl */`
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.);
        vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uAmt;
      varying vec3 vN; varying vec3 vV;
      void main() {
        float f = pow(1. - abs(dot(normalize(vN), normalize(vV))), 2.);
        gl_FragColor = vec4(uColor * (f * 2.2 + .08) * uAmt, 1.);
      }`,
  });
}

export function createInterior(house, { projects, me }) {
  const rand = rng(1717);
  const { floorY, headR } = house;
  const group = new THREE.Group();
  group.name = 'interior';
  house.group.add(group);
  const st = [];                 // 움직이지 않는 가구 (한 메시)
  const lampPts = [];
  const items = [];              // 클릭할 수 있는 물건
  const rimMat = rimMaterial();
  const top = (f) => floorY[f] + 0.85;  // 나무 바닥 윗면
  const WALL_R = headR * Math.cos(HALF) - 2.4;   // 안쪽 벽면까지 거리 (조금 띄움)

  // 면 i 벽: 벽 가운데 위치, 벽을 따라가는 회전(상자 x축 = 벽 방향), 방 안을 보는 회전(+z = 방 가운데)
  const wall = (i, r = WALL_R) => {
    const a = i * (Math.PI * 2 / OCT);
    return { x: Math.cos(a) * r, z: Math.sin(a) * r, along: -a - Math.PI / 2, face: Math.atan2(-Math.cos(a), -Math.sin(a)), tx: -Math.sin(a), tz: Math.cos(a) };
  };

  // 클릭 물건 하나 등록: 원점을 물체 바닥 가운데에 두고 떠오름은 position.y로
  function item(geo, pos, rotY, kind, data, label) {
    const mesh = new THREE.Mesh(geo, house.mat);
    mesh.position.copy(pos);
    mesh.rotation.y = rotY;
    const rim = new THREE.Mesh(geo, rimMat);
    rim.scale.setScalar(1.07);
    rim.visible = false;
    rim.renderOrder = 8;
    mesh.add(rim);
    group.add(mesh);
    items.push({ mesh, rim, kind, data, label, base: pos.clone(), h: 0, phase: rand() * 6.28 });
  }

  // 층마다 나무 바닥 (팔각, 벽 모서리와 맞춤) — 바닥 판과 몰딩 띠가 겹치는 면을 덮음
  for (let f = 0; f < 3; f++) {
    st.push(at(finalize(new THREE.CylinderGeometry(headR - 1.8, headR - 1.8, 0.5, OCT, 1, false, Math.PI / 2 - HALF), C.floor, 0.95 - f * 0.04), 0, floorY[f] + 0.6, 0));
    for (let k = -4; k <= 4; k++) st.push(at(box(headR * 1.7, 0.06, 0.12, C.woodD, 0.8), 0, floorY[f] + 0.86, k * 7.5));   // 마루 줄눈
  }

  /* ===== 거실 (아래층) ===== */
  {
    const y = top(0);
    st.push(at(box(22, 0.3, 14, C.rug, 0.95), -8, y + 0.15, 9));
    // 벽난로: 뒤쪽 오른 대각선 벽(3번 면), 안쪽 불빛
    {
      const w3 = wall(3, WALL_R - 1.2);
      const fp = mergeGeometries([
        at(box(15, 11, 4, C.stone, 0.95), 0, 5.5, 0),
        at(box(9, 21, 2.6, C.stone, 0.85), 0, 10.5, -1.4),
        at(box(17, 1, 5, '#5C626E'), 0, 11.4, 0.4),
        at(box(8, 5, 1, C.iron, 1, 0.55), 0, 3.2, 1.6),
      ], false);
      st.push(at(fp, w3.x, y, w3.z, w3.face));
      lampPts.push(V(w3.x * 0.85, y + 3, w3.z * 0.85));
    }
    // 소파(오른쪽 벽 쪽, 방 가운데를 향함) + 탁자 + 스탠드 + 화분 — 뒤 벽 트로피를 가리지 않게
    st.push(at(box(17, 2.6, 7, C.cloth, 0.85), -8, y + 1.3, 15), at(box(17, 5, 2.2, C.cloth, 0.75), -8, y + 3, 18.6));
    for (const s of [-1, 1]) st.push(at(box(1.8, 3.6, 7, C.cloth, 0.7), -8 + s * 8.6, y + 1.8, 15));
    st.push(at(box(9, 0.7, 5, C.wood), -8, y + 2.4, 6.5), at(box(0.6, 2, 4, C.woodD), -11.6, y + 1, 6.5), at(box(0.6, 2, 4, C.woodD), -4.4, y + 1, 6.5));
    st.push(at(box(0.4, 9, 0.4, C.iron), -20, y + 4.5, 17), at(box(2.6, 2.2, 2.6, C.cream, 1, 0.8), -20, y + 9.6, 17));
    lampPts.push(V(-20, y + 9.6, 17));
    st.push(at(box(2.4, 2.4, 2.4, C.woodD), 6, y + 1.2, 21), at(finalize(new THREE.IcosahedronGeometry(2.6, 0), C.leaf, 0.9), 6, y + 4.4, 21));
    // 트로피 선반: 뒤 벽(4번 면) 가운데, 낮게 (정면에서 위층 바닥에 가리지 않는 높이)
    const w5 = wall(4);
    for (const sy of [4, 9.5]) st.push(at(box(20, 0.7, 4.4, C.wood), w5.x, y + sy, w5.z, w5.along));
    for (const s of [-1, 1]) st.push(at(box(0.7, 10.5, 4.4, C.woodD), w5.x + w5.tx * s * 10, y + 5.25, w5.z + w5.tz * s * 10, w5.along));
    const awards = (me.awards ?? []).slice(0, 5);
    awards.forEach((a, k) => {
      const row = k < 3 ? 0 : 1, col = row === 0 ? k - 1 : k - 3.5;
      const g = mergeGeometries([
        at(box(2.6, 0.8, 2.6, C.woodD), 0, 0.4, 0),
        at(finalize(new THREE.CylinderGeometry(0.35, 0.5, 1.8, 8), C.brass, 1.1), 0, 1.7, 0),
        at(finalize(new THREE.CylinderGeometry(1.5, 0.7, 2.4, 10), C.brass, 1.15), 0, 3.8, 0),
        at(finalize(new THREE.TorusGeometry(0.7, 0.18, 4, 10), C.brass), 1.7, 3.9, 0),
        at(finalize(new THREE.TorusGeometry(0.7, 0.18, 4, 10), C.brass), -1.7, 3.9, 0),
      ], false);
      const d = col * 5.6;
      item(g, V(w5.x + 0.6 + w5.tx * d, y + (row ? 9.85 : 4.35), w5.z + w5.tz * d), w5.face, 'award', a, `${a.year} · ${a.title}`);
    });
  }

  /* ===== 서재 (가운데 층) ===== */
  {
    const y = top(1);
    // 책장: 뒤쪽 대각선 두 벽(3·5번 면). 뒤 벽 가운데는 액자 자리
    const shelf = (i, w) => {
      const s = wall(i, WALL_R - 0.4);
      const parts = [at(box(w, 17, 2.6, C.woodD), 0, 8.5, 0)];
      for (let r = 0; r < 4; r++) {
        const sy = 1.4 + r * 4.1;
        parts.push(at(box(w, 0.5, 2.8, C.wood), 0, sy - 0.3, 0.2));
        let x = -w / 2 + 0.8;
        while (x < w / 2 - 0.8) {
          const bw = 0.6 + rand() * 0.7, bh = 2.4 + rand() * 1.2;
          if (rand() < 0.9) parts.push(at(box(bw, bh, 2, C.books[Math.floor(rand() * C.books.length)], 0.85 + rand() * 0.3), x + bw / 2, sy + bh / 2, 0.6));
          x += bw + 0.08;
        }
      }
      st.push(at(mergeGeometries(parts, false), s.x, y, s.z, s.face));
    };
    shelf(3, 20);
    shelf(5, 20);
    // 책상 + 의자 + 탁상등 + 종이·책
    st.push(at(box(8, 0.8, 15, C.wood), -8, y + 4.4, 0));
    for (const [dx, dz] of [[-3.4, -6.8], [3.4, -6.8], [-3.4, 6.8], [3.4, 6.8]]) st.push(at(box(0.7, 4, 0.7, C.woodD), -8 + dx, y + 2, dz));
    st.push(at(box(4, 0.6, 4, C.cloth, 0.8), -15, y + 2.6, 0), at(box(0.8, 5, 4, C.cloth, 0.7), -17, y + 5, 0));
    st.push(at(box(0.3, 3.2, 0.3, C.iron), -10, y + 6.4, -5.5), at(box(2, 1.2, 2, C.cream, 1, 0.9), -9.4, y + 8, -5.5));
    lampPts.push(V(-9.4, y + 7.8, -5.5));
    st.push(at(box(2.6, 0.4, 3.6, C.paper, 0.9), -7, y + 5, 3.5, 0.3), at(box(2.2, 0.8, 3, '#6E3B47'), -9, y + 5.2, -1.5, -0.2));
    // 명함: 책상 위 작은 받침에 세운 카드 (정면을 향함)
    {
      const g = mergeGeometries([
        at(box(1.6, 0.5, 3.4, C.woodD), 0, 0.25, 0),
        at(box(0.25, 2.4, 3.8, C.paper, 1.15), 0.1, 1.6, 0),
        at(box(0.05, 0.25, 2.2, PALETTE.opera, 1, 0.6), 0.25, 2.1, -0.3),
      ], false);
      item(g, V(-5.6, y + 4.8, 5.2), -0.25, 'card', me.email, `Copy · ${me.email}`);
    }
    // SNS 액자: 뒤 벽(4번 면) 가운데, 방 안쪽을 향함 (어두운 그림 + 가운데 작은 빛)
    const w3 = wall(4);
    const socials = (me.socials ?? []).slice(0, 3);
    socials.forEach((sn, k) => {
      const g = mergeGeometries([
        at(box(7, 9, 0.7, C.woodD), 0, 4.5, 0),
        at(box(5.6, 7.6, 0.3, '#262A36', 1), 0, 4.5, 0.35),
        at(box(2, 2, 0.2, PALETTE.opera, 1, 0.45), 0, 4.8, 0.55),
        at(box(4, 0.3, 0.2, C.cream, 0.8), 0, 2, 0.55),
      ], false);
      const d = (k - (socials.length - 1) / 2) * 9;
      item(g, V(w3.x + 0.6 + w3.tx * d, y + 4.5, w3.z + w3.tz * d), w3.face, 'social', sn, `${sn.label} ↗`);
    });
  }

  /* ===== 작업실 (맨 위층) ===== */
  {
    const y = top(2);
    // 작업대 + 다리 + 뒤 벽 공구판
    st.push(at(box(10, 1, 26, C.wood), -6, y + 4.6, 0));
    for (const [dx, dz] of [[-4.2, -12], [4.2, -12], [-4.2, 12], [4.2, 12]]) st.push(at(box(0.9, 4.2, 0.9, C.woodD), -6 + dx, y + 2.1, dz));
    st.push(at(box(1, 10, 18, C.woodD), -31.5, y + 8, 0));
    for (let k = 0; k < 7; k++) st.push(at(box(0.6, 2 + rand() * 3, 0.5 + rand() * 0.6, k % 2 ? C.iron : C.brass), -30.6, y + 6 + rand() * 4, -7 + k * 2.3));
    // 매달린 등 두 개
    for (const z of [-8, 8]) { st.push(at(box(0.2, 6, 0.2, C.iron), -6, y + 16, z), at(box(2, 1.4, 2, C.cream, 1, 1), -6, y + 12.6, z)); lampPts.push(V(-6, y + 12.4, z)); }
    // 상자들
    st.push(at(box(4, 3, 4, '#3A3026'), -20, y + 1.5, -18), at(box(3, 2.4, 3, '#3A3026'), -20, y + 4.2, -18, 0.4));
    // 섬 모형: 프로젝트마다 하나 — 납작한 섬 + 작은 집·나무 + 그 프로젝트 색 크리스탈. 작업대 위에 떠 있음
    const n = projects.length;
    projects.forEach((p, k) => {
      const isl = islandGeometry({ seed: 600 + k * 7, radius: 1, depth: 0.9, top: 0, segs: 16, rings: 2, levels: 7, bands: 3, lobes: 2, plateau: 0.08, cliff: 0.25, rough: 0.2, flute: 4, taper: 1.2 }).geo.toNonIndexed();
      isl.scale(2.6, 2.6, 2.6);
      isl.setAttribute('emit', new THREE.BufferAttribute(new Float32Array(isl.attributes.position.count), 1));
      isl.deleteAttribute('color');
      const parts = [finalize(isl, '#3B404B')];
      // 윗면 (이끼색 원판)
      parts.push(at(finalize(new THREE.CylinderGeometry(2.3, 2.3, 0.25, 10), '#34433C'), 0, 0.05, 0));
      // 작은 집 + 지붕 + 불 켜진 창
      parts.push(at(box(1.2, 1.1, 1, '#5C626E'), -0.6, 0.65, 0.4), at(finalize(new THREE.ConeGeometry(0.95, 0.8, 4).rotateY(Math.PI / 4), C.roof), -0.6, 1.6, 0.4));
      parts.push(at(box(0.35, 0.4, 0.05, C.cream, 1, 1), -0.6, 0.7, 0.93));
      parts.push(at(finalize(new THREE.IcosahedronGeometry(0.55, 0), C.leaf), 0.9, 0.75, -0.7));
      // 프로젝트 색 크리스탈
      const cr = prismGeometry(rand, { sides: 6, len: 1.6, rad: 0.38, tip: 0.8, bury: 0.2, jitter: 0.1, taper: 0.9 });
      cr.deleteAttribute('aH');
      parts.push(at(finalize(cr, p.pal?.[2] ?? PALETTE.opera, 1.3, 0.5), 1, 0.1, 0.8));
      const g = mergeGeometries(parts, false);
      const z = n === 1 ? 0 : -11 + (k / (n - 1)) * 22;
      item(g, V(-6 + (k % 2 ? -1.8 : 1.8), y + 8.2, z), rand() * 6, 'project', { index: k, project: p }, `${String(k + 1).padStart(2, '0')} · ${p.name}`);
    });
  }

  group.add(new THREE.Mesh(mergeGeometries(st, false), house.mat));
  house.group.updateMatrixWorld(true);
  group.add(lamps(rand, lampPts.map((p) => p.clone().applyMatrix4(house.group.matrixWorld)), { size: 0.9, strength: 1.8 }));
  group.visible = false;

  let hovered = null;
  return {
    group,
    items,
    pickables: items.map((it) => it.mesh),
    itemOf: (mesh) => items.find((it) => it.mesh === mesh || it.rim === mesh) ?? null,
    setHover(it) {
      if (hovered === it) return;
      if (hovered) hovered.rim.visible = false;
      hovered = it;
      if (it) it.rim.visible = true;
    },
    get hovered() { return hovered; },
    update(dt, t, still) {
      for (const it of items) {
        it.h += ((it === hovered ? 1 : 0) - it.h) * damp(10, dt);
        const bob = it.kind === 'project' && !still ? Math.sin(t * 1.3 + it.phase) * 0.35 : 0;
        it.mesh.position.y = it.base.y + it.h * 1.6 + bob;
        if (it.kind === 'project' && !still) it.mesh.rotation.y += dt * (0.25 + it.h * 0.8);
      }
    },
  };
}
