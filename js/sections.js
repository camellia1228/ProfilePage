// 스크롤 섹션 DOM: 첫 화면 → 프로젝트 N개 → 중앙섬(소개) → 전체 목록 → 푸터.
// 내용은 모두 config.js에서. 텍스트 레이어는 pointer-events:none이고 링크·버튼만 클릭을 받습니다 (캔버스 클릭을 막지 않게).
import { ME, PROJECTS } from './config.js';
import { esc, pad, hostOf } from './utils.js';

// 고유어 수 관형사: 작은 도구 "여섯" 개
const KO_NUM = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉', '열', '열한', '열두'];
export const countWord = (n) => KO_NUM[n] ?? String(n);

const ioHTML = (io) => esc(io).split('→').map((s) => `<span>${s.trim()}</span>`).join('<i class="arr" aria-hidden="true">→</i>');

export function buildSections(root) {
  const N = PROJECTS.length;
  const stops = [];
  const html = [];

  html.push(`
  <section class="stop stop-hero" data-kind="hero" aria-label="소개">
    <div class="copy">
      <p class="eyebrow mono">${esc(ME.name)} — 섬 ${pad(N)}</p>
      <h1 class="headline"><span class="line">작은 도구 ${countWord(N)} 개가</span><span class="line">밤하늘에 떠 있습니다.</span></h1>
      <p class="lede">스크롤하면 섬에서 섬으로 날아갑니다. 섬이나 가운데 탑을 눌러도 됩니다.</p>
    </div>
    <p class="hint mono" aria-hidden="true">Scroll</p>
  </section>`);
  stops.push({ kind: 'hero' });

  PROJECTS.forEach((p, i) => {
    html.push(`
  <section class="stop stop-project" data-kind="project" data-index="${i}" id="p-${esc(p.id)}" aria-labelledby="t-${esc(p.id)}">
    <div class="copy">
      <p class="num mono">${pad(i + 1)} <span class="of">/ ${pad(N)}</span> <span class="grp">${esc(p.group ?? '')}</span></p>
      <h2 id="t-${esc(p.id)}" class="title">${p.en ? `<span class="en">${esc(p.en)}</span>` : ''}<span class="ko">${esc(p.name)}</span></h2>
      <p class="io mono">${ioHTML(p.io)}</p>
      <p class="metric"><span class="big" data-count="${esc(p.metric)}">${esc(p.metric)}</span><span class="cap">${esc(p.caption)}</span></p>
      <p class="desc">${esc(p.desc)}</p>
      <p class="src mono">${esc(p.src)}</p>
      <a class="link mono" href="${esc(p.url)}" target="_blank" rel="noopener">${esc(hostOf(p.url))} <span aria-hidden="true">↗</span></a>
    </div>
  </section>`);
    stops.push({ kind: 'project', index: i });
  });

  const a = ME.about ?? {};
  html.push(`
  <section class="stop stop-home" data-kind="home" id="home" aria-labelledby="t-home">
    <div class="copy">
      <p class="num mono">${pad(0)} <span class="grp">가운데 탑</span></p>
      <h2 id="t-home" class="title">${ME.en ? `<span class="en">${esc(ME.en)}</span>` : ''}<span class="ko">${esc(ME.name)}</span></h2>
      ${a.io ? `<p class="io mono">${ioHTML(a.io)}</p>` : ''}
      ${a.metric ? `<p class="metric"><span class="big" data-count="${esc(a.metric)}">${esc(a.metric)}</span><span class="cap">${esc(a.caption ?? '')}</span></p>` : ''}
      <p class="desc">${esc(a.desc ?? '')}</p>
      ${a.link ? `<a class="link mono" href="${esc(a.link.url)}" target="_blank" rel="noopener">${esc(a.link.label)}</a>` : ''}
    </div>
  </section>`);
  stops.push({ kind: 'home' });

  html.push(`
  <section class="stop stop-list" data-kind="list" id="list" aria-labelledby="t-list">
    <div class="copy">
      <p class="num mono">Index</p>
      <h2 id="t-list" class="title"><span class="ko">섬 ${N}개 전체</span></h2>
      <ol class="index">
        ${PROJECTS.map((p, i) => `<li><button type="button" class="row" data-go="${i + 1}"><span class="mono n">${pad(i + 1)}</span><span class="nm">${esc(p.name)}</span><span class="mono io">${esc(p.io)}</span></button></li>`).join('')}
      </ol>
    </div>
  </section>`);
  stops.push({ kind: 'list' });

  const socials = (ME.socials ?? []).map((s) => `<a class="mono" href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.label)} ↗</a>`).join('');
  html.push(`
  <footer class="stop stop-footer" data-kind="footer" aria-label="연락처">
    <div class="copy">
      <p class="num mono">${esc(ME.domain ?? '')}</p>
      <p class="headline small"><span class="line">다음 섬은</span><span class="line">무엇이 될까요.</span></p>
      <p class="contact"><a class="mail" href="mailto:${esc(ME.email)}">${esc(ME.email)}</a>${socials}</p>
      <p class="mono fine">© ${new Date().getFullYear()} ${esc(ME.name)}</p>
    </div>
  </footer>`);
  stops.push({ kind: 'footer' });

  root.innerHTML = html.join('');
  const brand = document.querySelector('#hud .brand');
  if (brand) brand.textContent = ME.en || ME.name;
  const els = [...root.querySelectorAll('.stop')];
  stops.forEach((s, k) => (s.el = els[k]));
  return { stops, root };
}
