/**
 * Apple Music-Like Lyrics (AMLL) Engine v0.3
 * Features:
 * - Syllable/word-by-word progressive karaoke sweep
 * - Spring physics autoscroll with configurable damping factor
 * - Live time offset calibration (+/- ms)
 * - Dynamic font sizing, font weight, and text alignment
 * - Glow / bloom karaoke sweep effects
 * - Japanese Romaji / Korean Romanization and Indonesian translation toggle
 * - Click-to-seek
 */
import { renderChordSVG } from './chords-engine.js';

export function hasNonLatinScript(str) {
  if (!str) return false;
  // Detect CJK Kanji/Kana, Hangul, Cyrillic, Arabic, Thai
  return /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uff66-\uff9f\uac00-\ud7af\u1100-\u11ff\u0400-\u04ff\u0600-\u06ff\u0e00-\u0e7f]/.test(str);
}

/**
 * Formats Not Angka with musical sub-beat / legato overlines (e.g. _5 -> overline 5)
 */
export function formatNotAngkaHTML(rawStr) {
  if (!rawStr) return '';
  return rawStr.replace(/_(\d+)/g, '<span class="not-angka-subbeat" title="Setengah ketuk (legato)">$1</span>');
}

/**
 * Not Angka (Numbered Musical Notation / Solfège) generator & dictionary
 * Resolves notes like 1=Do, 2=Re, 3=Mi, 4=Fa, 5=Sol, 6=La, 7=Si
 */
export function getNotAngkaForLine(lineText, chord, wordIndex, totalWords) {
  const notAngkaDict = {
    'betapa bahagianya hatiku saat': ['2 3 5', '3 5 3 5', '4 4 4', '2 5'],
    'ku duduk berdua denganmu': ['5 5 6', '_5 _4', '_3 _4 3', '6'],
    'berjalan bersamamu': ['5 5 4', '3 4 3 6'],
    'menarilah denganku': ['7 _2 7 5', '5 3 5'],
    'namun bila hari ini adalah yang terakhir': ['1 5', '5 5', '2 5', '2 5', '15 3', '5', '2 5 2'],
    'namun ku tetap bahagia': ['5 6', '5', '_4 _3', '_4 _3 6'],
    'selalu kusyukuri': ['5 _5 _4', '_3 _4', '_3 6'],
    'begitulah adanya': ['7 _2 7 5', '5 3 5'],
    'namun bila kau ingin sendiri': ['6 5', '4 5', '6', '_3 _4', '_5 _3 2'],
    'cepat cepatlah sampaikan kepadaku': ['_2 _1', '7 _1 _2', '7 _1', '_2', '7 _1 _6 5'],
    'dan, bila esok datang kembali': ['1 2 3', '3 2', '7 1 2', '3 2', '6 5 4'],
    'seperti sejak mula dimana kau bisa bercanda': ['5', '3 4 5', '5 4', '3 4 5', '5 6', '5 4 3'],
    'dan perlahan kau pun lupakan aku': ['1 2 3', '3 2 1', '7 1 2', '2 1', '6 5 4', '3 2'],
    'mimpi burukmu dimana t\'lah kutancapkan duri tajam': ['5 5', '3 4 5', '5 4 3', '2 3 4', '5 6', '5 4 3', '2 1'],
    'kau pun menangis, menangis sedih, maafkan aku': ['7 1 2', '2 1 7', '6 7 1', '2 1', '7 6 5', '6 7 1'],
    'dan, bukan maksudku, bukan inginku melukaimu': ['1 2 3', '3 2', '7 1 2', '3 2', '6 5 4', '3 2 1'],
    'sadarkah kau di sini ku pun terluka': ['5 5', '3 4 5', '5 4 3', '2 3 4', '5 6', '5 4 3'],
    'melupakanmu, menepikanmu, maafkan aku': ['7 1 2', '2 1 7', '6 7 1', '2 1', '7 6 5', '6 7 1'],
    'caci maki saja diriku': ['1 3 5', '3 2 1', '1 2 3', '5 3 2'],
    'lupakanlah / caci maki saja diriku': ['5 5', '1 3 5', '3 2 1', '1 2 3', '5 3 2'],
    'bila itu bisa membuatmu': ['3 5 3', '2 3', '4 3 2', '1 2 3'],
    'kembali bersinar dan berpijar': ['6 5 4', '3 2 1', '1 2', '3 4 5'],
    'seperti dulu kala': ['5 4 3', '2 3 4', '5 1']
  };

  const clean = (lineText || '').toLowerCase().trim();
  for (const [key, val] of Object.entries(notAngkaDict)) {
    if (clean.includes(key) && val[wordIndex]) {
      return val[wordIndex];
    }
  }

  // Harmonic diatonic fallback based on chord
  const chordScaleMap = {
    'A': ['1', '3', '5', '3 5', '1 3 5', '2 5'],
    'Bm': ['2', '4', '6', '4 6', '5 5 6', '3 4 3'],
    'C#m': ['3', '5', '7', '5 7', '7 1 2', '3 5 3'],
    'D': ['4', '6', '1', '1 3', '1 2 3', '4 6 1'],
    'E': ['5', '7', '2', '5 7', '5 5 4', '3 4 3'],
    'F#m': ['6', '1', '3', '6 1', '6 5 4', '3 2 1'],
    'C': ['1', '3', '5', '3 5', '1 3 5', '3 2 1'],
    'G': ['5', '7', '2', '5 7', '5 4 3', '2 3 4'],
    'Am': ['6', '1', '3', '6 1', '6 5 4', '3 2 1'],
    'F': ['4', '6', '1', '4 6', '4 3 2', '1 2 3'],
    'Dm': ['2', '4', '6', '2 4', '4 3 2', '6 5 4'],
    'Em': ['3', '5', '7', '3 5', '5 4 3', '7 1 2']
  };

  const pool = chordScaleMap[chord] || ['1', '3', '5', '2 3', '4 5', '6'];
  return pool[wordIndex % pool.length];
}

export class AmllLyricsEngine {
  constructor(containerId, options = {}) {
    this.container = document.getElementById(containerId);
    this.onSeek = options.onSeek || (() => {});

    // Klik per kata (Metrolist / Apple Music): lompat tepat ke awal kata.
    if (this.container) {
      this.container.addEventListener('click', (e) => {
        if (this.isTapToSyncActive) return;
        const span = e.target && e.target.closest ? e.target.closest('.word-span') : null;
        if (!span) return;
        const lineEl = span.closest('.lyric-item');
        const wordStart = parseFloat(span.dataset.start);
        if (!lineEl || isNaN(wordStart)) return;
        e.stopPropagation();
        this.onSeek(Math.max(0, (wordStart - (this.settings.timeOffsetMs || 0)) / 1000));
      });
    }
    this.doc = null;
    this.activeIndex = -1;
    // Cache optimasi: elemen baris, span kata baris aktif, dan baris aktif terakhir.
    this._lineEls = null;
    this._lineCache = null;
    this._renderedActive = -2;
    this.targetScrollTop = 0;
    this.userScrolling = false;
    this.userScrollTimeout = null;
    this.onChordClick = null;
    this.onWordClick = null;
    this.onLineSyncClick = null;
 this.onScrollOffsetChange = null;
 this.onSyncOffsetChange = options.onSyncOffsetChange || null;
 this.currentTrackId = null;
 this.isTapToSyncActive = false; this.onDocumentChange = null;

    // Load persisted settings or use defaults
    this.settings = Object.assign({
      animationStyle: 'karaoke', // 'karaoke', 'line', 'glow'
      scrollSpeed: 'smooth',     // 'smooth' (0.08), 'balanced' (0.14), 'responsive' (0.24), 'instant' (1.0)
      fontSize: 32,              // 20px - 48px
      fontWeight: '700',         // '500', '600', '700', '800'
      alignment: 'left',         // 'left', 'center'
      showRoman: true,           // Romaji / Hangul Romanization
      showTranslation: true,
      showRomanization: true,
      lineSpacing: 1.35,         // Jarak antarbaris (Metrolist typography)
      showSongParts: true,       // Marker bagian lagu (Intro / Verse / Chorus)
      showBackgroundVocals: true, // Backing vocal dengan gaya redup
      pipActive: false,     // Translated subtitle
      showChords: false,        // Chord Mode in lyrics (Default Hidden, harus ditekan dulu)
      showNotAngka: false,      // Not Angka / Solfège (1 2 3 4 5 6 7) Mode (Default Hidden)
      duetMode: 'auto',         // 'auto', 'on', 'off' Duet Mode (Apple Music)
      currentInstrument: 'guitar', // 'guitar', 'piano', 'ukulele', 'bass'
      timeOffsetMs: 0,           // Live audio-lyric offset calibration (up to +/- 30s)
      autoPitchSync: true,       // Smart pitch / vocal transient lock
      isStageMode: false,        // Apple Music / Metrolist Full Lyrics Stage Mode
      fontFamily: 'system'       // 'system', 'inter', 'poppins', 'outfit', 'jakarta', 'playfair', 'mono', 'caveat'
    }, this.loadSettings());

    // Default Akor & Not Angka: Selalu tersembunyi di awal, harus ditekan tombolnya dulu baru muncul
    this.settings.showChords = false;
    this.settings.showNotAngka = false;

    this.container.addEventListener('wheel', () => this.handleUserScroll(), { passive: true });
    this.container.addEventListener('touchmove', () => this.handleUserScroll(), { passive: true });

    this.applySettingsToDom();
    this.startScrollLoop();
  }

