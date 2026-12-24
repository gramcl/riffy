import { useEffect, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Copy,
  Download,
  FileUp,
  FolderOpen,
  Mic,
  Plus,
} from "lucide-react";
import { bundle, unpack, type Projects, type Session } from "./projects";
import { compile, fresh, restore, type Project } from "./music";
import type { Take } from "./takes";
import type { Sound } from "./guitar";
import type { Mix } from "./audio";
import { compileSong } from "./song";
import { compileRiff } from "./riff";
import { withCapo } from "./capo";
import { midi, renderMix, wav, textSheet } from "./exports";

export type Workspace = { manager: Projects; session: Session };

export function downloadFile(filename: string, file: Blob) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

export function ProjectPanel({
  workspace,
  project,
  takes,
  blocked,
  rename,
  copyTake,
  sound,
  mix,
  mode,
  lock,
}: {
  workspace?: Workspace;
  project: Project;
  takes: Take[];
  blocked: boolean;
  rename: (title: string) => void;
  copyTake: (take: Take) => Promise<void>;
  sound: Sound;
  mix: Mix;
  mode: string;
  lock: (value: boolean) => void;
}) {
  const manager = workspace?.manager;
  const [entries, setEntries] = useState<Awaited<ReturnType<Projects["list"]>>>(
    [],
  );
  const [view, show] = useState("Recent");
  const [title, setTitle] = useState(project.title);
  const [name, setName] = useState("");
  const [error, warn] = useState("");
  const [busy, working] = useState(false);
  const [source, select] = useState<{ key: string; takes: Take[] }>();
  const file = useRef<HTMLInputElement>(null);
  const parts = [
    project.song && "Song",
    project.bars.length && "Chords",
    project.riff?.notes.length && "Riff tab",
  ].filter(Boolean) as string[];
  const [part, choose] = useState(parts.includes(mode) ? mode : parts[0]);
  useEffect(() => {
    let active = true;
    manager?.list().then(
      (items) => {
        if (active) setEntries(items);
      },
      () => warn("Could not list projects."),
    );
    return () => {
      active = false;
    };
  }, [manager]);
  async function run(action: () => Promise<void>) {
    working(true);
    lock(true);
    warn("");
    try {
      await action();
    } catch (e) {
      warn(
        e instanceof DOMException && e.name === "QuotaExceededError"
          ? "Not enough browser storage. Back up your work before freeing space."
          : "Could not complete this action. Check the file and available storage. Your current project is unchanged.",
      );
    } finally {
      working(false);
      lock(false);
    }
  }
  async function exportPart(format: "mid" | "wav") {
    const song = part === "Song" ? project.song : undefined;
    const sequence = withCapo(
      song
        ? compileSong(project, sound.strum)
        : part === "Chords"
          ? compile(project, sound.strum)
          : compileRiff(project.riff!, project.bpm),
      project.capo,
    );
    const data =
      format === "mid"
        ? midi(sequence, song, project.capo)
        : wav(
            await renderMix(
              new OfflineAudioContext(2, 1, 24000),
              sequence,
              sound,
              mix,
              song,
              project.capo,
            ),
          );
    downloadFile(`${project.title} - ${part}.${format}`, data);
  }
  const archived = view === "Archived";
  const others = entries.filter(
    (e) => e.key !== workspace?.session.key && e.archived === archived,
  );
  return (
    <fieldset className="projects" disabled={busy}>
      <div className="row mode">
        {["Recent", "Archived", "Backup & export"].map((label) => (
          <button
            key={label}
            aria-pressed={view === label}
            onClick={() => {
              show(label);
              warn("");
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {busy && <p role="status">Working…</p>}
      {error && <p role="alert">{error}</p>}
      {blocked && (
        <p role="status">
          Finish saving before switching projects. You can still download a
          complete backup.
        </p>
      )}
      {view === "Backup & export" ? (
        <>
          <div className="projectHero">
            <b>{project.title}</b>
            <p>
              Includes the score, saved band and {takes.length}{" "}
              {takes.length === 1 ? "recording" : "recordings"} with trims and
              section links. Your clip library and lessons stay on this device.
            </p>
            <button
              className="primary"
              onClick={() =>
                run(async () =>
                  downloadFile(
                    project.title + ".riffy",
                    await bundle(project, takes),
                  ),
                )
              }
            >
              <Download />
              Download full backup
            </button>
          </div>
          <button disabled={blocked} onClick={() => file.current?.click()}>
            <FileUp />
            Restore as new project
          </button>
          <input
            ref={file}
            hidden
            aria-label="Restore project file"
            type="file"
            accept=".riffy,.json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f || !manager) return;
              void run(async () => {
                if (f.name.toLowerCase().endsWith(".json"))
                  await manager.create(restore(JSON.parse(await f.text())));
                else {
                  const restored = await unpack(f);
                  await manager.create(restored.project, restored.takes);
                }
              });
            }}
          />
          <p>
            Open a .riffy backup or a score-only JSON file alongside your other
            projects.
          </p>
          <h3>Share your music</h3>
          {parts.length ? (
            <>
              <label>
                Export from{" "}
                <select value={part} onChange={(e) => choose(e.target.value)}>
                  {parts.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
              <div className="row exportButtons">
                <button onClick={() => run(() => exportPart("wav"))}>
                  <Download />
                  WAV audio
                </button>
                <button onClick={() => run(() => exportPart("mid"))}>
                  <Download />
                  MIDI notes
                </button>
                <button
                  onClick={() =>
                    downloadFile(
                      `${project.title} - ${part}.txt`,
                      textSheet(project, part),
                    )
                  }
                >
                  <Download />
                  Text sheet
                </button>
              </div>
              <p>
                WAV uses your guitar sound and mix. MIDI uses separate notes for
                pitch changes. Choose Text sheet for fingerings. Exports omit
                microphone audio and unaccepted previews.
              </p>
            </>
          ) : (
            <p>Write a progression, riff or song to export audio and MIDI.</p>
          )}
        </>
      ) : (
        <>
          {!archived && (
            <>
              <div className="projectHero">
                <small>
                  Current project · {project.bpm} BPM · {takes.length}{" "}
                  {takes.length === 1 ? "take" : "takes"}
                </small>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (title.trim()) rename(title.trim());
                  }}
                >
                  <input
                    aria-label="Project name"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={100}
                  />
                  <button
                    disabled={!title.trim() || title.trim() === project.title}
                  >
                    Rename
                  </button>
                </form>
                <button
                  disabled={blocked}
                  onClick={() =>
                    run(() =>
                      manager!.create(
                        {
                          ...project,
                          title: project.title.slice(0, 95) + " copy",
                        },
                        takes,
                      ),
                    )
                  }
                >
                  <Copy />
                  Duplicate with takes
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!blocked && name.trim())
                    void run(() =>
                      manager!.create({ ...fresh(), title: name.trim() }),
                    );
                }}
              >
                <input
                  aria-label="New project name"
                  placeholder="New project name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={100}
                />
                <button className="primary" disabled={blocked || !name.trim()}>
                  <Plus />
                  Create
                </button>
              </form>
              <h3>Other projects</h3>
            </>
          )}
          {!others.length && (
            <p>
              {archived
                ? "No archived projects. Archiving keeps the music and takes on this device."
                : "Create a project to start another song. Switch back here whenever you like."}
            </p>
          )}
          {others.map(({ score, key, updated }) => (
            <article key={key} aria-label={score.title}>
              <b>{score.title}</b>
              <small>
                {score.bpm} BPM · {new Date(updated).toLocaleDateString()}
              </small>
              <div className="row">
                {!archived && (
                  <button
                    disabled={blocked}
                    onClick={() => run(() => manager!.open(key))}
                  >
                    <FolderOpen />
                    Open
                  </button>
                )}
                <button
                  onClick={() =>
                    run(async () =>
                      select(
                        source?.key === key
                          ? undefined
                          : { key, takes: await manager!.recordings(key) },
                      ),
                    )
                  }
                >
                  <Mic />
                  Takes
                </button>
                <button
                  onClick={() =>
                    run(async () => {
                      await manager!.archive(key, !archived);
                      setEntries(await manager!.list());
                    })
                  }
                >
                  {archived ? (
                    <>
                      <ArchiveRestore />
                      Unarchive
                    </>
                  ) : (
                    <>
                      <Archive />
                      Archive
                    </>
                  )}
                </button>
              </div>
              {source?.key === key &&
                (!source.takes.length ? (
                  <p>No recordings yet.</p>
                ) : (
                  source.takes.map((t) => (
                    <button
                      key={t.id}
                      disabled={blocked}
                      onClick={() =>
                        run(async () => {
                          await copyTake({
                            ...t,
                            id: crypto.randomUUID(),
                            sectionId: undefined,
                            songStart: undefined,
                            syncMs: undefined,
                          });
                          select(undefined);
                        })
                      }
                    >
                      Copy {t.name} to current project
                    </button>
                  ))
                ))}
            </article>
          ))}
        </>
      )}
    </fieldset>
  );
}
