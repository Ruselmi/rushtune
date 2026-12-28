// Tahap 4: Parametric EQ frequency-response graph + calibration wizard.
// Dimuat lazy via dynamic import() dari app.js (0 parse sampai dibuka).
// Grafik digambar dari gain 5-band player.eqGains (60/250/1k/4k/14k Hz).

function drawEqGraph() {
  const canvas = document.getElementById('eqGraphCanvas');
  const player = window.player;
  if (!canvas || !player) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);

  const freqs = player.eqFreqs && player.eqFreqs.length ? player.eqFreqs : [60, 250, 1000, 4000, 14000];
  const gains = player.eqGains || [0, 0, 0, 0, 0];
  const minF = 40, maxF = 16000;
  const xFor = (f) => (Math.log10(f) - Math.log10(minF)) / (Math.log10(maxF) - Math.log10(minF)) * (W - 24) + 12;
  const yFor = (db) => H / 2 - (db / 12) * (H / 2 - 14);

  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  [12, 0, -12].forEach(db => {
    ctx.beginPath(); ctx.moveTo(12, yFor(db)); ctx.lineTo(W - 12, yFor(db)); ctx.stroke();
  });

  ctx.beginPath();
  ctx.strokeStyle = '#55f293';
  ctx.lineWidth = 2.5;
  for (let x = 12; x <= W - 12; x += 4) {
    const f = Math.pow(10, Math.log10(minF) + ((x - 12) / (W - 24)) * (Math.log10(maxF) - Math.log10(minF)));
    let db = 0;
    freqs.forEach((bf, i) => {
      const dist = Math.abs(Math.log2(f / bf));
      db += (gains[i] || 0) * Math.exp(-(dist * dist) / 0.9);
    });
    const y = yFor(db);
    if (x === 12) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();

  ctx.fillStyle = '#fff';
  ctx.font = '11px sans-serif';
  ctx.textAlign = 'center';
  freqs.forEach((bf, i) => {
    const x = xFor(bf), y = yFor(gains[i] || 0);
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillText(bf >= 1000 ? (bf / 1000) + 'k' : String(bf), x, H - 6);
  });
}

let _audioCtx = null;
function playTone(freq, seconds = 1.2) {
  try {
    _audioCtx = _audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = _audioCtx.currentTime;
    const osc = _audioCtx.createOscillator();
    const gain = _audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.15, t0 + 0.08);
    gain.gain.setValueAtTime(0.15, t0 + seconds - 0.15);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(gain).connect(_audioCtx.destination);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.05);
  } catch (_) {}
}

const WIZARD_STEPS = [
  { band: 0, freq: 100, label: 'Bass Rendah (100 Hz)' },
  { band: 2, freq: 1000, label: 'Midrange Vokal (1 kHz)' },
  { band: 4, freq: 10000, label: 'Treble / Udara (10 kHz)' },
];

export function initEqWizard() {
  drawEqGraph();
  window.__rtDrawEqGraph = drawEqGraph;
  const box = document.getElementById('eqWizardBox');
  const btn = document.getElementById('btnEqWizard');
  if (!box || !btn || box.dataset.bound === '1') return;
  box.dataset.bound = '1';

  let step = 0;
  const renderStep = () => {
    const player = window.player;
    if (!player) return;
    if (step >= WIZARD_STEPS.length) {
      box.innerHTML = '<b>Kalibrasi selesai.</b> Kurva diperbarui di grafik atas. Putar lagu untuk mendengar hasilnya.';
      drawEqGraph();
      if (typeof showToast === 'function') showToast('Wizard kalibrasi EQ selesai');
      return;
    }
    const s = WIZARD_STEPS[step];
    const cur = (player.eqGains && player.eqGains[s.band]) || 0;
    box.innerHTML = '';
    const head = document.createElement('div');
    head.textContent = `Langkah ${step + 1}/${WIZARD_STEPS.length}: dengarkan nada ${s.label} (gain saat ini ${cur > 0 ? '+' : ''}${cur} dB)`;
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;';
    const mkBtn = (label, delta) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'action-btn';
      b.textContent = label;
      b.addEventListener('click', () => {
        const next = Math.max(-12, Math.min(12, ((player.eqGains[s.band] || 0) + delta)));
        if (typeof player.setEqBand === 'function') player.setEqBand(s.band, next);
        const slider = document.getElementById('eqSlider' + s.band);
        if (slider) slider.value = next;
        const lbl = document.getElementById('eqVal' + s.band);
        if (lbl) lbl.textContent = (next > 0 ? '+' : '') + next + ' dB';
        drawEqGraph();
        step++;
        renderStep();
      });
      return b;
    };
    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'action-btn highlight';
    playBtn.textContent = '▶ Putar Nada';
    playBtn.addEventListener('click', () => playTone(s.freq));
    row.append(playBtn, mkBtn('Kurang (-2 dB)', -2), mkBtn('Pas (tetap)', 0), mkBtn('Lebih (+2 dB)', 2));
    box.append(head, row);
  };

  btn.addEventListener('click', () => {
    box.style.display = box.style.display === 'none' ? '' : 'none';
    if (box.style.display !== 'none') {
      step = 0;
      renderStep();
      drawEqGraph();
    }
  });
}
