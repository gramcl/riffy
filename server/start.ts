import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { api } from "./api.ts";
api.use("*", serveStatic({ root: "./dist" }));
serve({ fetch: api.fetch, port: Number(process.env.PORT || 3000) });
