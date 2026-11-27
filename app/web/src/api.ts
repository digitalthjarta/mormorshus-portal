export type Status = {
  house: string;
  season: "heat" | "cool";
  seasonAuto: boolean;
  activePreset: string | null;
  presets: { id: string; name: string; description?: string; icon?: string }[];
  climate: { id: number; name: string; available: boolean; mode: string | null; current: number | null; target: number | null }[];
  sensors: { name: string; value: string | null; unit: string | null }[];
  broadband: {
    available: boolean;
    on: boolean;
    daysLeft: number | null;
    totalDays: number;
    endDate: string | null;
    warn: boolean;
  } | null;
};

export type InfoSummary = { slug: string; title: string; summary?: string; icon?: string };
export type InfoPage = InfoSummary & { html: string };

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Kunde inte hämta (${res.status})`);
  return res.json();
}

async function post(url: string, body: unknown = {}): Promise<void> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error ?? (data.errors?.length ? "Alla enheter svarade inte. Försök igen om en stund." : `Fel (${res.status})`));
  }
}

export const api = {
  status: () => get<Status>("/api/status"),
  info: () => get<InfoSummary[]>("/api/info"),
  page: (slug: string) => get<InfoPage>(`/api/info/${encodeURIComponent(slug)}`),
  preset: (id: string) => post(`/api/preset/${encodeURIComponent(id)}`),
  climate: (id: number, on: boolean) => post(`/api/climate/${id}`, { on }),
  broadband: (on: boolean) => post("/api/broadband", { on }),
};
