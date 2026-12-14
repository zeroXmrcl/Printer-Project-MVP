import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

test("theme tokens follow the OS and stay on one cool charcoal system", async () => {
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  assert.match(css, /color-scheme:\s*dark/);
  assert.match(css, /@media \(prefers-color-scheme: light\)/);
  assert.match(css, /--page:\s*#101010/);
  assert.match(css, /--page:\s*#f4f4f5/);
  assert.match(css, /--ok:\s*#3ddc84/);
  assert.match(css, /--ok:\s*#157a45/);
  assert.equal(/data-theme/.test(css), false);
  assert.equal(/--admin-bg/.test(css), false);
  assert.equal(/art-gallery/.test(css), false);
  assert.equal(/print-rail/.test(css), false);
  assert.equal(/print-plate/.test(css), false);
  assert.equal(/gooey/.test(css), false);
  assert.match(css, /\.cinema\s*\{/);
  assert.match(css, /\.board-sheet\s*\{/);
  assert.match(css, /\.cam-overlay\s*\{/);
  assert.match(css, /\.cinema-home/);
});

test("corner radius stays at 4px except a true circle", async () => {
  const root = fileURLToPath(new URL("../", import.meta.url));
  const files = await walk(root);
  const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
  for (const match of css.matchAll(/--r-[a-z]+:\s*([^;]+)/g)) {
    const px = match[1].trim().match(/^(\d+(?:\.\d+)?)px$/);
    assert.ok(px, match[0]);
    assert.ok(Number(px[1]) <= 4, match[0]);
  }
  for (const block of css.split("}")) {
    const radius = block.match(/border-radius:\s*([^;]+)/);
    if (!radius) continue;
    const raw = radius[1].trim();
    if (raw.startsWith("var(--r-") || raw === "0" || raw === "0px") continue;
    if (raw === "50%") {
      const width = block.match(/width:\s*(\d+(?:\.\d+)?)px/);
      const height = block.match(/height:\s*(\d+(?:\.\d+)?)px/);
      assert.equal(width?.[1], height?.[1], "50% radius is only for an equal-sided circle");
      continue;
    }
    const px = raw.match(/^(\d+(?:\.\d+)?)px$/);
    assert.ok(px, raw);
    assert.ok(Number(px[1]) <= 4, raw);
  }
  for (const file of files) {
    const source = await readFile(file, "utf8");
    assert.equal(/rounded-(?:sm|md|lg|xl|2xl|3xl|full)\b/.test(source), false, file);
    assert.equal(/\b(?:9999|999|99)px\b/.test(source), false, file);
    for (const match of source.matchAll(/borderRadius:\s*(\d+(?:\.\d+)?)/g)) {
      assert.ok(Number(match[1]) <= 4, `${file} ${match[0]}`);
    }
    for (const match of source.matchAll(/\brx="(\d+(?:\.\d+)?)"/g)) {
      assert.ok(Number(match[1]) <= 4, `${file} ${match[0]}`);
    }
  }
});

async function walk(folder: string): Promise<string[]> {
  const entries = await readdir(folder, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (entry.name === ".next" || entry.name === "node_modules") continue;
    const next = path.join(folder, entry.name);
    if (entry.isDirectory()) files.push(...await walk(next));
    else if (/\.(css|tsx|ts|svg)$/.test(entry.name)) files.push(next);
  }
  return files;
}

test("chrome wordmark is Printcast and settings stay out of the header", async () => {
  const chrome = await readFile(new URL("../components/chrome.tsx", import.meta.url), "utf8");
  assert.match(chrome, /export const BRAND = "Printcast"/);
  assert.match(chrome, /href="\/prints"/);
  assert.match(chrome, /href="\/energy"/);
  assert.equal(/href="\/admin"/.test(chrome), false);
  assert.equal(/Bench printer/.test(chrome), false);
});
