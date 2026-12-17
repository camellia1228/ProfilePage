// 구름층: 높이가 다른 평면 3겹 (위: 성긴 구름 조각, 아래: 불투명한 구름바다).
// 크리스탈 광원이 구름을 핑크로 물들이고, 멀어질수록 지평선 색에 녹습니다.
import * as THREE from 'three';
import { PALETTE, WORLD } from './theme.js';
import { SHARED, NOISE, ATMOSPHERE, LIGHTS } from './glsl.js';

const LAYERS = [
  { y: -22, layer: 1.0 }, // 맨 아래, 불투명
  { y: -9, layer: 0.5 },
  { y: 4, layer: 0.0 },   // 맨 위, 성김
];

export function createClouds(scene, { detail = 1 } = {}) {
  const geo = new THREE.PlaneGeometry(12000, 12000, 1, 1).rotateX(-Math.PI / 2);
  const mats = [];

  LAYERS.forEach(({ y, layer }, i) => {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: layer === 1,
      defines: layer === 1 && detail > 0 ? { RELIEF: '' } : {},
      uniforms: {
        ...SHARED,
        uLayer: { value: layer },
        uDetail: { value: detail },
        uDark: { value: new THREE.Color(PALETTE.cloud.dark) },
        uMid: { value: new THREE.Color(PALETTE.cloud.mid) },
        uLit: { value: new THREE.Color(PALETTE.cloud.lit) },
      },
      vertexShader: /* glsl */`
        varying vec3 vWorld;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.);
          vWorld = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */`
        ${NOISE}
        ${ATMOSPHERE}
        ${LIGHTS}
        uniform float uLayer, uDetail;
        uniform vec3 uDark, uMid, uLit;
        varying vec3 vWorld;

        float fbm4(vec3 p) {
          float a = .5, s = 0.;
          for (int i = 0; i < 4; i++) { s += a * noise3(p); p = p * 2.07 + vec3(1.7, 9.2, 3.1); a *= .5; }
          return s;
        }
        vec2 hash22(vec2 p) {
          vec3 a = fract(vec3(p.xyx) * vec3(.1031, .103, .0973));
          a += dot(a, a.yzx + 33.33);
          return fract((a.xx + a.yz) * a.zy);
        }
        // 셀룰러 노이즈 → 반구 단면: 둥근 구름 덩어리 하나하나
        float puffs(vec2 p, float t) {
          vec2 i = floor(p), f = fract(p);
          float d = 9.;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec2 g = vec2(x, y);
            vec2 o = hash22(i + g);
            o = .5 + .38 * sin(t + 6.2831 * o);
            vec2 r = g + o - f;
            float k = dot(r, r);
            float hh = clamp(.5 + .5 * (k - d) / .35, 0., 1.);
            d = mix(k, d, hh) - .35 * hh * (1. - hh); // smooth-min: 덩어리 경계를 둥글게
          }
          return sqrt(max(0., 1. - max(d, 0.) * 1.1));
        }
        float field(vec2 p, float t) {
          vec2 w = vec2(noise3(vec3(p * .3, t + uLayer)), noise3(vec3(p * .3 + 5.2, t - uLayer))) - .5;
          p += w * 1.2 + vec2(t * .6, t * .2);
          float cover = fbm4(vec3(p * .22, uLayer * 3.1));
          float c = puffs(p, t * 3.) * .55 + puffs(p * 2.3 + 4.1, t * 4.) * .3 + puffs(p * 5.3 + 9.7, t * 5.) * .15;
          return c * smoothstep(.3, .62, cover);
        }

        void main() {
          float dist = length(vWorld - cameraPosition);
          vec2 p = vWorld.xz * .006;
          float t = uTime * .01;
          float n = field(p, t);
          // 멀리서는 세부를 평균값으로 (지평선 모아레 방지)
          float far = smoothstep(1200., 3600., dist);

          float thr = mix(.30, .5, 1. - uLayer);
          float dens = smoothstep(thr, thr + .2, mix(n, .35, far * .7));

          vec3 c;
          #ifdef RELIEF
            // 높이장 기울기로 만든 가짜 법선 → 달빛 쪽 볼륨과 골짜기 그늘
            float e = .03;
            float nx = field(p + vec2(e, 0.), t), nz = field(p + vec2(0., e), t);
            vec3 nrm = normalize(vec3((n - nx) * 9., 1., (n - nz) * 9.));
            float lit = clamp(dot(nrm, normalize(vec3(uMoonDir.x, .5, uMoonDir.z))), 0., 1.);
            float body = smoothstep(.05, .6, n);
            c = mix(uDark, uMid * 1.2, body);
            c += uLit * pow(lit, 2.5) * (.15 + body) * .8 * (1. - far * .7);
            c *= mix(.45, 1., smoothstep(.02, .35, n)); // 덩어리 사이 그늘
            dens = 1.;
          #else
            c = mix(uDark, uMid, dens) + uLit * pow(dens, 3.) * .22;
          #endif

          // 크리스탈 빛이 구름에 번짐 (수평 거리 기준으로 넓게)
          for (int i = 0; i < MAX_LIGHTS; i++) {
            if (i >= uLightCount) break;
            vec3 d = uLightPos[i] - vWorld;
            float r = uLightRange[i];
            float att = 1. / (1. + dot(d.xz, d.xz) / (r * r) + d.y * d.y / (r * r * 3.));
            att *= att;
            c += uLightCol[i] * att * (.12 + .3 * dens);
          }

          float a = uLayer > .99 ? 1. : dens * mix(.55, .8, uLayer);
          float f = 1. - exp(-pow(dist * uFogDensity * 1.25, 1.6));
          vec3 dir = normalize(vWorld - cameraPosition);
          c = mix(c, skyGradient(normalize(vec3(dir.x, .002, dir.z))), f);
          gl_FragColor = vec4(c, a);
        }`,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = WORLD.cloudY + y;
    mesh.renderOrder = -5 + i;
    mesh.frustumCulled = false;
    scene.add(mesh);
    mats.push(mat);
  });

  return {};
}

/* ---------- 덩어리 구름: 구형 임포스터를 쌓은 무리 ---------- */
/**
 * clusters: [{ x, z, size, y? }] — 무리 하나에 공 5~9개, 바닥은 납작하게
 */
export function createCloudBanks(scene, clusters, rand) {
  const balls = [];
  for (const c of clusters) {
    const n = 5 + Math.floor(rand() * 5);
    const base = WORLD.cloudY + (c.y ?? 0);
    for (let i = 0; i < n; i++) {
      const t = (i / (n - 1)) * 2 - 1;                       // 무리 안에서 왼쪽 → 오른쪽
      const R = c.size * (0.32 + 0.4 * (1 - t * t) * (0.6 + rand() * 0.6)); // 가운데가 크고 높음
      const ang = c.dir ?? 0;
      const along = t * c.size * 1.25, across = (rand() - 0.5) * c.size * 0.7;
      balls.push([
        c.x + Math.cos(ang) * along - Math.sin(ang) * across,
        base + R * (0.15 + rand() * 0.35),
        c.z + Math.sin(ang) * along + Math.cos(ang) * across,
        R, rand(),
      ]);
    }
  }
  const count = balls.length;
  const quad = new THREE.PlaneGeometry(1, 1);
  const aP = new Float32Array(count * 4), aS = new Float32Array(count);
  const attrP = new THREE.InstancedBufferAttribute(aP, 4).setUsage(THREE.DynamicDrawUsage);
  const attrS = new THREE.InstancedBufferAttribute(aS, 1).setUsage(THREE.DynamicDrawUsage);
  quad.setAttribute('aP', attrP);
  quad.setAttribute('aS', attrS);

  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      ...SHARED,
      uDark: { value: new THREE.Color(PALETTE.cloud.dark) },
      uMid: { value: new THREE.Color(PALETTE.cloud.mid) },
      uLit: { value: new THREE.Color(PALETTE.cloud.lit) },
    },
    vertexShader: /* glsl */`
      attribute vec4 aP; attribute float aS;
      uniform float uTime;
      varying vec2 vQ; varying float vSeed; varying vec3 vC; varying float vR;
      varying vec3 vRight; varying vec3 vUp; varying vec3 vFwd;
      void main() {
        vec3 c = aP.xyz + vec3(sin(uTime * .015 + aS * 20.) * 6., 0., cos(uTime * .012 + aS * 9.) * 4.);
        vec3 fwd = normalize(cameraPosition - c);
        vec3 right = normalize(cross(vec3(0., 1., 0.), fwd));
        vec3 up = cross(fwd, right);
        vQ = position.xy * 2.3;                    // 공 반지름 단위 좌표 (-1.15 ~ 1.15)
        vec3 p = c + (right * vQ.x + up * vQ.y) * aP.w;
        vSeed = aS; vC = c; vR = aP.w; vRight = right; vUp = up; vFwd = fwd;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */`
      ${NOISE}
      ${ATMOSPHERE}
      ${LIGHTS}
      uniform vec3 uDark, uMid, uLit;
      varying vec2 vQ; varying float vSeed; varying vec3 vC; varying float vR;
      varying vec3 vRight; varying vec3 vUp; varying vec3 vFwd;
      void main() {
        float r2 = dot(vQ, vQ);
        float n = fbm3(vec3(vQ * 1.7 + vSeed * 13., vSeed * 7. + uTime * .015));
        float edge = 1. - r2 + (n - .5) * .7;
        float a = smoothstep(0., .4, edge);
        if (a < .004) discard;
        // 가짜 구면 법선 → 월드
        vec3 nv = normalize(vec3(vQ, sqrt(max(1. - r2, 0.)) + .25));
        vec3 N = normalize(vRight * nv.x + vUp * nv.y + vFwd * nv.z);
        vec3 wp = vC + N * vR;
        // 바닥은 납작하게: 구름바다 높이 아래는 사라짐
        a *= smoothstep(uCloudY - 6., uCloudY + vR * .3, wp.y);

        float up = N.y * .5 + .5;
        vec3 c = mix(uDark, uMid * 1.3, up);
        float md = dot(N, uMoonDir);
        c += uLit * pow(max(md * .5 + .5, 0.), 3.) * .55;
        // 역광 은테: 달을 등진 가장자리
        float rim = pow(1. - nv.z, 3.);
        c += uLit * rim * smoothstep(.1, .9, dot(-vFwd, uMoonDir)) * .5;
        // 크리스탈 쪽을 향한 면만 핑크로 물듦
        for (int i = 0; i < MAX_LIGHTS; i++) {
          if (i >= uLightCount) break;
          vec3 L = uLightPos[i] - wp;
          float d = length(L);
          float rr = uLightRange[i] * 1.2;
          float att = 1. / (1. + d * d / (rr * rr));
          c += uLightCol[i] * att * att * max(dot(N, L / d), 0.) * .28;
        }
        // 안쪽 그늘 (공 사이 골)
        c *= .7 + .3 * smoothstep(-.2, .6, edge);
        // 거리 안개 (높이 안개는 쓰지 않음: 구름 자체가 구름층이므로)
        vec3 dv = wp - cameraPosition;
        float dist = length(dv);
        float f = 1. - exp(-pow(dist * uFogDensity * .7, 1.5)); // 멀리 있는 무리도 덩어리로 읽히게 안개를 덜
        c = mix(c, skyGradient(normalize(vec3(dv.x, max(dv.y, 0.) * .5, dv.z))), f);
        gl_FragColor = vec4(c, a * .96);
      }`,
  });

  const mesh = new THREE.InstancedMesh(quad, mat, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  scene.add(mesh);

  // 먼 것부터 그리도록 카메라가 움직일 때만 다시 정렬
  const order = balls.map((_, i) => i);
  const last = new THREE.Vector3(Infinity, 0, 0);
  function sort(cam) {
    if (last.distanceToSquared(cam) < 25) return;
    last.copy(cam);
    const d = balls.map((b) => (b[0] - cam.x) ** 2 + (b[1] - cam.y) ** 2 + (b[2] - cam.z) ** 2);
    order.sort((i, j) => d[j] - d[i]);
    order.forEach((k, i) => { aP.set(balls[k].slice(0, 4), i * 4); aS[i] = balls[k][4]; });
    attrP.needsUpdate = true;
    attrS.needsUpdate = true;
  }
  return { mesh, update: (camera) => sort(camera.position) };
}

/* ---------- 굴뚝 연기: 천천히 솟으며 퍼지고 옅어지는 차가운 회색 (InstancedMesh 1회) ---------- */
export function smoke(rand, origin, { count = 18, height = 60, size = 7 } = {}) {
  const quad = new THREE.PlaneGeometry(1, 1);
  const aS = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) aS.set([i / count, rand()], i * 2);
  quad.setAttribute('aS', new THREE.InstancedBufferAttribute(aS, 2));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { ...SHARED, uOrigin: { value: origin.clone() }, uH: { value: height }, uSize: { value: size }, uCol: { value: new THREE.Color(PALETTE.cloud.lit) } },
    vertexShader: /* glsl */`
      attribute vec2 aS;
      uniform float uTime, uH, uSize; uniform vec3 uOrigin;
      varying vec2 vUv; varying float vLife; varying float vSeed;
      void main() {
        float life = fract(aS.x + uTime * .045);
        // 위로 솟으며 바람에 한쪽으로 흘러감
        vec3 c = uOrigin + vec3(life * life * 22. + sin(uTime * .3 + aS.y * 9.) * 2., life * uH, life * 6. * (aS.y - .5));
        float s = uSize * (.5 + life * 2.2);
        vec4 mv = viewMatrix * vec4(c, 1.);
        mv.xy += position.xy * s;
        vUv = uv; vLife = life; vSeed = aS.y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */`
      ${NOISE}
      uniform vec3 uCol; uniform float uTime;
      varying vec2 vUv; varying float vLife; varying float vSeed;
      void main() {
        vec2 q = vUv - .5;
        float n = noise3(vec3(vUv * 3. + vSeed * 10., uTime * .1));
        float a = smoothstep(.5, .1, length(q) + (n - .5) * .25);
        a *= smoothstep(0., .12, vLife) * (1. - vLife) * .32;
        gl_FragColor = vec4(uCol * (.45 + .3 * n), a);
      }`,
  });
  const mesh = new THREE.InstancedMesh(quad, mat, count);
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

/* ---------- 안개 폭포: 고원 가장자리에서 흘러내려 구름 속으로 ---------- */
export function mistFall({ top, bottom, width = 8, spread = 3.5 }) {
  const geo = new THREE.PlaneGeometry(1, 1, 1, 24);
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: {
      ...SHARED,
      uTop: { value: top.clone() }, uBottom: { value: bottom },
      uWidth: { value: width }, uSpread: { value: spread },
      uMist: { value: new THREE.Color(PALETTE.cloud.lit) },
    },
    vertexShader: /* glsl */`
      uniform vec3 uTop; uniform float uBottom, uWidth, uSpread;
      varying vec2 vUv; varying vec3 vWorld;
      void main() {
        float y = position.y + .5;                  // 1 = 위, 0 = 아래
        float h = uTop.y - uBottom;
        vec3 c = vec3(uTop.x, mix(uBottom, uTop.y, y), uTop.z);
        // 수직축 빌보드
        vec3 toCam = cameraPosition - c; toCam.y = 0.; toCam = normalize(toCam);
        vec3 right = vec3(toCam.z, 0., -toCam.x);
        float w = uWidth * mix(uSpread, 1., pow(y, .6));
        vec3 p = c + right * position.x * w;
        vUv = vec2(position.x + .5, y); vWorld = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: /* glsl */`
      ${NOISE}
      ${ATMOSPHERE}
      ${LIGHTS}
      uniform vec3 uMist;
      varying vec2 vUv; varying vec3 vWorld;
      void main() {
        float x = vUv.x - .5;
        // 아래로 흐르는 가는 물줄기 결
        float s = noise3(vec3(x * 14., vUv.y * 9. + uTime * .9, 1.)) * .6 + noise3(vec3(x * 32., vUv.y * 22. + uTime * 1.6, 4.)) * .4;
        float core = exp(-x * x * 18.);
        float a = core * (.35 + .65 * s);
        a *= smoothstep(1., .9, vUv.y) * smoothstep(0., .45, vUv.y);  // 위·아래 페이드
        a *= mix(.25, .7, vUv.y);                                       // 아래로 갈수록 흩어짐
        vec3 c = uMist * (.55 + .5 * s);
        vec3 vv = normalize(cameraPosition - vWorld);
        c += crystalLight(uMist * .3, vWorld, vv, vv, 0.) * .6;
        c = applyFog(c, vWorld + vec3(0., 30., 0.), 1.);
        gl_FragColor = vec4(c, a);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  return mesh;
}
