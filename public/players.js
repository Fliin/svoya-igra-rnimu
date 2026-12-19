import { podiumBody } from './final-view.js?v=20261218-roundthemes';
import { effectText } from './special-view.js';
import { mountPlayer } from './tv-media.js?v=1';

const main = document.querySelector('#stage'), footer = document.querySelector('footer');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num = v => Number(v).toLocaleString('ru-RU');
const signed = v => (v > 0 ? '+' : v < 0 ? '−' : '') + num(Math.abs(v));
const session = location.hash.slice(1);
let lastView, player, link, heartbeat, lastAck = Date.now();
const send = data => link?.postMessage(data);
function scoreboard(v) {
  footer.hidden = !v.teams || v.stage === 'podium';
  footer.innerHTML = footer.hidden ? '' : v.teams.map((team,i) => {
    const response = v.responses?.[i];
    const label = team.speaking ? (v.stage === 'answer' ? 'Проверка' : 'Отвечает')
      : response?.correct != null ? (response.correct ? 'Верно ' : 'Ошибка ') + signed(response.delta)
      : response?.received ? 'Ответ получен' : '';
    return `<div class="score-team team-${i} ${team.speaking ? 'answering' : ''}">
      <div class="score-main"><div>${label ? `<small>${label}</small>` : ''}<span class="team-name">${esc(team.name)}</span></div>
      <strong>${signed(team.score)}</strong></div></div>`;
  }).join('');
}
function markup(v) {
  switch (v.stage) {
    case 'waiting':
      return `<section class="tv-welcome"><img alt="" src="./assets/favicon.svg">
        <p class="eyebrow">СВОЯ ИГРА</p><h1>${esc(v.title || 'Корпорация Пирожкова')}</h1>
        <p>${esc(v.message || 'Скоро начнём')}</p></section>`;
    case 'board':
      return `<section class="tv-board"><div class="tv-board-heading"><h1>${esc(v.round)}</h1>
        <p>${esc(v.title)}</p></div><div class="board">
        ${v.topics.map(t => `<div class="board-row"><h2 class="board-topic">${esc(t.name)}</h2>
          ${t.prices.map(p => `<div class="board-cell ${p == null ? 'played' : ''}">${p == null ? '·' : num(p)}</div>`).join('')}
        </div>`).join('')}</div></section>`;
    case 'special': {
      const m = v.modifier, effect = m && effectText(m, {num,signed});
      return `<section class="special-stage"><div class="special-orbit">${v.cat ? '?' : '×'}</div>
        <h1>${v.cat ? 'Кот в мешке' : 'Особый вопрос'}</h1>
        ${m ? `<div class="special-effect"><span>${esc(effect[0])}</span><div><h2>${esc(m.name)}</h2>
          <p>${esc(m.description)}</p><p>${esc(effect[1])}</p></div></div>` : ''}</section>`;
    }
    case 'veto':
      return `<section class="final-stage"><p class="eyebrow">ФИНАЛ</p><h1>Выбор темы</h1>
        <div class="final-theme-grid">${v.topics.map(t => `<div class="final-theme ${t.out?'excluded':''}"><strong>${esc(t.name)}</strong>
          <span>${t.out ? 'Исключена' : ''}</span></div>`).join('')}</div></section>`;
    case 'bets':
      return `<section class="final-stage"><p class="eyebrow">ФИНАЛ · СТАВКИ</p><h1>${esc(v.topic)}</h1>
        <p class="muted-light">Команды делают ставки</p></section>`;
    case 'podium':
      return podiumBody(v, {esc, signed, num, btn: () => ''});
    default:
      return `<section class="tv-card ${v.stage}">
        <div class="tv-meta"><span>${esc(v.round)}</span><b>${esc(v.topic)}</b>
        ${v.price ? `<span class="price-pill">${num(v.price)} баллов</span>` : ''}
        ${v.modifier ? `<span>${esc(v.modifier)}</span>` : ''}</div>
        <p class="eyebrow">${v.stage === 'answer' ? 'ПРАВИЛЬНЫЙ ОТВЕТ' : 'ВОПРОС'}</p>
        <div class="tv-content ${v.media && v.text ? 'split' : ''}">${v.text ? `<h1>${esc(v.text)}</h1>` : ''}
          ${v.media ? '<div id="media"></div>' : ''}</div></section>`;
  }
}
function show(view) {
  scoreboard(view);
  const { teams, responses, ...scene } = view;
  const key = JSON.stringify(scene);
  if (key === lastView) return; // A score update must never reload a clip.
  lastView = key;
  player?.dispose();
  player = null;
  main.innerHTML = markup(view);
  main.scrollTop = 0;
  if (view.media) player = mountPlayer(document.querySelector('#media'), view.media,
    message => send({ type:'media', key:view.key, stage:view.stage, message }));
  fitText();
}
function fitText() {
  const box = main.querySelector('.tv-content'), text = box?.querySelector('h1');
  if (!text) return;
  text.style.fontSize = '';
  let size = parseFloat(getComputedStyle(text).fontSize);
  while (box.scrollHeight > box.clientHeight + 1 && size > 19) text.style.fontSize = (size -= 2) + 'px';
}
window.addEventListener('resize', fitText);
main.addEventListener('dblclick', () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
  else document.exitFullscreen().catch(() => {});
});
function standby() { show({stage:'waiting', message:'Ожидаем подключения ведущего'}); }
function stop() {
  clearInterval(heartbeat);
  link?.close();
  link = null;
  standby();
}
function connect() {
  standby();
  if (!/^[\da-f-]{36}$/i.test(session) || link) return;
  link = new BroadcastChannel('quiz-' + session);
  link.onmessage = ({ data }) => {
    if (data?.type === 'end') { stop(); window.close(); return; }
    if (data?.type === 'control') { player?.control(data.command); return; }
    if (data?.type === 'screen' || data?.type === 'ack') lastAck = Date.now();
    if (data?.type === 'screen') show(data.view);
  };
  send({type:'ready'});
  heartbeat = setInterval(() => {
    const lost = Date.now() - lastAck > 15000;
    if (lost) standby();
    send({type:lost ? 'ready' : 'pulse'});
  }, 2000);
}
window.addEventListener('pagehide', () => { send({type:'bye'}); stop(); });
window.addEventListener('pageshow', event => { if (event.persisted) connect(); });
connect();
