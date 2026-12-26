// Audit tata letak: cari elemen yang meluber keluar viewport atau terpotong
// oleh induk ber-overflow. Pemakaian: node scripts/ui_audit.mjs [lebar] [tinggi]
import fs from 'node:fs';
import { spawn } from 'node:child_process';

const CHROME = fs.existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  : 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe';
const PORT = 9336;
const PROFILE = 'D:/temp/opencode/cdp_profile_audit';
const WIDTH = Number(process.argv[2] || 1440);
const HEIGHT = Number(process.argv[3] || 900);
const wait = ms => new Promise(r => setTimeout(r, ms));

const chrome = spawn(CHROME, [
  '--headless=new', '--disable-gpu', '--mute-audio', '--hide-scrollbars',
  `--window-size=${WIDTH},${HEIGHT}`, `--remote-debugging-port=${PORT}`,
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
if (!target) { chrome.kill(); throw new Error('CDP tidak siap'); }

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

const evaluate = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description || ''));
  return r.result.value;
};

await send('Page.enable');
await send('Runtime.enable');
await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: WIDTH < 700 });
await send('Page.navigate', { url: 'http://127.0.0.1:7180/?audit=' + Date.now() });
await wait(6500);

const AUDIT_FN = `
  (() => {
    const vw = window.innerWidth, vh = window.innerHeight;
    const skip = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'HEAD', 'TITLE', 'HTML', 'BODY']);
    const issues = [];
    const overflowParents = [];
    const all = [...document.body.querySelectorAll('*')];
    for (const el of all) {
      if (skip.has(el.tagName)) continue;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || Number(s.opacity) === 0) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const id = el.id ? '#' + el.id : '';
      const cls = (typeof el.className === 'string' ? el.className : '').split(/\\s+/).filter(Boolean).slice(0, 3).join('.');
      const label = el.tagName.toLowerCase() + id + (cls ? '.' + cls : '');
      // Elemen yang keluar dari viewport (kanan/kiri), abaikan yang memang scroller
      const scrollable = s.overflowX === 'auto' || s.overflowX === 'scroll' || s.overflowX === 'hidden';
      if (!scrollable && (r.right > vw + 1.5 || r.left < -1.5)) {
        issues.push({ type: 'viewport', label, left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), vw });
      }
      // Elemen terpotong oleh induk yang overflow hidden tanpa scroll
      const parent = el.parentElement;
      if (parent && parent !== document.body && el.tagName !== 'CANVAS') {
        const ps = getComputedStyle(parent);
        const pr = parent.getBoundingClientRect();
        const clippedX = (ps.overflowX === 'hidden' || ps.overflowX === 'clip');
        const clippedY = (ps.overflowY === 'hidden' || ps.overflowY === 'clip');
        if (clippedX && (r.right > pr.right + 2 || r.left < pr.left - 2)) {
          issues.push({ type: 'clipX', label, parent: parent.tagName.toLowerCase() + (parent.id ? '#' + parent.id : '') + (typeof parent.className === 'string' && parent.className ? '.' + parent.className.split(/\\s+/)[0] : ''), overflow: Math.round(Math.max(r.right - pr.right, pr.left - r.left)) });
        }
        if (clippedY && r.bottom > pr.bottom + 2) {
          issues.push({ type: 'clipY', label, parent: parent.tagName.toLowerCase() + (parent.id ? '#' + parent.id : ''), overflow: Math.round(r.bottom - pr.bottom) });
        }
      }
      if (el.scrollWidth > el.clientWidth + 4 && !scrollable && s.overflowX === 'visible') {
        overflowParents.push({ label, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth });
      }
    }
    // Dedupe
    const seen = new Set();
    const uniq = issues.filter(i => {
      const k = i.type + '|' + i.label + '|' + (i.parent || '');
      if (seen.has(k)) return false; seen.add(k); return true;
    });
    return { vw, vh, count: uniq.length, issues: uniq.slice(0, 40), scrollOverflow: overflowParents.slice(0, 15) };
  })()
`;

const report = { size: `${WIDTH}x${HEIGHT}`, views: {} };

const views = ['home', 'search', 'charts', 'radio', 'downloads', 'favorites', 'history', 'smart-playlists', 'lastfm', 'themes', 'widgets', 'offline', 'visualizer', 'collab', 'statistics', 'settings'];

for (const v of views) {
  const clicked = await evaluate(`
    (() => {
      const btn = document.querySelector('.nav-item[data-view="${v}"]') || document.querySelector('.mobile-nav-btn[data-tab="${v}"]');
      if (!btn) return false;
      btn.click();
      return true;
    })()
  `);
  if (!clicked) { report.views[v] = 'nav-tidak-ada'; continue; }
  await wait(v === 'statistics' ? 2200 : 900);
  report.views[v] = await evaluate(AUDIT_FN);
}

// Lirik + panel AI: pakai jalur UI nyata (klik tombol lirik di dock setelah
// memutar trek pertama), bukan variabel internal yang cakupannya berbeda.
try {
  await evaluate(`
    (() => {
      const firstRow = document.querySelector('#view-search .track-row, .track-row');
      if (firstRow) firstRow.click();
      const lyr = document.getElementById('btnDockLyrics') || document.getElementById('btnLyricsToggle');
      if (lyr) lyr.click();
      return true;
    })()
  `);
  await wait(2500);
  report.lyrics = await evaluate(AUDIT_FN);
  const aiShot = await send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(`D:/temp/opencode/audit_lyrics_${WIDTH}.png`, Buffer.from(aiShot.data, 'base64'));
} catch (e) {
  report.lyrics = 'dilewati: ' + e.message;
}

ws.close();
chrome.kill();
fs.writeFileSync(`D:/temp/opencode/audit_report_${WIDTH}.json`, JSON.stringify(report, null, 2));
const summary = Object.entries(report.views).map(([k, v]) => `${k}=${typeof v === 'string' ? v : v.count}`).join(' ');
console.log(`audit ${WIDTH}x${HEIGHT}: ${summary}`);
