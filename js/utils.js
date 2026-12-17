// 공용 헬퍼

export const $ = (sel) => document.querySelector(sel);

/** 시드 고정 난수 (mulberry32). 같은 시드면 매번 같은 섬 모양이 나옵니다. */
export function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** 프레임레이트와 무관한 부드러운 보간 계수 */
export const damp = (k, dt) => 1 - Math.exp(-k * dt);

export const pad = (n) => String(n).padStart(2, '0');
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return u; } };

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
