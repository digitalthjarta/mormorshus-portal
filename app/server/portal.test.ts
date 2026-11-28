import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, parseConfig } from "./config.ts";
import { createMockClient } from "./ha.ts";
import { mockStates } from "./mock-states.ts";
import { activePreset, currentSeason, readStates, stateMatches } from "./presets.ts";
import { createApp } from "./app.ts";
import { fillPlaceholders, loadInfo, pagesFor, renderMarkdown } from "./info.ts";
import { pickLang } from "./i18n.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const cfg = { ...loadConfig(join(root, "content/portal.yaml")), step_delay_ms: 0 };
const json = { "Content-Type": "application/json" };

function setup(month = 1) {
  const ha = createMockClient(mockStates(cfg));
  const app = createApp({
    cfg,
    options: {},
    ha,
    info: [],
    now: () => new Date(Date.UTC(2026, month - 1, 15, 12)),
  });
  return { ha, app };
}

test("content/portal.yaml is valid", () => {
  assert.ok(cfg.presets.length >= 4);
  assert.equal(cfg.broadband?.switch, "switch.hem_bjare_fiber_hog_hastighet");
});

test("config rejects bad entity ids and duplicate presets", () => {
  assert.throws(() => parseConfig(`presets: [{id: a, heat: [{action: climate.turn_off, data: {entity_id: "nope"}}]}]`));
  assert.throws(() =>
    parseConfig(`presets:
  - {id: a, heat: [{action: climate.turn_off, data: {entity_id: climate.x}}]}
  - {id: a, heat: [{action: climate.turn_off, data: {entity_id: climate.x}}]}`),
  );
});

test("season follows month in Stockholm, or is forced", () => {
  assert.equal(currentSeason("auto", [6, 7, 8], "Europe/Stockholm", new Date("2026-07-10T12:00:00Z")), "cool");
  assert.equal(currentSeason("auto", [6, 7, 8], "Europe/Stockholm", new Date("2026-05-31T22:30:00Z")), "cool"); // 00:30 1 June local
  assert.equal(currentSeason("auto", [6, 7, 8], "Europe/Stockholm", new Date("2026-01-10T12:00:00Z")), "heat");
  assert.equal(currentSeason("cool", [6, 7, 8], "Europe/Stockholm", new Date("2026-01-10T12:00:00Z")), "cool");
});

test("stateMatches reads back common actions", () => {
  const s = { entity_id: "climate.x", state: "heat", attributes: { temperature: 21 } };
  assert.equal(stateMatches({ action: "climate.set_temperature", data: { hvac_mode: "heat", temperature: 21 } }, s), true);
  assert.equal(stateMatches({ action: "climate.set_temperature", data: { hvac_mode: "cool", temperature: 21 } }, s), false);
  assert.equal(stateMatches({ action: "climate.set_hvac_mode", data: { hvac_mode: "off" } }, s), false);
  assert.equal(stateMatches({ action: "script.turn_on", data: {} }, s), true);
  assert.equal(stateMatches({ action: "light.toggle", data: {} }, s), undefined);
  assert.equal(stateMatches({ action: "climate.turn_off", data: {} }, null), false);
});

test("applying each preset makes it the active one, in both seasons", async () => {
  for (const month of [1, 7]) {
    const { app, ha } = setup(month);
    for (const p of cfg.presets) {
      const res = await app.request(`/api/preset/${p.id}`, { method: "POST", headers: json, body: "{}" });
      assert.equal(res.status, 200, `${p.id} month ${month}`);
      const status = await (await app.request("/api/status")).json();
      assert.equal(status.activePreset, p.id, `${p.id} month ${month}`);
      assert.equal(status.season, month === 7 ? "cool" : "heat");
    }
    assert.ok(ha.calls.length > 0);
  }
});

test("a changed setting shows no active preset", async () => {
  const { app, ha } = setup();
  await app.request("/api/preset/normalt", { method: "POST", headers: json, body: "{}" });
  ha.states.get("climate.varmepump")!.attributes.temperature = 22.5;
  const states = await readStates(ha, ["climate.varmepump", "climate.badrum", "climate.mill_g3_kok"]);
  assert.equal(activePreset(cfg.presets, "heat", states), null);
});

test("unknown preset and non-JSON posts are rejected", async () => {
  const { app, ha } = setup();
  assert.equal((await app.request("/api/preset/hack", { method: "POST", headers: json, body: "{}" })).status, 404);
  assert.equal((await app.request("/api/preset/av", { method: "POST" })).status, 415);
  const cross = await app.request("/api/preset/av", {
    method: "POST",
    headers: { ...json, Origin: "http://evil.example", Host: "portal.mormorshus" },
    body: "{}",
  });
  assert.equal(cross.status, 403);
  assert.equal(ha.calls.length, 0);
});

