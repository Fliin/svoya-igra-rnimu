let youtube;
function youtubeAPI() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!youtube) youtube = new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = () => resolve(window.YT);
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = reject;
    document.head.append(script);
  });
  return youtube;
}

export function mountPlayer(container, media, report) {
  const frame = media.kind === 'youtube' || media.kind === 'drive';
  const element = document.createElement(frame ? 'iframe' : media.kind === 'video' ? 'video' : 'img');
  let active = true, yt, ready = false;
  const notify = msg => { if (active) report(msg); };
  const failed = () => {
    notify('Медиа не загрузилось. Откройте ссылку на ноутбуке для проверки.');
    if (active) container.textContent = 'Медиа недоступно';
  };
  const manual = () => notify('Нажмите Play в окне игроков, затем управляйте с ноутбука.');
  const url = new URL(media.src);
  if (frame) {
    element.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
    element.allowFullscreen = true;
    element.title = 'Медиа';
    element.referrerPolicy = 'strict-origin-when-cross-origin';
    if (media.kind === 'youtube') {
      url.searchParams.set('enablejsapi','1');
      url.searchParams.set('origin', location.origin);
    }
  } else {
    element.onerror = failed;
    if (media.kind === 'video') {
      element.controls = true;
      element.playsInline = true;
      element.onplaying = () => notify('Воспроизведение');
      element.onpause = () => notify('На паузе');
      element.onended = () => notify('Видео завершено');
    } else element.alt = '';
  }
  element.src = url.href;
  container.append(element);
  if (media.kind === 'youtube') {
    youtubeAPI().then(YT => {
      if (!active) return;
      yt = new YT.Player(element, { events: {
        onReady() { ready = true; notify('Плеер готов'); },
        onStateChange({ data }) {
          const label = {0:'Видео завершено',1:'Воспроизведение',2:'На паузе',3:'Загрузка…'}[data];
          if (label) notify(label);
        },
        onAutoplayBlocked: manual,
        onError() { notify('YouTube не открыл видео. Проверьте ссылку и доступ к ролику.'); }
      } });
    }).catch(() => notify('Управляйте роликом в окне игроков.'));
  }
  return {
    control(command) {
      if (media.kind === 'youtube') {
        if (!ready) return notify('Плеер загружается. При необходимости нажмите Play в окне игроков.');
        if (command === 'restart') yt.seekTo(Number(url.searchParams.get('start')) || 0, true);
        if (command === 'pause') yt.pauseVideo();
        else yt.playVideo();
      } else if (media.kind === 'video') {
        if (command === 'restart') element.currentTime = 0;
        if (command === 'pause') element.pause();
        else element.play().catch(manual);
      }
    },
    dispose() {
      active = false;
      if (media.kind === 'video') element.pause();
      yt?.destroy();
    }
  };
}