  loadSettings() {
    try {
      return JSON.parse(localStorage.getItem('aster_lyrics_settings') || '{}');
    } catch (e) {
      return {};
    }
  }

  saveSettings() {
    try {
      localStorage.setItem('aster_lyrics_settings', JSON.stringify(this.settings));
    } catch (e) {}
  }

  updateSettings(newSettings) {
    Object.assign(this.settings, newSettings);
    this.saveSettings();
    this.applySettingsToDom();
    this.render();
  }

  applySettingsToDom() {
    if (!this.container) return;
    const fontMap = {
      'system': '-apple-system, BlinkMacSystemFont, "Google Sans", "Segoe UI", Roboto, sans-serif',
      'inter': '"Inter", sans-serif',
      'poppins': '"Poppins", sans-serif',
      'outfit': '"Outfit", sans-serif',
      'jakarta': '"Plus Jakarta Sans", sans-serif',
      'playfair': '"Playfair Display", Georgia, serif',
      'mono': '"JetBrains Mono", "Fira Code", monospace',
      'caveat': '"Caveat", cursive, sans-serif'
    };
    const resolvedFont = fontMap[this.settings.fontFamily] || fontMap['system'];
    this.container.style.setProperty('--lyric-font-family', resolvedFont);
    document.documentElement.style.setProperty('--lyric-font-family', resolvedFont);
    this.container.style.setProperty('--lyric-font-size', `${this.settings.fontSize}px`);
    document.documentElement.style.setProperty('--lyric-font-size', `${this.settings.fontSize}px`);
    this.container.style.setProperty('--lyric-font-weight', this.settings.fontWeight);
    document.documentElement.style.setProperty('--lyric-font-weight', this.settings.fontWeight);
    this.container.classList.toggle('align-center', this.settings.alignment === 'center');
    this.container.classList.toggle('align-right', this.settings.alignment === 'right');
    const anim = this.settings.animationStyle || 'karaoke';
    this.container.classList.toggle('style-glow', anim === 'glow');
    this.container.classList.toggle('style-line', anim === 'line');
    this.container.dataset.anim = anim;
    const spacing = Math.max(1, Math.min(3, Number(this.settings.lineSpacing) || 1.35));
    const fontSize = Number(this.settings.fontSize) || 32;
    const gap = Math.round(fontSize * (spacing - 1) * 0.85);
    this.container.style.setProperty('--lyric-line-gap', gap + 'px');
    const overlay = document.getElementById('lyricsOverlay');
    if (overlay) overlay.classList.toggle('stage-mode', !!this.settings.isStageMode);
  }

 adjustOffset(deltaMs) {
 return this.setOffset((this.settings.timeOffsetMs || 0) + deltaMs);
 }

 setOffset(valMs) {
 this.settings.timeOffsetMs = Math.max(-30000, Math.min(30000, Math.round(Number(valMs) || 0)));
 this.saveSettings();
 // Offset disimpan PER LAGU supaya kalibrasi lagu A tidak menggeser lagu B.
 if (this.currentTrackId) {
 this.setTrackOffset(this.currentTrackId, this.settings.timeOffsetMs);
 }
 this.emitSyncOffsetChange();
 return this.settings.timeOffsetMs;
 }

 resetOffset() {
 return this.setOffset(0);
 }

 emitSyncOffsetChange() {
 if (typeof this.onSyncOffsetChange === 'function') {
 try { this.onSyncOffsetChange(this.settings.timeOffsetMs || 0, this.currentTrackId); } catch (e) {}
 }
 }

 autoCalibrate(currentTimeMs) {
 if (!this.doc || !this.doc.lines || this.doc.lines.length === 0) return null;
 const timed = this.doc.lines.filter(l => typeof l.time === 'number' && l.time > 0);
 if (timed.length < 2) return null;
 const adjustedNow = currentTimeMs + (this.settings.timeOffsetMs || 0);
 let bestLine = null;
 let minDiff = Infinity;
 for (const l of timed) {
 const diff = Math.abs(l.time - adjustedNow);
 if (diff < minDiff && diff < 12000) {
 minDiff = diff;
 bestLine = l;
 }
 }
 if (bestLine) {
 const rawOffset = Math.round(bestLine.time - currentTimeMs);
 const clamped = Math.max(-15000, Math.min(15000, rawOffset));
 const saved = this.setOffset(clamped);
 this.update(currentTimeMs, false, true);
 return saved;
 }
 return this.settings.timeOffsetMs || 0;
 }

  toggleStageMode(forceState) {
    const current = !!this.settings.isStageMode;
    const next = forceState !== undefined ? forceState : !current;
    this.settings.isStageMode = next;
    this.saveSettings();
    const overlay = document.getElementById('lyricsOverlay');
    if (overlay) {
      overlay.classList.toggle('stage-mode', next);
    }
    return next;
  }

  toggleRoman() {
    this.settings.showRoman = !this.settings.showRoman;
    this.saveSettings();
    this.render();
    return this.settings.showRoman;
  }

  toggleTranslation() {
    this.settings.showTranslation = !this.settings.showTranslation;
    this.saveSettings();
    this.render();
    return this.settings.showTranslation;
  }

  toggleChords() {
    this.settings.showChords = !this.settings.showChords;
    this.saveSettings();
    this.render();
    return this.settings.showChords;
  }

  toggleNotAngka() {
    this.settings.showNotAngka = !this.settings.showNotAngka;
    this.saveSettings();
    this.render();
    return this.settings.showNotAngka;
  }

  toggleDuetMode() {
    const modes = ['auto', 'on', 'off'];
    const currentIdx = modes.indexOf(this.settings.duetMode || 'auto');
    this.settings.duetMode = modes[(currentIdx + 1) % modes.length];
    this.saveSettings();
    this.render();
    return this.settings.duetMode;
  }

  detectDuet(track, lines) {
    if (this.settings.duetMode === 'off') return null;
    if (this.settings.duetMode === 'on') {
      return { isDuet: true, singer1: 'Penyanyi 1', singer2: 'Penyanyi 2' };
    }

    let isDuet = false;
    let singer1 = 'Penyanyi 1';
    let singer2 = 'Penyanyi 2';

    // 1. Check artist metadata (e.g. "Arsy Widianto & Brisia Jodie", "Afgan & Raisa", "Lady Gaga, Bradley Cooper")
    const artist = (track?.artist || '').trim();
    const splitMatch = artist.match(/^(.+?)\s*(?:&|feat\.|ft\.|with|x|X|,|\bduet\b)\s*(.+)$/i);
    if (splitMatch) {
      isDuet = true;
      singer1 = splitMatch[1].trim();
      singer2 = splitMatch[2].trim();
    }

    // 2. Check title metadata
    const title = (track?.title || '').trim();
    const titleMatch = title.match(/(?:feat\.|ft\.|with|duet with)\s+([^()\[\]]+)/i);
    if (titleMatch && !isDuet) {
      isDuet = true;
      singer1 = artist || 'Penyanyi 1';
      singer2 = titleMatch[1].trim();
    }

    // 3. Check lines for explicit duet tags
    let explicitDuetTags = 0;
    if (lines) {
      for (const line of lines) {
        const text = line.text || '';
        if (/\[(pria|wanita|cowok|cewek|male|female|singer\s*1|singer\s*2|both|bersama|duet|semua)\]/i.test(text) ||
            /^(pria|wanita|cowok|cewek|male|female|l:|p:|1:|2:)\s*/i.test(text)) {
          explicitDuetTags++;
        }
      }
      if (explicitDuetTags >= 2) {
        isDuet = true;
      }
    }

    if (!isDuet) return null;
    return { isDuet: true, singer1, singer2 };
  }

