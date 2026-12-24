import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { openDB } from "idb";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/bricolage-grotesque";
import "./style.css";
import { App } from "./App";
import { backup, fresh, restore, type Project } from "./music";
import { librarySchema, playerSchema } from "./personal";
import type { LocalData } from "./App";

async function start() {
  const local: LocalData = {};
  let initial = fresh(),
    save: ((p: Project) => Promise<unknown>) | undefined;
  try {
    const db = await openDB("riffy", 1, {
      upgrade(db) {
        db.createObjectStore("scores");
      },
    });
    const data = await db.get("scores", "current");
    if (data !== undefined) initial = restore(data);
    save = (p) => db.put("scores", backup(p), "current");
    const library = librarySchema
      .optional()
      .safeParse(await db.get("scores", "library"));
    if (library.success)
      local.library = {
        initial: library.data ?? [],
        save: (value) => db.put("scores", value, "library"),
      };
    const player = playerSchema
      .optional()
      .safeParse(await db.get("scores", "player"));
    if (player.success)
      local.player = {
        initial: player.data,
        save: (value) => db.put("scores", value, "player"),
      };
  } catch {
    /* Keep unreadable storage untouched. */
  }
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App initial={initial} save={save} local={local} />
    </StrictMode>,
  );
}
void start();
