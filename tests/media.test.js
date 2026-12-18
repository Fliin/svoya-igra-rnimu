import test from 'node:test';
import assert from 'node:assert/strict';
import { loadState, openCell, questionIssues, saveState, startGame } from '../public/core.js';
import { mediaSource, questionMedia } from '../public/media.js';
import { seedState } from '../public/seed.js';
import { EXCEL_HEADERS, applyQuestionImport, createBackup, planQuestionImport, readBackup } from '../public/transfer.js';

const drive = 'https://drive.google.com/file/d/Example_42/view?usp=sharing&resourcekey=0-example';
const mp4 = 'https://files.example.org/answer.mp4';
const youtubeId = 'M7lc1UVf-VE';
const watch = 'https://www.youtube.com/watch?v=' + youtubeId;
const embed = 'https://www.youtube.com/embed/' + youtubeId + '?playsinline=1';

test('YouTube watch, share, Shorts and live URLs embed only the chosen video', () => {
  for (const link of [
    watch + '&list=playlist&autoplay=1',
    'https://youtu.be/' + youtubeId + '?si=example',
    'https://m.youtube.com/watch?v=' + youtubeId,
    'https://youtube.com/shorts/' + youtubeId + '/',
    'https://www.youtube.com/live/' + youtubeId,
    embed
  ]) {
    assert.deepEqual(mediaSource(link, 'video'), { kind: 'youtube', src: embed, link: watch });
  }
  const privateEmbed = embed.replace('youtube.com', 'youtube-nocookie.com');
  assert.equal(mediaSource(privateEmbed, 'video').src, privateEmbed);
  assert.equal(mediaSource(mp4, 'video').kind, 'video');
});

test('YouTube preserves timestamps and valid end times without copying player controls', () => {
  for (const suffix of ['&t=1m5s', '&start=65', '#t=65s']) {
    assert.deepEqual(mediaSource(watch + suffix, 'video'), {
      kind: 'youtube', src: embed + '&start=65', link: watch + '&t=65s'
    });
  }
  assert.equal(mediaSource(embed + '&start=2&end=15&controls=0', 'video').src, embed + '&start=2&end=15');
  assert.equal(mediaSource(watch + '&t=1h&end=1', 'video').src, embed + '&start=3600');
  assert.equal(mediaSource(watch + '&t=invalid', 'video').src, embed);
});

test('Only supported YouTube hosts and individual video IDs can create an iframe', () => {
  assert.equal(mediaSource('https://youtube.com.evil.example/watch?v=' + youtubeId, 'video').kind, 'video');
  assert.equal(mediaSource('https://user@youtube.com/watch?v=' + youtubeId, 'video'), null);
  assert.equal(mediaSource('https://youtu.be/' + youtubeId + '/extra', 'video'), null);
  assert.equal(mediaSource('https://youtube.com/watch?v=short', 'video'), null);
  const playlist = 'https://youtube.com/playlist?list=example';
  assert.equal(mediaSource(playlist, 'video'), null);
  const state = seedState();
  state.bank.themes[0].questions[0].video = playlist;
  const restored = readBackup(createBackup(state)).bank.themes[0].questions[0];
  assert.equal(restored.video, playlist);
  assert.ok(questionIssues(restored).some(issue => issue.includes('YouTube')));
});

test('YouTube question and answer links survive Excel and JSON, including older image fields', () => {
  const state = seedState();
  const short = 'https://youtu.be/' + youtubeId + '?t=5';
  const row = ['Ролики', '', '', '', '', short, watch];
  const plan = planQuestionImport([EXCEL_HEADERS, row], state.bank);
  assert.deepEqual(plan.errors, []);
  assert.equal(applyQuestionImport(state, plan), 1);
  const q = readBackup(createBackup(state)).bank.themes.at(-1).questions[0];
  for (const question of [q, { image: short, answerImage: watch }]) {
    assert.deepEqual(questionIssues(question), []);
    assert.deepEqual(questionMedia(question), { kind: 'video', url: short });
    assert.deepEqual(questionMedia(question, true), { kind: 'video', url: watch });
  }
});

test('Drive uses the file preview and retains the resource key', () => {
  const expected = {
    kind: 'drive',
    src: 'https://drive.google.com/file/d/Example_42/preview?resourcekey=0-example',
    link: 'https://drive.google.com/file/d/Example_42/view?resourcekey=0-example'
  };
  assert.deepEqual(mediaSource(drive, 'video'), expected);
  assert.deepEqual(mediaSource('https://drive.google.com/open?id=Example_42&resourcekey=0-example', 'image'), expected);
  assert.equal(mediaSource('https://drive.google.com/file/u/0/d/Example_42/preview', 'image').kind, 'drive');
  assert.equal(mediaSource('https://drive.google.com.evil.example/file/d/Example_42/view', 'video').kind, 'video');
  assert.equal(mediaSource('https://drive.google.com/drive/folders/Example_42', 'video'), null);
  assert.equal(mediaSource('javascript:alert(1)', 'video'), null);
});

test('Video-only questions work and transfer the active question and answer URLs', () => {
  const state = seedState();
  const cell = state.game.rounds[0].topics[0].cells[0];
  Object.assign(cell.question, { text: '', answer: '', video: drive, answerVideo: mp4 });
  assert.deepEqual(questionIssues(cell.question), []);
  startGame(state);
  openCell(state, cell.id);
  const restored = readBackup(createBackup(state));
  assert.deepEqual(questionMedia(restored.game.active.question), { kind: 'video', url: drive });
  assert.deepEqual(questionMedia(restored.game.active.question, true), { kind: 'video', url: mp4 });
  let saved;
  const storage = { setItem: (_, value) => { saved = value; }, getItem: () => saved };
  assert.ok(saveState(storage, restored));
  assert.deepEqual(loadState(storage, seedState).state, restored);
  restored.game.active.question.video = 'javascript:alert(1)';
  assert.throws(() => readBackup(JSON.stringify(restored)), /некорректная ссылка на видео/);
});

test('Excel imports media-only rows and detects duplicate or conflicting media', () => {
  const state = seedState();
  const row = ['Видеовопросы', '', '', '', 'https://files.example.org/answer.png', drive, ''];
  const rows = [EXCEL_HEADERS, row];
  const plan = planQuestionImport(rows, state.bank);
  assert.deepEqual(plan.errors, []);
  assert.equal(applyQuestionImport(state, plan), 1);
  const question = state.bank.themes.at(-1).questions[0];
  assert.equal(question.video, drive);
  assert.equal(question.answerImage, row[4]);
  assert.equal(planQuestionImport(rows, state.bank).duplicates, 1);
  const invalid = [...row];
  invalid[3] = 'https://files.example.org/question.png';
  assert.match(planQuestionImport([EXCEL_HEADERS, invalid], state.bank).errors[0], /выберите одну ссылку/);
});