  assignDuetSingers(lines, duetInfo) {
    if (!duetInfo || !lines) return;

    let currentSinger = 'singer-1';
    let prevEndTime = 0;

    lines.forEach((line, idx) => {
      const rawText = (line.text || '').trim();

      // Check explicit tags
      if (/\[(both|bersama|duet|semua|all|chorus|reff)\]/i.test(rawText) || /^(both|bersama|duet|semua|all):/i.test(rawText)) {
        line.duetRole = 'both';
        line.duetName = `${duetInfo.singer1} & ${duetInfo.singer2}`;
        return;
      }

      if (/\[(pria|cowok|male|singer\s*1|l)\]/i.test(rawText) || /^(pria|cowok|male|singer\s*1|l:)\s*/i.test(rawText)) {
        currentSinger = 'singer-1';
        line.duetRole = 'singer-1';
        line.duetName = duetInfo.singer1;
        return;
      }

      if (/\[(wanita|cewek|female|singer\s*2|p)\]/i.test(rawText) || /^(wanita|cewek|female|singer\s*2|p:)\s*/i.test(rawText)) {
        currentSinger = 'singer-2';
        line.duetRole = 'singer-2';
        line.duetName = duetInfo.singer2;
        return;
      }

      // Check parentheses for backing/response vocals (e.g. "(kau pun menangis)")
      if (/^\(.*\)$/.test(rawText)) {
        line.duetRole = (currentSinger === 'singer-1') ? 'singer-2' : 'singer-1';
        line.duetName = (currentSinger === 'singer-1') ? duetInfo.singer2 : duetInfo.singer1;
        return;
      }

      // Check for chorus/reff keywords
      if (/reff|chorus/i.test(rawText)) {
        line.duetRole = 'both';
        line.duetName = `${duetInfo.singer1} & ${duetInfo.singer2}`;
        return;
      }

      // Alternate stanzas naturally: if gap between lines > 3.8s, or every 4 lines
      if (idx > 0 && line.time - prevEndTime > 3800) {
        currentSinger = (currentSinger === 'singer-1') ? 'singer-2' : 'singer-1';
      } else if (idx > 0 && idx % 4 === 0) {
        currentSinger = (currentSinger === 'singer-1') ? 'singer-2' : 'singer-1';
      }

      prevEndTime = line.time;
      line.duetRole = currentSinger;
      line.duetName = currentSinger === 'singer-1' ? duetInfo.singer1 : duetInfo.singer2;
    });
  }

  setInstrument(inst) {
    const validInst = ['guitar', 'piano', 'ukulele', 'bass'].includes(inst) ? inst : 'guitar';
    this.settings.currentInstrument = validInst;
    try {
      localStorage.setItem('rushtify_chord_instrument', validInst);
    } catch (e) {}
    this.saveSettings();
    this.render();
    return this.settings.currentInstrument;
  }

