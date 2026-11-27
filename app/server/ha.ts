// Minimal Home Assistant REST client.
// In the add-on it talks to http://supervisor/core/api with SUPERVISOR_TOKEN.
// Locally it uses HA_URL + HA_TOKEN (a long-lived access token), or HA_MOCK=1.

export type HaState = {
  entity_id: string;
  state: string;
  attributes: Record<string, unknown>;
  last_changed?: string;
};

export type ServiceData = Record<string, unknown>;

export interface HaClient {
  getState(entityId: string): Promise<HaState | null>;
  callService(domain: string, service: string, data: ServiceData): Promise<void>;
}

export class HaError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function createRestClient(baseUrl: string, token: string, timeoutMs = 10_000): HaClient {
  const base = baseUrl.replace(/\/+$/, "");
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  return {
    async getState(entityId) {
      const res = await fetch(`${base}/states/${encodeURIComponent(entityId)}`, {
        headers,
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.status === 404) return null;
      if (!res.ok) throw new HaError(`HA svarade ${res.status} för ${entityId}`, res.status);
      return (await res.json()) as HaState;
    },
    async callService(domain, service, data) {
      const res = await fetch(`${base}/services/${domain}/${service}`, {
        method: "POST",
        headers,
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => "");
        throw new HaError(`${domain}.${service} misslyckades (${res.status}) ${text}`.trim(), res.status);
      }
    },
  };
}

// In-memory fake used for local UI work and tests. It applies the common
// climate/switch services to its own states so the UI reacts like the real thing.
export function createMockClient(initial: HaState[]): HaClient & { states: Map<string, HaState>; calls: string[] } {
  const states = new Map(initial.map((s) => [s.entity_id, structuredClone(s)]));
  const calls: string[] = [];

  const ids = (data: ServiceData): string[] => {
    const v = data.entity_id;
    return Array.isArray(v) ? v.map(String) : v ? [String(v)] : [];
  };

  return {
    states,
    calls,
    async getState(entityId) {
      const s = states.get(entityId);
      return s ? structuredClone(s) : null;
    },
    async callService(domain, service, data) {
      calls.push(`${domain}.${service} ${JSON.stringify(data)}`);
      for (const id of ids(data)) {
        const s = states.get(id);
        if (!s) throw new HaError(`Entity not found: ${id}`, 400);
        switch (service) {
          case "turn_on":
            s.state = domain === "climate" ? String(s.attributes.hvac_mode_on ?? "heat") : "on";
            break;
          case "turn_off":
            s.state = "off";
            break;
          case "set_hvac_mode":
            s.state = String(data.hvac_mode);
            break;
          case "set_temperature":
            if (data.hvac_mode) s.state = String(data.hvac_mode);
            s.attributes.temperature = data.temperature;
            break;
          case "set_preset_mode":
            s.attributes.preset_mode = data.preset_mode;
            break;
          case "set_fan_mode":
            s.attributes.fan_mode = data.fan_mode;
            break;
          case "set_value":
            s.state = String(data.value);
            break;
          case "select_option":
            s.state = String(data.option);
            break;
        }
        if (id.startsWith("switch.") && s.attributes.days_left !== undefined) {
          s.attributes.end_date = s.state === "on" ? new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) : null;
        }
      }
    },
  };
}
