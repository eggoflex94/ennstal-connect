import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8');

test('shop author selection is searchable, founder-only and saves the selected UUID', async () => {
  const market = await read('src/KaufpunkteMarket.jsx');
  assert.match(market, /const canChangeAuthor=profile\?\.is_primary_head_admin===true&&profile\?\.account_status==='ACTIVE'/);
  assert.match(market, /canChangeAuthor&&\(editingSku===item\.sku/);
  assert.match(market, /\.eq\("account_status","ACTIVE"\)/);
  assert.match(market, /\.ilike\("nickname"/);
  assert.match(market, /kaufpunkte_set_author_by_id",\{p_sku:item\.sku,p_author_id:selected\.id\}/);
  assert.match(market, /setAuthors\(current=>\(\{\.\.\.current,\[author\.sku\]:author\}\)\)/);
  assert.doesNotMatch(market, /window\.prompt\("Neuer Artikelautor/);
});

test('author migration preserves the legacy nickname RPC and explicitly guards UUID updates', async () => {
  const sql = await read('supabase/migrations/20261218224627_fix_kaufpunkte_author_selection.sql');
  assert.match(sql, /select p\.id into strict v_author/);
  assert.doesNotMatch(sql, /\bmin\s*\(\s*id\s*\)/i);
  assert.match(sql, /auth\.uid\(\) is null or not exists/);
  assert.match(sql, /is_primary_head_admin = true and account_status = 'ACTIVE'/);
  assert.match(sql, /p\.id = p_author_id and p\.account_status = 'ACTIVE'/);
  assert.match(sql, /update public\.kaufpunkte_catalog set author_id = v_author\.id where sku = p_sku and active = true/);
  assert.match(sql, /revoke all on function public\.kaufpunkte_set_author_by_id\(text, uuid\) from public, anon, authenticated/);
  assert.match(sql, /grant execute on function public\.kaufpunkte_set_author_by_id\(text, uuid\) to authenticated/);
});
