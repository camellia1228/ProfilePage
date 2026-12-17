// 하늘섬: 배치 계산 + 3D 모델 생성 + 둥실거림 애니메이션
import * as THREE from 'three';
import { rng } from './utils.js';
import { THEME } from './theme.js';

const RING_RADIUS = 105;
const HOME = { r: 24, baseY: 10, landScale: 0.22, clearance: 22, labelHeight: 25 };
const SMALL = { landScale: 0.38, clearance: 10, labelHeight: 6.5 };

/** 섬 위치 정하기. 0번은 가운데 '집'(궁전 섬), 1번부터 프로젝트. */
export function layoutIslands(PROJECTS) {
  const R = rng(7);
  const list = [{
    idx: 0, home: true, name: '집', x: 0, z: 0, baseY: HOME.baseY, r: HOME.r,
    pal: ['#F6DCE5', '#A6D9A6', THEME.opera],
  }];

  PROJECTS.forEach((p, i) => {
    const a = (i / PROJECTS.length) * Math.PI * 2 + (R() - 0.5) * 0.25;
    const dist = RING_RADIUS + (R() - 0.5) * 16;
    list.push({
      idx: i + 1, project: p, name: p.name, pal: p.pal,
      x: Math.sin(a) * dist, z: Math.cos(a) * dist,
      baseY: -8 + R() * 26,
      r: 7.5 + R() * 2.5,
    });
  });

  for (const isl of list) {
    const cfg = isl.home ? HOME : SMALL;
    const len = Math.hypot(isl.x, isl.z);
    isl.out = len < 1 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(isl.x / len, 0, isl.z / len);
    isl.pos = new THREE.Vector3(isl.x, isl.baseY, isl.z);
    isl.phase = R() * Math.PI * 2;
    isl.landScale = cfg.landScale;
    isl.clearance = cfg.clearance;     // 건물 높이 (이 위로 날면 안전)
    isl.labelHeight = cfg.labelHeight; // 이름표가 뜨는 높이
    isl.top = landTop(isl, 0);         // 섬 중심 기준 땅 꼭대기 높이
    isl.y = isl.baseY;                 // 매 프레임 갱신되는 현재 높이
    isl.seen = false;
  }
  return list;
}

/** 섬 중심에서 d만큼 떨어진 지점의 땅 높이 (섬 로컬 좌표) */
function landTop(isl, d) {
  const rr = isl.r * 0.85;
  return 0.3 + isl.landScale * rr * Math.sqrt(Math.max(0, 1 - (d / rr) ** 2));
}

/** 이 높이로 날면 어떤 섬·건물과도 부딪히지 않습니다. */
export function cruiseAltitude(islands) {
  return Math.max(...islands.map((i) => i.baseY + i.top + i.clearance)) + 4;
}

const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

export function buildIslands(scene, islands) {
  const pickables = [];
  const animated = [];
  const waterfallMat = createWaterfallMaterial();

  for (const isl of islands) {
    const g = new THREE.Group();
    g.position.copy(isl.pos);
    const R = rng(isl.idx * 97 + 13);

    addUnderside(g, isl, R);
    addTop(g, isl);
    if (isl.home) {
      addPalace(g, isl, animated);
      addTrees(g, isl, R, 22, isl.r * 0.45);
      for (let k = 0; k < 3; k++) addWaterfall(g, isl, (k / 3) * Math.PI * 2 + 0.6, 2.6, 60, waterfallMat);
      addFloatingRocks(g, isl, R, animated, 6);
    } else {
      addTrees(g, isl, R, 3 + Math.floor(R() * 3), 2.4);
      addLandmark(g, isl, animated);
      if (isl.idx % 2 === 1) addWaterfall(g, isl, R() * Math.PI * 2, 1.6, 28 + R() * 10, waterfallMat);
      addFloatingRocks(g, isl, R, animated, 2);
    }

    g.traverse((o) => { if (o.isMesh) { o.userData.island = isl.idx; pickables.push(o); } });
    isl.group = g;
    scene.add(g);
  }

  return {
    pickables,
    update(t, dt) {
      waterfallMat.uniforms.uTime.value = t;
      for (const isl of islands) {
        isl.y = isl.baseY + Math.sin(t * 0.5 + isl.phase) * (isl.home ? 0.6 : 1.1);
        isl.group.position.y = isl.y;
      }
      for (const a of animated) a(t, dt);
    },
  };
}

/* ---------- shared parts ---------- */

