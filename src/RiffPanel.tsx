import { Fragment, useLayoutEffect, useRef, useState } from "react";
import { Copy, Undo2, Redo2, Play, GitCompareArrows } from "lucide-react";
import type { Practice } from "./audio";
import { tabString } from "./music";
import "./riff.css";
import {
  exampleRiff,
  pushLastAttack,
  repeatBar,
  rest,
  riffSchema,
  stringNames,
  tabMark,
  tunings,
  type Riff,
  type TabNote,
} from "./riff";

const count = (step: number) =>
  `${Math.floor((step % 8) / 2) + 1}${step % 2 ? " &" : ""}`;
const at = (riff: Riff, string: number, step: number) =>
  riff.notes.find(
    (n) => n.string === string && n.step <= step && n.step + n.length > step,
  );
function expression({ gesture, pick }: TabNote) {
  let description = pick ? `, ${pick} pick` : "";
  if (!gesture) return description;
  description += `, ${gesture.kind}`;
  if ("target" in gesture) return `${description} to fret ${gesture.target}`;
  if (gesture.kind === "bend")
    return `${description} ${gesture.semitones === 1 ? "half" : "whole"} step`;
  return description;
}
function label(note: TabNote) {
  return `string ${tabString(note.string)}, fret ${note.fret}, ${note.length}/8${note.accent ? ", accent" : ""}${note.palm ? ", palm mute" : ""}${expression(note)}`;
}

