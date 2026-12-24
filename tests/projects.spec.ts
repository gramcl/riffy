import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { backup, example } from "../src/music";
import { exampleSong } from "../src/song";
import { backbeat } from "../src/band";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function download(page: Page, name: string) {
  const event = page.waitForEvent("download");
  await button(page, name).click();
  return readFile(await (await event).path());
}

test("migrate a score and take, duplicate, archive and restore independently", async ({
  page,
  browser,
  baseURL,
}) => {
  const song = { ...exampleSong(), band: backbeat };
  const score = backup({ ...example(), title: "Night drive", song });
  await page.addInitScript((data) => {
    if (sessionStorage.seeded) return;
    sessionStorage.seeded = "1";
    const request = indexedDB.open("riffy", 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore("scores");
      store.put(data, "current");
      store.put(
        {
          audio: new Blob(["original bytes"], { type: "audio/webm" }),
          id: "old",
          created: 1,
          name: "Old take",
          start: 0.2,
          end: 1.5,
          sectionId: data.song!.sections[0].id,
        },
        "take:old",
      );
    };
  }, score);
  await page.goto("/");
  const click = (name: string) => button(page, name).click();
  await click("Old take");
  expect((await download(page, "Download original")).toString()).toBe(
    "original bytes",
  );
  await click("Close");
  await click("Projects");
  await click("Backup & export");
  const buffer = await download(page, "Download full backup");
  await click("Recent");
  await click("Duplicate with takes");
  await expect(page.getByLabel("Project title")).toHaveValue(
    "Night drive copy",
  );
  await click("Old take");
  page.once("dialog", (d) => d.accept());
  await click("Delete take");
  await expect(page.getByLabel("My takes")).toHaveCount(0);
  await click("Close");
  await click("Projects");
  await click("Archive");
  await click("Archived");
  await click("Unarchive");
  await click("Recent");
  await click("Open");
  await expect(page.getByLabel("Project title")).toHaveValue("Night drive");
  await page.reload();
  await expect(button(page, "Old take")).toBeVisible();
  const clean = await browser.newPage({ baseURL });
  await clean.goto("/");
  await button(clean, "Projects").click();
  await button(clean, "Backup & export").click();
  const restore = (data: Buffer) =>
    clean.getByLabel("Restore project file").setInputFiles({
      name: "test.riffy",
      mimeType: "application/octet-stream",
      buffer: data,
    });
  const damaged = Buffer.from(buffer);
  damaged[damaged.length - 1] ^= 1;
  await restore(damaged);
  await expect(clean.getByRole("alert")).toContainText("unchanged");
  await restore(buffer);
  await expect(clean.getByLabel("Project title")).toHaveValue("Night drive");
  expect(JSON.parse((await download(clean, "Export")).toString()).song).toEqual(
    song,
  );
  await button(clean, "Old take").click();
  expect((await download(clean, "Download original")).toString()).toBe(
    "original bytes",
  );
  await button(clean, "Close").click();
  await button(clean, "Projects").click();
  await expect(clean.getByRole("article")).toHaveCount(1);
  await clean.close();
});

test("save a capo-relative slide, share the sound and notes, then switch without leaking undo", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const click = (name: string) => button(page, name).click();
  await click("Riff tab");
  await click("Sound controls");
  await page.getByLabel("Capo").selectOption("2");
  await page.getByLabel("Tuning").selectOption("Drop C");
  await click("Fret 3");
  await page.getByLabel("Technique").selectOption("slide");
  await page.getByLabel("Target fret").selectOption("7");
  await page.getByLabel("Picking").selectOption("soft");
  await click("Projects");
  await page.getByLabel("Project name", { exact: true }).fill("Glide");
  await click("Rename");
  await page.getByLabel("New project name").fill("Second");
  await click("Create");
  await expect(page.getByLabel("Project title")).toHaveValue("Second");
  await click("Try an example");
  await click("Undo");
  await expect(button(page, "Undo")).toBeDisabled();
  await click("Projects");
  await click("Open");
  await expect(page.getByLabel("Project title")).toHaveValue("Glide");
  await click("Undo");
  await expect(page.getByLabel("Project title")).toHaveValue("Untitled idea");
  await click("Redo");
  await expect(page.locator(".saved")).toHaveText("Saved locally");
  await page.reload();
  await expect(page.getByLabel("Target fret")).toHaveValue("7");
  await click("Projects");
  await click("Backup & export");
  const text = (await download(page, "Text sheet")).toString();
  expect(text).toContain("Capo 2");
  expect(text).toContain("C|3/7s");
  const midi = await download(page, "MIDI notes");
  expect(midi.subarray(0, 4).toString()).toBe("MThd");
  expect(midi.includes(Buffer.from([0x90, 41]))).toBe(true);
  expect(midi.includes(Buffer.from([0x90, 45]))).toBe(true);
  const audio = await download(page, "WAV audio");
  expect(audio.length).toBe(44 + 5 * 24000 * 4);
  expect(audio.subarray(44).some(Boolean)).toBe(true);
  expect(
    await page
      .locator("dialog")
      .evaluate((d) => d.scrollWidth <= d.clientWidth),
  ).toBe(true);
});
