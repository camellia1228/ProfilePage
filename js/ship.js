// 프로펠러 달린 하늘배 모델 + 비행 자세 + 프로펠러 뒤 구름 꼬리
import * as THREE from 'three';
import { THEME } from './theme.js';

const lambert = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
const TRAIL_COUNT = 60;

export function createShip(scene) {
  const ship = new THREE.Group();   // 위치 + 방향
  const body = new THREE.Group();   // 기울기(피치/롤) + 둥실거림
  ship.add(body);

  body.add(makeHull());
  addRigging(body);
  addWings(body);
  const propeller = makePropeller();
  body.add(propeller);

  scene.add(ship);
  const trail = createTrail(scene);
  return { ship, body, propeller, trail };
}

function makeHull() {
  const geo = new THREE.BoxGeometry(1.5, 0.7, 3.4, 1, 1, 2);
  const p = geo.attributes.position;
  for (let k = 0; k < p.count; k++) {
    let x = p.getX(k), y = p.getY(k);
    const z = p.getZ(k);
    if (z > 1) x *= 0.12;           // 뾰족한 뱃머리
    if (y < 0) x *= 0.55;           // 좁은 바닥
    if (z > 1 && y > 0) y += 0.15;  // 살짝 들린 뱃머리
    p.setXYZ(k, x, y, z);
  }
  geo.computeVertexNormals();
  const g = new THREE.Group();
  const hull = new THREE.Mesh(geo, lambert(THEME.ship.hull));
  hull.position.y = 0.25;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 2.2), lambert(THEME.ship.deck));
  deck.position.set(0, 0.62, -0.3);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.1, 2.2), lambert(THEME.ship.accent));
  stripe.position.set(0, 0.42, -0.45);
  g.add(hull, deck, stripe);
  return g;
}

function addRigging(body) {
  const tri = (a, b, c, color) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c], 3));
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, lambert(color, { side: THREE.DoubleSide }));
  };
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 3.6, 5), lambert(THEME.ship.sail));
  mast.position.set(0, 2.4, 0.15);
  body.add(mast);
  body.add(tri([0, 0.9, 0.05], [0, 4.1, 0.1], [0, 1.0, -1.6], THEME.ship.sail));
  body.add(tri([0, 0.9, 0.3], [0, 3.6, 0.22], [0, 0.85, 1.7], THEME.ship.accent));
  body.add(tri([0, 4.2, 0.15], [0, 4.0, 0.15], [0, 4.1, -0.7], THEME.ship.accent));
}

/** 양옆 작은 날개 */
function addWings(body) {
  const m = lambert(THEME.ship.accent);
  for (const side of [-1, 1]) {
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.06, 0.7), m);
    wing.position.set(side * 1.25, 0.35, -0.5);
    wing.rotation.z = side * -0.12;
    body.add(wing);
  }
}

/** 선미(배 뒤)의 3날 프로펠러 */
function makePropeller() {
  const mount = new THREE.Group();
  mount.position.set(0, 0.35, -1.85);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.5, 6), lambert(THEME.ship.metal));
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = -0.15;
  mount.add(shaft);

  const rotor = new THREE.Group();
  rotor.position.z = -0.45;
  const hub = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.4, 8), lambert(THEME.ship.accent));
  hub.rotation.x = -Math.PI / 2;
  hub.position.z = -0.12;
  rotor.add(hub);
  const bladeM = lambert(THEME.ship.sail);
  for (let k = 0; k < 3; k++) {
    const arm = new THREE.Group();
    arm.rotation.z = (k * Math.PI * 2) / 3;
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.0, 0.04), bladeM);
    blade.position.y = 0.55;
    blade.rotation.y = 0.45; // 날개 비틀림
    arm.add(blade);
    rotor.add(arm);
  }
  mount.add(rotor);
  mount.userData.rotor = rotor;
  return mount;
}

function createTrail(scene) {
  const geo = new THREE.IcosahedronGeometry(0.35, 0);
  const puffs = [];
  for (let k = 0; k < TRAIL_COUNT; k++) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
    m.visible = false;
    m.userData.life = 0;
    scene.add(m);
    puffs.push(m);
  }
  return { puffs, next: 0, timer: 0 };
}

const _stern = new THREE.Vector3();

/** 비행 상태(F)를 모델에 반영 */
export function updateShip(S, F, t, dt) {
  const fx = Math.sin(F.heading), fz = Math.cos(F.heading);

  S.ship.position.set(F.x, F.y + Math.sin(t * 1.6) * 0.25, F.z);
  S.ship.rotation.set(0, F.heading, 0);
  const pitch = Math.atan2(-F.vy, Math.max(F.speed, 4)) * 0.8;
  const roll = -F.turn * 0.45;
  S.body.rotation.set(pitch + Math.sin(t * 1.3) * 0.03, 0, roll + Math.sin(t * 1.1) * 0.04);

  S.propeller.userData.rotor.rotation.z += (10 + F.speed * 1.6) * dt;

  // 프로펠러 뒤 구름 꼬리
  const tr = S.trail;
  tr.timer -= dt;
  if (F.speed > 3 && tr.timer <= 0) {
    tr.timer = 0.05;
    const m = tr.puffs[tr.next++ % tr.puffs.length];
    S.propeller.getWorldPosition(_stern);
    m.position.set(_stern.x - fx * 0.6, _stern.y, _stern.z - fz * 0.6);
    m.userData.life = 1;
    m.visible = true;
  }
  for (const m of tr.puffs) {
    if (!m.visible) continue;
    m.userData.life -= dt * 0.7;
    if (m.userData.life <= 0) { m.visible = false; continue; }
    const s = 0.6 + (1 - m.userData.life) * 2.4;
    m.scale.setScalar(s);
    m.position.y += dt * 0.4;
    m.material.opacity = m.userData.life * 0.6;
  }
}
