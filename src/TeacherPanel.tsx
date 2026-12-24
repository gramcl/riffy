import { useEffect, useRef, useState } from "react";
import { Ear, Play, ArrowUpRight, Plus } from "lucide-react";
import { type Chord, type Project, shapeId } from "./music";
import type { Player } from "./personal";
import {
  turn,
  lesson,
  levels,
  limits,
  validate,
  endings,
  resolve,
  type Reply,
  type Turn,
} from "./teacher";

type Props = {
  player: Player;
  record: (entry: Player["lessons"][number]) => void;
  project: Project;
  preview?: Chord;
  audition: (symbol: Chord) => void;
  original: () => void;
  apply: (symbol: Chord) => void;
  reject: () => void;
};

export function Teacher({
  player,
  record,
  project,
  preview,
  audition,
  original,
  apply,
  reject,
}: Props) {
  const [level, setLevel] = useState<Turn["level"]>(player.level);
  const [limit, setLimit] = useState<Turn["limit"]>("All shapes");
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<{ request: Turn; answer: Reply }>();
  const [reveal, show] = useState(false);
  const [busy, loading] = useState(false);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const n = project.bars.length,
    home = project.bars[0]?.symbol;
  const answer = result?.answer;
  const progression = project.bars.map((b) => b.symbol).join(" ");
  const pool = result ? endings(result.request) : [];
  const selected =
    preview && answer?.choices.find((c) => c.candidateId === shapeId(preview));
  function reset() {
    active.current?.abort();
    loading(false);
    setResult(undefined);
    show(false);
    if (selected) reject();
  }
  async function ask(
    text: string,
    chosen?: string,
    mode = level,
    restriction = limit,
  ) {
    active.current?.abort();
    if (
      mode !== "Hint" &&
      level !== "Hint" &&
      /\bhints? only\b|\bjust (a )?hint\b|\bdon.t (?:tell|show) me/i.test(text)
    ) {
      reset();
      mode = "Hint";
      setLevel(mode);
      chosen = undefined;
    }
    const controller = new AbortController();
    active.current = controller;
    const request = turn(
      project,
      mode,
      restriction,
      text.trim() || "Where could this go?",
      chosen,
      player.openOnly,
    );
    loading(true);
    let next: Reply;
    try {
      const res = await fetch("/api/teacher", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
        signal: AbortSignal.any([
          controller.signal,
          AbortSignal.timeout(20000),
        ]),
      });
      if (!res.ok) throw Error("No teacher");
      next = validate(request, await res.json());
    } catch {
      if (controller.signal.aborted) return;
      next = lesson(request);
    }
    if (controller.signal.aborted) return;
    const options = endings(request);
    if (options.length)
      record({
        date: Date.now(),
        progression,
        concept: mode === "Hint" ? "Voice leading" : "Loop endings",
        advice:
          mode === "Hint"
            ? `Keep a string ringing or move one fret on the return to ${home}.`
            : next.choices
                .map(
                  (c) =>
                    `${options.find((o) => o.candidateId === c.candidateId)!.symbol}: ${c.cue}`,
                )
                .join(" "),
      });
    setResult({ request, answer: next });
    loading(false);
    show(!!chosen);
    setQuestion((q) => (q === text ? "" : q));
  }
  return (
    <section className="teacher" aria-label="Songwriting teacher">
      <div className="row teacherTop">
        <Ear />
        <h2>Songwriting teacher</h2>
        <div className="row mode">
          {levels.map((l) => (
            <button
              key={l}
              aria-pressed={l === level}
              onClick={() => {
                if (l !== level) {
                  reset();
                  setLevel(l);
                }
              }}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      {!n || n === 16 ? (
        <p>
          {!n
            ? "Add a chord to explore how your loop could end."
            : "Remove a bar to make room for an ending. The limit is 16 bars."}
        </p>
      ) : (
        <>
          {!busy && !answer && (
            <p>
              Try an ending after {project.bars[n - 1].symbol} and listen for
              how it leads back to {home}. Previewing keeps your chords intact.
            </p>
          )}
          <div className="row teacherSetup">
            <span>
              {n === 1 ? "Bar 1" : `Bars 1–${n}`} · back to {home}
            </span>
            <select
              aria-label="Fingering limit"
              value={limit}
              onChange={(e) => {
                reset();
                setLimit(e.target.value as Turn["limit"]);
              }}
            >
              {limits.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
            <button
              className="primary"
              onClick={() => {
                reset();
                ask(question);
              }}
            >
              {level === "Hint" ? "Give me a hint" : "Where could this go?"}
              <ArrowUpRight />
            </button>
          </div>
          {player.openOnly && (
            <p>Open shapes only · Change this in Player profile.</p>
          )}
          {busy && (
            <div className="row pending" role="status">
              Finding endings…{" "}
              <button
                onClick={() => {
                  active.current?.abort();
                  loading(false);
                }}
              >
                Cancel
              </button>
            </div>
          )}
          {answer && (
            <>
              <div className="row lessonHead">
                <small>{answer.source} suggestions</small>
                {level !== "Hint" && answer.choices.length > 0 && (
                  <button aria-expanded={reveal} onClick={() => show(!reveal)}>
                    {reveal ? "Hide theory" : "Reveal theory"}
                  </button>
                )}
              </div>
              {level === "Hint" && pool.length > 0 ? (
                <div className="hint">
                  <p>
                    Try a different last shape. Keep one string ringing or move
                    one finger a single fret as you return to {home}. Which
                    change draws you back?
                  </p>
                  <button
                    onClick={() => {
                      setLevel("Show me");
                      ask(result.request.question, undefined, "Show me");
                    }}
                  >
                    Show me endings
                  </button>
                </div>
              ) : (
                <>
                  {answer.choices.length < 3 && (
                    <p>
                      {answer.choices.length
                        ? "Only one other shape fits"
                        : "No other shapes fit"}{" "}
                      your filters after excluding the first and last chords.{" "}
                      <button
                        onClick={() => {
                          setLimit("All shapes");
                          ask(
                            result.request.question,
                            undefined,
                            level,
                            "All shapes",
                          );
                        }}
                      >
                        {player.openOnly
                          ? "Remove finger limit"
                          : "Allow all shapes"}
                      </button>
                    </p>
                  )}
                  {answer.choices.length > 0 && (
                    <>
                      <p>
                        Loop each ending twice. Which makes you most eager to
                        hear {home} again?
                      </p>
                      <div className="lessons">
                        {answer.choices.map((choice) => {
                          const c = pool.find(
                            (x) => x.candidateId === choice.candidateId,
                          )!;
                          const symbol = resolve(
                            project,
                            answer,
                            c.candidateId,
                          );
                          if (!symbol) return null;
                          return (
                            <article
                              key={c.candidateId}
                              className={preview === symbol ? "chosen" : ""}
                            >
                              <button
                                className="listen"
                                data-chord={symbol}
                                aria-label={`Listen to ${symbol}`}
                                aria-pressed={preview === symbol}
                                onClick={() => {
                                  if (busy) {
                                    active.current?.abort();
                                    loading(false);
                                  }
                                  audition(symbol);
                                }}
                              >
                                <Play fill="currentColor" />
                                <b>{symbol}</b>
                                <span>{c.role}</span>
                              </button>
                              <p>{choice.cue}</p>
                              {reveal && (
                                <p className="fact">
                                  <b>Why {symbol}?</b> {c.explanation}
                                  {player.openOnly &&
                                    " This voicing matches your open-shapes preference."}
                                </p>
                              )}
                              {(reveal || level === "Show me") && (
                                <p>
                                  <strong>Try it</strong> {c.tryOnGuitar}
                                </p>
                              )}
                            </article>
                          );
                        })}
                      </div>
                      {selected && (
                        <div className="row teacherActions">
                          <button onClick={original}>Play original</button>
                          <button
                            onClick={() =>
                              ask(
                                `Why does ${preview} work here?`,
                                selected.candidateId,
                              )
                            }
                          >
                            Why {preview}?
                          </button>
                          <button
                            className="primary"
                            onClick={() => {
                              const symbol = resolve(
                                project,
                                answer,
                                selected.candidateId,
                              );
                              if (symbol) {
                                const choice = pool.find(
                                  (c) => c.symbol === symbol,
                                )!;
                                record({
                                  date: Date.now(),
                                  concept: choice.role,
                                  progression: `${progression} → ${symbol}`,
                                  advice: `Applied ${symbol}. ${choice.explanation}`,
                                });
                                apply(symbol);
                              }
                            }}
                          >
                            <Plus />
                            Apply {preview}
                          </button>
                          <button
                            onClick={() => {
                              active.current?.abort();
                              loading(false);
                              reject();
                            }}
                          >
                            Reject
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </>
          )}
          {level !== "Hint" && (
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault();
                ask(question, selected?.candidateId);
              }}
            >
              <input
                aria-label="Ask the teacher"
                maxLength={400}
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder={
                  selected
                    ? `Ask about ${preview}…`
                    : `How can I get back to ${home}?`
                }
              />
              <button disabled={!question.trim()}>Ask</button>
            </form>
          )}
        </>
      )}
    </section>
  );
}
