import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, basename } from "node:path";
import { parse } from "yaml";
import { marked } from "marked";
import type { HaClient } from "./ha.ts";
import { langs, msg, type Lang } from "./i18n.ts";

// html may contain placeholder tokens; fillPlaceholders() swaps them for live values.
// diskmaskin.md is Swedish, diskmaskin.en.md is the English version of the same page.
export type InfoPage = {
  slug: string;
  lang: Lang;
  title: string;
  summary?: string;
  icon?: string;
  order: number;
  html: string;
  placeholders: string[];
};

// {{ input_text.kallarkod }} → state of that entity in Home Assistant, read on every view.
// Content comes from the repo, written by the owner, so the
// rendered HTML is trusted. Values from HA are escaped.
const PLACEHOLDER = /\{\{\s*([a-z_]+\.[a-z0-9_]+)\s*\}\}/g;
const token = (i: number) => `PHX${i}XPH`;
const TOKEN = /PHX(\d+)XPH/g;

function split(md: string): { meta: Record<string, unknown>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(md);
  if (!m) return { meta: {}, body: md };
  return { meta: parse(m[1]) ?? {}, body: md.slice(m[0].length) };
}

// Placeholders are swapped for plain tokens before Markdown runs, so entity ids with
// underscores can't turn into emphasis and survive inside links (e.g. tel:).
export function renderMarkdown(md: string): { html: string; placeholders: string[] } {
  const placeholders: string[] = [];
  const body = md.replace(PLACEHOLDER, (_, id: string) => {
    let i = placeholders.indexOf(id);
    if (i === -1) i = placeholders.push(id) - 1;
    return token(i);
  });
  return { html: marked.parse(body, { async: false }), placeholders };
}

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

export async function fillPlaceholders(page: InfoPage, ha: HaClient): Promise<string> {
  if (!page.placeholders.length) return page.html;
  const values = await Promise.all(
    page.placeholders.map(async (id) => {
      const s = await ha.getState(id).catch(() => null);
      if (!s || s.state === "unavailable" || s.state === "unknown" || s.state === "") return null;
      const unit = s.attributes.unit_of_measurement;
      return unit ? `${s.state} ${unit}` : s.state;
    }),
  );
  return page.html.replace(TOKEN, (_, i: string) => {
    const v = values[Number(i)];
    return v == null
      ? `<span class="missing" title="${escape(page.placeholders[Number(i)])}">${msg("missing", page.lang)}</span>`
      : escape(v);
  });
}

export function loadInfo(dir: string): InfoPage[] {
  const pages: InfoPage[] = [];
  if (existsSync(dir)) {
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".md"))) {
      const { meta, body } = split(readFileSync(join(dir, file), "utf8"));
      const [slug, suffix] = basename(file, ".md").split(".");
      const lang = (langs as readonly string[]).includes(suffix) ? (suffix as Lang) : "sv";
      pages.push({
        slug,
        lang,
        title: String(meta.title ?? slug),
        summary: meta.summary ? String(meta.summary) : undefined,
        icon: meta.icon ? String(meta.icon) : undefined,
        order: Number(meta.order ?? NaN),
        ...renderMarkdown(body),
      });
    }
  }
  // A translation without its own icon or order takes them from the Swedish page.
  for (const p of pages) {
    const sv = pages.find((x) => x.slug === p.slug && x.lang === "sv");
    p.icon ??= sv?.icon;
    if (Number.isNaN(p.order)) p.order = Number.isNaN(sv?.order ?? NaN) ? 100 : sv!.order;
  }
  return pages;
}

// One page per slug in the given language, falling back to Swedish (or whatever exists).
export function pagesFor(pages: InfoPage[], lang: Lang): InfoPage[] {
  const bySlug = new Map<string, InfoPage>();
  for (const p of pages) {
    const cur = bySlug.get(p.slug);
    const rank = (x: InfoPage) => (x.lang === lang ? 0 : x.lang === "sv" ? 1 : 2);
    if (!cur || rank(p) < rank(cur)) bySlug.set(p.slug, p);
  }
  return [...bySlug.values()].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, lang));
}
