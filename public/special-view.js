import { catalog, draftLayout, eligibleModifier, remainingItems, reservedCats, roundCells, specialKinds } from './specials.js';

export const types = {
  multiply: 'Множитель', fixed: 'Фиксированная прибавка', rule: 'Правило без изменения баллов',
  steal: 'Перевод от соперника', allIn: 'Фиксированная цена 1000'
};
export function effectText(m, {num, signed}) {
  switch (m.type) {
    case 'multiply': return ['×' + num(m.value), 'Множитель действует на выигрыш и штраф.'];
    case 'fixed': return [signed(m.value), {win:'При верном ответе', loss:'При неверном ответе', always:'При каждой оценке ответа'}[m.on]];
    case 'rule': return ['§', 'Ведущий оценивает ответ по обычной цене вопроса.'];
    case 'steal': return ['⇄', 'При верном ответе соперник отдаёт стоимость вопроса. При ошибке штраф получает ответившая команда.'];
    case 'allIn': return ['1000', 'Верный ответ приносит 1000 баллов, ошибка стоит 1000 баллов.'];
    default: return ['?', 'Проверьте тип модификатора в банке.'];
  }
}
export function layoutPanel(state, round, {esc, btn, questionLabel}) {
  if (!round) return '';
  const off = state.game.started ? 'disabled' : '';
  const button = btn(round.plan ? 'Изменить состав' : 'Выбрать состав', 'plan-edit', off);
  if (!round.plan) return `<section class="panel"><div class="section-top"><h2>Спецклетки · ${esc(round.name)}</h2>${button}</div><p class="muted">Сейчас действует случайный выбор из общего пула. Выберите состав раунда, чтобы закрепить конкретных котов и задать количество каждого эффекта.</p></section>`;
  const bank = catalog(state), rows = [];
  for (const topic of round.topics) topic.cells.forEach((c, i) => {
    if (!c.catId && !c.modifierId) return;
    const cat = bank.cats.find(q => q.id === c.catId), mod = bank.modifiers.find(m => m.id === c.modifierId);
    rows.push(`<li><strong>${esc(topic.name)} · ${esc(round.prices[i])}</strong><span>${[cat && 'Кот · ' + (cat.text || questionLabel(cat)), mod?.name].filter(Boolean).map(esc).join(' · ')}</span></li>`);
  });
  const total = round.plan.cats.length + round.plan.modifiers.length;
  const left = specialKinds.reduce((n,k) => n + remainingItems(round,k).length, 0);
  const hasRandom = roundCells(round).some(c => specialKinds.some(k => c[k.key] && !c[k.pin]));
  return `<section class="panel"><div class="section-top"><h2>Спецклетки · ${esc(round.name)}</h2>${button}</div>
    <p>Котов: ${round.plan.cats.length} · Модификаторов: ${round.plan.modifiers.length} · Осталось расставить: ${left}</p>
    ${!off ? `<p class="muted">Для ручного назначения откройте клетку нужной стоимости.</p><div class="actions">
      ${btn(left === total ? 'Расставить случайно' : 'Расставить оставшиеся','plan-fill',left ? '' : 'disabled','primary')}
      ${hasRandom ? btn('Перемешать случайные','plan-shuffle') : ''}</div>` : ''}
    ${rows.length ? `<details class="placement-list"><summary>Раскладка ведущего</summary><ul>${rows.join('')}</ul></details>` : ''}</section>`;
}

export function planForm(state, round, {esc, questionLabel}) {
  const {plan, legacy} = draftLayout(state, round), otherCats = reservedCats(state.game, round);
  const size = roundCells(round).length;
  return `<p class="muted">Каждого кота можно сыграть один раз за игру. Для модификатора укажите число появлений в этом раунде. Кот и модификатор могут занять одну клетку.</p>
    ${legacy.length ? '<p class="warning inline-warning">Отмеченные ранее клетки получат конкретные элементы из старого пула. Для отметок, которым не хватит элементов, можно выбрать новое место после сохранения.</p>' : ''}
    <div class="form-grid"><div><h3>Коты в мешке</h3>${state.bank.cats.map(q => `<label class="check-row"><input type="checkbox" name="plan-cat" value="${esc(q.id)}" ${plan.cats.includes(q.id)?'checked':''} ${otherCats.has(q.id)?'disabled':''}><span>${esc(q.text || questionLabel(q))}${otherCats.has(q.id)?' (в другом раунде)':''}</span></label>`).join('') || '<p>Добавьте кота в банке.</p>'}</div>
    <div><h3>Количество модификаторов</h3>${state.bank.modifiers.map(m => {
      const allowed = eligibleModifier(state.game,m);
      return `<label class="effect-count"><span>${esc(m.name)}${allowed?'':' (от двух команд)'}</span><input type="number" min="0" max="${size}" step="1" required name="count-${esc(m.id)}" value="${plan.modifiers.filter(id=>id===m.id).length}" ${allowed?'':'disabled'}></label>`;
    }).join('') || '<p>Добавьте модификатор в банке.</p>'}</div></div>
    <p class="tiny muted">При уменьшении количества лишние назначения снимаются. Ручные назначения сохраняются в первую очередь.</p>`;
}

export function cellSpecialFields(state, round, cell, {esc, questionLabel}) {
  if (!round.plan) return `<div class="cell-special-flags"><label class="check-row"><input name="cat" type="checkbox" ${cell.cat?'checked':''}><span>Кот в мешке</span></label><label class="check-row"><input name="modifier" type="checkbox" ${cell.modifier?'checked':''}><span>Модификатор</span></label></div><p class="tiny muted">Для назначения конкретного кота или эффекта выберите состав в разделе «Спецклетки» этого раунда.</p>`;
  const bank = catalog(state);
  return `<div class="form-grid">${specialKinds.map(kind => {
    const remaining = remainingItems(round,kind,cell);
    const options = [...new Set(round.plan[kind.list])].map(id => {
      const item = bank[kind.list].find(item => item.id === id);
      if (!item) return '';
      return `<option value="${esc(id)}" ${cell[kind.key]===id?'selected':''} ${remaining.includes(id)?'':'disabled'}>${esc(item.name || item.text || questionLabel(item))}${remaining.includes(id)?'':' (уже размещён)'}</option>`;
    });
    return `<label>${kind.flag==='cat'?'Кот в мешке':'Модификатор'}<select name="${kind.key}" ${state.game.started?'disabled':''}><option value="">Не назначен</option>${options.join('')}</select></label>`;
  }).join('')}</div><p class="tiny muted">Кот заменяет вопрос клетки. Чтобы добавить варианты в списки, измените состав раунда.</p>`;
}
