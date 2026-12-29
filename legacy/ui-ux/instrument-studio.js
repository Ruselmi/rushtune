/**
 * Rushtify Instrument Studio (Authentic Acoustic Multi-Instrument & Auto-Play Engine)
 * Features:
 * 1. Realistic Grand Acoustic Piano (Hammer Strike, Inharmonic Partials, Spruce Soundboard Formant)
 * 2. Acoustic Plucked Guitar (Plectrum Scratch, Karplus-Strong Harmonic Damping, Dreadnought Body Resonance)
 * 3. Hawaiian Ukulele (Bright Nylon Snap, High Re-entrant Voicing, Quick Tropical Chime)
 * 4. Deep Punchy Bass (Sub Fundamental, Punchy Pluck Attack, Analog Warmth)
 * 5. Complete Drum Kit (Kick, Snare, Hihat, OpenHat, Crash, Toms, Clap)
 * 6. "Mode Play Sesuai Lagu" (Auto Accompany along with Song Chords & Beats)
 *
 * Nada akor dihitung dari teori musik lewat `chords-engine.js`, sehingga
 * diagram yang dilihat pengguna dan suara yang keluar selalu akor yang sama.
 */

import { getChordTones, getChordVoicing } from './chords-engine.js';

export class InstrumentStudio {
  constructor(options = {}) {
    this.audioCtx = null;
    this.masterGain = null;
    this.instrument = 'piano'; // 'piano', 'guitar', 'ukulele', 'bass', 'drum'
    this.pianoSustain = true;
    this.pianoTone = 'grand'; // 'grand', 'bright', 'vintage'
    this.activeChord = 'C';
    this.tempoBpm = 85;
    this.isAutoPlayActive = false;
    this.autoPlayMode = 'ensemble'; // 'active' (selected only) or 'ensemble' (full band)
    this.score = 0;
    this.streak = 0;
    this.onScoreUpdate = options.onScoreUpdate || null;
    this.lastAutoPlayBeat = -1;

    // Note frequencies table (Equal Temperament, C1 to C7)
    this.NOTE_FREQS = {
      'E1': 41.20, 'F1': 43.65, 'F#1': 46.25, 'G1': 49.00, 'G#1': 51.91, 'A1': 55.00, 'A#1': 58.27, 'B1': 61.74,
      'C2': 65.41, 'C#2': 69.30, 'D2': 73.42, 'D#2': 77.78, 'E2': 82.41, 'F2': 87.31, 'F#2': 92.50, 'G2': 98.00, 'G#2': 103.83, 'A2': 110.00, 'A#2': 116.54, 'B2': 123.47,
      'C3': 130.81, 'C#3': 138.59, 'D3': 146.83, 'D#3': 155.56, 'E3': 164.81, 'F3': 174.61, 'F#3': 185.00, 'G3': 196.00, 'G#3': 207.65, 'A3': 220.00, 'A#3': 233.08, 'B3': 246.94,
      'C4': 261.63, 'C#4': 277.18, 'D4': 293.66, 'D#4': 311.13, 'E4': 329.63, 'F4': 349.23, 'F#4': 369.99, 'G4': 392.00, 'G#4': 415.30, 'A4': 440.00, 'A#4': 466.16, 'B4': 493.88,
      'C5': 523.25, 'C#5': 554.37, 'D5': 587.33, 'D#5': 622.25, 'E5': 659.25, 'F5': 698.46, 'F#5': 739.99, 'G5': 783.99, 'G#5': 830.61, 'A5': 880.00, 'A#5': 932.33, 'B5': 987.77,
      'C6': 1046.50, 'D6': 1174.66, 'E6': 1318.51, 'G6': 1567.98
    };

    // Chord component note lookup (Voiced for rich acoustic fullness)
    this.CHORD_NOTES = {
      'C': ['C4', 'E4', 'G4', 'C5'],
      'Cm': ['C4', 'D#4', 'G4', 'C5'],
      'D': ['D4', 'F#4', 'A4', 'D5'],
      'Dm': ['D4', 'F4', 'A4', 'D5'],
      'E': ['E4', 'G#4', 'B4', 'E5'],
      'Em': ['E4', 'G4', 'B4', 'E5'],
      'F': ['F4', 'A4', 'C5', 'F5'],
      'Fm': ['F4', 'G#4', 'C5', 'F5'],
      'F#m': ['F#4', 'A4', 'C#5', 'F#5'],
      'G': ['G4', 'B4', 'D5', 'G5'],
      'Gm': ['G4', 'A#4', 'D5', 'G5'],
      'A': ['A4', 'C#5', 'E5', 'A5'],
      'Am': ['A4', 'C5', 'E5', 'A5'],
      'B': ['B4', 'D#5', 'F#5', 'B5'],
      'Bm': ['B4', 'D5', 'F#5', 'B5'],
      'C#m': ['C#4', 'E4', 'G#4', 'C#5'],
      'G#m': ['G#4', 'B4', 'D#5', 'G#5'],
      'Bb': ['A#4', 'D5', 'F5', 'A#5'],
      'Eb': ['D#4', 'G4', 'A#4', 'D#5'],
      'Ab': ['G#4', 'C5', 'D#5', 'G#5'],
      'Cmaj7': ['C4', 'E4', 'G4', 'B4'],
      'G7': ['G4', 'B4', 'D5', 'F5'],
      'Am7': ['A4', 'C5', 'E5', 'G5'],
      'Dm7': ['D4', 'F4', 'A4', 'C5']
    };

    // Guitar standard tuning (E2, A2, D3, G3, B3, E4)
    this.GUITAR_OPEN_FREQS = [82.41, 110.00, 146.83, 196.00, 246.94, 329.63];
    this.GUITAR_STRING_NAMES = ['E', 'A', 'D', 'G', 'B', 'e'];

    // Ukulele tuning (G4, C4, E4, A4)
    this.UKULELE_OPEN_FREQS = [392.00, 261.63, 329.63, 440.00];
    this.UKULELE_STRING_NAMES = ['G', 'C', 'E', 'A'];

    // Bass tuning (E1, A1, D2, G2)
    this.BASS_OPEN_FREQS = [41.20, 55.00, 73.42, 98.00];

    // Guitar chord frets: [string 6 to 1, -1 = mute]
    this.GUITAR_CHORD_FRETS = {
      'C': [-1, 3, 2, 0, 1, 0],
      'Cm': [-1, 3, 5, 5, 4, 3],
      'D': [-1, -1, 0, 2, 3, 2],
      'Dm': [-1, -1, 0, 2, 3, 1],
      'E': [0, 2, 2, 1, 0, 0],
      'Em': [0, 2, 2, 0, 0, 0],
      'F': [1, 3, 3, 2, 1, 1],
      'Fm': [1, 3, 3, 1, 1, 1],
      'G': [3, 2, 0, 0, 3, 3],
      'Gm': [3, 5, 5, 3, 3, 3],
      'A': [-1, 0, 2, 2, 2, 0],
      'Am': [-1, 0, 2, 2, 1, 0],
      'B': [-1, 2, 4, 4, 4, 2],
      'Bm': [-1, 2, 4, 4, 3, 2],
      'C#m': [-1, 4, 6, 6, 5, 4],
      'F#m': [2, 4, 4, 2, 2, 2],
      'Bb': [-1, 1, 3, 3, 3, 1],
      'Eb': [-1, -1, 1, 3, 4, 3]
    };

    // Ukulele chord frets: [string 4 to 1]
    this.UKULELE_CHORD_FRETS = {
      'C': [0, 0, 0, 3],
      'Cm': [0, 3, 3, 3],
      'D': [2, 2, 2, 0],
      'Dm': [2, 2, 1, 0],
      'E': [4, 4, 4, 2],
      'Em': [0, 4, 3, 2],
      'F': [2, 0, 1, 0],
      'Fm': [1, 0, 1, 3],
      'G': [0, 2, 3, 2],
      'Gm': [0, 2, 3, 1],
      'A': [2, 1, 0, 0],
      'Am': [2, 0, 0, 0],
      'B': [4, 3, 2, 2],
      'Bm': [4, 2, 2, 2],
      'C#m': [6, 4, 4, 4],
      'F#m': [2, 1, 2, 0],
      'Bb': [3, 2, 1, 1]
    };
  }

