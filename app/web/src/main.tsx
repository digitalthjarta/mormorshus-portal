import { render } from "preact";
import { useCallback, useEffect, useState } from "preact/hooks";
import { api, type InfoPage, type InfoSummary, type Status } from "./api.ts";
import { Icon } from "./icons.tsx";
import "./styles.css";

const fmt = (n: number | null, digits = 1) =>
  n == null ? "–" : n.toLocaleString("sv-SE", { maximumFractionDigits: digits, minimumFractionDigits: 0 });

const date = (iso: string | null) =>
  iso ? new Date(`${iso}T12:00:00`).toLocaleDateString("sv-SE", { weekday: "long", day: "numeric", month: "long" }) : "";

const modeLabel: Record<string, string> = {
  heat: "Värme", cool: "Kyla", off: "Av", on: "På", auto: "Auto", heat_cool: "Auto", dry: "Avfuktning", fan_only: "Fläkt",
};

function useHashRoute(): string[] {
  const read = () => (location.hash.replace(/^#\/?/, "") || "varme").split("/");
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => { setRoute(read()); window.scrollTo(0, 0); };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return route;
}

function useStatus() {
  const [status, setStatus] = useState<Status | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(async () => {
    try {
      setStatus(await api.status());
      setError(null);
    } catch {
      setError("Får ingen kontakt med huset. Är du ansluten till husets wifi?");
    }
  }, []);
  useEffect(() => {
    refresh();
    const t = setInterval(() => document.visibilityState === "visible" && refresh(), 15_000);
    const vis = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", vis);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", vis); };
  }, [refresh]);
  return { status, error, refresh };
}

function Header({ status }: { status: Status | null }) {
  return (
    <header class="top">
      <h1>{status?.house ?? "Mormorshus"}</h1>
      {!!status?.sensors.length && (
        <div class="chips">
          {status.sensors.map((s) => (
            <span class="chip" key={s.name}>
              <span class="muted">{s.name}</span> {s.value == null ? "–" : `${fmt(Number(s.value))}${s.unit === "°C" ? "°" : ` ${s.unit ?? ""}`}`}
            </span>
          ))}
        </div>
      )}
    </header>
  );
}

