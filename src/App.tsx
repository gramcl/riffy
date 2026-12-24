import { useEffect, useRef, useState } from "react";
import {
  AudioLines,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileUp,
  FolderOpen,
  GitCompareArrows,
  Guitar,
  Library,
  ListMusic,
  Mic,
  Piano,
  SlidersHorizontal,
  UserRound,
  RotateCcw,
  Minus,
  Pencil,
  Play,
  Plus,
  Redo2,
  Repeat2,
  Square,
  Trash2,
  Undo2,
  Volume2,
  X,
  ArrowRight,
} from "lucide-react";
import { ChordEntry } from "./ChordEntry";
import { ProjectPanel, downloadFile, type Workspace } from "./ProjectPanel";
import { withCapo } from "./capo";
import { renderMix } from "./exports";
import { Transport, type Mix } from "./audio";
import { bandOutput } from "./band";
import { BandPanel, initialMix } from "./BandPanel";
import { GroovePanel } from "./GroovePanel";
import { RiffPanel } from "./RiffPanel";
import { SongPanel, SongCopy } from "./SongPanel";
import { compileSong, occurrence, section, snapshot } from "./song";
import { ClipLibrary, Profile } from "./PersonalPanel";
import { TakesPanel, useTakes } from "./TakesPanel";
import type { TakeStore } from "./takes";
import { defaultPlayer, type Idea, type Player } from "./personal";
import { compileRiff, emptyRiff, type Riff } from "./riff";
import type { Pattern } from "./groove";
import { Teacher } from "./TeacherPanel";
import { defaults, guitarOutput, guitars, type Sound } from "./guitar";
import { ticksPerBeat, type NoteSequence } from "./timing";
import {
  backup,
  bar,
  openChords,
  compile,
  example,
  frets,
  keys,
  restore,
  type Band,
  type Song,
  type Section,
  type Chord,
  type Project,
} from "./music";

function Diagram({ symbol }: { symbol: Chord }) {
  const shape = frets(symbol);
  const first = shape.some((f) => f !== null && f > 4)
    ? Math.min(...shape.filter((f): f is number => f !== null && f > 0))
    : 1;
  return (
    <svg
      className="diagram"
      viewBox={first > 1 ? "-29 0 189 148" : "0 0 160 148"}
      role="img"
      aria-label={`${symbol}, low E to high E: ${frets(symbol)
        .map((f) => f ?? "muted")
        .join(", ")}`}
    >
      {first > 1 && (
        <text x="-24" y="48" fontSize="18" fill="currentColor">
          {first}fr
        </text>
      )}
      {[0, 1, 2, 3, 4].map((i) => (
        <path
          key={i}
          d={`M15 ${28 + i * 28}h130`}
          stroke="currentColor"
          strokeWidth={i || first > 1 ? 1 : 5}
        />
      ))}
      {shape.map((f, i) => (
        <g key={i} transform={`translate(${15 + i * 26},0)`}>
          <path d="M0 28v112" stroke="currentColor" strokeWidth={2 - i * 0.2} />
          {f === null ? (
            <path
              d="M-5 5l10 10m0-10L-5 15"
              stroke="currentColor"
              strokeWidth="2"
            />
          ) : f === 0 ? (
            <circle
              cy="10"
              r="5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            />
          ) : (
            <circle cy={14 + (f - first + 1) * 28} r="10" fill="currentColor" />
          )}
        </g>
      ))}
    </svg>
  );
}

function Strings() {
  return (
    <svg
      aria-hidden="true"
      className="strings"
      viewBox="0 0 400 200"
      preserveAspectRatio="none"
    >
      {["#8872ed", "#7760db", "#ad81e5", "#f08485", "#f6a450", "#e6b54d"].map(
        (color, i) => (
          <g key={i} transform={`translate(0 ${i * 13})`}>
            <path
              d={`M0 ${178 - i * 3} C120 ${180 - i * 6} 134 ${-60 + i * 17} 252 ${48 + i * 4} S380 78 430 -30`}
              fill="none"
              stroke={color}
              strokeWidth="3"
            />
            <circle
              cx="252"
              cy={48 + i * 4}
              r={i === 1 || i === 4 ? 9 : 0}
              fill={color}
            />
          </g>
        ),
      )}
      <path
        fill="#342852"
        d="M135 26q1 18 16 19-15 2-16 20-2-18-17-20 15-1 17-19M323 26q2 10 10 11-9 1-10 12-1-11-10-12 9-1 10-11M200 134q1 12 12 13-11 1-12 14-1-13-12-14 11-1 12-13"
      />
    </svg>
  );
}

function download(p: Project) {
  downloadFile(
    p.title + ".json",
    new Blob([JSON.stringify(backup(p), null, 2)], {
      type: "application/json",
    }),
  );
}

