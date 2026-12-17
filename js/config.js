// 사이트 내용은 이 파일만 고치면 됩니다.
// 섬, 카드, Credits, 지도는 모두 아래 데이터로 자동 생성됩니다.

export const ME = {
  name: '홍길동',
  domain: 'yourname.dev',
  email: 'hello@yourname.dev',
  socials: [
    { label: 'GitHub', url: 'https://github.com/' },
    { label: 'X', url: 'https://x.com/' },
  ],
  about: {
    io: '여섯 도구→한 명의 메이커',
    metric: '3',
    caption: '교내 해커톤 연속 수상 (예시)',
    desc: '하늘 한가운데 떠 있는 집. 도구를 만든 사람이 사는 곳입니다. 무엇이든 편하게 말 걸어 주세요.',
    link: { label: 'X에서 인사하기 →', url: 'https://x.com/' },
  },
  // 탑 거실 선반의 트로피 (최대 5개 표시). 눌렀을 때 작은 설명 패널에 나옵니다.
  awards: [
    { title: '교내 해커톤 대상', year: '2026', desc: '노트픽으로 손글씨 검색 아이디어를 48시간 안에 완성 (예시)' },
    { title: '지역 SW 공모전 우수상', year: '2025', desc: '버스벨 도착 알림 서비스 (예시)' },
    { title: '학생 개발자 캠프 수료', year: '2025', desc: '3주 동안 웹 서비스 하나를 처음부터 배포 (예시)' },
  ],
};

// pal: [흙 테두리, 풀밭, 지붕·포인트] 색
export const PROJECTS = [
  { id: 'notepick', name: '노트픽', io: '사진→검색되는 노트', metric: '3,412', caption: '이번 달 변환된 손글씨 페이지',
    desc: '손으로 쓴 노트 사진을 검색 가능한 텍스트로 바꿉니다.', src: '출처: 서비스 대시보드, 2026년 11월 (예시)',
    url: 'https://example.com', group: '오래 만든 것', pal: ['#F6DCE5', '#9FD3A8', '#E4007F'] },
  { id: 'busbell', name: '버스벨', io: '정류장→도착 알림', metric: '1,208', caption: '하루 평균 보내는 알림',
    desc: '자주 타는 정류장을 고르면 버스가 오기 3분 전에 알려 줍니다.', src: '출처: 서버 로그 30일 평균 (예시)',
    url: 'https://example.com', group: '오래 만든 것', pal: ['#F3D6E0', '#B4DDA0', '#C2185B'] },
  { id: 'lunchfairy', name: '급식요정', io: '학교 이름→오늘 급식', metric: '52', caption: '연결된 학교 수',
    desc: '학교 이름만 넣으면 오늘 급식과 알레르기 정보를 보여 줍니다.', src: '출처: 교육청 공개 API 연동 목록 (예시)',
    url: 'https://example.com', group: '학교 생활', pal: ['#F8E1E8', '#8CCB9B', '#FF5FA2'] },
  { id: 'receiptly', name: '영수증정리', io: '영수증→월별 지출', metric: '9,870', caption: '정리된 영수증 장수',
    desc: '영수증 사진을 찍으면 카테고리별 월간 지출표를 만들어 줍니다.', src: '출처: 누적 처리 건수 (예시)',
    url: 'https://example.com', group: '생활 도구', pal: ['#F2D3DF', '#A9D892', '#A0306E'] },
  { id: 'focusdeck', name: '포커스덱', io: '목표→집중 시간', metric: '412', caption: '사용자들이 쌓은 집중 시간(시간)',
    desc: '오늘 목표를 카드로 만들고, 카드마다 집중 타이머를 돌립니다.', src: '출처: 사용 통계 (예시)',
    url: 'https://example.com', group: '학교 생활', pal: ['#F6DCE5', '#9FD3A8', '#F06292'] },
  { id: 'wearther', name: '날씨옷장', io: '날씨→오늘의 옷차림', metric: '18', caption: '기온 구간별 코디 규칙',
    desc: '오늘 날씨와 체감 온도로 무엇을 입을지 골라 줍니다.', src: '출처: 기상청 단기예보 기준 (예시)',
    url: 'https://example.com', group: '생활 도구', pal: ['#F3D6E0', '#8CCB9B', '#D81B60'] },
];
