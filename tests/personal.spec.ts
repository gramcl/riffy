import { test, expect } from "@playwright/test";
import type { Turn } from "../src/teacher";

test("find a saved idea by key and tempo, preview its first two bars and edit only the song copy", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  for (const [i, key] of ["E", "E", "G", "D", "A"].entries()) {
    if (i) await click("Clear");
    await page.getByLabel("Type chords").fill(`${key} A B7`);
    await click("Add chords");
    await page.getByLabel("Tempo").fill(String(80 + i * 10));
    await page.getByLabel("Tempo").blur();
    await click("Clip library");
    if (i) await click("Save a clip");
    await page.getByLabel("Clip name").fill(`Idea ${i}`);
    await page.getByLabel("Key", { exact: true }).fill(key);
    await page.getByLabel("Tags").fill("blues");
    await click("Save to library");
    await expect(page.locator("dialog article")).toHaveCount(i + 1);
    await click("Close");
  }
  await page.reload();
  await page.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.buffer!.getChannelData(0).some((v) => Math.abs(v) > 0.001))
        document.body.dataset.heard = `${this.buffer!.duration}:${this.loop}`;
      start.apply(this, args);
    };
  });
  await click("Clip library");
  await page.getByLabel("Filter by key").selectOption("E");
  await expect(page.locator("dialog article")).toHaveCount(2);
  await page.getByLabel("Search clips").fill("80 blues standard strum");
  await click("Preview");
  await expect(page.locator("body")).toHaveAttribute("data-heard", "6:false");
  await click("Copy to song");
  await expect(page.getByLabel("Tempo")).toHaveValue("120");
  await page.getByLabel("Chord at bar 1").selectOption("G");
  await click("Clip library");
  await expect(page.getByRole("article", { name: "Idea 0" })).toContainText(
    "E A B7",
  );
});

test("preferences restrict the next request without sharing clips or history", async ({
  page,
}) => {
  const requests: Turn[] = [];
  page.on("request", (r) => {
    if (r.url().endsWith("/api/teacher")) requests.push(r.postDataJSON());
  });
  const click = (name: string) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.goto("/");
  await click("Try an example");
  await click("Clip library");
  await page.getByLabel("Clip name").fill("Private melody");
  await click("Save to library");
  await click("Close");
  await click("Player profile");
  await page.getByLabel("Open shapes only").check();
  await click("Close");
  await page.reload();
  await page.getByLabel("Fingering limit").selectOption("Up to 2 fingers");
  await click("Where could this go?");
  await expect(page.getByText(/No other shapes fit/)).toBeVisible();
  await click("Remove finger limit");
  await expect(page.locator(".listen")).toHaveCount(3);
  expect(requests[1].available.every((id) => id.endsWith("-open"))).toBe(true);
  expect(requests[1].available).toContain("dmaj7-open");
  await click("Player profile");
  await page.getByLabel("Loop endings").selectOption("Practising");
  await page.getByLabel("Open shapes only").uncheck();
  await click("Close");
  await click("Where could this go?");
  await expect(page.locator(".listen")).toHaveCount(3);
  expect(requests[2].available).toContain("bm-movable");
  expect(JSON.stringify(requests)).not.toMatch(
    /Private melody|Practising|Loop endings|lessons|progress/,
  );
  await page.reload();
  await click("Player profile");
  await expect(page.getByLabel("Loop endings")).toHaveValue("Practising");
  page.once("dialog", (d) => d.accept());
  await click("Clear lesson history");
  await expect(page.locator("dialog article")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".bar b")).toHaveText(["Em", "C", "G"]);
  await click("Player profile");
  await expect(page.getByText(/start tracking concepts/)).toBeVisible();
  await click("Close");
  await click("Clip library");
  await expect(
    page.getByRole("article", { name: "Private melody" }),
  ).toBeVisible();
});
