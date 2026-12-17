# 하늘섬 포트폴리오

구름바다 위에 뜬 하늘섬마다 프로젝트가 하나씩 있고, 프로펠러 달린 하늘배가 선택한 섬 주위를 돌며 날아다니는 포트폴리오입니다. three.js(CDN)만 쓰고 빌드 과정은 없습니다.

## 실행

ES 모듈을 쓰기 때문에 `index.html`을 더블클릭하면 열리지 않습니다. 로컬 서버로 여세요.

```powershell
powershell -ExecutionPolicy Bypass -File serve.ps1
# → http://localhost:8080/
```

VS Code를 쓴다면 Live Server 확장으로 열어도 됩니다.

## 내용 바꾸기

`js/config.js`만 고치면 됩니다.

- `ME`: 이름, 도메인, 이메일, SNS, 가운데 '집' 섬 소개
- `PROJECTS`: 프로젝트마다 이름, 입력→결과 문구, 숫자, 설명, 출처, 링크, 그룹, 섬 색 3개

섬, 카드, Credits, 지도는 이 데이터로 자동 생성됩니다.

## 파일 구조

| 파일 | 역할 |
|---|---|
| `index.html` | 마크업 뼈대 |
| `css/style.css` | 전체 스타일 |
| `js/config.js` | 사이트 내용 데이터 |
| `js/theme.js` | 3D 장면 색상 테마 (UI 색은 `css/style.css`의 `:root` 변수) |
| `js/main.js` | 진입점: 모듈 조립, 스크롤 연동, 매 프레임 루프 |
| `js/content.js` | 히어로·카드·Credits·푸터 HTML 생성 |
| `js/world.js` | 렌더러, 씬, 카메라, 조명, 하늘 돔 |
| `js/clouds.js` | 구름바다 셰이더, 떠다니는 구름 |
| `js/islands.js` | 하늘섬 배치·모델(암반, 폭포, 건물, 나무, 떠도는 돌)·둥실거림 |
| `js/ship.js` | 하늘배 모델, 선미 프로펠러, 비행 자세, 구름 꼬리 |
| `js/flight.js` | 비행 물리: 섬 선회 자동비행, 직접 조종, 충돌 |
| `js/camera-rig.js` | 카메라 연출 (투어 / 조종 / 전체 조망) |
| `js/ui.js` | 섬 이름표, 방문 카운터, 지도, 도착 알림, 로딩 |
| `js/input.js` | 키보드·드래그 조종, 섬 클릭 |
| `js/utils.js` | 공용 헬퍼 |
| `serve.ps1` | 로컬 미리보기 서버 |

## 조작

- 스크롤: 다음 섬으로 날아가 그 섬 주위를 선회
- 키 잡기: ←→ 방향, ↑↓ 고도, 스페이스 부스트, 섬 클릭 시 그 섬 선회, Esc로 투어 복귀
- 모바일: 좌우 드래그로 방향, 위아래 드래그로 고도