/** 섬 아래로 매달린 뾰족한 암반 (위는 흙, 아래로 갈수록 어두운 바위) */
function addUnderside(g, isl, R) {
  const r = isl.r;
  const h = r * 1.8;
  g.add(makeRockCone(isl, r * 0.93, h, -1.2, R() * 6, isl.home ? 16 : 12));

  // 큰 섬은 옆에 매달린 바위 덩어리를 더해 울퉁불퉁하게
  if (isl.home) {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + R();
      const sub = makeRockCone(isl, r * 0.38, h * 0.55, -1.5, R() * 6, 9);
      sub.position.x += Math.sin(a) * r * 0.55;
      sub.position.z += Math.cos(a) * r * 0.55;
      g.add(sub);
    }
  }

  // 작은 종유석들
  const stoneM = lambert(THEME.rock.stone);
  const n = isl.home ? 10 : 4;
  for (let k = 0; k < n; k++) {
    const a = R() * Math.PI * 2, d = r * (0.35 + R() * 0.35), s = (0.6 + R() * 0.8) * (isl.home ? 1.8 : 1);
    const c = new THREE.Mesh(new THREE.ConeGeometry(0.9 * s, 3.2 * s, 5), stoneM);
    c.rotation.x = Math.PI;
    c.position.set(Math.sin(a) * d, -1.2 - h * (1 - d / r) * 0.55 - 1.4 * s, Math.cos(a) * d);
    g.add(c);
  }

  // 흙 테두리
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.95, r * 0.93, isl.home ? 2.4 : 1.6, isl.home ? 18 : 12), lambert(isl.pal[0]));
  rim.position.y = -0.4;
  rim.rotation.y = R() * 6;
  g.add(rim);
}

function makeRockCone(isl, radius, h, topY, rotY, segs) {
  const geo = new THREE.ConeGeometry(radius, h, segs, 5);
  geo.rotateX(Math.PI); // 꼭짓점이 아래로
  const pos = geo.attributes.position;
  const colors = [];
  const top = new THREE.Color(THEME.rock.top), mid = new THREE.Color(THEME.rock.mid), bot = new THREE.Color(THEME.rock.bot);
  const c = new THREE.Color();
  for (let k = 0; k < pos.count; k++) {
    let x = pos.getX(k), z = pos.getZ(k);
    const y = pos.getY(k);
    const f = (y + h / 2) / h; // 0 = 아래 꼭짓점, 1 = 윗면
    if (f > 0.02 && f < 0.98) {
      const n = Math.sin(x * 1.3 / (radius / 9) + isl.idx * 3.1) * Math.cos(z * 1.1 / (radius / 9) - y * 0.7) * 0.22 + Math.sin(y * 1.7 + isl.idx) * 0.1;
      x *= 1 + n; z *= 1 + n;
    }
    pos.setXYZ(k, x, y, z);
    if (f > 0.5) c.copy(mid).lerp(top, (f - 0.5) * 2); else c.copy(bot).lerp(mid, f * 2);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const rock = new THREE.Mesh(geo, lambert('#ffffff', { vertexColors: true }));
  rock.position.y = topY - h / 2;
  rock.rotation.y = rotY;
  return rock;
}

/** 풀밭 윗면 */
function addTop(g, isl) {
  const geo = new THREE.DodecahedronGeometry(isl.r * 0.85, isl.home ? 2 : 1);
  const p = geo.attributes.position;
  const k1 = isl.home ? 0.5 : 1;
  for (let k = 0; k < p.count; k++) {
    const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
    const n = Math.sin(x * 1.7 * k1 + isl.idx) * Math.cos(z * 1.3 * k1 - isl.idx) * 0.1 + Math.sin((x + z) * 0.9 * k1) * 0.05;
    p.setXYZ(k, x * (1 + n), y * (1 + n), z * (1 + n));
  }
  geo.computeVertexNormals();
  const land = new THREE.Mesh(geo, lambert(isl.pal[1]));
  land.scale.set(1, isl.landScale, 1);
  land.position.y = 0.3;
  g.add(land);
}

/** 벚꽃 나무 */
function addTrees(g, isl, R, count, keepClear) {
  const trunkM = lambert(THEME.trunk);
  const leafM = THEME.blossoms.map((c) => lambert(c));
  const scale = isl.home ? 1.6 : 1;
  for (let k = 0, placed = 0; placed < count && k < count * 6; k++) {
    const a = R() * Math.PI * 2, d = keepClear + R() * (isl.r * 0.72 - keepClear);
    const tx = Math.sin(a) * d, tz = Math.cos(a) * d;
    if (!isl.home && Math.abs(tx) < keepClear && Math.abs(tz) < keepClear) continue;
    placed++;
    const s = (0.7 + R() * 0.6) * scale;
    const y0 = landTop(isl, d) - 0.2;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12 * s, 0.18 * s, 1.4 * s, 5), trunkM);
    trunk.position.set(tx, y0 + 0.7 * s, tz);
    g.add(trunk);
    const leaves = new THREE.Mesh(R() > 0.4 ? new THREE.IcosahedronGeometry(0.95 * s, 0) : new THREE.ConeGeometry(0.9 * s, 2 * s, 6), leafM[k % leafM.length]);
    leaves.position.set(tx, y0 + 1.6 * s + 0.4, tz);
    g.add(leaves);
  }
}

