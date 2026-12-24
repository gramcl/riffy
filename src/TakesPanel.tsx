import { useEffect, useRef, useState } from "react";
import { Download, Mic, Play, Repeat2, Square, Trash2 } from "lucide-react";
import { capture, downloadTake, type Take, type TakeStore } from "./takes";
import type { Project } from "./music";
import { compileRiff, type Riff } from "./riff";
import { schedule } from "./timing";
import { defaults, guitarOutput } from "./guitar";
import { Transcription } from "./Transcription";
import type { CopyToSong } from "./SongPanel";

export function useTakes(store?: TakeStore) {
  const [items, set] = useState(store?.initial ?? []);
  const [unsaved, mark] = useState<string[]>([]);
  const [pending, setPending] = useState(0);
  const [error, warn] = useState("");
  async function save(take: Take) {
    set((old) =>
      old.some((t) => t.id === take.id)
        ? old.map((t) => (t.id === take.id ? take : t))
        : [take, ...old],
    );
    if (!store) return;
    setPending((n) => n + 1);
    try {
      await store.put(take);
      mark((ids) => ids.filter((id) => id !== take.id));
    } catch {
      mark((ids) => [...ids.filter((id) => id !== take.id), take.id]);
    } finally {
      setPending((n) => n - 1);
    }
  }
  async function remove(take: Take) {
    if (
      !confirm(
        `Delete ${take.name} and its section link? This cannot be undone.`,
      )
    )
      return;
    setPending((n) => n + 1);
    warn("");
    try {
      await store?.remove(take.id);
      set((old) => old.filter((t) => t.id !== take.id));
      mark((ids) => ids.filter((id) => id !== take.id));
    } catch {
      warn("Could not delete this take. Try again.");
    } finally {
      setPending((n) => n - 1);
    }
  }
  return { items, save, remove, pending, error, unsaved, available: !!store };
}

