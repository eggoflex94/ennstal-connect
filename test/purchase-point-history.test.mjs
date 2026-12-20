import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
const read = p => readFile(new URL('../' + p, import.meta.url), 'utf8');

test('both point-list surfaces use the shared purchase overview', async () => {
  const dashboard = await read('src/dashboard-top-polish.js');
  const profile = await read('src/profile-admin-tools-runtime.js');
  assert.match(dashboard, /renderPurchasePointOverview\(overlay\.querySelector\('\.ec-self-purchase-overview'\),targetId\)/);
  assert.match(profile, /ctx\.isHead\?'<div class="ec-profile-admin-section ec-admin-purchase-overview"/);
  assert.match(profile, /renderPurchasePointOverview\(purchases,ctx\.target\.id\)/);
  assert.match(profile, /Die Punkteliste des Hauptadmins ist privat/);
});

test('purchase overview renders balance, permanent items and actual expenditures', async () => {
  const source = (await read('src/purchase-point-history.js'))
    .replace("import { supabase } from './supabaseClient';", '')
    .replace('export async function', 'async function').replace('export function','function');
  class Element {
    constructor(tag) { this.tag = tag; this.children = []; this.textContent = ''; this.isConnected = true; this.classList = { add() {} }; }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this.children = children; }
    addEventListener() {}
  }
  const texts = el => [el.textContent,...el.children.flatMap(texts)];
  const container = new Element('div');
  const context = {
    document: { createElement: tag => new Element(tag) },
    supabase: { rpc: async (name, args) => {
      if(name === 'ec_gift_point_history'){
        assert.equal(args.p_member,'test-member');
        return {data:[{amount:15,member:{nickname:'Anna'},date:'2026-12-20'},{amount:-5,member:{nickname:'Ben'},date:'2026-12-20'}]};
      }
      assert.equal(name, 'kaufpunkte_point_overview');
      assert.equal(args.p_user_id, 'test-member');
      return { data: { member_id: 'test-member', balance: 42, owned: [{title:'Blau',price:20,date:'2026-10-10'}], purchase_history:[{title:'Mitglied hervorheben',price:30,date:'2026-10-11'}],history_count:1 } };
    } }
  };
  await runInNewContext(source + '\nrenderPurchasePointOverview(container, "test-member")', {...context,container});
  const visible = texts(container);
  for (const expected of ['42 [k]','Blau','20 [k]','Mitglied hervorheben','−30 [k]','Erhalten von Anna','+15 [k]','Verschenkt an Ben','-5 [k]']) assert.ok(visible.includes(expected), expected);
});

test('purchase data can only be read by the owner or active primary head admin', async () => {
  const sql = await read('supabase/migrations/20261218225039_founder_kaufpunkte_point_overview.sql');
  assert.match(sql,/kaufpunkte_purchases for select to authenticated/);
  assert.match(sql,/kaufpunkte_spend_history for select to authenticated/);
  assert.match(sql,/p\.is_primary_head_admin = true and p\.role::text = 'HEAD_ADMIN' and p\.account_status = 'ACTIVE'/);
  assert.match(sql,/v_uid <> p_user_id and not coalesce\(v_is_founder, false\)/);
  assert.match(sql,/security invoker/i);
  assert.match(sql,/revoke all on function public\.kaufpunkte_point_overview\(uuid\) from public, anon, authenticated/);
  assert.doesNotMatch(sql, /\b(update|insert|delete)\s+(public\.|into\s+public\.|from\s+public\.)/i);
});

test('tabs switch to Kaufpunkte without hiding or changing the point records', async () => {
  const source=(await read('src/purchase-point-history.js')).replace("import { supabase } from './supabaseClient';", '').replace('export async function','async function').replace('export function','function');
  class Element {
    constructor(){this.children=[];this.attrs={};this.events={};this.hidden=false;}
    setAttribute(k,v){this.attrs[k]=v;}
    addEventListener(k,v){this.events[k]=v;}
    replaceChildren(...children){this.children=children;}
  }
  const host=new Element(), community=new Element(), purchases=new Element();
  runInNewContext(source+'\nwirePointListTabs(host, community, purchases)',{document:{createElement:()=>new Element()},host,community,purchases});
  assert.equal(community.hidden,false);assert.equal(purchases.hidden,true);
  host.children[1].events.click();
  assert.equal(community.hidden,true);assert.equal(purchases.hidden,false);
  assert.equal(host.children[1].attrs['aria-pressed'],'true');
  host.children[0].events.click();
  assert.equal(community.hidden,false);assert.equal(purchases.hidden,true);
});