test("broadband toggles the configured switch only", async () => {
  const { app, ha } = setup();
  let status = await (await app.request("/api/status")).json();
  assert.equal(status.broadband.on, false);
  assert.equal(status.broadband.daysLeft, 142);

  const res = await app.request("/api/broadband", { method: "POST", headers: json, body: JSON.stringify({ on: true }) });
  assert.equal(res.status, 200);
  status = await (await app.request("/api/status")).json();
  assert.equal(status.broadband.on, true);
  assert.match(status.broadband.endDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(ha.calls, ['switch.turn_on {"entity_id":"switch.hem_bjare_fiber_hog_hastighet"}']);

  const bad = await app.request("/api/broadband", { method: "POST", headers: json, body: JSON.stringify({ on: "yes" }) });
  assert.equal(bad.status, 400);
});

test("a switch radiator is left out of presets and toggles on its own", async () => {
  const { app, ha } = setup();
  const radiator = "switch.signify_netherlands_b_v_lom007_switch";
  assert.ok(!cfg.presets.some((p) => [...(p.heat ?? []), ...(p.cool ?? [])].some((a) => JSON.stringify(a.data).includes(radiator))));
  let status = await (await app.request("/api/status")).json();
  let row = status.climate.find((c: { name: string }) => c.name === "Element sovrum");
  assert.deepEqual([row.mode, row.current], ["off", 20.8]);

  const res = await app.request(`/api/climate/${row.id}`, { method: "POST", headers: json, body: JSON.stringify({ on: true }) });
  assert.equal(res.status, 200);
  assert.deepEqual(ha.calls, [`switch.turn_on {"entity_id":"${radiator}"}`]);
  status = await (await app.request("/api/status")).json();
  row = status.climate.find((c: { name: string }) => c.name === "Element sovrum");
  assert.equal(row.mode, "on");
  assert.ok(status.sensors.some((s: { name: string }) => s.name === "Havet"));
});

test("climate rows toggle individually", async () => {
  const { app, ha } = setup(7);
  const off = await app.request("/api/climate/0", { method: "POST", headers: json, body: JSON.stringify({ on: false }) });
  assert.equal(off.status, 200);
  assert.equal(ha.states.get("climate.varmepump")!.state, "off");
  ha.states.get("climate.varmepump")!.attributes.hvac_modes = ["off", "heat", "cool"];
  ha.states.get("climate.badrum")!.attributes.hvac_modes = ["off", "heat"];
  const bathroom = cfg.climate.findIndex((e) => e.entity === "climate.badrum");
  await app.request("/api/climate/0", { method: "POST", headers: json, body: JSON.stringify({ on: true }) });
  await app.request(`/api/climate/${bathroom}`, { method: "POST", headers: json, body: JSON.stringify({ on: true }) });
  assert.equal(ha.states.get("climate.varmepump")!.state, "cool");
  assert.equal(ha.states.get("climate.badrum")!.state, "heat");
  for (const id of ["9", "x", "-1"]) {
    assert.equal((await app.request(`/api/climate/${id}`, { method: "POST", headers: json, body: '{"on":true}' })).status, 404);
  }
  assert.equal((await app.request("/api/climate/0", { method: "POST", headers: json, body: '{"on":1}' })).status, 400);
});

test("a failing device is reported but the rest still run", async () => {
  const { app, ha } = setup();
  ha.states.delete("climate.badrum");
  const res = await app.request("/api/preset/normalt", { method: "POST", headers: json, body: "{}" });
  assert.equal(res.status, 502);
  const body = await res.json();
  assert.equal(body.errors.length, 1);
  assert.equal(ha.states.get("climate.mill_g3_kok")!.attributes.temperature, 20);
});

test("info pages load from markdown", () => {
  const pages = pagesFor(loadInfo(join(root, "content/info")), "sv");
  assert.ok(pages.length >= 5);
  assert.equal(pages[0].slug, "valkommen");
  assert.ok(pages.every((p) => p.lang === "sv"));
});

test("placeholders survive markdown, in text and links, and are read from HA", async () => {
  const md = "Kod **{{ input_text.kallar_kod }}**, ring [{{input_text.tel}}](tel:{{input_text.tel}}). Havet {{sensor.hav}}. {{input_text.saknas}}. {{ inte en platshållare }}";
  const r = renderMarkdown(md);
  assert.deepEqual(r.placeholders, ["input_text.kallar_kod", "input_text.tel", "sensor.hav", "input_text.saknas"]);
  const ha = createMockClient([
    { entity_id: "input_text.kallar_kod", state: "1<2>3", attributes: {} },
    { entity_id: "input_text.tel", state: "070-123 45 67", attributes: {} },
    { entity_id: "sensor.hav", state: "14.5", attributes: { unit_of_measurement: "°C" } },
  ]);
  const html = await fillPlaceholders({ slug: "x", lang: "sv", title: "x", order: 1, ...r }, ha);
  assert.match(html, /<strong>1&lt;2&gt;3<\/strong>/);
  assert.match(html, /href="tel:070-123 45 67">070-123 45 67<\/a>/);
  assert.match(html, /Havet 14\.5 °C/);
  assert.match(html, /<span class="missing"[^>]*>saknas<\/span>/);
  assert.match(html, /\{\{ inte en platshållare \}\}/);
  assert.doesNotMatch(html, /PHX/);
});

test("info endpoint fills placeholders on each view", async () => {
  const ha = createMockClient([{ entity_id: "input_text.portal_kod_kallare", state: "4711", attributes: {} }]);
  const info = loadInfo(join(root, "content/info"));
  const app = createApp({ cfg, options: {}, ha, info });
  let page = await (await app.request("/api/info/kallare")).json();
  assert.match(page.html, /4711/);
  assert.equal(page.placeholders, undefined);
  ha.states.get("input_text.portal_kod_kallare")!.state = "1234";
  page = await (await app.request("/api/info/kallare")).json();
  assert.match(page.html, /1234/);
});

test("language comes from ?lang, then Accept-Language, else Swedish", () => {
  assert.equal(pickLang("en", "sv-SE"), "en");
  assert.equal(pickLang(undefined, "de-DE,en-GB;q=0.8,sv;q=0.5"), "en");
  assert.equal(pickLang("fr", "sv-SE,en"), "sv");
  assert.equal(pickLang(undefined, undefined), "sv");
});

test("config texts can be translated, and plain strings stay Swedish", async () => {
  const c = parseConfig(`house_name: Mormorshus
climate: [{entity: climate.x, name: {sv: Köket, en: Kitchen}}, {entity: climate.y, name: Bastu}]
presets: [{id: a, name: {sv: Varmare, en: Warmer}, description: Extra mysigt, heat: [{action: climate.turn_off, data: {entity_id: climate.x}}]}]`);
  const app = createApp({ cfg: c, options: {}, ha: createMockClient(mockStates(c)), info: [] });
  const en = await (await app.request("/api/status?lang=en")).json();
  assert.deepEqual(en.climate.map((r: { name: string }) => r.name), ["Kitchen", "Bastu"]);
  assert.deepEqual([en.presets[0].name, en.presets[0].description], ["Warmer", "Extra mysigt"]);
  const sv = await (await app.request("/api/status", { headers: { "Accept-Language": "sv-SE" } })).json();
  assert.equal(sv.climate[0].name, "Köket");
  assert.throws(() => parseConfig(`presets: [{id: a, name: {de: Wärmer}, heat: [{action: climate.turn_off, data: {entity_id: climate.x}}]}]`));
});

test("english info pages replace the Swedish ones, and fall back when missing", async () => {
  const info = loadInfo(join(root, "content/info"));
  const app = createApp({ cfg, options: {}, ha: createMockClient([]), info });
  const sv = await (await app.request("/api/info?lang=sv")).json();
  const en = await (await app.request("/api/info?lang=en")).json();
  assert.deepEqual(en.map((p: { slug: string }) => p.slug).sort(), sv.map((p: { slug: string }) => p.slug).sort());
  assert.equal(en.find((p: { slug: string }) => p.slug === "valkommen").title, "Welcome");
  const page = await (await app.request("/api/info/kallare?lang=en")).json();
  assert.match(page.html, /<span class="missing"[^>]*>missing<\/span>/);
  // A page with only a Swedish version is shown in Swedish.
  const only = [{ ...info.find((p) => p.slug === "sopor" && p.lang === "sv")!, slug: "bara-svenska" }];
  const app2 = createApp({ cfg, options: {}, ha: createMockClient([]), info: only });
  assert.equal((await (await app2.request("/api/info?lang=en")).json())[0].title, only[0].title);
  assert.equal((await app2.request("/api/info/finns-inte?lang=en")).status, 404);
});
