import { useRef, useState } from "react";
import { AudioLines, Play, Square } from "lucide-react";
import { tabString, type Project } from "./music";
import { tunings, type Riff } from "./riff";
import { SongCopy, type CopyToSong } from "./SongPanel";
import {
  detect,
  positions,
  quantise,
  toRiff,
  type DraftNote,
} from "./transcription";

const names = "C C♯ D D♯ E F F♯ G G♯ A A♯ B".split(" ");
const label = (pitch: number) =>
  names[pitch % 12] + (Math.floor(pitch / 12) - 1);
const steps = Array.from({ length: 16 }, (_, i) => i);
const beat = (i: number) =>
  `${1 + Math.floor((i % 8) / 2)}${i % 2 ? " &" : ""}`;

export function Transcription({
  project,
  capo = 0,
  buffer,
  start,
  end,
  playing,
  stop,
  play,
  apply,
  copy,
}: {
  project: Project;
  capo?: number;
  buffer: AudioBuffer;
  start: number;
  end: number;
  playing?: "original" | "draft";
  stop: () => void;
  play: (riff?: Riff) => void;
  apply: (riff: Riff) => void;
  copy: CopyToSong;
}) {
  const [draft, setDraft] = useState<DraftNote[]>();
  const [step, select] = useState(0);
  const [message, report] = useState("");
  const panel = useRef<HTMLDivElement>(null);
  const tuning = project.riff?.tuning ?? "Standard";
  const replacing = !!project.riff?.notes.length;
  function analyse() {
    stop();
    const rate = buffer.sampleRate;
    const audio = buffer
      .getChannelData(0)
      .subarray(Math.round(start * rate), Math.round(end * rate));
    const found = detect(audio, rate);
    const notes = quantise(found, project.bpm, tuning, capo);
    report(
      !notes.length
        ? "No clear guitar notes found. Try a cleaner take or add notes below."
        : notes.length < found.length
          ? `${found.length - notes.length} skipped: outside the grid, already occupied or out of range.`
          : "",
    );
    setDraft(notes);
    select(
      notes.find((n) => n.confidence === "Check")?.step ?? notes[0]?.step ?? 0,
    );
    requestAnimationFrame(() =>
      panel.current?.scrollIntoView({ block: "start" }),
    );
  }
  if (!draft)
    return (
      <div className="transcribe">
        <button onClick={analyse}>
          <AudioLines />
          Transcribe to tab
        </button>
        <p>
          Clean single notes · {project.bpm} BPM. Trim to the first beat. Uses
          up to two bars ({(480 / project.bpm).toFixed(1)} s).
        </p>
      </div>
    );
  const current = draft.find((n) => n.step === step);
  const riff = toRiff(draft, tuning, capo);
  const lowest = tunings[tuning][0] + capo;
  const highest = tunings[tuning][5] + capo + 24;
  const edit = (next?: DraftNote) => {
    stop();
    const rest = draft.filter((n) => n.step !== step);
    if (next) {
      rest.push({ ...next, confidence: "Edited" });
      select(next.step);
    }
    setDraft(rest);
    report("");
  };
  return (
    <div className="transcribe" ref={panel}>
      <div className="row">
        <h3>Tab draft</h3>
        <small>
          {tuning}
          {capo ? ` · Capo ${capo}` : ""} · {project.bpm} BPM
        </small>
      </div>
      <div className="row takeButtons">
        <button aria-pressed={playing === "original"} onClick={() => play()}>
          {playing === "original" ? <Square /> : <Play />}Original
        </button>
        <button
          aria-pressed={playing === "draft"}
          disabled={!draft.length}
          onClick={() => play(riff)}
        >
          {playing === "draft" ? <Square /> : <Play />}Tab preview
        </button>
      </div>
      {message && <p role="status">{message}</p>}
      <p>
        Tap a beat to edit or add a note.{" "}
        {draft.some((n) => n.confidence === "Check") &&
          "? marks uncertain notes."}
      </p>
      <div className="draftGrid">
        {steps.map((i) => {
          const note = draft.find((n) => n.step === i);
          return (
            <button
              key={i}
              aria-pressed={step === i}
              data-check={note?.confidence === "Check"}
              aria-label={`Bar ${i < 8 ? 1 : 2}, beat ${beat(i)}, ${note ? label(note.pitch) + ", " + note.confidence : "empty"}`}
              onClick={() => select(i)}
            >
              <small>{i % 2 ? "&" : beat(i)}</small>
              {note ? label(note.pitch) : "·"}
              {note?.confidence === "Check" && <sup>?</sup>}
            </button>
          );
        })}
      </div>
      <b>
        Bar {step < 8 ? 1 : 2} · Beat {beat(step)} ·{" "}
        {current?.confidence ?? "Empty"}
      </b>
      <div className="draftFields">
        <label>
          Pitch
          <select
            value={current?.pitch ?? ""}
            onChange={(e) => {
              const pitch = +e.target.value;
              edit(
                pitch
                  ? {
                      pitch,
                      step,
                      string: positions(pitch, tuning, capo)[0].string,
                      length: current?.length ?? 1,
                      confidence: "Edited",
                    }
                  : undefined,
              );
            }}
          >
            <option value="">Rest</option>
            {Array.from({ length: highest - lowest + 1 }, (_, i) => (
              <option key={i} value={i + lowest}>
                {label(i + lowest)}
              </option>
            ))}
          </select>
        </label>
        {current && (
          <>
            <label>
              Fingering
              <select
                value={current.string}
                onChange={(e) => edit({ ...current, string: +e.target.value })}
              >
                {positions(current.pitch, tuning, capo).map((p) => (
                  <option key={p.string} value={p.string}>
                    String {tabString(p.string)} · fret {p.fret}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Move to
              <select
                value={step}
                onChange={(e) => edit({ ...current, step: +e.target.value })}
              >
                {steps.map((i) => (
                  <option
                    key={i}
                    value={i}
                    disabled={i !== step && draft.some((n) => n.step === i)}
                  >
                    {i < 8 ? 1 : 2} : {beat(i)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Length
              <select
                value={riff.notes.find((n) => n.step === step)?.length}
                onChange={(e) => edit({ ...current, length: +e.target.value })}
              >
                {steps
                  .slice(
                    0,
                    Math.min(
                      8 - (step % 8),
                      (riff.notes.find((n) => n.step > step)?.step ?? 16) -
                        step,
                    ),
                  )
                  .map((i) => (
                    <option key={i} value={i + 1}>
                      {i + 1}/8
                    </option>
                  ))}
              </select>
            </label>
          </>
        )}
      </div>
      <p>
        {replacing
          ? "Replace your riff, or add the draft to your song without replacing it."
          : "Apply to edit in Riff tab, or add this draft straight to your song."}
      </p>
      <div className="row">
        <button
          onClick={() => {
            stop();
            setDraft(undefined);
          }}
        >
          Discard draft
        </button>
        <button
          className="primary"
          disabled={!draft.length}
          onClick={() => apply(riff)}
        >
          {replacing ? "Replace riff" : "Apply to riff"}
        </button>
      </div>
      {!!draft.length && (
        <SongCopy project={project} clip={{ kind: "riff", riff }} copy={copy} />
      )}
    </div>
  );
}
