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
  await input.pressSequentially("C F");
  await input.press("Enter");
  await expect(page.getByRole("alert")).toContainText("Unsupported chord: F");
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
  await expect(page.locator(".saved")).toHaveText("Saved locally");
  await page.reload();
  await expect(page.getByLabel("Tempo")).toHaveValue("97");
  await expect(page.locator(".bar b")).toHaveText(["Em", "C", "G", "B7"]);
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  const file = await exportFile(page);
  const other = await browser.newPage({ baseURL });
  await other.goto("/");
  const load = (buffer: Buffer) =>
    other
      .getByLabel("Open backup")
      .setInputFiles({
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