function Player({
  take,
  save,
  project,
  apply,
  copy,
}: {
  take: Take;
  save: (take: Take) => void;
  project: Project;
  apply: (riff: Riff) => void;
  copy: CopyToSong;
}) {
  const [buffer, load] = useState<AudioBuffer>();
  const [error, warn] = useState("");
  const [loop, repeat] = useState(false);
  const [playing, setPlaying] = useState<"original" | "draft">();
  const source = useRef<AudioBufferSourceNode | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const [trim, edit] = useState({ start: take.start, end: take.end });
  useEffect(() => {
    let active = true;
    const context = new AudioContext();
    ctx.current = context;
    take.audio
      .arrayBuffer()
      .then((data) => context.decodeAudioData(data))
      .then(
        (decoded) => {
          if (active) load(decoded);
        },
        () => {
          if (active)
            warn(
              "Cannot preview this recording. You can still download the original.",
            );
        },
      );
    return () => {
      active = false;
      if (source.current?.buffer) source.current.stop();
      source.current = null;
      void context.close();
    };
  }, [take.audio]);
  function stop() {
    if (source.current?.buffer) source.current.stop();
    source.current = null;
    setPlaying(undefined);
  }
  if (!buffer) return <p>{error || "Opening audio…"}</p>;
  const duration = buffer.duration,
    start = trim.start,
    end = trim.end ?? duration;
  const samples = buffer.getChannelData(0);
  const previewEnd = Math.min(end, start + 480 / project.bpm);
  async function play(
    audio: AudioBuffer,
    from: number,
    to: number,
    riff?: Riff,
  ) {
    stop();
    const kind = riff ? "draft" : "original";
    if (playing === kind) return;
    const context = ctx.current!;
    void context.resume();
    const node = context.createBufferSource();
    source.current = node;
    setPlaying(kind);
    if (riff) {
      const render = await guitarOutput(defaults, () => {})(
        schedule(compileRiff(riff, project.bpm)),
      );
      if (source.current !== node) return;
      audio = render(context);
    }
    node.buffer = audio;
    node.loop = loop;
    node.loopStart = from;
    node.loopEnd = to;
    node.connect(context.destination);
    node.onended = () => {
      if (source.current === node) setPlaying(undefined);
    };
    if (loop) node.start(0, from);
    else node.start(0, from, to - from);
  }
  function update(next: typeof trim) {
    stop();
    edit(next);
  }
  function commitTrim() {
    if (trim.start !== take.start || trim.end !== take.end)
      save({ ...take, ...trim });
  }
  return (
    <>
      <div className="takeWave" aria-hidden="true">
        {Array.from({ length: 96 }, (_, i) => {
          const from = Math.floor((samples.length * i) / 96),
            to = Math.floor((samples.length * (i + 1)) / 96);
          let peak = 0;
          for (
            let j = from;
            j < to;
            j += Math.max(1, Math.floor((to - from) / 300))
          )
            peak = Math.max(peak, Math.abs(samples[j]));
          return (
            <span
              key={i}
              style={{
                height: `${Math.max(5, Math.sqrt(peak) * 100)}%`,
                opacity:
                  (i * duration) / 96 < start || (i * duration) / 96 >= end
                    ? 0.2
                    : 1,
              }}
            />
          );
        })}
      </div>
      <div className="markers">
        <label>
          Start · {start.toFixed(2)} s
          <input
            type="range"
            aria-label="Trim start"
            min="0"
            max={Math.max(0, end - 0.05)}
            step="0.01"
            value={start}
            onChange={(e) => update({ ...trim, start: +e.target.value })}
            onPointerUp={commitTrim}
            onKeyUp={commitTrim}
            onBlur={commitTrim}
          />
        </label>
        <label>
          End · {end.toFixed(2)} s
          <input
            type="range"
            aria-label="Trim end"
            min={Math.min(start + 0.05, duration)}
            max={duration}
            step="0.01"
            value={end}
            onChange={(e) => update({ ...trim, end: +e.target.value })}
            onPointerUp={commitTrim}
            onKeyUp={commitTrim}
            onBlur={commitTrim}
          />
        </label>
      </div>
      <div className="row takeButtons">
        <button
          className="primary"
          onClick={() => (playing ? stop() : play(buffer, start, end))}
        >
          {playing ? <Square /> : <Play />}
          {playing ? "Stop take" : "Play take"}
        </button>
        <button
          aria-pressed={loop}
          onClick={() => {
            stop();
            repeat(!loop);
          }}
        >
          <Repeat2 />
          Repeat
        </button>
        <button
          onClick={() => {
            const full = { start: 0, end: undefined };
            update(full);
            save({ ...take, ...full });
          }}
        >
          Reset trim
        </button>
      </div>
      <small>
        {(end - start).toFixed(2)} s selected · {duration.toFixed(2)} s original
      </small>
      <Transcription
        key={`${start}-${end}`}
        project={project}
        buffer={buffer}
        start={start}
        end={previewEnd}
        playing={playing}
        stop={stop}
        play={(riff) =>
          play(
            buffer,
            riff ? 0 : start,
            riff ? 480 / project.bpm : previewEnd,
            riff,
          )
        }
        apply={apply}
        copy={copy}
      />
    </>
  );
}

