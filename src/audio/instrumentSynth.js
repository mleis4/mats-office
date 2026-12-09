/*
 * ============================================================================
 * Program Name:   instrumentSynth.js
 * Author:         Mats Leis
 * Student Number: 251409940
 * Date:           November 18, 2026
 * Description:    Makes the piano and guitar sounds in the browser with the
 *                 Web Audio API, so no sound files have to be downloaded.
 *
 *                 Guitar: a Karplus-Strong plucked string. A short burst of
 *                 noise is fed round a delay line one period long, and an
 *                 averaging filter softens it each pass, which is what a
 *                 real string does. Each note's sound is worked out once and
 *                 kept.
 *
 *                 Piano: a few sine partials per note with a quick attack
 *                 and a decay that is shorter for higher notes, which reads
 *                 as a home keyboard (fitting, since it's a Casio).
 *
 *                 The audio context is only created on the first note, so
 *                 browsers allow it (it starts from a key press or click).
 * ============================================================================
 */

const MASTER_VOLUME = 0.5;
const PLUCK_SECONDS = 3.2;
const PLUCK_DAMPING = 0.996;   // how much of the string's energy survives each pass
const PIANO_RELEASE_SECONDS = 0.25;
// Relative loudness of the 1st to 5th harmonic of a piano note
const PIANO_PARTIALS = [1, 0.42, 0.22, 0.12, 0.06];

let audioContext = null;
let masterGain = null;
const pluckBuffers = new Map(); // midi -> AudioBuffer

const midiToFrequency = (midi) => 440 * 2 ** ((midi - 69) / 12);

function getAudio() {
  if (!audioContext) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    audioContext = new AudioContextClass();

    // A gentle compressor stops chords from clipping
    const compressor = audioContext.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.ratio.value = 4;
    masterGain = audioContext.createGain();
    masterGain.gain.value = MASTER_VOLUME;
    masterGain.connect(compressor);
    compressor.connect(audioContext.destination);
  }
  if (audioContext.state === 'suspended') audioContext.resume();
  return audioContext;
}

// ---------------------------------------------------------------------------
// Guitar
// ---------------------------------------------------------------------------
function buildPluckBuffer(context, midi) {
  const sampleRate = context.sampleRate;
  const frequency = midiToFrequency(midi);
  // The averaging filter adds half a sample of delay; the leftover fraction
  // of a sample is made up later with playbackRate, so the note is in tune
  const period = Math.max(2, Math.floor(sampleRate / frequency - 0.5));
  const buffer = context.createBuffer(1, Math.floor(sampleRate * PLUCK_SECONDS), sampleRate);
  const samples = buffer.getChannelData(0);

  // The pluck: noise, a little smoothed so it sounds like a pick, not a buzz
  let previous = 0;
  for (let index = 0; index < period; index += 1) {
    previous = previous * 0.4 + (Math.random() * 2 - 1) * 0.6;
    samples[index] = previous;
  }
  // The string ringing out
  for (let index = period; index < samples.length; index += 1) {
    const oneBefore = index - period - 1 >= 0 ? samples[index - period - 1] : 0;
    samples[index] = PLUCK_DAMPING * 0.5 * (samples[index - period] + oneBefore);
  }

  return { buffer, playbackRate: (frequency * (period + 0.5)) / sampleRate };
}

export function playGuitarNote(midi) {
  const context = getAudio();
  if (!context) return;

  if (!pluckBuffers.has(midi)) pluckBuffers.set(midi, buildPluckBuffer(context, midi));
  const { buffer, playbackRate } = pluckBuffers.get(midi);

  const source = context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = playbackRate;

  // A soft low-pass stands in for the guitar's wooden body
  const body = context.createBiquadFilter();
  body.type = 'lowpass';
  body.frequency.value = 3200;

  const gain = context.createGain();
  gain.gain.value = 0.9;

  source.connect(body).connect(gain).connect(masterGain);
  source.start();
}

// ---------------------------------------------------------------------------
// Piano
// Returns a function that releases the note (used when sustain is off).
// ---------------------------------------------------------------------------
export function playPianoNote(midi) {
  const context = getAudio();
  if (!context) return () => {};

  const now = context.currentTime;
  const frequency = midiToFrequency(midi);
  // Low notes ring for about 4 s, the top of the keyboard for about 1.5 s
  const decaySeconds = Math.max(1.2, 4.2 - (midi - 48) * 0.07);

  const noteGain = context.createGain();
  noteGain.gain.setValueAtTime(0.0001, now);
  noteGain.gain.exponentialRampToValueAtTime(0.32, now + 0.006);
  noteGain.gain.exponentialRampToValueAtTime(0.12, now + 0.25);
  noteGain.gain.exponentialRampToValueAtTime(0.0001, now + decaySeconds);
  noteGain.connect(masterGain);

  const oscillators = PIANO_PARTIALS.map((loudness, partialIndex) => {
    const harmonic = partialIndex + 1;
    if (frequency * harmonic > context.sampleRate / 2) return null;
    const oscillator = context.createOscillator();
    oscillator.frequency.value = frequency * harmonic;
    oscillator.detune.value = (partialIndex % 2 ? 1 : -1) * 3; // a touch of shimmer
    const partialGain = context.createGain();
    // Upper harmonics fade faster, so the note mellows as it rings
    partialGain.gain.setValueAtTime(loudness, now);
    partialGain.gain.exponentialRampToValueAtTime(Math.max(loudness * 0.05, 0.0001), now + decaySeconds / harmonic);
    oscillator.connect(partialGain).connect(noteGain);
    oscillator.start(now);
    oscillator.stop(now + decaySeconds + 0.05);
    return oscillator;
  }).filter(Boolean);

  let isReleased = false;
  return function releaseNote() {
    if (isReleased) return;
    isReleased = true;
    const releaseStart = context.currentTime;
    noteGain.gain.cancelScheduledValues(releaseStart);
    noteGain.gain.setValueAtTime(Math.max(noteGain.gain.value, 0.0001), releaseStart);
    noteGain.gain.exponentialRampToValueAtTime(0.0001, releaseStart + PIANO_RELEASE_SECONDS);
    oscillators.forEach((oscillator) => {
      try { oscillator.stop(releaseStart + PIANO_RELEASE_SECONDS + 0.02); } catch { /* already stopped */ }
    });
  };
}
