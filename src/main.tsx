import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { openDB } from "idb";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/bricolage-grotesque";
import "./style.css";
import { App } from "./App";
import { backup, fresh, restore, type Project } from "./music";

async function start() {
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
  } catch {
    /* Keep unreadable storage untouched. */
  }
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <App initial={initial} save={save} />
    </StrictMode>,
  );
}
void start();
