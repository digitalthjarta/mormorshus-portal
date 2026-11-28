import { Hono, type Context } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import { getConnInfo } from "@hono/node-server/conninfo";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import QRCode from "qrcode";
import type { AddonOptions, PortalConfig } from "./config.ts";
import type { HaClient } from "./ha.ts";
import { fillPlaceholders, pagesFor, type InfoPage } from "./info.ts";
import { msg, pickLang, tr } from "./i18n.ts";
import { activePreset, applyPreset, currentSeason, entityIds, actionsFor, readStates } from "./presets.ts";

export type AppDeps = {
  cfg: PortalConfig;
  options: AddonOptions;
  ha: HaClient;
  info: InfoPage[];
  webRoot?: string;
  infoImgRoot?: string;
  now?: () => Date;
};

const num = (v: unknown): number | null => (v == null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const unavailable = (state?: string) => !state || state === "unavailable" || state === "unknown";

export function createApp(deps: AppDeps) {
  const { cfg, options, ha, info } = deps;
  const now = deps.now ?? (() => new Date());
  const seasonMode = options.season ?? cfg.season.mode;
  const season = () => currentSeason(seasonMode, cfg.season.cool_months, cfg.timezone, now());

  // One change at a time, so two guests pressing buttons don't interleave HA calls.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => {});
    return run;
  };

  // Small per-IP limit on changes.
  const hits = new Map<string, number[]>();
  const limited = (ip: string) => {
    const t = Date.now();
    const recent = (hits.get(ip) ?? []).filter((x) => t - x < 60_000);
    recent.push(t);
    hits.set(ip, recent);
    return recent.length > 30;
  };

  const app = new Hono();
  const langOf = (c: Context) => pickLang(c.req.query("lang"), c.req.header("accept-language"));

  app.use("*", async (c, next) => {
    await next();
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "no-referrer");
    c.header("X-Frame-Options", "DENY");
  });

  // Changes need a JSON body (forces a CORS preflight from other sites, which we never allow)
  // and, when the browser sends one, an Origin that matches this host.
  app.use("/api/*", async (c, next) => {
    if (c.req.method !== "POST") return next();
    if (!c.req.header("content-type")?.includes("application/json")) return c.json({ error: msg("badType", langOf(c)) }, 415);
    const origin = c.req.header("origin");
    if (origin && new URL(origin).host !== c.req.header("host")) return c.json({ error: msg("badOrigin", langOf(c)) }, 403);
    let ip = "local";
    try {
      ip = getConnInfo(c).remote.address ?? ip;
    } catch {}
    if (limited(ip)) return c.json({ error: msg("tooMany", langOf(c)) }, 429);
    return next();
  });

  app.get("/healthz", (c) => c.text("ok"));

  app.get("/api/status", async (c) => {
    const lang = langOf(c);
    const s = season();
    const ids = [
      ...cfg.climate.flatMap((e) => (e.temperature ? [e.entity, e.temperature] : [e.entity])),
      ...cfg.sensors.map((e) => e.entity),
      ...cfg.presets.flatMap((p) => actionsFor(p, s).flatMap(entityIds)),
      ...(cfg.broadband ? [cfg.broadband.switch] : []),
    ];
    const states = await readStates(ha, ids);

    const bb = cfg.broadband ? states.get(cfg.broadband.switch) : undefined;
    const daysLeft = bb ? num(bb.attributes.days_left) : null;

    return c.json({
      house: tr(cfg.house_name, lang),
      season: s,
      seasonAuto: seasonMode === "auto",
      activePreset: activePreset(cfg.presets, s, states),
      presets: cfg.presets.map(({ id, name, description, icon }) => ({
        id,
        name: tr(name, lang),
        description: description && tr(description, lang),
        icon,
      })),
      climate: cfg.climate.map((e, i) => {
        const st = states.get(e.entity);
        const temp = e.temperature ? states.get(e.temperature) : undefined;
        return {
          id: i,
          name: tr(e.name, lang),
          available: !unavailable(st?.state),
          mode: st?.state ?? null,
          current: temp ? (unavailable(temp.state) ? null : num(temp.state)) : num(st?.attributes.current_temperature),
          target: num(st?.attributes.temperature),
        };
      }),
      sensors: cfg.sensors.map((e) => {
        const st = states.get(e.entity);
        return {
          name: tr(e.name, lang),
          value: unavailable(st?.state) ? null : (st?.state ?? null),
          unit: (st?.attributes.unit_of_measurement as string | undefined) ?? null,
        };
      }),
      broadband: cfg.broadband
        ? {
            available: !unavailable(bb?.state),
            on: bb?.state === "on",
            daysLeft,
            totalDays: cfg.broadband.total_days,
            endDate: (bb?.attributes.end_date as string | null | undefined) ?? null,
            warn: daysLeft != null && daysLeft <= cfg.broadband.warn_days,
          }
        : null,
    });
  });

  app.post("/api/preset/:id", async (c) => {
    const preset = cfg.presets.find((p) => p.id === c.req.param("id"));
    if (!preset) return c.json({ error: msg("unknownPreset", langOf(c)) }, 404);
    const result = await serial(() => applyPreset(ha, cfg, preset, season()));
    return c.json(result, result.ok ? 200 : 502);
  });

  // Turns one "Just nu" row on or off, independent of the presets.
  // Off is turn_off. On is the season's mode (cool in summer if the device has it, else heat).
  app.post("/api/climate/:id", async (c) => {
    const entry = cfg.climate[Number(c.req.param("id"))];
    if (!/^\d+$/.test(c.req.param("id")) || !entry) return c.json({ error: msg("unknownDevice", langOf(c)) }, 404);
    const body = await c.req.json().catch(() => null);
    if (typeof body?.on !== "boolean") return c.json({ error: "Ange on: true/false" }, 400);
    const [domain] = entry.entity.split(".");
    try {
      await serial(async () => {
        if (!body.on || domain !== "climate") {
          return ha.callService(domain, body.on ? "turn_on" : "turn_off", { entity_id: entry.entity });
        }
        const st = await ha.getState(entry.entity);
        const modes = Array.isArray(st?.attributes.hvac_modes) ? st.attributes.hvac_modes.map(String) : [];
        const mode = season() === "cool" && modes.includes("cool") ? "cool" : modes.length && !modes.includes("heat") ? modes.find((m) => m !== "off") : "heat";
        return ha.callService("climate", "set_hvac_mode", { entity_id: entry.entity, hvac_mode: mode ?? "heat" });
      });
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ ok: false, errors: [e instanceof Error ? e.message : String(e)] }, 502);
    }
  });

  app.post("/api/broadband", async (c) => {
    if (!cfg.broadband) return c.json({ error: msg("noBroadband", langOf(c)) }, 404);
    const body = await c.req.json().catch(() => null);
    if (typeof body?.on !== "boolean") return c.json({ error: "Ange on: true/false" }, 400);
    const entity = cfg.broadband.switch;
    try {
      await serial(() => ha.callService("switch", body.on ? "turn_on" : "turn_off", { entity_id: entity }));
      return c.json({ ok: true });
    } catch (e) {
      return c.json({ ok: false, errors: [e instanceof Error ? e.message : String(e)] }, 502);
    }
  });

  app.get("/api/info", (c) =>
    c.json(pagesFor(info, langOf(c)).map(({ slug, title, summary, icon }) => ({ slug, title, summary, icon }))),
  );
  app.get("/api/info/:slug", async (c) => {
    const lang = langOf(c);
    const page = pagesFor(info, lang).find((p) => p.slug === c.req.param("slug"));
    if (!page) return c.json({ error: msg("noPage", lang) }, 404);
    const { slug, title, summary, icon } = page;
    c.header("Cache-Control", "no-store");
    return c.json({ slug, title, summary, icon, html: await fillPlaceholders(page, ha) });
  });

  app.get("/qr", async (c) => {
    const svg = await QRCode.toString(cfg.public_url, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
    const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`);
    const house = esc(tr(cfg.house_name, "sv"));
    return c.html(`<!doctype html><html lang="sv"><head><meta charset="utf-8"><title>${house}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>body{font-family:system-ui,sans-serif;text-align:center;margin:3rem auto;max-width:28rem;color:#222}
h1{font-size:2rem;margin:0 0 .5rem}p{font-size:1.15rem;line-height:1.5}.qr{width:18rem;margin:1.5rem auto}
code{font-size:1.1rem}.en{color:#666}@media print{a{display:none}}</style></head><body>
<h1>${house}</h1><p>Värme, bredband och instruktioner för huset.<br>Anslut till husets wifi och skanna koden.</p>
<p lang="en" class="en">Heating, broadband and house instructions.<br>Join the house wifi and scan the code.</p>
<div class="qr">${svg}</div><p><code>${esc(cfg.public_url)}</code></p>
<p><a href="#" onclick="print();return false">Skriv ut / Print</a></p></body></html>`);
  });

  if (deps.infoImgRoot && existsSync(deps.infoImgRoot)) {
    app.use("/info-img/*", serveStatic({ root: deps.infoImgRoot, rewriteRequestPath: (p) => p.replace(/^\/info-img/, "") }));
  }

  if (deps.webRoot && existsSync(deps.webRoot)) {
    const root = deps.webRoot;
    app.use("/assets/*", async (c, next) => {
      await next();
      c.header("Cache-Control", "public, max-age=31536000, immutable");
    });
    app.use("*", serveStatic({ root }));
    const index = readFileSync(join(root, "index.html"), "utf8");
    app.get("*", (c) => (c.req.path.startsWith("/api/") ? c.json({ error: msg("notFound", langOf(c)) }, 404) : c.html(index)));
  }

  return app;
}
