/**
 * Rushtify Chords Engine & Multi-Instrument Visualizer
 * References: chords.alday.dev, scales-chords.com, guitarchordbuilder.com
 * Supports:
 * - Guitar (6-string EADGBE with fretboard & finger dots, barre support, relative base frets)
 * - Piano (Keyboard with highlighted active keys)
 * - Ukulele (4-string GCEA)
 * - Bass (4-string EADG root & 5th notes)
 * - Dynamic Semitone Transposition (-6 to +6)
 */

export const CHORD_DATABASE = {
  // --- MAJOR CHORDS ---
  'C': {
    notes: ['C', 'E', 'G'],
    guitar: { frets: [-1, 3, 2, 0, 1, 0], fingers: [0, 3, 2, 0, 1, 0], baseFret: 1 },
    ukulele: { frets: [0, 0, 0, 3], fingers: [0, 0, 0, 3], baseFret: 1 },
    piano: [0, 4, 7], // C, E, G
    bass: { frets: [-1, 3, 2, 0], root: 'C' }
  },
  'C#': {
    notes: ['C#', 'F', 'G#'],
    guitar: { frets: [-1, 4, 3, 1, 2, 1], fingers: [0, 4, 3, 1, 2, 1], baseFret: 1, barre: 1 },
    ukulele: { frets: [1, 1, 1, 4], fingers: [1, 1, 1, 4], baseFret: 1, barre: 1 },
    piano: [1, 5, 8],
    bass: { frets: [-1, 4, 3, 1], root: 'C#' }
  },
  'Db': {
    notes: ['Db', 'F', 'Ab'],
    guitar: { frets: [-1, 4, 3, 1, 2, 1], fingers: [0, 4, 3, 1, 2, 1], baseFret: 1, barre: 1 },
    ukulele: { frets: [1, 1, 1, 4], fingers: [1, 1, 1, 4], baseFret: 1, barre: 1 },
    piano: [1, 5, 8],
    bass: { frets: [-1, 4, 3, 1], root: 'Db' }
  },
  'D': {
    notes: ['D', 'F#', 'A'],
    guitar: { frets: [-1, -1, 0, 2, 3, 2], fingers: [0, 0, 0, 1, 3, 2], baseFret: 1 },
    ukulele: { frets: [2, 2, 2, 0], fingers: [1, 2, 3, 0], baseFret: 1 },
    piano: [2, 6, 9], // D, F#, A
    bass: { frets: [-1, -1, 0, 2], root: 'D' }
  },
  'D#': {
    notes: ['D#', 'G', 'A#'],
    guitar: { frets: [-1, -1, 1, 3, 4, 3], fingers: [0, 0, 1, 2, 4, 3], baseFret: 1 },
    ukulele: { frets: [0, 3, 3, 1], fingers: [0, 2, 3, 1], baseFret: 1 },
    piano: [3, 7, 10],
    bass: { frets: [-1, -1, 1, 3], root: 'D#' }
  },
  'Eb': {
    notes: ['Eb', 'G', 'Bb'],
    guitar: { frets: [-1, -1, 1, 3, 4, 3], fingers: [0, 0, 1, 2, 4, 3], baseFret: 1 },
    ukulele: { frets: [0, 3, 3, 1], fingers: [0, 2, 3, 1], baseFret: 1 },
    piano: [3, 7, 10],
    bass: { frets: [-1, -1, 1, 3], root: 'Eb' }
  },
  'E': {
    notes: ['E', 'G#', 'B'],
    guitar: { frets: [0, 2, 2, 1, 0, 0], fingers: [0, 2, 3, 1, 0, 0], baseFret: 1 },
    ukulele: { frets: [4, 4, 4, 2], fingers: [2, 3, 4, 1], baseFret: 1 },
    piano: [4, 8, 11], // E, G#, B
    bass: { frets: [0, 2, 2, -1], root: 'E' }
  },
  'F': {
    notes: ['F', 'A', 'C'],
    guitar: { frets: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1], baseFret: 1, barre: 1 },
    ukulele: { frets: [2, 0, 1, 0], fingers: [2, 0, 1, 0], baseFret: 1 },
    piano: [5, 9, 12], // F, A, C
    bass: { frets: [1, 3, 3, -1], root: 'F' }
  },
  'F#': {
    notes: ['F#', 'A#', 'C#'],
    guitar: { frets: [2, 4, 4, 3, 2, 2], fingers: [1, 3, 4, 2, 1, 1], baseFret: 2, barre: 2 },
    ukulele: { frets: [3, 1, 2, 1], fingers: [3, 1, 2, 1], baseFret: 1 },
    piano: [6, 10, 13],
    bass: { frets: [2, 4, 4, -1], root: 'F#' }
  },
  'Gb': {
    notes: ['Gb', 'Bb', 'Db'],
    guitar: { frets: [2, 4, 4, 3, 2, 2], fingers: [1, 3, 4, 2, 1, 1], baseFret: 2, barre: 2 },
    ukulele: { frets: [3, 1, 2, 1], fingers: [3, 1, 2, 1], baseFret: 1 },
    piano: [6, 10, 13],
    bass: { frets: [2, 4, 4, -1], root: 'Gb' }
  },
  'G': {
    notes: ['G', 'B', 'D'],
    guitar: { frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 0, 0, 0, 3], baseFret: 1 },
    ukulele: { frets: [0, 2, 3, 2], fingers: [0, 1, 3, 2], baseFret: 1 },
    piano: [7, 11, 14], // G, B, D
    bass: { frets: [3, 2, 0, -1], root: 'G' }
  },
  'G#': {
    notes: ['G#', 'C', 'D#'],
    guitar: { frets: [4, 6, 6, 5, 4, 4], fingers: [1, 3, 4, 2, 1, 1], baseFret: 4, barre: 4 },
    ukulele: { frets: [5, 3, 4, 3], fingers: [4, 1, 3, 2], baseFret: 1 },
    piano: [8, 12, 15],
    bass: { frets: [4, 6, 6, -1], root: 'G#' }
  },
  'Ab': {
    notes: ['Ab', 'C', 'Eb'],
    guitar: { frets: [4, 6, 6, 5, 4, 4], fingers: [1, 3, 4, 2, 1, 1], baseFret: 4, barre: 4 },
    ukulele: { frets: [5, 3, 4, 3], fingers: [4, 1, 3, 2], baseFret: 1 },
    piano: [8, 12, 15],
    bass: { frets: [4, 6, 6, -1], root: 'Ab' }
  },
  'A': {
    notes: ['A', 'C#', 'E'],
    guitar: { frets: [-1, 0, 2, 2, 2, 0], fingers: [0, 0, 1, 2, 3, 0], baseFret: 1 },
    ukulele: { frets: [2, 1, 0, 0], fingers: [2, 1, 0, 0], baseFret: 1 },
    piano: [9, 13, 16], // A, C#, E
    bass: { frets: [-1, 0, 2, 2], root: 'A' }
  },
  'A#': {
    notes: ['A#', 'D', 'F'],
    guitar: { frets: [-1, 1, 3, 3, 3, 1], fingers: [0, 1, 2, 3, 4, 1], baseFret: 1, barre: 1 },
    ukulele: { frets: [3, 2, 1, 1], fingers: [3, 2, 1, 1], baseFret: 1, barre: 1 },
    piano: [10, 14, 17],
    bass: { frets: [-1, 1, 3, 3], root: 'A#' }
  },
  'Bb': {
    notes: ['Bb', 'D', 'F'],
    guitar: { frets: [-1, 1, 3, 3, 3, 1], fingers: [0, 1, 2, 3, 4, 1], baseFret: 1, barre: 1 },
    ukulele: { frets: [3, 2, 1, 1], fingers: [3, 2, 1, 1], baseFret: 1, barre: 1 },
    piano: [10, 14, 17],
    bass: { frets: [-1, 1, 3, 3], root: 'Bb' }
  },
  'B': {
    notes: ['B', 'D#', 'F#'],
    guitar: { frets: [-1, 2, 4, 4, 4, 2], fingers: [0, 1, 2, 3, 4, 1], baseFret: 2, barre: 2 },
    ukulele: { frets: [4, 3, 2, 2], fingers: [4, 3, 1, 1], baseFret: 1, barre: 2 },
    piano: [11, 15, 18], // B, D#, F#
    bass: { frets: [-1, 2, 4, 4], root: 'B' }
  },

  // --- MINOR CHORDS ---
  'Cm': {
    notes: ['C', 'Eb', 'G'],
    guitar: { frets: [-1, 3, 5, 5, 4, 3], fingers: [0, 1, 3, 4, 2, 1], baseFret: 3, barre: 3 },
    ukulele: { frets: [0, 3, 3, 3], fingers: [0, 1, 2, 3], baseFret: 1 },
    piano: [0, 3, 7],
    bass: { frets: [-1, 3, 5, 5], root: 'C' }
  },
  'C#m': {
    notes: ['C#', 'E', 'G#'],
    guitar: { frets: [-1, 4, 6, 6, 5, 4], fingers: [0, 1, 3, 4, 2, 1], baseFret: 4, barre: 4 },
    ukulele: { frets: [1, 1, 1, 4], fingers: [1, 1, 1, 4], baseFret: 1, barre: 1 },
    piano: [1, 4, 8],
    bass: { frets: [-1, 4, 6, 6], root: 'C#' }
  },
  'Dbm': {
    notes: ['Db', 'Fb', 'Ab'],
    guitar: { frets: [-1, 4, 6, 6, 5, 4], fingers: [0, 1, 3, 4, 2, 1], baseFret: 4, barre: 4 },
    ukulele: { frets: [1, 1, 1, 4], fingers: [1, 1, 1, 4], baseFret: 1, barre: 1 },
    piano: [1, 4, 8],
    bass: { frets: [-1, 4, 6, 6], root: 'Db' }
  },
  'Dm': {
    notes: ['D', 'F', 'A'],
    guitar: { frets: [-1, -1, 0, 2, 3, 1], fingers: [0, 0, 0, 2, 3, 1], baseFret: 1 },
    ukulele: { frets: [2, 2, 1, 0], fingers: [2, 3, 1, 0], baseFret: 1 },
    piano: [2, 5, 9],
    bass: { frets: [-1, -1, 0, 2], root: 'D' }
  },
  'D#m': {
    notes: ['D#', 'F#', 'A#'],
    guitar: { frets: [-1, -1, 1, 3, 4, 2], fingers: [0, 0, 1, 3, 4, 2], baseFret: 1 },
    ukulele: { frets: [3, 3, 2, 1], fingers: [3, 4, 2, 1], baseFret: 1 },
    piano: [3, 6, 10],
    bass: { frets: [-1, -1, 1, 3], root: 'D#' }
  },
  'Ebm': {
    notes: ['Eb', 'Gb', 'Bb'],
    guitar: { frets: [-1, -1, 1, 3, 4, 2], fingers: [0, 0, 1, 3, 4, 2], baseFret: 1 },
    ukulele: { frets: [3, 3, 2, 1], fingers: [3, 4, 2, 1], baseFret: 1 },
    piano: [3, 6, 10],
    bass: { frets: [-1, -1, 1, 3], root: 'Eb' }
  },
  'Em': {
    notes: ['E', 'G', 'B'],
    guitar: { frets: [0, 2, 2, 0, 0, 0], fingers: [0, 2, 3, 0, 0, 0], baseFret: 1 },
    ukulele: { frets: [0, 4, 3, 2], fingers: [0, 3, 2, 1], baseFret: 1 },
    piano: [4, 7, 11],
    bass: { frets: [0, 2, 2, -1], root: 'E' }
  },
  'Fm': {
    notes: ['F', 'Ab', 'C'],
    guitar: { frets: [1, 3, 3, 1, 1, 1], fingers: [1, 3, 4, 1, 1, 1], baseFret: 1, barre: 1 },
    ukulele: { frets: [1, 0, 1, 3], fingers: [1, 0, 2, 4], baseFret: 1 },
    piano: [5, 8, 12],
    bass: { frets: [1, 3, 3, -1], root: 'F' }
  },
  'F#m': {
    notes: ['F#', 'A', 'C#'],
    guitar: { frets: [2, 4, 4, 2, 2, 2], fingers: [1, 3, 4, 1, 1, 1], baseFret: 2, barre: 2 },
    ukulele: { frets: [2, 1, 2, 0], fingers: [2, 1, 3, 0], baseFret: 1 },
    piano: [6, 9, 13],
    bass: { frets: [2, 4, 4, -1], root: 'F#' }
  },
  'Gbm': {
    notes: ['Gb', 'A', 'Db'],
    guitar: { frets: [2, 4, 4, 2, 2, 2], fingers: [1, 3, 4, 1, 1, 1], baseFret: 2, barre: 2 },
    ukulele: { frets: [2, 1, 2, 0], fingers: [2, 1, 3, 0], baseFret: 1 },
    piano: [6, 9, 13],
    bass: { frets: [2, 4, 4, -1], root: 'Gb' }
  },
  'Gm': {
    notes: ['G', 'Bb', 'D'],
    guitar: { frets: [3, 5, 5, 3, 3, 3], fingers: [1, 3, 4, 1, 1, 1], baseFret: 3, barre: 3 },
    ukulele: { frets: [0, 2, 3, 1], fingers: [0, 2, 3, 1], baseFret: 1 },
    piano: [7, 10, 14],
    bass: { frets: [3, 5, 5, -1], root: 'G' }
  },
  'G#m': {
    notes: ['G#', 'B', 'D#'],
    guitar: { frets: [4, 6, 6, 4, 4, 4], fingers: [1, 3, 4, 1, 1, 1], baseFret: 4, barre: 4 },
    ukulele: { frets: [4, 3, 4, 2], fingers: [3, 2, 4, 1], baseFret: 1 },
    piano: [8, 11, 15],
    bass: { frets: [4, 6, 6, -1], root: 'G#' }
  },
  'Abm': {
    notes: ['Ab', 'B', 'Eb'],
    guitar: { frets: [4, 6, 6, 4, 4, 4], fingers: [1, 3, 4, 1, 1, 1], baseFret: 4, barre: 4 },
    ukulele: { frets: [4, 3, 4, 2], fingers: [3, 2, 4, 1], baseFret: 1 },
    piano: [8, 11, 15],
    bass: { frets: [4, 6, 6, -1], root: 'Abm' }
  },
  'Am': {
    notes: ['A', 'C', 'E'],
    guitar: { frets: [-1, 0, 2, 2, 1, 0], fingers: [0, 0, 2, 3, 1, 0], baseFret: 1 },
    ukulele: { frets: [2, 0, 0, 0], fingers: [2, 0, 0, 0], baseFret: 1 },
    piano: [9, 12, 16],
    bass: { frets: [-1, 0, 2, 2], root: 'A' }
  },
  'A#m': {
    notes: ['A#', 'C#', 'F'],
    guitar: { frets: [-1, 1, 3, 3, 2, 1], fingers: [0, 1, 3, 4, 2, 1], baseFret: 1, barre: 1 },
    ukulele: { frets: [3, 1, 1, 1], fingers: [3, 1, 1, 1], baseFret: 1, barre: 1 },
    piano: [10, 13, 17],
    bass: { frets: [-1, 1, 3, 3], root: 'A#' }
  },
  'Bbm': {
    notes: ['Bb', 'Db', 'F'],
    guitar: { frets: [-1, 1, 3, 3, 2, 1], fingers: [0, 1, 3, 4, 2, 1], baseFret: 1, barre: 1 },
    ukulele: { frets: [3, 1, 1, 1], fingers: [3, 1, 1, 1], baseFret: 1, barre: 1 },
    piano: [10, 13, 17],
    bass: { frets: [-1, 1, 3, 3], root: 'Bb' }
  },
  'Bm': {
    notes: ['B', 'D', 'F#'],
    guitar: { frets: [-1, 2, 4, 4, 3, 2], fingers: [0, 1, 3, 4, 2, 1], baseFret: 2, barre: 2 },
    ukulele: { frets: [4, 2, 2, 2], fingers: [3, 1, 1, 1], baseFret: 2, barre: 2 },
    piano: [11, 14, 18],
    bass: { frets: [-1, 2, 4, 4], root: 'B' }
  },

  // --- 7th & DOMINANT CHORDS ---
  'C7': {
    notes: ['C', 'E', 'G', 'Bb'],
    guitar: { frets: [-1, 3, 2, 3, 1, 0], fingers: [0, 3, 2, 4, 1, 0], baseFret: 1 },
    ukulele: { frets: [0, 0, 0, 1], fingers: [0, 0, 0, 1], baseFret: 1 },
    piano: [0, 4, 7, 10],
    bass: { frets: [-1, 3, 2, 3], root: 'C' }
  },
  'D7': {
    notes: ['D', 'F#', 'A', 'C'],
    guitar: { frets: [-1, -1, 0, 2, 1, 2], fingers: [0, 0, 0, 2, 1, 3], baseFret: 1 },
    ukulele: { frets: [2, 0, 2, 0], fingers: [1, 0, 2, 0], baseFret: 1 },
    piano: [2, 6, 9, 12],
    bass: { frets: [-1, -1, 0, 2], root: 'D' }
  },
  'E7': {
    notes: ['E', 'G#', 'B', 'D'],
    guitar: { frets: [0, 2, 0, 1, 0, 0], fingers: [0, 2, 0, 1, 0, 0], baseFret: 1 },
    ukulele: { frets: [1, 2, 0, 2], fingers: [1, 2, 0, 3], baseFret: 1 },
    piano: [4, 8, 11, 14],
    bass: { frets: [0, 2, 0, 2], root: 'E' }
  },
  'F7': {
    notes: ['F', 'A', 'C', 'Eb'],
    guitar: { frets: [1, 3, 1, 2, 1, 1], fingers: [1, 3, 1, 2, 1, 1], baseFret: 1, barre: 1 },
    ukulele: { frets: [2, 3, 1, 0], fingers: [2, 3, 1, 0], baseFret: 1 },
    piano: [5, 9, 12, 15],
    bass: { frets: [1, 3, 1, 3], root: 'F' }
  },
  'F#7': {
    notes: ['F#', 'A#', 'C#', 'E'],
    guitar: { frets: [2, 4, 2, 3, 2, 2], fingers: [1, 3, 1, 2, 1, 1], baseFret: 2, barre: 2 },
    ukulele: { frets: [3, 4, 2, 1], fingers: [3, 4, 2, 1], baseFret: 1 },
    piano: [6, 10, 13, 16],
    bass: { frets: [2, 4, 2, 4], root: 'F#' }
  },
  'G7': {
    notes: ['G', 'B', 'D', 'F'],
    guitar: { frets: [3, 2, 0, 0, 0, 1], fingers: [3, 2, 0, 0, 0, 1], baseFret: 1 },
    ukulele: { frets: [0, 2, 1, 2], fingers: [0, 2, 1, 3], baseFret: 1 },
    piano: [7, 11, 14, 17],
    bass: { frets: [3, 2, 0, 3], root: 'G' }
  },
  'A7': {
    notes: ['A', 'C#', 'E', 'G'],
    guitar: { frets: [-1, 0, 2, 0, 2, 0], fingers: [0, 0, 2, 0, 3, 0], baseFret: 1 },
    ukulele: { frets: [0, 1, 0, 0], fingers: [0, 1, 0, 0], baseFret: 1 },
    piano: [9, 13, 16, 19],
    bass: { frets: [-1, 0, 2, 0], root: 'A' }
  },
  'B7': {
    notes: ['B', 'D#', 'F#', 'A'],
    guitar: { frets: [-1, 2, 1, 2, 0, 2], fingers: [0, 2, 1, 3, 0, 4], baseFret: 1 },
    ukulele: { frets: [2, 3, 2, 2], fingers: [1, 2, 1, 1], baseFret: 1, barre: 2 },
    piano: [11, 15, 18, 21],
    bass: { frets: [-1, 2, 1, 2], root: 'B' }
  },

  // --- MAJOR 7TH CHORDS ---
  'Cmaj7': {
    notes: ['C', 'E', 'G', 'B'],
    guitar: { frets: [-1, 3, 2, 0, 0, 0], fingers: [0, 3, 2, 0, 0, 0], baseFret: 1 },
    ukulele: { frets: [0, 0, 0, 2], fingers: [0, 0, 0, 2], baseFret: 1 },
    piano: [0, 4, 7, 11],
    bass: { frets: [-1, 3, 2, 0], root: 'C' }
  },
  'Dmaj7': {
    notes: ['D', 'F#', 'A', 'C#'],
    guitar: { frets: [-1, -1, 0, 2, 2, 2], fingers: [0, 0, 0, 1, 1, 1], baseFret: 1, barre: 2 },
    ukulele: { frets: [2, 2, 2, 4], fingers: [1, 1, 1, 3], baseFret: 1 },
    piano: [2, 6, 9, 13],
    bass: { frets: [-1, -1, 0, 2], root: 'D' }
  },
  'Fmaj7': {
    notes: ['F', 'A', 'C', 'E'],
    guitar: { frets: [-1, -1, 3, 2, 1, 0], fingers: [0, 0, 3, 2, 1, 0], baseFret: 1 },
    ukulele: { frets: [2, 4, 1, 0], fingers: [2, 4, 1, 0], baseFret: 1 },
    piano: [5, 9, 12, 16],
    bass: { frets: [1, 3, 2, -1], root: 'F' }
  },
  'Gmaj7': {
    notes: ['G', 'B', 'D', 'F#'],
    guitar: { frets: [3, 2, 0, 0, 0, 2], fingers: [2, 1, 0, 0, 0, 3], baseFret: 1 },
    ukulele: { frets: [0, 2, 2, 2], fingers: [0, 1, 1, 1], baseFret: 1, barre: 2 },
    piano: [7, 11, 14, 18],
    bass: { frets: [3, 2, 0, 4], root: 'G' }
  },
  'Amaj7': {
    notes: ['A', 'C#', 'E', 'G#'],
    guitar: { frets: [-1, 0, 2, 1, 2, 0], fingers: [0, 0, 2, 1, 3, 0], baseFret: 1 },
    ukulele: { frets: [1, 1, 0, 0], fingers: [1, 2, 0, 0], baseFret: 1 },
    piano: [9, 13, 16, 20],
    bass: { frets: [-1, 0, 2, 1], root: 'A' }
  },

  // --- MINOR 7TH CHORDS ---
  'Am7': {
    notes: ['A', 'C', 'E', 'G'],
    guitar: { frets: [-1, 0, 2, 0, 1, 0], fingers: [0, 0, 2, 0, 1, 0], baseFret: 1 },
    ukulele: { frets: [0, 0, 0, 0], fingers: [0, 0, 0, 0], baseFret: 1 },
    piano: [9, 12, 16, 19],
    bass: { frets: [-1, 0, 2, 0], root: 'A' }
  },
  'Dm7': {
    notes: ['D', 'F', 'A', 'C'],
    guitar: { frets: [-1, -1, 0, 2, 1, 1], fingers: [0, 0, 0, 2, 1, 1], baseFret: 1, barre: 1 },
    ukulele: { frets: [2, 2, 1, 3], fingers: [2, 3, 1, 4], baseFret: 1 },
    piano: [2, 5, 9, 12],
    bass: { frets: [-1, -1, 0, 2], root: 'D' }
  },
  'Em7': {
    notes: ['E', 'G', 'B', 'D'],
    guitar: { frets: [0, 2, 0, 0, 0, 0], fingers: [0, 2, 0, 0, 0, 0], baseFret: 1 },
    ukulele: { frets: [0, 2, 0, 2], fingers: [0, 1, 0, 2], baseFret: 1 },
    piano: [4, 7, 11, 14],
    bass: { frets: [0, 2, 0, 2], root: 'E' }
  },
  'Bm7': {
    notes: ['B', 'D', 'F#', 'A'],
    guitar: { frets: [-1, 2, 0, 2, 0, 2], fingers: [0, 1, 0, 2, 0, 3], baseFret: 1 },
    ukulele: { frets: [2, 2, 2, 2], fingers: [1, 1, 1, 1], baseFret: 1, barre: 2 },
    piano: [11, 14, 18, 21],
    bass: { frets: [-1, 2, 0, 2], root: 'B' }
  },
  'F#m7': {
    notes: ['F#', 'A', 'C#', 'E'],
    guitar: { frets: [2, 4, 2, 2, 2, 2], fingers: [1, 3, 1, 1, 1, 1], baseFret: 2, barre: 2 },
    ukulele: { frets: [2, 4, 2, 4], fingers: [1, 3, 2, 4], baseFret: 1 },
    piano: [6, 9, 13, 16],
    bass: { frets: [2, 4, 2, 4], root: 'F#' }
  },

  // --- SUSPENDED & ADD CHORDS ---
  'Dsus4': {
    notes: ['D', 'G', 'A'],
    guitar: { frets: [-1, -1, 0, 2, 3, 3], fingers: [0, 0, 0, 1, 2, 3], baseFret: 1 },
    ukulele: { frets: [2, 2, 3, 0], fingers: [1, 2, 3, 0], baseFret: 1 },
    piano: [2, 7, 9],
    bass: { frets: [-1, -1, 0, 5], root: 'D' }
  },
  'Asus4': {
    notes: ['A', 'D', 'E'],
    guitar: { frets: [-1, 0, 2, 2, 3, 0], fingers: [0, 0, 1, 2, 3, 0], baseFret: 1 },
    ukulele: { frets: [2, 2, 0, 0], fingers: [1, 2, 0, 0], baseFret: 1 },
    piano: [9, 14, 16],
    bass: { frets: [-1, 0, 2, 5], root: 'A' }
  },
  'Esus4': {
    notes: ['E', 'A', 'B'],
    guitar: { frets: [0, 2, 2, 2, 0, 0], fingers: [0, 2, 3, 4, 0, 0], baseFret: 1 },
    ukulele: { frets: [4, 4, 0, 2], fingers: [2, 3, 0, 1], baseFret: 1 },
    piano: [4, 9, 11],
    bass: { frets: [0, 2, 2, 0], root: 'E' }
  },
  'Gsus4': {
    notes: ['G', 'C', 'D'],
    guitar: { frets: [3, 3, 0, 0, 1, 3], fingers: [2, 3, 0, 0, 1, 4], baseFret: 1 },
    ukulele: { frets: [0, 2, 3, 3], fingers: [0, 1, 2, 3], baseFret: 1 },
    piano: [7, 12, 14],
    bass: { frets: [3, 3, 0, 5], root: 'G' }
  }
};

