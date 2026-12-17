// 모든 셰이더가 공유하는 uniform과 GLSL 조각.
// 안개 색은 "그 방향의 하늘색"을 그대로 써서, 멀리 있는 섬이 하늘에 녹아들게 합니다.
import * as THREE from 'three';
import { PALETTE, WORLD } from './theme.js';

export const MAX_LIGHTS = 16;

const col = (hex) => new THREE.Color(hex);

export const SHARED = {
  uTime: { value: 0 },
  uSkyTop: { value: col(PALETTE.sky.top) },
  uSkyMid: { value: col(PALETTE.sky.mid) },
  uSkyHorizon: { value: col(PALETTE.sky.horizon) },
  uSkyGlow: { value: col(PALETTE.sky.glow) },
  uSkyBelow: { value: col(PALETTE.sky.below) },
  uMoonDir: { value: new THREE.Vector3(...WORLD.moonDir).normalize() },
  uMoonColor: { value: col(PALETTE.moon.color) },
  uFogDensity: { value: WORLD.fogDensity },
  uCloudY: { value: WORLD.cloudY },
  uFogLow: { value: col(PALETTE.cloud.mid) },
  uLightPos: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector3()) },
  uLightCol: { value: Array.from({ length: MAX_LIGHTS }, () => new THREE.Vector3()) },
  uLightRange: { value: new Array(MAX_LIGHTS).fill(1) },
  uLightCount: { value: 0 },
};

/** 크리스탈 광원 등록. 반환된 핸들로 밝기를 바꿉니다 (방문 시 점등). */
export function addCrystalLight(pos, hex, intensity, range) {
  const i = SHARED.uLightCount.value++;
  if (i >= MAX_LIGHTS) throw new Error('MAX_LIGHTS 초과');
  SHARED.uLightPos.value[i].copy(pos);
  SHARED.uLightRange.value[i] = range;
  const c = col(hex);
  const handle = {
    index: i,
    set(k) { SHARED.uLightCol.value[i].set(c.r * k, c.g * k, c.b * k); },
  };
  handle.set(intensity);
  return handle;
}

export const NOISE = /* glsl */`
// 화면 미분으로 만든 각진 법선. 면적이 0인 픽셀에서도 NaN이 나지 않게 (NaN은 블룸이 화면 전체로 번짐)
vec3 flatNormal(vec3 wp, vec3 v) {
  vec3 c = cross(dFdx(wp), dFdy(wp));
  float l = length(c);
  return l > 1e-12 ? c / l : v;
}
float hash13(vec3 p) { p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm3(vec3 p) {
  float a = .5, s = 0.;
  for (int i = 0; i < 5; i++) { s += a * noise3(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= .5; }
  return s;
}
`;

export const ATMOSPHERE = /* glsl */`
uniform float uTime;
uniform vec3 uSkyTop, uSkyMid, uSkyHorizon, uSkyGlow, uSkyBelow;
uniform vec3 uMoonDir, uMoonColor, uFogLow;
uniform float uFogDensity, uCloudY;

vec3 skyGradient(vec3 d) {
  // 지평선 아래는 지평선 색을 그대로 이어 씀 (구름바다 끝과 하늘 사이에 띠가 생기지 않게)
  float h = max(d.y, 0.);
  vec3 c = mix(uSkyHorizon, uSkyMid, smoothstep(0., .3, h));
  c = mix(c, uSkyTop, smoothstep(.24, .85, h));
  c += uSkyGlow * (exp(-h * 38.) * .55 + exp(-h * h * 1600.) * .35);
  float m = max(dot(d, uMoonDir), 0.);
  c += uMoonColor * (pow(m, 14.) * .05 + pow(m, 220.) * .14);
  return c;
}

// 거리 안개(하늘색) + 높이 안개(구름층 아래는 구름 속으로 사라짐)
vec3 applyFog(vec3 c, vec3 wp, float strength) {
  vec3 d = wp - cameraPosition;
  float dist = length(d);
  d /= dist;
  // 지수 2.4: 프로젝트 섬이 있는 중간 거리(~1000)는 약하게, 배경 섬이 있는 먼 곳(2000+)에서만 짙게
  float f = (1. - exp(-pow(dist * uFogDensity, 2.4))) * strength;
  vec3 fc = skyGradient(normalize(vec3(d.x, max(d.y, -.02) * .7, d.z)));
  c = mix(c, fc, f);
  float hf = smoothstep(uCloudY + 28., uCloudY - 30., wp.y);
  return mix(c, uFogLow, hf);
}
`;

export const LIGHTS = /* glsl */`
#define MAX_LIGHTS ${MAX_LIGHTS}
uniform vec3 uLightPos[MAX_LIGHTS];
uniform vec3 uLightCol[MAX_LIGHTS];
uniform float uLightRange[MAX_LIGHTS];
uniform int uLightCount;

// 크리스탈 광원: 확산광 + 크리스탈 쪽 가장자리에만 붙는 핑크 림
vec3 crystalLight(vec3 base, vec3 wp, vec3 n, vec3 v, float rim) {
  vec3 acc = vec3(0.);
  for (int i = 0; i < MAX_LIGHTS; i++) {
    if (i >= uLightCount) break;
    vec3 L = uLightPos[i] - wp;
    float d = length(L);
    L /= d;
    float r = uLightRange[i];
    float att = 1. / (1. + d * d / (r * r));
    att *= 1. - smoothstep(r * 2.5, r * 4., d);
    float ndl = dot(n, L);
    acc += base * uLightCol[i] * (max(ndl, 0.) * .85 + .15) * att * 1.4;
    acc += uLightCol[i] * rim * smoothstep(-.1, .6, ndl) * att * .5;
    // 반사광: 바위 색과 무관하게 크리스탈 쪽 면만 은은한 핑크 (크리스탈이 광원으로 느껴지게)
    acc += uLightCol[i] * att * att * max(ndl, 0.) * .018;
  }
  return acc;
}
`;