export function TakesPanel({
  project,
  takes,
  initial,
  lock,
  apply,
  copy,
}: {
  project: Project;
  takes: ReturnType<typeof useTakes>;
  initial?: string;
  lock: (busy: boolean) => void;
  apply: (riff: Riff) => void;
  copy: CopyToSong;
}) {
  const [id, select] = useState(initial);
  const [count, countIn] = useState(false);
  const [status, report] = useState("");
  const [error, warn] = useState("");
  const meter = useRef<HTMLMeterElement>(null);
  const cancel = useRef<(() => void) | null>(null);
  const take = takes.items.find((t) => t.id === id) ?? takes.items[0];
  const sections = project.song?.sections ?? [];
  useEffect(() => {
    function interrupt() {
      cancel.current?.();
    }
    window.addEventListener("pagehide", interrupt);
    return () => {
      window.removeEventListener("pagehide", interrupt);
      interrupt();
    };
  }, []);
  function record() {
    warn("");
    if (
      !navigator.mediaDevices?.getUserMedia ||
      !window.MediaRecorder ||
      !window.AudioContext
    ) {
      warn(
        "Recording needs a browser with microphone support on a secure connection.",
      );
      return;
    }
    const ctx = new AudioContext();
    report("Waiting for microphone…");
    lock(true);
    cancel.current = capture(
      ctx,
      count ? project.bpm : 0,
      (level, text) => {
        report(text);
        if (meter.current) meter.current.value = level;
      },
      (audio, message) => {
        void ctx.close();
        cancel.current = null;
        report("");
        lock(false);
        warn(message ?? "");
        if (audio) {
          const created = Date.now(),
            id = crypto.randomUUID();
          void takes.save({
            id,
            created,
            name: `Take ${new Date(created).toLocaleTimeString()}`,
            start: 0,
            audio,
          });
          select(id);
        }
      },
    );
  }
  return (
    <div className="takes">
      <div className="captureBox">
        <div className="row">
          {status ? (
            <button className="record" onClick={() => cancel.current?.()}>
              <Square />
              {status.startsWith("Recording") ? "Stop recording" : "Cancel"}
            </button>
          ) : (
            <button className="record" onClick={record}>
              <Mic />
              Record
            </button>
          )}
          {status ? (
            <b role="status">{status}</b>
          ) : (
            <button aria-pressed={count} onClick={() => countIn(!count)}>
              Count-in · {project.bpm} BPM
            </button>
          )}
        </div>
        {status ? (
          <label>
            Input level
            <meter ref={meter} min="0" max="1" />
          </label>
        ) : (
          <small>
            {count
              ? "Four clicks before recording. Use headphones."
              : "The microphone turns on only when you press Record."}
          </small>
        )}
      </div>
      {(error || takes.error) && <p role="alert">{error || takes.error}</p>}
      {!takes.available && (
        <p role="alert">
          Storage unavailable. Download your takes before reloading.
        </p>
      )}
      {!status && take && (
        <>
          <label>
            My takes
            <select value={take.id} onChange={(e) => select(e.target.value)}>
              {takes.items.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} · {new Date(t.created).toLocaleDateString()}
                  {takes.unsaved.includes(t.id) ? " · Unsaved" : ""}
                </option>
              ))}
            </select>
          </label>
          {takes.unsaved.includes(take.id) && (
            <p role="alert">
              Could not save. Free up storage or download the original before
              reloading.{" "}
              <button onClick={() => takes.save(take)}>Retry save</button>
            </p>
          )}
          <Player
            key={take.id}
            take={take}
            save={takes.save}
            project={project}
            apply={apply}
            copy={copy}
          />
          <label>
            Attach to section
            <select
              disabled={!sections.length && !take.sectionId}
              value={take.sectionId ?? ""}
              onChange={(e) =>
                takes.save({ ...take, sectionId: e.target.value || undefined })
              }
            >
              <option value="">
                {sections.length
                  ? "Unattached"
                  : "Create a section in Song first"}
              </option>
              {take.sectionId &&
                !sections.some((s) => s.id === take.sectionId) && (
                  <option value={take.sectionId}>
                    Section outside this song
                  </option>
                )}
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · position{" "}
                  {project.song!.order.findIndex((o) => o.sectionId === s.id) +
                    1}
                </option>
              ))}
            </select>
          </label>
          <div className="row">
            <button onClick={() => downloadTake(take)}>
              <Download />
              Download original
            </button>
            <button
              disabled={!!takes.pending}
              onClick={() => takes.remove(take)}
            >
              <Trash2 />
              Delete take
            </button>
          </div>
        </>
      )}
      <p>
        Audio stays in this browser. Project JSON excludes recordings, trim
        points and section links. Download originals separately.
      </p>
    </div>
  );
}
