import { afterEach, expect, test, vi } from "vitest";
import { api } from "../server/api";
import { bar, example, keys } from "./music";
import { endings, lesson, resolve, turn, validate } from "./teacher";

const project = example();
const r = turn(project, "Guide", "All shapes", "Where could this go?");
afterEach(() => vi.unstubAllEnvs());
test("the example compares motion, a common tone and a chromatic return", () => {
  const choices = endings(r).slice(0, 3);
  expect(choices.map((c) => c.symbol)).toEqual(["D", "Am", "B7"]);
  expect(choices[0].explanation).toMatch(/F♯.*down.*E/);
  expect(choices[1].shared).toEqual(["E"]);
  expect(choices[2].explanation).toMatch(/D♯.*one fret.*E/);
  expect(choices[2].tryOnGuitar).toMatch(/D string.*1.*2/);
  expect(choices[2].explanation).not.toMatch(/diatonic/);
  expect(
    endings({ ...r, question: "Make the return stronger" })[0].symbol,
  ).toBe("B7");
  expect(lesson({ ...r, limit: "Up to 2 fingers" }).choices).toHaveLength(0);
});
test("dominant returns use the full accidental root on both sides", () => {
  for (const [home, dominant] of [
    ["C#", "Ab7"],
    ["Bb", "F7"],
  ] as const) {
    const request = { ...r, bars: [bar(home)], question: "strong pull" };
    const first = endings(request)[0];
    expect(first.symbol).toBe(dominant);
    expect(first.explanation).toContain("one fret");
    expect(first.explanation).toContain("feel like home");
    expect(
      resolve(
        { ...project, bars: request.bars },
        lesson(request),
        first.candidateId,
      ),
    ).toBe(dominant);
  }
});
test("repeated chords stay ambiguous, constraints never pad a short list", () => {
  const repeated = { ...r, bars: [bar("C"), bar("C")] };
  expect(keys(repeated).length).toBeGreaterThan(1);
  expect(
    lesson({ ...repeated, limit: "Up to 2 fingers" }).choices.map(
      (c) => c.candidateId,
    ),
  ).toEqual(["em-open"]);
  expect(
    endings({ ...r, limit: "Up to 3 fingers" }).every((c) => c.fingers <= 3),
  ).toBe(true);
  expect(lesson({ ...r, level: "Hint" }).choices).toHaveLength(0);
});
test("reject unknown, duplicate, stale and mistargeted suggestions on both boundaries", () => {
  const reply = lesson(r);
  for (const candidateId of ["unknown", "am-open"]) {
    const choices = [{ candidateId, cue: "Listen" }, ...reply.choices.slice(1)];
    expect(() => lesson(r, "AI", { choices })).toThrow();
    expect(() => validate(r, { ...reply, choices })).toThrow();
  }
  for (const patch of [
    { projectId: "elsewhere" },
    { afterBarId: "a" },
    { baseRevision: 0 },
  ]) {
    expect(() => validate(r, { ...reply, ...patch })).toThrow();
    expect(resolve(project, { ...reply, ...patch }, "d-open")).toBeUndefined();
  }
  expect(
    resolve({ ...project, revision: 2 }, reply, "b7-open"),
  ).toBeUndefined();
  expect(resolve(project, reply, "e-open")).toBeUndefined();
  expect(resolve(project, reply, "b7-open")).toBe("B7");
});
test("endpoint without a key returns local choices and rejects unsupported shapes or private fields", async () => {
  vi.stubEnv("OPENAI_API_KEY", undefined);
  vi.stubEnv("RIFFY_TEACHER", undefined);
  const post = (body: unknown) =>
    api.request("/api/teacher", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
  expect(await (await post(r)).json()).toEqual(lesson(r));
  for (const patch of [
    { available: ["f-open"] },
    { chosen: "g-open" },
    { bars: [{ ...bar("Em"), shapeId: "bad" }] },
    { title: "private" },
    { bars: [] },
  ])
    expect((await post({ ...r, ...patch })).status).toBe(400);
});

test("provider adapter sends only musical context and falls back on an invalid choice", async () => {
  vi.stubEnv("RIFFY_TEACHER", undefined);
  vi.stubEnv("OPENAI_API_KEY", "offline-test");
  const choices = lesson(r).choices;
  const fetchMock = vi.fn<
    (url: unknown, options: RequestInit) => Promise<Response>
  >(async () =>
    Response.json({
      id: "resp_mock",
      created_at: 1,
      model: "gpt-4.1-mini",
      status: "completed",
      output: [
        {
          type: "message",
          id: "msg_mock",
          role: "assistant",
          status: "completed",
          content: [
            {
              type: "output_text",
              text: JSON.stringify({ choices }),
              annotations: [],
            },
          ],
        },
      ],
      usage: { input_tokens: 10, output_tokens: 12, total_tokens: 22 },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);
  const post = async () =>
    (
      await api.request("/api/teacher", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(r),
      })
    ).json();
  try {
    expect(await post()).toEqual(lesson(r, "AI"));
    const body = JSON.parse(String(fetchMock.mock.calls[0][1].body));
    expect(body.store).toBe(false);
    expect(JSON.stringify(body.input)).not.toContain(project.title);
    expect(JSON.stringify(body.input)).toContain("b7-open");
    expect(JSON.stringify(body.input)).not.toContain(
      endings(r).at(-1)!.candidateId,
    );
    choices[0] = choices[1];
    expect(await post()).toEqual(lesson(r));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  } finally {
    vi.unstubAllGlobals();
  }
});
