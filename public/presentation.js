import { mediaSource, questionMedia } from './media.js?v=20261218-youtube';
import { catalog } from './specials.js';

export function mediaFor(question, answer) {
  const { url, kind } = questionMedia(question, answer);
  return mediaSource(url, kind);
}

// Only this projection crosses into the players' window, never the saved game or the host markup.
export function screenFor(game, playing = true) {
  const title = game.title;
  if (!playing) return { stage: 'waiting', title };
  const a = game.active, f = game.final, run = f?.run;
  const speaker = run?.stage === 'question' ? run.order[run.responded.length]
    : run?.stage === 'review' ? run.order[run.index]
    : a?.stage === 'question' ? a.answeringTeamId : '';
  const teams = game.teams.map(t => ({ name: t.name, score: t.score, speaking: t.id === speaker }));
  const common = { title, teams };
  if (game.finished) return { ...common, stage: 'podium' };
  const round = game.rounds.find(r => r.id === game.roundId) || game.rounds[0];
  if (run?.stage === 'veto') {
    return { ...common, stage: 'veto', topics: f.topics.map(t => ({ name: t.name, out: run.excluded.includes(t.id) })) };
  }
  const finalTopic = run && f.topics.find(t => t.id === run.topicId);
  if (run?.stage === 'bets') return { ...common, stage: 'bets', topic: finalTopic.name };
  if (a?.stage === 'special') {
    const m = a.modifier;
    return { ...common, stage: 'special', cat: a.cat, modifier: m && {
      name: m.name, description: m.description, type: m.type, value: m.value, on: m.on
    } };
  }
  if (a || finalTopic) {
    const answer = a?.stage === 'answer' || run?.stage === 'review';
    const question = finalTopic?.question || a.question;
    return {
      ...common, stage: answer ? 'answer' : 'question',
      round: finalTopic ? 'Финал' : round.name, topic: finalTopic?.name || a?.topic,
      key: finalTopic ? 'final-' + finalTopic.id : a.cellId, price: a?.price, modifier: a?.modifier?.name,
      text: (answer ? question.answer : question.text) || '',
      media: mediaFor(question, answer),
      responses: run ? run.order.map(id => {
        const result = run.results[id];
        return result ? { correct: result.correct, delta: result.delta } : { received: run.responded.includes(id) };
      }) : null
    };
  }
  return { ...common, stage: 'board', round: round?.name || 'Репетиция',
    topics: (round?.topics || []).map(topic => ({
      name: topic.name, prices: topic.cells.map((c, i) => c.played ? null : round.prices[i])
    })) };
}

// Resolve the actual prepared copies, including the frozen special bank of a started game.
export function guideFor(state) {
  const bank = catalog(state);
  const cats = new Map(bank.cats.map(q => [q.id, q]));
  const modifiers = new Map(bank.modifiers.map(m => [m.id, m]));
  return (round, cell) => {
    const active = state.game.active?.cellId === cell.id ? state.game.active : null;
    const question = active?.question || (cell.cat ? cats.get(cell.catId) : cell.question);
    const modifier = active?.modifier || modifiers.get(cell.modifierId);
    const effects = [];
    if (cell.cat) effects.push(round.plan ? 'Кот в мешке' : 'Кот из общего пула');
    if (cell.modifier) effects.push(modifier?.name || (round.plan ? 'Эффект не назначен' : 'Случайный эффект'));
    return { question, effects, modifier };
  };
}