  applyChordsToDocument() {
    if (!this.doc || !this.doc.lines || !this.chordsData || !this.chordsData.lines) return;

    const norm = (s) => (s || '').toLowerCase().replace(/[^a-z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
    const chordEntries = this.chordsData.lines;

    // Helper to check purely instrumental tags like (Musik), [Intro], ...
    const isInstrumental = (s) => {
      const c = norm(s);
      return !c || c === 'musik' || c === 'music' || c === 'intro' || c === 'instrumental' || c === 'solo' || c === 'outro';
    };

    let lastMatchedEntry = null;
    this.doc.lines.forEach((line) => {
      const lineClean = norm(line.text);
      if (isInstrumental(lineClean)) {
        line.chords = [];
        return;
      }

      // Try semantic match against chordsData.lines
      let matchedEntry = null;
      let highestScore = 0;

      for (const entry of chordEntries) {
        const entryClean = norm(entry.text);
        if (!entryClean) continue;

        if (lineClean === entryClean) {
          matchedEntry = entry;
          highestScore = 100;
          break;
        }
        const lineWordCount = lineClean.split(' ').filter(Boolean).length;
        const entryWordCount = entryClean.split(' ').filter(Boolean).length;
        // Jangan mencocokkan satu kata (mis. "Dan") ke baris chord panjang
        // hanya karena kata itu muncul di tengah kalimat.
        const containmentAllowed = lineWordCount > 1 || entryWordCount === 1;
        if (containmentAllowed && (lineClean.includes(entryClean) || entryClean.includes(lineClean))) {
          matchedEntry = entry;
          highestScore = 80;
        } else {
          // Check overlap of words longer than 2 chars
          const lWords = lineClean.split(' ');
          const eWords = entryClean.split(' ');
          const common = lWords.filter(w => w.length > 2 && eWords.includes(w));
          if (common.length >= 2 && common.length * 20 > highestScore) {
            highestScore = common.length * 20;
            matchedEntry = entry;
          }
        }
      }

      // Jangan menempelkan satu set chord ke potongan lirik yang hanya sebagian
      // dari baris chord (mis. "Dan" atau "Datang kembali"). Set chord lengkap
      // hanya ditampilkan pada baris yang memuat frasa utuh.
      if (matchedEntry) {
        const entryClean = norm(matchedEntry.text);
        const isStrictFragment = entryClean !== lineClean
          && (entryClean.startsWith(lineClean) || entryClean.endsWith(lineClean));
        if (isStrictFragment) {
          const lineWordCount = lineClean.split(' ').filter(Boolean).length;
          const isSuffix = entryClean.endsWith(lineClean) && !entryClean.startsWith(lineClean);
          const isOneWordPrefix = entryClean.startsWith(lineClean) && lineWordCount < 2;
          const tooManyChords = Array.isArray(matchedEntry.chords) && matchedEntry.chords.length > lineWordCount;
          if (isSuffix || isOneWordPrefix || tooManyChords) matchedEntry = null;
        }
      }

      // Jika lirik dipecah menjadi beberapa baris, jangan menempelkan ulang
      // chord yang sama pada potongan lanjutan (mis. "Datang kembali" setelah
      // "Dan, bila esok"). Chord tetap di baris pertama, bukan diduplikasi.
      if (matchedEntry && matchedEntry === lastMatchedEntry) {
        const entryClean = norm(matchedEntry.text);
        if (entryClean.endsWith(lineClean) && !lineClean.startsWith(entryClean)) {
          matchedEntry = null;
        }
      }

      if (matchedEntry && highestScore >= 35) {
        lastMatchedEntry = matchedEntry;
        if (Array.isArray(matchedEntry.chords) && matchedEntry.chords.length > 0) {
          line.chords = [...matchedEntry.chords];
        } else if (matchedEntry.chord) {
          line.chords = [matchedEntry.chord];
        }
      } else {
        // Tidak ada fallback siklik: chord yang tidak cocok dengan baris lirik
        // dibiarkan kosong daripada menempelkan progresi yang salah.
        line.chords = [];
      }
    });
  }

  setChordsData(chordsData) {
    this.chordsData = chordsData;
    this.applyChordsToDocument();
    this.render();
  }

  toggleAutoPitchSync() {
    this.settings.autoPitchSync = !this.settings.autoPitchSync;
    this.saveSettings();
    return this.settings.autoPitchSync;
  }

  setTrackOffset(trackId, offsetMs) {
    this.settings.timeOffsetMs = offsetMs;
    this.saveSettings();
    try {
      const offsets = JSON.parse(localStorage.getItem('aster_track_offsets') || '{}');
      offsets[trackId] = offsetMs;
      localStorage.setItem('aster_track_offsets', JSON.stringify(offsets));
    } catch (e) {}
    return offsetMs;
  }

  loadTrackOffset(trackId) {
    try {
      const offsets = JSON.parse(localStorage.getItem('aster_track_offsets') || '{}');
      if (typeof offsets[trackId] === 'number') {
        this.settings.timeOffsetMs = offsets[trackId];
        return offsets[trackId];
      }
    } catch (e) {}
    this.settings.timeOffsetMs = 0;
    return 0;
  }

  getSpringFactor() {
    switch (this.settings.scrollSpeed) {
      case 'smooth': return 0.08;
      case 'balanced': return 0.14;
      case 'responsive': return 0.24;
      case 'instant': return 1.0;
      default: return 0.14;
    }
  }

  handleUserScroll() {
    this.userScrolling = true;
    if (this.onScrollOffsetChange) {
      this.onScrollOffsetChange(true);
    }
    clearTimeout(this.userScrollTimeout);
    this.userScrollTimeout = setTimeout(() => {
      this.userScrolling = false;
      if (this.onScrollOffsetChange && Math.abs(this.container.scrollTop - this.targetScrollTop) < 60) {
        this.onScrollOffsetChange(false);
      }
    }, 4500);
  }

  snapToActiveLine() {
    this.userScrolling = false;
    clearTimeout(this.userScrollTimeout);
    this.scrollToActiveLine();
    if (this.onScrollOffsetChange) {
      this.onScrollOffsetChange(false);
    }
  }

  syncLineToTime(lineIdx, timeMs) {
    if (!this.doc || !this.doc.lines || !this.doc.lines[lineIdx]) return 0;
    const line = this.doc.lines[lineIdx];
    const targetMs = Math.round(timeMs);
    const delta = targetMs - line.time;

    line.time = targetMs;
    // Proporsional offset geser baris-baris setelahnya agar urutan lirik tetap harmonis
    for (let i = lineIdx + 1; i < this.doc.lines.length; i++) {
      this.doc.lines[i].time = Math.max(line.time + (i - lineIdx) * 1000, this.doc.lines[i].time + delta);
    }
    this.render();
    this.snapToActiveLine();
    return delta;
  }

 setDocument(doc, currentTrack = null) {
 if (currentTrack) this.currentTrack = currentTrack;
 if (currentTrack && currentTrack.id) {
 this.currentTrackId = currentTrack.id;
 } else if (!currentTrack) {
 this.currentTrackId = null;
 }

 if (doc && Array.isArray(doc.lines) && doc.lines.length > 0) {
 // Normalisasi: waktu selalu angka (ms), buang bait kosong, lalu URUTKAN
 // berdasarkan waktu. Provider seperti LRCLIB/KuGou kadang mengirim bait
 // tidak berurutan sehingga penanda bait aktif bisa meleset jauh.
 const normalized = [];
 const seen = new Set();
 doc.lines.forEach((raw) => {
 if (!raw) return;
 const t = Number(raw.time ?? raw.time_ms ?? 0);
 const text = typeof raw.text === 'string' ? raw.text : String(raw.text || '');
 if (!text.trim()) return;
 const time = isNaN(t) || t < 0 ? 0 : Math.round(t);
 const key = time + '\u0000' + text;
 if (seen.has(key)) return;
 seen.add(key);
 normalized.push(Object.assign({}, raw, { time, text }));
 });
 normalized.sort((a, b) => a.time - b.time);
 doc.lines = normalized;
 this.doc = doc;

 let allZero = !normalized.some(l => l.time > 0);
 if (allZero && normalized.length > 1) {
 normalized.forEach((l, idx) => {
 l.time = idx * 3500;
 l.duration = 3500;
 });
 } else {
 for (let i = 0; i < normalized.length; i++) {
 const l = normalized[i];
 const next = normalized[i + 1];
 if (!l.duration || l.duration <= 0) {
 l.duration = next && next.time > l.time ? Math.min(12000, Math.max(500, next.time - l.time)) : 4000;
 }
 }
 }
 } else {
 this.doc = doc;
 }

 this.activeIndex = -1;
 // Muat kalibrasi khusus lagu ini (bukan offset global dari lagu sebelumnya).
 if (this.currentTrackId) {
 this.loadTrackOffset(this.currentTrackId);
 } else {
 this.settings.timeOffsetMs = 0;
 }
 this.emitSyncOffsetChange();
 this.applyChordsToDocument();
 this.render();
 if (typeof this.onDocumentChange === 'function') { try { this.onDocumentChange(this.doc); } catch (e) {} }
 }

  render() {
    if (!this.container) return;
    // DOM dibangun ulang: buang semua cache elemen.
    this._lineEls = null;
    this._lineCache = null;
    this._renderedActive = -2;
    this.container.innerHTML = '';

    if (!this.doc || !this.doc.lines || this.doc.lines.length === 0) {
      const wrap = document.createElement('div');
      wrap.className = 'empty-lyrics-stage';
      wrap.innerHTML = `
        <div class="vinyl-record-wrap">
          <div class="vinyl-disc">
            <div class="vinyl-grooves"></div>
            <img class="vinyl-center-art" src="${this.currentTrack?.thumbnail || '/icon-512.png'}" alt="" onerror="this.onerror=null;this.src='/icon-512.png'">
          </div>
        </div>
        <div class="empty-lyrics-info">
          <div class="empty-badge">Mode Instrumen / Audio</div>
          <h3 class="empty-title">${this.currentTrack?.title || 'Lagu Tanpa Lirik'}</h3>
          <p class="empty-artist">${this.currentTrack?.artist || ''}</p>
          <div class="empty-status" id="emptyLyricsStatus">Lirik belum tersedia untuk lagu ini</div>
        </div>
        <div id="similarLyricsContainer" class="similar-lyrics-box" style="display: none;"></div>
      `;
      this.container.appendChild(wrap);
      if (this.onNoLyrics && this.currentTrack) {
        this.onNoLyrics(this.currentTrack);
      }
      return;
    }

    const fragment = document.createDocumentFragment();
    this._lastRenderedPart = '';

    // Check Duet Mode (Apple Music / AMLL style)
    const duetInfo = this.detectDuet(this.currentTrack, this.doc.lines);
    if (duetInfo) {
      this.assignDuetSingers(this.doc.lines, duetInfo);
      this.container.classList.add('duet-mode-active');
    } else {
      this.container.classList.remove('duet-mode-active');
    }

    // Top Header: Kunci Dasar & Progresi Akor (hanya bila chord benar-benar ada)
    const chordsAvailable = this.settings.showChords && this.chordsData
      && Array.isArray(this.chordsData.lines) && this.chordsData.lines.length > 0
      && !!this.chordsData.key;

    if (this.settings.showChords && this.chordsData && !chordsAvailable) {
      const header = document.createElement('div');
      header.className = 'song-chord-header song-chord-empty';
      header.innerHTML = `
        <span class="chord-key-pill"><span class="pill-dot"></span> Chord belum tersedia</span>
        <span class="chord-meta-item">Rushtify hanya menampilkan chord yang sudah terverifikasi. Tidak ada progresi karangan.</span>
      `;
      fragment.appendChild(header);
    }

    if (chordsAvailable) {
      const header = document.createElement('div');
      header.className = 'song-chord-header';
      header.innerHTML = `
        <span class="chord-key-pill"><span class="pill-dot"></span> Do = ${this.chordsData.key}</span>
        <span class="chord-meta-item">Tempo: ${this.chordsData.tempo || '—'} BPM</span>
        <span class="chord-meta-item">Strumming: ${this.chordsData.strumming || '—'}</span>
        <span class="chord-meta-item progression">Kunci: ${(this.chordsData.progression || []).join(' - ')}</span>
      `;
      fragment.appendChild(header);

      // Intro Tablature Petikan Gitar 6-Senar (Sheila On 7 - Dan / Akustik)
      if (this.chordsData.introTab && this.chordsData.introTab.length > 0) {
        const tabCard = document.createElement('div');
        tabCard.className = 'guitar-tablature-card';
        const linesHtml = this.chordsData.introTab.map(l => `<div class="tab-line-str">${l}</div>`).join('');
        tabCard.innerHTML = `
          <div class="tab-header">
            <span class="tab-badge"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m10 8 6 4-6 4V8z"/></svg> Intro Petikan Gitar (Fingerstyle)</span>
            <span class="tab-tuning">${this.chordsData.tuning || 'Tuning: Half-Step Down (Eb Bb Gb Db Ab Eb)'}</span>
          </div>
          <div class="tab-body monospace">
            ${linesHtml}
          </div>
        `;
        fragment.appendChild(tabCard);
      }
    }

    this.doc.lines.forEach((line, idx) => {
      const lineEl = document.createElement('div');
      lineEl.className = 'lyric-item';
      lineEl.dataset.index = idx;
      lineEl.dataset.time = line.time;

      // Section marker check: [Chorus], [Verse], [Intro], [Reff], [Bridge], [Outro]
      const textTrim = (line.text || '').trim();
      const isSectionTag = /^\[(Intro|Verse|Chorus|Reff|Bridge|Outro|Solo|Pre-Chorus)[^\]]*\]$/i.test(textTrim);
      if (isSectionTag) {
        lineEl.classList.add('lyric-section-marker');
        const badge = document.createElement('div');
        badge.className = 'song-section-badge';
        badge.textContent = textTrim;
        lineEl.appendChild(badge);
        fragment.appendChild(lineEl);
        return;
      }

      if (duetInfo && line.duetRole) {
        lineEl.classList.add(`duet-${line.duetRole}`);
        // Map duetRole to actor-mode roles
        const actorMap = { 'singer-1': 'main', 'singer-2': 'duet', 'both': 'chorus' };
        if (actorMap[line.duetRole]) lineEl.dataset.actor = actorMap[line.duetRole];
      }
      if (line.agent) lineEl.dataset.agent = line.agent;
      if (line.is_background) lineEl.classList.add('lyric-background-line');

      // Marker bagian lagu ala Apple Music / Metrolist (Intro, Verse, Chorus...)
      if (this.settings.showSongParts !== false) {
        const part = String(line.song_part || '').trim();
        if (part && part !== this._lastRenderedPart) {
          this._lastRenderedPart = part;
          const partEl = document.createElement('div');
          partEl.className = 'lyric-song-part';
          const dot = document.createElement('span');
          dot.className = 'song-part-dot';
          const partLabel = document.createElement('span');
          partLabel.textContent = part;
          partEl.append(dot, partLabel);
          fragment.appendChild(partEl);
        }
      }

      lineEl.addEventListener('click', (e) => {
        if (this.isTapToSyncActive) {
          e.stopPropagation();
          if (this.onLineSyncClick) this.onLineSyncClick(idx, line);
          return;
        }
        if (e.target && e.target.closest && e.target.closest('.word-span')) return;
        this.onSeek(Math.max(0, (line.time - (this.settings.timeOffsetMs || 0)) / 1000));
      });

      // Duet Singer Indicator Badge (Tampil saat pergantian penyanyi)
      if (duetInfo && line.duetRole) {
        const prevLine = this.doc.lines[idx - 1];
        if (!prevLine || prevLine.duetRole !== line.duetRole) {
          const singerBadge = document.createElement('div');
          singerBadge.className = `duet-singer-tag ${line.duetRole}`;
          let iconSvg = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>';
          if (line.duetRole === 'both') {
            iconSvg = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
          }
          singerBadge.innerHTML = `<span class="duet-singer-icon">${iconSvg}</span> <span class="duet-singer-name">${line.duetName || (line.duetRole === 'singer-1' ? 'Penyanyi 1' : (line.duetRole === 'singer-2' ? 'Penyanyi 2' : 'Bersama'))}</span>`;
          lineEl.appendChild(singerBadge);
        }
      }

      // Main line container
      const primaryText = document.createElement('div');
      primaryText.className = 'lyric-primary';

      const inst = this.settings.currentInstrument || 'guitar';
      const hasChords = this.settings.showChords && line.chords && line.chords.length > 0;

      // Helper: Attach clean chord badge & not angka directly ABOVE the word
      const attachChordToWord = (wordSpan, assignedChord, notAngkaVal = null) => {
        if (!assignedChord && (!this.settings.showNotAngka || !notAngkaVal)) return wordSpan;

        const unit = document.createElement('span');
        unit.className = 'lyric-word-unit has-chord';

        // 1. Akor di atas kata (Chord on top)
        if (assignedChord) {
          const anchor = document.createElement('span');
          anchor.className = `word-chord-anchor ${inst}`;
          anchor.dataset.chord = assignedChord;
          anchor.title = `Akor: ${assignedChord} (${inst}) - Klik untuk simulasi fretboard/tuts`;

          const badgeHeader = document.createElement('span');
          badgeHeader.className = 'word-chord-badge';
          badgeHeader.textContent = assignedChord;
          anchor.appendChild(badgeHeader);

          anchor.addEventListener('click', (e) => {
            e.stopPropagation();
            if (this.onChordClick) this.onChordClick(assignedChord, anchor);
          });

          unit.appendChild(anchor);
        }

        // 2. Not Angka di tengah antara akor dan lirik (jika aktif)
        if (this.settings.showNotAngka && notAngkaVal) {
          const notAngkaEl = document.createElement('span');
          notAngkaEl.className = 'word-not-angka';
          notAngkaEl.innerHTML = formatNotAngkaHTML(notAngkaVal);
          unit.appendChild(notAngkaEl);
        }

        // 3. Teks kata lirik di bawah
        unit.appendChild(wordSpan);
        return unit;
      };

      // Helper: Build phrase-accurate word-to-chord distribution
      const buildChordWordMap = (totalW, chordsArr) => {
        const map = {};
        if (!chordsArr || !chordsArr.length) return map;
        const numC = chordsArr.length;
        const textLower = (line.text || '').toLowerCase();

        // Specific songbook anchor phrases from authentic chord sheets
        // 1. Sheila On 7 - "Dan" (100% matched to user's sheet)
        if (textLower.includes('dan, bila esok datang kembali') && numC >= 3) {
          map[0] = chordsArr[0]; // D on "Dan,"
          map[2] = chordsArr[1]; // C#m on "esok"
          map[4] = chordsArr[2]; // Bm on "kembali"
          return map;
        }
        if (textLower.includes('seperti sejak mula dimana kau bisa bercanda') && numC >= 1) {
          map[1] = chordsArr[0]; // A on "sejak mula"
          return map;
        }
        if (textLower.includes('dan perlahan kau pun lupakan aku') && numC >= 3) {
          map[0] = chordsArr[0]; // D on "dan"
          map[2] = chordsArr[1]; // C#m on "kau"
          map[4] = chordsArr[2]; // Bm on "lupakan"
          return map;
        }
        if (textLower.includes('mimpi burukmu') && textLower.includes('tajam') && numC >= 2) {
          map[0] = chordsArr[0]; // A on "mimpi"
          map[totalW - 1] = chordsArr[1]; // D on "tajam"
          return map;
        }
        if (textLower.includes('kau pun menangis, menangis sedih, maafkan aku') && numC >= 4) {
          map[2] = chordsArr[0]; // C#m on "menangis,"
          map[4] = chordsArr[1]; // Bm on "sedih,"
          map[5] = chordsArr[2]; // E on "maafkan"
          map[6] = chordsArr[3]; // F#m on "aku"
          return map;
        }
        if (textLower.includes('dan, bukan maksudku, bukan inginku melukaimu') && numC >= 4) {
          map[0] = chordsArr[0]; // D on "Dan,"
          map[1] = chordsArr[1]; // C#m on "bukan"
          map[4] = chordsArr[2]; // Bm on "inginku"
          map[5] = chordsArr[3]; // A on "melukaimu"
          return map;
        }
        if (textLower.includes('sadarkah kau di sini ku pun terluka') && numC >= 1) {
          map[totalW - 1] = chordsArr[numC - 1]; // D on "terluka"
          return map;
        }
        if (textLower.includes('melupakanmu, menepikanmu, maafkan aku') && numC >= 4) {
          map[0] = chordsArr[0]; // C#m on "melupakanmu"
          map[1] = chordsArr[1]; // Bm on "menepikanmu"
          map[2] = chordsArr[2]; // E on "maafkan"
          map[3] = chordsArr[3]; // F#m on "aku"
          if (numC >= 5) {
            map[Math.max(3, totalW - 1)] = chordsArr[4]; // E on end of "aku"
          }
          return map;
        }
        if ((textLower.includes('lupakanlah') || textLower.includes('caci maki')) && numC >= 1) {
          map[totalW - 1] = chordsArr[0]; // A on "diriku"
          return map;
        }
        if (textLower.includes('bila itu bisa membuatmu') && numC >= 1) {
          map[Math.min(1, totalW - 1)] = chordsArr[0]; // C#m on "itu" (sesuai sheet asli)
          return map;
        }
        if (textLower.includes('kembali bersinar dan berpijar') && numC >= 1) {
          map[Math.min(1, totalW - 1)] = chordsArr[0]; // Bm on "bersinar" (sesuai sheet asli)
          return map;
        }
        if (textLower.includes('seperti dulu kala') && numC >= 2) {
          map[Math.min(1, totalW - 1)] = chordsArr[0]; // G on "dulu" (sesuai sheet asli)
          map[totalW - 1] = chordsArr[1]; // E on "kala" (sesuai sheet asli)
          return map;
        }

        // 2. Virgoun - "Surat Cinta Untuk Starla" (100% matched to user's sheet)
        if (textLower.includes('betapa bahagianya hatiku saat') && numC >= 1) {
          map[0] = chordsArr[0]; // A on "betapa"
          return map;
        }
        if (textLower.includes('ku duduk berdua denganmu') && numC >= 1) {
          map[Math.max(0, totalW - 1)] = chordsArr[0]; // Bm on "denganmu"
          return map;
        }
        if (textLower.includes('berjalan bersamamu') && numC >= 1) {
          map[0] = chordsArr[0]; // E on "berjalan"
          return map;
        }
        if (textLower.includes('menarilah denganku') && numC >= 1) {
          map[0] = chordsArr[0]; // A on "menarilah"
          return map;
        }
        if (textLower.includes('namun bila hari ini adalah yang terakhir') && numC >= 1) {
          map[0] = chordsArr[0]; // A on "namun"
          return map;
        }
        if (textLower.includes('namun ku tetap bahagia') && numC >= 1) {
          map[Math.max(0, totalW - 1)] = chordsArr[0]; // Bm on "bahagia"
          return map;
        }
        if (textLower.includes('selalu kusyukuri') && numC >= 1) {
          map[0] = chordsArr[0]; // E on "selalu"
          return map;
        }
        if (textLower.includes('begitulah adanya') && numC >= 1) {
          map[0] = chordsArr[0]; // A on "begitulah"
          return map;
        }
        if (textLower.includes('namun bila kau ingin sendiri') && numC >= 2) {
          map[0] = chordsArr[0]; // Bm on "namun"
          map[Math.max(1, totalW - 1)] = chordsArr[1]; // E on "sendiri"
          return map;
        }
        if (textLower.includes('cepat cepatlah sampaikan kepadaku') && numC >= 2) {
          map[1] = chordsArr[0]; // C#m on "cepatlah"
          map[Math.max(2, totalW - 1)] = chordsArr[1]; // F# on "kepadaku"
          return map;
        }
        if (textLower.includes('agar ku tak berharap dan buat kau bersedih') && numC >= 2) {
          map[0] = chordsArr[0]; // Bm on "agar"
          map[Math.max(1, totalW - 1)] = chordsArr[1]; // E on "bersedih"
          return map;
        }
        if (textLower.includes("bila nanti saatnya t'lah tiba") && numC >= 2) {
          map[0] = chordsArr[0]; // A on "bila"
          map[Math.max(1, totalW - 1)] = chordsArr[1]; // E on "tiba"
          return map;
        }
        if (textLower.includes('kuingin kau menjadi istriku') && numC >= 2) {
          map[0] = chordsArr[0]; // F#m on "kuingin"
          map[Math.max(1, totalW - 1)] = chordsArr[1]; // C#m on "istriku"
          return map;
        }
        if (textLower.includes('berjalan dan menua bersamaku') && numC >= 2) {
          map[0] = chordsArr[0]; // D on "berjalan"
          map[Math.max(1, totalW - 1)] = chordsArr[1]; // A on "bersamaku"
          return map;
        }
        if (textLower.includes('hingga nanti di suatu hari') && numC >= 3) {
          map[0] = chordsArr[0]; // Bm on "hingga"
          map[2] = chordsArr[1]; // E on "suatu"
          map[Math.max(3, totalW - 1)] = chordsArr[2]; // A on "hari"
          return map;
        }

        // Standard musical progression across words
        if (numC === 1) {
          map[0] = chordsArr[0];
        } else if (numC === 2) {
          map[0] = chordsArr[0];
          const p2 = Math.max(1, Math.min(totalW - 1, Math.floor(totalW * 0.55)));
          map[p2] = chordsArr[1];
        } else if (numC === 3) {
          map[0] = chordsArr[0];
          const p2 = Math.max(1, Math.floor(totalW * 0.38));
          const p3 = Math.max(p2 + 1, Math.min(totalW - 1, Math.floor(totalW * 0.72)));
          map[p2] = chordsArr[1];
          map[p3] = chordsArr[2];
        } else if (numC === 4) {
          map[0] = chordsArr[0];
          const p2 = Math.max(1, Math.floor(totalW * 0.28));
          const p3 = Math.max(p2 + 1, Math.floor(totalW * 0.55));
          const p4 = Math.max(p3 + 1, Math.min(totalW - 1, Math.floor(totalW * 0.82)));
          map[p2] = chordsArr[1];
          map[p3] = chordsArr[2];
          map[p4] = chordsArr[3];
        } else {
          for (let ci = 0; ci < numC; ci++) {
            const targetW = Math.min(totalW - 1, Math.floor(ci * (totalW / numC)));
            map[targetW] = chordsArr[ci];
          }
        }
        return map;
      };

      // Check if word-level timestamps exist and animation mode is not pure line-mode
      if (line.words && line.words.length > 0) {
        // TTML menandai timing per suku kata ("Se", "phi", "a"), bukan per kata.
        // Gabungkan kembali suku kata menjadi satu span per kata. Satu text-run
        // membuat kerning alami ("datang", bukan "da tang") dan kata tidak bisa
        // terpotong di tengah saat baris membungkus. Karaoke tetap per kata.
        const mergedWords = [];
        let currentWord = null;
        line.words.forEach((w) => {
          const token = String(w.word || '');
          if (!token) return;
          if (currentWord && /^\s/.test(token)) {
            mergedWords.push(currentWord);
            currentWord = null;
          }
          if (!currentWord) {
            currentWord = {
              text: '',
              start: Number(w.start) || 0,
              end: Number(w.end) || Number(w.start) || 0,
              is_background: Boolean(w.is_background)
            };
          }
          currentWord.text += token;
          currentWord.end = Number(w.end) || currentWord.end;
          currentWord.is_background = currentWord.is_background || Boolean(w.is_background);
          if (/\s$/.test(token)) {
            mergedWords.push(currentWord);
            currentWord = null;
          }
        });
        if (currentWord) mergedWords.push(currentWord);

        const totalWords = mergedWords.length;
        const chordWordMap = hasChords ? buildChordWordMap(totalWords, line.chords) : {};

        mergedWords.forEach((w, wIdx) => {
          const span = document.createElement('span');
          span.className = 'word-span lyric-word-clickable' + (w.is_background && this.settings.showBackgroundVocals !== false ? ' word-background' : '');
          span.dataset.start = w.start;
          span.dataset.end = w.end;
          span.textContent = w.text;
          
          const notAngka = getNotAngkaForLine(line.text, chordWordMap[wIdx] || line.chords?.[0] || 'A', wIdx, totalWords);
          const renderedNode = attachChordToWord(span, chordWordMap[wIdx], notAngka);
          primaryText.appendChild(renderedNode);
        });
      } else {
        // Calculate natural musical word-by-word timing for lines without word timestamps
        const lineStart = Number(line.time) || 0;
 const nextLine = this.doc.lines[idx + 1];
 let lineDuration = nextLine ? (Number(nextLine.time) - lineStart) : (Number(line.duration) || 0);
 if (!(lineDuration > 0) || lineDuration > 14000) {
 const ownDuration = Number(line.duration) || 0;
 lineDuration = ownDuration > 0 && ownDuration <= 14000 ? ownDuration : 3200;
 }
 // Batasi sweep tepat sampai timestamp baris berikutnya. Sebelumnya nilai
 // minimal 1800ms membuat baris cepat (rap) masih tersapu saat baris
 // selanjutnya sudah aktif, sehingga lirik tampak tidak sinkron.
 const singDuration = Math.min(
 lineDuration,
 Math.max(200, Math.min(lineDuration * 0.95, lineDuration - 120))
 );

 const textContent = line.text || '';
 // CJK tidak memakai spasi: pecah per karakter agar karaoke tetap halus
 // meskipun provider hanya menyediakan timing per baris.
 const hasCjk = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(textContent);
 const rawTokens = hasCjk
 ? (textContent.match(/[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]|[^\s\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]+|\s+/g) || [])
 : textContent.split(/(\s+)/);
 const wordTokens = rawTokens.filter(t => !/^\s+$/.test(t));
        const totalWords = Math.max(1, wordTokens.length);

        // Pre-map chords to exact word positions
        const chordWordMap = hasChords ? buildChordWordMap(totalWords, line.chords) : {};

        const wordWeights = wordTokens.map((w, wIdx) => {
          const baseLen = Math.max(2, Math.min(w.length, 12));
          if (wIdx === wordTokens.length - 1) return baseLen * 2.6;
          if (wIdx === wordTokens.length - 2) return baseLen * 1.5;
          return baseLen;
        });
        const totalWeight = wordWeights.reduce((a, b) => a + b, 0);

        let accumulatedWeight = 0;
        let wordCounter = 0;
        rawTokens.forEach((token) => {
          if (/^\s+$/.test(token)) {
            primaryText.appendChild(document.createTextNode(token));
          } else {
            const span = document.createElement('span');
            span.className = 'word-span pseudo-word lyric-word-clickable';
            const weight = wordWeights[wordCounter] || 4;
            const wStart = lineStart + (accumulatedWeight / (totalWeight || 1)) * singDuration;
            accumulatedWeight += weight;
            const wEnd = lineStart + (accumulatedWeight / (totalWeight || 1)) * singDuration;

            span.dataset.start = Math.round(wStart);
            span.dataset.end = Math.round(wEnd);
            span.textContent = token;

            const assignedChord = chordWordMap[wordCounter];
            const notAngka = getNotAngkaForLine(line.text, assignedChord || line.chords?.[0] || 'A', wordCounter, totalWords);
            wordCounter++;

            // Anchor chord & not angka directly ABOVE this word
            const renderedNode = attachChordToWord(span, assignedChord, notAngka);
            primaryText.appendChild(renderedNode);
          }
        });
      }

      lineEl.appendChild(primaryText);

      // 1. Transliterasi / Romaji Subtitle (Hanya jika bahasa asli non-Latin: Jepang, Korea, Mandarin)
      const isForeignScript = hasNonLatinScript(line.text) || hasNonLatinScript(line.raw_text);
      if (this.settings.showRoman && isForeignScript && line.roman_text && line.roman_text.trim() !== line.text.trim()) {
        const romaEl = document.createElement('div');
        romaEl.className = 'lyric-sub-roman';
        romaEl.textContent = line.roman_text.trim();
        lineEl.appendChild(romaEl);
      }

      // 2. Terjemahan & Makna Kata Subtitle (Tepat di bawah lirik / transliterasi)
      if (this.settings.showTranslation) {
        const transText = (line.translated_text || '').trim();
        const meaningText = (line.meaning || '').trim();
        if (transText || meaningText) {
          const transEl = document.createElement('div');
          transEl.className = 'lyric-sub-trans';
          if (transText && meaningText && transText.toLowerCase() !== meaningText.toLowerCase()) {
            transEl.innerHTML = `<span class="trans-text">${transText}</span><span class="trans-meaning-tag" title="Makna kata & arti kontekstual"><span class="meaning-icon">${icons.lightbulb}</span> ${meaningText}</span>`;
          } else {
            transEl.textContent = transText || meaningText;
          }
          lineEl.appendChild(transEl);
        }
      }

      fragment.appendChild(lineEl);
    });

    // Bottom Song & Artist Card at end of lyrics stream
    const bottomCard = document.createElement('div');
    bottomCard.className = 'lyrics-bottom-artist-card';
    bottomCard.innerHTML = `
      <div class="lyrics-bottom-inner">
        <img class="lyrics-bottom-thumb" src="${this.currentTrack?.thumbnail || '/icon-512.png'}" alt="" onerror="this.onerror=null;this.src='/icon-512.png'">
        <div class="lyrics-bottom-info">
          <div class="lyrics-bottom-badge">Musik Sedang Diputar</div>
          <div class="lyrics-bottom-title">${this.currentTrack?.title || 'Lagu'}</div>
          <div class="lyrics-bottom-artist">${this.currentTrack?.artist || 'Artis'}</div>
        </div>
      </div>
    `;
    fragment.appendChild(bottomCard);

    this.container.appendChild(fragment);
  }

  /**
   * Update playback position (currentTime in milliseconds)
   * vocalSpike: dynamic boolean from Web Audio Analyser detecting vocal onset
   */
  update(timeMs, vocalSpike = false, playing = true) {
    if (!this.doc || !this.doc.lines || this.doc.lines.length === 0) return;

    // Saat di-pause, jangan terus menimpa warna kata terakhir. Menimpanya
    // dengan nilai redup membuat baris terlihat hitam sesaat setelah pause.
    if (playing === false) return;

    const overlayEl = document.getElementById('lyricsOverlay');
    const videoEl = document.getElementById('fullVideoOverlay');
    const isOverlayOpen = overlayEl ? (overlayEl.classList.contains('visible') || overlayEl.classList.contains('open')) : true;
    const isVideoOpen = videoEl ? !videoEl.classList.contains('hidden') : false;
    if (!isOverlayOpen && !this.settings.pipActive && !isVideoOpen) return;

    // Apply user calibrated time offset purely without jumpy false-positive spikes
    let calibratedTime = timeMs + (this.settings.timeOffsetMs || 0);

    let newActiveIndex = -1;
    for (let i = 0; i < this.doc.lines.length; i++) {
      const line = this.doc.lines[i];
      if (calibratedTime >= line.time) {
        newActiveIndex = i;
      } else {
        break;
      }
    }

    if (newActiveIndex !== this.activeIndex) {
      this.activeIndex = newActiveIndex;
      this.updateActiveClasses();
      if (!this.userScrolling) {
        this.scrollToActiveLine();
      }
      if (this.onActiveChordChange && this.doc?.lines?.[this.activeIndex]?.chords?.[0]) {
        const lineChord = this.doc.lines[this.activeIndex].chords[0];
        if (this.lastActiveChord !== lineChord) {
          this.lastActiveChord = lineChord;
          this.onActiveChordChange(lineChord);
        }
      }
    }

    // Progressive Word-by-word Sweep Animation (Karaoke / Glow Mode).
    // Optimasi HP: span + timing baris aktif di-cache, dan gaya hanya ditulis
    // saat status kata berubah (upcoming → singing → sung) atau saat persentase
    // sapuan bergeser ≥ 0.6%. Dulu tiap frame menulis ulang gaya semua kata.
    const animStyle = this.settings.animationStyle || 'karaoke';
    if (this.activeIndex >= 0 && animStyle !== 'line' && animStyle !== 'none') {
      let cache = this._lineCache;
      if (!cache || cache.idx !== this.activeIndex || cache.container !== this.container) {
        const activeLineEl = this.container.querySelector(`.lyric-item[data-index="${this.activeIndex}"]`);
        const words = [];
        if (activeLineEl) {
          const spans = activeLineEl.querySelectorAll('.word-span');
          for (let i = 0; i < spans.length; i++) {
            const span = spans[i];
            const start = parseFloat(span.dataset.start);
            const end = parseFloat(span.dataset.end);
            if (isNaN(start) || isNaN(end)) continue;
            words.push({
              span,
              start,
              end,
              dur: Math.max(120, end - start),
              state: -1,
              pct: -1,
              unit: span.closest('.lyric-word-unit')
            });
          }
        }
        cache = this._lineCache = { idx: this.activeIndex, container: this.container, words };
      }

      const isGlow = animStyle === 'glow';
      const words = cache.words;
      for (let wi = 0; wi < words.length; wi++) {
        const w = words[wi];
        const span = w.span;
        if (!span.isConnected) continue;
        const start = w.start;
        const end = w.end;

        let state;
        if (calibratedTime < start) state = 0;
        else if (calibratedTime >= end) state = 2;
        else state = 1;

        if (state !== w.state) {
          if (state === 0) {
            span.classList.remove('word-singing', 'word-sung');
            span.classList.add('word-upcoming');
            if (w.unit) w.unit.classList.remove('word-unit-active');
            span.style.background = 'none';
            span.style.webkitBackgroundClip = '';
            span.style.webkitTextFillColor = '';
            span.style.color = 'rgba(255, 255, 255, 0.78)';
            span.style.transform = 'translateZ(0)';
            span.style.textShadow = 'none';
            w.pct = -1;
          } else if (state === 2) {
            span.classList.remove('word-upcoming', 'word-singing');
            span.classList.add('word-sung');
            if (w.unit) w.unit.classList.remove('word-unit-active');
            span.style.background = 'none';
            span.style.webkitBackgroundClip = '';
            span.style.webkitTextFillColor = '';
            // Kata yang sudah dinyanyikan tetap terang namun sedikit redup.
            // Nilai ini sama dengan aturan CSS `.word-span.word-sung`.
            span.style.color = 'rgba(255, 255, 255, 0.84)';
            span.style.transform = 'translateZ(0)';
            span.style.textShadow = isGlow ? '0 0 10px rgba(255, 255, 255, 0.4)' : 'none';
            w.pct = -1;
          } else {
            // Word is currently being sung!
            span.classList.remove('word-upcoming', 'word-sung');
            span.classList.add('word-singing');
            const unit = w.unit;
            if (unit) {
              unit.classList.add('word-unit-active');
              const anchor = unit.querySelector('.word-chord-anchor');
              if (anchor && anchor.dataset.chord && this.onActiveChordChange) {
                const singingChord = anchor.dataset.chord;
                if (this.lastActiveChord !== singingChord) {
                  this.lastActiveChord = singingChord;
                  this.onActiveChordChange(singingChord);
                }
              }
            }
            w.pct = -1;
          }
          w.state = state;
        }

        if (state === 1) {
          const pct = Math.min(Math.max(((calibratedTime - start) / w.dur) * 100, 0), 100);
          if (w.pct >= 0 && Math.abs(pct - w.pct) < 0.6) continue;
          w.pct = pct;
          const p1 = Math.max(0, pct - 3);
          const p2 = Math.min(100, pct + 3);
          span.style.background = `linear-gradient(to right, #ffffff 0%, #ffffff ${p1}%, rgba(255, 255, 255, 0.95) ${pct}%, rgba(255, 255, 255, 0.74) ${p2}%, rgba(255, 255, 255, 0.74) 100%)`;
          span.style.webkitBackgroundClip = 'text';
          span.style.webkitTextFillColor = 'transparent';
          span.style.transform = 'scale(1.02) translateZ(0)';
          span.style.textShadow = '0 0 9px rgba(255, 255, 255, 0.4)';
        }
      }
    }
  }

  updateActiveClasses() {
    // Pindah baris tidak lagi menulis ulang gaya semua kata di seluruh lirik:
    // hanya baris yang berubah status (aktif lama, aktif baru, atau baris yang
    // terlewati saat seek) yang span katanya di-reset.
    const container = this.container;
    let lineEls = this._lineEls;
    if (!lineEls || !lineEls.length || (lineEls[0] && lineEls[0].parentNode !== container)) {
      lineEls = this._lineEls = Array.from(container.querySelectorAll('.lyric-item'));
      this._renderedActive = -2;
    }
    const prev = this._renderedActive;
    const cur = this.activeIndex;
    const jumped = prev >= 0 && Math.abs(cur - prev) > 1;

    for (let n = 0; n < lineEls.length; n++) {
      const el = lineEls[n];
      if (el.classList.contains('lyric-section-marker')) {
        if (el.style.opacity !== '1') el.style.opacity = '1';
        continue;
      }
      const idx = parseInt(el.dataset.index, 10);
      if (idx === cur) {
        el.classList.add('active');
        el.classList.remove('past', 'upcoming');
        el.style.opacity = '1';
      } else {
        el.classList.remove('active');
        const isPast = idx < cur;
        if (isPast) {
          el.classList.add('past');
          el.classList.remove('upcoming');
          // Lirik yang SUDAH ke-play (di atas): lebih redup, tenggelam lembut.
          el.style.opacity = '0.5';
        } else {
          el.classList.add('upcoming');
          el.classList.remove('past');
          // Lirik yang BELUM ke-play (di bawah): agak cerah tapi redup, tetap terbaca.
          el.style.opacity = '0.8';
        }
      }

      if (idx !== cur && idx !== prev && !jumped) continue;
      const spans = el.querySelectorAll('.word-span');
      if (spans.length === 0) continue;
      const isActiveLine = idx === cur;
      const isPastLine = idx < cur;
      for (let s = 0; s < spans.length; s++) {
        const sp = spans[s];
        if (isActiveLine) {
          // Disiapkan untuk sapuan kata; update() mengisi state sebenarnya.
          sp.classList.remove('word-singing', 'word-sung');
          sp.classList.add('word-upcoming');
          if (sp.style.background) sp.style.background = 'none';
          sp.style.webkitBackgroundClip = '';
          sp.style.webkitTextFillColor = '';
          sp.style.transform = 'translateZ(0)';
          sp.style.textShadow = 'none';
          sp.style.color = 'rgba(255, 255, 255, 0.78)';
        } else {
          sp.classList.remove('word-singing');
          sp.style.background = 'none';
          sp.style.webkitBackgroundClip = '';
          sp.style.webkitTextFillColor = '';
          sp.style.transform = 'translateZ(0)';
          sp.style.textShadow = 'none';
          if (isPastLine) {
            sp.classList.add('word-sung');
            sp.classList.remove('word-upcoming');
            sp.style.color = 'rgba(255, 255, 255, 0.52)';
          } else {
            sp.classList.add('word-upcoming');
            sp.classList.remove('word-sung');
            sp.style.color = 'rgba(255, 255, 255, 0.82)';
          }
        }
      }
    }
    this._renderedActive = cur;
  }

  scrollToActiveLine() {
    if (this.activeIndex < 0) return;
    const activeEl = this.container.querySelector(`.lyric-item[data-index="${this.activeIndex}"]`);
    if (!activeEl) return;

    const containerHeight = this.container.clientHeight;
    const cRect = this.container.getBoundingClientRect();
    const elRect = activeEl.getBoundingClientRect();
    const relTop = (elRect.top - cRect.top) + this.container.scrollTop;
    const targetOffset = relTop - (containerHeight * 0.38);
    this.targetScrollTop = Math.max(0, targetOffset);
    this.ensureScrollLoop();
  }

  getLineWords(line, idx) {
    if (!line) return [];
    if (line.words && line.words.length > 0) {
      // Provider sudah memberi timing per kata; buang entri tanpa waktu valid
      // agar sweep tidak macet di satu kata ketika durasi dari provider rusak.
      return line.words
        .map(w => {
          const start = Number(w.start);
          const rawEnd = Number(w.end);
          const safeStart = Number.isFinite(start) ? Math.max(0, start) : 0;
          return {
            word: w.word || w.text || '',
            start: safeStart,
            end: Number.isFinite(rawEnd) && rawEnd > safeStart ? rawEnd : safeStart + 300,
            isSpace: false
          };
        })
        .filter(w => w.word.length > 0);
    }
    const lineStart = Number(line.time) || 0;
    const nextLine = this.doc && this.doc.lines ? this.doc.lines[idx + 1] : null;
    let lineDuration = nextLine ? (Number(nextLine.time) - lineStart) : (Number(line.duration) || 0);
    if (!(lineDuration > 0) || lineDuration > 14000) {
      const ownDuration = Number(line.duration) || 0;
      lineDuration = ownDuration > 0 && ownDuration <= 14000 ? ownDuration : 3200;
    }
    // Jangan pernah menyapu kata melewati timestamp baris berikutnya. Dulu durasi
    // dipaksa minimal 1800ms sehingga baris cepat (rap) masih "bernyanyi" ketika
    // baris selanjutnya sudah aktif — inilah penyebab lirik terlihat tidak sinkron.
    const singDuration = Math.min(
      lineDuration,
      Math.max(200, Math.min(lineDuration * 0.95, lineDuration - 120))
    );

    const text = line.text || '';
    // Teks CJK (Jepang/Korea/Mandarin) tidak memakai spasi. Pecah per karakter
    // supaya karaoke tetap halus walau provider hanya memberi timing per baris.
    const hasCjk = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/.test(text);
    const rawTokens = hasCjk
      ? (text.match(/[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]|[^\s\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]+|\s+/g) || [])
      : text.split(/(\s+)/);
    const wordTokens = rawTokens.filter(t => !/^\s+$/.test(t));

    const wordWeights = wordTokens.map((w, wIdx) => {
      const baseLen = Math.max(2, Math.min(w.length, 12));
      if (wIdx === wordTokens.length - 1) return baseLen * 2.6;
      if (wIdx === wordTokens.length - 2) return baseLen * 1.5;
      return baseLen;
    });
    const totalWeight = wordWeights.reduce((a, b) => a + b, 0);

    let accumulatedWeight = 0;
    let wordCounter = 0;
    const words = [];
    rawTokens.forEach((token) => {
      if (/^\s+$/.test(token)) {
        words.push({ word: token, isSpace: true });
      } else {
        const weight = wordWeights[wordCounter] || 4;
        const wStart = lineStart + (accumulatedWeight / (totalWeight || 1)) * singDuration;
        accumulatedWeight += weight;
        const wEnd = lineStart + (accumulatedWeight / (totalWeight || 1)) * singDuration;
        words.push({
          word: token,
          start: Math.round(wStart),
          end: Math.round(wEnd),
          isSpace: false
        });
        wordCounter++;
      }
    });
    return words;
  }

  getCurrentLineInfo(currentTime) {
    if (!this.doc || !this.doc.lines || this.doc.lines.length === 0) {
      return {
        activeText: this.currentTrack ? `${this.currentTrack.title} • ${this.currentTrack.artist || 'Artis'}` : 'Rushtify Music',
        nextText: '',
        translation: '',
        roman: '',
        progress: 0,
        words: [],
        timeMs: 0
      };
    }
    const idx = Math.max(0, this.activeIndex >= 0 ? this.activeIndex : 0);
    const curLine = this.doc.lines[idx] || {};
    const nextLine = this.doc.lines[idx + 1] || {};

    const timeMs = (currentTime !== undefined ? currentTime * 1000 : 0) + (this.settings.timeOffsetMs || 0);
    const lineStart = curLine.time || 0;
    const lineEnd = nextLine.time || (lineStart + 4500);
    const span = Math.max(500, lineEnd - lineStart);
    const lineProgress = Math.max(0, Math.min(1, (timeMs - lineStart) / span));

    const words = this.getLineWords(curLine, idx);

    return {
      index: idx,
      activeText: curLine.text || '',
      nextText: nextLine.text || '',
      translation: curLine.translation || '',
      roman: curLine.roman || '',
      words: words,
      timeMs: timeMs,
      lineStartMs: lineStart,
      lineEndMs: lineEnd,
      progress: lineProgress
    };
  }

  ensureScrollLoop() {
    if (this._scrollLoopActive) return;
    this._scrollLoopActive = true;
    const loop = () => {
      if (document.hidden || this.userScrolling || Math.abs(this.container.scrollTop - this.targetScrollTop) <= 0.5) {
        this._scrollLoopActive = false;
        return;
      }
      const factor = this.getSpringFactor();
      if (factor >= 1.0) {
        this.container.scrollTop = this.targetScrollTop;
        this._scrollLoopActive = false;
        return;
      }
      this.container.scrollTop += (this.targetScrollTop - this.container.scrollTop) * factor;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }

  startScrollLoop() {
    this._scrollLoopActive = false;
  }

  // Demo: Assign actor roles to lyric items for testing Actor Mode
  // Cycles through: main, duet, narrator, chorus
  assignDemoActorRoles() {
    const roles = ['main', 'duet', 'narrator', 'chorus'];
    const items = this.container.querySelectorAll('.lyric-item:not(.lyric-section-marker)');
    items.forEach((item, i) => {
      item.dataset.actor = roles[i % roles.length];
    });
  }
}
