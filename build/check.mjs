/**
 * Static checks that need no Foundry instance:
 * - every .mjs in src/ parses (node --check) and its relative imports resolve
 * - system.json and lang JSON parse; esmodules, styles and languages exist in src/ or static/
 * - every template referenced in code exists in static/templates; every partial used is registered
 * - every Handlebars block is balanced; every documentType has a data model registered
 * - every i18n key used in code/templates exists in static/lang/en.json
 * - the public repo carries no compendium content (no packs/ or extract/)
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");
const STATIC = path.join(ROOT, "static");
const errors = [];
const fail = (m) => errors.push(m);
const walk = (dir, ext) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(dir, e.name);
  return e.isDirectory() ? walk(p, ext) : p.endsWith(ext) ? [p] : [];
});
const exists = (rel) => fs.existsSync(path.join(SRC, rel)) || fs.existsSync(path.join(STATIC, rel));

// 1. JS syntax and relative imports
const jsFiles = walk(SRC, ".mjs");
for (const file of jsFiles) {
  try { execFileSync(process.execPath, ["--check", file], { stdio: "pipe" }); } catch (e) { fail(`syntax: ${file}\n${e.stderr}`); }
  for (const [, spec] of fs.readFileSync(file, "utf8").matchAll(/from\s+"(\.{1,2}\/[^"]+)"/g)) {
    if (!fs.existsSync(path.resolve(path.dirname(file), spec))) fail(`import not found: ${spec} in ${path.relative(ROOT, file)}`);
  }
}

// 2. Manifest
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "system.json"), "utf8"));
for (const f of [...manifest.esmodules, ...manifest.styles, ...manifest.languages.map((l) => l.path)]) {
  if (!exists(f)) fail(`manifest file missing: ${f}`);
}
for (const key of ["id", "version", "url", "manifest", "download"]) if (!manifest[key]) fail(`system.json lacks ${key}`);
if (manifest.packs?.length) fail("system.json declares packs — compendiums belong in the private content module");

// 3. Templates and partials
const code = jsFiles.map((f) => fs.readFileSync(f, "utf8")).join("\n");
const refs = new Set();
for (const [, p] of code.matchAll(/`\$\{TPL\}\/([^`]+\.hbs)`/g)) refs.add(p);
for (const [, p] of code.matchAll(/templates\/([\w/-]+\.hbs)/g)) refs.add(p);
for (const ref of refs) {
  if (![path.join(STATIC, "templates", ref), path.join(STATIC, "templates", "actor", ref)].some((c) => fs.existsSync(c))) {
    fail(`template missing: ${ref}`);
  }
}
const registered = new Set([...code.matchAll(/"(wfrp5e\.[\w]+)":/g)].map((m) => m[1]));
const templates = walk(path.join(STATIC, "templates"), ".hbs");
for (const hbs of templates) {
  const text = fs.readFileSync(hbs, "utf8");
  for (const [, name] of text.matchAll(/\{\{>\s*([\w.]+)/g)) if (!registered.has(name)) fail(`partial not registered: ${name}`);
  const open = (text.match(/\{\{#(if|each|unless|with)\b/g) ?? []).length;
  const close = (text.match(/\{\{\/(if|each|unless|with)\}\}/g) ?? []).length;
  if (open !== close) fail(`unbalanced blocks (${open}/${close}) in ${path.relative(ROOT, hbs)}`);
}

// 3b. Compile every template with the real Handlebars parser (catches e.g. "}}}" after an expression)
const { default: Handlebars } = await import("handlebars");
for (const hbs of templates) {
  try { Handlebars.precompile(fs.readFileSync(hbs, "utf8")); } catch (e) { fail(`handlebars: ${path.relative(ROOT, hbs)}: ${e.message.split("\n")[0]}`); }
}

// 4. Document types vs data models
const entry = fs.readFileSync(path.join(SRC, "wfrp5e.mjs"), "utf8");
for (const [doc, types] of Object.entries(manifest.documentTypes)) {
  for (const t of Object.keys(types)) if (!new RegExp(`\\b${t}:`).test(entry)) fail(`no data model for ${doc}.${t}`);
}

// 5. i18n keys
const lang = JSON.parse(fs.readFileSync(path.join(STATIC, "lang", "en.json"), "utf8"));
const has = (k) => k.split(".").reduce((o, p) => (o && typeof o === "object" ? o[p] : undefined), lang) !== undefined;
const texts = code + templates.map((f) => fs.readFileSync(f, "utf8")).join("\n");
for (const [k] of texts.matchAll(/WFRP5E\.[A-Z][A-Za-z]+\.[A-Za-z]+/g)) if (!has(k)) fail(`i18n key missing: ${k}`);

// 6. No book content in the public repo
for (const dir of ["packs", "extract", "packs-src"]) if (fs.existsSync(path.join(ROOT, dir))) fail(`${dir}/ must not be in the public repo`);

if (errors.length) {
  console.error(`${errors.length} problem(s):\n- ${[...new Set(errors)].join("\n- ")}`);
  process.exit(1);
}
console.log(`check: OK (${jsFiles.length} modules, ${templates.length} templates)`);
