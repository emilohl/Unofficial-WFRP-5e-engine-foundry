/**
 * Build the system into dist/ (like pf2e's `build`): src/ + static/ + system.json → dist/system/,
 * then dist/system.zip (files at the zip root) and dist/system.json for the GitHub release.
 *
 * In GitHub Actions, GITHUB_REPOSITORY (owner/repo) is used to write the release URLs:
 *   manifest → https://github.com/<repo>/releases/latest/download/system.json
 *   download → https://github.com/<repo>/releases/download/v<version>/system.zip
 * Usage: npm run build          (GitHub release: dist/system.zip with files at the zip root)
 *        npm run zip            (manual install: dist/<id>.zip with a top-level <id>/ folder to unzip into
 *                                Data/systems/, no manifest/download URLs so Foundry does not look for updates)
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOCAL = process.argv.includes("--local");
const DIST = path.join(ROOT, "dist");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "system.json"), "utf8"));
const OUT = path.join(DIST, LOCAL ? manifest.id : "system");
// Skip hidden files and folders (.DS_Store, editor/tool folders such as .claude/) anywhere in the tree.
const skip = (p) => path.relative(ROOT, p).split(path.sep).some((part) => part.startsWith("."));

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.cpSync(path.join(ROOT, "src"), OUT, { recursive: true, filter: (p) => !skip(p) });
fs.cpSync(path.join(ROOT, "static"), OUT, { recursive: true, filter: (p) => !skip(p) });
fs.copyFileSync(path.join(ROOT, "LICENSE"), path.join(OUT, "LICENSE"));

const repo = process.env.GITHUB_REPOSITORY;
if (LOCAL) {
  delete manifest.url;
  delete manifest.manifest;
  delete manifest.download;
} else if (repo) {
  manifest.url = `https://github.com/${repo}`;
  manifest.manifest = `https://github.com/${repo}/releases/latest/download/system.json`;
  manifest.download = `https://github.com/${repo}/releases/download/v${manifest.version}/system.zip`;
}
const json = `${JSON.stringify(manifest, null, 2)}\n`;
fs.writeFileSync(path.join(OUT, "system.json"), json);
if (LOCAL) {
  const zip = `${manifest.id}.zip`;
  execFileSync("zip", ["-qr", "-X", zip, manifest.id], { cwd: DIST });
  console.log(`dist/${zip} ${(fs.statSync(path.join(DIST, zip)).size / 1024).toFixed(0)} KB · version ${manifest.version} · unzip into Data/systems/`);
} else {
  fs.writeFileSync(path.join(DIST, "system.json"), json);
  execFileSync("zip", ["-qr", "-X", "../system.zip", "."], { cwd: OUT });
  const kb = (fs.statSync(path.join(DIST, "system.zip")).size / 1024).toFixed(0);
  console.log(`dist/system.zip ${kb} KB · version ${manifest.version} · download ${manifest.download}`);
}
