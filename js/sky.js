// 하늘: 그라디언트 + 성운 띠 + 셰이더 별 + 달. 밝은 별은 InstancedMesh 빌보드로 따로 얹어 반짝이게 합니다.
import * as THREE from 'three';
import { PALETTE } from './theme.js';
import { SHARED, NOISE, ATMOSPHERE } from './glsl.js';
import { rng } from './utils.js';

const R = 4000;

export function createSky(scene, { brightStars = 260 } = {}) {
  const group = new THREE.Group();
  group.name = 'sky';

  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(R, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        ...SHARED,
        uNebula: { value: new THREE.Color(PALETTE.sky.nebula) },
        uNebula2: { value: new THREE.Color(PALETTE.sky.nebula2) },
        uStar: { value: new THREE.Color(PALETTE.sky.star) },
        uMoonDisc: { value: new THREE.Color(PALETTE.moon.disc) },
        uBand: { value: new THREE.Vector3(0.8, 0.28, 0.32).normalize() },
      },
      vertexShader: /* glsl */`
        varying vec3 vDir;
        void main() {
          vDir = position;
          vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.);
          gl_Position = p.xyww; // 항상 가장 먼 깊이
        }`,
      fragmentShader: /* glsl */`
        ${NOISE}
        ${ATMOSPHERE}
        uniform vec3 uNebula, uNebula2, uStar, uMoonDisc, uBand;
        varying vec3 vDir;

        float stars(vec3 d, float scale, float density) {
          vec3 p = d * scale;
          vec3 cell = floor(p);
          float h = hash13(cell);
          if (h < density) return 0.;
          vec3 c = cell + .5 + (vec3(hash13(cell + 7.1), hash13(cell + 3.7), hash13(cell + 1.3)) - .5) * .7;
          float dist = length(p - c);
          float tw = .65 + .35 * sin(uTime * (1. + h * 3.) + h * 40.);
          return exp(-dist * dist * 90.) * (h - density) / (1. - density) * tw;
        }

        void main() {
          vec3 d = normalize(vDir);
          vec3 c = skyGradient(d);
          float up = smoothstep(.0, .25, d.y);

          // 성운: 기울어진 띠 안에서만, 먼지 줄무늬로 깎아냄
          float bd = dot(d, uBand); // 음수가 될 수 있음: pow(음수)는 D3D에서 NaN → 제곱은 곱셈으로
          float band = exp(-bd * bd * 7.);
          float n1 = fbm3(d * 2.4 + vec3(0., 0., uTime * .002));
          float n2 = fbm3(d * 7.0 + 11.);
          float neb = smoothstep(.38, .8, n1) * band;
          float dust = smoothstep(.42, .68, n2);
          c += mix(uNebula, uNebula2, smoothstep(.3, .7, n2)) * neb * (1. - dust * .8) * .9 * up;
          c += uNebula * band * .08 * up;

          // 별: 세 크기 층, 성운 띠 안에 더 많이. 지평선 가까이는 대기에 묻힘
          float dens = mix(.975, .94, band);
          float s = stars(d, 300., dens) * .9 + stars(d, 620., dens + .01) * .55 + stars(d, 150., .99) * 1.3;
          s *= (.5 + neb * 1.2) * smoothstep(.02, .3, d.y);
          c += uStar * s;

          // 달: 작고 차가운 흰 원반 + 부드러운 헤일로 (표면 음영은 아주 약하게)
          float m = dot(d, uMoonDir);
          float disc = smoothstep(.999955, .999972, m);
          float shade = .94 + .06 * fbm3(d * 2600.);
          c += uMoonDisc * (pow(max(m, 0.), 9000.) * .18 + pow(max(m, 0.), 1400.) * .06);
          c = mix(c, uMoonDisc * .98 * shade, disc);

          gl_FragColor = vec4(c, 1.);
        }`,
    }),
  );
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  group.add(dome);

  // 밝은 별: 하늘 위쪽에 빌보드 쿼드 인스턴스
  const rand = rng(7);
  const quad = new THREE.PlaneGeometry(1, 1);
  const starMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { ...SHARED, uStar: { value: new THREE.Color(PALETTE.sky.star) }, uPink: { value: new THREE.Color(PALETTE.crystal.hi) } },
    vertexShader: /* glsl */`
      attribute vec3 aStar; // 크기, 밝기, 위상
      uniform float uTime;
      varying vec2 vUv; varying float vB;
      void main() {
        vUv = uv;
        vec4 c = modelViewMatrix * instanceMatrix * vec4(0., 0., 0., 1.);
        c.xy += position.xy * aStar.x * (-c.z) * .0012; // 화면상 크기를 거리와 무관하게
        vB = aStar.y * (.6 + .4 * sin(uTime * (.7 + aStar.z) + aStar.z * 30.));
        gl_Position = projectionMatrix * c;
        gl_Position.z = gl_Position.w * .99999;
      }`,
    fragmentShader: /* glsl */`
      uniform vec3 uStar, uPink;
      varying vec2 vUv; varying float vB;
      void main() {
        vec2 p = vUv - .5;
        float r = length(p);
        float core = exp(-r * r * 160.);
        float rays = exp(-abs(p.x) * 60.) * exp(-abs(p.y) * 8.) + exp(-abs(p.y) * 60.) * exp(-abs(p.x) * 8.);
        float a = core + rays * .18;
        gl_FragColor = vec4(mix(uStar, uPink, .15) * a * vB, 1.);
      }`,
  });
  const stars = new THREE.InstancedMesh(quad, starMat, brightStars);
  const aStar = new Float32Array(brightStars * 3);
  const m = new THREE.Matrix4();
  for (let i = 0; i < brightStars; i++) {
    // 위쪽 반구에 몰리게
    const y = Math.pow(rand(), 0.7) * 0.92 + 0.06;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    m.makeTranslation(Math.cos(a) * r * R * 0.9, y * R * 0.9, Math.sin(a) * r * R * 0.9);
    stars.setMatrixAt(i, m);
    const big = rand() > 0.93;
    aStar[i * 3] = big ? 5 + rand() * 4 : 2 + rand() * 2.2;
    aStar[i * 3 + 1] = big ? 1.1 + rand() * 0.6 : 0.35 + rand() * 0.45;
    aStar[i * 3 + 2] = rand() * 3;
  }
  quad.setAttribute('aStar', new THREE.InstancedBufferAttribute(aStar, 3));
  stars.frustumCulled = false;
  stars.renderOrder = -9;
  group.add(stars);

  scene.add(group);
  return {
    group,
    update(camera) { group.position.copy(camera.position); },
  };
}
