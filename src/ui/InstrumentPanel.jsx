/*
 * ============================================================================
 * Program Name:   InstrumentPanel.jsx
 * Author:         Mats Leis
 * Student Number: 251409940
 * Date:           November 18, 2026
 * Description:    The playable part of the piano's and guitar's Project
 *                 Cards. While the card is open the computer keyboard plays
 *                 the instrument (key maps in src/data/instrumentKeys.js),
 *                 and an on-screen piano or fretboard shows which key plays
 *                 what, lights up as notes play, and can be clicked or
 *                 tapped instead.
 *
 * Usage:          <PianoPanel />   <GuitarPanel />
 * ============================================================================
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { playGuitarNote, playPianoNote } from '../audio/instrumentSynth';
import {
  GUITAR_FRET_COUNT, GUITAR_ROWS, GUITAR_STRINGS, INSTRUMENT_TEXT, PIANO_BASE_MIDI,
  PIANO_KEY_COUNT, PIANO_KEYS, PIANO_OCTAVE_LIMIT, guitarNoteForKey, keyLabel, noteName,
} from '../data/instrumentKeys';

const FLASH_MS = 260;           // how long a plucked fret stays lit
const BLACK_KEY_STEPS = new Set([1, 3, 6, 8, 10]);

// Keys typed into a text box, or with Ctrl/Alt/Cmd held, are left alone
function shouldIgnore(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return true;
  return ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target?.tagName);
}

// ---------------------------------------------------------------------------
// usePlayingKeys
// Calls onPress(event) for each fresh key press and onRelease(code) when it
// comes back up. Auto-repeat is ignored, and everything is released if the
// window loses focus, so no note gets stuck.
// ---------------------------------------------------------------------------
function usePlayingKeys(onPress, onRelease) {
  const pressRef = useRef(onPress);
  const releaseRef = useRef(onRelease);
  pressRef.current = onPress;
  releaseRef.current = onRelease;

  useEffect(() => {
    const heldCodes = new Set();
    const handleDown = (event) => {
      if (event.repeat || shouldIgnore(event) || heldCodes.has(event.code)) return;
      if (pressRef.current(event)) {
        heldCodes.add(event.code);
        event.preventDefault(); // e.g. stop ' and / opening Firefox's quick find
      }
    };
    const handleUp = (event) => {
      if (!heldCodes.delete(event.code)) return;
      releaseRef.current?.(event.code);
    };
    const releaseAll = () => {
      heldCodes.forEach((code) => releaseRef.current?.(code));
      heldCodes.clear();
    };

    window.addEventListener('keydown', handleDown);
    window.addEventListener('keyup', handleUp);
    window.addEventListener('blur', releaseAll);
    return () => {
      releaseAll();
      window.removeEventListener('keydown', handleDown);
      window.removeEventListener('keyup', handleUp);
      window.removeEventListener('blur', releaseAll);
    };
  }, []);
}

// ---------------------------------------------------------------------------
// PianoPanel
// ---------------------------------------------------------------------------
export function PianoPanel() {
  const text = INSTRUMENT_TEXT.piano;
  const [octaveShift, setOctaveShift] = useState(0);
  const [isSustainOn, setIsSustainOn] = useState(true); // on by default, like onlinepianist
  const [litSteps, setLitSteps] = useState(() => new Set()); // semitones above C3 currently down
  const releasersRef = useRef(new Map()); // code or pointer id -> { step, release }

  const sustainRef = useRef(isSustainOn);
  sustainRef.current = isSustainOn;
  const octaveRef = useRef(octaveShift);
  octaveRef.current = octaveShift;

  const startNote = useCallback((holdId, step) => {
    const release = playPianoNote(PIANO_BASE_MIDI + step + octaveRef.current * 12);
    releasersRef.current.set(holdId, { step, release });
    setLitSteps((current) => new Set(current).add(step));
  }, []);

  const stopNote = useCallback((holdId) => {
    const held = releasersRef.current.get(holdId);
    if (!held) return;
    releasersRef.current.delete(holdId);
    if (!sustainRef.current) held.release();
    const stillHeld = [...releasersRef.current.values()].some((other) => other.step === held.step);
    if (!stillHeld) {
      setLitSteps((current) => {
        const next = new Set(current);
        next.delete(held.step);
        return next;
      });
    }
  }, []);

  const shiftOctave = useCallback((direction) => {
    setOctaveShift((current) => Math.min(Math.max(current + direction, -PIANO_OCTAVE_LIMIT), PIANO_OCTAVE_LIMIT));
  }, []);

  usePlayingKeys(
    (event) => {
      if (event.code === 'ArrowUp' || event.code === 'ArrowDown') {
        shiftOctave(event.code === 'ArrowUp' ? 1 : -1);
        return true;
      }
      if (event.shiftKey) return false;
      const step = PIANO_KEYS[event.code];
      if (step === undefined) return false;
      startNote(event.code, step);
      return true;
    },
    stopNote,
  );

  // Which computer keys print on each on-screen key (two rows overlap on C4 to E4)
  const labelsByStep = {};
  Object.entries(PIANO_KEYS).forEach(([code, step]) => {
    (labelsByStep[step] ??= []).push(keyLabel(code));
  });

  const steps = Array.from({ length: PIANO_KEY_COUNT }, (_, step) => step);
  const whiteSteps = steps.filter((step) => !BLACK_KEY_STEPS.has(step % 12));
  const whiteKeyWidth = 100 / whiteSteps.length;

  const pointerHandlers = (step) => ({
    onPointerDown: (event) => {
      event.preventDefault();
      event.currentTarget.setPointerCapture?.(event.pointerId);
      startNote(`pointer-${event.pointerId}`, step);
    },
    onPointerUp: (event) => stopNote(`pointer-${event.pointerId}`),
    onPointerCancel: (event) => stopNote(`pointer-${event.pointerId}`),
  });

  return (
    <section className="instrument" aria-label={text.heading}>
      <h3 className="card-heading">{text.heading}</h3>
      <p className="instrument-hint">{text.hint}</p>

      <div className="instrument-controls">
        <div className="instrument-octave" role="group" aria-label={text.octave}>
          <button type="button" onClick={() => shiftOctave(-1)} aria-label="Octave down" disabled={octaveShift <= -PIANO_OCTAVE_LIMIT}>−</button>
          <span>{text.octave} {octaveShift > 0 ? `+${octaveShift}` : octaveShift}</span>
          <button type="button" onClick={() => shiftOctave(1)} aria-label="Octave up" disabled={octaveShift >= PIANO_OCTAVE_LIMIT}>+</button>
        </div>
        <label className="instrument-toggle">
          <input type="checkbox" checked={isSustainOn} onChange={(event) => setIsSustainOn(event.target.checked)} />
          {text.sustain}
        </label>
      </div>

      <div className="piano" role="group" aria-label="Piano keys">
        {whiteSteps.map((step, whiteIndex) => (
          <button
            key={step}
            type="button"
            tabIndex={-1}
            className={litSteps.has(step) ? 'piano-key is-white is-down' : 'piano-key is-white'}
            style={{ left: `${whiteIndex * whiteKeyWidth}%`, width: `${whiteKeyWidth}%` }}
            aria-label={noteName(PIANO_BASE_MIDI + step + octaveShift * 12)}
            {...pointerHandlers(step)}
          >
            <span className="piano-label">{(labelsByStep[step] ?? []).join(' ')}</span>
          </button>
        ))}
        {steps.filter((step) => BLACK_KEY_STEPS.has(step % 12)).map((step) => {
          // A black key sits on the line between the white keys either side of it
          const whiteIndexBefore = whiteSteps.indexOf(step - 1);
          return (
            <button
              key={step}
              type="button"
              tabIndex={-1}
              className={litSteps.has(step) ? 'piano-key is-black is-down' : 'piano-key is-black'}
              style={{ left: `${(whiteIndexBefore + 1) * whiteKeyWidth - whiteKeyWidth * 0.32}%`, width: `${whiteKeyWidth * 0.64}%` }}
              aria-label={noteName(PIANO_BASE_MIDI + step + octaveShift * 12)}
              {...pointerHandlers(step)}
            >
              <span className="piano-label">{(labelsByStep[step] ?? []).join(' ')}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// GuitarPanel
// ---------------------------------------------------------------------------
export function GuitarPanel() {
  const text = INSTRUMENT_TEXT.guitar;
  const [litFrets, setLitFrets] = useState(() => new Set()); // "string-fret"
  const [isShiftHeld, setIsShiftHeld] = useState(false);

  const pluck = useCallback((stringIndex, fret) => {
    playGuitarNote(GUITAR_STRINGS[stringIndex].midi + fret);
    const fretKey = `${stringIndex}-${fret}`;
    setLitFrets((current) => new Set(current).add(fretKey));
    window.setTimeout(() => {
      setLitFrets((current) => {
        const next = new Set(current);
        next.delete(fretKey);
        return next;
      });
    }, FLASH_MS);
  }, []);

  usePlayingKeys((event) => {
    const note = guitarNoteForKey(event.code, event.shiftKey);
    if (!note) return false;
    pluck(note.stringIndex, note.fret);
    return true;
  });

  // Show the Shift labels on the top two strings while Shift is down
  useEffect(() => {
    const track = (event) => setIsShiftHeld(event.shiftKey);
    const clear = () => setIsShiftHeld(false);
    window.addEventListener('keydown', track);
    window.addEventListener('keyup', track);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', track);
      window.removeEventListener('keyup', track);
      window.removeEventListener('blur', clear);
    };
  }, []);

  const frets = Array.from({ length: GUITAR_FRET_COUNT }, (_, fret) => fret);
  // High e on top, like a fretboard diagram and like musicca
  const rowsTopDown = [...GUITAR_ROWS].reverse();

  return (
    <section className="instrument" aria-label={text.heading}>
      <h3 className="card-heading">{text.heading}</h3>
      <p className="instrument-hint">{text.hint}</p>

      <div className="fretboard" role="group" aria-label="Guitar fretboard">
        <div className="fretboard-row fretboard-numbers" aria-hidden="true">
          <span className="fretboard-string-name" />
          {frets.map((fret) => <span key={fret} className="fretboard-number">{fret || ''}</span>)}
        </div>
        {rowsTopDown.map((row) => {
          const string = GUITAR_STRINGS[row.stringIndex];
          const isRowActive = row.shift === isShiftHeld;
          return (
            <div key={row.stringIndex} className={isRowActive ? 'fretboard-row' : 'fretboard-row is-dimmed'}>
              <span className="fretboard-string-name">{row.shift ? `⇧${string.name}` : string.name}</span>
              {frets.map((fret) => {
                const code = row.codes[fret];
                const isLit = litFrets.has(`${row.stringIndex}-${fret}`);
                return (
                  <button
                    key={fret}
                    type="button"
                    tabIndex={-1}
                    className={`fretboard-fret${fret === 0 ? ' is-open' : ''}${isLit ? ' is-lit' : ''}`}
                    aria-label={noteName(string.midi + fret)}
                    onPointerDown={(event) => { event.preventDefault(); pluck(row.stringIndex, fret); }}
                  >
                    {code ? keyLabel(code) : ''}
                  </button>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}
