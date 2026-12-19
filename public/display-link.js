// The URL fragment is local to this pairing. Two games on one PC cannot mix their screens.
export function displayLink({ changed, status, snapshot }) {
  let channel, popup, timer, url, lastSeen = 0, connected = false;
  function send(data) { channel?.postMessage(data); }
  function update(value) {
    if (connected === value) return;
    connected = value;
    changed();
  }
  function sync() {
    if (connected) send({ type: 'screen', view: snapshot() });
  }
  function close() {
    send({ type: 'end' });
    channel?.close();
    channel = null;
    clearInterval(timer);
    url = null;
    popup = null;
    lastSeen = 0;
    update(false);
  }
  function open() {
    if (!channel) {
      const session = crypto.randomUUID();
      url = new URL('./players.html#' + session, location.href);
      channel = new BroadcastChannel('quiz-' + session);
      channel.onmessage = ({ data }) => {
        if (data?.type === 'ready' || data?.type === 'pulse') {
          lastSeen = Date.now();
          if (!connected) update(true);
          else if (data.type === 'ready') sync();
          send({ type: 'ack' });
        } else if (data?.type === 'media' && connected) status(data);
        else if (data?.type === 'bye') update(false);
      };
      timer = setInterval(() => {
        if (connected && Date.now() - lastSeen > 15000) update(false);
      }, 2000);
    }
    if (popup && !popup.closed) popup.focus();
    else popup = window.open(url.href, '_blank', 'popup,width=1120,height=740');
    return !!popup;
  }
  window.addEventListener('pagehide', close);
  return {
    open, close, sync, get connected() { return connected; }, get url() { return url?.href; },
    control(command) { if (connected) send({ type: 'control', command }); }
  };
}
