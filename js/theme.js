// 장면의 색과 수치는 전부 여기 한 곳에 모읍니다.
// UI 색은 css/style.css의 :root 변수에 있습니다 (오페라색 하나 + 흰색 투명도 단계).

export const PALETTE = {
  opera: '#E4007F',

  sky: {
    top: '#06040D',      // 거의 검은 남보라
    mid: '#0F0A1E',
    horizon: '#1F1630',  // 어두운 남보라 (분홍기 뺌: 안개가 화면을 분홍으로 덮지 않게)
    glow: '#2A1C36',     // 지평선 바로 위 얇은 띠 (채도 낮게, 핑크는 크리스탈 몫)
    below: '#120C1A',
    nebula: '#2E1A48',
    nebula2: '#4A1A40',
    star: '#F2ECF7',
  },
  fog: '#120C1A',

  moon: { color: '#7F93B8', disc: '#EEF3FF' },

  rock: {
    moss: ['#2F3A36', '#3A4140', '#343C3A'],
    slate: '#2A2E37',
    slateLit: '#3B404B',
    basalt: '#16181E',
    ambientSky: '#2A2440',
    ambientGround: '#0C0810',
    fill: '#3A4266',      // 카메라 쪽 하늘 반사광 (역광 절벽 면이 읽히도록, 아주 약하게)
  },

  crystal: {
    deep: '#4A0029',
    body: '#E4007F',
    glow: '#FF5FAE',
    hi: '#FFE1F0',
  },

  cloud: {
    dark: '#0D0812',
    mid: '#1B1526',
    lit: '#6A7090',
  },
};

export const WORLD = {
  cloudY: -70,          // 구름층 윗면 높이
  fogDensity: 0.00058,  // 거리 안개 (glsl.js applyFog: 지수 2.4 곡선)
  moonDir: [-0.42, 0.34, -0.84], // 달이 있는 방향 (중앙섬 뒤쪽 왼편 → 역광 림라이트)
  moonRim: 1.1,
  heroCam: [-110, 30, 860], // 첫 화면 카메라 위치 (집 정면 방향 계산에도 사용)

  central: {
    radius: 112,
    top: 105,            // 고원 높이: 아래 암반의 갈래가 구름 위로 다 보이도록
    depth: 200,          // 본체 길이 (매달린 첨봉은 이보다 더 내려감)
    power: 1.5,          // 섬의 작은 크리스탈 발광 세기 (가장 밝은 건 탑 랜턴)
  },
};

export const RENDER = {
  fov: 34,
  exposure: 1.1,
  bloom: { strength: 0.7, radius: 0.42, threshold: 0.85 },
  // 모바일·저사양은 main.js에서 이 값을 낮춥니다
  maxPixelRatio: 1.75,
  mobilePixelRatio: 1.25,
};
