import { test, expect } from "@playwright/test";

test("mix styles, customise one part, and discard or keep the preview", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  const bass = page.getByLabel("Bass style"),
    drums = page.getByLabel("Drum style");
  await click("Song");
  await click("Try a 40-bar song");
  await click("Try bass & drums");
  await bass.selectOption("Root & fifth");
  await drums.selectOption("Country train");
  await click("Keep band");
  await click("Kick on 2 and");
  await expect(drums).toHaveValue("");
  await bass.selectOption("Driving eighths");
  await expect(page.getByLabel("Kick on 2 and")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await click("Discard");
  await expect(bass).toHaveValue("Root & fifth");
  await drums.selectOption("Funk");
  await expect(bass).toHaveValue("Root & fifth");
  await bass.selectOption("Syncopated");
  await click("Keep band");
  await click("Undo");
  await expect(bass).toHaveValue("Root & fifth");
  await expect(drums).toHaveValue("");
  await click("Redo");
  await expect(page.locator(".saved")).toHaveText("Saved locally");
  await page.reload();
  await expect(bass).toHaveValue("Syncopated");
  await expect(drums).toHaveValue("Funk");
  await bass.selectOption("Blues");
  await drums.selectOption("Blues");
  await click("Keep band");
  await expect(page.locator(".saved")).toHaveText("Saved locally");
  await page.reload();
  await expect(bass).toHaveValue("Blues");
  await expect(drums).toHaveValue("Blues");
  await drums.selectOption("Backbeat");
  await expect(drums).toHaveValue("Backbeat");
  await expect(bass).toHaveValue("Blues");
  await bass.selectOption("Heavy rock");
  await drums.selectOption("Grunge");
  await expect(bass).toHaveValue("Heavy rock");
  await expect(drums).toHaveValue("Grunge");
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
});

test("practice band stays on the grid for ten loops, mixes live and survives reload", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const click = (name: string) => button(name).click();
  await click("Song");
  await click("Write a chord progression");
  await page.getByLabel("Section chords").fill("E C");
  await click("Add chords");
  await click("Try bass & drums");
  await click("Bass on 1 and");
  await click("Discard");
  await click("Try bass & drums");
  await expect(button("Bass on 1 and")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  await click("Keep band");
  await click("Hi-hat on 1 and");
  await expect(page.locator(".saved")).toHaveText("Saved locally");
  await page.reload();
  await expect(button("Hi-hat on 1 and")).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  await click("Loop");
  await page.evaluate(() => {
    const sources: { node: AudioBufferSourceNode; at: number }[] = [],
      gains: GainNode[] = [];
    const start = AudioBufferSourceNode.prototype.start,
      create = AudioContext.prototype.createGain;
    AudioContext.prototype.createGain = function () {
      const gain = create.call(this);
      gains.push(gain);
      return gain;
    };
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.context instanceof AudioContext)
        sources.push({ node: this, at: args[0] ?? 0 });
      start.apply(this, args);
    };
    Object.assign(window, { sources, gains });
  });
  const levels = () =>
    page.evaluate(() =>
      (window as Window & typeof globalThis & { gains: GainNode[] }).gains
        .slice(-3)
        .map((g) => Math.round(g.gain.value * 100)),
    );
  for (const bpm of [96, 120]) {
    if (bpm === 120) {
      await page.getByLabel("Tempo").fill("120");
      await page.getByLabel("Tempo").blur();
    }
    await click("Play band");
    await expect.poll(levels).toEqual([80, 80, 80]);
    await click("Mute Guide guitar");
    await expect.poll(levels).toEqual([0, 80, 80]);
    await click("Solo Drums");
    await expect.poll(levels).toEqual([0, 0, 80]);
    await page.getByLabel("Drums volume").fill("0.42");
    await expect.poll(levels).toEqual([0, 0, 42]);
    const result = await page.evaluate(async (bpm) => {
      const { sources } = window as Window &
        typeof globalThis & {
          sources: { node: AudioBufferSourceNode; at: number }[];
        };
      const parts = sources.splice(0);
      const kit = parts[2].node.buffer!;
      const beat = (kit.sampleRate * 60) / bpm;
      const ctx = new OfflineAudioContext(1, 80 * beat, kit.sampleRate);
      const source = ctx.createBufferSource();
      source.buffer = kit;
      source.loop = true;
      source.connect(ctx.destination);
      source.start();
      const pcm = (await ctx.startRendering()).getChannelData(0);
      const attacks = Array.from({ length: 80 }, (_, i) => {
        const at = i * beat;
        const peak = pcm
          .slice(at, at + 500)
          .reduce((max, x) => Math.max(max, Math.abs(x)), 0);
        const before = pcm
          .slice(Math.max(0, at - 100), at)
          .every((x) => x === 0);
        // The hi-hat alone peaks below 0.17.
        return before && peak > 0.18;
      });
      return {
        starts: new Set(parts.map((p) => p.at)).size,
        loops: parts.map((p) => [p.node.loop, p.node.buffer!.duration]),
        attacks: attacks.filter(Boolean).length,
      };
    }, bpm);
    expect(result).toEqual({
      starts: 1,
      loops: Array(3).fill([true, 480 / bpm]),
      attacks: 80,
    });
    await click("Stop band");
    await click("Reset mix");
  }
  await click("Count-in");
  await click("Metronome");
  await click("Mute Guide guitar");
  await click("Play section");
  await expect.poll(levels).toEqual([0, 80, 80]);
  const lead = await page.evaluate(() => {
    const { sources } = window as Window &
      typeof globalThis & {
        sources: { node: AudioBufferSourceNode; at: number }[];
      };
    return sources.map(({ node, at }) => [
      Math.round((at - sources[3].at) * 1000),
      node.loopStart,
      node.buffer!.duration,
    ]);
  });
  expect(lead).toEqual([
    [2000, 0, 4],
    [2000, 0, 4],
    [2000, 0, 4],
    [0, 2, 6],
  ]);
  await click("Remove band");
  await expect(button("Try bass & drums")).toBeVisible();
  await click("Undo");
  await expect(button("Remove band")).toBeVisible();
  await expect(page.getByLabel("Chord at bar 2")).toHaveValue("C");
});
