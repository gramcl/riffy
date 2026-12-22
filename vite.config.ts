import { defineConfig } from "vite";
import { getRequestListener } from "@hono/node-server";
import { api } from "./server/api.ts";

export default defineConfig({
  plugins: [
    {
      name: "riffy-teacher",
      configureServer(server) {
        const handle = getRequestListener(api.fetch);
        server.middlewares.use((req, res, next) => {
          if (req.url === "/api/teacher") return handle(req, res);
          next();
        });
      },
    },
  ],
});
