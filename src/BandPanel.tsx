import { Drum, Play, Square } from "lucide-react";
import { backbeat, bassStyles, drumStyles } from "./band";
import type { Mix } from "./audio";
import type { Band } from "./music";

const tracks = { guitar: "Guide guitar", bass: "Bass", drums: "Drums" };
const lanes = { bass: "Bass", kick: "Kick", snare: "Snare", hat: "Hi-hat" };
const beats = ["1", "&", "2", "&", "3", "&", "4", "&"];
const same = (a: boolean[], b: boolean[]) => a.every((on, i) => on === b[i]);

function Styles({
  pattern,
  preview,
}: {
  pattern: Band;
  preview: (next: Band) => void;
}) {
  const bass = Object.keys(bassStyles).find((name) => {
    const style = bassStyles[name];
    return (
      pattern.movement === style.movement && same(pattern.bass, style.bass)
    );
  });
  const drums = Object.keys(drumStyles).find((name) => {
    const style = drumStyles[name];
    return (
      !!pattern.shuffleDrums === !!style.shuffleDrums &&
      same(pattern.kick, style.kick) &&
      same(pattern.snare, style.snare) &&
      same(pattern.hat, style.hat)
    );
  });
  return (
    <div className="bandStyles">
      <label>
        Bass style
        <select
          value={bass ?? ""}
          onChange={(e) => {
            const { bass, movement } = bassStyles[e.target.value];
            preview({ ...pattern, bass, movement });
          }}
        >
          {!bass && (
            <option value="" disabled>
              Custom
            </option>
          )}
          {Object.keys(bassStyles).map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <label>
        Drum style
        <select
          value={drums ?? ""}
          onChange={(e) =>
            preview({
              ...pattern,
              shuffleDrums: undefined,
              ...drumStyles[e.target.value],
            })
          }
        >
          {!drums && (
            <option value="" disabled>
              Custom
            </option>
          )}
          {Object.keys(drumStyles).map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
const channel = { mute: false, solo: false, pan: 0, volume: 0.8 };
export const initialMix: Mix = {
  guitar: channel,
  bass: channel,
  drums: channel,
};

export function BandPanel({
  pattern,
  draft,
  slot,
  mix,
  adjust,
  preview,
  save,
  play,
  stop,
}: {
  pattern?: Band;
  draft: boolean;
  slot: number;
  mix: Mix;
  adjust: (mix: Mix) => void;
  preview: (value?: Band) => void;
  save: (value?: Band) => void;
  play: (withBand: boolean) => void;
  stop: () => void;
}) {
  return (
    <section className="band" aria-label="Practice band">
      <div className="row">
        <Drum />
        <h2>Practice band</h2>
        {!pattern ? (
          <button className="primary" onClick={() => preview(backbeat)}>
            Try bass & drums
          </button>
        ) : draft ? (
          <>
            <small>Preview</small>
            <button className="primary" onClick={() => save(pattern)}>
              Keep band
            </button>
            <button onClick={() => preview()}>Discard</button>
          </>
        ) : (
          <button onClick={() => save()}>Remove band</button>
        )}
      </div>
      {pattern && (
        <>
          <Styles pattern={pattern} preview={preview} />
          <p>
            Tap a beat to customise the song rhythm.{" "}
            {pattern.movement === "boogie"
              ? "Bass shuffles through the root, fifth, sixth and fifth."
              : pattern.movement === "fifth"
                ? "Bass moves to the fifth on beats 3 and 4."
                : pattern.movement === "octave"
                  ? "Bass jumps up an octave on the & beats."
                  : "Bass follows each chord root or the first note of each riff bar."}
            {pattern.shuffleDrums &&
              " The drums play the & beats late for a shuffle feel."}
          </p>
          <div className="bandBody">
            <div className="bandGrid">
              <span />
              {beats.map((beat, i) => (
                <small key={i} aria-current={slot === i}>
                  {beat}
                </small>
              ))}
              {(Object.keys(lanes) as (keyof typeof lanes)[]).map((id) => (
                <div className="bandLane" key={id}>
                  <b>{lanes[id]}</b>
                  {pattern[id].map((on, i) => (
                    <button
                      key={i}
                      aria-label={`${lanes[id]} on ${Math.floor(i / 2) + 1}${i % 2 ? " and" : ""}`}
                      aria-pressed={on}
                      aria-current={slot === i}
                      onClick={() => {
                        const next = {
                          ...pattern,
                          [id]: pattern[id].map((v, j) => (i === j ? !v : v)),
                        };
                        if (draft) preview(next);
                        else save(next);
                      }}
                    >
                      {on ? "●" : "·"}
                    </button>
                  ))}
                </div>
              ))}
            </div>
            <div className="bandMix">
              {Object.entries(tracks).map(([id, name]) => {
                const track = mix[id];
                function set(patch: Partial<typeof channel>) {
                  adjust({ ...mix, [id]: { ...track, ...patch } });
                }
                return (
                  <div className="channel" key={id}>
                    <b>{name}</b>
                    <button
                      aria-label={`Mute ${name}`}
                      aria-pressed={track.mute}
                      onClick={() => set({ mute: !track.mute, solo: false })}
                    >
                      Mute
                    </button>
                    <button
                      aria-label={`Solo ${name}`}
                      aria-pressed={track.solo}
                      onClick={() => set({ solo: !track.solo, mute: false })}
                    >
                      Solo
                    </button>
                    <label>
                      Vol
                      <input
                        type="range"
                        aria-label={`${name} volume`}
                        min="0"
                        max="1"
                        step="0.01"
                        value={track.volume}
                        onChange={(e) => set({ volume: +e.target.value })}
                      />
                    </label>
                    <label>
                      Pan
                      <input
                        type="range"
                        aria-label={`${name} pan`}
                        min="-1"
                        max="1"
                        step="0.01"
                        value={track.pan}
                        onChange={(e) => set({ pan: +e.target.value })}
                      />
                    </label>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="row bandActions">
            <button className="primary" onClick={() => play(true)}>
              <Play />
              Play band
            </button>
            <button aria-label="Stop band" onClick={stop}>
              <Square />
            </button>
            <button onClick={() => play(false)}>Guitar only</button>
            <button onClick={() => adjust(initialMix)}>Reset mix</button>
          </div>
          <small>
            Mute the guide guitar to play along. Mix controls last for this
            session.
          </small>
        </>
      )}
    </section>
  );
}
