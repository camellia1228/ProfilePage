// 렌더러, 씬, 카메라, 조명, 하늘 돔
import * as THREE from 'three';
import { THEME } from './theme.js';

export const FOG_COLOR = new THREE.Color(THEME.fog);

export function createWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));

  const scene = new THREE.Scene();
  scene.background = FOG_COLOR.clone();
  scene.fog = new THREE.Fog(FOG_COLOR, 280, 800);

  const camera = new THREE.PerspectiveCamera(48, 1, 0.5, 1800);
  camera.position.set(0, 120, 250);

  scene.add(new THREE.HemisphereLight(THEME.hemi[0], THEME.hemi[1], 1.6));
  const sun = new THREE.DirectionalLight(THEME.sun, 2.3);
  sun.position.set(60, 90, 40);
  scene.add(sun);

  const sky = createSkyDome();
  scene.add(sky);

  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();

  return { renderer, scene, camera, sky, sunDir: sun.position.clone().normalize() };
}

function createSkyDome() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(THEME.sky.top) },
      uHorizon: { value: FOG_COLOR.clone() },
      uWarm: { value: new THREE.Color(THEME.sky.warm) },
      uBottom: { value: new THREE.Color(THEME.sky.bottom) },
    },
    vertexShader: /* glsl */`
      varying vec3 vP;
      void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */`
      uniform vec3 uTop, uHorizon, uWarm, uBottom;
      varying vec3 vP;
      void main() {
        float h = normalize(vP).y;
        vec3 c = h >= 0. ? mix(uHorizon, uTop, smoothstep(0., .6, h)) : mix(uHorizon, uBottom, clamp(-h * 4., 0., 1.));
        float glow = smoothstep(0., .05, h) * (1. - smoothstep(.05, .3, h));
        c = mix(c, uWarm, glow * .25);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), mat);
  mesh.renderOrder = -1;
  return mesh;
}
