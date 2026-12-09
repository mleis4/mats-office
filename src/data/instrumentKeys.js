/*
 * ============================================================================
 * Program Name:   instrumentKeys.js
 * Author:         Mats Leis
 * Student Number: 251409940
 * Date:           November 18, 2026
 * Description:    Which computer key plays which note on the hobby corner's
 *                 piano and guitar, plus the hint text shown in their cards.
 *
 *                 Piano: laid out like onlinepianist.com's "Real" layout,
 *                 where the keys sit like a piano's. Two rows each play an
 *                 octave and a bit: Z X C V B N M , . / are the white keys
 *                 from C3 with S D G H J L ; as the black keys between them,
 *                 and Q W E R T Y U I O P [ ] are the white keys from C4
 *                 with 2 3 5 6 7 9 0 = as the black keys. Up/Down shift the
 *                 whole keyboard an octave.
 *
 *                 Guitar: laid out like musicca.com/guitar. The four rows of
 *                 keys are the four lowest strings (bottom row = low E, then
 *                 A, D, and the number row = G) and each key along a row is
 *                 one fret higher, starting with the open string. Holding
 *                 Shift moves the top two rows to the top two strings
 *                 (Q row = B, number row = high E).
 *
 *                 Keys are matched by KeyboardEvent.code, so they sit in the
 *                 same place on any keyboard layout.
 * ============================================================================
 */

// ---- Piano ----

// Semitones above C3 for each key
const PIANO_LOWER_ROW = [
  ['KeyZ', 0], ['KeyS', 1], ['KeyX', 2], ['KeyD', 3], ['KeyC', 4], ['KeyV', 5],
  ['KeyG', 6], ['KeyB', 7], ['KeyH', 8], ['KeyN', 9], ['KeyJ', 10], ['KeyM', 11],
  ['Comma', 12], ['KeyL', 13], ['Period', 14], ['Semicolon', 15], ['Slash', 16],
];

const PIANO_UPPER_ROW = [
  ['KeyQ', 12], ['Digit2', 13], ['KeyW', 14], ['Digit3', 15], ['KeyE', 16], ['KeyR', 17],
  ['Digit5', 18], ['KeyT', 19], ['Digit6', 20], ['KeyY', 21], ['Digit7', 22], ['KeyU', 23],
  ['KeyI', 24], ['Digit9', 25], ['KeyO', 26], ['Digit0', 27], ['KeyP', 28],
  ['BracketLeft', 29], ['Equal', 30], ['BracketRight', 31],
];

export const PIANO_BASE_MIDI = 48; // C3
export const PIANO_KEY_COUNT = 32;  // C3 to G5, the notes the two rows reach
export const PIANO_OCTAVE_LIMIT = 2; // Up/Down shift at most this many octaves either way

// code -> semitones above C3
export const PIANO_KEYS = Object.fromEntries([...PIANO_LOWER_ROW, ...PIANO_UPPER_ROW]);

// ---- Guitar ----

// Standard tuning, low E to high E, as MIDI note numbers
export const GUITAR_STRINGS = [
  { name: 'E', midi: 40 },
  { name: 'A', midi: 45 },
  { name: 'D', midi: 50 },
  { name: 'G', midi: 55 },
  { name: 'B', midi: 59 },
  { name: 'e', midi: 64 },
];

export const GUITAR_FRET_COUNT = 12; // open string + 11 frets: the longest key row

const NUMBER_ROW = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal'];
const TOP_ROW = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyT', 'KeyY', 'KeyU', 'KeyI', 'KeyO', 'KeyP', 'BracketLeft', 'BracketRight'];
const HOME_ROW = ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG', 'KeyH', 'KeyJ', 'KeyK', 'KeyL', 'Semicolon', 'Quote'];
const BOTTOM_ROW = ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB', 'KeyN', 'KeyM', 'Comma', 'Period', 'Slash'];

// String index (0 = low E) -> its row of keys, and whether Shift is held
export const GUITAR_ROWS = [
  { stringIndex: 0, codes: BOTTOM_ROW, shift: false },
  { stringIndex: 1, codes: HOME_ROW, shift: false },
  { stringIndex: 2, codes: TOP_ROW, shift: false },
  { stringIndex: 3, codes: NUMBER_ROW, shift: false },
  { stringIndex: 4, codes: TOP_ROW, shift: true },
  { stringIndex: 5, codes: NUMBER_ROW, shift: true },
];

// Returns { stringIndex, fret } for a key press, or null if the key isn't mapped
export function guitarNoteForKey(code, isShiftHeld) {
  for (const row of GUITAR_ROWS) {
    if (row.shift !== isShiftHeld) continue;
    const fret = row.codes.indexOf(code);
    if (fret !== -1) return { stringIndex: row.stringIndex, fret };
  }
  return null;
}

// ---- Shared ----

// What to print on an on-screen key for a KeyboardEvent.code
export function keyLabel(code) {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return {
    Comma: ',', Period: '.', Slash: '/', Semicolon: ';', Quote: "'",
    BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=',
  }[code] ?? code;
}

export const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const noteName = (midi) => `${NOTE_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;

// ---- Card text ----

export const INSTRUMENT_TEXT = {
  piano: {
    heading: 'Play it',
    hint: 'Use your keyboard: Z to / and Q to ] are the white keys, the row above each the black keys. Up/Down change the octave. You can also click the keys.',
    octave: 'Octave',
    sustain: 'Sustain',
  },
  guitar: {
    heading: 'Play it',
    hint: 'Use your keyboard: each row of keys is a string (Z row = low E, A row = A, Q row = D, number row = G) and each key along it is one fret up. Hold Shift for the top two strings (Q row = B, number row = high E). You can also click the frets.',
  },
};
