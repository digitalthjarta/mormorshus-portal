import { serve } from "@hono/node-server";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { loadConfig, loadOptions } from "./config.ts";
import { createMockClient, createRestClient, type HaClient } from "./ha.ts";
import { loadInfo } from "./info.ts";
import { createApp } from "./app.ts";
import { mockStates } from "./mock-states.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const contentDir = process.env.CONTENT_DIR ?? join(root, "content");

const cfg = loadConfig(join(contentDir, "portal.yaml"));
const options = loadOptions(process.env.OPTIONS_PATH ?? "/data/options.json");
const info = loadInfo(join(contentDir, "info"), options);

let ha: HaClient;
if (process.env.SUPERVISOR_TOKEN) {
  ha = createRestClient("http://supervisor/core/api", process.env.SUPERVISOR_TOKEN);
  console.log("Ansluter till Home Assistant via Supervisor");
} else if (process.env.HA_URL && process.env.HA_TOKEN) {
  ha = createRestClient(`${process.env.HA_URL.replace(/\/+$/, "")}/api`, process.env.HA_TOKEN);
  console.log(`Ansluter till Home Assistant på ${process.env.HA_URL}`);
} else if (process.env.NODE_ENV === "production") {
  console.error("Ingen Home Assistant hittades (SUPERVISOR_TOKEN saknas). Är homeassistant_api påslaget?");
  process.exit(1);
} else {
  ha = createMockClient(mockStates(cfg, info.flatMap((p) => p.placeholders)));
  console.log("Ingen HA konfigurerad: kör mot låtsas-HA (sätt HA_URL och HA_TOKEN i .env)");
}

const app = createApp({
  cfg,
  options,
  ha,
  info,
  infoImgRoot: join(contentDir, "info", "img"),
  webRoot: join(root, "dist", "web"),
});

const port = Number(process.env.PORT ?? 8080);
const server = serve({ fetch: app.fetch, port, hostname: "0.0.0.0" }, () => console.log(`Portalen lyssnar på :${port}`));

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => server.close(() => process.exit(0)));
}
