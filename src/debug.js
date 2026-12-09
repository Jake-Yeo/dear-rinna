// On-screen diagnostics for phones, where there's no console to look at: open the site with ?debug=1
// and a panel at the bottom shows what's happening (sound, the opening screen, any errors).
const on = new URLSearchParams(location.search).has('debug');
export const dbg = { on, log() {} };

if (on) {
  const t0 = performance.now(), lines = [], ctxs = [];
  const stamp = () => ((performance.now() - t0) / 1000).toFixed(1) + 's';
  dbg.log = (...a) => { lines.push(stamp() + '  ' + a.join(' ')); if (lines.length > 30) lines.shift(); };

  // watch every sound engine the page makes
  const AC = window.AudioContext || window.webkitAudioContext;
  if (AC) {
    const Watched = class extends AC {
      constructor(...a) {
        super(...a);
        ctxs.push(this);
        dbg.log('sound engine created:', this.state, this.sampleRate + 'Hz');
        this.addEventListener?.('statechange', () => dbg.log('sound engine →', this.state));
      }
    };
    window.AudioContext = Watched;
    if (window.webkitAudioContext) window.webkitAudioContext = Watched;
  }
  addEventListener('error', e => dbg.log('ERROR', e.message, e.filename ? e.filename.split('/').pop() + ':' + e.lineno : ''), true);
  addEventListener('unhandledrejection', e => dbg.log('ERROR (promise)', e.reason && (e.reason.message || e.reason)));
  addEventListener('pageshow', e => dbg.log('pageshow', e.persisted ? '(restored from cache)' : ''));
  addEventListener('pagehide', () => dbg.log('pagehide'));
  document.addEventListener('visibilitychange', () => dbg.log('visibility', document.visibilityState));
  dbg.log('url', location.href.replace(/#.*/, ''));
  dbg.log((navigator.userAgent.match(/OS [\d_]+|Version\/[\d.]+|Chrome\/[\d.]+|CriOS\/[\d.]+|FBAN|Instagram|WhatsApp|Line/g) || [navigator.userAgent.slice(0, 60)]).join(' '));

  const el = document.createElement('pre');
  el.style.cssText = 'position:fixed;left:6px;right:6px;bottom:6px;z-index:99;max-height:46vh;overflow:auto;margin:0;padding:8px;' +
    'background:rgba(0,0,0,.85);color:#9f9;font:11px/1.35 ui-monospace,Menlo,monospace;white-space:pre-wrap;border-radius:6px';
  const status = () => {
    const g = document.getElementById('gate');
    const s = navigator.audioSession ? navigator.audioSession.type : 'n/a';
    const c = ctxs.map(x => `${x.state} t=${x.currentTime.toFixed(1)}`).join(', ') || 'none yet';
    return `NOW  opening screen: ${g ? (g.classList.contains('show') ? 'showing' : 'hidden') : '?'} | sound engine: ${c} | audioSession: ${s}`;
  };
  const draw = () => { el.textContent = status() + '\n' + lines.join('\n'); };
  const mount = () => { document.body.append(el); draw(); setInterval(draw, 400); };
  if (document.body) mount(); else addEventListener('DOMContentLoaded', mount);
}