const CHROMATIC_SCALE = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

const PITCH_CLASS = {
  'C': 0, 'B#': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'Fb': 4,
  'E#': 5, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10,
  'Bb': 10, 'B': 11, 'Cb': 11
};

const PC_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const PC_NAMES_FLAT = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

// Interval (semitone) untuk kualitas akor yang umum dipakai lagu pop/rock.
const CHORD_INTERVALS = [
  { re: /^(maj7|M7|Δ7)/, intervals: [0, 4, 7, 11], quality: 'maj7' },
  { re: /^(m7b5|m7-5|ø7?)/, intervals: [0, 3, 6, 10], quality: 'm7b5' },
  { re: /^(m7|min7|-7)/, intervals: [0, 3, 7, 10], quality: 'm7' },
  { re: /^(7sus4|7sus)/, intervals: [0, 5, 7, 10], quality: '7sus4' },
  { re: /^(7)/, intervals: [0, 4, 7, 10], quality: '7' },
  { re: /^(m9|min9|-9)/, intervals: [0, 3, 7, 10, 14], quality: 'm9' },
  { re: /^(maj9|M9|Δ9)/, intervals: [0, 4, 7, 11, 14], quality: 'maj9' },
  { re: /^(9)/, intervals: [0, 4, 7, 10, 14], quality: '9' },
  { re: /^(m6|min6|-6)/, intervals: [0, 3, 7, 9], quality: 'm6' },
  { re: /^(6)/, intervals: [0, 4, 7, 9], quality: '6' },
  { re: /^(sus2)/, intervals: [0, 2, 7], quality: 'sus2' },
  { re: /^(sus4|sus)/, intervals: [0, 5, 7], quality: 'sus4' },
  { re: /^(add9)/, intervals: [0, 4, 7, 14], quality: 'add9' },
  { re: /^(dim7|°7)/, intervals: [0, 3, 6, 9], quality: 'dim7' },
  { re: /^(dim|°)/, intervals: [0, 3, 6], quality: 'dim' },
  { re: /^(aug|\+)/, intervals: [0, 4, 8], quality: 'aug' },
  { re: /^(m|min|-)(?!aj)/, intervals: [0, 3, 7], quality: 'm' },
  { re: /^()/, intervals: [0, 4, 7], quality: 'maj' }
];

