import { readFileSync, existsSync } from "node:fs";
import { parse } from "yaml";

export type Season = "heat" | "cool";
export type SeasonMode = "auto" | Season;

export type Action = { action: string; data: Record<string, unknown> };

export type Preset = {
  id: string;
  name: string;
  description?: string;
  icon?: string;
  heat?: Action[];
  cool?: Action[];
};

// temperature: optional sensor that shows the current temperature for this row,
// for devices without their own reading (e.g. a radiator on a smart switch).
export type Entry = { entity: string; name: string; temperature?: string };

export type PortalConfig = {
  house_name: string;
  public_url: string;
  timezone: string;
  step_delay_ms: number;
  season: { mode: SeasonMode; cool_months: number[] };
  climate: Entry[];
  sensors: Entry[];
  presets: Preset[];
  broadband?: { switch: string; total_days: number; warn_days: number };
};

export type AddonOptions = {
  season?: SeasonMode;
  private_info: { title: string; text: string }[];
};

const ID = /^[a-z0-9_-]+$/;
const ENTITY = /^[a-z_]+\.[a-z0-9_]+$/;
const ACTION = /^[a-z_]+\.[a-z_]+$/;

function fail(msg: string): never {
  throw new Error(`portal.yaml: ${msg}`);
}

function entries(raw: unknown, key: string): Entry[] {
  if (raw == null) return [];
  if (!Array.isArray(raw)) fail(`${key} måste vara en lista`);
  return raw.map((e, i) => {
    if (typeof e?.entity !== "string" || !ENTITY.test(e.entity)) fail(`${key}[${i}].entity saknas eller är ogiltig`);
    if (e.temperature != null && (typeof e.temperature !== "string" || !ENTITY.test(e.temperature))) {
      fail(`${key}[${i}].temperature är ogiltig`);
    }
    return { entity: e.entity, name: String(e.name ?? e.entity), temperature: e.temperature };
  });
}

function actions(raw: unknown, where: string): Action[] | undefined {
  if (raw == null) return undefined;
  if (!Array.isArray(raw)) fail(`${where} måste vara en lista`);
  return raw.map((a, i) => {
    if (typeof a?.action !== "string" || !ACTION.test(a.action)) fail(`${where}[${i}].action är ogiltig`);
    const data = (a.data ?? {}) as Record<string, unknown>;
    const ids = Array.isArray(data.entity_id) ? data.entity_id : [data.entity_id];
    if (!ids.every((id) => typeof id === "string" && ENTITY.test(id))) fail(`${where}[${i}].data.entity_id är ogiltig`);
    return { action: a.action, data };
  });
}

export function parseConfig(text: string): PortalConfig {
  const raw = parse(text) ?? {};
  const mode = raw.season?.mode ?? "auto";
  if (!["auto", "heat", "cool"].includes(mode)) fail("season.mode måste vara auto, heat eller cool");

  if (!Array.isArray(raw.presets) || raw.presets.length === 0) fail("presets saknas");
  const seen = new Set<string>();
  const presets: Preset[] = raw.presets.map((p: any, i: number) => {
    if (typeof p?.id !== "string" || !ID.test(p.id)) fail(`presets[${i}].id är ogiltig`);
    if (seen.has(p.id)) fail(`presets: id ${p.id} finns två gånger`);
    seen.add(p.id);
    const preset: Preset = {
      id: p.id,
      name: String(p.name ?? p.id),
      description: p.description ? String(p.description) : undefined,
      icon: p.icon ? String(p.icon) : undefined,
      heat: actions(p.heat, `presets.${p.id}.heat`),
      cool: actions(p.cool, `presets.${p.id}.cool`),
    };
    if (!preset.heat && !preset.cool) fail(`presets.${p.id} behöver heat och/eller cool`);
    return preset;
  });

  let broadband: PortalConfig["broadband"];
  if (raw.broadband) {
    if (typeof raw.broadband.switch !== "string" || !ENTITY.test(raw.broadband.switch)) fail("broadband.switch är ogiltig");
    broadband = {
      switch: raw.broadband.switch,
      total_days: Number(raw.broadband.total_days ?? 180),
      warn_days: Number(raw.broadband.warn_days ?? 14),
    };
  }

  return {
    house_name: String(raw.house_name ?? "Huset"),
    public_url: String(raw.public_url ?? "http://portal.local/"),
    timezone: String(raw.timezone ?? "Europe/Stockholm"),
    step_delay_ms: Number(raw.step_delay_ms ?? 300),
    season: { mode, cool_months: (raw.season?.cool_months ?? [6, 7, 8]).map(Number) },
    climate: entries(raw.climate, "climate"),
    sensors: entries(raw.sensors, "sensors"),
    presets,
    broadband,
  };
}

export function loadConfig(path: string): PortalConfig {
  return parseConfig(readFileSync(path, "utf8"));
}

// /data/options.json is written by the Supervisor from the add-on's options in the HA UI.
export function loadOptions(path: string): AddonOptions {
  if (!existsSync(path)) return { private_info: [] };
  const raw = JSON.parse(readFileSync(path, "utf8"));
  const season = ["auto", "heat", "cool"].includes(raw.season) ? (raw.season as SeasonMode) : undefined;
  const private_info = Array.isArray(raw.private_info)
    ? raw.private_info
        .filter((p: any) => p?.title && p?.text)
        .map((p: any) => ({ title: String(p.title), text: String(p.text) }))
    : [];
  return { season, private_info };
}
