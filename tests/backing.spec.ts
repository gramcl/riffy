import { test, expect } from "@playwright/test";

type Start = { when: number; offset: number; length: number; loop: boolean };

test.use({
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const starts: Start[] = [];
    const clicks: number[] = [];
    const stopped = new Set<AudioBufferSourceNode>();
    Object.assign(window, { starts, clicks, stopped });
    const get = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async (options) => {
      const stream = await get(options);
      Object.assign(window, { mic: stream.getAudioTracks()[0] });
      return stream;
    };
    const click = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when = 0) {
      clicks.push(when);
      click.call(this, when);
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (
      when = 0,
      offset = 0,
      duration,
    ) {
      starts.push({
        when,
        offset,
        length: this.loopEnd - this.loopStart,
        loop: this.loop,
      });
      start.call(this, when, offset, duration);
    };
    const stop = AudioBufferSourceNode.prototype.stop;
    AudioBufferSourceNode.prototype.stop = function (when) {
      stopped.add(this);
      stop.call(this, when);
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Song", exact: true }).click();
  await page.getByText("Try a 40-bar song").click();
  await expect(page.locator(".saved")).toHaveText("Saved locally");
  await page.getByRole("button", { name: "Takes", exact: true }).click();
  await expect(page.getByText(/wired headphones/)).toBeVisible();
  await page.getByText("Record over song").click();
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(
    "Count-in",
  );
});

test("cancel the count-in without leaving a scheduled song or recording", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(page.getByText("Record over song")).toBeEnabled();
  expect(await page.evaluate("[mic.readyState, stopped.size]")).toEqual([
    "ended",
    1,
  ]);
  await expect(page.getByLabel("My takes")).toHaveCount(0);
});

test("align trimmed replay with the song clock, save latency correction and stop both loops", async ({
  page,
}) => {
  const clicks: number[] = await page.evaluate("clicks");
  expect(clicks).toHaveLength(4);
  expect(await page.evaluate("starts[0].when")).toBeCloseTo(
    clicks[0] + (4 * 60) / 96,
  );
  await expect(page.getByText("Recording · 0:01")).toBeVisible();
  await page.getByText("Stop recording").click();
  const trim = page.getByLabel("Trim start");
  await expect(trim).toBeVisible();
  expect(await page.evaluate("[mic.readyState, stopped.size]")).toEqual([
    "ended",
    1,
  ]);
  const lead = Number(await trim.inputValue());
  const sync = page.getByLabel("Take sync");
  for (const [slider, value] of [
    [trim, "0.6"],
    [sync, "-100"],
  ] as const) {
    await slider.focus();
    await slider.fill(value);
    await slider.blur();
  }
  await expect(page.getByText("Delete take")).toBeEnabled();
  await page.reload();
  await page.getByRole("button", { name: "Takes", exact: true }).click();
  await expect(sync).toHaveValue("-100");
  await page.getByText("Repeat", { exact: true }).click();
  await page.getByText("Play together").click();
  await expect.poll(() => page.evaluate("starts.length")).toBe(2);
  const [mic, song] = await page.evaluate<Start[]>("starts");
  expect(mic.when).toBe(song.when);
  expect(mic.offset).toBe(0.6);
  expect(song.offset).toBeCloseTo(0.6 - lead - 0.1, 1);
  expect(mic.loop && song.loop).toBe(true);
  expect(mic.length).toBeCloseTo(song.length);
  await page.getByText("Stop together").click();
  expect(await page.evaluate("stopped.size")).toBe(2);
});
