// Mengemudikan Chrome headless lewat CDP untuk memeriksa UI Rushtify.
// Pemakaian: node scripts/ui_probe.mjs [langkah]
// Langkah: wrapped | lyrics-chord | more-menu
import fs from 'node:fs';
import { spawn } from 'node:child_process';

const CHROME = fs.existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')
  ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
  : 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe';
const PORT = 9333;
const PROFILE = 'D:/temp/opencode/cdp_profile';
const OUT_DIR = 'D:/temp/opencode';

function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

async function main() {
  const step = process.argv[2] || 'wrapped';
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio',
    '--window-size=1440,900',
    // Tanpa flag ini Chrome headless membekukan frame saat halaman tidak
    // fokus, sehingga transisi CSS terlihat melompat ketika diperiksa.
    '--disable-background-timer-throttling',
    '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding',
    '--disable-features=CalculateNativeWinOcclusion',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    '--no-first-run', '--no-default-browser-check',
    'about:blank'
  ], { stdio: 'ignore' });

  let target = null;
  for (let i = 0; i < 40; i++) {
    await wait(250);
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await r.json();
      target = list.find(t => t.type === 'page');
      if (target) break;
    } catch (_) {}
  }
  if (!target) { chrome.kill(); throw new Error('Chrome CDP tidak siap'); }

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });

  let id = 0;
  const pending = new Map();
  const consoleErrors = [];
  const failedUrls = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.method === 'Network.responseReceived' && msg.params.response.status >= 400) {
      failedUrls.push(msg.params.response.status + ' ' + msg.params.response.url.slice(0, 160));
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params && msg.params.exceptionDetails;
      consoleErrors.push((d && (d.exception && d.exception.description || d.text)) || 'unknown exception');
    }
    if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      consoleErrors.push('log: ' + msg.params.entry.text);
    }
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const msgId = ++id;
    pending.set(msgId, { resolve, reject });
    ws.send(JSON.stringify({ id: msgId, method, params }));
  });

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', { cacheDisabled: true });
  await send('Page.navigate', { url: 'http://127.0.0.1:7180/?v=' + Date.now() });
  await wait(6000);

  const evaluate = async (expr) => {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + JSON.stringify(r.exceptionDetails.exception?.description || ''));
    return r.result.value;
  };

  const screenshot = async (name) => {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(`${OUT_DIR}/${name}.png`, Buffer.from(r.data, 'base64'));
    return `${OUT_DIR}/${name}.png`;
  };

  const report = {};

  if (step === 'wrapped') {
    report.open = await evaluate(`
      (() => ({
        nav: !!document.getElementById('btnOpenWrappedModal'),
        modal: !!document.getElementById('modalRushtifyWrapped')
      }))()
    `);
    report.called = await evaluate(`
      (() => {
        if (typeof openRushtifyWrapped === 'function') { openRushtifyWrapped(); return 'openRushtifyWrapped'; }
        const btn = document.getElementById('btnOpenWrappedModal');
        if (btn) { btn.click(); return 'clicked'; }
        return null;
      })()
    `);
    await wait(4500);
    report.modalVisible = await evaluate(`
      (() => {
        const m = document.getElementById('modalRushtifyWrapped');
        if (!m) return 'no-modal';
        const cs = getComputedStyle(m);
        return { display: cs.display, visibility: cs.visibility, opacity: cs.opacity, classes: m.className };
      })()
    `);
    report.stats = await evaluate(`
      (() => {
        const pick = id => (document.getElementById(id) || {}).textContent || null;
        return {
          year: pick('wrappedHeaderYear'),
          minutes: pick('wrappedHeroMinutes'),
          totalSongs: pick('wrappedTotalSongs'),
          totalTime: pick('wrappedTotalTime'),
          uniqueSongs: pick('wrappedUniqueSongs'),
          uniqueArtists: pick('wrappedUniqueArtists'),
          topArtist: pick('wrappedTopArtist'),
          topArtistPlays: pick('wrappedTopArtistPlays'),
          highlight: pick('wrappedHighlightTrack'),
          yearOptions: [...document.querySelectorAll('#wrappedYearSelect option')].map(o => o.value)
        };
      })()
    `);
    report.shot = await screenshot('ui_wrapped');
  }

  // Membuka modal Rewind lalu memotret setiap tab untuk memeriksa tinggi & potongan.
  if (step === 'rewind-hint') {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?rh=' + Date.now() });
    await wait(6500);
    await evaluate(`(() => { document.getElementById('btnOpenWrappedModal').click(); return true; })()`);
    const read = async (label) => evaluate(`
      (() => {
        const w = document.getElementById('wrappedScenes');
        const h = document.querySelector('.rewind-scene-hint');
        return { label: '${label}', cls: w.className, scroll: w.scrollHeight, client: w.clientHeight,
          diff: w.scrollHeight - w.clientHeight, hintVis: getComputedStyle(h).visibility, hintH: Math.round(h.getBoundingClientRect().height),
          shellH: Math.round(document.querySelector('.rewind-shell').getBoundingClientRect().height) };
      })()
    `);
    report.a = [];
    for (const t of [200, 700, 1400, 2500]) {
      await wait(t === 200 ? 200 : 500);
      report.a.push(await read('t' + t));
    }
    report.manual = await evaluate(`(() => { const w = document.getElementById('wrappedScenes'); w.classList.toggle('is-scrollable', w.scrollHeight - w.clientHeight > 4); return true; })()`);
    report.after = await read('manual');
    report.parts = await evaluate(`
      (() => {
        const w = document.getElementById('wrappedScenes');
        const sc = document.querySelector('.rewind-scene.active');
        const wr = w.getBoundingClientRect();
        const kids = [...sc.children].map(el => {
          const r = el.getBoundingClientRect();
          return { cls: typeof el.className === 'string' ? el.className : el.tagName, top: Math.round(r.top - wr.top), bottom: Math.round(r.bottom - wr.top), h: Math.round(r.height) };
        });
        return { wr: { top: Math.round(wr.top), bottom: Math.round(wr.bottom), h: Math.round(wr.height) },
          pad: getComputedStyle(w).paddingBottom, gap: getComputedStyle(sc).rowGap || getComputedStyle(sc).gap,
          sceneRect: (() => { const r = sc.getBoundingClientRect(); return { h: Math.round(r.height) }; })(), kids: kids.slice(0, 12) };
      })()
    `);
  }

  // Surprise Mix harus sesuai kebiasaan dengar: artis nyata dari riwayat,
  // bukan kata kunci asing, dan tidak mengulang lagu yang baru diputar.
  if (step === 'surprise-mix') {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?sm=' + Date.now() });
    await wait(6500);

    report.before = await evaluate(`(() => {
      window.__probeOrigRecord = player.recordTrackPlay.bind(player);
      player.recordTrackPlay = () => {};
      window.__toasts = [];
      const orig = window.showToast;
      window.showToast = (msg, ...rest) => {
        window.__toasts.push(String(msg));
        return orig.call(window, msg, ...rest);
      };
      return {
        queue: (player.queue || []).length,
        current: player.currentTrack ? player.currentTrack.id : null,
        recent: (player.history || []).slice(0, 15).map(t => t.id)
      };
    })()`);

    await evaluate(`(() => { document.getElementById('btnHomeSurpriseMix').click(); return true; })()`);

    // Endpoint butuh beberapa pencarian + radio; tunggu sampai antrean berganti.
    const started = Date.now();
    let ready = false;
    while (Date.now() - started < 25000) {
      await wait(700);
      ready = await evaluate(`(() => {
        const q = player.queue || [];
        return q.length >= 8 && player.currentTrack && q[0] && player.currentTrack.id === q[0].id;
      })()`);
      if (ready) break;
    }

    report.after = await evaluate(`(() => {
      const q = (player.queue || []).map(t => ({ id: t.id, title: t.title, artist: t.artist }));
      const norm = s => String(s || '').toLowerCase().replace(/\\([^)]*\\)|\\[[^\\]]*\\]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
      const keys = q.map(t => norm(t.title));
      const dupes = keys.filter((k, i) => k && keys.indexOf(k) !== i);
      const recent = (window.__probeOrigRecent = (player.history || []).slice(0, 15).map(t => t.id));
      return {
        queueLen: q.length,
        first: q.slice(0, 8),
        uniqueArtists: [...new Set(q.map(t => t.artist))].length,
        recentRepeats: q.filter(t => recent.includes(t.id)).map(t => t.title),
        duplicateTitles: [...new Set(dupes)],
        currentIsFirst: !!player.currentTrack && q.length > 0 && player.currentTrack.id === q[0].id,
        toasts: (window.__toasts || []).slice(-3)
      };
    })()`);

    report.knownArtists = await evaluate(`(async () => {
      const h = await (await fetch('/api/db/history?limit=120', { cache: 'no-store' })).json();
      const counts = {};
      h.forEach(x => { if (x.artist) counts[x.artist] = (counts[x.artist] || 0) + 1; });
      const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([a]) => a);
      const q = player.queue || [];
      const used = q.filter(t => top.some(a => String(t.artist).toLowerCase().includes(a.toLowerCase()))).length;
      return { top, fromHabitArtists: used + '/' + q.length };
    })()`);

    await evaluate(`(() => {
      if (window.__probeOrigRecord) player.recordTrackPlay = window.__probeOrigRecord;
      return true;
    })()`);

    report.errors = consoleErrors.filter(e => !/404/.test(e));
    report.failed = [...new Set(failedUrls)].slice(0, 6).filter(u => !/dynamic-trending|skipSegments|api\/lyrics/.test(u));
  }

  // Room Party: jam server, ganti lagu dari host, dan kunci kontrol host.
  if (step === 'party-sync') {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?ps=' + Date.now() });
    await wait(6500);

    const api = async (path) => {
      const r = await fetch('http://127.0.0.1:7180' + path);
      return r.ok ? r.json() : { status: 'http_' + r.status };
    };
    const created = await api('/api/party/create?host=HostProbe&device=PC');
    report.room = created.room_code;

    report.joined = await evaluate(`(async () => {
      await window.partyController.joinRoom('${created.room_code}', 'TamuProbe', 'speaker', 'HP');
      await new Promise(r => setTimeout(r, 1600));
      return {
        room: window.partyController.roomCode,
        member: window.partyController.memberId,
        connected: !!window.partyController.isConnected,
        locked: !!window.partyController.locked,
        clockSynced: window.partyController.clockSynced,
        rtt: Math.round(window.partyController.clockRttMs),
        offset: Math.round(window.partyController.clockOffsetMs)
      };
    })()`);
    report.statusText = await evaluate(`(() => document.getElementById('partySyncStatus').textContent)()`);

    // Lindungi database nyata: probe hanya memeriksa sinkronisasi, bukan
    // menambah riwayat putar pengguna.
    await evaluate(`(() => {
      window.__probeOrigRecord = player.recordTrackPlay.bind(player);
      player.recordTrackPlay = () => {};
      return true;
    })()`);

    // Pakai lagu nyata dari riwayat agar stream benar-benar bisa diputar.
    const realTrack = await evaluate(`(async () => {
      try {
        const r = await fetch('/api/db/history?limit=1', { cache: 'no-store' });
        const list = r.ok ? await r.json() : [];
        if (list && list.length) {
          const h = list[0];
          return { id: h.track_id, title: h.title, artist: h.artist || '' };
        }
      } catch (e) {}
      return { id: 'EjCKw5Ixvh4', title: 'Aku, Kamu Dan Samudra', artist: '' };
    })()`);
    report.realTrack = realTrack;

    // Host ganti lagu: perangkat tamu harus ikut memutar track yang sama.
    const cap = Date.now();
    const syncQs = 'code=' + created.room_code + '&member=' + created.member_id +
      '&playing=true&time=30&capture=' + cap +
      '&trackId=' + encodeURIComponent(realTrack.id) +
      '&title=' + encodeURIComponent(realTrack.title) +
      '&artist=' + encodeURIComponent(realTrack.artist);
    await api('/api/party/sync?' + syncQs);
    await wait(3200);
    report.remoteTrack = await evaluate(`(() => ({
      current: player.currentTrack ? player.currentTrack.id : null,
      title: player.currentTrack ? player.currentTrack.title : null,
      locked: !!window.partyController.locked
    }))()`);

    // Host mengunci: klik lagu di perangkat tamu harus ditolak.
    report.lock = await api(`/api/party/lock?code=${created.room_code}&member=${created.member_id}&locked=true`);
    await wait(2400);
    report.lockedState = await evaluate(`(() => ({
      locked: !!window.partyController.locked,
      hint: getComputedStyle(document.getElementById('partyLockHint')).display,
      lockBtn: getComputedStyle(document.getElementById('btnPartyLock')).display
    }))()`);
    report.blockedPlay = await evaluate(`(async () => {
      const before = player.currentTrack ? player.currentTrack.id : null;
      player.playTrack({ id: 'blockedTrack', title: 'Tidak Boleh' });
      await new Promise(r => setTimeout(r, 400));
      return {
        before,
        after: player.currentTrack ? player.currentTrack.id : null,
        toasts: [...document.querySelectorAll('.toast-msg')].map(t => t.textContent).slice(-2)
      };
    })()`);

    // Buka kunci: kontrol kembali normal.
    await api(`/api/party/lock?code=${created.room_code}&member=${created.member_id}&locked=false`);
    await wait(2400);
    report.unlocked = await evaluate(`(() => !!window.partyController.locked)()`);
    await evaluate(`(() => {
      if (window.__probeOrigRecord) player.recordTrackPlay = window.__probeOrigRecord;
      return true;
    })()`);

    // Uji latensi + log harus terisi.
    report.testButton = await evaluate(`(async () => {
      document.getElementById('btnPartyTest').click();
      await new Promise(r => setTimeout(r, 2500));
      return {
        status: document.getElementById('partySyncStatus').textContent,
        logVisible: getComputedStyle(document.getElementById('partySyncLogWrap')).display,
        logLines: (document.getElementById('partySyncLog').textContent || '').trim().split('\\n').filter(Boolean).slice(-4)
      };
    })()`);

    report.errors = consoleErrors;
    report.failed = [...new Set(failedUrls)].slice(0, 10).filter(u => !/dynamic-trending|skipSegments/.test(u));
  }

  // Instalasi baru: data lokal lama harus hilang; instalasi lama tidak.
  if (step === 'install-fresh') {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?if=' + Date.now() });
    await wait(6500);

    report.server = await evaluate(`(async () => {
      const r = await fetch('/api/install', { cache: 'no-store' });
      return r.ok ? await r.json() : null;
    })()`);

    // Kasus A: server benar-benar kosong -> sisa data lokal dibersihkan.
    await evaluate(`(() => {
      localStorage.setItem('rushtify_install_id', 'instalasi-lama');
      localStorage.setItem('aster_search_history', JSON.stringify(['lagu lama']));
      localStorage.setItem('aster_last_queue', JSON.stringify([{ id: 'x', title: 'Lama' }]));
      localStorage.setItem('rushtify_history', JSON.stringify([{ id: 'old', title: 'Lama' }]));
      localStorage.setItem('rushtify_playlists', JSON.stringify([{ id: 'p', name: 'Lama' }]));
      localStorage.setItem('rushtify_favorites', JSON.stringify([{ id: 'f', title: 'Lama' }]));
      localStorage.setItem('rushtify_listening_events', JSON.stringify([{ id: 'e', at: 1 }]));
      localStorage.setItem('rushtify_theme', 'tema-lama');
      return true;
    })()`);
    const stub = await send('Page.addScriptToEvaluateOnNewDocument', {
      source: [
        '(function(){',
        'var orig=window.fetch;',
        'window.fetch=function(input,init){',
        "var u=typeof input==='string'?input:(input&&input.url)||'';",
        "if(u.indexOf('/api/install')!==-1){return Promise.resolve(new Response(JSON.stringify({status:'ok',install_id:'rt_probe_new',fresh:true,has_user_data:false,db_size:4096}),{headers:{'Content-Type':'application/json'}}));}",
        "if(u.indexOf('/api/db/history')!==-1||u.indexOf('/api/user-data/history')!==-1||u.indexOf('/api/db/favorites')!==-1||u.indexOf('/api/user-data/favorites')!==-1||u.indexOf('/api/db/playlists')!==-1||u.indexOf('/api/user-data/playlists')!==-1||u.indexOf('/api/db/playlist-tracks')!==-1){return Promise.resolve(new Response('[]',{headers:{'Content-Type':'application/json'}}));}",
        'return orig.apply(this,arguments);',
        '};',
        '})();'
      ].join('')
    });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?if2=' + Date.now() });
    await wait(7000);
    report.freshCase = await evaluate(`(() => ({
      installId: localStorage.getItem('rushtify_install_id'),
      search: localStorage.getItem('aster_search_history'),
      queue: localStorage.getItem('aster_last_queue'),
      historyLen: (() => { try { return JSON.parse(localStorage.getItem('rushtify_history') || '[]').length; } catch (e) { return 'err'; } })(),
      playlistsLen: (() => { try { return JSON.parse(localStorage.getItem('rushtify_playlists') || '[]').length; } catch (e) { return 'err'; } })(),
      favoritesLen: (() => { try { return JSON.parse(localStorage.getItem('rushtify_favorites') || '[]').length; } catch (e) { return 'err'; } })(),
      listeningEvents: (() => { try { return JSON.parse(localStorage.getItem('rushtify_listening_events') || '[]').length; } catch (e) { return 'err'; } })(),
      theme: localStorage.getItem('rushtify_theme') || localStorage.getItem('aster_theme'),
      appKeys: (() => { const out = []; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^(aster_|rushtify_|lastfm_|temp_spotify_token)/.test(k)) out.push(k); } return out; })()
    }))()`);
    if (stub && stub.identifier) {
      await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: stub.identifier });
    }

    // Kasus B: server membawa data pengguna -> sisa lokal dipertahankan.
    await evaluate(`(() => {
      localStorage.setItem('rushtify_install_id', 'instalasi-lama');
      localStorage.setItem('aster_search_history', JSON.stringify(['pencarian sah']));
      return true;
    })()`);
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?if3=' + Date.now() });
    await wait(6500);
    report.dataCase = await evaluate(`(async () => {
      const r = await fetch('/api/install', { cache: 'no-store' });
      const d = r.ok ? await r.json() : null;
      return {
        serverId: d ? d.install_id : null,
        hasUserData: d ? d.has_user_data : null,
        installId: localStorage.getItem('rushtify_install_id'),
        search: localStorage.getItem('aster_search_history')
      };
    })()`);

    await evaluate(`(() => { localStorage.removeItem('aster_search_history'); return true; })()`);
    report.errors = consoleErrors;
  }

  if (step === 'rewind-tabs') {
    const vw = Number(process.argv[3]) || 1440;
    const vh = Number(process.argv[4]) || 900;
    await send('Emulation.setDeviceMetricsOverride', { width: vw, height: vh, deviceScaleFactor: 1, mobile: vw < 700 });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?rt=' + Date.now() });
    await wait(6500);
    await evaluate(`(() => { const b = document.getElementById('btnOpenWrappedModal'); if (b) b.click(); return true; })()`);
    await wait(3000);
    report.tabs = await evaluate(`
      (() => [...document.querySelectorAll('#wrappedSceneTabs .rewind-tab')].map(t => ({ id: t.dataset.rewindTab || t.getAttribute('data-rewind'), label: t.textContent.trim() })))()
    `);
    report.metrics = {};
    const tabs = await evaluate(`(() => [...document.querySelectorAll('#wrappedSceneTabs .rewind-tab')].length)()`);
    for (let i = 0; i < tabs; i++) {
      await evaluate(`(() => { const t = document.querySelectorAll('#wrappedSceneTabs .rewind-tab')[${i}]; if (t) t.click(); return true; })()`);
      await wait(900);
      // Chrome headless membekukan frame saat halaman tidak fokus; selesaikan
      // animasi yang tersisa supaya tangkapan layar menunjukkan keadaan akhir.
      await evaluate(`(() => { if (document.getAnimations) document.getAnimations().forEach(a => { try { a.finish(); } catch (e) {} }); return true; })()`);
      await wait(120);
      report.metrics['tab' + i] = await evaluate(`
        (() => {
          const m = document.getElementById('modalRushtifyWrapped');
          const sh = document.querySelector('.rewind-shell');
          const sc = document.querySelector('.rewind-scenes');
          const act = document.querySelector('.rewind-scene.active');
          const mb = m.getBoundingClientRect(), sb = sh.getBoundingClientRect();
          return {
            modal: { top: Math.round(mb.top), bottom: Math.round(mb.bottom), h: Math.round(mb.height) },
            shellH: Math.round(sb.height),
            scenesClient: sc ? sc.clientHeight : null,
            scenesScroll: sc ? sc.scrollHeight : null,
            sceneH: act ? Math.round(act.getBoundingClientRect().height) : null,
            activeName: act ? (act.id || act.dataset.rewindScene || '') : null,
            hint: (() => { const h = document.querySelector('.rewind-scene-hint'); return h ? getComputedStyle(h).visibility : 'none-el'; })(),
            isScrollable: sc ? sc.classList.contains('is-scrollable') : null
          };
        })()
      `);
      await screenshot('rewind_tab' + i);
    }
    report.shot = await screenshot('ui_rewind_final');
  }

  // Memeriksa posisi beberapa modal umum agar animasi masuk tidak menggesernya.
  if (step === 'modal-check') {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?mc=' + Date.now() });
    await wait(6500);
    const ids = ['modalShortcuts', 'modalEq', 'modalTimer', 'modalCreatePlaylist', 'modalLyricsSettings', 'lyricsSourceSheet'];
    report.modals = {};
    for (const mid of ids) {
      const ok = await evaluate(`(() => { const m = document.getElementById('${mid}'); if (!m) return 'missing'; m.classList.remove('hidden'); m.classList.add('show','open'); return true; })()`);
      await wait(700);
      const info = await evaluate(`
        (() => {
          const m = document.getElementById('${mid}');
          if (!m) return null;
          const b = m.getBoundingClientRect();
          return { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right),
                   cx: Math.round((b.left + b.right) / 2), cy: Math.round((b.top + b.bottom) / 2),
                   h: Math.round(b.height), vw: innerWidth, vh: innerHeight };
        })()
      `);
      report.modals[mid] = { open: ok, ...info };
      await screenshot('modal_' + mid);
      await evaluate(`(() => { const m = document.getElementById('${mid}'); if (m) m.classList.remove('show','open'); return true; })()`);
      await wait(250);
    }
  }

  // Memeriksa transisi bab: animasi aktif, arah benar, tinggi shell ikut,
  // autoplay & klik putar berfungsi, tanpa error JS.
  if (step === 'rewind-dom') {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?rd=' + Date.now() });
    await wait(6500);
    report.before = await evaluate(`
      (() => ({
        modal: !!document.getElementById('modalRushtifyWrapped'),
        scenesWrap: !!document.getElementById('wrappedScenes'),
        sceneCount: document.querySelectorAll('.rewind-scene').length,
        activeCount: document.querySelectorAll('.rewind-scene.active').length,
        openFn: typeof window.openRushtifyWrapped,
        setFn: typeof window.setRewindScene,
        autoBtn: !!document.getElementById('btnRewindAuto'),
        htmlLen: document.documentElement.outerHTML.length
      }))()
    `);
    report.opened = await evaluate(`(() => { const b = document.getElementById('btnOpenWrappedModal'); if (b) b.click(); return true; })()`);
    await wait(2500);
    report.after = await evaluate(`
      (() => {
        const m = document.getElementById('modalRushtifyWrapped');
        const w = document.getElementById('wrappedScenes');
        return {
          classes: m ? m.className : null,
          scenesWrap: !!w,
          activeCount: document.querySelectorAll('.rewind-scene.active').length,
          activeIdx: [...document.querySelectorAll('.rewind-scene')].map(s => (s.classList.contains('active') ? s.dataset.rewindScene : '-')),
          dir: w ? (w.dataset.rewindDir || null) : null,
          scrollH: w ? w.scrollHeight : null,
          heroMinutes: (document.getElementById('wrappedHeroMinutes')||{}).textContent,
          years: [...document.querySelectorAll('#wrappedYearSelect option')].map(o => o.value)
        };
      })()
    `);
    report.errors = consoleErrors;
    report.shot = await screenshot('rewind_dom');
  }

  if (step === 'rewind-input') {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?ri=' + Date.now() });
    await wait(6500);
    await evaluate(`(() => { document.getElementById('btnOpenWrappedModal').click(); return true; })()`);
    await wait(1800);
    const scene = () => evaluate(`(() => document.querySelector('.rewind-scene.active').dataset.rewindScene)()`);
    // Geser ke kiri (dx negatif) => bab berikutnya.
    await evaluate(`
      (() => {
        const el = document.getElementById('wrappedScenes');
        const r = el.getBoundingClientRect();
        const y = r.top + 200;
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + 300, clientY: y, pointerType: 'touch', buttons: 1 }));
        el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: r.left + 120, clientY: y, pointerType: 'touch' }));
        return true;
      })()
    `);
    await wait(700);
    report.afterSwipeLeft = await scene();
    // Geser ke kanan (dx positif) => bab sebelumnya.
    await evaluate(`
      (() => {
        const el = document.getElementById('wrappedScenes');
        const r = el.getBoundingClientRect();
        const y = r.top + 200;
        el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: r.left + 120, clientY: y, pointerType: 'touch', buttons: 1 }));
        el.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: r.left + 320, clientY: y, pointerType: 'touch' }));
        return true;
      })()
    `);
    await wait(700);
    report.afterSwipeRight = await scene();
    const key = async (k) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, windowsVirtualKeyCode: k.length === 1 ? k.toUpperCase().charCodeAt(0) : 0 });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', key: k });
      await wait(600);
      return scene();
    };
    report.key4 = await key('4');
    report.keyHome = await key('Home');
    report.keyEnd = await key('End');
    report.errors = consoleErrors;
  }

  if (step === 'rewind-auto') {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?rat=' + Date.now() });
    await wait(6500);
    await evaluate(`(() => { document.getElementById('btnOpenWrappedModal').click(); return true; })()`);
    await wait(1800);
    const bar = () => evaluate(`
      (() => {
        const f = document.querySelector('.rewind-footer');
        const b = document.getElementById('wrappedAutoBar');
        return { footer: f.className, pressed: document.getElementById('btnRewindAuto').getAttribute('aria-pressed'),
          anim: b ? getComputedStyle(b).animationName : null, dur: b ? getComputedStyle(b).animationDuration : null,
          scene: document.querySelector('.rewind-scene.active').dataset.rewindScene };
      })()
    `);
    await evaluate(`(() => { document.getElementById('btnRewindAuto').click(); return true; })()`);
    report.on = await bar();
    await wait(900);
    await screenshot('rewind_autoplay');
    // Tombol unduh poster: pastikan tidak melempar error dan memunculkan toast.
    await evaluate(`(() => { document.getElementById('btnExportWrapped').click(); return true; })()`);
    await wait(1500);
    report.exportToast = await evaluate(`(() => ({ toasts: [...document.querySelectorAll('.toast-msg')].map(t => t.textContent), canvases: document.querySelectorAll('canvas').length }))()`);
    report.toBlob = await evaluate(`new Promise((resolve) => {
      try {
        const c = document.createElement('canvas'); c.width = 20; c.height = 20;
        c.getContext('2d').fillRect(0, 0, 20, 20);
        c.toBlob((b) => resolve(b ? ('blob ' + b.size) : 'null'), 'image/png');
      } catch (e) { resolve('err ' + e.message); }
    })`);
    await wait(600);
    // Pindah manual saat autoplay aktif: hitungan harus mulai ulang.
    await evaluate(`(() => { document.getElementById('btnWrappedNext').click(); return true; })()`);
    report.afterManual = await bar();
    await wait(1500);
    report.stillOn = await bar();
    // Menutup modal harus mematikan autoplay.
    await evaluate(`(() => { document.querySelector('.rewind-done').click(); return true; })()`);
    await wait(600);
    report.afterClose = await bar();
    report.errors = consoleErrors;
  }

  if (step === 'rewind-reduced') {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?rr=' + Date.now() });
    await wait(6500);
    await evaluate(`(() => { document.documentElement.classList.add('reduce-motion'); document.getElementById('btnOpenWrappedModal').click(); return true; })()`);
    await wait(2000);
    await evaluate(`(() => { document.getElementById('btnWrappedNext').click(); return true; })()`);
    await wait(60);
    report.check = await evaluate(`
      (() => {
        const sc = document.querySelector('.rewind-scene.active');
        const sh = document.querySelector('.rewind-shell');
        const card = sc ? sc.querySelector('.rewind-stat-card, .rewind-track-row, .rewind-insight-card') : null;
        return {
          sceneAnim: getComputedStyle(sc).animationName,
          cardAnim: card ? getComputedStyle(card).animationName : null,
          shellH: Math.round(sh.getBoundingClientRect().height),
          shellInline: sh.style.height,
          shellTransition: getComputedStyle(sh).transitionDuration
        };
      })()
    `);
    report.errors = consoleErrors;
  }

  if (step === 'rewind-flip') {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?rf=' + Date.now() });
    await wait(6500);
    await evaluate(`(() => { document.getElementById('btnOpenWrappedModal').click(); return true; })()`);
    await wait(2000);
    await evaluate(`(() => { document.getElementById('btnWrappedNext').click(); return true; })()`);
    await wait(1200);
    const read = async () => evaluate(`
      (() => {
        const sh = document.querySelector('.rewind-shell');
        const cs = getComputedStyle(sh);
        return { h: Math.round(sh.getBoundingClientRect().height), inline: sh.style.height,
          prop: cs.transitionProperty, dur: cs.transitionDuration, cls: sh.className,
          overflow: cs.overflow, maxH: cs.maxHeight, computedH: cs.height, minH: cs.minHeight,
          flex: cs.flex, alignSelf: cs.alignSelf, parentDisplay: getComputedStyle(sh.parentElement).display };
      })()
    `);
    report.before = await read();
    await evaluate(`(() => { document.querySelectorAll('#wrappedSceneTabs .rewind-tab')[0].click(); return true; })()`);
    report.t50 = await read();
    await screenshot('flip_t1');
    await wait(150);
    report.t200 = await read();
    await screenshot('flip_t2');
    await wait(200);
    report.t400 = await read();
    await screenshot('flip_t3');
    await wait(500);
    report.t900 = await read();
    report.heightRules = await evaluate(`
      (() => {
        const out = [];
        for (const sheet of document.styleSheets) {
          let rules; try { rules = sheet.cssRules; } catch (e) { continue; }
          const walk = (list, media) => {
            for (const r of list) {
              if (r.cssRules && !r.selectorText) { walk(r.cssRules, (media ? media + ' && ' : '') + (r.conditionText || (r.media && r.media.mediaText) || '')); continue; }
              if (!r.style || !r.selectorText) continue;
              const h = r.style.getPropertyValue('height');
              if (!h) continue;
              if (!/\\.rewind-shell(\\b|:|\\.|\\s|,)/.test(r.selectorText)) continue;
              out.push({ sel: r.selectorText, h: h, imp: r.style.getPropertyPriority('height'), media: media || '' });
            }
          };
          walk(rules, '');
        }
        return out;
      })()
    `);
  }

  if (step === 'rewind-anim') {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?ra=' + Date.now() });
    await wait(6500);
    await evaluate(`(() => { const b = document.getElementById('btnOpenWrappedModal'); if (b) b.click(); return true; })()`);
    await wait(2000);
    const snap = async (label) => evaluate(`
      (() => {
        const sc = document.querySelector('.rewind-scene.active');
        const sh = document.querySelector('.rewind-shell');
        const kids = sc ? [...sc.querySelectorAll('.rewind-stat-card, .rewind-highlight, .rewind-track-row, .rewind-insight-card, .rewind-persona, .rewind-quote, .rewind-bar')].slice(0, 3) : [];
        const cs = sc ? getComputedStyle(sc) : null;
        return {
          label: '${label}',
          scene: sc ? (sc.dataset.rewindScene) : null,
          dir: document.getElementById('wrappedScenes').dataset.rewindDir || null,
          sceneAnim: cs ? cs.animationName : null,
          sceneDur: cs ? cs.animationDuration : null,
          sceneInClass: sc ? sc.classList.contains('rewind-scene-in') : null,
          kidAnims: kids.map(k => (getComputedStyle(k).animationName) + '/' + (getComputedStyle(k).animationDelay)),
          shellH: sh ? Math.round(sh.getBoundingClientRect().height) : null,
          modalH: Math.round(document.getElementById('modalRushtifyWrapped').getBoundingClientRect().height),
          heroMinutes: (document.getElementById('wrappedHeroMinutes')||{}).textContent,
          totalSongs: (document.getElementById('wrappedTotalSongs')||{}).textContent
        };
      })()
    `);
    report.seq = [];
    report.seq.push(await snap('open'));
    await evaluate(`(() => { document.getElementById('btnWrappedNext').click(); return true; })()`);
    await screenshot('rewind_slide_mid');
    await wait(120);
    await screenshot('rewind_slide_mid2');
    report.seq.push(await snap('next+120ms'));
    await wait(700);
    report.seq.push(await snap('next+820ms'));
    report.flip1 = await evaluate(`(() => window.__rewindFlip || null)()`);
    await evaluate(`(() => { document.querySelectorAll('#wrappedSceneTabs .rewind-tab')[0].click(); return true; })()`);
    await wait(120);
    report.seq.push(await snap('back+120ms'));
    report.flip2 = await evaluate(`(() => ({ flip: window.__rewindFlip || null, inlineH: document.querySelector('.rewind-shell').style.height, cls: document.querySelector('.rewind-shell').className }))()`);
    await wait(200);
    report.seq.push(await snap('back+320ms'));
    await wait(500);
    report.seq.push(await snap('back+820ms'));
    report.flip3 = await evaluate(`(() => ({ flip: window.__rewindFlip || null, inlineH: document.querySelector('.rewind-shell').style.height, cls: document.querySelector('.rewind-shell').className }))()`);
    await wait(700);
    report.seq.push(await snap('back-to-0'));
    await evaluate(`(() => { document.querySelectorAll('#wrappedSceneTabs .rewind-tab')[1].click(); return true; })()`);
    await wait(800);
    // Klik baris lagu teratas -> harus memutar lagu (player.currentTrack terisi).
    report.play = await evaluate(`
      (() => {
        const row = document.querySelector('.rewind-track-row[data-rewind-play]');
        if (!row) return 'no-row';
        row.click();
        return { clicked: true, current: window.player && window.player.currentTrack ? window.player.currentTrack.title : null };
      })()
    `);
    await wait(1200);
    report.playAfter = await evaluate(`(() => (window.player && window.player.currentTrack) ? window.player.currentTrack.title : null)()`);
    // Autoplay: aktifkan lalu tunggu lebih dari 9 detik.
    await evaluate(`(() => { document.getElementById('btnRewindAuto').click(); return true; })()`);
    report.autoOn = await evaluate(`(() => ({ pressed: document.getElementById('btnRewindAuto').getAttribute('aria-pressed'), active: document.getElementById('btnRewindAuto').classList.contains('is-active') }))()`);
    await wait(9600);
    report.autoAfter = await evaluate(`(() => ({ scene: document.querySelector('.rewind-scene.active').dataset.rewindScene, pressed: document.getElementById('btnRewindAuto').getAttribute('aria-pressed') }))()`);
    await evaluate(`(() => { const b = document.getElementById('btnRewindAuto'); if (b && b.classList.contains('is-active')) b.click(); return true; })()`);
    report.hint = await evaluate(`(() => ({ visible: getComputedStyle(document.querySelector('.rewind-scene-hint')).visibility, scrollable: document.getElementById('wrappedScenes').classList.contains('is-scrollable') }))()`);
    report.errors = consoleErrors;
    report.failed = [...new Set(failedUrls)].slice(0, 20);
    report.shot = await screenshot('rewind_anim_final');
  }

  if (step === 'more-menu') {
    report.opened = await evaluate(`
      (() => {
        const btn = document.getElementById('btnDockMore');
        if (!btn) return 'no-dock-more';
        player.currentTrack = player.currentTrack || { id: '1G4isv_Fylg', title: 'Yellow', artist: 'Coldplay', duration: '266', thumbnail: '' };
        btn.click();
        return 'clicked';
      })()
    `);
    await wait(800);
    report.menu = await evaluate(`
      (() => {
        const menu = document.getElementById('dockMoreMenu');
        const item = document.getElementById('menuItemWatchMv');
        if (!menu) return 'no-menu';
        const cs = getComputedStyle(menu);
        return {
          visible: !menu.classList.contains('hidden') && cs.display !== 'none',
          watcMvText: item ? item.textContent.trim().replace(/\\s+/g, ' ') : null
        };
      })()
    `);
    report.shot = await screenshot('ui_more_menu');
  }

  if (step === 'lyrics-chord') {
    report.setup = await evaluate(`
      (() => {
        const track = { id: 'k1BfsO0mxWQ', title: 'Dan...', artist: 'Sheila On 7', duration: '300', thumbnail: '' };
        player.currentTrack = track;
        if (typeof toggleLyrics === 'function') toggleLyrics(true);
        return typeof toggleLyrics === 'function' ? 'toggleLyrics' : 'no-toggle';
      })()
    `);
    await wait(1200);
    // Klik tombol nyata: "Mode Akor" di header lirik.
    report.clicked = await evaluate(`
      (() => {
        const btn = document.getElementById('btnToggleChordMode') || document.getElementById('btnOpenChords');
        if (!btn) return 'no-button';
        btn.click();
        return btn.id;
      })()
    `);
    await wait(5000);
    report.renderWithRealChords = await evaluate(`
      (async () => {
        const track = player.currentTrack;
        const res = await fetch('/api/chords?title=' + encodeURIComponent(track.title) + '&artist=' + encodeURIComponent(track.artist));
        const data = await res.json();
        const doc = { lines: [
          { time: 0, text: 'Dan, bila esok datang kembali' },
          { time: 6000, text: 'seperti sejak mula dimana kau bisa bercanda' },
          { time: 12000, text: 'dan perlahan kau pun lupakan aku' }
        ] };
        window.lyricsEngine.setDocument(doc, track);
        window.lyricsEngine.setChordsData({
          key: data.key,
          tempo: data.tempo,
          strumming: data.strumming,
          progression: data.progression || [],
          lines: data.lines || [],
          introTab: data.intro_tab || data.introTab || [],
          tuning: data.tuning
        });
        return { key: data.key, needsSource: data.needs_source, lines: (data.lines || []).length };
      })()
    `);
    await wait(1200);
    report.chordState = await evaluate(`
      (() => {
        const overlay = document.getElementById('lyricsOverlay');
        const header = document.querySelector('.song-chord-header');
        const bar = document.getElementById('chordModeBar');
        return {
          overlayVisible: overlay ? getComputedStyle(overlay).display !== 'none' : null,
          chordBarVisible: bar ? !bar.classList.contains('hidden') : null,
          headerText: header ? header.textContent.trim().replace(/\\s+/g, ' ').slice(0, 220) : null,
          isEmpty: header ? header.classList.contains('song-chord-empty') : null,
          tabCount: document.querySelectorAll('.guitar-tablature-card').length,
          lyricLines: document.querySelectorAll('.lyric-item').length,
          chordAnchors: document.querySelectorAll('.word-chord-anchor').length,
          headerSetting: window.lyricsEngine ? window.lyricsEngine.settings.showChords : null
        };
      })()
    `);
    report.shot = await screenshot('ui_lyrics');
  }

  if (step === 'styles') {
    report.settingsNav = await evaluate(`
      (() => {
        const nav = document.querySelector('.nav-item[data-view="settings"]');
        if (!nav) return 'no-nav';
        nav.click();
        return 'clicked';
      })()
    `);
    await wait(900);
    await evaluate(`
      (() => {
        const card = document.getElementById('cardPlayerStyle');
        if (card) card.scrollIntoView({ block: 'center' });
        return !!card;
      })()
    `);
    await wait(600);
    report.clicked = await evaluate(`
      (() => {
        const pick = (setting, value) => {
          const btn = document.querySelector('.segmented-control[data-setting="' + setting + '"] .segmented-option[data-value="' + value + '"]');
          if (!btn) return false;
          btn.click();
          return true;
        };
        return {
          player: pick('playerStyle', 'expressive'),
          cover: pick('coverStyle', 'scallop'),
          bg: pick('playerBackground', 'gradient')
        };
      })()
    `);
    await evaluate(`
      (() => {
        const sel = document.getElementById('settingFontStyle');
        if (sel) { sel.value = 'geometric'; sel.dispatchEvent(new Event('change', { bubbles: true })); }
        return true;
      })()
    `);
    await wait(900);
    report.applied = await evaluate(`
      (() => {
        const root = document.documentElement;
        const dock = document.querySelector('.player-dock');
        const cover = document.querySelector('.dock-cover-wrap');
        const ds = getComputedStyle(dock);
        const cs = getComputedStyle(cover);
        return {
          dataset: { playerStyle: root.dataset.playerStyle, coverStyle: root.dataset.coverStyle, playerBg: root.dataset.playerBg, uiFont: root.dataset.uiFont },
          dockHeight: ds.height,
          dockRadius: ds.borderRadius,
          coverRadius: cs.borderRadius,
          bodyFont: getComputedStyle(document.body).fontFamily,
          activeSegments: [...document.querySelectorAll('.segmented-option.is-active')].map(b => b.dataset.value),
          fontValue: (document.getElementById('settingFontStyle') || {}).value
        };
      })()
    `);
    report.shot = await screenshot('ui_styles_expressive');

    await evaluate(`
      (() => {
        const mini = document.getElementById('settingMiniplayerDock');
        if (mini) { mini.checked = true; mini.dispatchEvent(new Event('change', { bubbles: true })); }
        const card = document.getElementById('cardPlayerStyle');
        if (card) card.scrollIntoView({ block: 'center' });
        return true;
      })()
    `);
    await wait(900);
    report.mini = await evaluate(`
      (() => {
        const dock = document.querySelector('.player-dock');
        const s = getComputedStyle(dock);
        const r = dock.getBoundingClientRect();
        const kids = [...dock.querySelectorAll('.dock-left-meta > button, .dock-left-meta > .dock-cover-wrap, .dock-center-controls, .dock-right-actions')]
          .map(el => ({ sel: el.id || el.className, display: getComputedStyle(el).display, top: Math.round(el.getBoundingClientRect().top), h: Math.round(el.getBoundingClientRect().height) }));
        return {
          miniClass: document.documentElement.classList.contains('dock-miniplayer'),
          width: s.width, height: s.height, radius: s.borderRadius, left: s.left, right: s.right,
          rect: { top: Math.round(r.top), height: Math.round(r.height) },
          scrollHeight: dock.scrollHeight,
          kids
        };
      })()
    `);
    report.miniShot = await screenshot('ui_styles_mini');
    await evaluate(`
      (() => {
        const mini = document.getElementById('settingMiniplayerDock');
        if (mini) { mini.checked = false; mini.dispatchEvent(new Event('change', { bubbles: true })); }
        return true;
      })()
    `);
  }

  if (step === 'css-audit') {
    report.rules = await evaluate(`
      (() => {
        const out = [];
        for (const sheet of document.styleSheets) {
          let rules;
          try { rules = sheet.cssRules; } catch (e) { continue; }
          for (const rule of rules) {
            if (rule.selectorText && /dock-miniplayer/.test(rule.selectorText)) out.push(rule.cssText.slice(0, 200));
          }
        }
        const el = document.getElementById('btnDockLike');
        document.documentElement.classList.add('dock-miniplayer');
        return {
          count: out.length,
          mini: out,
          elDisplay: el ? getComputedStyle(el).display : null,
          matches: el ? el.matches('html.dock-miniplayer .player-dock .dock-left-meta > button') : null,
          htmlClass: document.documentElement.className
        };
      })()
    `);
  }

  if (step === 'mini-audit') {
    report.items = await evaluate(`
      (() => {
        document.documentElement.classList.add('dock-miniplayer');
        const dock = document.querySelector('.player-dock');
        const dr = dock.getBoundingClientRect();
        const items = [...dock.querySelectorAll('*')].map(el => {
          const s = getComputedStyle(el), r = el.getBoundingClientRect();
          return { id: el.id, cls: (el.className || '').toString().slice(0, 30), disp: s.display, top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), w: Math.round(r.width) };
        }).filter(x => x.disp !== 'none' && x.w > 0);
        return { dock: { top: Math.round(dr.top), bottom: Math.round(dr.bottom), width: Math.round(dr.width), left: Math.round(dr.left) }, items };
      })()
    `);
  }

  if (step === 'statistics') {
    report.nav = await evaluate(`
      (() => {
        const nav = document.querySelector('.nav-item[data-view="statistics"]');
        if (!nav) return 'no-nav';
        nav.click();
        return 'clicked';
      })()
    `);
    await wait(2500);
    report.data = await evaluate(`
      (() => {
        const pick = id => (document.getElementById(id) || {}).textContent || null;
        const kpis = [...document.querySelectorAll('#statsKpiGrid .stats-kpi-card')].map(c => ({
          label: c.querySelector('.stats-kpi-label')?.textContent,
          value: c.querySelector('.stats-kpi-value')?.textContent
        }));
        return {
          active: document.getElementById('view-statistics')?.classList.contains('active'),
          source: pick('statsSourceNote'),
          kpis,
          artistBars: document.querySelectorAll('#statsTopArtists .stats-bar-row').length,
          hourBars: document.querySelectorAll('#statsHourChart .stats-hour-bar').length,
          weekdayBars: document.querySelectorAll('#statsWeekdayChart .stats-bar-row').length,
          discoveryBars: document.querySelectorAll('#statsDiscoveryChart .stats-discover-col').length,
          topArtist: (document.querySelector('#statsTopArtists .stats-bar-label') || {}).textContent || null
        };
      })()
    `);
    await evaluate(`
      (() => {
        const v = document.getElementById('view-statistics');
        if (v) v.scrollIntoView({ block: 'start' });
        return true;
      })()
    `);
    await wait(500);
    report.shot = await screenshot('ui_statistics');
  }

  if (step === 'styles-default') {
    await evaluate(`localStorage.removeItem('rushtify_ui_theme')`);
    await send('Page.reload', { ignoreCache: true });
    await wait(6000);
    await evaluate(`
      (() => {
        const nav = document.querySelector('.nav-item[data-view="settings"]');
        if (nav) nav.click();
        return true;
      })()
    `);
    await wait(800);
    await evaluate(`
      (() => {
        const card = document.getElementById('cardPlayerStyle');
        if (card) card.scrollIntoView({ block: 'center' });
        return !!card;
      })()
    `);
    await wait(600);
    report.defaults = await evaluate(`
      (() => {
        const root = document.documentElement;
        return {
          dataset: { playerStyle: root.dataset.playerStyle, coverStyle: root.dataset.coverStyle, playerBg: root.dataset.playerBg, uiFont: root.dataset.uiFont },
          active: [...document.querySelectorAll('.segmented-option.is-active')].map(b => b.dataset.value),
          font: (document.getElementById('settingFontStyle') || {}).value,
          mini: !!(document.getElementById('settingMiniplayerDock') || {}).checked
        };
      })()
    `);
    report.shot = await screenshot('ui_styles_default');
  }

  if (step === 'styles-mobile') {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?m=' + Date.now() });
    await wait(6000);
    await evaluate(`
      (() => {
        const nav = document.querySelector('.mobile-nav-btn[data-tab="settings"]') || document.querySelector('.nav-item[data-view="settings"]');
        if (nav) nav.click();
        return true;
      })()
    `);
    await wait(900);
    await evaluate(`
      (() => {
        const card = document.getElementById('cardPlayerStyle');
        if (card) card.scrollIntoView({ block: 'center' });
        return !!card;
      })()
    `);
    await wait(600);
    report.mobile = await evaluate(`
      (() => {
        const card = document.getElementById('cardPlayerStyle');
        const groups = [...document.querySelectorAll('#cardPlayerStyle .segmented-control')].map(g => {
          const r = g.getBoundingClientRect();
          return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) };
        });
        return { viewport: window.innerWidth, card: !!card, groups };
      })()
    `);
    report.shot = await screenshot('ui_styles_mobile');
  }

  if (step === 'element') {
    const selector = process.argv[3] || '.brand-header';
    report.metrics = await evaluate(`
      (() => {
        const el = document.querySelector(${JSON.stringify(selector)});
        if (!el) return 'tidak-ada';
        const metrics = node => {
          if (!node) return null;
          const s = getComputedStyle(node), r = node.getBoundingClientRect();
          return { tag: node.tagName.toLowerCase(), cls: (typeof node.className === 'string' ? node.className : ''), w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right), ovY: s.overflowY, ovX: s.overflowX, disp: s.display, pad: s.padding, minH: s.minHeight, flex: s.flex };
        };
        return { self: metrics(el), parent: metrics(el.parentElement), children: [...el.children].map(metrics) };
      })()
    `);
  }

  if (step === 'mobile-bottom') {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?mb=' + Date.now() });
    await wait(6000);
    report.metrics = await evaluate(`
      (() => {
        const pick = sel => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const r = el.getBoundingClientRect(), s = getComputedStyle(el);
          return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), disp: s.display, z: s.zIndex, bottomCss: s.bottom, pos: s.position };
        };
        const dock = document.querySelector('.player-dock');
        const nav = document.querySelector('.mobile-bottom-nav');
        const stage = document.querySelector('.stage') || document.querySelector('.main-stage');
        const vv = document.querySelector('.views-viewport');
        const active = document.querySelector('.view-section.active');
        return {
          viewport: { w: innerWidth, h: innerHeight },
          dock: pick('.player-dock'),
          nav: pick('.mobile-bottom-nav'),
          stage: pick('.stage') || pick('.main-stage'),
          viewsViewport: pick('.views-viewport'),
          active: pick('.view-section.active'),
          activePadBottom: active ? getComputedStyle(active).paddingBottom : null,
          vvPadBottom: vv ? getComputedStyle(vv).paddingBottom : null,
          navPadBottom: nav ? getComputedStyle(nav).paddingBottom : null,
          overlapsDockNav: (() => {
            if (!dock || !nav) return null;
            const a = dock.getBoundingClientRect(), b = nav.getBoundingClientRect();
            return { dockTop: Math.round(a.top), dockBottom: Math.round(a.bottom), navTop: Math.round(b.top), navBottom: Math.round(b.bottom), overlapPx: Math.round(Math.max(0, a.bottom - b.top)) };
          })()
        };
      })()
    `);
    report.shot = await screenshot('ui_mobile_bottom');
  }

  if (step === 'mobile-bottom2') {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?mb2=' + Date.now() });
    await wait(6000);
    report.metrics = await evaluate(`
      (() => {
        const css = sel => {
          const el = document.querySelector(sel);
          if (!el) return null;
          const s = getComputedStyle(el);
          return { bg: s.backgroundColor, bgImg: (s.backgroundImage || '').slice(0, 120), blur: s.backdropFilter, opacity: s.opacity, z: s.zIndex };
        };
        const dj = document.querySelector('.aster-dj-input-box');
        const djInput = document.querySelector('#asterDjPromptInput');
        const djBtn = document.getElementById('btnRunAsterDj');
        const rect = el => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom), w: Math.round(r.width) }; };
        const header = document.getElementById('homeHeadline')?.parentElement?.parentElement;
        return {
          root: { playerBg: document.documentElement.dataset.playerBg, playerStyle: document.documentElement.dataset.playerStyle },
          dock: css('.player-dock'),
          nav: css('.mobile-bottom-nav'),
          djBox: rect(dj), djInput: rect(djInput), djBtn: rect(djBtn),
          djBoxStyle: dj ? { minW: getComputedStyle(dj).minWidth, maxW: getComputedStyle(dj).maxWidth, w: getComputedStyle(dj).width } : null,
          inputStyle: djInput ? { minW: getComputedStyle(djInput).minWidth, w: getComputedStyle(djInput).width, flex: getComputedStyle(djInput).flex } : null,
          headerRow: rect(header),
          headerRowDisplay: header ? getComputedStyle(header).display : null
        };
      })()
    `);
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 16, y: 380, width: 360, height: 120, scale: 2 } });
    fs.writeFileSync('D:/temp/opencode/ui_mobile_dj_zoom.png', Buffer.from(shot.data, 'base64'));
  }

  if (step === 'mobile-check') {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?mc=' + Date.now() });
    await wait(6000);
    report.home = await evaluate(`
      (() => {
        const row = document.querySelector('.home-section-header');
        const btn = document.getElementById('btnHomeSurpriseMix');
        const dock = document.querySelector('.player-dock');
        const dt = document.querySelector('.dock-title-block');
        const r = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom) }; };
        return {
          vw: innerWidth,
          docScrollW: document.documentElement.scrollWidth,
          headerRow: r(row), button: r(btn),
          rowDir: row ? getComputedStyle(row).flexDirection : null,
          btnOverflow: btn ? Math.max(0, Math.round(btn.getBoundingClientRect().right - innerWidth)) : null,
          dock: r(dock), dockTitle: r(dt),
          dockTitleOverlap: (() => {
            if (!dt) return null;
            const kids = [...dt.children].map(el => ({ cls: el.className, ...r(el) }));
            return kids;
          })()
        };
      })()
    `);
    report.history = await evaluate(`
      (() => {
        document.querySelector('.nav-item[data-view="history"]')?.click();
        return true;
      })()
    `);
    await wait(1200);
    report.historyTable = await evaluate(`
      (() => {
        const t = document.querySelector('#view-history table.track-table');
        if (!t) return 'no-table';
        const s = getComputedStyle(t);
        const row = t.querySelector('tbody tr');
        const cells = row ? [...row.children].map(td => {
          const cs = getComputedStyle(td);
          const kids = [...td.children].map(k => {
            const ks = getComputedStyle(k);
            return { tag: k.tagName.toLowerCase(), cls: (typeof k.className === 'string' ? k.className : ''), w: Math.round(k.getBoundingClientRect().width), disp: ks.display, ws: ks.whiteSpace, minW: ks.minWidth, ov: ks.overflow };
          });
          return { cls: (typeof td.className === 'string' ? td.className : ''), disp: cs.display, w: Math.round(td.getBoundingClientRect().width), ws: cs.whiteSpace, kids, txt: (td.textContent || '').trim().slice(0, 24) };
        }) : null;
        return { display: s.display, tableLayout: s.tableLayout, w: Math.round(t.getBoundingClientRect().width), scrollW: t.scrollWidth, clientW: t.clientWidth, docScrollW: document.documentElement.scrollWidth, vw: innerWidth, overflowX: s.overflowX, cells,
          tbody: (() => { const b = t.querySelector('tbody'); return b ? { w: Math.round(b.getBoundingClientRect().width), disp: getComputedStyle(b).display, ws: getComputedStyle(b).width } : null; })(),
          heads: [...t.querySelectorAll('thead th')].map(th => ({ txt: th.textContent.trim(), disp: getComputedStyle(th).display, w: Math.round(th.getBoundingClientRect().width) })),
          parentW: Math.round(t.parentElement.getBoundingClientRect().width), parentCls: t.parentElement.className };
      })()
    `);
    report.shot = await screenshot('ui_mobile_fixed');
  }

  if (step === 'mobile-stack') {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?ms=' + Date.now() });
    await wait(6000);
    await evaluate(`(() => { document.querySelector('.nav-item[data-view="history"]')?.click(); return true; })()`);
    await wait(1500);
    report.stack = await evaluate(`
      (() => {
        const pts = [[40, 800], [110, 800], [200, 800], [300, 800], [370, 830], [40, 760], [200, 720], [60, 690]];
        const out = {};
        for (const [x, y] of pts) {
          out[x + ',' + y] = document.elementsFromPoint(x, y).slice(0, 6).map(el => {
            const s = getComputedStyle(el);
            return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\\s+/).join('.') : '') + ' [z=' + s.zIndex + ' bg=' + s.backgroundColor + ' pos=' + s.position + ']';
          });
        }
        const nav = document.querySelector('.mobile-bottom-nav');
        const ns = getComputedStyle(nav);
        return {
          points: out,
          nav: { h: Math.round(nav.getBoundingClientRect().height), bg: ns.backgroundColor, blur: ns.backdropFilter, z: ns.zIndex, pos: ns.position, top: Math.round(nav.getBoundingClientRect().top) },
          navBtns: [...document.querySelectorAll('.mobile-nav-btn')].map(b => ({ label: (b.textContent || '').trim(), view: b.dataset.tab, disp: getComputedStyle(b).display })),
          scrollY: Math.round(scrollY),
          docScrollW: document.documentElement.scrollWidth,
          bodyOverflow: getComputedStyle(document.body).overflow
        };
      })()
    `);
  }

  if (step === 'mobile-gap') {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 3, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?mg=' + Date.now() });
    await wait(6000);
    await evaluate(`(() => { document.querySelector('.nav-item[data-view="history"]')?.click(); return true; })()`);
    await wait(1500);
    const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 660, width: 390, height: 184, scale: 3 } });
    fs.writeFileSync('D:/temp/opencode/mobile_gap_zoom.png', Buffer.from(shot.data, 'base64'));
  }

  if (step === 'lyrics-mobile') {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?lm=' + Date.now() });
    await wait(6000);
    await evaluate(`(() => { document.querySelector('.nav-item[data-view="search"]')?.click(); return true; })()`);
    await wait(1200);
    await evaluate(`(() => { const row = document.querySelector('#view-search .track-row'); if (row) row.click(); return true; })()`);
    await wait(2500);
    await evaluate(`(() => { const b = document.getElementById('btnDockLyrics'); if (b) b.click(); return true; })()`);
    await wait(3000);
    report.lyrics = await evaluate(`
      (() => {
        const wrap = document.querySelector('.lyrics-hero-cover-wrap');
        const img = document.getElementById('lyricsHeroCover');
        const r = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width), h: Math.round(b.height) }; };
        const s = img ? getComputedStyle(img) : null;
        const ws = wrap ? getComputedStyle(wrap) : null;
        return {
          viewActive: document.querySelector('.lyrics-view-active') ? true : !!document.getElementById('lyricsView')?.classList.contains('active'),
          wrap: r(wrap), img: r(img),
          imgStyle: s ? { transform: s.transform, objectFit: s.objectFit, radius: s.borderRadius } : null,
          wrapStyle: ws ? { overflow: ws.overflow, radius: ws.borderRadius, w: ws.width, h: ws.height } : null,
          docScrollW: document.documentElement.scrollWidth
        };
      })()
    `);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('D:/temp/opencode/lyrics_mobile.png', Buffer.from(shot.data, 'base64'));
  }

  if (step === 'state-check') {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?sc=' + Date.now() });
    await wait(6000);
    report.state = await evaluate(`
      (() => ({
        currentTrack: window.player && window.player.currentTrack ? { title: window.player.currentTrack.title, artist: window.player.currentTrack.artist } : null,
        dockTitle: document.getElementById('dockTitle')?.textContent,
        heroTitle: document.getElementById('lyricsHeroTitle')?.textContent,
        heroArtist: document.getElementById('lyricsHeroArtist')?.textContent,
        saved: localStorage.getItem('rushtify_last_track') ? 'ada' : 'kosong',
        lsKeys: Object.keys(localStorage).filter(k => k.includes('track') || k.includes('last') || k.includes('play'))
      }))()
    `);
  }

  if (step === 'mobile-home') {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?mh=' + Date.now() });
    await wait(6500);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('D:/temp/opencode/mobile_home.png', Buffer.from(shot.data, 'base64'));
    report.home = await evaluate(`
      (() => {
        const r = sel => { const el = document.querySelector(sel); if (!el) return null; const b = el.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom), w: Math.round(b.width) }; };
        return { vw: innerWidth, docScrollW: document.documentElement.scrollWidth, hero: r('.aster-dj-hero'), input: r('.aster-dj-input-box'), btn: r('#btnRunAsterDj'), headerRow: r('.home-section-header'), surprise: r('#btnHomeSurpriseMix'), grid: r('#homeQuickPicksGrid'),
          chain: (() => {
            const out = [];
            let el = document.querySelector('.aster-dj-input-box');
            while (el && out.length < 4) {
              const s = getComputedStyle(el), b = el.getBoundingClientRect();
              out.push({ tag: el.tagName.toLowerCase(), cls: (typeof el.className === 'string' ? el.className : ''), w: Math.round(b.width), l: Math.round(b.left), r: Math.round(b.right), pad: s.padding, disp: s.display, flex: s.flex, box: s.boxSizing, minW: s.minWidth, maxW: s.maxWidth });
              el = el.parentElement;
            }
            return out;
          })() };
      })()
    `);
  }

  if (step === 'ai-drawer') {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?ai=' + Date.now() });
    await wait(6000);
    await evaluate(`(() => { document.getElementById('btnDockLyrics')?.click(); return true; })()`);
    await wait(1500);
    await evaluate(`(() => { document.getElementById('btnOpenAiFromLyrics')?.click(); return true; })()`);
    await wait(2500);
    report.ai = await evaluate(`
      (() => {
        const d = document.getElementById('drawerMusicAi');
        if (!d) return 'no-drawer';
        const s = getComputedStyle(d), b = d.getBoundingClientRect();
        return {
          hidden: d.classList.contains('hidden'),
          disp: s.display, w: Math.round(b.width), l: Math.round(b.left), r: Math.round(b.right), t: Math.round(b.top), b: Math.round(b.bottom),
          z: s.zIndex, pos: s.position,
          modelOptions: [...document.querySelectorAll('#selectAiModel option')].length,
          providerPills: [...document.querySelectorAll('#aiProviderStatus .ai-provider-pill')].map(p => ({ txt: (p.textContent || '').trim(), cls: p.className })),
          quickPrompts: document.querySelectorAll('.ai-prompt-chip').length,
          contextTitle: document.getElementById('aiContextTitle')?.textContent,
          promptsWrap: (() => { const w = document.querySelector('.ai-quick-prompts'); if (!w) return null; const s = getComputedStyle(w); return { sw: w.scrollWidth, cw: w.clientWidth, ovx: s.overflowX, w: Math.round(w.getBoundingClientRect().width), r: Math.round(w.getBoundingClientRect().right) }; })(),
          ghost: (() => { const el = document.elementFromPoint(200, 345); return el ? el.tagName.toLowerCase() + '#' + el.id + '.' + (typeof el.className === 'string' ? el.className : '') : null; })(),
          stack: document.elementsFromPoint(200, 345).slice(0, 5).map(el => {
            const s = getComputedStyle(el);
            return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + ' [bg=' + s.backgroundColor + ' img=' + (s.backgroundImage || 'none').slice(0, 40) + ' z=' + s.zIndex + ']';
          }),
          drawerBg: getComputedStyle(d).backgroundColor,
          rects: (() => {
            const ids = ['aiSongContextCard', 'aiContextTitle', 'aiContextArtist'];
            const out = {};
            for (const id of ids) {
              const el = document.getElementById(id);
              if (!el) { out[id] = null; continue; }
              const b = el.getBoundingClientRect();
              out[id] = { t: Math.round(b.top), b: Math.round(b.bottom), l: Math.round(b.left), r: Math.round(b.right), txt: (el.textContent || '').trim().slice(0, 40) };
            }
            return out;
          })(),
          docScrollW: document.documentElement.scrollWidth
        };
      })()
    `);
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('D:/temp/opencode/ai_drawer_mobile.png', Buffer.from(shot.data, 'base64'));
    const zoom = await send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 280, width: 390, height: 120, scale: 3 } });
    fs.writeFileSync('D:/temp/opencode/ai_drawer_zoom.png', Buffer.from(zoom.data, 'base64'));
  }

  if (step === 'mobile-views') {
    await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?mv=' + Date.now() });
    await wait(6500);
    for (const v of ['settings', 'widgets', 'charts']) {
      await evaluate(`(() => { document.querySelector('.mobile-nav-btn[data-tab="${v}"]')?.click() || document.querySelector('.nav-item[data-view="${v}"]')?.click(); return true; })()`);
      await wait(v === 'charts' ? 2500 : 1200);
      const shot = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(`D:/temp/opencode/mobile_${v}.png`, Buffer.from(shot.data, 'base64'));
    }
    report.views = await evaluate(`
      (() => {
        const r = el => { if (!el) return null; const b = el.getBoundingClientRect(); return { l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width) }; };
        return {
          docScrollW: document.documentElement.scrollWidth,
          featureGrid: r(document.querySelector('.features-hub-grid')),
          featureCards: [...document.querySelectorAll('.feature-hub-card')].map(r).slice(0, 3),
          widgetGrid: r(document.querySelector('.widgets-grid')),
          widgetCards: [...document.querySelectorAll('.widget-card')].map(r).slice(0, 3),
          widgetInfo: [...document.querySelectorAll('.widget-info')].map(r).slice(0, 3)
        };
      })()
    `);
  }

  if (step === 'desktop-shot') {
    await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: 'http://127.0.0.1:7180/?ds=' + Date.now() });
    await wait(6500);
    let shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('D:/temp/opencode/desktop_home.png', Buffer.from(shot.data, 'base64'));
    await evaluate(`(() => { document.querySelector('.nav-item[data-view="statistics"]')?.click(); return true; })()`);
    await wait(2500);
    shot = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync('D:/temp/opencode/desktop_stats.png', Buffer.from(shot.data, 'base64'));
    report.info = await evaluate(`(() => {
      const sb = document.querySelector('#appSidebar');
      const s = sb ? getComputedStyle(sb) : null;
      const r = el => { if (!el) return null; const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { l: Math.round(b.left), r: Math.round(b.right), w: Math.round(b.width), wCss: cs.width, maxW: cs.maxWidth, pad: cs.padding, box: cs.boxSizing, disp: cs.display }; };
      return { sidebarOverflowY: s ? s.overflowY : null, sidebarScrollable: sb ? sb.scrollHeight > sb.clientHeight : null,
        sidebarScrollH: sb ? sb.scrollHeight : null, sidebarClientH: sb ? sb.clientHeight : null,
        docScrollW: document.documentElement.scrollWidth, vw: innerWidth,
        shell: r(document.querySelector('.desktop-shell')),
        stage: r(document.querySelector('.stage') || document.querySelector('.main-stage')),
        body: r(document.body),
        shellMaxW: (() => { const el = document.querySelector('.desktop-shell'); return el ? getComputedStyle(el).maxWidth : null; })(),
        shellKids: [...document.querySelector('.desktop-shell').children].map(el => { const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { tag: el.tagName.toLowerCase(), id: el.id, cls: (typeof el.className === 'string' ? el.className : ''), w: Math.round(b.width), l: Math.round(b.left), flex: cs.flex, pos: cs.position, disp: cs.display, inline: (el.getAttribute('style') || '').slice(0, 160) }; }),
        stageRules: (() => {
          const el = document.querySelector('.stage');
          const out = [];
          for (const sheet of document.styleSheets) {
            let rules; try { rules = sheet.cssRules; } catch (e) { continue; }
            const walk = (list, media) => {
              for (const r of list) {
                if (r.cssRules) { walk(r.cssRules, (media ? media + ' && ' : '') + (r.conditionText || (r.media && r.media.mediaText) || '')); continue; }
                if (!r.selectorText) continue;
                let m = false; try { m = el.matches(r.selectorText); } catch (e) {}
                if (!m) continue;
                const t = r.style.cssText || '';
                if (/flex|width/.test(t)) out.push({ sel: r.selectorText.slice(0, 90), media, decl: t.slice(0, 150) });
              }
            };
            walk(rules, '');
          }
          return out.slice(0, 20);
        })() };
    })()`);
  }

  ws.close();
  chrome.kill();
  console.log(JSON.stringify(report, null, 2));
}

main().catch(err => { console.error('ERR', err.message); process.exit(1); });
