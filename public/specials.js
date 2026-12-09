export const ALL_IN_PRICE = 1000;
export const emptyPlan = () => ({ cats: [], modifiers: [] });
export const roundCells = round => round.topics.flatMap(topic => topic.cells);
export const specialKinds = [
  { list: 'cats', flag: 'cat', key: 'catId', pin: 'catPinned' },
  { list: 'modifiers', flag: 'modifier', key: 'modifierId', pin: 'modifierPinned' }
];

export function addSpecialDefaults(state) {
  if (!state.bank.specialDefaults) {
    const presets = [
      ['rule', 'Режим тишины', 'Отвечает только капитан команды. Если команда подсказывает, ведущий отмечает ответ как неверный.'],
      ['steal', 'Украл чужую идею', 'За верный ответ заберите стоимость вопроса у выбранного соперника.'],
      ['allIn', 'All in', 'Этот вопрос играется за 1000 баллов.']
    ];
    for (const [type, name, description] of presets) {
      const id = 'builtin-' + type;
      if (!state.bank.modifiers.some(m => m.id === id)) state.bank.modifiers.push({ id, type, name, description });
    }
    state.bank.specialDefaults = true;
  }
  return state;
}

export const catalog = state => state.game.started && state.game.specialBank ? state.game.specialBank : state.bank;
export const eligibleModifier = (game, mod) => mod.type !== 'steal' || game.teams.length > 1;
export const reservedCats = (game, exceptRound) => new Set(game.rounds.filter(r => r !== exceptRound).flatMap(r => r.plan?.cats || []));

function place(cell, kind, id, pinned = false) {
  cell[kind.flag] = !!id;
  if (id) cell[kind.key] = id;
  else delete cell[kind.key];
  if (id && pinned) cell[kind.pin] = true;
  else delete cell[kind.pin];
}

// Propose concrete items for old rounds, keeping the positions marked by the host.
export function draftLayout(state, round) {
  if (round.plan) return { plan: structuredClone(round.plan), legacy: [] };
  const plan = emptyPlan(), legacy = [], reserved = reservedCats(state.game, round);
  for (const kind of specialKinds) {
    const ids = kind.flag === 'cat'
      ? state.game.catPool.filter(id => !reserved.has(id) && state.bank.cats.some(q => q.id === id))
      : state.game.modPool.filter(id => state.bank.modifiers.some(m => m.id === id && eligibleModifier(state.game, m)));
    const marked = roundCells(round).filter(c => c[kind.flag]);
    for (const [index, cell] of marked.entries()) {
      const id = kind.flag === 'cat' ? ids[index] : ids[index % ids.length];
      if (id) plan[kind.list].push(id);
      legacy.push({ cell, kind, id });
    }
  }
  return { plan, legacy };
}

function checkPlan(state, round, plan) {
  const size = roundCells(round).length, reserved = reservedCats(state.game, round);
  if (plan.cats.length > size || plan.modifiers.length > size) throw new Error('В раунде недостаточно клеток для выбранного количества.');
  if (new Set(plan.cats).size !== plan.cats.length || plan.cats.some(id => reserved.has(id))) throw new Error('Каждого кота можно использовать только один раз за игру.');
  if (plan.cats.some(id => !state.bank.cats.some(q => q.id === id))) throw new Error('Выберите котов из банка.');
  if (plan.modifiers.some(id => !state.bank.modifiers.some(m => m.id === id && eligibleModifier(state.game, m)))) throw new Error('Выберите доступные для этих команд модификаторы.');
}

