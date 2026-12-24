import { useState } from "react";
import { Play, Plus, Square, Trash2 } from "lucide-react";
import { barTicks, clipTicks, maxSongBars, type Project } from "./music";
import { snapshot, timeline } from "./song";
import { levels } from "./teacher";
import { stages, type Player, type Idea } from "./personal";

type Source = Parameters<typeof snapshot>[0];
function describe(clip: Source) {
  return clip.kind === "chords"
    ? clip.bars.map((b) => b.symbol).join(" ")
    : `Riff · ${clip.riff.notes.length} notes`;
}
const tuning = (clip: Source) =>
  clip.kind === "chords" ? "Standard" : clip.riff.tuning;

export function ClipLibrary({
  project,
  mode,
  ideas,
  update,
  playing,
  preview,
  copy,
}: {
  project: Project;
  mode: string;
  ideas: Idea[];
  update: (ideas: Idea[]) => void;
  playing?: string;
  preview: (idea: Idea) => void;
  copy: (idea: Idea) => void;
}) {
  const sources: { label: string; clip: Source }[] = [];
  if (project.bars.length)
    sources.push({
      label: "Chords",
      clip: { kind: "chords", bars: project.bars },
    });
  if (project.riff?.notes.length)
    sources.push({
      label: "Riff tab",
      clip: { kind: "riff", riff: project.riff },
    });
  for (const s of project.song?.sections ?? [])
    s.clips.forEach((clip, i) => {
      if (clip.kind === "chords" || clip.riff.notes.length)
        sources.push({ label: `Song · ${s.name} · ${i + 1}`, clip });
    });
  const [index, select] = useState(
    Math.max(
      0,
      sources.findIndex((s) => s.label.startsWith(mode)),
    ),
  );
  const source = sources[index];
  const [saving, save] = useState(!ideas.length && !!source);
  const [query, search] = useState("");
  const [key, filter] = useState("");
  const remaining =
    maxSongBars - (project.song ? timeline(project.song).at(-1)!.last : 0);
  const results = ideas.filter((idea) => {
    const text = [
      idea.name,
      idea.key,
      idea.tags,
      idea.technique,
      idea.bpm,
      tuning(idea.clip),
      describe(idea.clip),
    ]
      .join(" ")
      .toLowerCase();
    return (
      (!key || idea.key === key) &&
      query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((word) => text.includes(word))
    );
  });
  return (
    <>
      <p>Saved in this browser, separately from project exports.</p>
      {source ? (
        <>
          {!saving ? (
            <button onClick={() => save(true)}>
              <Plus /> Save a clip
            </button>
          ) : (
            <form
              className="clipForm"
              onSubmit={(e) => {
                e.preventDefault();
                const data = new FormData(e.currentTarget);
                const field = (name: string) => String(data.get(name)).trim();
                update([
                  {
                    clip: snapshot(source.clip),
                    name: field("name"),
                    key: field("key"),
                    tags: field("tags"),
                    technique: field("technique"),
                    bpm: project.bpm,
                  },
                  ...ideas,
                ]);
                save(false);
                search("");
                filter("");
              }}
            >
              <label className="wide">
                Source · {tuning(source.clip)} · {project.bpm} BPM
                <select
                  value={index}
                  onChange={(e) => select(Number(e.target.value))}
                >
                  {sources.map(({ label, clip }, i) => (
                    <option key={i} value={i}>
                      {label} · {describe(clip)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Clip name
                <input
                  name="name"
                  required
                  pattern=".*\S.*"
                  maxLength={50}
                  defaultValue={project.title.slice(0, 50)}
                />
              </label>
              <label>
                Key
                <input name="key" maxLength={12} placeholder="E or Em" />
              </label>
              <label>
                Tags
                <input name="tags" maxLength={120} placeholder="Blues, intro" />
              </label>
              <label>
                Technique
                <input
                  key={index}
                  name="technique"
                  maxLength={50}
                  defaultValue={
                    source.clip.kind === "chords"
                      ? "Strumming"
                      : source.clip.riff.notes.some((n) => n.palm)
                        ? "Palm muting"
                        : "Picking"
                  }
                />
              </label>
              <button type="button" onClick={() => save(false)}>
                Cancel
              </button>
              <button className="primary">Save to library</button>
            </form>
          )}
        </>
      ) : (
        <p>Write chords or a riff first, then come back to save a clip.</p>
      )}
      {!!ideas.length && (
        <>
          <div className="row filters">
            <input
              type="search"
              aria-label="Search clips"
              placeholder="Search clips"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <select
              aria-label="Filter by key"
              value={key}
              onChange={(e) => filter(e.target.value)}
            >
              <option value="">All keys</option>
              {[...new Set(ideas.map((i) => i.key).filter(Boolean))]
                .sort()
                .map((k) => (
                  <option key={k}>{k}</option>
                ))}
            </select>
          </div>
          <p>
            Search by name, chord, tag, tuning, BPM or technique. Preview up to
            two bars. Copies use the song tempo ({project.bpm} BPM).
          </p>
          {!results.length && (
            <p role="status">No clips match. Try another key or search term.</p>
          )}
          {results.map((idea) => {
            const { clip, name } = idea,
              active = playing === clip.id,
              fits = clipTicks(clip) <= remaining * barTicks;
            return (
              <article key={clip.id} aria-label={name}>
                <div className="row">
                  <b>{name}</b>
                  <small>
                    {[idea.key, `${idea.bpm} BPM`, tuning(clip)]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </div>
                <p>{describe(clip)}</p>
                <small>
                  {[idea.technique, idea.tags].filter(Boolean).join(" · ")}
                </small>
                <div className="row clipActions">
                  <button onClick={() => preview(idea)}>
                    {active ? <Square /> : <Play />}
                    {active ? "Stop" : "Preview"}
                  </button>
                  <button
                    className="primary"
                    disabled={!fits}
                    onClick={() => copy(idea)}
                  >
                    Copy to song
                  </button>
                  <button
                    aria-label={`Delete ${name}`}
                    onClick={() => {
                      if (
                        confirm(
                          `Delete ${name} from your library? Song copies will stay.`,
                        )
                      ) {
                        if (active) preview(idea);
                        update(ideas.filter((i) => i !== idea));
                        filter("");
                      }
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
                {!fits && <p>Only {remaining} bars left in this song.</p>}
              </article>
            );
          })}
        </>
      )}
    </>
  );
}

export function Profile({
  player,
  update,
}: {
  player: Player;
  update: (p: Player) => void;
}) {
  return (
    <>
      <p>These settings apply to chord lessons in this browser.</p>
      <label className="row">
        Default teaching style
        <select
          value={player.level}
          onChange={(e) =>
            update({ ...player, level: e.target.value as Player["level"] })
          }
        >
          {levels.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </label>
      <label className="row">
        <input
          type="checkbox"
          checked={player.openOnly}
          onChange={(e) => update({ ...player, openOnly: e.target.checked })}
        />
        Open shapes only
      </label>
      <h3>Lesson history</h3>
      {!player.lessons.length ? (
        <p>
          Ask the songwriting teacher about a progression to start tracking
          concepts here.
        </p>
      ) : (
        <>
          <p>
            Progress applies to every lesson on the same concept. Your history
            stays on this device.
          </p>
          {Array.from(new Set(player.lessons.map((l) => l.concept))).map(
            (concept) => (
              <label className="row" key={concept}>
                {concept}
                <select
                  value={player.progress[concept] ?? "Encountered"}
                  onChange={(e) =>
                    update({
                      ...player,
                      progress: {
                        ...player.progress,
                        [concept]: e.target.value as (typeof stages)[number],
                      },
                    })
                  }
                >
                  {stages.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            ),
          )}
          <button
            onClick={() => {
              if (
                confirm(
                  "Clear all lessons and concept progress? Your music and preferences will stay.",
                )
              )
                update({ ...player, progress: {}, lessons: [] });
            }}
          >
            <Trash2 />
            Clear lesson history
          </button>
          {player.lessons.map((l, i) => (
            <article key={i}>
              <small>
                {new Date(l.date).toLocaleDateString()} · {l.concept}
              </small>
              <p>
                <b>{l.progression}</b>
              </p>
              {l.advice}
            </article>
          ))}
        </>
      )}
    </>
  );
}
