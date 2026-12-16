import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const icons = read("src/dock-icon-color-authority.js");
const shell = read("src/regional-shell.js");
const dashboard = read("src/dashboard-community-realtime.js");
const css = read("src/personal-dock-modern.css");

test("community news is removed only from the personal dock and its background loader", () => {
  assert.doesNotMatch(shell, /data-ec-detail="news"|data-panel="news"|supabase\.from\('news'\)/);
  assert.doesNotMatch(dashboard, /supabase\.from\('news'\)|table: 'news'/);
  assert.match(shell, /data-ec-detail="visits"/);
  assert.match(dashboard, /from\('profile_visits'\)/);
  assert.match(read("src/main.jsx"), /import "\.\/personal-dock-modern\.css";/);
});

test("admin disclosure opens and closes existing permission-gated tools", () => {
  const tokens = new Set();
  const classList = {
    add(...values) { values.forEach(v => tokens.add(v)); },
    remove(...values) { values.forEach(v => tokens.delete(v)); },
    contains(v) { return tokens.has(v); },
    toggle(v) { if (tokens.has(v)) { tokens.delete(v); return false; } tokens.add(v); return true; }
  };
  let toggle, tools = [];
  const grid = {
    classList,
    querySelector: () => toggle,
    querySelectorAll: () => tools,
    appendChild(node) { toggle = node; }
  };
  const makeTool = (central = false) => ({ dataset: { ecAdminCentralHub: central ? "1" : "0" }, classList: { contains: () => false }, hidden: false });
  const count = { textContent: "" };
  const attrs = {};
  const button = { setAttribute(key, value) { attrs[key] = value; }, querySelector: () => count, remove() { toggle = null; } };
  const source = icons.slice(icons.indexOf("function syncAdminDisclosure("), icons.indexOf("function applyAll()"));
  const fn = vm.runInNewContext(source + "\nsyncAdminDisclosure", { document: { createElement: () => button } });
  fn(grid, false); assert.equal(toggle, undefined);
  tools = [makeTool(true), makeTool(), makeTool()];
  fn(grid, true);
  assert.equal(toggle, button); assert.equal(attrs["aria-expanded"], "false"); assert.equal(count.textContent, "2");
  button.onclick(); assert.equal(attrs["aria-expanded"], "true"); assert.ok(tokens.has("ec-admin-tools-open"));
  button.onclick(); assert.equal(attrs["aria-expanded"], "false"); assert.ok(!tokens.has("ec-admin-tools-open"));
  tools = [makeTool(true)]; fn(grid, true); assert.equal(toggle, null);
  assert.ok(!tokens.has("ec-admin-disclosure-ready"));
});

test("dock has readable two-column controls and bounded visitor list without empty avatar columns", () => {
  assert.match(css, /repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /font-size: 11px !important/);
  assert.match(css, /max-height: 330px !important/);
  assert.match(css, /:has\(> \.ec-profile-visitor-avatar\)/);
  for (const label of ["Statistik", "News-Popups", "Regionaladmins entfernen", "Inaktive Mitglieder"]) assert.ok(icons.includes("'" + label + "'"));
});
