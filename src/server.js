import { pathToFileURL } from "node:url";
import path from "node:path";
import { createApp } from "./http/app.js";
import { loadConfig } from "./config.js";

export function startServer(options = {}) {
  const port = options.port ?? loadConfig().port;
  const host = options.host ?? "0.0.0.0";
  const app = options.app ?? createApp();

  app.listen(port, host, () => {
    console.log(`Server listening on http://${host}:${port}`);
  });
  return app;
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (entryPath && import.meta.url === pathToFileURL(entryPath).href) {
  startServer();
}
