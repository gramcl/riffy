import { useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Play,
  Guitar,
  Piano,
  GripVertical,
  Link2,
  Printer,
  Redo2,
  Undo2,
  Unlink,
  Plus,
  Trash2,
} from "lucide-react";
import type { Practice } from "./audio";
import {
  bar,
  barTicks,
  type Chord,
  clipTicks,
  intensities,
  maxSongBars,
  type Clip,
  type Project,
  type Section,
  type Song,
} from "./music";
import {
  detach,
  exampleSong,
  independent,
  occurrence,
  placed,
  section,
  snapshot,
  timeline,
} from "./song";
import { emptyRiff, type Riff } from "./riff";
import { RiffPanel } from "./RiffPanel";
import { SongChords, WriteChords } from "./SongChords";

const presets = [
  "Intro",
  "Verse",
  "Pre-chorus",
  "Chorus",
  "Bridge",
  "Solo",
  "Outro",
];

type Sketch = Parameters<typeof snapshot>[0];
export type CopyToSong = (clip: Sketch, name: string) => void;

export function SongCopy({
  project,
  clip,
  copy,
  children,
}: {
  project: Project;
  clip: Sketch;
  copy: CopyToSong;
  children?: React.ReactNode;
}) {
  const [name, choose] = useState("Verse");
  const [open, setOpen] = useState(false);
  const bars =
    clip.kind === "chords"
      ? clip.bars.length
      : clip.riff.lengthTicks / barTicks;
  const used = project.song ? (timeline(project.song).at(-1)?.last ?? 0) : 0;
  const fits = used + bars <= maxSongBars;
  return (
    <div className="songCopy">
      {children}
      <button aria-expanded={open} onClick={() => setOpen(!open)}>
        <Plus />
        Add to song
      </button>
      {open && (
        <div className="copyOptions">
          {fits ? (
            <>
              <p>
                Copy {clip.kind === "chords" ? "these chords" : "this riff"}{" "}
                into {used ? "a new section at the end" : "your first section"}.
                You can edit the copy separately.
              </p>
              <div className="row">
                <label>
                  New section
                  <select value={name} onChange={(e) => choose(e.target.value)}>
                    {presets.map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                  </select>
                </label>
                <button className="primary" onClick={() => copy(clip, name)}>
                  Add {name} · {bars} {bars === 1 ? "bar" : "bars"}
                </button>
              </div>
            </>
          ) : (
            <p role="alert">
              This needs {bars} bars. Your song has room for{" "}
              {maxSongBars - used}. Shorten it first.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function tab(riff: Riff, offset: number) {
  return ["e", "B", "G", "D", "A", riff.tuning === "Drop D" ? "D" : "E"]
    .map((name, row) => {
      const cells = Array<string>(8).fill("---");
      for (const n of riff.notes) {
        const i = n.step - offset;
        if (n.string !== 5 - row || i < 0 || i >= 8) continue;
        cells[i] = `${n.accent ? ">" : ""}${n.fret}${n.palm ? "m" : ""}`.padEnd(
          3,
          "-",
        );
        cells.fill("~~~", i + 1, i + n.length);
      }
      return `${name}|${cells.map((c) => c.padEnd(4)).join("")}|`;
    })
    .join("\n");
}
function Sheet({
  project,
  rows,
}: {
  project: Project;
  rows: ReturnType<typeof timeline>;
}) {
  return (
    <div className="songSheet">
      <h1>{project.title}</h1>
      <p>
        {project.bpm} BPM · 4/4 · Standard tuning unless marked · Each tab
        column is an eighth. ~ hold, &gt; accent, m palm mute.
      </p>
      {rows.map(({ id, section, index, first, last }) => {
        const previous = rows.find((r) => r.section.id === section.id)!;
        const clips = placed(section);
        return (
          <article key={id}>
            <h2>
              {index + 1}. {section.name} · Bars {first}–{last} ·{" "}
              {section.intensity}
              {previous.index !== index && ` · Repeat of ${previous.index + 1}`}
            </h2>
            {section.notes && <p>{section.notes}</p>}
            <div className="sheetBars">
              {Array.from({ length: last - first + 1 }, (_, i) => {
                const item = clips.find(
                  (p) =>
                    p.startTick <= i * barTicks &&
                    i * barTicks < p.startTick + clipTicks(p.clip),
                );
                const pos = i - (item?.startTick ?? 0) / barTicks;
                const b =
                  item?.clip.kind === "chords"
                    ? item.clip.bars[pos]
                    : undefined;
                return (
                  <div key={i}>
                    <small>{first + i}</small>{" "}
                    {b ? (
                      <>
                        <b>{b.symbol}</b>
                        {b.pattern && (
                          <div>
                            {b.pattern
                              .map(
                                (x) =>
                                  (x.accent ? ">" : "") +
                                  {
                                    Down: "↓",
                                    Up: "↑",
                                    Mute: "×",
                                    Rest: "·",
                                    Sustain: "–",
                                  }[x.stroke],
                              )
                              .join(" ")}
                          </div>
                        )}
                      </>
                    ) : item?.clip.kind === "riff" ? (
                      <>
                        {item.clip.riff.tuning}
                        <pre>{tab(item.clip.riff, pos * 8)}</pre>
                      </>
                    ) : (
                      "Rest"
                    )}
                  </div>
                );
              })}
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function SongPanel({
  project,
  band,
  recordings,
  initialSelection,
  hear,
  playSection,
  slot,
  current,
  edit,
  undo,
  redo,
  practice,
  configure,
}: {
  project: Project;
  band: React.ReactNode;
  recordings: (section: Section) => React.ReactNode;
  initialSelection: string;
  hear: (symbol: Chord) => void;
  playSection: (s: Section, first: number) => void;
  slot: number;
  current: number;
  edit: (song?: Song) => void;
  undo?: () => void;
  redo?: () => void;
  practice: Practice;
  configure: (p: Practice) => void;
}) {
  const song = project.song ?? { sections: [], order: [] };
  const rows = timeline(song);
  const total = rows.at(-1)?.last ?? 0;
  const [selection, select] = useState(initialSelection);
  const [writing, write] = useState<"new" | "append">();
  const [preset, choose] = useState("Verse");
  const editor = useRef<HTMLElement>(null);
  const nextSection = useRef<HTMLHeadingElement>(null);
  function revealEditor() {
    requestAnimationFrame(() => {
      const top = editor.current?.getBoundingClientRect().top;
      if (top !== undefined && (top < 100 || top > window.innerHeight - 180))
        editor.current?.scrollIntoView({ block: "start" });
    });
  }
  const active = rows.find((r) => r.id === selection) ?? rows[0];
  const s = active?.section;
  const linked = rows.filter((r) => r.section === s);
  const [drag, dragTo] = useState<number>();
  const [warning, warn] = useState("");
  function save(next: Song, index: number) {
    if ((timeline(next).at(-1)?.last ?? 0) > maxSongBars) {
      warn(
        `Songs can have up to ${maxSongBars} bars. Shorten a section first.`,
      );
      requestAnimationFrame(() =>
        document
          .querySelector(".song [role=alert]")
          ?.scrollIntoView({ block: "center" }),
      );
      return;
    }
    warn("");
    write(undefined);
    select(next.order[index]?.id ?? "");
    if (next.order.length > rows.length) revealEditor();
    edit(next.order.length ? next : undefined);
  }
  function update(patch: Partial<Section>) {
    save(
      {
        ...song,
        sections: song.sections.map((x) => (x === s ? { ...s, ...patch } : x)),
      },
      active.index,
    );
  }
  function move(from: number, to: number) {
    if (from === to) return;
    const order = song.order.slice();
    order.splice(to, 0, ...order.splice(from, 1));
    save({ ...song, order }, to);
  }
  function remove() {
    const order = song.order.filter((o) => o.id !== active.id);
    save(
      {
        ...song,
        order,
        sections: song.sections.filter((x) => x !== s || linked.length > 1),
      },
      Math.min(active.index, order.length - 1),
    );
  }
  function insert(next: Section) {
    save(
      {
        ...song,
        sections: [...song.sections, next],
        order: [...song.order, occurrence(next)],
      },
      rows.length,
    );
  }
  function add(clip: Clip, append: boolean) {
    if (append) {
      update({
        clips: [...s.clips, clip],
        placements: [
          ...s.placements,
          { clipId: clip.id, startTick: s.lengthTicks, trackId: "guitar" },
        ],
        lengthTicks: s.lengthTicks + clipTicks(clip),
      });
      requestAnimationFrame(() =>
        editor.current
          ?.querySelectorAll(".songClip")
          [s.placements.length]?.scrollIntoView({ block: "start" }),
      );
    } else {
      insert(section(preset, clip));
    }
  }
  function create(append = false) {
    const kind = append ? "append" : "new";
    return (
      <div className="compose">
        {!append && (
          <label>
            Section preset{" "}
            <select value={preset} onChange={(e) => choose(e.target.value)}>
              {presets.map((name) => (
                <option key={name}>{name}</option>
              ))}
            </select>
          </label>
        )}
        {writing === kind ? (
          <>
            <WriteChords
              hear={hear}
              write={(list) =>
                add(
                  {
                    kind: "chords",
                    id: crypto.randomUUID(),
                    bars: list.map((c) => bar(c)),
                  },
                  append,
                )
              }
            />
            <button onClick={() => write(undefined)}>Cancel</button>
          </>
        ) : (
          <div className="row composeActions">
            <button className="primary" onClick={() => write(kind)}>
              <Piano />
              {append ? "Write more chords" : "Write a chord progression"}
            </button>
            <button
              onClick={() =>
                add(snapshot({ kind: "riff", riff: emptyRiff }), append)
              }
            >
              <Guitar />
              {append ? "Write a new riff" : "Write a guitar riff"}
            </button>
          </div>
        )}
        {(project.bars.length > 0 || !!project.riff?.notes.length) && (
          <>
            <p>
              {append ? "Append an existing idea" : "Add an existing idea"} ·
              copies from Chords or Riff tab
            </p>
            {sources(append)}
          </>
        )}
      </div>
    );
  }
  function sources(append: boolean) {
    return (
      <div className="row sources">
        {!!project.bars.length && (
          <button
            onClick={() =>
              add(snapshot({ kind: "chords", bars: project.bars }), append)
            }
          >
            <Plus />
            {append ? "Append" : "Add"} chords ({project.bars.length})
          </button>
        )}
        {!!project.riff?.notes.length && (
          <button
            onClick={() =>
              add(snapshot({ kind: "riff", riff: project.riff! }), append)
            }
          >
            <Plus />
            {append ? "Append" : "Add"} riff
          </button>
        )}
      </div>
    );
  }
  function inspector() {
    const parts = placed(s);
    const tail = parts.at(-1)!;
    const end = tail.startTick + clipTicks(tail.clip);
    return (
      <section
        className="sectionEdit"
        ref={editor}
        key={active.id}
        aria-label="Section editor"
      >
        <div className="row">
          <h2>Section {active.index + 1}</h2>
          <button
            className="primary"
            onClick={() => playSection(s, active.first)}
          >
            <Play />
            Play section
          </button>
          <button aria-label="Remove occurrence" onClick={remove}>
            <Trash2 />
          </button>
          {recordings(s)}
        </div>
        <div className="linkNotice">
          {linked.length > 1 ? (
            <>
              <span>
                <Link2 /> Edits affect positions{" "}
                {linked.map((r) => r.index + 1).join(", ")}
              </span>
              <button
                onClick={() => save(detach(song, active.index), active.index)}
              >
                <Unlink />
                Make independent
              </button>
            </>
          ) : (
            `Edits affect position ${active.index + 1} only.`
          )}
        </div>
        <div className="row sectionFields">
          <label>
            Section name
            <input
              key={s.name}
              list="sectionPresets"
              maxLength={50}
              defaultValue={s.name}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.currentTarget.blur();
              }}
              onBlur={(e) => {
                const name = e.target.value.trim();
                if (name && name !== s.name) update({ name });
                else e.target.value = s.name;
              }}
            />
            <datalist id="sectionPresets">
              {presets.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </label>
          <label>
            Intensity
            <select
              value={s.intensity}
              onChange={(e) =>
                update({ intensity: e.target.value as Section["intensity"] })
              }
            >
              {intensities.map((i) => (
                <option key={i}>{i}</option>
              ))}
            </select>
          </label>
        </div>
        {parts.map(({ clip, startTick }, i) => {
          const first = active.first + startTick / barTicks;
          return (
            <div className="songClip" key={clip.id + ":" + i}>
              <b>
                {clip.kind === "riff" ? `Riff · ${clip.riff.tuning}` : "Chords"}{" "}
                · Bars {first}–{first + clipTicks(clip) / barTicks - 1}
              </b>
              {clip.kind === "chords" ? (
                <SongChords
                  bars={clip.bars}
                  first={first}
                  current={current}
                  slot={slot}
                  hear={hear}
                  edit={(bars) => {
                    const delta = (bars.length - clip.bars.length) * barTicks;
                    let shift = 0;
                    const placements = s.placements.map((p) => {
                      const startTick = p.startTick + shift;
                      if (p.clipId === clip.id) shift += delta;
                      return { ...p, startTick };
                    });
                    update({
                      clips: s.clips.map((c) =>
                        c === clip ? { ...clip, bars } : c,
                      ),
                      placements,
                      lengthTicks: s.lengthTicks + shift,
                    });
                  }}
                />
              ) : (
                <>
                  <RiffPanel
                    firstBar={first}
                    riff={clip.riff}
                    step={slot < 0 ? -1 : (current - first + 1) * 8 + slot}
                    edit={(riff) =>
                      update({
                        clips: s.clips.map((c) =>
                          c === clip ? { ...clip, riff } : c,
                        ),
                      })
                    }
                  />
                  {!!project.riff?.notes.length && (
                    <button
                      onClick={() =>
                        update({
                          clips: s.clips.map((c) =>
                            c === clip ? { ...clip, riff: project.riff! } : c,
                          ),
                        })
                      }
                    >
                      Replace with current riff
                    </button>
                  )}
                </>
              )}
              {parts.length > 1 && (
                <button
                  onClick={() => {
                    const placements = s.placements
                      .filter((_, j) => i !== j)
                      .map((p) =>
                        p.startTick > startTick
                          ? { ...p, startTick: p.startTick - clipTicks(clip) }
                          : p,
                      );
                    update({
                      placements,
                      clips: s.clips.filter((c) =>
                        placements.some((p) => p.clipId === c.id),
                      ),
                      lengthTicks: s.lengthTicks - clipTicks(clip),
                    });
                  }}
                >
                  Remove clip
                </button>
              )}
            </div>
          );
        })}
        <button
          className="nextSection"
          onClick={() =>
            nextSection.current?.scrollIntoView({ block: "center" })
          }
        >
          <Plus />
          Add next section
        </button>
        {parts.length < 32 && (
          <div>
            <b>Extend {s.name}</b>
            {create(true)}
          </div>
        )}
        <label className="row">
          Rest bars at end
          <select
            value={(s.lengthTicks - end) / barTicks}
            onChange={(e) =>
              update({ lengthTicks: end + Number(e.target.value) * barTicks })
            }
          >
            {Array.from(
              { length: Math.max(9, (s.lengthTicks - end) / barTicks + 1) },
              (_, i) => (
                <option key={i}>{i}</option>
              ),
            )}
          </select>
        </label>
        <label>
          Section notes
          <textarea
            key={s.notes}
            maxLength={500}
            defaultValue={s.notes}
            placeholder="How should this part feel?"
            onBlur={(e) => {
              if (e.target.value !== s.notes) update({ notes: e.target.value });
            }}
          />
        </label>
      </section>
    );
  }
  return (
    <div className="song">
      <section className="songHeader">
        <div className="row heading">
          <h2>Song</h2>
          <small>
            {total} bars · {Number(((total * 240) / project.bpm).toFixed(1))} s
          </small>
          <div className="row tools">
            <button aria-label="Undo" disabled={!undo} onClick={undo}>
              <Undo2 />
            </button>
            <button aria-label="Redo" disabled={!redo} onClick={redo}>
              <Redo2 />
            </button>
          </div>
        </div>
        {total > 0 ? (
          <>
            <div className="songMap">
              {rows.map((r) => (
                <button
                  key={r.id}
                  title={r.section.name}
                  aria-pressed={active === r}
                  aria-label={`Select position ${r.index + 1}`}
                  data-level={r.section.intensity}
                  aria-current={current >= r.first - 1 && current < r.last}
                  style={{ flexGrow: r.last - r.first + 1 }}
                  onClick={() => {
                    write(undefined);
                    select(r.id);
                    revealEditor();
                  }}
                >
                  {r.index + 1}
                  <span>{r.section.name}</span>
                </button>
              ))}
            </div>
            <div className="row">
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
              <button onClick={() => window.print()}>
                <Printer />
                Print sheet
              </button>
            </div>
          </>
        ) : (
          <div className="songStart">
            <h1>Start writing your song</h1>
            <p>Choose your first section, then write the music right here.</p>
            {create()}
            <button onClick={() => save(exampleSong(), 0)}>
              Try a 40-bar song
            </button>
          </div>
        )}
      </section>
      {band}
      {warning && <p role="alert">{warning}</p>}
      {s && (
        <>
          <div className="songBoard">
            <section className="songOrder">
              <h2>Song order</h2>
              {rows.map((r) => (
                <div
                  className="orderRow"
                  data-selected={active === r}
                  aria-current={current >= r.first - 1 && current < r.last}
                  key={r.id}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", r.id);
                    dragTo(r.index);
                  }}
                  onDragEnd={() => dragTo(undefined)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (drag !== undefined) move(drag, r.index);
                    dragTo(undefined);
                  }}
                >
                  <button
                    className="pickSection"
                    aria-pressed={active === r}
                    onClick={() => {
                      write(undefined);
                      select(r.id);
                      revealEditor();
                    }}
                  >
                    <GripVertical />
                    {r.index + 1}
                    <span>
                      <b>
                        {r.section.name}{" "}
                        {rows.some(
                          (x) => x !== r && x.section === r.section,
                        ) && <Link2 />}
                      </b>
                      <small>
                        Bars {r.first}–{r.last} · {r.section.intensity}
                      </small>
                    </span>
                  </button>
                  <button
                    aria-label={`Move position ${r.index + 1} up`}
                    disabled={!r.index}
                    onClick={() => move(r.index, r.index - 1)}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    aria-label={`Move position ${r.index + 1} down`}
                    disabled={r.index === rows.length - 1}
                    onClick={() => move(r.index, r.index + 1)}
                  >
                    <ArrowDown />
                  </button>
                </div>
              ))}
              <p>Repeat to share edits. Copy for a different ending.</p>
              <button
                className="repeatSection"
                onClick={() =>
                  save(
                    { ...song, order: [...song.order, occurrence(s)] },
                    rows.length,
                  )
                }
              >
                <Link2 />
                Repeat {s.name} at end
              </button>
              <button
                className="repeatSection"
                onClick={() => insert(independent(s))}
              >
                <Copy />
                Copy {s.name} independently
              </button>
              <h3 ref={nextSection}>Add next section</h3>
              {create()}
              <aside>
                <b>Teacher · Try one change</b>
                <p>
                  {rows.length === 1
                    ? "Repeat this section, then listen for where you expect a change."
                    : linked.length > 1
                      ? `Make position ${active.index + 1} independent and give it a different ending. Can you still hear the original idea?`
                      : active.index === rows.length - 1
                        ? `Repeat ${rows[0].section.name} at the end. Does returning to the opening make the song feel finished?`
                        : `Add one rest bar after ${s.name}. Does the pause make the next entrance stronger?`}
                </p>
              </aside>
            </section>
            {inspector()}
          </div>
          <Sheet project={project} rows={rows} />
        </>
      )}
    </div>
  );
}
