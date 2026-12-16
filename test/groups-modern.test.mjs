import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const main = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/groups-modern.css", import.meta.url), "utf8");
test("group cards retain existing actions and responsive full-width content", () => {
  const groups = app.slice(app.indexOf("function GroupsPage("), app.indexOf("function MemberGroups("));
  for (const token of ['group-card-body','group-grid','onJoin(group)','onLeave(group)','onOpen(group)','canModerate(group)','onEdit(group)','onDelete(group)','onMakeGlobal(group)','onTransfer(group)']) assert.ok(groups.includes(token), token);
  assert.ok(main.trimEnd().endsWith('import "./groups-modern.css";'));
  assert.ok(css.includes('repeat(auto-fit, minmax(min(100%, 290px), 1fr))'));
  assert.match(css, /group-card > \.group-card-body\s*\{\s*display: contents !important;/);
  assert.ok(css.includes('grid-column: 1 / -1 !important;'));
  assert.ok(css.includes('white-space: normal !important;'));
});
