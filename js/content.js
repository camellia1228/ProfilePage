// config.js 데이터로 페이지 글(히어로, 카드, Credits, 푸터)을 채웁니다.
import { $, esc, pad, hostOf } from './utils.js';

export function renderContent(ME, PROJECTS) {
  const n = PROJECTS.length;

  document.title = `${ME.name} — 하늘섬마다 하나씩, 작은 웹 도구들`;
  $('#domain').textContent = ME.domain;
  $('#kicker').textContent = `Portfolio · ${n} small tools`;
  $('#hero-title').innerHTML = `이건 ${esc(ME.name)}의<br><em>포트폴리오</em>입니다.`;
  $('#hero-lead').textContent = `작은 웹 도구 ${n}개, 각자 하늘에 뜬 자기 섬 위에.`;
  if (n) $('#hero-tour').href = `#${PROJECTS[0].id}`;

  renderAbout(ME.about);
  renderStops(PROJECTS);
  renderCredits(PROJECTS);
  renderFooter(ME);
}

function renderAbout(about) {
  $('#about-io').textContent = about.io;
  $('#about-metric').textContent = about.metric;
  $('#about-caption').textContent = about.caption;
  $('#about-desc').textContent = about.desc;
  $('#about-link').textContent = about.link.label;
  $('#about-link').href = about.link.url;
}

function renderStops(PROJECTS) {
  $('#stops').innerHTML = PROJECTS.map((p, i) => {
    const next = PROJECTS[i + 1];
    const nextLink = next
      ? `<a class="btn ghost" href="#${next.id}">다음: ${esc(next.name)}</a>`
      : `<a class="btn ghost" href="#about">다음: 하늘 한가운데 집</a>`;
    return `
      <section class="stop" id="${esc(p.id)}" data-target="${i + 1}">
        <article class="card">
          <div class="card-top"><span class="ix">${pad(i + 1)}</span><span class="io">${esc(p.io)}</span></div>
          <h2>${esc(p.name)}</h2>
          <p class="metric"><b>${esc(p.metric)}</b><span>${esc(p.caption)}</span></p>
          <p class="desc">${esc(p.desc)}</p>
          <p class="src">${esc(p.src)}</p>
          <div class="actions">
            <a class="btn primary" href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.name)} 써보기 →</a>
            ${nextLink}
          </div>
        </article>
      </section>`;
  }).join('');
}

function renderCredits(PROJECTS) {
  $('#credits-sub').textContent = `도구 ${PROJECTS.length}개, 메이커 한 명.`;
  const groups = {};
  for (const p of PROJECTS) (groups[p.group] ||= []).push(p);
  $('#groups').innerHTML = Object.entries(groups).map(([name, list]) => `
    <div class="group">
      <h3>${esc(name)}</h3>
      <ul>${list.map((p) => `
        <li><a href="${esc(p.url)}" target="_blank" rel="noopener">
          <b>${esc(p.name)}</b><span>${esc(p.io)}</span><small>${esc(hostOf(p.url))}</small>
        </a></li>`).join('')}
      </ul>
    </div>`).join('');
}

function renderFooter(ME) {
  $('#foot-name').textContent = `Made by ${ME.name}`;
  $('#mail').textContent = ME.email;
  $('#mail').href = `mailto:${ME.email}`;
  $('#copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(ME.email);
      $('#copy').textContent = '복사됨';
      setTimeout(() => ($('#copy').textContent = '복사'), 1500);
    } catch { /* 클립보드 권한 없음 */ }
  };
  for (const s of [...ME.socials].reverse()) {
    const a = document.createElement('a');
    a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = s.label;
    $('#socials').prepend(a);
  }
}

/** 섬 번호(0 = 집)에 해당하는 카드 섹션 */
export function sectionFor(idx, PROJECTS) {
  return idx === 0 ? $('#about') : document.getElementById(PROJECTS[idx - 1].id);
}
