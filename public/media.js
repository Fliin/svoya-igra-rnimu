export function safeUrl(value) {
  if (!value || typeof value !== 'string') return '';
  try {
    const url = new URL(value);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

const youtubeHosts = new Set([
  'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com',
  'youtu.be', 'www.youtu.be', 'youtube-nocookie.com', 'www.youtube-nocookie.com'
]);

function timeInSeconds(value) {
  if (!value) return 0;
  const parts = value.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/i);
  if (!parts) return 0;
  const seconds = Number(parts[1] || 0) * 3600 + Number(parts[2] || 0) * 60 + Number(parts[3] || 0);
  return Number.isSafeInteger(seconds) ? seconds : 0;
}

function youtubeSource(url) {
  const path = url.pathname.replace(/\/$/, '');
  let id;
  if (url.hostname === 'youtu.be' || url.hostname === 'www.youtu.be') id = path.slice(1);
  else if (path === '/watch') id = url.searchParams.get('v');
  else id = path.match(/^\/(?:shorts|embed|live|v)\/([\w-]+)$/)?.[1];
  if (!id || !/^[\w-]{11}$/.test(id)) return null;

  // Only forward the video and time range. A shared playlist must not start another question.
  const host = url.hostname.endsWith('youtube-nocookie.com') ? 'www.youtube-nocookie.com' : 'www.youtube.com';
  const player = new URL(`https://${host}/embed/${id}?playsinline=1`);
  const link = new URL(`https://www.youtube.com/watch?v=${id}`);
  const params = url.searchParams;
  const start = timeInSeconds(params.get('start') || params.get('t') || new URLSearchParams(url.hash.slice(1)).get('t'));
  const end = timeInSeconds(params.get('end'));
  if (start) {
    player.searchParams.set('start', start);
    link.searchParams.set('t', start + 's');
  }
  if (end > start) player.searchParams.set('end', end);
  return { kind: 'youtube', src: player.href, link: link.href };
}

export function mediaSource(value, kind) {
  const safe = safeUrl(value);
  if (!safe) return null;
  const url = new URL(safe);
  if (youtubeHosts.has(url.hostname)) return youtubeSource(url);
  if (url.hostname !== 'drive.google.com') return { kind, src: safe, link: safe };
  if (url.origin !== 'https://drive.google.com') return null;

  const filePath = /^\/file\/(?:u\/\d+\/)?d\/([\w-]+)(?:\/(?:view|preview|edit))?\/?$/;
  const id = url.pathname.match(filePath)?.[1] || (url.pathname === '/open' ? url.searchParams.get('id') : '');
  if (!id || !/^[\w-]+$/.test(id)) return null;
  const preview = new URL(`/file/d/${id}/preview`, url.origin);
  const resourceKey = url.searchParams.get('resourcekey');
  if (resourceKey) preview.searchParams.set('resourcekey', resourceKey);
  const link = new URL(preview);
  link.pathname = `/file/d/${id}/view`;
  return { kind: 'drive', src: preview.href, link: link.href };
}

export function questionMedia(question, answer = false) {
  const video = answer ? question?.answerVideo : question?.video;
  const image = answer ? question?.answerImage : question?.image;
  if (video) return { kind: 'video', url: video };
  // Older cards may have a YouTube link in the default image field.
  const kind = image && mediaSource(image, 'image')?.kind === 'youtube' ? 'video' : 'image';
  return { kind, url: image || '' };
}

export function mediaIssues(question, { backup = false } = {}) {
  const issues = [];
  for (const [label, image, video] of [
    ['вопроса', question.image, question.video],
    ['ответа', question.answerImage, question.answerVideo]
  ]) {
    if (image && video) issues.push(`для ${label} выберите одну ссылку: картинку или видео`);
    for (const [value, kind, title] of [[image, 'image', 'картинку'], [video, 'video', 'видео']]) {
      if (!value || mediaSource(value, kind)) continue;
      const safe = safeUrl(value);
      if (safe && youtubeHosts.has(new URL(safe).hostname)) {
        // Old backups allowed channel and playlist URLs. Keep them editable after restoring.
        if (!backup) issues.push(`для ${label} нужна ссылка на конкретное видео YouTube`);
      } else {
        issues.push(`некорректная ссылка на ${title} ${label}`);
      }
    }
  }
  return issues;
}
