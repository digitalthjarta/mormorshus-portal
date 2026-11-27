import { test } from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadConfig, parseConfig } from "./config.ts";
import { createMockClient } from "./ha.ts";
import { mockStates } from "./mock-states.ts";
import { activePreset, currentSeason, readStates, stateMatches } from "./presets.ts";
import { createApp } from "./app.ts";
import { fillPlaceholders, loadInfo, renderMarkdown } from "./info.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const cfg = { ...loadConfig(join(root, "content/portal.yaml")), step_delay_ms: 0 };
const json = { "Content-Type": "application/json" };

function setup(month = 1) {
  const ha = createMockClient(mockStates(cfg));
  const app = createApp({
    cfg,
    options: { private_info: [] },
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

test("a switch radiator shows on/off and its separate temperature sensor", async () => {
  const { app } = setup();
  await app.request("/api/preset/normalt", { method: "POST", headers: json, body: "{}" });
  let status = await (await app.request("/api/status")).json();
  let row = status.climate.find((c: { name: string }) => c.name === "Element sovrum");
  assert.deepEqual([row.mode, row.current], ["on", 20.8]);
  await app.request("/api/preset/kallare", { method: "POST", headers: json, body: "{}" });
  status = await (await app.request("/api/status")).json();
  row = status.climate.find((c: { name: string }) => c.name === "Element sovrum");
  assert.equal(row.mode, "off");
  assert.ok(status.sensors.some((s: { name: string }) => s.name === "Havet"));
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

test("info pages load from markdown and add-on options", () => {
  const pages = loadInfo(join(root, "content/info"), { private_info: [{ title: "Nyckelskåp", text: "Kod **1234**" }] });
  assert.ok(pages.length >= 4);
  const key = pages.find((p) => p.title === "Nyckelskåp");
  assert.match(key!.html, /<strong>1234<\/strong>/);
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
  const html = await fillPlaceholders({ slug: "x", title: "x", order: 1, ...r }, ha);
  assert.match(html, /<strong>1&lt;2&gt;3<\/strong>/);
  assert.match(html, /href="tel:070-123 45 67">070-123 45 67<\/a>/);
  assert.match(html, /Havet 14\.5 °C/);
  assert.match(html, /<span class="missing"[^>]*>saknas<\/span>/);
  assert.match(html, /\{\{ inte en platshållare \}\}/);
  assert.doesNotMatch(html, /PHX/);
});

test("info endpoint fills placeholders on each view", async () => {
  const ha = createMockClient([{ entity_id: "input_text.portal_kod_kallare", state: "4711", attributes: {} }]);
  const info = loadInfo(join(root, "content/info"), { private_info: [] });
  const app = createApp({ cfg, options: { private_info: [] }, ha, info });
  let page = await (await app.request("/api/info/kallare")).json();
  assert.match(page.html, /4711/);
  assert.equal(page.placeholders, undefined);
  ha.states.get("input_text.portal_kod_kallare")!.state = "1234";
  page = await (await app.request("/api/info/kallare")).json();
  assert.match(page.html, /1234/);
});
