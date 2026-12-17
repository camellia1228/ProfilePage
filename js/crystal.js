// 크리스탈: 재질(프레넬 발광 + 내부 그라디언트 + 맥동) · 클러스터 생성 · 빛줄기 · 떠오르는 빛 입자 · 후광
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PALETTE } from './theme.js';
import { SHARED, NOISE, ATMOSPHERE } from './glsl.js';
import { prismGeometry } from './terrain.js';

const C = (hex) => new THREE.Color(hex);
const CR = PALETTE.crystal;

/* ---------- 재질 ---------- */
/** hex를 주면 그 색을 몸통으로 심부·발광·하이라이트를 만듭니다 (프로젝트 섬마다 다른 크리스탈) */
export function crystalTones(hex) {
  if (!hex) return { deep: C(CR.deep), body: C(CR.body), glow: C(CR.glow), hi: C(CR.hi) };
  const body = C(hex), white = C('#FFFFFF');
  return { deep: body.clone().multiplyScalar(0.22), body, glow: body.clone().lerp(white, 0.32), hi: body.clone().lerp(white, 0.72) };
}

export function crystalMaterial(power = 1, hex = null) {
  const t = crystalTones(hex);
  return new THREE.ShaderMaterial({
    uniforms: {
      ...SHARED,
      uPower: { value: power },
      uDeep: { value: t.deep },
      uBody: { value: t.body },
      uGlow: { value: t.glow },
      uHi: { value: t.hi },
    },
    vertexShader: /* glsl */`
      attribute float aH;
      attribute float aSeed;
      attribute float aPow;
      varying vec3 vWorld; varying float vH; varying float vSeed; varying float vPow;
      void main() {
        vec4 p = vec4(position, 1.);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        vec4 w = modelMatrix * p;
        vWorld = w.xyz; vH = aH; vSeed = aSeed; vPow = aPow;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */`
      ${NOISE}
      ${ATMOSPHERE}
      uniform float uPower;
      uniform vec3 uDeep, uBody, uGlow, uHi;
      varying vec3 vWorld; varying float vH; varying float vSeed; varying float vPow;
      void main() {
        vec3 v = normalize(cameraPosition - vWorld);
        vec3 n = flatNormal(vWorld, v);
        float ndv = clamp(dot(n, v), 0., 1.);
        float glance = pow(1. - ndv, 1.5);
        float fres = pow(1. - ndv, 4.);

        // 면 노멀 기반 밝기: 고정된 '안쪽 광원' 방향과 면마다의 난수 → 깎인 결정면이 서로 다른 밝기
        float facet = fract(sin(dot(floor(n * 5. + .5), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float key = .5 + .5 * dot(n, normalize(vec3(-.45, .55, .7)));
        float faceB = mix(.5, 1.3, facet * .45 + key * .55);

        // 가짜 굴절: 굴절 방향으로 안쪽을 3번 샘플링 → 시점이 바뀌면 내포물이 따라 움직이며 어둡게 비침
        vec3 rd = refract(-v, n, .66);
        float inc = 0.;
        inc += noise3((vWorld + rd * 3.) * vec3(.16, .05, .16) + vSeed * 11.);
        inc += noise3((vWorld + rd * 7.) * vec3(.16, .05, .16) + vSeed * 11.);
        inc += noise3((vWorld + rd * 12.) * vec3(.16, .05, .16) + vSeed * 11.);
        inc = smoothstep(.42, .78, inc / 3.);

        // 아래는 심부색 → 위로 갈수록 밝게
        vec3 c = mix(uDeep, uBody, smoothstep(.02, .7, vH));
        c = mix(c, uGlow, smoothstep(.62, 1., vH) * .7);
        // 정면으로 들여다보이는 면은 깊고 어둡게, 비스듬한 면은 빛을 머금음
        c *= mix(.42, 1., glance) * faceB;
        c *= 1. - .5 * inc * (1. - glance);
        c *= mix(.3, 1., smoothstep(0., .22, vH)); // 밑동 그늘

        // 프레넬 테두리 + 달빛 반사 + 꼭대기 발광점
        c += uHi * fres * 1.5;
        vec3 r = reflect(-v, n);
        c += uHi * pow(max(dot(r, uMoonDir), 0.), 40.) * 1.4;
        c += uHi * pow(smoothstep(.86, 1., vH), 2.) * 3.;

        float pulse = .86 + .14 * sin(uTime * 1.1 + vSeed * 6.2831);
        c *= uPower * vPow * pulse;
        gl_FragColor = vec4(applyFog(c, vWorld, .5), 1.);
      }`,
  });
}

/* ---------- 클러스터 ---------- */
const UP = new THREE.Vector3(0, 1, 0);
/**
 * 크리스탈 여러 개를 한 지오메트리로. items: [{ pos, dir, len, rad, tip }]
 */
export function crystalCluster(rand, items) {
  const geos = items.map((it) => {
    const g = prismGeometry(rand, { sides: 6, len: it.len, rad: it.rad, tip: it.tip ?? it.rad * 2.2, bury: 0.2, jitter: it.jitter ?? 0.1, taper: it.taper ?? 0.95 });
    const n = g.attributes.position.count;
    g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(n).fill(rand()), 1));
    g.setAttribute('aPow', new THREE.BufferAttribute(new Float32Array(n).fill(it.pow ?? 1), 1));
    const q = new THREE.Quaternion().setFromUnitVectors(UP, it.dir.clone().normalize());
    g.applyMatrix4(new THREE.Matrix4().compose(it.pos, q, new THREE.Vector3(1, 1, 1)));
    return g;
  });
  return mergeGeometries(geos, false);
}

/** 한 점에서 바깥으로 퍼지는 크리스탈 무리 */
export function burst(rand, { center, count, minLen, maxLen, rad, spread = 0.6, down = false, ring = 0, pow = 1 }) {
  const items = [];
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    const tilt = spread * (0.25 + 0.75 * rand());
    const dir = new THREE.Vector3(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt));
    if (down) dir.y *= -1;
    const len = minLen + (maxLen - minLen) * Math.pow(rand(), 1.6);
    const off = ring * (0.4 + 0.6 * rand());
    const pos = center.clone().add(new THREE.Vector3(Math.cos(a) * off, 0, Math.sin(a) * off));
    items.push({ pos, dir, len, rad: rad * (0.5 + 0.5 * len / maxLen), pow });
  }
  return items;
}

/* ---------- 빛줄기: 크리스탈에서 뻗어 나가는 가산 혼합 띠 (축 고정 빌보드) ---------- */
export function godRays(rand, { origin, count = 14, length = [120, 260], width = [6, 16], strength = 0.18 }) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const aRay = new Float32Array(count * 4), aW = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rand() * 0.5;
    const el = -0.15 + rand() * 0.75;
    aRay.set([Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el), length[0] + rand() * (length[1] - length[0])], i * 4);
    aW.set([width[0] + rand() * (width[1] - width[0]), rand() * 10], i * 2);
  }
  quad.setAttribute('aRay', new THREE.InstancedBufferAttribute(aRay, 4));
  quad.setAttribute('aW', new THREE.InstancedBufferAttribute(aW, 2));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { ...SHARED, uOrigin: { value: origin.clone() }, uColor: { value: C(CR.glow) }, uStrength: { value: strength } },
    vertexShader: /* glsl */`
      attribute vec4 aRay; attribute vec2 aW;
      uniform vec3 uOrigin; uniform float uTime;
      varying vec2 vUv; varying float vSeed; varying float vNear;
      void main() {
        vec3 axis = normalize(aRay.xyz);
        float y = position.y + .5;
        vec3 mid = uOrigin + axis * aRay.w * .5;
        // 가까이서는 얇은 막대로 보이므로 사라지게 (멀리서 보는 대기감 전용)
        vNear = smoothstep(220., 480., distance(cameraPosition, uOrigin));
        vec3 side = normalize(cross(axis, normalize(cameraPosition - mid)));
        float w = aW.x * mix(.25, 1.8, y);
        vec3 p = uOrigin + axis * aRay.w * y + side * position.x * w;
        vUv = vec2(position.x + .5, y); vSeed = aW.y;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uStrength, uTime;
      varying vec2 vUv; varying float vSeed; varying float vNear;
      void main() {
        if (vNear < .01) discard;
        float edge = 1. - abs(vUv.x - .5) * 2.;
        float a = pow(edge, 2.) * pow(1. - vUv.y, 1.8) * smoothstep(0., .08, vUv.y);
        a *= (.6 + .4 * sin(uTime * .35 + vSeed)) * vNear;
        gl_FragColor = vec4(uColor * a * uStrength, 1.);
      }`,
  });
  const mesh = new THREE.InstancedMesh(quad, mat, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
}

/* ---------- 떠오르는 빛 입자 ---------- */
export function motes(rand, { sources, perSource = 40, height = 80, radius = 30, size = 0.9, fall = false }) {
  const count = sources.length * perSource;
  const quad = new THREE.PlaneGeometry(1, 1);
  const aM = new Float32Array(count * 4), aO = new Float32Array(count * 3);
  for (let s = 0; s < sources.length; s++) {
    const src = sources[s];
    for (let i = 0; i < perSource; i++) {
      const k = s * perSource + i;
      const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * (src.radius ?? radius);
      aO.set([src.pos.x + Math.cos(a) * r, src.pos.y, src.pos.z + Math.sin(a) * r], k * 3);
      aM.set([rand(), 0.02 + rand() * 0.04, (src.height ?? height) * (0.5 + rand() * 0.5), size * (0.5 + rand())], k * 4);
    }
  }
  quad.setAttribute('aM', new THREE.InstancedBufferAttribute(aM, 4));
  quad.setAttribute('aO', new THREE.InstancedBufferAttribute(aO, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    defines: fall ? { FALL: '' } : {},
    uniforms: { ...SHARED, uColor: { value: C(CR.hi) }, uPink: { value: C(CR.glow) } },
    vertexShader: /* glsl */`
      attribute vec4 aM; attribute vec3 aO;
      uniform float uTime;
      varying vec2 vUv; varying float vA;
      void main() {
        #ifdef FALL
          // 절벽에서 떨어지는 가는 빛: 가속하며 내려가고 옆으로 조금 흩어짐
          float life = fract(aM.x + uTime * aM.y * 2.5);
          vec3 p = aO + vec3(sin(aM.x * 40.) * life * 4., -life * life * aM.z, cos(aM.x * 30.) * life * 4.);
        #else
          float life = fract(aM.x + uTime * aM.y);
          vec3 p = aO + vec3(sin(uTime * .4 + aM.x * 40.) * 3., life * aM.z, cos(uTime * .3 + aM.x * 30.) * 3.);
        #endif
        vA = smoothstep(0., .15, life) * (1. - smoothstep(.6, 1., life));
        vec4 mv = viewMatrix * vec4(p, 1.);
        mv.xy += position.xy * aM.w;
        vUv = uv;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor, uPink;
      varying vec2 vUv; varying float vA;
      void main() {
        float r = length(vUv - .5) * 2.;
        float a = exp(-r * r * 5.) * vA;
        gl_FragColor = vec4(mix(uPink, uColor, .5) * a * 2.2, 1.);
      }`,
  });
  const mesh = new THREE.InstancedMesh(quad, mat, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return mesh;
}

/* ---------- 작은 등불: 폐허·계단의 사람 크기 불빛 (스케일 단서) ---------- */
export function lamps(rand, points, { size = 1.6, strength = 1.6 } = {}) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const aL = new Float32Array(points.length * 4);
  points.forEach((p, i) => aL.set([p.x, p.y, p.z, rand()], i * 4));
  quad.setAttribute('aL', new THREE.InstancedBufferAttribute(aL, 4));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { ...SHARED, uColor: { value: C(CR.hi) }, uSize: { value: size }, uStrength: { value: strength } },
    vertexShader: /* glsl */`
      attribute vec4 aL;
      uniform float uTime, uSize;
      varying vec2 vUv; varying float vF;
      void main() {
        vec4 mv = viewMatrix * vec4(aL.xyz, 1.);
        // 멀리서도 1~2px 아래로 사라지지 않게 최소 화면 크기 보장
        float s = max(uSize, -mv.z * .0034);
        mv.xy += position.xy * s * 2.;
        vUv = uv;
        vF = .8 + .2 * sin(uTime * (2. + aL.w * 3.) + aL.w * 40.);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uStrength;
      varying vec2 vUv; varying float vF;
      void main() {
        float r = length(vUv - .5) * 2.;
        float a = exp(-r * r * 9.) + exp(-r * 4.) * .15;
        gl_FragColor = vec4(uColor * a * vF * uStrength, 1.);
      }`,
  });
  const mesh = new THREE.InstancedMesh(quad, mat, points.length);
  mesh.frustumCulled = false;
  mesh.renderOrder = 6;
  return mesh;
}

/* ---------- 후광: 크리스탈 주변 공기가 빛나는 느낌 ---------- */
export function halo({ pos, size, strength = 0.25, color = CR.body, round = false }) {
  const stretch = round ? 1 : 1.5;  // 기본은 세로로 긴 빛, round면 둥근 빛
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: C(color) }, uStrength: { value: strength }, uStretch: { value: 1 / stretch } },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(0., 0., 0., 1.);
        mv.xy += position.xy;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uColor; uniform float uStrength, uStretch;
      varying vec2 vUv;
      void main() {
        vec2 q = (vUv - .5) * 2.;
        q.y *= uStretch;
        float r = length(q);
        float a = exp(-r * r * 3.5) * .7 + exp(-r * 9.) * .5;
        gl_FragColor = vec4(uColor * a * uStrength, 1.);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size * stretch), mat);
  mesh.position.copy(pos);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}