export function RiffPanel({
  riff,
  firstBar = 1,
  alternative,
  original,
  step: playing,
  edit,
  listen,
  reject,
  undo,
  redo,
  practice,
  configure,
}: {
  riff: Riff;
  firstBar?: number;
  alternative?: Riff;
  original?: boolean;
  step: number;
  edit: (riff: Riff) => void;
  listen?: (riff: Riff) => void;
  reject?: () => void;
  undo?: () => void;
  redo?: () => void;
  practice?: Practice;
  configure?: (practice: Practice) => void;
}) {
  const [cell, select] = useState({ string: 0, step: 0 });
  const [high, showHigh] = useState(false);
  const selectedBar = Math.floor(cell.step / 8);
  const barRef = useRef<HTMLDivElement>(null);
  const reveal = useRef(false);
  useLayoutEffect(() => {
    if (!reveal.current) return;
    reveal.current = false;
    const bar = barRef.current;
    if (!bar) return;
    const bounds = bar.getBoundingClientRect();
    const top =
      (document.querySelector(".transport")?.getBoundingClientRect().height ??
        0) + 20;
    if (bounds.top < top || bounds.bottom > window.innerHeight - 40)
      window.scrollBy(0, bounds.top - top);
  }, [cell]);
  const [length, duration] = useState(2);
  const [message, warn] = useState("");
  const fret = useRef<HTMLInputElement>(null);
  const shown = alternative && !original ? alternative : riff;
  const strings = stringNames(shown.tuning);
  const active = at(riff, cell.string, cell.step);
  const selected = active?.step === cell.step ? active : undefined;
  const pushed = pushLastAttack(riff);
  const lastBeat = riff.notes.some((n) => n.step + n.length > 14);
  const second = riff.notes.some((n) => n.step >= 8);
  const size = selected?.length ?? Math.min(length, 8 - (cell.step % 8));
  function change(next: Riff) {
    const result = riffSchema.safeParse(next);
    if (!result.success) {
      warn(
        result.error.issues[0].path.length > 1
          ? "Change the target or clear the technique before moving to that fret."
          : "That note overlaps another on this string. Shorten it first.",
      );
      return;
    }
    warn("");
    edit(next);
  }
  function write(note?: TabNote) {
    const notes = riff.notes.filter((n) => n !== selected);
    if (note) notes.push(note);
    change({ ...riff, notes });
  }
  function add(value: number) {
    if (selected?.fret === value) return;
    write({
      ...cell,
      length: size,
      accent: false,
      palm: false,
      ...selected,
      fret: value,
    });
  }
  return (
    <section className="riff" aria-label="Two-bar riff">
      {listen && (
        <div className="row heading">
          <h2>Riff tab</h2>
          <small>2 bars · ⅛ notes</small>
          <div className="row tools">
            <button aria-label="Undo" disabled={!undo} onClick={undo}>
              <Undo2 />
            </button>
            <button aria-label="Redo" disabled={!redo} onClick={redo}>
              <Redo2 />
            </button>
          </div>
        </div>
      )}
      <div className="row riffSetup">
        <label>
          Tuning{" "}
          <select
            aria-label="Riff tuning"
            disabled={!!alternative}
            value={riff.tuning}
            onChange={(e) => {
              const tuning = e.target.value as Riff["tuning"];
              if (
                !riff.notes.length ||
                window.confirm(
                  `Retune to ${tuning}? Frets stay in place, but notes on retuned strings will change pitch.`,
                )
              )
                change({ ...riff, tuning });
            }}
          >
            {Object.keys(tunings).map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        {practice && configure && (
          <>
            <button
              aria-pressed={practice.countIn}
              onClick={() =>
                configure({ ...practice, countIn: !practice.countIn })
              }
            >
              Count-in
            </button>
            <button
              aria-pressed={practice.metronome}
              onClick={() =>
                configure({ ...practice, metronome: !practice.metronome })
              }
            >
              Metronome
            </button>
          </>
        )}
        {!riff.notes.length && riff.tuning === "Standard" && (
          <button className="demoRiff" onClick={() => change(exampleRiff())}>
            Try E5 · G5 · A5 · G5
          </button>
        )}
      </div>
      {alternative ? (
        <p className="riffTip">
          Gold marks changes in bar 2.{" "}
          {alternative.notes.length < riff.notes.length ||
          (!alternative.notes.some((n) => n.step + n.length > 14) && lastBeat)
            ? "Does the gap make the return to beat 1 feel stronger?"
            : "Count the last attack one eighth earlier. Does the riff feel more urgent?"}
        </p>
      ) : (
        <p>
          Tap a string, then tap a fret number. Choose 0 for an open string.
        </p>
      )}
      <div className="tabBars">
        {[0, 1].map((bar) => {
          const steps = Array.from({ length: 8 }, (_, i) => bar * 8 + i);
          return (
            <div
              className="tabBar"
              key={bar}
              ref={bar === selectedBar ? barRef : null}
            >
              <div className="row">
                <b>Bar {bar + firstBar}</b>
                <small>
                  {shown.notes.some((n) => Math.floor(n.step / 8) === bar)
                    ? ""
                    : "Rest"}
                </small>
              </div>
              <div className="tabGrid">
                <span />
                {steps.map((step) => (
                  <small
                    key={step}
                    data-selected={!alternative && step === cell.step}
                    aria-current={playing === step}
                  >
                    {step % 2 ? "&" : count(step)}
                  </small>
                ))}
                {[5, 4, 3, 2, 1, 0].map((string) => (
                  <Fragment key={string}>
                    <b
                      data-selected={
                        !alternative &&
                        bar === selectedBar &&
                        string === cell.string
                      }
                    >
                      {strings[string]}
                      <small>{tabString(string)}</small>
                    </b>
                    {steps.map((step) => {
                      const note = at(shown, string, step);
                      const start = note?.step === step;
                      const before = at(riff, string, step),
                        after = alternative && at(alternative, string, step);
                      const changed =
                        alternative &&
                        (before?.step === step || after?.step === step) &&
                        (before?.step !== after?.step ||
                          before?.length !== after?.length);
                      const focus =
                        !alternative &&
                        cell.step === step &&
                        cell.string === string;
                      return (
                        <button
                          key={step}
                          tabIndex={focus ? 0 : -1}
                          data-cell={`${string}-${step}`}
                          data-changed={!!changed}
                          aria-pressed={focus}
                          aria-current={playing === step}
                          aria-label={`Bar ${bar + firstBar}, ${count(step)}, string ${tabString(string)}: ${start ? `fret ${note.fret}${expression(note)}` : note ? "held" : "empty"}${changed ? ", changed" : ""}`}
                          aria-disabled={!!alternative}
                          onClick={() => {
                            if (alternative) return;
                            reveal.current = true;
                            if (start) showHigh(note.fret > 12);
                            select({ step, string });
                            warn("");
                          }}
                          onKeyDown={(e) => {
                            if (alternative) return;
                            if (e.key.startsWith("Arrow")) {
                              e.preventDefault();
                              const row =
                                string +
                                Number(e.key === "ArrowUp") -
                                Number(e.key === "ArrowDown");
                              const col =
                                step +
                                Number(e.key === "ArrowRight") -
                                Number(e.key === "ArrowLeft");
                              const target = e.currentTarget
                                .closest(".tabBars")
                                ?.querySelector<HTMLButtonElement>(
                                  `[data-cell="${row}-${col}"]`,
                                );
                              target?.click();
                              target?.focus();
                              return;
                            }
                            if (e.key === "Delete" && selected) write();
                            if (/^\d$/.test(e.key) && fret.current) {
                              e.preventDefault();
                              fret.current.focus();
                              fret.current.value = e.key;
                            }
                          }}
                        >
                          {start ? (
                            <span className="attack">
                              {note.fret}
                              {note.accent && <sup>›</sup>}
                              {(note.palm || tabMark(note)) && (
                                <em>
                                  {tabMark(note)}
                                  {note.palm && "PM"}
                                </em>
                              )}
                            </span>
                          ) : note ? (
                            <span className="held" />
                          ) : changed ? (
                            <s>{before?.fret}</s>
                          ) : focus ? (
                            <span className="addFret">+</span>
                          ) : null}
                        </button>
                      );
                    })}
                  </Fragment>
                ))}
              </div>
              {!alternative && bar === selectedBar && noteEditor()}
            </div>
          );
        })}
      </div>
      {alternative && listen ? (
        <div className="row riffCompare">
          <button aria-pressed={original} onClick={() => listen(riff)}>
            <Play />
            Original
          </button>
          <button aria-pressed={!original} onClick={() => listen(alternative)}>
            <Play />
            Variation
          </button>
          <button className="primary" onClick={() => change(alternative)}>
            Apply variation
          </button>
          <button onClick={reject}>Discard</button>
        </div>
      ) : (
        variations()
      )}
      {listen && summary()}
    </section>
  );

  function noteEditor() {
    return (
      <div
        className="noteEdit"
        role="group"
        aria-label={`Edit bar ${selectedBar + firstBar}, beat ${count(cell.step)}, string ${tabString(cell.string)}`}
      >
        <div className="row fretHeading">
          <b>Fret</b>
          <small>
            {cell.string === 0 ? "Low " : cell.string === 5 ? "High " : ""}
            {strings[cell.string].toUpperCase()} · String{" "}
            {tabString(cell.string)} · Beat {count(cell.step)}
          </small>
        </div>
        <div className="fretPad">
          {Array.from({ length: 13 }, (_, i) => (high ? i + 12 : i)).map(
            (value) => (
              <button
                key={value}
                aria-label={`Fret ${value}`}
                aria-pressed={selected?.fret === value}
                onClick={() => add(value)}
              >
                {value}
              </button>
            ),
          )}
          <button
            onClick={() => showHigh(!high)}
            aria-label={high ? "Show lower frets" : "Show higher frets"}
          >
            {high ? "0–12" : "13+"}
          </button>
        </div>
        {message && <p role="alert">{message}</p>}
        <div className="row fretOptions">
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              const value = Number(fret.current!.value);
              showHigh(value > 12);
              add(value);
              e.currentTarget
                .closest(".riff")
                ?.querySelector<HTMLButtonElement>(
                  '.tabGrid [aria-pressed="true"]',
                )
                ?.focus({ preventScroll: true });
            }}
          >
            <input
              ref={fret}
              key={`${cell.step}-${cell.string}-${selected?.fret}`}
              aria-label="Fret"
              required
              type="number"
              min="0"
              max="24"
              inputMode="numeric"
              placeholder="0–24"
              defaultValue={selected?.fret}
            />
            <button>Set fret</button>
          </form>
          <label>
            Length{" "}
            <select
              aria-label="Note length"
              value={size}
              onChange={(e) => {
                const value = Number(e.target.value);
                duration(value);
                if (selected) write({ ...selected, length: value });
              }}
            >
              {Array.from({ length: 8 - (cell.step % 8) }, (_, i) => (
                <option key={i} value={i + 1}>
                  {i + 1}/8
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={!selected}
            aria-pressed={!!selected?.accent}
            onClick={() =>
              selected && write({ ...selected, accent: !selected.accent })
            }
          >
            Accent
          </button>
          <button
            disabled={!selected}
            aria-pressed={!!selected?.palm}
            onClick={() =>
              selected && write({ ...selected, palm: !selected.palm })
            }
          >
            Palm mute
          </button>
          <button disabled={!selected} onClick={() => write()}>
            Erase note
          </button>
          <button
            disabled={
              !riff.notes.some(
                (n) => n.step <= cell.step && n.step + n.length > cell.step,
              )
            }
            onClick={() => change(rest(riff, cell.step))}
          >
            Rest column
          </button>
        </div>
        {selected && <ExpressionEditor note={selected} write={write} />}
      </div>
    );
  }

  function variations() {
    return (
      <>
        <div
          className="row riffCompare"
          tabIndex={-1}
          role="group"
          aria-label="Bar variations"
        >
          <button
            disabled={!riff.notes.some((n) => n.step < 8)}
            onClick={() => {
              if (
                !second ||
                window.confirm(
                  `Replace bar ${firstBar + 1} with a copy of bar ${firstBar}?`,
                )
              )
                change(repeatBar(riff));
            }}
          >
            <Copy />
            Repeat bar {firstBar}
          </button>
          {listen && (
            <>
              <small>
                <GitCompareArrows /> Try in bar 2
              </small>
              <button
                disabled={!lastBeat}
                onClick={() => listen(rest(riff, 14, 2))}
              >
                Rest last beat
              </button>
              <button
                disabled={!pushed}
                onClick={() => pushed && listen(pushed)}
              >
                Push last attack
              </button>
            </>
          )}
        </div>
        {listen && !pushed && second && (
          <p>
            Leave an eighth before the last attack in bar 2 to move it earlier.
          </p>
        )}
      </>
    );
  }

  function summary() {
    return (
      <details>
        <summary>
          Event summary · {shown.notes.length} notes · {shown.tuning}
        </summary>
        {[0, 1].map((bar) => (
          <div key={bar}>
            <b>Bar {bar + 1}</b>
            {Array.from({ length: 8 }, (_, i) => {
              const step = bar * 8 + i;
              const notes = shown.notes
                .filter((n) => n.step === step)
                .sort((a, b) => a.string - b.string);
              const held = shown.notes.some(
                (n) => n.step < step && n.step + n.length > step,
              );
              return (
                <p key={step}>
                  {count(step)}:{" "}
                  {notes.length
                    ? notes.map(label).join("; ")
                    : held
                      ? "Hold"
                      : "Rest"}
                </p>
              );
            })}
          </div>
        ))}
      </details>
    );
  }
}

function ExpressionEditor({
  note,
  write,
}: {
  note: TabNote;
  write: (note: TabNote) => void;
}) {
  const { fret, gesture } = note;
  function setGesture(kind: NonNullable<TabNote["gesture"]>["kind"] | "") {
    if (!kind) write({ ...note, gesture: undefined });
    else if (kind === "vibrato") write({ ...note, gesture: { kind } });
    else if (kind === "bend")
      write({ ...note, gesture: { kind, semitones: 2 } });
    else {
      const target =
        kind === "pull-off"
          ? Math.max(0, fret - 2)
          : fret === 24
            ? 22
            : Math.min(24, fret + 2);
      write({ ...note, gesture: { kind, target } });
    }
  }
  return (
    <div className="row riffExpression">
      <label>
        Picking
        <select
          value={note.pick ?? ""}
          onChange={(e) =>
            write({
              ...note,
              pick: (e.target.value || undefined) as TabNote["pick"],
            })
          }
        >
          <option value="soft">Soft</option>
          <option value="">Normal</option>
          <option value="hard">Hard</option>
        </select>
      </label>
      <label>
        Technique
        <select
          value={gesture?.kind ?? ""}
          onChange={(e) =>
            setGesture(e.target.value as Parameters<typeof setGesture>[0])
          }
        >
          <option value="">None</option>
          <option value="hammer-on" disabled={fret === 24}>
            Hammer-on
          </option>
          <option value="pull-off" disabled={!fret}>
            Pull-off
          </option>
          <option value="slide" disabled={!fret}>
            Slide
          </option>
          <option value="bend" disabled={!fret}>
            Bend
          </option>
          <option value="vibrato" disabled={!fret}>
            Vibrato
          </option>
        </select>
      </label>
      {gesture && "target" in gesture && (
        <label>
          Target fret
          <select
            value={gesture.target}
            onChange={(e) =>
              write({
                ...note,
                gesture: { ...gesture, target: +e.target.value },
              })
            }
          >
            {Array.from({ length: 25 }, (_, i) => i)
              .filter((i) =>
                gesture.kind === "hammer-on"
                  ? i > fret
                  : gesture.kind === "pull-off"
                    ? i < fret
                    : i > 0 && i !== fret,
              )
              .map((i) => (
                <option key={i}>{i}</option>
              ))}
          </select>
        </label>
      )}
      {gesture?.kind === "bend" && (
        <label>
          Bend by
          <select
            value={gesture.semitones}
            onChange={(e) =>
              write({
                ...note,
                gesture: {
                  ...gesture,
                  semitones: e.target.value === "1" ? 1 : 2,
                },
              })
            }
          >
            <option value="1">Half step</option>
            <option value="2">Whole step</option>
          </select>
        </label>
      )}
      {!fret && (
        <small>Fret a note for pull-offs, slides, bends or vibrato.</small>
      )}
    </div>
  );
}
