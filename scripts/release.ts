// Bumps the add-on version and adds a changelog entry.
// Usage: npm run release -- "Vad som ändrats" [patch|minor|major]
import { readFileSync, writeFileSync } from "node:fs";

const [message, level = "patch"] = process.argv.slice(2);
if (!message || !["patch", "minor", "major"].includes(level)) {
  console.error('Användning: npm run release -- "Vad som ändrats" [patch|minor|major]');
  process.exit(1);
}

const configPath = "portal/config.yaml";
const config = readFileSync(configPath, "utf8");
const match = /^version: "(\d+)\.(\d+)\.(\d+)"$/m.exec(config);
if (!match) throw new Error(`Hittar ingen version i ${configPath}`);

let [major, minor, patch] = match.slice(1).map(Number);
if (level === "major") [major, minor, patch] = [major + 1, 0, 0];
else if (level === "minor") [minor, patch] = [minor + 1, 0];
else patch++;
const next = `${major}.${minor}.${patch}`;

writeFileSync(configPath, config.replace(match[0], `version: "${next}"`));

const logPath = "portal/CHANGELOG.md";
const log = readFileSync(logPath, "utf8");
writeFileSync(logPath, log.replace(/^# Ändringslogg\n/, `# Ändringslogg\n\n## ${next}\n- ${message}\n`));

console.log(`Version ${next}. Committa och pusha till main så bygger GitHub Actions och HA hittar uppdateringen.`);
