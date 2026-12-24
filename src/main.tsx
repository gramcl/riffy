import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { openDB } from "idb";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/bricolage-grotesque";
import "./style.css";
import { App } from "./App";
import { fresh } from "./music";
import { librarySchema, playerSchema } from "./personal";
import type { LocalData } from "./App";
import { projects } from "./projects";
import "./projects.css";

async function start() {
  const local: LocalData = {};
  const root = createRoot(document.getElementById("root")!);
  try {
    const db = await openDB("riffy", 1, {
      upgrade(db) {
        db.createObjectStore("scores");
      },
    });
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
    const manager = projects(db, (session) => {
      root.render(
        <StrictMode>
          <App
            initial={session.initial}
            save={session.save}
            local={{ ...local, takes: session.takes }}
            workspace={{ manager, session }}
          />
        </StrictMode>,
      );
      window.scrollTo(0, 0);
    });
    await manager.open(await manager.initialize());
  } catch {
    /* Keep unreadable storage untouched. */
    root.render(
      <StrictMode>
        <App initial={fresh()} local={local} />
      </StrictMode>,
    );
  }
}
void start();