/**
 * Uraikan simbol akor menjadi pitch class + nama nada.
 * Dipakai semua diagram agar gitar, piano, ukulele dan bass konsisten.
 */
export function getChordTones(chordName) {
  const raw = String(chordName || '').trim();
  const match = raw.match(/^([A-Ga-g][b#]?)(.*)$/);
  if (!match) {
    return { root: 'C', rootPc: 0, intervals: [0, 4, 7], quality: 'maj', pitchClasses: [0, 4, 7], notes: ['C', 'E', 'G'], useFlats: false };
  }

  const rootName = match[1][0].toUpperCase() + match[1].slice(1);
  const rootPc = PITCH_CLASS[rootName] ?? 0;
  const suffix = match[2] || '';

  let quality = 'maj';
  let intervals = [0, 4, 7];
  for (const entry of CHORD_INTERVALS) {
    if (entry.re.test(suffix)) {
      quality = entry.quality;
      intervals = entry.intervals;
      break;
    }
  }

  const useFlats = rootName.includes('b') || ['Bb', 'Eb', 'Ab', 'Db', 'Gb'].includes(rootName);
  const names = useFlats ? PC_NAMES_FLAT : PC_NAMES_SHARP;
  const pitchClasses = intervals.map(i => (rootPc + i) % 12);
  const notes = pitchClasses.map(pc => names[pc]);

  return { root: rootName, rootPc, intervals, quality, pitchClasses, notes, useFlats };
}

/**
 * Diagram gitar untuk akor yang belum punya bentuk di database.
 * Memakai bentuk barre E-shape / A-shape yang memang benar secara teori.
 */
function buildGuitarFallback(chordName) {
  const { rootPc, quality } = getChordTones(chordName);

  // Bentuk dasar relatif terhadap senar terendah (E = 0).
  const SHAPES = {
    maj: { strings: [0, 2, 2, 1, 0, 0], barreOffsets: [0, 2, 2, 1, 0, 0], rootString: 0 },
    m: { strings: [0, 2, 2, 0, 0, 0], rootString: 0 },
    '7': { strings: [0, 2, 0, 1, 0, 0], rootString: 0 },
    m7: { strings: [0, 2, 0, 0, 0, 0], rootString: 0 },
    maj7: { strings: [0, 2, 1, 1, 0, 0], rootString: 0 },
    sus4: { strings: [0, 2, 2, 2, 0, 0], rootString: 0 },
    sus2: { strings: [0, 2, 4, 4, 0, 0], rootString: 0 }
  };
  const shape = SHAPES[quality] || SHAPES.maj;

  const openPcs = [4, 9, 14, 19, 23, 28]; // E A D G B E (pitch class + oktaf)
  const rootFret = ((rootPc - 4) % 12 + 12) % 12;
  const baseFret = rootFret === 0 ? 1 : rootFret;

  const frets = shape.strings.map((offset, idx) => {
    const absolute = offset + rootFret;
    return absolute === 0 ? 0 : absolute;
  });
  const fingers = frets.map(f => (f === 0 ? 0 : Math.min(4, Math.max(1, f - baseFret + 1))));

  return {
    frets,
    fingers,
    baseFret: baseFret > 1 ? baseFret : 1,
    barre: baseFret > 1 && quality !== 'sus2' ? baseFret : undefined
  };
}

/**
 * Cari voicing ukulele yang benar (GCEA) untuk akor apa pun.
 */
function buildUkuleleFallback(chordName) {
  const { pitchClasses } = getChordTones(chordName);
  const openPcs = [7, 0, 4, 9]; // G C E A
  const target = new Set(pitchClasses);

  let best = null;
  let bestScore = Infinity;

  const tryFrets = (idx, frets) => {
    if (idx === 4) {
      const sounding = frets.map((f, s) => (openPcs[s] + f) % 12);
      const unique = new Set(sounding);
      const coversAll = [...target].every(pc => unique.has(pc));
      const maxFret = Math.max(...frets);
      const sum = frets.reduce((a, b) => a + b, 0);
      const openCount = frets.filter(f => f === 0).length;
      if (!coversAll) return;
      const score = maxFret * 10 + sum - openCount * 1.5;
      if (score < bestScore) {
        bestScore = score;
        best = frets.slice();
      }
      return;
    }
    for (let f = 0; f <= 6; f++) {
      frets[idx] = f;
      tryFrets(idx + 1, frets);
    }
  };
  tryFrets(0, [0, 0, 0, 0]);

  const frets = best || [0, 0, 0, 3];
  const maxFret = Math.max(...frets);
  const baseFret = maxFret <= 4 ? 1 : Math.min(...frets.filter(f => f > 0));
  const fingers = frets.map(f => (f === 0 ? 0 : Math.min(4, Math.max(1, f - baseFret + 1))));
  return { frets, fingers, baseFret };
}

/**
 * Transpose a chord by semitones (-12 to +12)
 */
export function transposeChord(chord, semitones) {
  if (!chord || semitones === 0) return chord;
  const m = chord.match(/^([A-G][b#]?)(.*)$/);
  if (!m) return chord;
  let root = m[1];
  const suffix = m[2];

  if (root === 'Db') root = 'C#';
  if (root === 'D#') root = 'Eb';
  if (root === 'Gb') root = 'F#';
  if (root === 'G#') root = 'Ab';
  if (root === 'A#') root = 'Bb';

  let idx = CHROMATIC_SCALE.indexOf(root);
  if (idx === -1) return chord;

  let newIdx = (idx + semitones) % 12;
  if (newIdx < 0) newIdx += 12;

  return CHROMATIC_SCALE[newIdx] + suffix;
}

/**
 * Resolve Chord Data dengan fallback yang benar secara teori musik
 * (bukan menempelkan akor C untuk semua akor yang tidak dikenal).
 */
function resolveChord(chordName) {
  if (CHORD_DATABASE[chordName]) return CHORD_DATABASE[chordName];

  // Try alias / enharmonic
  let alias = chordName;
  if (alias.startsWith('Db')) alias = 'C#' + alias.slice(2);
  else if (alias.startsWith('D#')) alias = 'Eb' + alias.slice(2);
  else if (alias.startsWith('Gb')) alias = 'F#' + alias.slice(2);
  else if (alias.startsWith('G#')) alias = 'Ab' + alias.slice(2);
  else if (alias.startsWith('A#')) alias = 'Bb' + alias.slice(2);

  if (CHORD_DATABASE[alias]) return CHORD_DATABASE[alias];

  // Hitung dari interval akor: hasilnya tetap akor yang diminta,
  // hanya bentuk jarinya yang disederhanakan.
  const tones = getChordTones(chordName);
  return {
    notes: tones.notes,
    piano: tones.pitchClasses,
    guitar: buildGuitarFallback(chordName),
    ukulele: buildUkuleleFallback(chordName),
    bass: {
      frets: [-1, -1, ((tones.rootPc - 2) % 12 + 12) % 12, -1],
      root: tones.root
    }
  };
}

/**
 * Generate Chord Diagram SVG for Guitar (6-string fretboard)
 */
export function renderGuitarSVG(chordName, isMini = false) {
  const chordInfo = resolveChord(chordName);
  const data = chordInfo?.guitar || { frets: [-1, 0, 2, 2, 1, 0], fingers: [0, 0, 2, 3, 1, 0], baseFret: 1 };
  const width = 160;
  const height = isMini ? 155 : 180;
  const topPad = isMini ? 24 : 34;
  const leftPad = 25;
  const numStrings = 6;
  const numFrets = 4;
  const stringSpacing = 22;
  const fretSpacing = 28;
  const baseFret = data.baseFret || 1;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" class="chord-diagram-svg">`;
  if (!isMini) {
    svg += `<text x="${width / 2}" y="20" text-anchor="middle" font-size="15" font-weight="bold" fill="#a78bfa">${chordName} (Gitar)</text>`;
  }

  // Nut / Base Fret line
  const nutStroke = baseFret === 1 ? 4.5 : 1.5;
  const nutColor = baseFret === 1 ? '#e2e8f0' : 'rgba(255,255,255,0.4)';
  svg += `<line x1="${leftPad}" y1="${topPad}" x2="${leftPad + (numStrings - 1) * stringSpacing}" y2="${topPad}" stroke="${nutColor}" stroke-width="${nutStroke}"/>`;

  if (baseFret > 1) {
    svg += `<text x="${leftPad - 16}" y="${topPad + 18}" font-size="12" font-weight="bold" fill="#38bdf8">${baseFret}fr</text>`;
  }

  // Fret horizontal lines
  for (let f = 1; f <= numFrets; f++) {
    const y = topPad + f * fretSpacing;
    svg += `<line x1="${leftPad}" y1="${y}" x2="${leftPad + (numStrings - 1) * stringSpacing}" y2="${y}" stroke="rgba(255,255,255,0.2)" stroke-width="1.2"/>`;
  }

  // String vertical lines
  for (let s = 0; s < numStrings; s++) {
    const x = leftPad + s * stringSpacing;
    svg += `<line x1="${x}" y1="${topPad}" x2="${x}" y2="${topPad + numFrets * fretSpacing}" stroke="rgba(255,255,255,0.4)" stroke-width="1.2"/>`;

    // String marker (X = mute, O = open)
    const fretVal = data.frets[s];
    if (fretVal === -1) {
      svg += `<text x="${x}" y="${topPad - 6}" text-anchor="middle" font-size="12" fill="#ef4444" font-weight="bold">✕</text>`;
    } else if (fretVal === 0) {
      svg += `<circle cx="${x}" cy="${topPad - 9}" r="4" fill="none" stroke="#10b981" stroke-width="1.8"/>`;
    }
  }

  // Barre Chord visual bar (if specified)
  if (data.barre) {
    const barreFret = data.barre;
    const relBarreFret = baseFret > 1 ? (barreFret - baseFret + 1) : barreFret;
    if (relBarreFret >= 1 && relBarreFret <= numFrets) {
      const barreY = topPad + (relBarreFret - 0.5) * fretSpacing;
      // Find lowest and highest string with this barre
      let minS = 0;
      let maxS = 5;
      for (let s = 0; s < 6; s++) {
        if (data.frets[s] === barreFret) { minS = s; break; }
      }
      for (let s = 5; s >= 0; s--) {
        if (data.frets[s] === barreFret) { maxS = s; break; }
      }
      const x1 = leftPad + minS * stringSpacing;
      const x2 = leftPad + maxS * stringSpacing;
      svg += `<rect x="${x1 - 6}" y="${barreY - 6}" width="${(x2 - x1) + 12}" height="12" rx="6" fill="rgba(139, 92, 246, 0.45)" stroke="#a78bfa" stroke-width="1.2"/>`;
    }
  }

  // Finger Dots on fretboard
  for (let s = 0; s < numStrings; s++) {
    const fretVal = data.frets[s];
    if (fretVal > 0) {
      const relFret = baseFret > 1 ? (fretVal - baseFret + 1) : fretVal;
      if (relFret >= 1 && relFret <= numFrets) {
        const x = leftPad + s * stringSpacing;
        const dotY = topPad + (relFret - 0.5) * fretSpacing;
        svg += `<circle cx="${x}" cy="${dotY}" r="7.5" fill="#8b5cf6" stroke="#fff" stroke-width="1.6"/>`;
        if (data.fingers && data.fingers[s] > 0) {
          svg += `<text x="${x}" y="${dotY + 3.8}" text-anchor="middle" font-size="10.5" font-weight="bold" fill="#fff">${data.fingers[s]}</text>`;
        }
      }
    }
  }

  // String names at bottom (E, A, D, G, B, e)
  const stringNames = ['E', 'A', 'D', 'G', 'B', 'e'];
  for (let s = 0; s < numStrings; s++) {
    const x = leftPad + s * stringSpacing;
    svg += `<text x="${x}" y="${topPad + numFrets * fretSpacing + 14}" text-anchor="middle" font-size="9" fill="rgba(255,255,255,0.4)">${stringNames[s]}</text>`;
  }

  svg += `</svg>`;
  return svg;
}

/**
 * Generate Piano Keyboard Chord SVG
 * Voicing selalu dibangun dari pitch class akor (root, third, fifth, seventh)
 * sehingga tidak ada nada "nyasar" dari tabel manual yang tidak konsisten.
 */
export function renderPianoSVG(chordName, isMini = false) {
  const tones = getChordTones(chordName);
  const activePcs = tones.pitchClasses;
  const width = 200;
  const height = isMini ? 112 : 138;
  const numWhiteKeys = 14;
  const whiteW = width / numWhiteKeys;
  const whiteH = isMini ? 66 : 82;
  const blackW = whiteW * 0.65;
  const blackH = isMini ? 40 : 50;
  const yOffset = isMini ? 22 : 34;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" class="chord-diagram-svg">`;
  if (!isMini) {
    svg += `<text x="${width / 2}" y="18" text-anchor="middle" font-size="14" font-weight="700" fill="#38bdf8">${chordName} · Piano</text>`;
    svg += `<text x="${width / 2}" y="31" text-anchor="middle" font-size="9.5" fill="rgba(255,255,255,0.55)">${tones.notes.join(' · ')}</text>`;
  }

  const whiteNoteIndices = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23];
  const blackNotes = [
    { note: 1, pos: 0.65 },
    { note: 3, pos: 1.65 },
    { note: 6, pos: 3.65 },
    { note: 8, pos: 4.65 },
    { note: 10, pos: 5.65 },
    { note: 13, pos: 7.65 },
    { note: 15, pos: 8.65 },
    { note: 18, pos: 10.65 },
    { note: 20, pos: 11.65 },
    { note: 22, pos: 12.65 }
  ];

  // Draw white keys
  for (let i = 0; i < numWhiteKeys; i++) {
    const x = i * whiteW;
    const pitch = whiteNoteIndices[i] % 12;
    const isRoot = pitch === tones.rootPc;
    const isActive = activePcs.includes(pitch);
    const fill = isRoot ? '#7c3aed' : (isActive ? '#a78bfa' : '#f8fafc');
    svg += `<rect x="${x + 0.5}" y="${yOffset}" width="${whiteW - 1}" height="${whiteH}" fill="${fill}" rx="3" stroke="#334155" stroke-width="1"/>`;
    if (isActive) {
      svg += `<circle cx="${x + whiteW / 2}" cy="${yOffset + whiteH - 11}" r="3.6" fill="${isRoot ? '#fff' : '#4c1d95'}"/>`;
    }
    if (!isMini) {
      svg += `<text x="${x + whiteW / 2}" y="${yOffset + whiteH - 24}" text-anchor="middle" font-size="7.5" fill="${isActive ? '#f8fafc' : '#64748b'}">${PC_NAMES_SHARP[pitch]}</text>`;
    }
  }

  // Draw black keys
  for (const bk of blackNotes) {
    const x = bk.pos * whiteW;
    const pitch = bk.note % 12;
    const isRoot = pitch === tones.rootPc;
    const isActive = activePcs.includes(pitch);
    const fill = isRoot ? '#c026d3' : (isActive ? '#f43f5e' : '#0f172a');
    svg += `<rect x="${x}" y="${yOffset}" width="${blackW}" height="${blackH}" fill="${fill}" rx="2" stroke="#1e293b" stroke-width="1"/>`;
    if (isActive) {
      svg += `<circle cx="${x + blackW / 2}" cy="${yOffset + blackH - 9}" r="3" fill="#fff"/>`;
    }
  }

  svg += `</svg>`;
  return svg;
}

/**
 * Generate Ukulele Chord Diagram SVG (4-string GCEA)
 */
export function renderUkuleleSVG(chordName, isMini = false) {
  const chordInfo = resolveChord(chordName);
  const data = chordInfo?.ukulele || { frets: [0, 0, 0, 3], fingers: [0, 0, 0, 3], baseFret: 1 };
  const width = 140;
  const height = isMini ? 150 : 175;
  const topPad = isMini ? 24 : 34;
  const leftPad = 25;
  const numStrings = 4;
  const numFrets = 4;
  const stringSpacing = 28;
  const fretSpacing = 26;
  const baseFret = data.baseFret || 1;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" class="chord-diagram-svg">`;
  if (!isMini) {
    svg += `<text x="${width / 2}" y="20" text-anchor="middle" font-size="15" font-weight="bold" fill="#06b6d4">${chordName} (Ukulele)</text>`;
  }

  const nutStroke = baseFret === 1 ? 4 : 1.5;
  svg += `<line x1="${leftPad}" y1="${topPad}" x2="${leftPad + (numStrings - 1) * stringSpacing}" y2="${topPad}" stroke="#e2e8f0" stroke-width="${nutStroke}"/>`;

  if (baseFret > 1) {
    svg += `<text x="${leftPad - 16}" y="${topPad + 18}" font-size="11" font-weight="bold" fill="#06b6d4">${baseFret}fr</text>`;
  }

  for (let f = 1; f <= numFrets; f++) {
    const y = topPad + f * fretSpacing;
    svg += `<line x1="${leftPad}" y1="${y}" x2="${leftPad + (numStrings - 1) * stringSpacing}" y2="${y}" stroke="rgba(255,255,255,0.2)" stroke-width="1.2"/>`;
  }

  for (let s = 0; s < numStrings; s++) {
    const x = leftPad + s * stringSpacing;
    svg += `<line x1="${x}" y1="${topPad}" x2="${x}" y2="${topPad + numFrets * fretSpacing}" stroke="rgba(255,255,255,0.4)" stroke-width="1.2"/>`;

    const fretVal = data.frets[s];
    if (fretVal === -1) {
      svg += `<text x="${x}" y="${topPad - 6}" text-anchor="middle" font-size="12" fill="#ef4444" font-weight="bold">✕</text>`;
    } else if (fretVal === 0) {
      svg += `<circle cx="${x}" cy="${topPad - 8}" r="3.5" fill="none" stroke="#10b981" stroke-width="1.5"/>`;
    } else {
      const relFret = baseFret > 1 ? (fretVal - baseFret + 1) : fretVal;
      if (relFret >= 1 && relFret <= numFrets) {
        const dotY = topPad + (relFret - 0.5) * fretSpacing;
        svg += `<circle cx="${x}" cy="${dotY}" r="7" fill="#06b6d4" stroke="#fff" stroke-width="1.5"/>`;
        if (data.fingers && data.fingers[s] > 0) {
          svg += `<text x="${x}" y="${dotY + 3.5}" text-anchor="middle" font-size="9.5" font-weight="bold" fill="#fff">${data.fingers[s]}</text>`;
        }
      }
    }
  }

  // String names: G, C, E, A
  const ukeStrings = ['G', 'C', 'E', 'A'];
  for (let s = 0; s < numStrings; s++) {
    const x = leftPad + s * stringSpacing;
    svg += `<text x="${x}" y="${topPad + numFrets * fretSpacing + 14}" text-anchor="middle" font-size="9" fill="rgba(255,255,255,0.4)">${ukeStrings[s]}</text>`;
  }

  svg += `</svg>`;
  return svg;
}

/**
 * Generate Bass Fretboard SVG (4-string EADG)
 * Menampilkan root dan fifth dari akor aktual, bukan pola tetap "C".
 */
export function renderBassSVG(chordName, isMini = false) {
  const tones = getChordTones(chordName);
  const width = 150;
  const height = isMini ? 140 : 172;
  const topPad = isMini ? 24 : 36;
  const leftPad = 25;
  const numStrings = 4;
  const numFrets = 5;
  const stringSpacing = 30;
  const fretSpacing = 22;
  const openPcs = [4, 9, 2, 7]; // E A D G

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" class="chord-diagram-svg">`;
  if (!isMini) {
    svg += `<text x="${width / 2}" y="18" text-anchor="middle" font-size="14" font-weight="700" fill="#f59e0b">${chordName} · Bass</text>`;
    svg += `<text x="${width / 2}" y="30" text-anchor="middle" font-size="9" fill="rgba(255,255,255,0.55)">Root ${tones.notes[0]}${tones.notes[2] ? ' · Fifth ' + tones.notes[2] : ''}</text>`;
  }

  svg += `<line x1="${leftPad}" y1="${topPad}" x2="${leftPad + (numStrings - 1) * stringSpacing}" y2="${topPad}" stroke="#e2e8f0" stroke-width="4"/>`;

  for (let f = 1; f <= numFrets; f++) {
    const y = topPad + f * fretSpacing;
    svg += `<line x1="${leftPad}" y1="${y}" x2="${leftPad + (numStrings - 1) * stringSpacing}" y2="${y}" stroke="rgba(255,255,255,0.2)" stroke-width="1.2"/>`;
  }

  for (let s = 0; s < numStrings; s++) {
    const x = leftPad + s * stringSpacing;
    svg += `<line x1="${x}" y1="${topPad}" x2="${x}" y2="${topPad + numFrets * fretSpacing}" stroke="rgba(255,255,255,0.5)" stroke-width="${1.2 + s * 0.5}"/>`;

    // Root pada 2 oktaf, fifth satu oktaf di atasnya.
    for (let f = 0; f <= numFrets; f++) {
      const pc = (openPcs[s] + f) % 12;
      if (pc !== tones.rootPc && pc !== tones.pitchClasses[2]) continue;
      const isRoot = pc === tones.rootPc;
      const dotY = topPad + (f - 0.5) * fretSpacing;
      if (f === 0) {
        svg += `<circle cx="${x}" cy="${topPad - 8}" r="3.5" fill="none" stroke="${isRoot ? '#f59e0b' : '#38bdf8'}" stroke-width="1.6"/>`;
      } else {
        svg += `<circle cx="${x}" cy="${dotY}" r="7" fill="${isRoot ? '#f59e0b' : '#0ea5e9'}" stroke="#fff" stroke-width="1.4"/>`;
        svg += `<text x="${x}" y="${dotY + 3.4}" text-anchor="middle" font-size="8.5" font-weight="bold" fill="${isRoot ? '#000' : '#fff'}">${isRoot ? 'R' : '5'}</text>`;
      }
    }
  }

  const bassStrings = ['E', 'A', 'D', 'G'];
  for (let s = 0; s < numStrings; s++) {
    const x = leftPad + s * stringSpacing;
    svg += `<text x="${x}" y="${topPad + numFrets * fretSpacing + 14}" text-anchor="middle" font-size="9" fill="rgba(255,255,255,0.4)">${bassStrings[s]}</text>`;
  }

  svg += `</svg>`;
  return svg;
}

export function renderChordSVG(chordName, instrument = 'guitar', isMini = false) {
  switch ((instrument || 'guitar').toLowerCase()) {
    case 'piano':
      return renderPianoSVG(chordName, isMini);
    case 'ukulele':
      return renderUkuleleSVG(chordName, isMini);
    case 'bass':
      return renderBassSVG(chordName, isMini);
    case 'guitar':
    case 'gitar':
    default:
      return renderGuitarSVG(chordName, isMini);
  }
}

/**
 * Voicing yang dipakai mesin audio, supaya suara instrumen dan diagram
 * menampilkan akor yang sama persis.
 */
export function getChordVoicing(chordName, instrument = 'guitar') {
  const info = resolveChord(chordName);
  if (instrument === 'guitar') return info.guitar;
  if (instrument === 'ukulele') return info.ukulele;
  if (instrument === 'bass') return info.bass;
  return { pitchClasses: info.piano, notes: getChordTones(chordName).notes };
}