function Heat({ status, refresh }: { status: Status; refresh: () => Promise<void> }) {
  const [pending, setPending] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const choose = async (id: string, name: string) => {
    if (pending) return;
    setPending(id);
    setMessage(null);
    try {
      await api.preset(id);
      setMessage({ ok: true, text: `${name} är inställt. Det kan ta en stund innan det känns.` });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "Något gick fel" });
    } finally {
      await refresh();
      setPending(null);
    }
  };

  const [switching, setSwitching] = useState<number | null>(null);
  const toggle = async (id: number, name: string, on: boolean) => {
    if (switching != null || pending) return;
    setSwitching(id);
    setMessage(null);
    try {
      await api.climate(id, on);
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? `${name}: ${e.message}` : "Något gick fel" });
    } finally {
      await refresh();
      setSwitching(null);
    }
  };

  return (
    <section>
      <div class="section-head">
        <h2>Värme</h2>
        <span class={`pill ${status.season}`}>
          <Icon name={status.season === "cool" ? "snow" : "flame"} size={16} />
          {status.season === "cool" ? "Sommar · kyla" : "Vinter · värme"}
        </span>
      </div>
      <p class="lead">Välj hur varmt det ska vara. Allt ställs in på en gång.</p>

      <div class="presets">
        {status.presets.map((p) => {
          const active = status.activePreset === p.id;
          return (
            <button key={p.id} class={`preset icon-${p.icon ?? "home"} ${active ? "active" : ""}`}
              aria-pressed={active} disabled={!!pending} onClick={() => choose(p.id, p.name)}>
              <span class="preset-icon">{pending === p.id ? <span class="spinner" /> : <Icon name={p.icon} size={28} />}</span>
              <span class="preset-name">{p.name}</span>
              {p.description && <span class="preset-desc">{p.description}</span>}
              {active && <span class="badge"><Icon name="check" size={14} /> Aktivt</span>}
            </button>
          );
        })}
      </div>
      {!status.activePreset && !pending && <p class="note">Inställningarna har ändrats för hand och matchar inget av lägena.</p>}
      {message && <p class={`toast ${message.ok ? "ok" : "bad"}`} role="status">{message.text}</p>}

      {!!status.climate.length && (
        <div class="card list">
          <h3>Just nu</h3>
          {status.climate.map((c) => {
            const on = c.available && c.mode !== "off";
            const busy = switching === c.id;
            return (
              <button class="row toggle-row" key={c.id} role="switch" aria-checked={on}
                disabled={!c.available || busy || !!pending} onClick={() => toggle(c.id, c.name, !on)}>
                <span>{c.name}</span>
                <span class="row-value">
                  {!c.available ? <span class="muted">Ej tillgänglig</span> : (
                    <>
                      {c.current != null && <span>{fmt(c.current)}°</span>}
                      {on && c.target != null && <span class="muted"> → {fmt(c.target)}°</span>}
                      {on && c.mode !== "on" && <span class="tag">{modeLabel[c.mode ?? ""] ?? c.mode}</span>}
                    </>
                  )}
                  <span class={`switch ${on ? "on" : ""}`}>{busy ? <span class="spinner" /> : <span class="knob" />}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
      <p class="note">Tryck på en rad för att slå på eller av just den.</p>
    </section>
  );
}

function Broadband({ status, refresh }: { status: Status; refresh: () => Promise<void> }) {
  const bb = status.broadband;
  const [confirm, setConfirm] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!bb) return <section><h2>Bredband</h2><p class="lead">Bredbandsstyrning är inte inställd.</p></section>;

  const toggle = async () => {
    setPending(true);
    setError(null);
    try {
      await api.broadband(!bb.on);
      setConfirm(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Något gick fel");
    } finally {
      await refresh();
      setPending(false);
    }
  };

  const pct = bb.daysLeft == null ? 0 : Math.max(0, Math.min(100, (bb.daysLeft / bb.totalDays) * 100));

  return (
    <section>
      <div class="section-head"><h2>Bredband</h2></div>
      <div class={`card bb ${bb.on ? "on" : ""}`}>
        <div class="bb-status">
          <span class="bb-icon"><Icon name="wifi" size={30} /></span>
          <div>
            <div class="bb-title">{!bb.available ? "Status saknas" : bb.on ? "Snabbt bredband" : "Långsamt bredband"}</div>
            <div class="muted">{bb.on ? "100/100 Mbit/s" : "5/5 Mbit/s, räcker för mejl och nyheter"}</div>
          </div>
        </div>
        {bb.on && bb.endDate && <p class="bb-end">Slås av automatiskt {date(bb.endDate)}.</p>}

        {bb.daysLeft != null && (
          <div class="meter">
            <div class="meter-label"><span>Dagar kvar i år</span><strong>{bb.daysLeft} av {bb.totalDays}</strong></div>
            <div class={`meter-bar ${bb.warn ? "warn" : ""}`}><span style={{ width: `${pct}%` }} /></div>
          </div>
        )}
        {bb.warn && <p class="note warn"><Icon name="alert" size={16} /> Få dagar kvar. Slå av när ni inte behöver det.</p>}

        {!confirm ? (
          <button class={`big ${bb.on ? "secondary" : "primary"}`} disabled={pending || !bb.available} onClick={() => setConfirm(true)}>
            {bb.on ? "Slå av snabbt bredband" : "Slå på snabbt bredband"}
          </button>
        ) : (
          <div class="confirm">
            <p>{bb.on ? "Hastigheten går ner till 5/5 Mbit/s direkt." : "Snabbt bredband slås på. Varje dag räknas av från årets dagar."}</p>
            <div class="confirm-buttons">
              <button class="big secondary" disabled={pending} onClick={() => setConfirm(false)}>Avbryt</button>
              <button class="big primary" disabled={pending} onClick={toggle}>
                {pending ? <span class="spinner" /> : bb.on ? "Ja, slå av" : "Ja, slå på"}
              </button>
            </div>
          </div>
        )}
        {error && <p class="toast bad" role="status">{error}</p>}
      </div>
      <p class="note">Det tar oftast någon minut innan den nya hastigheten märks.</p>
    </section>
  );
}

function InfoList() {
  const [items, setItems] = useState<InfoSummary[] | null>(null);
  useEffect(() => { api.info().then(setItems).catch(() => setItems([])); }, []);
  return (
    <section>
      <div class="section-head"><h2>Info om huset</h2></div>
      {!items ? <div class="spinner center" /> : (
        <div class="info-list">
          {items.map((i) => (
            <a class="card info-item" href={`#/info/${i.slug}`} key={i.slug}>
              <span class="info-icon"><Icon name={i.icon} /></span>
              <span class="info-text">
                <strong>{i.title}</strong>
                {i.summary && <span class="muted">{i.summary}</span>}
              </span>
              <Icon name="chevron" size={18} />
            </a>
          ))}
        </div>
      )}
    </section>
  );
}

function InfoDetail({ slug }: { slug: string }) {
  const [page, setPage] = useState<InfoPage | null | false>(null);
  useEffect(() => { api.page(slug).then(setPage).catch(() => setPage(false)); }, [slug]);
  return (
    <section>
      <a class="back" href="#/info"><Icon name="back" size={18} /> Info</a>
      {page === null ? <div class="spinner center" /> : page === false ? <p class="lead">Sidan finns inte.</p> : (
        <article class="prose">
          <h2>{page.title}</h2>
          <div dangerouslySetInnerHTML={{ __html: page.html }} />
        </article>
      )}
    </section>
  );
}

const tabs = [
  { id: "varme", label: "Värme", icon: "flame" },
  { id: "bredband", label: "Bredband", icon: "wifi" },
  { id: "info", label: "Info", icon: "info" },
];

function App() {
  const route = useHashRoute();
  const { status, error, refresh } = useStatus();
  const tab = tabs.some((t) => t.id === route[0]) ? route[0] : "varme";
  const needsStatus = tab !== "info";

  return (
    <>
      <Header status={status} />
      <main>
        {error && <p class="toast bad">{error}</p>}
        {needsStatus && !status && !error && <div class="spinner center" />}
        {tab === "varme" && status && <Heat status={status} refresh={refresh} />}
        {tab === "bredband" && status && <Broadband status={status} refresh={refresh} />}
        {tab === "info" && (route[1] ? <InfoDetail slug={route[1]} /> : <InfoList />)}
      </main>
      <nav class="tabbar" aria-label="Huvudmeny">
        {tabs.map((t) => (
          <a key={t.id} href={`#/${t.id}`} class={tab === t.id ? "current" : ""} aria-current={tab === t.id ? "page" : undefined}>
            <Icon name={t.icon} size={22} />
            <span>{t.label}</span>
          </a>
        ))}
      </nav>
    </>
  );
}

render(<App />, document.getElementById("app")!);
