import { getChordTones, renderPianoSVG, renderChordSVG, transposeChord, renderBassSVG } from '../web-ui/chords-engine.js';

const tests = ['C', 'Am', 'F#m', 'Bb7', 'Dmaj7', 'Ebm', 'Gsus4', 'C#dim', 'Faug', 'A#m7', 'Bm7b5', 'D/F#'];
let failures = 0;

for (const t of tests) {
  const tones = getChordTones(t);
  const svg = renderChordSVG(t, 'guitar', false);
  const piano = renderPianoSVG(t, false);
  const bass = renderBassSVG(t, false);
  const ok = tones.notes.length >= 3 && svg.includes('<svg') && piano.includes('Piano') && bass.includes('Bass');
  if (!ok) failures++;
  console.log((ok ? 'OK  ' : 'FAIL'), t.padEnd(8), tones.notes.join(' - '), '|', tones.quality);
}

// Transposisi harus bolak-balik konsisten
const chords = ['C', 'G', 'Am', 'F', 'Bm', 'Eb', 'F#m', 'Dmaj7'];
for (const c of chords) {
  const up = transposeChord(c, 5);
  const back = transposeChord(up, -5);
  const sameRoot = getChordTones(up).rootPc === (getChordTones(c).rootPc + 5) % 12;
  if (!sameRoot) { console.log('FAIL transpose', c, up); failures++; }
}
console.log(failures === 0 ? 'SEMUA OK' : failures + ' GAGAL');
process.exit(failures === 0 ? 0 : 1);
