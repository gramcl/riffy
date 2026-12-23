import { useState } from "react";
import { Volume2 } from "lucide-react";
import {
  bar,
  chords,
  frets,
  openChords,
  type Chord,
  type Project,
} from "./music";
import { ChordEntry } from "./ChordEntry";
import { GroovePanel } from "./GroovePanel";

export function WriteChords({
  write,
  hear,
  remaining = 16,
}: {
  write: (list: Chord[]) => void;
  hear: (c: Chord) => void;
  remaining?: number;
}) {
  return (
    <div className="writeChords">
      <p>Tap a chord to add a bar, or type a progression.</p>
      <div className="palette">
        {openChords.map((c) => (
          <button key={c} data-chord={c} onClick={() => write([c])}>
            {c}
          </button>
        ))}
      </div>
      <ChordEntry
        label="Section chords"
        submit={write}
        remaining={remaining}
        hear={hear}
      />
    </div>
  );
}

export function SongChords({
  bars,
  first,
  current,
  slot,
  edit,
  hear,
}: {
  bars: Project["bars"];
  first: number;
  current: number;
  slot: number;
  edit: (bars: Project["bars"]) => void;
  hear: (c: Chord) => void;
}) {
  const [index, pick] = useState(0);
  const [groove, toggle] = useState(false);
  const selected = Math.min(index, bars.length - 1);
  const symbol = bars[selected].symbol;
  return (
    <>
      <div className="songChords">
        {bars.map((b, i) => (
          <div
            key={b.id}
            data-selected={i === selected}
            aria-current={current === first + i - 1}
          >
            <button
              aria-label={`Select bar ${first + i}`}
              onClick={() => pick(i)}
            >
              {first + i}
              {b.pattern ? " ♪" : ""}
            </button>
            <select
              aria-label={`Chord at bar ${first + i}`}
              value={b.symbol}
              onFocus={() => pick(i)}
              onChange={(e) => {
                pick(i);
                const symbol = chords[e.target.selectedIndex];
                edit(
                  bars.map((old) =>
                    old === b ? { ...old, ...bar(symbol, old.id) } : old,
                  ),
                );
              }}
            >
              {chords.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
        ))}
      </div>
      <div className="row barTools">
        <button
          aria-label={`Hear bar ${first + selected}`}
          onClick={() => hear(symbol)}
        >
          <Volume2 />
          {symbol} ·{" "}
          {frets(symbol)
            .map((f) => f ?? "×")
            .join(" ")}
        </button>
        <button aria-pressed={groove} onClick={() => toggle(!groove)}>
          {groove ? "Close groove" : "Edit groove"}
        </button>
        {bars.length > 1 && (
          <button onClick={() => edit(bars.filter((_, i) => i !== selected))}>
            Remove bar {first + selected}
          </button>
        )}
      </div>
      {groove && (
        <GroovePanel
          bar={bars[selected]}
          index={first + selected - 1}
          slot={current === first + selected - 1 ? slot : -1}
          multiple={bars.length > 1}
          edit={(pattern, all) =>
            edit(
              bars.map((b, i) =>
                all || i === selected ? { ...b, pattern } : b,
              ),
            )
          }
        />
      )}
      {bars.length < 16 && (
        <WriteChords
          remaining={16 - bars.length}
          hear={hear}
          write={(list) => {
            pick(bars.length + list.length - 1);
            edit([...bars, ...list.map((c) => bar(c))]);
          }}
        />
      )}
    </>
  );
}
