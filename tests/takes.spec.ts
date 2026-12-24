import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.use({
  launchOptions: {
    args: [
      "--use-fake-device-for-media-stream",
      "--use-fake-ui-for-media-stream",
    ],
  },
});

async function original(page: Page) {
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download original" }).click();
  return readFile(await (await download).path());
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const get = navigator.mediaDevices.getUserMedia.bind(
      navigator.mediaDevices,
    );
    navigator.mediaDevices.getUserMedia = async (options) => {
      const stream = await get(options);
      Object.assign(window, { mic: stream.getAudioTracks()[0] });
      return stream;
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Song", exact: true }).click();
  await page.getByText("Try a 40-bar song").click();
  await expect(page.locator(".saved")).toHaveText("Saved locally");
  await page.getByRole("button", { name: "Takes" }).click();
  expect(await page.evaluate('"mic" in window')).toBe(false);
});

test("compare a local transcription, edit a fingering and undo without changing the take", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const context = new AudioContext();
      const output = context.createMediaStreamDestination();
      for (const [i, hz] of [220, 440].entries()) {
        const osc = context.createOscillator();
        osc.frequency.value = hz;
        osc.connect(output);
        osc.start(0.06 + i * 0.625);
        osc.stop(0.4 + i * 0.625);
      }
      return output.stream;
    };
  });
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Record");
  await expect(page.getByText("Recording · 0:02")).toBeVisible();
  await click("Stop recording");
  const bytes = await original(page);
  await page.context().setOffline(true);
  await click("Transcribe to tab");
  const cells = page.locator(".draftGrid button");
  await expect(cells.nth(0)).toContainText("A3");
  await expect(cells.nth(2)).toContainText("A4");
  await click("Original");
  await click("Tab preview");
  await expect(
    page.getByRole("button", { name: "Tab preview" }),
  ).toHaveAttribute("aria-pressed", "true");
  await click("Discard draft");
  await click("Transcribe to tab");
  await cells.first().click();
  await page.getByLabel("Fingering").selectOption("2");
  await page.getByLabel("Move to").selectOption("1");
  await cells.nth(2).click();
  await page.getByRole("combobox", { name: "Pitch" }).selectOption("60");
  await click("Apply to riff");
  await expect(page.locator('[data-cell="2-1"]')).toHaveText("7");
  await expect(page.locator('[data-cell="4-2"]')).toHaveText("1");
  await click("Takes");
  await click("Transcribe to tab");
  await click("Replace riff");
  await click("Undo");
  await expect(page.locator('[data-cell="2-1"]')).toHaveText("7");
  await click("Takes");
  await click("Transcribe to tab");
  await page.getByRole("dialog").getByText("Add to song").click();
  await click("Add Verse · 2 bars");
  await expect(page.locator(".songHeader")).toContainText("42 bars");
  await click("Undo");
  await expect(page.locator(".songHeader")).toContainText("40 bars");
  await click("Riff tab");
  await expect(page.locator('[data-cell="2-1"]')).toHaveText("7");
  await click("Undo");
  await expect(page.getByText("Try E5 · G5 · A5 · G5")).toBeVisible();
  await click("Takes");
  expect((await original(page)).equals(bytes)).toBe(true);
});

test("capture locally, loop a selection and reopen the unchanged original from Song", async ({
  page,
}) => {
  test.setTimeout(50000);
  const requests: string[] = [];
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) requests.push(r.url());
  });
  await page.getByText(/Count-in · .* BPM/).click();
  await page.getByText("Record", { exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("status")).toContainText(
    "Count-in",
  );
  await expect(page.getByText("Recording · 0:20")).toBeVisible({
    timeout: 26000,
  });
  await page.getByText("Stop recording").click();
  const bytes = await original(page);
  expect(bytes.length).toBeGreaterThan(1000);
  expect(await page.evaluate("mic.readyState")).toBe("ended");
  const start = page.getByLabel("Trim start"),
    end = page.getByLabel("Trim end");
  await start.focus();
  await start.fill("2");
  await start.blur();
  await end.focus();
  await end.fill("6");
  await end.blur();
  await page.evaluate(() => {
    const play = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      Object.assign(window, {
        bounds: [this.loop, this.loopStart, this.loopEnd, args[1]],
      });
      play.apply(this, args);
    };
  });
  await page.getByText("Repeat", { exact: true }).click();
  await page.getByText("Play take").click();
  expect(await page.evaluate("bounds")).toEqual([true, 2, 6, 2]);
  await page.getByLabel("Attach to section").selectOption({ index: 1 });
  await expect(page.getByText("Delete take")).toBeEnabled();
  expect(requests).toEqual([]);
  await page.reload();
  const linked = page.getByRole("button", { name: /^Take \d/ });
  await linked.click();
  await expect(start).toHaveValue("2");
  await expect(end).toHaveValue("6");
  expect((await original(page)).equals(bytes)).toBe(true);
  page.once("dialog", (d) => d.accept());
  await page.getByText("Delete take").click();
  await expect(start).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByLabel("Select position 1", { exact: true }),
  ).toBeVisible();
  await expect(linked).toHaveCount(0);
  await page.getByRole("button", { name: "Takes" }).click();
  await expect(page.getByLabel("My takes")).toHaveCount(0);
});

test("denied, interrupted and unsaved recordings preserve the prior take and song", async ({
  page,
}) => {
  const record = page.getByText("Record", { exact: true });
  await record.click();
  await expect(page.getByText("Recording · 0:01")).toBeVisible();
  await page.getByText("Stop recording").click();
  const bytes = await original(page);
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (value, key) {
      if (String(key).startsWith("take:"))
        throw new DOMException("full", "QuotaExceededError");
      return put.call(this, value, key);
    };
  });
  await record.click();
  await expect(page.getByText("Recording · 0:01")).toBeVisible();
  await page.evaluate('mic.dispatchEvent(new Event("ended"))');
  await expect(page.getByText(/Recording interrupted/)).toBeVisible();
  await expect(page.getByText("Retry save")).toBeVisible();
  expect((await original(page)).length).toBeGreaterThan(0);
  await page.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      throw new DOMException("denied", "NotAllowedError");
    };
  });
  await record.click();
  await expect(page.getByText(/Microphone access denied/)).toBeVisible();
  await page.reload();
  await expect(
    page.getByLabel("Select position 1", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Takes" }).click();
  expect((await original(page)).equals(bytes)).toBe(true);
});
