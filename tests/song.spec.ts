import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("copy sketches into independent song sections on mobile", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await expect(page.locator(".startPaths button")).toHaveCount(4);
  await click("Chords");
  await click("Try an example");
  const tone = page.getByRole("slider", { name: "Tone" });
  await expect(tone).toBeHidden();
  await click("Sound controls");
  await expect(tone).toBeVisible();
  await click("Explore endings");
  await expect(page.locator(".teacher button").first()).toBeFocused();
  await click("Preview D");
  await expect(page.locator(".songCopy")).toBeHidden();
  await click("Reject");
  await page.getByText("Add to song", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "New section" })
    .selectOption("Chorus");
  await click("Add Chorus · 3 bars");
  await page.getByLabel("Chord at bar 1").selectOption("D");
  await click("Chords");
  await expect(page.locator(".bar b").first()).toHaveText("Em");
  await click("Riff tab");
  await click("Fret 7");
  await click("Riff variations");
  await expect(
    page.getByRole("group", { name: "Bar variations" }),
  ).toBeFocused();
  await page.getByText("Add to song", { exact: true }).click();
  await click("Add Verse · 2 bars");
  await expect(page.getByLabel("Bar 4, 1, string 6: fret 7")).toBeVisible();
  await click("Undo");
  await expect(page.locator(".orderRow")).toHaveCount(1);
  await expect(page.getByLabel("Chord at bar 1")).toHaveValue("D");
});

test("linked chorus, independent ending, reorder, reload and print from an exported song", async ({
  page,
}) => {
  await page.goto("/");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Song");
  await click("Try a 40-bar song");
  await expect(page.locator(".songHeader")).toContainText("40 bars · 100 s");
  await page.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      document.body.dataset.song = `${this.buffer!.duration}:${this.loop}`;
      start.apply(this, args);
    };
  });
  await click("Play");
  await expect(page.locator("body")).toHaveAttribute("data-song", "100:false");
  await click("Stop");
  await click("Select position 3");
  await expect(page.locator(".linkNotice")).toContainText("positions 3, 5");
  await page.getByLabel("Chord at bar 20").selectOption("Am");
  await click("Select position 5");
  await expect(page.getByLabel("Chord at bar 36")).toHaveValue("Am");
  await click("Make independent");
  await page.getByLabel("Chord at bar 36").selectOption("B7");
  await page.getByLabel("Section notes").fill("Let it ring");
  await page.getByLabel("Section notes").blur();
  await page
    .locator(".orderRow")
    .first()
    .dragTo(page.locator(".orderRow").nth(1));
  await expect(page.locator(".pickSection b").first()).toHaveText("Verse");
  await click("Move position 2 up");
  await expect(page.locator(".saved")).toHaveText("Saved locally");
  await page.reload();
  await click("Select position 5");
  await expect(page.getByLabel("Section notes")).toHaveValue("Let it ring");
  const download = page.waitForEvent("download");
  await click("Export");
  const buffer = await readFile(await (await download).path());
  await click("Remove occurrence");
  await expect(page.locator(".orderRow")).toHaveCount(5);
  await page
    .getByLabel("Open backup")
    .setInputFiles({ name: "song.json", mimeType: "application/json", buffer });
  await expect(page.locator(".orderRow")).toHaveCount(6);
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".songBoard")).toBeHidden();
  await expect(page.locator(".songSheet article h2")).toHaveText([
    /Intro · Bars 1–4/,
    /Verse · Bars 5–12/,
    /Chorus · Bars 13–20/,
    /Verse .*Repeat of 2/,
    /Chorus copy · Bars 29–36/,
    /Outro · Bars 37–40/,
  ]);
  const bars = page.locator(".sheetBars b");
  await expect(bars.nth(19)).toHaveText("Am");
  await expect(bars.nth(35)).toHaveText("B7");
});

test("assemble a mixed section on a narrow screen and keep the original sketches", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("Try an example");
  await click("Riff tab");
  await click("Fret 7");
  await click("Song");
  await click("Add chords (3)");
  await page.getByLabel("Rest bars at end").selectOption("1");
  await click("Append riff");
  await click("Repeat Verse at end");
  await expect(page.locator(".songHeader")).toContainText("12 bars · 30 s");
  await page.getByLabel("Chord at bar 7").selectOption("D");
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  await click("Chords");
  await expect(page.locator(".bar b").first()).toHaveText("Em");
  await click("Song");
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".sheetBars pre")).toHaveCount(4);
  await expect(page.locator(".sheetBars pre").first()).toContainText("E|7--");
  await expect(page.locator(".sheetBars>div").nth(3)).toContainText("Rest");
});

test("write in Song, audition a section, then vary an independent copy", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer!.getChannelData(0).some((v) => Math.abs(v) > 0.001))
        document.body.dataset.heard = `${this.buffer!.duration}:${this.loop}`;
      start.apply(this, args);
    };
  });
  await click("Song");
  await page.getByLabel("Section preset").selectOption("Chorus");
  await click("Write a chord progression");
  const entry = page.getByLabel("Section chords");
  await entry.fill("Em C G Dma");
  await expect(page.getByLabel("Complete Dmaj7")).toContainText("× × 0 2 2 2");
  await click("Hear Dmaj7");
  await expect(page.locator("body")).toHaveAttribute("data-heard", "2.5:false");
  await expect(page.locator(".orderRow")).toHaveCount(0);
  await click("Complete Dmaj7");
  await click("Add chords");
  await expect(page.getByLabel("Chord at bar 4")).toHaveValue("Dmaj7");
  await click("Select bar 4");
  await click("Edit groove");
  await click("Four downs");
  await expect(page.locator(".song .steps [data-stroke=Down]")).toHaveCount(4);
  await click("Write a new riff");
  await click("Bar 5, 1, string 6: empty");
  await click("Fret 3");
  await entry.fill("Bb7");
  await entry.press("Enter");
  await expect(page.getByLabel("Bar 6, 1, string 6: fret 3")).toBeVisible();
  await click("Copy Chorus independently");
  await click("Fret 7");
  await click("Play section");
  await expect(page.locator("body")).toHaveAttribute(
    "data-heard",
    "17.5:false",
  );
  await expect(page.locator(".now")).toHaveText("Bar 8");
  await click("Stop");
  await click("Select position 1");
  await expect(page.getByLabel("Bar 6, 1, string 6: fret 3")).toBeVisible();
  await expect(page.getByLabel("Chord at bar 5")).toHaveValue("Bb7");
  await click("Select position 2");
  await expect(page.getByLabel("Bar 13, 1, string 6: fret 7")).toBeVisible();
  expect(await page.evaluate(() => document.body.scrollWidth)).toBe(390);
  await click("Play");
  await expect(page.locator("body")).toHaveAttribute("data-heard", "35:false");
});