/* ---------- home: palace ---------- */

/** 중앙섬 궁전: 2단 테라스 + 본당 + 돔 + 첨탑 + 네 모서리 탑 + 열주 */
function addPalace(g, isl, animated) {
  const white = lambert(THEME.white);
  const stone = lambert(THEME.stoneLight);
  const opera = lambert(THEME.opera);
  const ink = lambert(THEME.ink);
  const gold = lambert('#F6C85F');

  const base = new THREE.Group();
  base.position.y = isl.top - 0.4;
  base.rotation.y = Math.PI / 8;
  g.add(base);

  // 테라스 2단
  const t1 = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 11, 1.6, 8), stone); t1.position.y = 0.8;
  const t2 = new THREE.Mesh(new THREE.CylinderGeometry(8, 8.4, 1.4, 8), white); t2.position.y = 2.3;
  base.add(t1, t2);

  // 계단 (앞쪽)
  for (let k = 0; k < 4; k++) {
    const step = new THREE.Mesh(new THREE.BoxGeometry(4, 0.4, 1), stone);
    step.position.set(0, 0.2 + k * 0.4 + 0.05, 11.8 - k * 0.9);
    base.add(step);
  }

  // 본당
  const hallY = 3;
  const hall = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 7), white); hall.position.y = hallY + 2.5;
  const hallRoof = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.6, 7.6), opera); hallRoof.position.y = hallY + 5.3;
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.8, 3, 0.1), ink); door.position.set(0, hallY + 1.5, 3.52);
  const arch = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.1, 12, 1, false, 0, Math.PI), ink);
  arch.rotation.set(Math.PI / 2, 0, Math.PI / 2); arch.position.set(0, hallY + 3, 3.52);
  base.add(hall, hallRoof, door, arch);

  // 창문
  for (const sx of [-3, 3]) for (const sy of [1.8, 3.6]) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.1, 0.1), lambert('#FFD6EA')); win.position.set(sx, hallY + sy, 3.52);
    base.add(win);
  }

  // 열주
  for (let k = 0; k < 6; k++) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.32, 4.6, 8), white);
    col.position.set(-4.2 + k * 1.68, hallY + 2.3, 4.6);
    base.add(col);
  }
  const portico = new THREE.Mesh(new THREE.BoxGeometry(10, 0.5, 1.8), opera); portico.position.set(0, hallY + 4.8, 4.4);
  const pediment = new THREE.Mesh(new THREE.CylinderGeometry(0, 5.4, 1.6, 3), white);
  pediment.rotation.set(Math.PI / 2, 0, 0); pediment.scale.set(1, 0.25, 1); pediment.position.set(0, hallY + 5.6, 4.6);
  base.add(portico, pediment);

  // 돔 + 첨탑 + 깃발
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3, 1.8, 16), white); drum.position.y = hallY + 6.5;
  const dome = new THREE.Mesh(new THREE.SphereGeometry(2.9, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), opera); dome.position.y = hallY + 7.4;
  const lantern = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.6, 1.2, 8), white); lantern.position.y = hallY + 10.8;
  const spire = new THREE.Mesh(new THREE.ConeGeometry(0.5, 3.4, 8), gold); spire.position.y = hallY + 13.1;
  base.add(drum, dome, lantern, spire);
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2, 1.1), lambert(THEME.opera, { side: THREE.DoubleSide }));
  flag.position.set(1.05, hallY + 14.3, 0);
  base.add(flag);
  animated.push((t) => { flag.rotation.y = Math.sin(t * 3) * 0.35; flag.scale.y = 1 + Math.sin(t * 5) * 0.05; });

  // 네 모서리 탑
  for (const [x, z] of [[-6.4, -4.5], [6.4, -4.5], [-6.4, 4.5], [6.4, 4.5]]) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.3, 9, 10), white); tower.position.set(x, hallY + 4.5, z);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.5, 10), opera); band.position.set(x, hallY + 7.2, z);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(1.6, 3.2, 10), opera); roof.position.set(x, hallY + 10.6, z);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.15, 1, 6), gold); tip.position.set(x, hallY + 12.7, z);
    base.add(tower, band, roof, tip);
  }

  // 분수
  const fountain = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2, 0.6, 12), stone); fountain.position.set(0, 1.9, 9);
  const water = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.5, 0.1, 12), lambert(THEME.pond)); water.position.set(0, 2.25, 9);
  base.add(fountain, water);
}

