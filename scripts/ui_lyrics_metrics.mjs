// Ukur warna & posisi elemen lirik untuk mendeteksi teks yang terlalu gelap
// atau komponen yang saling menutupi. node scripts/ui_lyrics_metrics.mjs
import fs from 'node:fs';
import { spawn } from 'node:child_process';

const CHROME = fs.existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  : 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe';
const PORT = 9334;
const PROFILE = 'D:/temp/opencode/cdp_profile_metrics';
const wait = ms => new Promise(r => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio',
  '--window-size=1440,900', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`, '--no-first-run', 'about:blank'
], { stdio: 'ignore' });

let target = null;
for (let i = 0; i < 40 && !target; i++) {
  await wait(250);
  try {
    const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    target = list.find(t => t.type === 'page');
  } catch (_) {}
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let id = 0; const pending = new Map();
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) {
    const p = pending.get(m.id); pending.delete(m.id);
    m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result);
  }
};
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const msgId = ++id; pending.set(msgId, { resolve, reject });
  ws.send(JSON.stringify({ id: msgId, method, params }));
});

await send('Page.enable');
await send('Runtime.enable');
await send('Page.navigate', { url: 'http://127.0.0.1:7180/' });
await wait(6000);

const evaluate = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
  return r.result.value;
};

const out = await evaluate(`
  (async () => {
    const track = { id: 'k1BfsO0mxWQ', title: 'Dan...', artist: 'Sheila On 7', duration: '300', thumbnail: '' };
    player.currentTrack = track;
    if (typeof toggleLyrics === 'function') toggleLyrics(true);
    await new Promise(r => setTimeout(r, 800));
    const btn = document.getElementById('btnToggleChordMode');
    if (btn) btn.click();
    await new Promise(r => setTimeout(r, 1200));
    const res = await fetch('/api/chords?title=' + encodeURIComponent(track.title) + '&artist=' + encodeURIComponent(track.artist));
    const data = await res.json();
    window.lyricsEngine.setDocument({ lines: [
      { time: 0, text: 'Dan, bila esok datang kembali' },
      { time: 6000, text: 'seperti sejak mula dimana kau bisa bercanda' },
      { time: 12000, text: 'dan perlahan kau pun lupakan aku' }
    ] }, track);
    window.lyricsEngine.setChordsData({
      key: data.key, tempo: data.tempo, strumming: data.strumming,
      progression: data.progression || [], lines: data.lines || [],
      introTab: data.intro_tab || [], tuning: data.tuning
    });
    await new Promise(r => setTimeout(r, 600));

    const css = el => {
      if (!el) return null;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        color: s.color, opacity: s.opacity, fill: s.webkitTextFillColor,
        rect: { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), width: Math.round(r.width) }
      };
    };

    const firstLine = document.querySelector('.lyric-item');
    const primary = firstLine ? firstLine.querySelector('.lyric-primary') : null;
    const word = document.querySelector('.word-span:not(.word-singing)');
    const header = document.querySelector('.song-chord-header');
    const bar = document.getElementById('chordModeBar');
    const viewport = document.getElementById('lyricsStreamViewport');

    return {
      header: css(header),
      chordBar: css(bar),
      viewport: css(viewport),
      firstLine: css(firstLine),
      primary: css(primary),
      word: css(word),
      overlapHeaderBar: (() => {
        if (!header || !bar) return null;
        const a = header.getBoundingClientRect(), b = bar.getBoundingClientRect();
        return !(a.bottom < b.top || b.bottom < a.top || a.right < b.left || b.right < a.left);
      })(),
      lineCount: document.querySelectorAll('.lyric-item').length
    };
  })()
`);

ws.close(); chrome.kill();
console.log(JSON.stringify(out, null, 2));
