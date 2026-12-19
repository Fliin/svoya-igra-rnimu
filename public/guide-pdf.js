import { guideFor, mediaFor } from './presentation.js?v=1';
import { selectedSpecials } from './core.js?v=20261218-host';
import { reservedCats } from './specials.js';
import { effectText } from './special-view.js';

const num = n => Number(n).toLocaleString('ru-RU');
const signed = n => (n > 0 ? '+' : '') + num(n);
const colors = { ink:'#093E42', muted:'#4A6667', green:'#116849', amber:'#925515', line:'#CBDCDB' };
function rule(m) {
  if (!m) return '';
  const [value, explanation] = effectText(m, {num,signed});
  return [m.description, ['multiply','fixed'].includes(m.type) ? value + ' · ' + explanation : explanation]
    .filter(Boolean).join(' ');
}

// A row represents the question that will actually be played, not a newer copy in the bank.
export function guideSections(state) {
  const {game} = state, sections = [], resolve = guideFor(state);
  for (const [i, round] of game.rounds.entries()) {
    const label = round.name || 'Раунд ' + (i+1);
    if (!round.topics.length) sections.push({ label, name:'Нет тем', rows:[] });
    for (const topic of round.topics) {
      const rows = topic.cells.map((cell, j) => {
        const {question, effects, modifier} = resolve(round, cell);
        const price = round.prices[j];
        const special = cell.cat && !round.plan && !question;
        return {price, label:num(price), question, effects, rule:rule(modifier),
          missing:special ? 'Вопрос выбирается при открытии. См. общий пул.' : 'Вопрос не назначен',
          cat:cell.cat && modifier?.type !== 'allIn'};
      }).sort((a,b) => a.price - b.price);
      sections.push({label, name:topic.name || 'Тема без названия', rows});
    }
  }
  if (game.rounds.some(r => !r.plan && r.topics.some(t => t.cells.some(c => c.cat || c.modifier)))) {
    const specials = selectedSpecials(state), reserved = reservedCats(game);
    const rows = specials.cats.filter(q => game.catPool.includes(q.id) && !reserved.has(q.id))
      .map((question,i) => ({label:num(i+1), question, effects:['Кот в мешке']}));
    for (const m of specials.modifiers.filter(m => game.modPool.includes(m.id))) {
      rows.push({label:'Эффект', effects:[m.name], rule:rule(m)});
    }
    sections.push({label:'Спецклетки', name:'Общий пул', rows});
  }
  if (game.final?.enabled) {
    const rows = game.final.topics.map((topic,i) => ({label:num(i+1), effects:[topic.name || 'Тема не назначена'],
      question:topic.question, missing:'Вопрос не назначен'}));
    sections.push({label:'Финал', name:'Выбор темы', rows});
  }
  return sections;
}
function linkFor(q, answer) {
  const media = mediaFor(q, answer);
  if (!media) return [];
  const type = {youtube:'YouTube', drive:'Google Диск', video:'Видео', image:'Картинка'}[media.kind];
  return [{text:type + (answer ? ' к ответу' : ' к вопросу'), link:media.link, color:'#11677B',
    decoration:'underline', fontSize:10, margin:[0,3,0,0]}];
}
function entry(row) {
  const q = row.question, stack = [];
  if (row.effects.length) stack.push({text:row.effects.join('   /   '), bold:true, color:colors.amber, margin:[0,0,0,4], fontSize:11});
  if (q) {
    if (q.text) stack.push({text:q.text, fontSize:13, bold:true});
    stack.push(...linkFor(q,false));
    if (q.answer) stack.push({text:[{text:'Ответ   ', bold:true}, q.answer], margin:[0,5,0,0], color:colors.green, fontSize:12});
    stack.push(...linkFor(q,true));
    if (!q.answer && !mediaFor(q,true)) stack.push({text:'Ответ не заполнен', color:colors.amber});
    if (q.comment) stack.push({text:[{text:'Ведущему   ',bold:true},q.comment],margin:[0,5,0,0],color:colors.muted});
  } else if (row.missing) stack.push({text:row.missing, color:colors.muted});
  if (row.cat) stack.push({text:'Стоимость назначает ведущий.', color:colors.amber, fontSize:10, margin:[0,5,0,0]});
  if (row.rule) stack.push({text:row.rule, margin:[0,4,0,0], color:colors.muted, fontSize:10});
  const short = [q?.text,q?.answer,q?.comment,row.rule,...row.effects].filter(Boolean).join('\n');
  // Let unusually long questions flow onto following pages instead of clipping the answer.
  const together = short.length < 700 && short.split('\n').length < 14;
  return {table:{widths:[72,'*'], dontBreakRows:together, body:[[
    {text:row.label, fontSize:row.label.length > 5 ? 13 : 17, color:colors.ink, bold:true},
    {stack}
  ]]}, layout:{
    vLineWidth:()=>0, hLineWidth:i=>i===0?0.7:0, hLineColor:()=>colors.line,
    paddingTop:()=>14, paddingBottom:()=>15, paddingLeft:()=>0, paddingRight:()=>6
  }};
}
export function guideDefinition(state) {
  const title = state.game.title.trim() || 'Своя игра';
  const sections = guideSections(state);
  const content = sections.map((s,index) => ({
    pageBreak:index?'before':undefined,
    stack:[
      {text:s.label, color:colors.amber, fontSize:12, bold:true, margin:[0,0,0,5]},
      {text:s.name, fontSize:26, bold:true, margin:[0,0,0,17]},
      ...s.rows.map(entry)
    ]
  }));
  return {
    info:{title:title + ' · Памятка ведущего', subject:'Раунды, вопросы и ответы'},
    pageSize:'A4', pageMargins:[38,67,38,53],
    defaultStyle:{font:'Roboto', fontSize:11, lineHeight:1.13, color:colors.ink},
    header: {margin:[38,22,38,0], columns:[
      {text:'СВОЯ ИГРА    /    ПАМЯТКА ВЕДУЩЕГО',bold:true,fontSize:9,characterSpacing:.65,width:228},
      {text:title.length>45?title.slice(0,44)+'…':title,alignment:'right',fontSize:10,color:colors.muted}
    ]},
    footer:(page,count) => ({margin:[38,14,38,0],columns:[
      {text:'ТОЛЬКО ДЛЯ ВЕДУЩЕГО',fontSize:9,color:colors.muted,characterSpacing:.6},
      {text:page+'  /  '+count,alignment:'right',bold:true,fontSize:10}
    ]}),
    content:content.length ? content : [{text:'В игре ещё нет раундов.',fontSize:20}]
  };
}
function loadScript(file) {
  return new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = new URL('./vendor/' + file, import.meta.url).href;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}
let library;
export async function downloadGuide(state) {
  library ||= loadScript('pdfmake.min.js').then(() => loadScript('vfs_fonts.js'))
    .catch(error => { library = null; throw error; });
  await library;
  const title = state.game.title.replace(/[^\p{L}\p{N} _-]/gu,'').trim().slice(0,50) || 'Игра';
  const pdf = window.pdfMake.createPdf(guideDefinition(state));
  await new Promise(resolve => pdf.download(title + ' - Памятка ведущего.pdf', resolve));
}
