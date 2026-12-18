import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('Alpine Edition preserves final group authority and only applies to the free Standard design', async () => {
  const css = (await read('src/alpine-standard.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  const main = await read('src/main.jsx');
  const imports = [...main.matchAll(/import\s+["']([^"']+\.css)["']/g)];
  assert.equal(imports.at(-2)?.[1], './alpine-standard.css');
  assert.equal(imports.at(-1)?.[1], './groups-modern.css');
  const selectorLines = css.split('\n').map(line => line.trim())
    .filter(line => (line.endsWith('{') || line.endsWith(',')) && !line.startsWith('@'));
  assert.ok(selectorLines.length > 30);
  for (const selector of selectorLines) {
    assert.ok(selector.startsWith('html[data-ec-theme="standard"]'), 'Alpine selector escaped Standard: ' + selector);
  }
  assert.match(css, /flex-wrap:\s*nowrap\s*!important/);
});

test('Alpine Edition does not hide, reorder or disable existing actions', async () => {
  const css = (await read('src/alpine-standard.css')).replace(/\/\*[\s\S]*?\*\//g, '');
  // The only display override restores the existing mobile navigation labels.
  assert.doesNotMatch(css, /(?:^|[;{}])\s*(?:visibility|pointer-events|opacity|position|order|z-index|content|overflow)\s*:/m);
  assert.deepEqual([...css.matchAll(/(?:^|[;{}])\s*display\s*:\s*([^;]+);/gm)].map(match => match[1].trim()), ['block !important']);
  assert.match(css, /\.ec-top-nav > button\[data-ec-page\] > span\s*\{\s*display: block !important;/);
  assert.match(css, /--ec-logo-region:\s*#183e36/);
  assert.match(css, /--ec-logo-connect:\s*#47745b/);
  assert.match(css, /\.ec-magazine-hero:has\(>img\)::before/);
  assert.match(css, /\.ec-compact-menu-item/);
  assert.match(css, /\.ec-sidebar-ads/);
});


test('existing release announcement retains its original stylesheet', async () => {
  const main = await read('src/main.jsx');
  assert.match(main, /import "\.\/today-updates-popup\.css";/);
  assert.match(main, /import "\.\/today-updates-popup\.js";/);
});

test('compact Alpine dock retains readable horizontal actions and matched desktop gutters', async () => {
  const css = await read('src/alpine-standard.css');
  assert.match(css, /grid-template-columns: 18px minmax\(0,1fr\) !important/);
  assert.match(css, /min-height: 44px !important/);
  assert.match(css, /--ec-logo-mark-2: #183e36/);
  assert.match(css, /padding-right: 300px !important/);
  assert.match(css, /padding-right: 316px !important/);
});

test('Alpine sideboard preserves its compact structure with a contrast-layered mountain panorama', async () => {
  const css = await read('src/alpine-standard.css');
  assert.ok(css.includes("rgba(16,46,40,.96) 0%,rgba(16,46,40,.86) 55%,rgba(16,46,40,.55) 100%), url('/hero.jpg')"));
  assert.ok(css.includes("rgba(248,251,247,.88),#fff 310px), url('/hero.jpg')"));
});

test('legal contact address is consistent in both existing document renderers', async () => {
  for (const path of ['src/App.jsx','src/legal-overlay.js']) {
    const source = await read(path);
    assert.equal((source.match(/Obere Dorfstraße 35/g) || []).length, 2);
    assert.equal((source.match(/8713 St\. Stefan ob Leoben/g) || []).length, 2);
    assert.doesNotMatch(source, /Waidbachstraße 2|8700 Leoben/);
  }
});
