import type { IDBPDatabase } from "idb";
import { backup, fresh, restore, type Project } from "./music";
import { takeSchema, type Take, type TakeStore } from "./takes";

type Entry = {
  key: string;
  updated: number;
  archived: boolean;
  score: ReturnType<typeof backup>;
};
export type History = { past: Project[]; future: Project[] };
export type Session = {
  key: string;
  initial: Project;
  save: (p: Project) => Promise<unknown>;
  takes: TakeStore;
  history?: History;
};
const scope = (prefix: string) => IDBKeyRange.bound(prefix, prefix + "\uffff");
const entry = (score: Project): Entry => ({
  key: crypto.randomUUID(),
  updated: Date.now(),
  archived: false,
  score: backup(score),
});

// The local slot is independent of the score ID: importing the same file twice
// must never make two projects share their takes or overwrite each other.
export function projects(
  db: IDBPDatabase,
  display: (session: Session) => void,
) {
  const histories = new Map<string, History>();
  async function initialize() {
    const tx = db.transaction("scores", "readwrite"),
      store = tx.store;
    const active = await store.get("active");
    if (active) return active as string;
    const old = await store.get("current");
    const first = entry(old === undefined ? fresh() : restore(old));
    const takes = (await store.getAll(scope("take:"))).map((t) =>
      takeSchema.parse(t),
    );
    await Promise.all([
      store.add(first, "project:" + first.key),
      store.put(first.key, "active"),
      ...takes.flatMap((t) => [
        store.add(t, `take:${first.key}:${t.id}`),
        store.delete(`take:${t.id}`),
      ]),
      store.delete("current"),
      tx.done,
    ]);
    return first.key;
  }
  async function list(): Promise<Entry[]> {
    const entries: Entry[] = await db.getAll("scores", scope("project:"));
    return entries.sort((a, b) => b.updated - a.updated);
  }
  async function recordings(key: string) {
    const items = await db.getAll("scores", scope(`take:${key}:`));
    return items
      .map((t) => takeSchema.parse(t))
      .sort((a, b) => b.created - a.created);
  }
  function show(record: Entry, initial: Project, takes: Take[]) {
    const key = record.key;
    display({
      key,
      initial,
      history: histories.get(key),
      save: (p) =>
        db.put(
          "scores",
          { ...record, archived: false, updated: Date.now(), score: backup(p) },
          "project:" + key,
        ),
      takes: {
        initial: takes,
        put: (t) => db.put("scores", t, `take:${key}:${t.id}`),
        remove: (id) => db.delete("scores", `take:${key}:${id}`),
      },
    });
  }
  async function open(key: string) {
    const record: Entry = await db.get("scores", "project:" + key);
    const initial = restore(record.score);
    const takes = await recordings(key);
    await db.put("scores", key, "active");
    show(record, initial, takes);
  }
  async function create(p: Project, takes: Take[] = []) {
    const initial = { ...p, id: crypto.randomUUID() };
    const record = entry(initial);
    const tx = db.transaction("scores", "readwrite");
    await Promise.all([
      tx.store.add(record, "project:" + record.key),
      tx.store.put(record.key, "active"),
      ...takes.map((t) => tx.store.add(t, `take:${record.key}:${t.id}`)),
      tx.done,
    ]);
    show(record, initial, takes);
  }
  async function archive(key: string, archived: boolean) {
    const tx = db.transaction("scores", "readwrite");
    const record = await tx.store.get("project:" + key);
    await tx.store.put({ ...record, archived }, "project:" + key);
    await tx.done;
  }
  return { initialize, open, list, create, archive, recordings, histories };
}
export type Projects = ReturnType<typeof projects>;

// A length-prefixed manifest followed by the original blobs avoids expanding
// audio into base64 strings. Validate the whole file before writing anything.
async function checksum(blob: Blob) {
  const hash = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(hash), (v) =>
    v.toString(16).padStart(2, "0"),
  ).join("");
}
export async function bundle(project: Project, takes: Take[]) {
  const recordings = [];
  for (const { audio, ...metadata } of takes)
    recordings.push({
      ...metadata,
      type: audio.type || "audio/webm",
      size: audio.size,
      hash: await checksum(audio),
    });
  const manifest = new Blob([
    JSON.stringify({ riffy: 1, score: backup(project), recordings }),
  ]);
  const header = new DataView(new ArrayBuffer(4));
  header.setUint32(0, manifest.size);
  return new Blob([header.buffer, manifest, ...takes.map((t) => t.audio)], {
    type: "application/octet-stream",
  });
}
export async function unpack(file: Blob) {
  const size = new DataView(await file.slice(0, 4).arrayBuffer()).getUint32(0);
  let offset = 4 + size;
  if (size > 16 * 1024 * 1024 || offset > file.size)
    throw Error("Invalid manifest");
  const data = JSON.parse(await file.slice(4, offset).text());
  if (data.riffy !== 1 || !Array.isArray(data.recordings))
    throw Error("Unknown format");
  const project = restore(data.score);
  const takes: Take[] = [];
  for (const item of data.recordings) {
    if (
      !Number.isSafeInteger(item.size) ||
      item.size <= 0 ||
      offset + item.size > file.size ||
      !/^audio\//i.test(item.type)
    )
      throw Error("Invalid recording");
    const audio = file.slice(offset, offset + item.size, item.type);
    offset += item.size;
    if ((await checksum(audio)) !== item.hash) throw Error("Damaged recording");
    const t = takeSchema.parse({ ...item, audio });
    if (
      (t.end !== undefined && t.end <= t.start) ||
      takes.some((other) => other.id === t.id)
    )
      throw Error("Invalid take");
    takes.push(t);
  }
  if (offset !== file.size) throw Error("Unexpected audio");
  return { project, takes };
}
