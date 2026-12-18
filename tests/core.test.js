import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../public/core.js';
import { seedState } from '../public/seed.js';
import { createBackup, readBackup } from '../public/transfer.js';
import { legacyState } from './helpers.js';
const allCells=s=>s.game.rounds.flatMap(r=>r.topics.flatMap(t=>t.cells));
const regular=s=>allCells(s).find(c=>!c.cat&&!c.modifier);
const combined=s=>allCells(s).find(c=>c.cat&&c.modifier);
test('Демонстрационная игра полностью готова',()=>{const s=seedState();assert.deepEqual(C.readiness(s),[]);assert.equal(allCells(s).length,30);});
test('Неполная игра не запускается, но репетиция разрешена',()=>{const s=seedState();s.game=C.newGame();assert.throws(()=>C.startGame(s));C.startGame(s,true);assert.equal(s.game.started,true);});
test('Проверки цен, команд, размеров поля и пустых ответов',()=>{
  const s=seedState();s.game.teams[1].name=s.game.teams[0].name;s.game.rounds[0].prices[2]=0;
  s.game.rounds[0].topics.push(C.clone(s.game.rounds[0].topics[0]));regular(s).question.answer='';
  const errors=C.readiness(s).join(' ');assert.match(errors,/Названия команд/);assert.match(errors,/5 положительных/);assert.match(errors,/до 6 тем/);assert.match(errors,/нет текста, картинки или видео ответа/);
});
test('Тема резервируется сразу, даже без вопросов и после переименования на поле',()=>{
  const s=seedState(), first=C.blankRound('Начало'), second=C.blankRound('Продолжение');
  s.game.rounds=[first,second];
  const [a,b]=s.bank.themes;
  C.addRoundTopic(s,first.id,a.id);
  first.topics[0].name='Название для игроков';
  assert.deepEqual(C.roundThemeUsage(s.game).get(a.id).rounds,['Начало']);
  for(const round of [first,second]) {
    assert.throws(()=>C.addRoundTopic(s,round.id,a.id),/уже выбрана.*Начало/);
  }
  assert.equal(first.topics.length,1);
  assert.equal(second.topics.length,0);
  C.addRoundTopic(s,second.id,b.id);
  assert.throws(()=>C.addRoundTopic(s,first.id,b.id),/уже выбрана.*Продолжение/);
});
test('Удаление темы или всего раунда освобождает тему для другого раунда',()=>{
  const s=seedState(), first=s.game.rounds[0], second=C.blankRound('Раунд 2');
  s.game.rounds.push(second);
  const {themeId}=first.topics.shift();
  assert.equal(C.roundThemeUsage(s.game).has(themeId),false);
  C.addRoundTopic(s,second.id,themeId);
  assert.equal(second.topics[0].themeId,themeId);
  s.game.rounds.pop();
  C.addRoundTopic(s,first.id,themeId);
  assert.equal(first.topics.length,6);
});
test('Старые повторы тем сохраняются в JSON и видны до старта даже при разных вопросах',()=>{
  const s=seedState(), r=C.blankRound('Разминка');
  const copy=C.topicFromTheme(s.bank.themes[0],true);
  for(const cell of copy.cells) cell.questionId=cell.question.id=C.uid();
  r.topics.push(copy);
  s.game.rounds.push(r);
  const restored=readBackup(createBackup(s));
  assert.equal(restored.game.rounds[1].topics[0].themeId,copy.themeId);
  const errors=C.readiness(restored);
  assert.equal(errors.length,1);
  assert.match(errors[0],/выбрана несколько раз.*Раунд 1.*Разминка/);
  assert.throws(()=>C.startGame(restored),/не готова/);
  restored.game.rounds.pop();
  assert.deepEqual(C.readiness(restored),[]);
});
test('Один вопрос нельзя назначить в разные раунды даже в разных темах',()=>{
  const s=seedState(), r=C.blankRound('Раунд 2');
  const theme={...s.bank.themes[0],id:C.uid(),name:'Другая тема'};
  r.topics=[C.topicFromTheme(theme,true)];s.game.rounds.push(r);
  assert.match(C.readiness(s).join(' '),/вопрос повторяется/);
  assert.throws(()=>C.assignQuestion(s.game,r.topics[0].cells[0].id,s.bank.themes[0].questions[0]),/уже назначен/);
});
test('Верный ответ начисляется один раз, сразу открывается ответ',()=>{
  const s=seedState(), id=regular(s).id, t=s.game.teams[0];C.startGame(s);C.openCell(s,id);
  assert.throws(()=>C.judgeAnswer(s.game,t.id,true));C.selectAnswering(s.game,t.id);
  assert.equal(C.judgeAnswer(s.game,t.id,true),100);assert.equal(t.score,100);assert.equal(s.game.active.stage,'answer');
  assert.throws(()=>C.judgeAnswer(s.game,t.id,true));assert.equal(t.score,100);assert.equal(s.game.log.length,1);
  C.closeQuestion(s.game);assert.equal(C.findCell(s.game,id).cell.played,true);assert.throws(()=>C.openCell(s,id));
});
test('Неверный ответ сразу списывает баллы, блокирует команду и разрешает перехват',()=>{
  const s=seedState();C.startGame(s);C.openCell(s,regular(s).id);const [first,second]=s.game.teams;
  C.selectAnswering(s.game,first.id);C.judgeAnswer(s.game,first.id,false);
  assert.equal(first.score,-100);assert.equal(s.game.active.stage,'question');assert.equal(s.game.active.answeringTeamId,'');
  assert.throws(()=>C.selectAnswering(s.game,first.id));assert.throws(()=>C.judgeAnswer(s.game,first.id,false));
  C.selectAnswering(s.game,second.id);C.judgeAnswer(s.game,second.id,true);assert.equal(second.score,100);assert.equal(first.score,-100);
});
test('Кот и модификатор учитываются при оценке; первой отвечает назначенная команда',()=>{
  const s=seedState();s.game.modPool=[s.bank.modifiers[0].id];C.startGame(s);C.openCell(s,combined(s).id,false,()=>0);
  const a=s.game.active,[first,second]=s.game.teams;assert.equal(a.stage,'special');assert.ok(a.modifier);assert.equal(s.game.usedCats.length,1);
  assert.throws(()=>C.confirmSpecial(s.game,0,first.id));assert.throws(()=>C.confirmSpecial(s.game,750,''));
  C.confirmSpecial(s.game,750,first.id);assert.equal(a.stage,'question');assert.equal(a.answeringTeamId,first.id);
  assert.throws(()=>C.selectAnswering(s.game,second.id));C.judgeAnswer(s.game,first.id,false);assert.equal(first.score,-1500);
  C.selectAnswering(s.game,second.id);C.judgeAnswer(s.game,second.id,true);assert.equal(second.score,1500);
});
test('Коты не повторяются, модификаторы повторяются',()=>{
  const s=legacyState();const cells=allCells(s);s.game.modPool=[s.bank.modifiers[0].id];
  for(let i=0;i<3;i++){cells[i].cat=true;cells[i].modifier=true;}
  for(const c of cells.slice(3))c.cat=false;
  C.startGame(s);const qids=[], mids=[];
  for(let i=0;i<3;i++){C.openCell(s,cells[i].id,false,()=>0);qids.push(s.game.active.question.id);mids.push(s.game.active.modifier.id);C.closeQuestion(s.game);}
  assert.equal(new Set(qids).size,3);assert.equal(new Set(mids).size,1);
});
test('Недостаточный пул котов и некорректный модификатор блокируют старт',()=>{
  const s=legacyState();s.game.catPool=[];assert.match(C.readiness(s).join(' '),/разных вопросов/);
  s.bank.modifiers[0].value=0;assert.match(C.readiness(s).join(' '),/некорректный модификатор/);
});
test('Условия фиксированных эффектов и множители работают для обоих знаков',()=>{
  assert.equal(C.scoreDelta(300,{type:'multiply',value:2},-1),-600);
  assert.equal(C.scoreDelta(300,{type:'multiply',value:.5},1),150);
  assert.equal(C.scoreDelta(300,{type:'fixed',value:100,on:'loss'},-1),-200);
  assert.equal(C.scoreDelta(300,{type:'fixed',value:100,on:'loss'},1),300);
  assert.equal(C.scoreDelta(300,{type:'fixed',value:-50,on:'win'},1),250);
  assert.equal(C.scoreDelta(300,{type:'fixed',value:100,on:'always'},1),400);
});
test('Ручная корректировка не учитывает модификатор и не восстанавливает клетку',()=>{
  const s=seedState();C.startGame(s);const id=regular(s).id;C.openCell(s,id);C.closeQuestion(s.game);C.setScore(s.game,s.game.teams[0].id,-123);
  assert.equal(s.game.teams[0].score,-123);assert.equal(C.findCell(s.game,id).cell.played,true);assert.throws(()=>C.setScore(s.game,s.game.teams[0].id,NaN));
});
test('Редактирование банка не меняет копию в игре и зафиксированные пулы',()=>{
  const s=legacyState(),cell=regular(s),original=cell.question.text;C.startGame(s);
  s.bank.themes[0].questions[0].text='Другая формулировка';s.bank.cats.length=0;s.bank.modifiers.length=0;
  assert.equal(cell.question.text,original);assert.equal(C.selectedSpecials(s).cats.length,3);assert.equal(C.selectedSpecials(s).modifiers.length,3);
});
test('Редактировать можно только неоткрытые клетки, в том числе после старта',()=>{
  const s=seedState(),cell=regular(s);C.startGame(s);C.openCell(s,cell.id);assert.throws(()=>C.editableCell(s.game,cell.id));
  C.closeQuestion(s.game);assert.throws(()=>C.editableCell(s.game,cell.id));
  const next=allCells(s).find(c=>!c.played);C.editableCell(s.game,next.id).cell.question.text='Уточнение';assert.equal(next.question.text,'Уточнение');
});
test('Репетиция полностью изолирована от настоящего прогресса и банка',()=>{
  const real=seedState();C.startGame(real);C.openCell(real,combined(real).id);real.bank.modifiers=[];
  const before=JSON.stringify(real), copy=C.rehearsalState(real);
  assert.deepEqual(copy.game.specialBank,real.game.specialBank);
  C.openCell(copy,regular(copy).id,true);C.selectAnswering(copy.game,copy.game.teams[0].id);C.judgeAnswer(copy.game,copy.game.teams[0].id,true);C.closeQuestion(copy.game);copy.bank.themes[0].name='Проба';
  assert.equal(JSON.stringify(real),before);
});
test('Сохранение восстанавливает активный спецвопрос без повторного розыгрыша',()=>{
  const s=seedState(),store=new Map(),storage={setItem:(k,v)=>store.set(k,v),getItem:k=>store.get(k)};
  C.startGame(s);C.openCell(s,combined(s).id);C.saveState(storage,s);const restored=C.loadState(storage,seedState);
  assert.deepEqual(restored.state,s);assert.equal(restored.state.game.usedCats.length,1);assert.equal(restored.state.game.active.stage,'special');
});
test('Ошибки хранилища и повреждённые данные возвращаются явно',()=>{
  assert.equal(C.saveState({setItem(){throw Error();}},seedState()),false);
  const result=C.loadState({getItem:()=>'{bad'},seedState);assert.ok(result.warning);assert.equal(result.state.version,1);
});
test('Закрытие без баллов, завершение и сброс сохраняют банк и поле',()=>{
  const s=seedState(),bank=JSON.stringify(s.bank),id=regular(s).id;C.startGame(s);C.openCell(s,id);C.closeQuestion(s.game);
  assert.equal(s.game.teams[0].score,0);C.finishGame(s.game);assert.equal(s.game.finished,true);C.resetGame(s);
  assert.equal(JSON.stringify(s.bank),bank);assert.equal(s.game.started,false);assert.equal(allCells(s).length,30);assert.equal(allCells(s).filter(c=>c.played).length,0);
});
test('Картинки допускаются без текста; активные URL блокируются',()=>{
  assert.deepEqual(C.questionIssues({text:'',image:'https://example.com/q.png',answer:'',answerImage:'https://example.com/a.png'}),[]);
  assert.equal(C.safeUrl('javascript:alert(1)'), '');assert.equal(C.safeUrl('data:text/html,x'),'');assert.equal(C.safeUrl('/relative.png'),'');
});
test('Неудачное открытие спецклетки не расходует кота',()=>{
  const s=seedState();C.startGame(s);s.game.specialBank.modifiers=[];
  assert.throws(()=>C.openCell(s,combined(s).id));assert.deepEqual(s.game.usedCats,[]);assert.equal(s.game.active,null);
});
test('Структурно повреждённое сохранение не ломает запуск',()=>{
  const s=seedState();s.game.rounds[0].topics[0].cells=null;
  assert.ok(C.loadState({getItem:()=>JSON.stringify(s)},seedState).warning);
});
test('Новое название сохраняет прежний прогресс и пользовательские названия',()=>{
  const s=seedState();s.game.title='Своя игра · РНИМУ';C.startGame(s);C.openCell(s,regular(s).id);
  C.selectAnswering(s.game,s.game.teams[0].id);C.judgeAnswer(s.game,s.game.teams[0].id,true);C.closeQuestion(s.game);
  const expected=C.clone(s);expected.game.title=C.DEFAULT_GAME_TITLE;
  assert.deepEqual(C.loadState({getItem:()=>JSON.stringify(s)},seedState).state,expected);
  s.game.title='Наш особенный вечер';
  assert.deepEqual(C.loadState({getItem:()=>JSON.stringify(s)},seedState).state,s);
});
