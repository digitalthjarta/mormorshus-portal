import type { PortalConfig } from "./config.ts";
import type { HaState } from "./ha.ts";
import { entityIds } from "./presets.ts";

// Fake starting states for every entity the config mentions, used when no HA is configured.
export function mockStates(cfg: PortalConfig): HaState[] {
  const ids = new Set<string>([
    ...cfg.climate.map((e) => e.entity),
    ...cfg.sensors.map((e) => e.entity),
    ...cfg.presets.flatMap((p) => [...(p.heat ?? []), ...(p.cool ?? [])].flatMap(entityIds)),
  ]);
  const states: HaState[] = [];
  for (const id of ids) {
    if (id.startsWith("climate.")) {
      states.push({ entity_id: id, state: "heat", attributes: { current_temperature: 19.5, temperature: 20, fan_mode: "auto" } });
    } else if (id.startsWith("sensor.")) {
      states.push({ entity_id: id, state: id.includes("ute") ? "3.2" : "20.8", attributes: { unit_of_measurement: "°C" } });
    } else {
      states.push({ entity_id: id, state: "off", attributes: {} });
    }
  }
  if (cfg.broadband) {
    states.push({ entity_id: cfg.broadband.switch, state: "off", attributes: { days_left: 142, end_date: null } });
  }
  return states;
}