type Store<T> = { initial?: T; save: (value: T) => Promise<unknown> };
export type LocalData = {
  library?: Store<Idea[]>;
  player?: Store<Player>;
  takes?: TakeStore;
};

function useLocal<T>(store: Store<T> | undefined, fallback: T) {
  const [value, set] = useState(store?.initial ?? fallback);
  const [failed, fail] = useState(!store);
  useEffect(() => {
    if (!store || value === (store.initial ?? fallback)) return;
    let active = true;
    store.save(value).then(
      () => {
        if (active) fail(false);
      },
      () => {
        if (active) fail(true);
      },
    );
    return () => {
      active = false;
    };
  }, [store, value, fallback]);
  return [value, set, failed] as const;
}
const noIdeas: Idea[] = [];

type AppProps = {
  initial: Project;
  workspace?: Workspace;
  local?: LocalData;
  save?: (p: Project) => Promise<unknown>;
};

export function App(props: AppProps) {
  const library = useLocal(props.local?.library, noIdeas);
  const profile = useLocal(props.local?.player, defaultPlayer);
  return (
    <Workbench
      key={props.workspace?.session.key}
      {...props}
      library={library}
      profile={profile}
    />
  );
}

function Workbench({
  initial,
  save,
  local = {},
  workspace,
  library,
  profile,
}: AppProps & {
  library: ReturnType<typeof useLocal<Idea[]>>;
  profile: ReturnType<typeof useLocal<Player>>;
}) {
  const [ideas, setIdeas, libraryError] = library;
  const [player, setPlayer, playerError] = profile;
  const dialog = useRef<HTMLDialogElement>(null);
  const [panel, openPanel] = useState<string>();
  const takes = useTakes(local.takes);
  const [recording, lock] = useState(false);
  const [takeId, selectTake] = useState<string>();
  function openTools(label: string, id?: string) {
    stop();
    propose(undefined);
    warn("");
    selectTake(id);
    openPanel(label);
    dialog.current?.showModal();
  }
  const [playingIdea, listenTo] = useState<string>();
  const [added, selectAdded] = useState("");
  const [p, set] = useState(initial),
    [past, history] = useState<Project[]>(
      workspace?.session.history?.past ?? [],
    ),
    [future, redoStack] = useState<Project[]>(
      workspace?.session.history?.future ?? [],
    );
  useEffect(() => {
    if (workspace)
      workspace.manager.histories.set(workspace.session.key, { past, future });
  }, [workspace, past, future]);
  const [status, report] = useState(
    !save
      ? "Unsaved"
      : workspace || initial.bars.length || initial.riff || initial.song
        ? "Saved locally"
        : "Local only",
  );
  const [mode, show] = useState(
    initial.song ? "Song" : initial.riff ? "Riff tab" : "Chords",
  );
  const [started, begin] = useState(false);
  const [mixOpen, toggleMix] = useState(false);
  const tab = mode === "Riff tab",
    arranging = mode === "Song";
  const [alternative, previewRiff] = useState<Riff>();
  const [original, hearOriginal] = useState(false);
  const riff = p.riff ?? emptyRiff;
  const canPlay = arranging
    ? !!p.song
    : tab
      ? !!riff.notes.length
      : !!p.bars.length;
  const [audio] = useState(() => new Transport()),
    [current, mark] = useState(-1),
    [loopIdea, repeatIdea] = useState(true),
    [loopSong, repeatSong] = useState(false),
    [volume, adjust] = useState(0.7);
  const loop = arranging ? loopSong : loopIdea,
    repeat = arranging ? repeatSong : repeatIdea;
  const [sound, setSound] = useState(defaults);
  const [mix, setMix] = useState<Mix>(initialMix);
  const [draft, previewBand] = useState<Band>();
  const pattern = draft ?? p.song?.band;
  const [practice, configure] = useState({ countIn: false, metronome: false });
  const [count, countBeat] = useState<number>();
  const [slot, highlight] = useState(-1);
  const [variation, suggest] = useState<Pattern>();
  const [audition, listening] = useState<Pattern | "original">();
  const [fallback, setFallback] = useState(false);
  const pending = useRef<number | undefined>(undefined);
  const [selected, select] = useState(0),
    [replace, replacing] = useState(false),
    [error, warn] = useState("");
  const [preview, propose] = useState<Chord>(),
    [comparing, compare] = useState(false);
  const [teacherPreview, fromTeacher] = useState(false);
  const [sample, setSample] = useState<Chord>();
  const [part, setPart] = useState<{ section: Section; first: number }>();
  const upload = useRef<HTMLInputElement>(null),
    palette = useRef<HTMLButtonElement>(null);
  const bars = p.bars,
    n = bars.length,
    full = n === 16,
    symbol = bars[selected]?.symbol ?? "Em";
  const candidates = keys(p);
  const starting =
    !started &&
    !tab &&
    !arranging &&
    !n &&
    !p.riff &&
    !p.song &&
    !past.length &&
    !future.length;
  function switchEditor(label: string) {
    begin(true);
    stop();
    suggest(undefined);
    propose(undefined);
    previewRiff(undefined);
    hearOriginal(false);
    show(label);
    window.scrollTo(0, 0);
  }
  function copyToSong(clip: Parameters<typeof snapshot>[0], name: string) {
    const next = section(name, snapshot(clip)),
      item = occurrence(next);
    change({
      ...p,
      song: {
        ...p.song,
        sections: [...(p.song?.sections ?? []), next],
        order: [...(p.song?.order ?? []), item],
      },
    });
    selectAdded(item.id);
    show("Song");
    dialog.current?.close();
    requestAnimationFrame(() =>
      document
        .querySelector(".sectionEdit")
        ?.scrollIntoView({ block: "start" }),
    );
  }
  function tryExample() {
    change({ ...p, bars: example().bars }, 0);
  }
  useEffect(
    () => () => {
      clearTimeout(pending.current);
      audio.close();
    },
    [audio],
  );
  useEffect(() => {
    if (p === initial || !save) return;
    let active = true;
    save(p).then(
      () => {
        if (active) report("Saved locally");
      },
      () => {
        if (active) report("Unsaved");
      },
    );
    return () => {
      active = false;
    };
  }, [p, initial, save]);
  function stop() {
    listenTo(undefined);
    clearTimeout(pending.current);
    audio.stop();
    setSample(undefined);
    setPart(undefined);
    mark(-1);
    countBeat(undefined);
    highlight(-1);
    listening(undefined);
    compare(false);
  }
  function updateSound(next: Sound, slider = false) {
    setSound(next);
    clearTimeout(pending.current);
    if (current < 0) return;
    const restart = () =>
      part
        ? playSection(part.section, part.first, next)
        : play(comparing ? preview : undefined, next, loop, audition);
    if (slider) pending.current = window.setTimeout(restart, 180);
    else restart();
  }
  function play(
    ending?: Chord,
    settings = sound,
    shouldLoop = !!ending || loop,
    solo?: Pattern | "original",
    phrase = original ? riff : (alternative ?? riff),
  ) {
    listening(solo);
    if (!solo) suggest(undefined);
    else propose(undefined);
    setPart(undefined);
    setSample(undefined);
    compare(!!ending);
    repeat(shouldLoop);
    const project = solo
      ? {
          ...p,
          bars: [
            solo === "original"
              ? bars[selected]
              : { ...bars[selected], pattern: solo },
          ],
        }
      : ending
        ? { ...p, bars: [...bars, bar(ending)] }
        : p;
    start(
      arranging
        ? compileSong(p, settings.strum)
        : tab
          ? compileRiff(phrase, p.bpm)
          : compile(project, settings.strum, shouldLoop),
      settings,
      shouldLoop,
      solo ? selected : 0,
      arranging ? p.song : undefined,
    );
  }
  function hear(symbol: Chord) {
    stop();
    setSample(symbol);
    start(
      compile({ ...p, song: undefined, bars: [bar(symbol)] }, sound.strum),
      sound,
      false,
      -1,
    );
  }
  function playSection(section: Section, first: number, settings = sound) {
    stop();
    setPart({ section, first });
    const song = {
      sections: [section],
      order: [{ id: section.id, sectionId: section.id }],
    };
    start(
      compileSong({ ...p, song }, settings.strum),
      settings,
      loop,
      first - 1,
      song,
    );
  }
  function start(
    sequence: NoteSequence,
    settings: Sound,
    shouldLoop: boolean,
    offset: number,
    arrangement?: Song,
  ) {
    clearTimeout(pending.current);
    warn("");
    countBeat(undefined);
    highlight(-1);
    mark(offset);
    audio.setMix(mix);
    audio
      .play(
        withCapo(sequence, p.capo),
        shouldLoop,
        volume,
        (tick, beat) => {
          if (tick < 0) {
            stop();
            return;
          }
          countBeat(beat);
          highlight(beat ? -1 : Math.floor(tick / (ticksPerBeat / 2)) % 8);
          mark(offset + Math.floor(tick / (p.meter[0] * ticksPerBeat)));
        },
        guitarOutput(settings, setFallback),
        offset < 0 ? undefined : practice,
        arrangement && pattern
          ? bandOutput(arrangement, pattern, p.bpm, p.capo)
          : undefined,
      )
      .catch(() => {
        stop();
        warn(
          "Audio could not start. Allow sound in your browser and press Play again.",
        );
      });
  }
  function change(next: Project, index = selected, edit = true) {
    stop();
    if (!next.song || next.song.band || next.id !== p.id)
      previewBand(undefined);
    previewRiff(undefined);
    hearOriginal(false);
    suggest(undefined);
    warn("");
    propose(undefined);
    replacing(false);
    if (edit) {
      history([...past, p]);
      redoStack([]);
    }
    select(Math.max(0, Math.min(index, next.bars.length - 1)));
    if (save) report("Saving…");
    set({ ...next, revision: Math.max(p.revision + 1, next.revision) });
  }
  function undo() {
    if (past.length) {
      history(past.slice(0, -1));
      redoStack([...future, p]);
      change(past.at(-1)!, selected, false);
    }
  }
  function redo() {
    if (future.length) {
      history([...past, p]);
      redoStack(future.slice(0, -1));
      change(future.at(-1)!, selected, false);
    }
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (dialog.current?.open) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      }
      if (e.key === "Escape") {
        stop();
        replacing(false);
      }
      if (e.code === "Space" && e.target === document.body && canPlay) {
        e.preventDefault();
        if (current < 0) play();
        else stop();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  function add(list: Chord[]) {
    if (n + list.length > 16) {
      warn("A progression can have at most 16 bars.");
      return;
    }
    change(
      { ...p, bars: [...bars, ...list.map((c) => bar(c))] },
      n + list.length - 1,
    );
  }
  function move(to: number) {
    const copy = bars.slice();
    copy.splice(to, 0, ...copy.splice(selected, 1));
    change({ ...p, bars: copy }, to);
  }
  function tempo(value: number) {
    if (
      Number.isInteger(value) &&
      value >= 40 &&
      value <= 200 &&
      value !== p.bpm
    )
      change({ ...p, bpm: value });
  }
  const focusPalette = () => palette.current?.focus();
  return (
    <>
      <header>
        <div className="wrap row">
          <strong>
            <AudioLines size={31} strokeWidth={3} />
            Riffy
          </strong>
          <i />
          <label className="title">
            <input
              aria-label="Project title"
              key={p.title}
              maxLength={100}
              defaultValue={p.title}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              onBlur={(e) => {
                const title = e.target.value.trim();
                e.target.value = title || p.title;
                if (title && title !== p.title) change({ ...p, title });
              }}
            />
            <Pencil size={15} />
          </label>
          <small className="saved">
            {status === "Saved locally" && <Check />}
            {status}
          </small>
          <div className="row files">
            <button
              className="projectButton"
              aria-label="Projects"
              title="Projects, backups and export"
              onClick={() => openTools("Projects")}
            >
              <FolderOpen />
              <span>Projects</span>
            </button>
            <button
              aria-label="Import"
              title="Import JSON into this project"
              onClick={() => upload.current?.click()}
            >
              <FileUp />
              <span>Import JSON</span>
            </button>
            <button
              aria-label="Export"
              title="Export project JSON without recordings"
              onClick={() => download(p)}
            >
              <Download />
              <span>Export JSON</span>
            </button>
          </div>
          <input
            type="file"
            hidden
            ref={upload}
            accept=".json"
            aria-label="Open backup"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              e.target.value = "";
              try {
                const loaded = restore(JSON.parse(await file.text()));
                change(loaded, 0);
                show(
                  loaded.song ? "Song" : loaded.riff ? "Riff tab" : "Chords",
                );
              } catch {
                warn(
                  "Invalid or unsupported Riffy backup. Your idea is unchanged.",
                );
              }
            }}
          />
        </div>
      </header>
      <main className="wrap">
        {starting && (
          <section className="launch">
            <Strings />
            <h1>What are you working on?</h1>
            <div className="startPaths">
              {(
                [
                  ["Chords", Piano, "Write a progression"],
                  ["Riff tab", Guitar, "Write a riff"],
                  ["Takes", Mic, "Record an idea"],
                  ["Song", ListMusic, "Build a song"],
                ] as const
              ).map(([label, Icon, title]) => (
                <button
                  key={label}
                  aria-label={label}
                  aria-description={title}
                  onClick={() =>
                    label === "Takes" ? openTools(label) : switchEditor(label)
                  }
                >
                  <Icon />
                  <b>{title}</b>
                  <small>
                    {label}
                    <ArrowRight />
                  </small>
                </button>
              ))}
            </div>
            <div className="row startExtras">
              <button onClick={tryExample}>
                Try an example <span aria-hidden="true">Em · C · G</span>
              </button>
              <button onClick={() => openTools("Clip library")}>
                <Library />
                Clip library
              </button>
              <button onClick={() => openTools("Player profile")}>
                <UserRound />
                Player profile
              </button>
            </div>
          </section>
        )}
        {status === "Unsaved" && (
          <p role="alert">
            Unsaved. Export a backup before leaving.{" "}
            <button onClick={() => download(p)}>Export JSON</button>
          </p>
        )}
        <section className="transport row">
          <button
            className="primary"
            disabled={!canPlay}
            onClick={() => play()}
          >
            <Play fill="currentColor" />
            Play
          </button>
          <button aria-label="Stop" title="Stop (Esc)" onClick={stop}>
            <Square fill="currentColor" />
          </button>
          <button
            aria-label="Loop"
            aria-pressed={loop}
            onClick={() => {
              repeat(!loop);
              if (!sample) audio.loop(!loop);
            }}
          >
            <Repeat2 />
            <span>Loop</span>
          </button>
          <i />
          <div className="row tempo">
            <button
              aria-label="Slower"
              disabled={p.bpm === 40}
              onClick={() => tempo(p.bpm - 1)}
            >
              <Minus />
            </button>
            <label>
              <input
                key={p.bpm}
                type="number"
                min="40"
                max="200"
                defaultValue={p.bpm}
                aria-label="Tempo"
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                }}
                onBlur={(e) => {
                  tempo(+e.target.value);
                  e.target.value = String(p.bpm);
                }}
              />{" "}
              BPM
            </label>
            <button
              aria-label="Faster"
              disabled={p.bpm === 200}
              onClick={() => tempo(p.bpm + 1)}
            >
              <Plus />
            </button>
          </div>
          <b className="meter">4/4</b>
          <small className="now">
            {sample
              ? `Hearing ${sample}`
              : count
                ? `Count-in · ${count}`
                : current < 0
                  ? "Stopped"
                  : `${comparing ? "Preview · " : ""}Bar ${current + 1}`}
          </small>
          <label className="row volume">
            <Volume2 />
            <input
              aria-label="Volume"
              type="range"
              value={volume}
              step=".01"
              max="1"
              onChange={(e) => {
                adjust(+e.target.value);
                audio.volume(+e.target.value);
              }}
            />
          </label>
        </section>
        {error && (
          <p role="alert">
            {error}
            <button aria-label="Dismiss" onClick={() => warn("")}>
              <X />
            </button>
          </p>
        )}
        {!starting && (
          <section className="sound" aria-label="Guitar sound">
            <div className="voices row" role="group" aria-label="Guitar">
              <Guitar />
              {(Object.keys(guitars) as Sound["guitar"][]).map((guitar) => (
                <button
                  key={guitar}
                  aria-pressed={sound.guitar === guitar}
                  onClick={() => updateSound({ ...sound, guitar })}
                >
                  {guitars[guitar]}
                </button>
              ))}
              <button
                className="mixToggle"
                aria-label="Sound controls"
                aria-expanded={mixOpen}
                aria-controls="sound-mix"
                onClick={() => toggleMix(!mixOpen)}
              >
                <SlidersHorizontal />
              </button>
            </div>
            <div className="mix row" id="sound-mix" data-open={mixOpen}>
              {(
                [
                  ["tone", "Tone", "Warm", "Bright"],
                  ["room", "Room", "Dry", "Spacious"],
                  ["strum", "Strum", "Tight", "Loose"],
                  ["drive", "Drive", "Clean", "Gritty"],
                  ["delay", "Delay", "Off", "Echo"],
                ] as const
              )
                .filter(([key]) => !tab || key !== "strum")
                .map(([key, label, low, high]) => (
                  <label key={key}>
                    <b>{label}</b>
                    <output>
                      {sound[key] ?? 0}
                      {key === "strum" ? " ms" : "%"}
                    </output>
                    <input
                      aria-label={label}
                      aria-valuetext={`${sound[key] ?? 0}${key === "strum" ? " milliseconds" : " percent"}, ${low} to ${high}`}
                      type="range"
                      min="0"
                      max="100"
                      value={sound[key] ?? 0}
                      onChange={(e) =>
                        updateSound({ ...sound, [key]: +e.target.value }, true)
                      }
                    />
                    <small>{low}</small>
                    <small>{high}</small>
                  </label>
                ))}
              <label className="capo">
                Capo
                <select
                  aria-label="Capo"
                  value={p.capo ?? 0}
                  onChange={(e) =>
                    change({ ...p, capo: Number(e.target.value) || undefined })
                  }
                >
                  {Array.from({ length: 13 }, (_, i) => (
                    <option key={i} value={i}>
                      {i || "Off"}
                    </option>
                  ))}
                </select>
              </label>
              <button
                aria-label="Reset sound"
                title="Reset sound"
                onClick={() => updateSound(defaults)}
              >
                <RotateCcw />
              </button>
            </div>
            {!!p.capo && (
              <small>
                Capo {p.capo} · Shapes, keys and tab are relative to the capo.
                Playback sounds {p.capo}{" "}
                {p.capo === 1 ? "semitone" : "semitones"} higher.
              </small>
            )}
            {fallback && current >= 0 && (
              <small role="status">
                Guitar samples unavailable. Using the synth. Press Play to
                retry.
              </small>
            )}
          </section>
        )}
        {!starting && (
          <div className="row workspaceTools">
            <div
              className="row mode workspaceMode"
              role="group"
              aria-label="Editor"
            >
              {["Chords", "Riff tab", "Song"].map((label) => (
                <button
                  key={label}
                  aria-pressed={mode === label}
                  onClick={() => {
                    if (mode !== label) switchEditor(label);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="row personalTools">
              {["Takes", "Clip library", "Player profile"].map((label) => (
                <button key={label} onClick={() => openTools(label)}>
                  {label === "Takes" ? (
                    <Mic />
                  ) : label === "Clip library" ? (
                    <Library />
                  ) : (
                    <UserRound />
                  )}
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
        {!arranging && canPlay && !preview && !alternative && !variation && (
          <SongCopy
            key={mode}
            project={p}
            clip={tab ? { kind: "riff", riff } : { kind: "chords", bars }}
            copy={copyToSong}
          >
            {(tab || !full) && (
              <button
                onClick={() =>
                  document
                    .querySelector<HTMLElement>(
                      tab ? ".riff .riffCompare" : ".teacher button",
                    )
                    ?.focus()
                }
              >
                <GitCompareArrows />
                {tab ? "Riff variations" : "Explore endings"}
              </button>
            )}
          </SongCopy>
        )}
        {!!takes.unsaved.length && (
          <p role="alert">
            Unsaved recordings or edits. Open Takes to retry or download before
            reloading.
          </p>
        )}
        {(libraryError || playerError) && (
          <p role="alert">
            {libraryError && "Clip library: changes won’t be saved. "}
            {playerError &&
              "Player profile and lessons: changes won’t be saved."}
          </p>
        )}
        <dialog
          className="personal"
          ref={dialog}
          aria-label={panel}
          onCancel={(e) => {
            if (recording) e.preventDefault();
          }}
          onClose={() => {
            stop();
            openPanel(undefined);
          }}
        >
          <div className="row panelTitle">
            <h2>{panel}</h2>
            <button
              disabled={recording}
              aria-label="Close"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </div>
          {panel === "Projects" && (
            <ProjectPanel
              workspace={workspace}
              project={p}
              takes={takes.items}
              blocked={
                !workspace ||
                status === "Unsaved" ||
                status === "Saving…" ||
                !!takes.pending ||
                !!takes.unsaved.length
              }
              rename={(title) => change({ ...p, title })}
              copyTake={takes.save}
              sound={sound}
              mix={mix}
              mode={mode}
              lock={lock}
            />
          )}
          {panel === "Takes" && (
            <TakesPanel
              project={p}
              backing={
                p.song
                  ? (ctx) =>
                      renderMix(
                        ctx,
                        withCapo(compileSong(p, sound.strum), p.capo),
                        sound,
                        mix,
                        p.song,
                        p.capo,
                      )
                  : undefined
              }
              takes={takes}
              initial={takeId}
              lock={lock}
              copy={copyToSong}
              apply={(riff) => {
                change({ ...p, riff });
                show("Riff tab");
                dialog.current?.close();
              }}
            />
          )}
          {panel === "Clip library" && (
            <ClipLibrary
              project={p}
              mode={mode}
              ideas={ideas}
              update={setIdeas}
              playing={playingIdea}
              preview={({ clip, bpm }) => {
                stop();
                if (playingIdea === clip.id) return;
                listenTo(clip.id);
                start(
                  clip.kind === "riff"
                    ? compileRiff(clip.riff, bpm)
                    : compile(
                        {
                          ...p,
                          song: undefined,
                          bars: clip.bars.slice(0, 2),
                          bpm,
                        },
                        sound.strum,
                      ),
                  sound,
                  false,
                  -1,
                );
              }}
              copy={({ clip, name }) => copyToSong(clip, name)}
            />
          )}
          {panel === "Player profile" && (
            <Profile player={player} update={setPlayer} />
          )}
          {error && <p role="alert">{error}</p>}
          {(panel === "Clip library"
            ? libraryError
            : panel === "Player profile" && playerError) && (
            <p role="alert">
              Storage unavailable. Changes only last until you reload.
            </p>
          )}
        </dialog>
        {arranging && (
          <SongPanel
            key={added}
            initialSelection={added}
            project={p}
            recordings={(section) =>
              takes.items
                .filter((t) => t.sectionId === section.id)
                .map((t) => (
                  <button key={t.id} onClick={() => openTools("Takes", t.id)}>
                    <Mic />
                    {t.name}
                  </button>
                ))
            }
            band={
              p.song && (
                <BandPanel
                  pattern={pattern}
                  draft={!!draft}
                  slot={current < 0 ? -1 : slot}
                  mix={mix}
                  adjust={(value) => {
                    setMix(value);
                    audio.setMix(value);
                  }}
                  preview={(value) => {
                    stop();
                    previewBand(value);
                  }}
                  save={(band) => change({ ...p, song: { ...p.song!, band } })}
                  play={(withBand) => {
                    if (withBand) play();
                    else {
                      stop();
                      start(compileSong(p, sound.strum), sound, loop, 0);
                    }
                  }}
                  stop={stop}
                />
              )
            }
            hear={hear}
            playSection={playSection}
            slot={slot}
            current={count ? -1 : current}
            edit={(song) => change({ ...p, song })}
            undo={past.length ? undo : undefined}
            redo={future.length ? redo : undefined}
            practice={practice}
            configure={(value) => {
              stop();
              configure(value);
            }}
          />
        )}
        {tab && (
          <RiffPanel
            riff={riff}
            alternative={alternative}
            original={original}
            step={current < 0 || slot < 0 ? -1 : current * 8 + slot}
            edit={(value) => change({ ...p, riff: value })}
            listen={(value) => {
              if (value !== riff) previewRiff(value);
              hearOriginal(value === riff);
              play(undefined, sound, true, undefined, value);
            }}
            reject={() => {
              stop();
              previewRiff(undefined);
              hearOriginal(false);
            }}
            undo={past.length ? undo : undefined}
            redo={future.length ? redo : undefined}
            practice={practice}
            configure={(value) => {
              stop();
              configure(value);
            }}
          />
        )}
        <div className="layout" hidden={mode !== "Chords"}>
          <div className="editor">
            {!starting && (
              <section>
                <div className="row heading">
                  <h2>Progression</h2>
                  <small>{n} / 16 bars</small>
                  <div className="row tools">
                    <button
                      title="Undo"
                      aria-label="Undo"
                      disabled={!past.length}
                      onClick={undo}
                    >
                      <Undo2 />
                    </button>
                    <button
                      title="Redo"
                      aria-label="Redo"
                      disabled={!future.length}
                      onClick={redo}
                    >
                      <Redo2 />
                    </button>
                    <i />
                    <button
                      disabled={!n}
                      onClick={() => change({ ...p, bars: [] })}
                    >
                      Clear
                    </button>
                  </div>
                </div>
                {!n ? (
                  <div className="empty">
                    <Strings />
                    <h1>Start a progression</h1>
                    <p>Pick chords below or start with Em, C and G.</p>
                    <button onClick={tryExample}>
                      Try an example <ArrowRight />
                    </button>
                  </div>
                ) : (
                  <div className="bars">
                    {bars.map((b, i) => (
                      <button
                        key={b.id}
                        className="bar"
                        data-chord={b.symbol}
                        aria-label={`Bar ${i + 1}: ${b.symbol}`}
                        aria-pressed={selected === i}
                        aria-current={current === i}
                        onClick={() => {
                          if (audition || variation) stop();
                          suggest(undefined);
                          select(i);
                          replacing(false);
                        }}
                      >
                        <small>{String(i + 1).padStart(2, "0")}</small>
                        {current === i && <AudioLines />}
                        <b>{b.symbol}</b>
                        <Diagram symbol={b.symbol} />
                      </button>
                    ))}
                    {preview ? (
                      <button
                        className="more bar"
                        aria-current={current === n}
                        onClick={() => play(preview)}
                      >
                        <small>Preview</small>
                        {current === n && <AudioLines />}
                        <b>{preview}</b>
                        <Diagram symbol={preview} />
                      </button>
                    ) : (
                      n % 4 !== 0 && (
                        <button
                          className="more"
                          onClick={() => {
                            replacing(false);
                            focusPalette();
                          }}
                        >
                          <Plus />
                          Add bar
                        </button>
                      )
                    )}
                  </div>
                )}
              </section>
            )}
            <section className="chordPicker">
              <div className="row heading">
                <h2>Chord palette</h2>
                {n > 0 && (
                  <div className="row mode">
                    <button
                      aria-pressed={!replace}
                      onClick={() => replacing(false)}
                    >
                      Add
                    </button>
                    <button
                      aria-pressed={replace}
                      onClick={() => replacing(true)}
                    >
                      Replace bar {selected + 1}
                    </button>
                  </div>
                )}
              </div>
              <div className="palette">
                {openChords.map((c, i) => (
                  <button
                    key={c}
                    ref={i === 0 ? palette : null}
                    data-chord={c}
                    disabled={full && !replace}
                    onClick={() =>
                      replace
                        ? change({
                            ...p,
                            bars: bars.map((b, j) =>
                              j === selected ? { ...b, ...bar(c, b.id) } : b,
                            ),
                          })
                        : add([c])
                    }
                  >
                    {c}
                  </button>
                ))}
              </div>
              <p>
                Type any root to explore all 108 chords and hear their shapes.
              </p>
              <ChordEntry
                key={`${p.id}-${replace}`}
                hear={hear}
                remaining={replace ? 1 : 16 - n}
                action={replace ? "Replace" : "Add chords"}
                submit={(list) =>
                  replace
                    ? change({
                        ...p,
                        bars: bars.map((b, j) =>
                          j === selected ? { ...b, ...bar(list[0], b.id) } : b,
                        ),
                      })
                    : add(list)
                }
              />
            </section>
            {n > 0 && (
              <GroovePanel
                bar={bars[selected]}
                index={selected}
                multiple={n > 1}
                slot={current === selected ? slot : -1}
                practice={practice}
                configure={(value) => {
                  stop();
                  configure(value);
                }}
                variation={variation}
                audition={audition}
                listen={(value) => {
                  if (value !== "original") suggest(value);
                  play(undefined, sound, true, value);
                }}
                reject={() => {
                  stop();
                  suggest(undefined);
                }}
                edit={(pattern, all) =>
                  change({
                    ...p,
                    bars: bars.map((b, i) =>
                      all || i === selected ? { ...b, pattern } : b,
                    ),
                  })
                }
              />
            )}
            {!!n && (
              <Teacher
                key={`${p.revision}-${player.level}-${player.openOnly}`}
                player={player}
                record={(entry) =>
                  setPlayer((old) => ({
                    ...old,
                    lessons: [entry, ...old.lessons],
                  }))
                }
                project={p}
                preview={teacherPreview ? preview : undefined}
                audition={(c) => {
                  fromTeacher(true);
                  propose(c);
                  play(c);
                }}
                original={() => play()}
                apply={(c) => add([c])}
                reject={() => {
                  stop();
                  propose(undefined);
                }}
              />
            )}
          </div>
          <aside>
            <section className="inspector">
              <div className="row">
                <h2>Chord shape</h2>
                <small>{n ? `Bar ${selected + 1}` : "Example"}</small>
              </div>
              <div className="shape" data-chord={symbol}>
                <b>{symbol}</b>
                <Diagram symbol={symbol} />
                <div className="numbers">
                  {frets(symbol).map((f, i) => (
                    <span key={i}>{f ?? "×"}</span>
                  ))}
                </div>
              </div>
              <p>Low E → High E</p>
              <small>× muted &nbsp; · &nbsp; 0 open</small>
              {n > 0 && (
                <div className="row actions">
                  {(
                    [
                      [
                        "Move left",
                        <ChevronLeft />,
                        () => move(selected - 1),
                        !selected,
                      ],
                      [
                        "Move right",
                        <ChevronRight />,
                        () => move(selected + 1),
                        selected === n - 1,
                      ],
                      [
                        "Duplicate",
                        <Copy />,
                        () => {
                          const copy = bars.slice();
                          copy.splice(selected + 1, 0, {
                            ...bars[selected],
                            ...bar(symbol),
                          });
                          change({ ...p, bars: copy }, selected + 1);
                        },
                        full,
                      ],
                      [
                        "Remove",
                        <Trash2 />,
                        () =>
                          change({
                            ...p,
                            bars: bars.filter((_, i) => i !== selected),
                          }),
                        false,
                      ],
                    ] as const
                  ).map(([name, icon, fn, disabled]) => (
                    <button
                      key={name}
                      title={name}
                      aria-label={name}
                      disabled={disabled}
                      onClick={fn}
                    >
                      {icon}
                    </button>
                  ))}
                </div>
              )}
            </section>
            <section>
              <h2>Possible keys</h2>
              {candidates.length > 0 && (
                <div className="keys">
                  {candidates.map((k) => (
                    <span key={k}>{k}</span>
                  ))}
                </div>
              )}
              <p>
                {!n
                  ? "Add chords to see which keys fit."
                  : candidates.length
                    ? "These keys share your chord tones. Listen for which chord feels like home."
                    : "No major or natural minor key fits every note. Trust your ear."}
              </p>
            </section>
          </aside>
        </div>
        <section className="compare" hidden={mode !== "Chords" || !n}>
          <div className="row">
            <GitCompareArrows />
            <h2>Compare endings</h2>
          </div>
          <p>
            {full
              ? "Remove a bar to try an ending."
              : !n
                ? "Add a chord to start comparing endings."
                : "Choose a last chord to hear the loop return to bar one."}
          </p>
          <div className="row choices">
            {openChords.map((c) => (
              <button
                disabled={!n || full}
                key={c}
                aria-label={`Preview ${c}`}
                aria-pressed={preview === c}
                onClick={() => {
                  fromTeacher(false);
                  propose(c);
                  play(c);
                }}
              >
                {c}
              </button>
            ))}
          </div>
          {preview && !teacherPreview && (
            <div className="row decision">
              <button onClick={() => play()}>Play original</button>
              <button onClick={() => play(preview)}>Play with {preview}</button>
              <button className="primary" onClick={() => add([preview])}>
                Apply {preview}
              </button>
              <button
                onClick={() => {
                  stop();
                  propose(undefined);
                }}
              >
                Reject
              </button>
            </div>
          )}
        </section>
        <footer>
          <a href="/guitar-credits.txt" target="_blank" rel="noreferrer">
            Guitar samples: FluidR3 by Frank Wen · CC BY 3.0 US
          </a>
        </footer>
      </main>
    </>
  );
}