/* ---------- small islands: landmarks ---------- */

/** 섬마다 하나씩: 집 / 등대 / 풍차 */
function addLandmark(g, isl, animated) {
  const kind = ['house', 'tower', 'mill'][(isl.idx - 1) % 3];
  const white = lambert(THEME.white), accent = lambert(isl.pal[2]), ink = lambert(THEME.ink);
  const lm = new THREE.Group();
  lm.position.y = isl.top - 0.3;
  lm.rotation.y = Math.atan2(isl.out.x, isl.out.z);
  g.add(lm);

  if (kind === 'house') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.8, 2.2), white); body.position.y = 0.9;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(2.1, 1.4, 4), accent); roof.rotation.y = Math.PI / 4; roof.position.y = 2.5;
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.9, 0.05), ink); door.position.set(0, 0.45, 1.11);
    lm.add(body, roof, door);
  } else if (kind === 'tower') {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.95, 5, 8), white); tower.position.y = 2.5;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.8, 0.7, 8), accent); band.position.y = 2.2;
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.7, 8), new THREE.MeshBasicMaterial({ color: '#FFE3F1' })); lamp.position.y = 5.35;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.8, 0.9, 8), accent); cap.position.y = 6.1;
    lm.add(tower, band, lamp, cap);
  } else {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.2, 3.6, 7), white); tower.position.y = 1.8;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(1, 1.1, 7), accent); cap.position.y = 4.15;
    const hub = new THREE.Group(); hub.position.set(0, 3.3, 1);
    for (let k = 0; k < 4; k++) {
      const arm = new THREE.Group(); arm.rotation.z = (k * Math.PI) / 2;
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.6, 0.05), lambert('#FBE3EE')); blade.position.y = 1.3;
      arm.add(blade); hub.add(arm);
    }
    lm.add(tower, cap, hub);
    animated.push((t, dt) => { hub.rotation.z += dt * 1.2; });
  }
}

/* ---------- waterfalls & rocks ---------- */

/** 섬 가장자리에서 구름바다로 떨어지는 폭포 */
function createWaterfallMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */`
      uniform float uTime; varying vec2 vUv;
      void main() {
        float streak = .55 + .45 * sin(vUv.x * 28. + sin(vUv.y * 9. + uTime * 3.) * 1.5);
        float flow = .6 + .4 * sin(vUv.y * 40. + uTime * 9. + vUv.x * 6.);
        float edge = smoothstep(0., .25, vUv.x) * smoothstep(1., .75, vUv.x);
        float a = smoothstep(0., .7, vUv.y) * edge * (.45 + .4 * streak * flow);
        vec3 c = mix(vec3(.98, .78, .9), vec3(1.), streak * .6);
        gl_FragColor = vec4(c, a);
      }`,
  });
}

function addWaterfall(g, isl, angle, width, len, mat) {
  const geo = new THREE.PlaneGeometry(width, len, 1, 8);
  geo.translate(0, -len / 2, 0);
  const fall = new THREE.Mesh(geo, mat);
  const d = isl.r * 0.99;
  fall.position.set(Math.sin(angle) * d, 0.2, Math.cos(angle) * d);
  fall.rotation.y = angle;
  g.add(fall);
  // 물이 시작되는 웅덩이
  const pool = new THREE.Mesh(new THREE.CircleGeometry(width * 0.9, 8), lambert(THEME.pond));
  pool.rotation.x = -Math.PI / 2;
  const pd = isl.r * 0.66;
  pool.position.set(Math.sin(angle) * pd, landTop(isl, pd) + 0.05, Math.cos(angle) * pd);
  g.add(pool);
}

/** 섬 주위를 천천히 맴도는 돌덩이 */
function addFloatingRocks(g, isl, R, animated, count) {
  const m = lambert(THEME.rock.floating);
  const big = isl.home ? 2 : 1;
  for (let k = 0; k < count; k++) {
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry((0.7 + R() * 0.8) * big, 0), m);
    const a0 = R() * Math.PI * 2, rad = isl.r + 3 * big + R() * 4 * big, y0 = -3 * big - R() * 5 * big, sp = 0.05 + R() * 0.08;
    g.add(rock);
    animated.push((t) => {
      const a = a0 + t * sp;
      rock.position.set(Math.sin(a) * rad, y0 + Math.sin(t * 0.9 + a0) * 0.6, Math.cos(a) * rad);
      rock.rotation.set(t * 0.3, t * 0.2, 0);
    });
  }
}
