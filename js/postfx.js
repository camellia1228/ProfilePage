// 후처리: Render → Bloom(크리스탈의 HDR 값만 임계값을 넘음) → Output(ACES 톤매핑 + sRGB) → 마무리(FXAA·비네트·그레인)
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { RENDER } from './theme.js';

// 루프 없는 경량 FXAA(대각선 4탭 + 방향 2탭) + 비네트 + 필름 그레인을 한 패스에
const FinishShader = {
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uAspect: { value: 1 }, uTexel: { value: new THREE.Vector2() }, uAA: { value: 1 } },
  vertexShader: /* glsl */`
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: /* glsl */`
    uniform sampler2D tDiffuse; uniform float uTime, uAspect, uAA; uniform vec2 uTexel;
    varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    float luma(vec3 c) { return dot(c, vec3(.299, .587, .114)); }
    vec3 fxaa(vec2 uv) {
      vec3 m = texture2D(tDiffuse, uv).rgb;
      float lNW = luma(texture2D(tDiffuse, uv + vec2(-1., -1.) * uTexel).rgb);
      float lNE = luma(texture2D(tDiffuse, uv + vec2( 1., -1.) * uTexel).rgb);
      float lSW = luma(texture2D(tDiffuse, uv + vec2(-1.,  1.) * uTexel).rgb);
      float lSE = luma(texture2D(tDiffuse, uv + vec2( 1.,  1.) * uTexel).rgb);
      float lM = luma(m);
      float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
      float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
      vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
      float red = max((lNW + lNE + lSW + lSE) * .03125, 1. / 128.);
      dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -8., 8.) * uTexel;
      vec3 a = .5 * (texture2D(tDiffuse, uv - dir / 6.).rgb + texture2D(tDiffuse, uv + dir / 6.).rgb);
      vec3 b = a * .5 + .25 * (texture2D(tDiffuse, uv - dir * .5).rgb + texture2D(tDiffuse, uv + dir * .5).rgb);
      float lB = luma(b);
      return (lB < lMin || lB > lMax) ? a : b;
    }
    void main() {
      vec3 c = uAA > .5 ? fxaa(vUv) : texture2D(tDiffuse, vUv).rgb;
      vec2 q = (vUv - .5) * vec2(uAspect, 1.);
      float vig = smoothstep(1.15, .35, length(q));
      c *= mix(.62, 1., vig);
      c += (h(vUv * 1000. + fract(uTime) * 17.) - .5) * .022;
      gl_FragColor = vec4(c, 1.);
    }`,
};

export function createPostFX(renderer, scene, camera, { mobile }) {
  const size = renderer.getDrawingBufferSize(new THREE.Vector2());
  // MSAA는 쓰지 않음: HalfFloat 타깃 + MSAA가 일부 D3D11 GPU에서 빈 화면을 냄 (RTX 4060 Ti에서 재현)
  const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));

  const b = RENDER.bloom;
  const bloomScale = mobile ? 0.35 : 0.5;
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x * bloomScale, size.y * bloomScale), b.strength, b.radius, b.threshold);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const finish = new ShaderPass(FinishShader);
  composer.addPass(finish);

  return {
    composer,
    bloom,
    setSize(w, h, pr) {
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      bloom.setSize(w * pr * bloomScale, h * pr * bloomScale);
      const u = finish.uniforms;
      u.uAspect.value = w / h;
      u.uTexel.value.set(1 / (w * pr), 1 / (h * pr));
      u.uAA.value = pr < 1.5 ? 1 : 0; // 고밀도 화면은 그 자체로 충분히 매끈함
    },
    render(t) {
      finish.uniforms.uTime.value = t;
      composer.render();
    },
  };
}
