// 렌더러, 씬, 카메라, 화면 크기 대응
import * as THREE from 'three';
import { RENDER } from './theme.js';
import { createPostFX } from './postfx.js';

export const isMobile = () => matchMedia('(max-width: 760px), (pointer: coarse)').matches;

export function createStage(canvas) {
  const mobile = isMobile();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = RENDER.exposure;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(RENDER.fov, 1, 1, 9000);

  const pixelRatio = () => Math.min(devicePixelRatio, mobile ? RENDER.mobilePixelRatio : RENDER.maxPixelRatio);
  renderer.setPixelRatio(pixelRatio());
  renderer.setSize(innerWidth, innerHeight, false);

  const fx = createPostFX(renderer, scene, camera, { mobile });

  const listeners = new Set();
  function resize() {
    const w = innerWidth, h = innerHeight, pr = pixelRatio();
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    fx.setSize(w, h, pr);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    listeners.forEach((fn) => fn(w, h));
  }
  addEventListener('resize', resize);
  resize();

  return {
    renderer, scene, camera, fx, mobile,
    onResize: (fn) => listeners.add(fn),
    render: (t) => fx.render(t),
  };
}
