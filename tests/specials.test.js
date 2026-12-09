import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../public/core.js';
import * as P from '../public/specials.js';
import { seedState } from '../public/seed.js';
import { legacyState } from './helpers.js';
import { createBackup, readBackup } from '../public/transfer.js';
import { UndoHistory } from '../public/undo.js';

function setup() {
  const s = seedState(), r = s.game.rounds[0], cells = P.roundCells(r);
  P.savePlan(s, r, P.emptyPlan());
  const id = type => s.bank.modifiers.find(m => m.type === type).id;
  return {s, r, cells, id};
}
function openEffect(type, withCat = false) {
  const {s,r,cells,id} = setup(), cat = withCat ? s.bank.cats[0].id : '';
  P.savePlan(s,r,{cats: cat ? [cat] : [], modifiers: [id(type)]});
  P.pinSpecials(s.game,r,cells[0],cat,id(type));
  C.startGame(s); C.openCell(s,cells[0].id);
  C.confirmSpecial(s.game,750,s.game.teams[0].id);
  return s;
}
test('Точный состав, ручное совмещение и случайное распределение остатка', () => {
  const {s,r,cells,id} = setup(), cats = s.bank.cats.map(q=>q.id);
  const plan = {cats, modifiers:[id('allIn'),id('rule'),id('rule'),id('steal')]};
  P.savePlan(s,r,plan);
  P.pinSpecials(s.game,r,cells[2],cats[1],id('allIn'));
  assert.ok(C.readiness(s).some(e=>e.includes('расставьте')));
  P.distributeSpecials(s,r,false,()=>0.8);
  assert.deepEqual(C.readiness(s),[]);
  const before = C.clone(r);
  P.distributeSpecials(s,r); assert.deepEqual(r,before);
  P.distributeSpecials(s,r,true,()=>0);
  assert.deepEqual(cells[2],P.roundCells(before)[2]);
  assert.deepEqual(cells.map(c=>c.modifierId).filter(Boolean).sort(),[...plan.modifiers].sort());
  assert.deepEqual(cells.map(c=>c.catId).filter(Boolean).sort(),[...cats].sort());
  assert.deepEqual(readBackup(createBackup(s)),s);
  assert.throws(()=>P.pinSpecials(s.game,r,cells[29],cats[1],id('allIn')));
  assert.deepEqual(cells[29].cat,false);
});
test('Уменьшение количества в составе сохраняет ручные экземпляры в первую очередь',()=>{
  const {s,r,cells,id} = setup(), mod=id('rule');
  P.savePlan(s,r,{cats:[],modifiers:[mod,mod,mod]});
  P.pinSpecials(s.game,r,cells[29],'',mod);
  P.distributeSpecials(s,r,false,()=>0);
  P.savePlan(s,r,{cats:[],modifiers:[mod]});
  assert.equal(cells[29].modifierId,mod);
  assert.equal(cells.filter(c=>c.modifier).length,1);
});
test('Один кот на игру, вместимость раунда и исключение кражи для одной команды',()=>{
  const {s,r,id}=setup(), cat=s.bank.cats[0].id;
  P.savePlan(s,r,{cats:[cat],modifiers:[]});
  const other=C.blankRound();other.topics=[C.topicFromTheme(s.bank.themes[0])];s.game.rounds.push(other);
  assert.throws(()=>P.savePlan(s,other,{cats:[cat],modifiers:[]}));
  assert.throws(()=>P.savePlan(s,other,{cats:[],modifiers:Array(6).fill(id('rule'))}));
  s.game.teams=s.game.teams.slice(0,1);
  assert.throws(()=>P.savePlan(s,r,{cats:[],modifiers:[id('steal')]}));
  assert.deepEqual(r.plan,{cats:[cat],modifiers:[]});
});
test('Коты старого пула обходят зарезервированных котов другого раунда',()=>{
  const s=legacyState(), g=s.game, old=g.rounds[0], cat=s.bank.cats[0].id;
  const r=C.blankRound();r.topics=[C.topicFromTheme(s.bank.themes[0])];g.rounds.push(r);
  P.savePlan(s,r,{cats:[cat],modifiers:[]});P.distributeSpecials(s,r);
  C.startGame(s,true);C.openCell(s,P.roundCells(old).find(c=>c.cat).id,false,()=>0);
  assert.notEqual(g.active.question.id,cat);
  C.closeQuestion(g);C.openCell(s,P.roundCells(r).find(c=>c.cat).id);
  assert.equal(g.active.question.id,cat);
});
test('Старое сохранение и JSON получают новые эффекты один раз и сохраняют старые назначения',()=>{
  const s=legacyState();s.bank.modifiers=s.bank.modifiers.filter(m=>m.value!==undefined);delete s.bank.specialDefaults;
  const oldGame=C.clone(s.game);
  const loaded=C.loadState({getItem:()=>JSON.stringify(s)},seedState).state;
  assert.deepEqual(loaded,readBackup(JSON.stringify(s)));
  assert.deepEqual(loaded.game,oldGame);
  assert.equal(loaded.bank.modifiers.length,6);
  loaded.bank.modifiers=loaded.bank.modifiers.filter(m=>m.type!=='rule');
  assert.equal(readBackup(createBackup(loaded)).bank.modifiers.length,5);
  const r=loaded.game.rounds[0], flags=P.roundCells(r).map(c=>[c.cat,c.modifier]);
  P.savePlan(loaded,r,P.draftLayout(loaded,r).plan);
  assert.deepEqual(P.roundCells(r).map(c=>[c.cat,c.modifier]),flags);
  assert.deepEqual(C.readiness(loaded),[]);
});
test('Кот и All in дают ±1000 на первой попытке и перехвате',()=>{
  const s=openEffect('allIn',true),g=s.game,[a,b]=g.teams;
  assert.equal(g.active.price,1000);assert.equal(g.active.answeringTeamId,a.id);
  C.judgeAnswer(g,a.id,false); C.selectAnswering(g,b.id);
  const copy=readBackup(createBackup(s));C.judgeAnswer(copy.game,b.id,true);
  assert.deepEqual(copy.game.teams.map(t=>t.score),[-1000,1000,0]);
});
test('Текстовое правило сохраняет обычную цену при ошибке и перехвате',()=>{
  const s=openEffect('rule'),g=s.game,[a,b]=g.teams;
  C.selectAnswering(g,a.id);C.judgeAnswer(g,a.id,false);
  C.selectAnswering(g,b.id);C.judgeAnswer(g,b.id,true);
  assert.deepEqual(g.teams.map(t=>t.score),[-100,100,0]);
});
test('Перевод использует цену кота, допускает минус, требует соперника и отменяется целиком',()=>{
  const s=openEffect('steal',true), g=s.game,[a,b]=g.teams, undo=new UndoHistory();
  C.judgeAnswer(g,a.id,false); C.selectAnswering(g,b.id);
  const before=C.clone(s);
  for(const target of [undefined,b.id,'missing']) {
    assert.throws(()=>C.judgeAnswer(g,b.id,true,target));
    assert.deepEqual(s,before);
  }
  C.judgeAnswer(g,b.id,true,a.id);
  assert.deepEqual(g.teams.map(t=>t.score),[-1500,750,0]);
  assert.equal(g.active.resolution.opponentId,a.id);assert.equal(g.log.length,3);
  assert.deepEqual(readBackup(createBackup(s)),s);
  assert.throws(()=>C.judgeAnswer(g,b.id,true,a.id));
  undo.record(before,s);assert.deepEqual(undo.undo(),before);
});
test('Переполнение у соперника не меняет счёт ни одной команды',()=>{
  const s=openEffect('steal'),g=s.game,[a,b]=g.teams;
  b.score=Number.MIN_SAFE_INTEGER;C.selectAnswering(g,a.id);const before=C.clone(g);
  assert.throws(()=>C.judgeAnswer(g,a.id,true,b.id));assert.deepEqual(g,before);
});
test('Структурно повреждённое назначение в JSON отклоняется',()=>{
  const s=openEffect('allIn',true);
  P.roundCells(s.game.rounds[0])[0].modifierId='missing';
  assert.throws(()=>readBackup(JSON.stringify(s)));
});