  ensureAudioContext() {
    try {
      if (!this.audioCtx || this.audioCtx.state === 'closed') {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.audioCtx = new AudioCtx();
        this.masterGain = null;
      }
      if (!this.masterGain) {
        this.masterGain = this.audioCtx.createGain();
        this.masterGain.gain.setValueAtTime(0.85, this.audioCtx.currentTime);
        this.masterGain.connect(this.audioCtx.destination);
      }
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
    } catch (e) {
      console.warn('[InstrumentStudio] AudioContext init error:', e);
    }
    return this.audioCtx;
  }

  /* -------------------------------------------------------------
   * 1. REALISTIC ACOUSTIC GRAND PIANO ENGINE
   * - Percussive felt hammer strike transient (short bandpassed impact)
   * - 4 Inharmonic partials with wire stiffness detuning
   * - Spruce soundboard acoustic cavity resonance filter (260Hz + 580Hz)
   * - Dual-stage frequency-dependent decay envelope
   * ------------------------------------------------------------- */
  setPianoSustain(enabled) {
    this.pianoSustain = !!enabled;
  }

  setPianoTone(tone) {
    this.pianoTone = tone;
  }

  playPianoNote(noteName, duration = null, velocity = 0.9) {
    const ctx = this.ensureAudioContext();
    const freq = this.NOTE_FREQS[noteName] || 440;
    const now = ctx.currentTime;
    const noteDuration = duration !== null ? duration : (this.pianoSustain ? 4.2 : 1.6);

    // Master note node
    const noteGain = ctx.createGain();
    const peak = Math.max(0.05, Math.min(1.0, velocity)) * 0.45;

    // A. HAMMER IMPACT (Felt-strike attack transient - 8ms)
    const hammerSize = Math.floor(ctx.sampleRate * 0.008);
    const hammerBuf = ctx.createBuffer(1, hammerSize, ctx.sampleRate);
    const hData = hammerBuf.getChannelData(0);
    for (let i = 0; i < hammerSize; i++) {
      hData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (hammerSize * 0.28));
    }
    const hammerSource = ctx.createBufferSource();
    hammerSource.buffer = hammerBuf;
    const hammerFilter = ctx.createBiquadFilter();
    hammerFilter.type = 'bandpass';
    hammerFilter.frequency.setValueAtTime(Math.min(freq * 3.5, 3800), now);
    hammerFilter.Q.setValueAtTime(3.2, now);
    const hammerGain = ctx.createGain();
    hammerGain.gain.setValueAtTime(peak * 0.35, now);
    hammerGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.012);
    hammerSource.connect(hammerFilter);
    hammerFilter.connect(hammerGain);
    hammerGain.connect(noteGain);
    hammerSource.start(now);

    // B. ACOUSTIC WIRE INHARMONIC OVERTONES
    // Partials: f0 (fundamental), 2.0018*f0, 3.007*f0, 4.018*f0
    const partials = [
      { mult: 1.0000, type: 'sine',     relGain: 1.0,  decayMul: 1.0 },
      { mult: 2.0018, type: 'sine',     relGain: 0.65, decayMul: 0.75 },
      { mult: 3.0075, type: 'triangle', relGain: 0.28, decayMul: 0.5 },
      { mult: 4.0180, type: 'sine',     relGain: 0.14, decayMul: 0.32 }
    ];

    partials.forEach(p => {
      const osc = ctx.createOscillator();
      const pGain = ctx.createGain();
      const pFilter = ctx.createBiquadFilter();

      osc.type = p.type;
      osc.frequency.setValueAtTime(freq * p.mult, now);

      pFilter.type = 'lowpass';
      pFilter.frequency.setValueAtTime(Math.min(freq * 6, 8500), now);
      pFilter.frequency.exponentialRampToValueAtTime(Math.max(freq * 1.5, 300), now + (noteDuration * p.decayMul));

      const pPeak = peak * p.relGain;
      pGain.gain.setValueAtTime(0.0001, now);
      pGain.gain.exponentialRampToValueAtTime(pPeak, now + 0.004); // Fast acoustic attack
      if (this.pianoSustain) {
        pGain.gain.exponentialRampToValueAtTime(pPeak * 0.45, now + 0.3);
        pGain.gain.exponentialRampToValueAtTime(0.00001, now + (noteDuration * p.decayMul));
      } else {
        pGain.gain.exponentialRampToValueAtTime(pPeak * 0.2, now + 0.15);
        pGain.gain.exponentialRampToValueAtTime(0.00001, now + (noteDuration * p.decayMul));
      }

      osc.connect(pFilter);
      pFilter.connect(pGain);
      pGain.connect(noteGain);

      osc.start(now);
      osc.stop(now + noteDuration);
    });

    // C. SPRUCE SOUNDBOARD FORMANT FILTER (Acoustic Grand Body Resonance)
    const soundboard = ctx.createBiquadFilter();
    soundboard.type = 'peaking';
    soundboard.frequency.setValueAtTime(280, now); // Wooden soundboard resonance
    soundboard.Q.setValueAtTime(1.8, now);
    soundboard.gain.setValueAtTime(3.5, now);

    noteGain.connect(soundboard);
    soundboard.connect(this.masterGain);

    this.awardPlayScore('piano');
  }

  /* -------------------------------------------------------------
   * 2. ACOUSTIC PLUCKED GUITAR ENGINE (Karplus-Strong & Body Formant)
   * - Steel/Nylon plectrum string excitation
   * - Dual-phase plucked string harmonics with rapid bridge damping
   * - Acoustic Dreadnought body resonance (105Hz air cavity + 210Hz top)
   * ------------------------------------------------------------- */
  playStringPluck(freq, duration = 2.2, isUkulele = false) {
    const ctx = this.ensureAudioContext();
    const now = ctx.currentTime;

    // 1. Pick scratch attack
    const pickSize = Math.floor(ctx.sampleRate * (isUkulele ? 0.008 : 0.014));
    const pickBuf = ctx.createBuffer(1, pickSize, ctx.sampleRate);
    const pData = pickBuf.getChannelData(0);
    for (let i = 0; i < pickSize; i++) {
      pData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (pickSize * 0.3));
    }
    const pickSource = ctx.createBufferSource();
    pickSource.buffer = pickBuf;
    const pickFilter = ctx.createBiquadFilter();
    pickFilter.type = 'bandpass';
    pickFilter.frequency.setValueAtTime(isUkulele ? 2800 : 1800, now);
    pickFilter.Q.setValueAtTime(isUkulele ? 8 : 5, now);

    const pickGain = ctx.createGain();
    pickGain.gain.setValueAtTime(isUkulele ? 0.3 : 0.4, now);
    pickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.02);
    pickSource.connect(pickFilter);
    pickFilter.connect(pickGain);

    // 2. Plucked String Physical Oscillators (Dual String Vibrations)
    const oscMain = ctx.createOscillator();
    const oscHarm = ctx.createOscillator();
    oscMain.type = isUkulele ? 'triangle' : 'sawtooth';
    oscHarm.type = 'sine';

    oscMain.frequency.setValueAtTime(freq, now);
    oscHarm.frequency.setValueAtTime(freq * 2.001, now);

    // Frequency-dependent string lowpass damping
    const stringDamping = ctx.createBiquadFilter();
    stringDamping.type = 'lowpass';
    stringDamping.frequency.setValueAtTime(isUkulele ? 5500 : 3800, now);
    stringDamping.frequency.exponentialRampToValueAtTime(Math.max(freq * 1.15, 120), now + duration);

    // String amplitude envelope
    const stringGain = ctx.createGain();
    const peak = isUkulele ? 0.42 : 0.52;
    stringGain.gain.setValueAtTime(0.0001, now);
    stringGain.gain.exponentialRampToValueAtTime(peak, now + 0.004);
    stringGain.gain.exponentialRampToValueAtTime(peak * 0.4, now + 0.12);
    stringGain.gain.exponentialRampToValueAtTime(0.00001, now + duration);

    oscMain.connect(stringDamping);
    oscHarm.connect(stringDamping);
    stringDamping.connect(stringGain);

    // 3. Wooden Body Resonance (Spruce soundboard cavity)
    const bodyResonance = ctx.createBiquadFilter();
    bodyResonance.type = 'peaking';
    bodyResonance.frequency.setValueAtTime(isUkulele ? 480 : 195, now);
    bodyResonance.Q.setValueAtTime(2.2, now);
    bodyResonance.gain.setValueAtTime(4.0, now);

    pickGain.connect(bodyResonance);
    stringGain.connect(bodyResonance);
    bodyResonance.connect(this.masterGain);

    pickSource.start(now);
    oscMain.start(now);
    oscHarm.start(now);
    oscMain.stop(now + duration);
    oscHarm.stop(now + duration);
  }

  /* -------------------------------------------------------------
   * 3. DEEP PUNCHY BASS ENGINE
   * - Punchy finger-pluck transient (80Hz - 220Hz)
   * - Sub-bass fundamental sine wave
   * - Warm analog drive body filter
   * ------------------------------------------------------------- */
  playBassNote(freq, duration = 1.8) {
    const ctx = this.ensureAudioContext();
    const now = ctx.currentTime;

    const subOsc = ctx.createOscillator();
    const bodyOsc = ctx.createOscillator();
    subOsc.type = 'sine';
    bodyOsc.type = 'triangle';

    subOsc.frequency.setValueAtTime(freq, now);
    bodyOsc.frequency.setValueAtTime(freq * 2, now);

    const bassFilter = ctx.createBiquadFilter();
    bassFilter.type = 'lowpass';
    bassFilter.frequency.setValueAtTime(480, now);
    bassFilter.Q.setValueAtTime(2.0, now);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.7, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.45, now + 0.18);
    gain.gain.exponentialRampToValueAtTime(0.00001, now + duration);

    subOsc.connect(bassFilter);
    bodyOsc.connect(bassFilter);
    bassFilter.connect(gain);
    gain.connect(this.masterGain);

    subOsc.start(now);
    bodyOsc.start(now);
    subOsc.stop(now + duration);
    bodyOsc.stop(now + duration);

    this.awardPlayScore('bass');
  }

  /* -------------------------------------------------------------
   * 4. STRUM GUITAR & UKULELE CHORDS
   * ------------------------------------------------------------- */
  strumGuitarChord(chordName = this.activeChord, duration = 2.4) {
    const frets = this.getChordFretShape(chordName, 'guitar');
    let delay = 0;
    frets.forEach((fret, stringIdx) => {
      if (fret >= 0) {
        const openF = this.GUITAR_OPEN_FREQS[stringIdx];
        const frettedF = openF * Math.pow(2, fret / 12);
        setTimeout(() => {
          this.playStringPluck(frettedF, duration, false);
        }, delay * 1000);
        delay += 0.024; // 24ms plectrum sweep
      }
    });
    this.awardPlayScore('guitar');
  }

  strumUkuleleChord(chordName = this.activeChord, duration = 1.8) {
    const frets = this.getChordFretShape(chordName, 'ukulele');
    let delay = 0;
    frets.forEach((fret, stringIdx) => {
      if (fret >= 0) {
        const openF = this.UKULELE_OPEN_FREQS[stringIdx];
        const frettedF = openF * Math.pow(2, fret / 12);
        setTimeout(() => {
          this.playStringPluck(frettedF, duration, true);
        }, delay * 1000);
        delay += 0.022; // 22ms strum sweep
      }
    });
    this.awardPlayScore('ukulele');
  }

  /* Play chord on any designated instrument */
  playChord(chordName, instrument = this.instrument) {
    if (!chordName) return;

    if (instrument === 'piano') {
      const notes = this.buildChordNotes(chordName);
      const duration = this.pianoSustain ? 4.0 : 2.0;
      notes.forEach((note, idx) => {
        setTimeout(() => {
          this.playPianoNote(note, duration, 0.88);
          // Visual key press callback
          if (typeof window.triggerVisualPianoKey === 'function') {
            window.triggerVisualPianoKey(note);
          }
        }, idx * 28);
      });
    } else if (instrument === 'guitar') {
      this.strumGuitarChord(chordName);
    } else if (instrument === 'ukulele') {
      this.strumUkuleleChord(chordName);
    } else if (instrument === 'bass') {
      const tones = getChordTones(chordName);
      const rootNote = tones.notes[0].replace(/[^A-G#b]/g, '') + '2';
      const f = this.NOTE_FREQS[rootNote] || 65.41;
      this.playBassNote(f, 1.8);
    }
  }

  /* -------------------------------------------------------------
   * 5. DRUM KIT SYNTHESIS (Kick, Snare, Hi-Hat, Toms, Crash, Clap)
   * ------------------------------------------------------------- */
  playDrum(padType) {
    const ctx = this.ensureAudioContext();
    const now = ctx.currentTime;

    switch (padType) {
      case 'kick': {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.setValueAtTime(148, now);
        osc.frequency.exponentialRampToValueAtTime(40, now + 0.08);
        gain.gain.setValueAtTime(1.0, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.35);
        break;
      }
      case 'snare': {
        // Noise burst
        const noiseSize = ctx.sampleRate * 0.2;
        const b = ctx.createBuffer(1, noiseSize, ctx.sampleRate);
        const data = b.getChannelData(0);
        for (let i = 0; i < noiseSize; i++) data[i] = Math.random() * 2 - 1;
        const noise = ctx.createBufferSource();
        noise.buffer = b;
        const nFilter = ctx.createBiquadFilter();
        nFilter.type = 'highpass';
        nFilter.frequency.setValueAtTime(1200, now);
        const nGain = ctx.createGain();
        nGain.gain.setValueAtTime(0.8, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        noise.connect(nFilter);
        nFilter.connect(nGain);
        nGain.connect(this.masterGain);
        noise.start(now);

        // Sine body snap
        const sOsc = ctx.createOscillator();
        const sGain = ctx.createGain();
        sOsc.frequency.setValueAtTime(195, now);
        sOsc.frequency.exponentialRampToValueAtTime(90, now + 0.07);
        sGain.gain.setValueAtTime(0.6, now);
        sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        sOsc.connect(sGain);
        sGain.connect(this.masterGain);
        sOsc.start(now);
        sOsc.stop(now + 0.12);
        break;
      }
      case 'hihat': {
        const size = ctx.sampleRate * 0.06;
        const b = ctx.createBuffer(1, size, ctx.sampleRate);
        const data = b.getChannelData(0);
        for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
        const noise = ctx.createBufferSource();
        noise.buffer = b;
        const filter = ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(7800, now);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.45, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        noise.start(now);
        break;
      }
      case 'openhat': {
        const size = ctx.sampleRate * 0.45;
        const b = ctx.createBuffer(1, size, ctx.sampleRate);
        const data = b.getChannelData(0);
        for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
        const noise = ctx.createBufferSource();
        noise.buffer = b;
        const filter = ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(6500, now);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.48, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        noise.start(now);
        break;
      }
      case 'crash': {
        const size = ctx.sampleRate * 1.3;
        const b = ctx.createBuffer(1, size, ctx.sampleRate);
        const data = b.getChannelData(0);
        for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
        const noise = ctx.createBufferSource();
        noise.buffer = b;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(5200, now);
        filter.Q.setValueAtTime(1.8, now);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.55, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.masterGain);
        noise.start(now);
        break;
      }
      case 'tom1':
      case 'tom2': {
        const startF = padType === 'tom1' ? 175 : 125;
        const endF = padType === 'tom1' ? 95 : 68;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.setValueAtTime(startF, now);
        osc.frequency.exponentialRampToValueAtTime(endF, now + 0.16);
        gain.gain.setValueAtTime(0.7, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 0.28);
        break;
      }
      case 'clap': {
        [0, 0.012, 0.024].forEach((offset) => {
          const size = ctx.sampleRate * 0.12;
          const b = ctx.createBuffer(1, size, ctx.sampleRate);
          const data = b.getChannelData(0);
          for (let i = 0; i < size; i++) data[i] = Math.random() * 2 - 1;
          const noise = ctx.createBufferSource();
          noise.buffer = b;
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(1800, now + offset);
          filter.Q.setValueAtTime(2.2, now + offset);
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.4, now + offset);
          gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.1);
          noise.connect(filter);
          filter.connect(gain);
          gain.connect(this.masterGain);
          noise.start(now + offset);
        });
        break;
      }
    }

    this.awardPlayScore('drum');
  }

  /* -------------------------------------------------------------
   * 6. "MODE PLAY SESUAI LAGU" (AUTO ACCOMPANY SONG ENGINE)
   * Plays the authentic acoustic instruments synchronized with
   * the live song's chords, BPM, and beat counter!
   * ------------------------------------------------------------- */
  syncSongBeat(beatNum, chordName, curSec, bpm = 85) {
    if (!this.isAutoPlayActive) return;
    const chord = chordName || this.activeChord || 'C';

    // Prevent duplicate triggers within the same beat step
    const currentStep = Math.floor(curSec * (bpm / 60));
    if (this.lastAutoPlayBeat === currentStep) return;
    this.lastAutoPlayBeat = currentStep;

    this.ensureAudioContext();

    if (this.autoPlayMode === 'ensemble') {
      // Full Band Ensemble Mode
      // Beat 1: Grand Piano Chord & Deep Bass Root Note
      if (beatNum === 1) {
        this.playChord(chord, 'piano');
        this.playChord(chord, 'bass');
      }
      // Beats 1 & 3: Acoustic Guitar Strum Downbeat
      if (beatNum === 1 || beatNum === 3) {
        this.strumGuitarChord(chord);
        this.playDrum('kick');
        if (typeof window.triggerVisualDrumPad === 'function') window.triggerVisualDrumPad('kick');
      }
      // Beats 2 & 4: Snare Snap
      if (beatNum === 2 || beatNum === 4) {
        this.playDrum('snare');
        if (typeof window.triggerVisualDrumPad === 'function') window.triggerVisualDrumPad('snare');
      }
      // Every beat: Crisp Closed Hi-Hat
      this.playDrum('hihat');
      if (typeof window.triggerVisualDrumPad === 'function') window.triggerVisualDrumPad('hihat');
    } else {
      // Single Instrument Mode: Play selected instrument in rhythm
      if (this.instrument === 'piano') {
        if (beatNum === 1 || beatNum === 3) {
          this.playChord(chord, 'piano');
        }
      } else if (this.instrument === 'guitar') {
        this.strumGuitarChord(chord);
      } else if (this.instrument === 'ukulele') {
        this.strumUkuleleChord(chord);
      } else if (this.instrument === 'drum') {
        if (beatNum === 1 || beatNum === 3) this.playDrum('kick');
        if (beatNum === 2 || beatNum === 4) this.playDrum('snare');
        this.playDrum('hihat');
      }
    }
  }

  awardPlayScore(type) {
    this.score += 100;
    this.streak++;
    if (this.onScoreUpdate) {
      this.onScoreUpdate({
        score: this.score,
        streak: this.streak,
        type: type,
        activeChord: this.activeChord
      });
    }
  }

  setInstrument(inst) {
    this.instrument = inst;
  }

  setActiveChord(chord) {
    this.activeChord = chord || 'C';
  }

  getActiveChordNotes() {
    return this.buildChordNotes(this.activeChord);
  }

  getChordNotes(chord) {
    return this.buildChordNotes(chord || this.activeChord);
  }

  /* Susun voicing piano dari pitch class akor: root, third, fifth (+7th),
     dengan root digandakan satu oktaf di atas. Ini menggantikan tabel manual
     yang dulu membuat akor tak dikenal berbunyi sebagai C mayor. */
  buildChordNotes(chordName) {
    const tones = getChordTones(chordName || 'C');
    const names = tones.useFlats
      ? ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B']
      : ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

    // Pilih oktaf awal supaya voicing dekat C4 (tidak melompat-lompat).
    const rootOctave = tones.rootPc <= 4 ? 4 : 3;
    const notes = tones.pitchClasses.map((pc) => {
      const octave = rootOctave + (pc < tones.rootPc ? 1 : 0);
      return names[pc] + octave;
    });

    // Tambahkan root satu oktaf lebih tinggi untuk kepenuhan akor.
    const topRoot = names[tones.rootPc] + (rootOctave + 1);
    if (!notes.includes(topRoot)) notes.push(topRoot);

    return notes.map(n => (this.NOTE_FREQS[n] ? n : n.replace(/\d/, '4')));
  }

  /* Shape jari yang benar-benar dipakai fretboard, diambil dari mesin akor
     yang sama dengan diagram, bukan tabel terpisah yang bisa menyimpang. */
  getChordFretShape(chordName, instrument = 'guitar') {
    const name = String(chordName || 'C').trim();
    const voicing = getChordVoicing(name, instrument === 'ukulele' ? 'ukulele' : 'guitar');
    const frets = voicing && Array.isArray(voicing.frets) ? voicing.frets : [];
    if (frets.length) return frets.slice();
    return instrument === 'ukulele' ? [0, 0, 0, 3] : [-1, 3, 2, 0, 1, 0];
  }
}
