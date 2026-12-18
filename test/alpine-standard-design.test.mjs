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
  assert.ok(css.includes("rgba(16,46,40,.94),rgba(16,46,40,.78)), url('/sideboard-mountain-sketch.webp')"));
  assert.ok(css.includes("url('/sideboard-mountain-sketch.webp') center top / 100% auto repeat-y"));
});

test('legal contact address is consistent in both existing document renderers', async () => {
  for (const path of ['src/App.jsx','src/legal-overlay.js']) {
    const source = await read(path);
    assert.equal((source.match(/Obere Dorfstraße 35/g) || []).length, 2);
    assert.equal((source.match(/8713 St\. Stefan ob Leoben/g) || []).length, 2);
    assert.doesNotMatch(source, /Waidbachstraße 2|8700 Leoben/);
  }
});

test('paid sideboard preferences use private per-member image and server-enforced purchase checks', async () => {
  const sql = await read('supabase/migrations/20261218132746_personal_sideboard_background.sql');
  assert.match(sql,/enable row level security/i);
  assert.match(sql,/500,'DECORATION',false/);
  assert.match(sql,/'personal-sideboard-backgrounds','personal-sideboard-backgrounds',false,5242880/);
  assert.equal((sql.match(/k\.sku='sideboard-background'/g)||[]).length,9);
  assert.match(sql,/image_strength between 8 and 24/);
  const market = await read('src/KaufpunkteMarket.jsx');
  assert.match(market,/item\.sku===SIDEBOARD_SKU && owned && <SideboardBackgroundEditor/);
  const runtime = await read('src/sideboard-background-runtime.js');
  assert.match(runtime,/if \(request !== revision \|\| userId !== currentUser\) return;/);
  assert.match(runtime,/URL\.revokeObjectURL/);
  const image = await readFile(new URL('../public/sideboard-mountain-sketch.webp',import.meta.url));
  assert.equal(image.toString('ascii',8,12),'WEBP');
});

test('active admins receive a free sideboard unlock and existing purchases are not debited', async () => {
  const sql=await read('supabase/migrations/20261218133014_personal_sideboard_background_free_admin.sql');
  assert.match(sql,/security invoker/i);
  assert.match(sql,/p\.role::text in \('HEAD_ADMIN','ADMIN','REGIONAL_ADMIN'\)/);
  assert.match(sql,/regional_admin_assignments a where a\.user_id=p\.id and a\.active/);
  assert.match(sql,/p_sku='sideboard-background' and public\.ec_sideboard_background_free_admin\(\)/);
  assert.ok(sql.indexOf("'free_admin',true") < sql.indexOf('purchase_points=purchase_points-price_value'));
  const market=await read('src/KaufpunkteMarket.jsx');
  assert.match(market,/Kostenlos freigeschaltet/);
  assert.match(market,/disabled=\{busy\|\|owned\|\|checking/);
});
