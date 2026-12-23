import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { compile, restore } from "../src/music";

async function exportFile(page: Page) {
  const download = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Export", exact: true })
    .press("Enter");
  return readFile(await (await download).path());
}
test("keyboard at 390px: enter, compare, save, reload and restore in clean storage", async ({
  page,
  browser,
  baseURL,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const press = (name: string) =>
    page.getByRole("button", { name, exact: true }).press("Enter");
  const input = page.getByLabel("Type chords");
  await input.pressSequentially("C H");
  await input.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Unsupported chord: H");
  await expect(page.locator(".bar")).toHaveCount(0);
  await input.press("Control+a");
  await input.pressSequentially("Em C G");
  await input.press("Enter");
  await expect(page.getByText("G major")).toBeVisible();
  await expect(page.getByText("E minor")).toBeVisible();
  await press("Faster");
  for (const c of ["D", "Am", "B7"]) {
    await press("Preview " + c);
    await expect(page.locator(".now")).toHaveText("Preview · Bar 1");
    await press("Reject");
    await expect(page.locator(".bar")).toHaveCount(3);
  }
  await press("Preview B7");
  await press("Apply B7");
  await press("Undo");
  await expect(page.locator(".bar")).toHaveCount(3);
  await press("Redo");
  await expect(page.getByLabel("Bar 4: B7")).toBeVisible();
  await expect(page.locator(".saved")).toHaveText("Saved locally");
  await page.reload();
  await expect(page.getByLabel("Tempo")).toHaveValue("97");
  await expect(page.locator(".bar b")).toHaveText(["Em", "C", "G", "B7"]);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  const file = await exportFile(page);
  const other = await browser.newPage({ baseURL });
  await other.goto("/");
  const load = (buffer: Buffer) =>
    other.getByLabel("Open backup").setInputFiles({
      name: "test.json",
      mimeType: "application/json",
      buffer,
    });
  await load(file);
  await expect(other.getByLabel("Bar 4: B7")).toBeVisible();
  for (const bad of [
    "{",
    JSON.stringify({ ...JSON.parse(file.toString()), schemaVersion: 2 }),
  ]) {
    await load(Buffer.from(bad));
    await expect(other.getByRole("alert")).toContainText("unchanged");
    await other.getByLabel("Dismiss").click();
  }
  const events = (b: Buffer) => compile(restore(JSON.parse(b.toString())));
  expect(events(await exportFile(other))).toEqual(events(file));
  await other.close();
});
test("real audio buffer, restart, two passes, stop and reload", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start,
      stop = AudioBufferSourceNode.prototype.stop;
    const live = new Set<AudioBufferSourceNode>();
    AudioBufferSourceNode.prototype.start = function (...args) {
      live.add(this);
      start.apply(this, args);
      document.body.dataset.live = String(live.size);
      document.body.dataset.duration = String(this.buffer?.duration);
      document.body.dataset.signal = String(
        this.buffer?.getChannelData(0).some((x) => Math.abs(x) > 0.1),
      );
    };
    AudioBufferSourceNode.prototype.stop = function (...args) {
      live.delete(this);
      stop.apply(this, args);
      document.body.dataset.live = String(live.size);
    };
  });
  await page.goto("/");
  await page.getByText("Try an example").click();
  await page.getByRole("button", { name: "D", exact: true }).click();
  const body = page.locator("body");
  for (let i = 0; i < 2; i++) {
    await page.getByText("Play", { exact: true }).click();
    await expect(body).toHaveAttribute("data-live", "1");
    await expect(body).toHaveAttribute("data-duration", "10");
    await expect(body).toHaveAttribute("data-signal", "true");
  }
  for (const number of [1, 2, 3, 4, 1, 2, 3, 4])
    await expect(page.locator(".bar[aria-current=true]")).toHaveAttribute(
      "aria-label",
      new RegExp(`Bar ${number}:`),
    );
  await page.getByLabel("Stop", { exact: true }).click();
  await expect(body).toHaveAttribute("data-live", "0");
  await expect(page.locator(".now")).toHaveText("Stopped");
  await page.reload();
  await page.getByText("Play", { exact: true }).click();
  await expect(body).toHaveAttribute("data-live", "1");
});

test("three distinct sample banks work offline, including ending previews and sound reset", async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    const start = AudioBufferSourceNode.prototype.start;
    let count = 0;
    AudioBufferSourceNode.prototype.start = function (...args) {
      start.apply(this, args);
      const pcm = this.buffer!.getChannelData(0);
      document.body.dataset.starts = String(++count);
      document.body.dataset.peak = String(
        pcm.reduce((m, s) => Math.max(m, Math.abs(s)), 0),
      );
      document.body.dataset.signature = String(
        pcm.reduce((sum, s) => sum + s * s, 0),
      );
    };
  });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await page.getByLabel("Type chords").fill("Em C G D Am B7 A E Dm");
  await button("Add chords").click();
  await context.setOffline(true);
  const body = page.locator("body");
  const signatures = [];
  for (const name of [
    "Preview Fmaj7",
    "Clean electric",
    "Overdriven",
    "Reset sound",
  ]) {
    await button(name).click();
    await expect(body).toHaveAttribute(
      "data-starts",
      String(signatures.length + 1),
    );
    await expect(page.getByText(/Using the synth/)).toHaveCount(0);
    await expect(page.locator(".now")).toContainText("Preview");
    const peak = Number(await body.getAttribute("data-peak"));
    expect(peak).toBeGreaterThan(0.1);
    expect(peak).toBeLessThan(1);
    signatures.push(await body.getAttribute("data-signature"));
  }
  expect(new Set(signatures.slice(0, 3)).size).toBe(3);
  expect(signatures[3]).toEqual(signatures[0]);
  for (const [i, name] of ["Tone", "Room", "Strum"].entries()) {
    await page.getByRole("slider", { name }).press("Home");
    await expect(body).toHaveAttribute("data-starts", String(i + 5));
    const signature = await body.getAttribute("data-signature");
    expect(signature).not.toBe(signatures.at(-1));
    signatures.push(signature);
  }
  await button("Reject").click();
  await expect(page.locator(".bar")).toHaveCount(9);
});

test("failed sample decoding uses the synth and a retry restores the guitar", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const decode = OfflineAudioContext.prototype.decodeAudioData;
    OfflineAudioContext.prototype.decodeAudioData = function () {
      OfflineAudioContext.prototype.decodeAudioData = decode;
      return Promise.reject(Error("decoder unavailable"));
    };
  });
  await page.goto("/");
  await page.getByText("Try an example").click();
  const play = page.getByRole("button", { name: "Play", exact: true });
  await play.click();
  const notice = page.getByText(/Using the synth/);
  await expect(notice).toBeVisible();
  await expect(page.locator(".now")).toHaveText("Bar 2");
  await play.click();
  await expect(notice).toHaveCount(0);
  await expect(page.locator(".now")).toHaveText("Bar 1");
});
