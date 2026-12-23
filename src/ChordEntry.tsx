import { useState } from "react";
import { Volume2, Plus } from "lucide-react";
import { chordMatches, frets, parseEntry, type Chord } from "./music";

export function ChordEntry({
  submit,
  hear,
  remaining,
  label = "Type chords",
  action = "Add chords",
}: {
  submit: (symbols: Chord[]) => void;
  hear: (symbol: Chord) => void;
  remaining: number;
  label?: string;
  action?: string;
}) {
  const [entry, type] = useState("");
  const [error, warn] = useState("");
  const token = entry.split(/\s+/).at(-1)!;
  const matches = token ? chordMatches(token) : [];
  function input(value: string) {
    type(value);
    warn("");
  }
  return (
    <div className="chordEntry">
      <form
        className="row"
        onSubmit={(e) => {
          e.preventDefault();
          try {
            const list = parseEntry(entry);
            if (list.length > remaining) {
              warn(
                `Room for ${remaining} more ${remaining === 1 ? "chord" : "chords"}.`,
              );
              return;
            }
            submit(list);
            input("");
          } catch (err) {
            warn((err as Error).message);
          }
        }}
      >
        <input
          aria-label={label}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder="Em C G Dmaj7"
          value={entry}
          onChange={(e) => input(e.target.value)}
        />
        <button disabled={!entry.trim() || !remaining}>
          <Plus />
          {action}
        </button>
      </form>
      {error && <p role="alert">{error}</p>}
      {!!matches.length && (
        <div
          className="chordMatches"
          role="group"
          aria-label="Chord suggestions"
        >
          <small>Low E → high E · × muted · 0 open</small>
          {matches.map((c) => (
            <div className="row" key={c}>
              <button
                aria-label={`Complete ${c}`}
                onClick={(e) => {
                  input(entry.slice(0, -token.length) + c + " ");
                  e.currentTarget
                    .closest(".chordEntry")
                    ?.querySelector("input")
                    ?.focus();
                }}
              >
                <b>{c}</b>
                <span>
                  {frets(c)
                    .map((f) => f ?? "×")
                    .join(" ")}
                </span>
              </button>
              <button aria-label={`Hear ${c}`} onClick={() => hear(c)}>
                <Volume2 />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
