import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
const src=f=>read(new URL('../'+f,import.meta.url),'utf8');
test('regional dashboard server scopes data and personal tasks to the active region and owner',()=>{
 const sql=src('supabase/migrations/20261221200200_operator_region_dashboard.sql');
 assert.match(sql,/r is distinct from p_region/);
 assert.match(sql,/public.ec_account_released\(auth.uid\(\)\)/);
 assert.match(sql,/p.is_primary_head_admin and p.role::text='HEAD_ADMIN'/);
 assert.match(sql,/t.user_id=auth.uid\(\) and t.region_id=r/);
 assert.match(sql,/where id=p_task_id and user_id=auth.uid\(\) and region_id=r/);
 for(const right of ['MEMBERS','EVENTS','GROUPS','PROPERTIES','BUSINESSES','manage_reports','manage_verifications','account_review'])assert.ok(sql.includes(right));
 const dash=src('src/RegionalDashboard.jsx');
 const evalStats=vm.runInNewContext(dash.slice(dash.indexOf('const stats='),dash.indexOf('function openArea')).replace('export function','function')+'\nvisibleStats');
 assert.deepEqual(Array.from(evalStats({members:0,events:2}).map(x=>x.key)),['members','events']);
 assert.equal(evalStats({members:0})[0].value,0);
 assert.match(dash,/result.data\?\.region_id===region.id/);
});
test('calendar uses Vienna dates and correct Monday-first month lengths',()=>{
 const cal=src('src/RegionalCalendar.jsx');const vmCode=cal.slice(cal.indexOf('const zone='),cal.indexOf('export default')).replaceAll('export function','function')+'\n({dateKey,calendarDays})';
 const {dateKey,calendarDays}=vm.runInNewContext(vmCode);
 assert.equal(dateKey('2026-12-31T23:30:00Z'),'2027-01-01');
 assert.equal(dateKey('invalid'),'');
 const feb=calendarDays(2028,2);assert.equal(feb[0],null);assert.equal(feb.at(-1),29);
 assert.equal(calendarDays(2026,12).at(-1),31);
 assert.match(cal,/e.region_id!==region.id/);assert.match(src('src/App.jsx'),/id=\{\x60ec-event-\$\{event.id\}\x60\}/);
});
test('design trials change the visible layout, never purchase or save; escape and region change end the trial',()=>{
 const rt=src('src/standard-theme-runtime.js');
 const code=rt.slice(rt.indexOf('function endPreview()'),rt.indexOf("window.addEventListener('ec:theme-preview'"));
 assert.doesNotMatch(code,/supabase|persistSavedLayout|savedLayout\s*=|localStorage|kaufpunkte_buy/);
 assert.match(rt,/shownLayout\(\)/);
 assert.match(rt,/e.key==='Escape'&&previewLayout/);
 assert.match(rt,/ec:region-change', \(\) => \{ endPreview\(\)/);
 const market=src('src/KaufpunkteMarket.jsx');assert.equal((market.match(/<DesignPreviewButton sku=\{item.sku\}/g)||[]).length,2);
});
test('badges are non-role milestones; leaderboard only opted-in, approved members and greeting state is server-backed',()=>{
 const ui=src('src/RegionalEngagement.jsx');
 const get=vm.runInNewContext(ui.slice(ui.indexOf('const badges='),ui.indexOf('export default')).replace('export function','function')+'\nearnedBadges');
 assert.equal(get(29).length,0);assert.equal(get(30).length,1);assert.equal(get(900).length,4);
 const sql=src('supabase/migrations/20261221200100_region_welcome_status.sql');
 assert.match(sql,/o.user_id=p.id and o.enabled/);assert.match(sql,/public.ec_account_released\(p.id\)/);assert.match(sql,/p.home_region_id=p_region/);
 assert.match(sql,/w.sender_id=uid and w.recipient_id=p.id/);assert.match(ui,/data\?\.sent/);
 assert.match(src('src/App.jsx'),/<RegionWelcome key=\{activeRegion\?\.id\}/);
});
test('dark mode is independent of saved layout and applies system preference',()=>{
 const runtime=src('src/standard-theme-runtime.js'),css=src('src/community-upgrades.css');assert.match(runtime,/prefers-color-scheme: dark/);
 assert.match(runtime,/ec-appearance-mode/);assert.match(css,/data-ec-appearance="dark"/);
 assert.doesNotMatch(runtime.slice(runtime.indexOf('const appearanceMedia=')),/profile_layout|kaufpunkte_buy/);
});
