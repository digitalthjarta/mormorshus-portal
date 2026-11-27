import type { Action, PortalConfig, Preset, Season, SeasonMode } from "./config.ts";
import type { HaClient, HaState } from "./ha.ts";

export function monthIn(timeZone: string, now: Date): number {
  return Number(new Intl.DateTimeFormat("en-US", { timeZone, month: "numeric" }).format(now));
}

export function currentSeason(mode: SeasonMode, coolMonths: number[], timeZone: string, now = new Date()): Season {
  if (mode !== "auto") return mode;
  return coolMonths.includes(monthIn(timeZone, now)) ? "cool" : "heat";
}

// A preset without a variant for the season falls back to the other one.
export function actionsFor(preset: Preset, season: Season): Action[] {
  return (season === "cool" ? (preset.cool ?? preset.heat) : (preset.heat ?? preset.cool)) ?? [];
}

export function entityIds(action: Action): string[] {
  const v = action.data.entity_id;
  return Array.isArray(v) ? v.map(String) : [String(v)];
}

const near = (a: unknown, b: unknown) => a != null && b != null && Math.abs(Number(a) - Number(b)) < 0.01;

// Does this entity's state already reflect the action?
// true/false when we can tell, undefined when the action can't be read back.
export function stateMatches(action: Action, s: HaState | null): boolean | undefined {
  if (!s) return false;
  const [, service] = action.action.split(".");
  const d = action.data;
  switch (service) {
    case "turn_off":
      return s.state === "off";
    case "turn_on":
      return s.state !== "off" && s.state !== "unavailable";
    case "set_hvac_mode":
      return s.state === d.hvac_mode;
    case "set_temperature":
      if (d.hvac_mode != null && s.state !== d.hvac_mode) return false;
      return d.temperature == null ? undefined : near(s.attributes.temperature, d.temperature);
    case "set_preset_mode":
      return s.attributes.preset_mode === d.preset_mode;
    case "set_fan_mode":
      return s.attributes.fan_mode === d.fan_mode;
    case "set_swing_mode":
      return s.attributes.swing_mode === d.swing_mode;
    case "set_value":
      return near(s.state, d.value);
    case "select_option":
      return s.state === d.option;
    default:
      return undefined;
  }
}

export async function readStates(ha: HaClient, ids: Iterable<string>): Promise<Map<string, HaState | null>> {
  const unique = [...new Set(ids)];
  const results = await Promise.all(unique.map((id) => ha.getState(id).catch(() => null)));
  return new Map(unique.map((id, i) => [id, results[i]]));
}

// The first preset whose every checkable action matches the current state.
export function activePreset(presets: Preset[], season: Season, states: Map<string, HaState | null>): string | null {
  for (const p of presets) {
    let checked = 0;
    let ok = true;
    for (const a of actionsFor(p, season)) {
      for (const id of entityIds(a)) {
        const m = stateMatches({ ...a, data: { ...a.data, entity_id: id } }, states.get(id) ?? null);
        if (m === undefined) continue;
        checked++;
        if (!m) ok = false;
      }
    }
    if (ok && checked > 0) return p.id;
  }
  return null;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Applies a preset's actions in order. One failing device does not stop the rest.
export async function applyPreset(
  ha: HaClient,
  cfg: PortalConfig,
  preset: Preset,
  season: Season,
): Promise<{ ok: boolean; errors: string[] }> {
  const errors: string[] = [];
  const list = actionsFor(preset, season);
  for (const [i, a] of list.entries()) {
    const [domain, service] = a.action.split(".");
    try {
      await ha.callService(domain, service, a.data);
    } catch (e) {
      errors.push(e instanceof Error ? e.message : String(e));
    }
    if (i < list.length - 1 && cfg.step_delay_ms > 0) await sleep(cfg.step_delay_ms);
  }
  return { ok: errors.length === 0, errors };
}
