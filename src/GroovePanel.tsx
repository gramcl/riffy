import { useState } from "react";
import { Copy, Metronome, Play } from "lucide-react";
import type { Practice } from "./audio";
import {
  paint,
  ringing,
  strokes,
  variations,
  type Pattern,
  type Stroke,
} from "./groove";
import type { Project } from "./music";

const icons = {
  Down: "↓",
  Up: "↑",
  Mute: "×",
  Rest: "·",
  Sustain: "—",
  Accent: ">",
};
const hints = {
  Down: "Strum from the low strings to the high strings.",
  Up: "Brush back up from the high strings.",
  Mute: "Damp the strings for a short, percussive hit.",
  Rest: "Cut the sound until the next stroke.",
  Sustain: "Let the previous downstroke or upstroke ring longer.",
  Accent: "Tap a stroke to add or remove emphasis.",
};

export function GroovePanel({
  bar,
  index,
  multiple,
  slot,
  practice,
  configure,
  edit,
  variation,
  audition,
  listen,
  reject,
}: {
  bar: Project["bars"][number];
  index: number;
  multiple: boolean;
  slot: number;
  practice?: Practice;
  configure?: (value: Practice) => void;
  edit: (pattern?: Pattern, all?: boolean) => void;
  variation?: Pattern;
  audition?: Pattern | "original";
  listen?: (value: Pattern | "original") => void;
  reject?: () => void;
}) {
  const [tool, choose] = useState<Stroke | "Accent">("Down");
  const original = bar.pattern ?? ringing;
  const shown = audition === "original" ? original : (variation ?? original);
  return (
    <section className="groove" aria-label="Guitar groove">
      <div className="row heading">
        <h2>Groove</h2>
        <small>
          Bar {index + 1} · {bar.symbol}
        </small>
        {practice && configure && (
          <div className="row practice">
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
              <Metronome />
              Metronome
            </button>
          </div>
        )}
      </div>
      {!variation && (
        <div className="row brushes" role="group" aria-label="Choose a stroke">
          {[...strokes, "Accent" as const].map((name) => (
            <button
              key={name}
              aria-pressed={tool === name}
              onClick={() => choose(name)}
            >
              <span aria-hidden>{icons[name]}</span>
              {name}
            </button>
          ))}
        </div>
      )}
      <p>
        {variation
          ? variation === variations["Push beat 3"]
            ? "Listen for beat 3 arriving early, on the & of 2. Gold marks changed slots."
            : "Compare the same chord with a new rhythm. Gold marks changed slots."
          : `Choose a tool, then tap a slot. ${hints[tool]}`}
      </p>
      <div className="steps">
        {shown.map(({ stroke, accent }, i) => {
          const beat = Math.floor(i / 2) + 1;
          const changed =
            variation &&
            (variation[i].stroke !== original[i].stroke ||
              variation[i].accent !== original[i].accent);
          const next = paint(original, i, tool);
          const disabled =
            !!variation ||
            next === original ||
            (next[i].stroke === original[i].stroke &&
              next[i].accent === original[i].accent);
          return (
            <button
              key={i}
              data-stroke={stroke}
              data-changed={!!changed}
              aria-current={slot === i}
              aria-disabled={disabled}
              aria-label={`${i % 2 ? "& of " : "Beat "}${beat}: ${accent ? "accented " : ""}${stroke}${changed ? ", changed" : ""}`}
              onClick={() => {
                if (!disabled) edit(next);
              }}
            >
              <small>{i % 2 ? "&" : beat}</small>
              <span>
                {icons[stroke]}
                {accent && <sup>›</sup>}
              </span>
            </button>
          );
        })}
      </div>
      <div className="row grooveActions">
        {listen && (
          <button
            aria-pressed={audition === "original"}
            onClick={() => listen("original")}
          >
            <Play />
            {variation ? "Original" : "Loop bar"}
          </button>
        )}
        {variation && listen ? (
          <>
            <button
              aria-pressed={audition === variation}
              onClick={() => listen(variation)}
            >
              <Play />
              Variation
            </button>
            <button className="primary" onClick={() => edit(variation)}>
              Apply groove
            </button>
            <button onClick={reject}>Discard</button>
          </>
        ) : (
          <>
            <button
              disabled={!multiple}
              onClick={() => edit(bar.pattern, true)}
            >
              <Copy />
              {listen ? "Copy to all bars" : "Copy to clip"}
            </button>
            <button disabled={!bar.pattern} onClick={() => edit()}>
              Reset bar
            </button>
          </>
        )}
      </div>
      <div className="row rhythms">
        <small>{listen ? "Try a rhythm" : "Set rhythm"}</small>
        {Object.entries(variations).map(([name, value]) => (
          <button
            key={name}
            aria-pressed={variation === value}
            disabled={JSON.stringify(original) === JSON.stringify(value)}
            onClick={() => (listen ? listen(value) : edit(value))}
          >
            {name}
          </button>
        ))}
      </div>
    </section>
  );
}
