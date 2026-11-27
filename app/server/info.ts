import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, basename } from "node:path";
import { parse } from "yaml";
import { marked } from "marked";
import type { AddonOptions } from "./config.ts";

export type InfoPage = { slug: string; title: string; summary?: string; icon?: string; order: number; html: string };

// Content comes from the repo (content/info/*.md) and from the add-on options,
// both written by the owner, so the rendered HTML is trusted.
function split(md: string): { meta: Record<string, unknown>; body: string } {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(md);
  if (!m) return { meta: {}, body: md };
  return { meta: parse(m[1]) ?? {}, body: md.slice(m[0].length) };
}

export function loadInfo(dir: string, options: AddonOptions): InfoPage[] {
  const pages: InfoPage[] = [];
  if (existsSync(dir)) {
    for (const file of readdirSync(dir).filter((f) => f.endsWith(".md"))) {
      const { meta, body } = split(readFileSync(join(dir, file), "utf8"));
      const slug = basename(file, ".md");
      pages.push({
        slug,
        title: String(meta.title ?? slug),
        summary: meta.summary ? String(meta.summary) : undefined,
        icon: meta.icon ? String(meta.icon) : undefined,
        order: Number(meta.order ?? 100),
        html: marked.parse(body, { async: false }),
      });
    }
  }
  options.private_info.forEach((p, i) => {
    pages.push({ slug: `husinfo-${i + 1}`, title: p.title, icon: "key", order: 50 + i, html: marked.parse(p.text, { async: false }) });
  });
  return pages.sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, "sv"));
}
