import { useEffect, useRef, useState } from "react";
import { Download, Mic, Play, Repeat2, Square, Trash2 } from "lucide-react";
import {
  capture,
  downloadTake,
  type Backing,
  type Take,
  type TakeStore,
} from "./takes";
import { withCapo } from "./capo";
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
  backing,
  project,
  apply,
  copy,
}: {
  take: Take;
  save: (take: Take) => void;
  backing?: Backing;
  project: Project;
  apply: (riff: Riff) => void;
  copy: CopyToSong;
}) {
  const [buffer, load] = useState<AudioBuffer>();
  const [error, warn] = useState("");
  const [loop, repeat] = useState(false);
  const [playing, setPlaying] = useState<"original" | "draft" | "together">();
  const sources = useRef<AudioBufferSourceNode[]>([]);
  const [sync, adjust] = useState(take.syncMs ?? 0);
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
    window.addEventListener("pagehide", stop);
    return () => {
      active = false;
      window.removeEventListener("pagehide", stop);
      stop();
      void context.close();
    };
  }, [take.audio]);
  function stop() {
    for (const node of sources.current) node.stop();
    sources.current = [];
    setPlaying(undefined);
  }
  if (!buffer) return <p>{error || "Opening audio…"}</p>;
  const duration = buffer.duration,
    start = Math.min(trim.start, Math.max(0, duration - 0.05)),
    end = Math.min(trim.end ?? duration, duration);
  const samples = buffer.getChannelData(0);
  const previewEnd = Math.min(end, start + 480 / project.bpm);
  async function play(
    audio: AudioBuffer,
    from: number,
    to: number,
    preview?: Riff | "together",
  ) {
    stop();
    warn("");
    const kind =
      preview === "together" ? preview : preview ? "draft" : "original";
    if (playing === kind) return;
    const context = ctx.current!;
    const nodes = sources.current;
    setPlaying(kind);
    try {
      await context.resume();
      if (sources.current !== nodes) return;
      let song: AudioBuffer | undefined;
      const downbeat = (take.songStart ?? 0) - sync / 1000;
      if (preview === "together") {
        song = await backing!(context);
        if (sources.current !== nodes) return;
        // Keep the same song position after trimming. Loop only the shared interval.
        from = Math.max(from, downbeat);
        to = Math.min(to, song.duration + downbeat);
        if (to <= from) {
          stop();
          warn("No overlap with the current song. Adjust trim or sync.");
          return;
        }
      } else if (preview) {
        const render = await guitarOutput(defaults, () => {})(
          schedule(withCapo(compileRiff(preview, project.bpm), project.capo)),
        );
        if (sources.current !== nodes) return;
        audio = render(context);
      }
      const when = context.currentTime + 0.03;
      const startSource = (buffer: AudioBuffer, offset: number) => {
        const node = context.createBufferSource();
        node.buffer = buffer;
        node.loop = loop;
        node.loopStart = offset;
        node.loopEnd = offset + (to - from);
        node.connect(context.destination);
        if (loop) node.start(when, offset);
        else node.start(when, offset, to - from);
        nodes.push(node);
      };
      startSource(audio, from);
      if (song) startSource(song, from - downbeat);
      nodes[0].onended = () => {
        if (sources.current === nodes) stop();
      };
    } catch {
      if (sources.current !== nodes) return;
      stop();
      warn("Could not play the preview. Try again.");
    }
  }
  function commitSync() {
    if (sync !== (take.syncMs ?? 0)) save({ ...take, syncMs: sync });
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
          onClick={() =>
            playing && playing !== "together"
              ? stop()
              : play(buffer, start, end)
          }
        >
          {playing && playing !== "together" ? (
            <>
              <Square />
              Stop take
            </>
          ) : (
            <>
              <Play />
              Play take
            </>
          )}
        </button>
        {backing && take.songStart !== undefined && (
          <button onClick={() => play(buffer, start, end, "together")}>
            {playing === "together" ? (
              <>
                <Square />
                Stop together
              </>
            ) : (
              <>
                <Play />
                Play together
              </>
            )}
          </button>
        )}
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
      {error && <p role="alert">{error}</p>}
      {take.songStart !== undefined &&
        (backing ? (
          <div className="captureBox">
            <label>
              Take sync ·{" "}
              {sync === 0
                ? "0 ms"
                : `${Math.abs(sync)} ms ${sync < 0 ? "earlier" : "later"}`}
              <input
                type="range"
                aria-label="Take sync"
                min="-500"
                max="500"
                step="5"
                value={sync}
                onChange={(e) => {
                  stop();
                  adjust(+e.target.value);
                }}
                onPointerUp={commitSync}
                onKeyUp={commitSync}
                onBlur={commitSync}
              />
            </label>
            <small>
              Plays with the current song. If the take sounds late, move left;
              if early, move right. Replay to check.
            </small>
          </div>
        ) : (
          <small>Recorded over a song. Open a song to play together.</small>
        ))}
      <Transcription
        key={`${start}-${end}`}
        project={project}
        capo={project.capo}
        buffer={buffer}
        start={start}
        end={previewEnd}
        playing={playing === "together" ? undefined : playing}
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
  backing,
  initial,
  lock,
  apply,
  copy,
}: {
  project: Project;
  takes: ReturnType<typeof useTakes>;
  backing?: Backing;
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
  function record(song?: Backing) {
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
    report(song ? "Preparing song…" : "Waiting for microphone…");
    lock(true);
    cancel.current = capture(
      ctx,
      song || count ? project.bpm : 0,
      (level, text) => {
        report(text);
        if (meter.current) meter.current.value = level;
      },
      (audio, message, songStart) => {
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
            name: `Take ${new Date(created).toLocaleTimeString()}${song ? " · Song" : ""}`,
            start: Math.max(0, songStart ?? 0),
            songStart,
            audio,
          });
          select(id);
        }
      },
      song,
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
            <button className="record" onClick={() => record()}>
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
        {!status && backing && (
          <>
            <button className="record" onClick={() => record(backing)}>
              <Mic />
              Record over song
            </button>
            <small>
              Use wired headphones to keep the song out of the mic. Four clicks,
              then play from the start. Recording stops at the end of the song.
            </small>
          </>
        )}
        {status ? (
          <label>
            Input level
            <meter ref={meter} min="0" max="1" />
          </label>
        ) : (
          !backing && (
            <small>
              {count
                ? "Four clicks before recording. Use headphones."
                : "The microphone turns on only when you press Record."}
            </small>
          )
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
            backing={backing}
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
        Audio stays in this browser. Use Projects → Backup &amp; export to save
        recordings, trims and section links. JSON saves only the score.
      </p>
    </div>
  );
}
