import { mediaFor, guideFor } from './presentation.js?v=1';

export function hostBoard(state, { esc, num }) {
  const guide = guideFor(state);
  return (round, topic, cell, i) => {
    const { effects, question: q, modifier } = guide(round, cell);
    const price = num(round.prices[i]);
    const preview = [
      ...effects, modifier?.description, q?.text || (q ? 'Вопрос с медиа' : cell.cat ? 'Выбор при открытии' : 'Вопрос не назначен'),
      q && 'Ответ: ' + (q.answer || 'Медиа'), q?.comment
    ].filter(Boolean).join('\n');
    return `<button type="button" class="board-cell host-cell ${cell.played ? 'played' : ''}" data-act="open-cell"
      data-id="${esc(cell.id)}" aria-label="${esc(topic.name)}, ${price}${cell.played?', сыгран':''}"
      ${cell.played ? 'disabled' : `data-hint="${esc(preview)}"`}>
      ${cell.played ? '·' : price}${!cell.played && effects.length ? `<small>${esc(effects.join(' · '))}</small>` : ''}</button>`;
  };
}

export function installHints(app) {
  const hint = document.createElement('div');
  hint.className = 'host-hint';
  hint.hidden = true;
  document.body.append(hint);
  const hide = () => { hint.hidden = true; hint.textContent = ''; };
  function show(e) {
    const cell = e.target.closest('[data-hint]');
    if (!cell) return hide();
    hint.textContent = cell.dataset.hint;
    hint.hidden = false;
    const rect = cell.getBoundingClientRect();
    hint.style.left = Math.max(10, Math.min(innerWidth - hint.offsetWidth - 12, rect.left)) + 'px';
    hint.style.top = (rect.top > hint.offsetHeight + 20 ? rect.top - hint.offsetHeight - 8 : rect.bottom + 8) + 'px';
  }
  app.addEventListener('pointerover', show);
  app.addEventListener('focusin', show);
  for (const type of ['pointerleave','focusout','click']) app.addEventListener(type, hide);
  window.addEventListener('scroll', hide, true);
  window.addEventListener('resize', hide);
  return hide;
}

export function hostQuestion(q, answer, screenId, {esc,btn}) {
  const current = mediaFor(q, answer);
  function reference(isAnswer) {
    const media = mediaFor(q, isAnswer);
    if (!media) return '';
    const name = isAnswer ? 'Медиа ответа' : 'Медиа вопроса';
    if (media.kind === 'image') return `<a target="_blank" rel="noopener noreferrer" href="${esc(media.link)}"><img alt="${name}" src="${esc(media.src)}"></a>`;
    return `<a target="_blank" rel="noopener noreferrer" href="${esc(media.link)}">${name} ↗</a>`;
  }
  const controls = current?.kind === 'youtube' || current?.kind === 'video';
  return `<div class="host-content" data-key="${esc(screenId)}" data-stage="${answer?'answer':'question'}">
    <article><h2>Вопрос</h2><p>${esc(q.text)}</p>${reference(false)}</article>
    <article class="host-solution"><h2>Правильный ответ · ${answer?'на экране игроков':'только вам'}</h2>
      <p>${esc(q.answer)}</p>${reference(true)}
      ${q.comment ? `<div class="host-comment"><b>Комментарий ведущему</b>${esc(q.comment)}</div>` : ''}
    </article>
    ${controls ? `<div class="tv-remote">
      <b>Видео на ТВ</b>${btn('▶ Пуск','tv-play','','small on-dark')}
      ${btn('Пауза','tv-pause','','small on-dark') }${btn('С начала','tv-restart','','small on-dark')}
      <span class="tiny muted-light" role="status" id="tv-media-status"></span></div>`
    : current?.kind === 'drive' ? '<div class="tv-remote tiny">Google Диск · управляйте воспроизведением в окне игроков.</div>' : ''}
  </div>`;
}