export function savePlan(state, round, plan) {
  if (state.game.started) throw new Error('Расстановка уже зафиксирована.');
  checkPlan(state, round, plan);
  for (const {cell, kind, id} of draftLayout(state, round).legacy) place(cell, kind, id, true);
  round.plan = {cats: [...plan.cats], modifiers: [...plan.modifiers]};
  for (const kind of specialKinds) {
    const remaining = [...plan[kind.list]];
    // If quantities shrink, retain manually placed copies first.
    const cells = roundCells(round).sort((a,b) => Number(!!b[kind.pin]) - Number(!!a[kind.pin]));
    for (const cell of cells) {
      if (!cell[kind.key]) continue;
      const i = remaining.indexOf(cell[kind.key]);
      if (i < 0) place(cell, kind, '');
      else remaining.splice(i, 1);
    }
  }
}

export function remainingItems(round, kind, exceptCell) {
  const remaining = [...round.plan[kind.list]];
  for (const cell of roundCells(round)) {
    if (cell === exceptCell || !cell[kind.key]) continue;
    const i = remaining.indexOf(cell[kind.key]);
    if (i >= 0) remaining.splice(i, 1);
  }
  return remaining;
}

export function pinSpecials(game, round, cell, catId, modifierId) {
  if (game.started) throw new Error('Расстановка уже зафиксирована.');
  const ids = [catId, modifierId];
  for (const [i, kind] of specialKinds.entries()) {
    if (ids[i] && !remainingItems(round, kind, cell).includes(ids[i])) throw new Error('Все выбранные экземпляры уже размещены. Измените состав раунда или освободите клетку.');
  }
  for (const [i, kind] of specialKinds.entries()) {
    if ((cell[kind.key] || '') !== ids[i]) place(cell, kind, ids[i], true);
  }
}

export function distributeSpecials(state, round, shuffle = false, random = Math.random) {
  if (state.game.started) throw new Error('Расстановка уже зафиксирована.');
  checkPlan(state, round, round.plan);
  for (const kind of specialKinds) {
    if (shuffle) for (const c of roundCells(round)) if (!c[kind.pin]) place(c, kind, '');
    const slots = roundCells(round).filter(c => !c[kind.key]);
    for (const id of remainingItems(round, kind)) {
      const index = Math.floor(random() * slots.length);
      const [cell] = slots.splice(index, 1);
      place(cell, kind, id);
    }
  }
}

export function removePlannedItem(game, kind, id) {
  for (const round of game.rounds) {
    if (!round.plan) continue;
    round.plan[kind.list] = round.plan[kind.list].filter(x => x !== id);
    for (const cell of roundCells(round)) if (cell[kind.key] === id) place(cell, kind, '');
  }
}

export function validLayout(round, validId = id => typeof id === 'string' && !!id) {
  if (round.plan === undefined) return true;
  if (!round.plan || !specialKinds.every(k => Array.isArray(round.plan[k.list]) && round.plan[k.list].length <= 30 && round.plan[k.list].every(validId))) return false;
  if (new Set(round.plan.cats).size !== round.plan.cats.length) return false;
  return specialKinds.every(kind => {
    const ids = [...round.plan[kind.list]];
    return roundCells(round).every(cell => {
      if (!cell[kind.key]) return !cell[kind.flag] && !cell[kind.pin];
      const index = ids.indexOf(cell[kind.key]);
      if (index < 0 || !cell[kind.flag] || (cell[kind.pin] !== undefined && typeof cell[kind.pin] !== 'boolean')) return false;
      ids.splice(index, 1);
      return true;
    });
  });
}

export function layoutIssues(state, round) {
  const errors = [], source = catalog(state);
  const reserved = reservedCats(state.game, round);
  if (round.plan.cats.some(id => reserved.has(id))) errors.push('кот выбран также в другом раунде');
  for (const kind of specialKinds) {
    const items = source[kind.list], ids = round.plan[kind.list];
    if (ids.some(id => !items.some(item => item.id === id && (kind.flag === 'cat' || eligibleModifier(state.game, item))))) errors.push('в составе есть недоступный спецэлемент');
    if (remainingItems(round, kind).length) errors.push(kind.flag === 'cat' ? 'расставьте выбранных котов' : 'расставьте выбранные модификаторы');
  }
  return errors.map(msg => round.name + ' — ' + msg + '.');
}
