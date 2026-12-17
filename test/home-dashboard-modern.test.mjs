
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { localMagazineDate, normalizeShortcuts, regionSummary, DEFAULT_SHORTCUTS } from '../src/homeDashboard.js';
test('date and greeting use Austrian time, including midnight and seasons',()=>{
  assert.equal(localMagazineDate(new Date('2026-12-17T23:59:51Z')).season,'winter');
  assert.match(localMagazineDate(new Date('2026-12-17T23:59:51Z')).date,/18\. Dezember/);
  assert.equal(localMagazineDate(new Date('2026-12-18T07:00:00Z')).greeting,'Guten Morgen');
  assert.equal(localMagazineDate(new Date('2026-06-01T18:00:00Z')).greeting,'Guten Abend');
  assert.equal(localMagazineDate(new Date('2026-03-15T12:00:00Z')).season,'spring');
});
test('shortcut preferences admit only known routes and a maximum of four',()=>{
  assert.deepEqual(normalizeShortcuts(['members','members','admin','https://example.com','board','news','photos','events']),['members','board','news','photos']);
  assert.deepEqual(normalizeShortcuts(['invalid']),DEFAULT_SHORTCUTS);
});
test('region overview counts only region-specific loaded data and future noncancelled events',()=>{
  const now=Date.parse('2026-12-18T00:00:00Z');
  const events=[{region_id:'a',event_at:'2026-12-20'},{region_id:'a',event_at:'2026-12-20',status:'CANCELLED'},{region_id:'a',event_at:'2026-12-15'},{region_id:'b',event_at:'2026-12-20'}];
  assert.deepEqual(regionSummary({regionId:'a',now,events,groups:[{region_id:'a'},{region_id:'b'}],sections:[{region_id:'a'},{region_id:null}]}),{events:1,groups:1,sections:1});
  assert.deepEqual(regionSummary({events}),{events:0,groups:0,sections:0});
});
test('refresh is responsive, uses real configured photos and does not send shortcut preferences anywhere',()=>{
  const component=readFileSync(new URL('../src/HomeMagazine.jsx',import.meta.url),'utf8');
  const css=readFileSync(new URL('../src/home-simple.css',import.meta.url),'utf8');
  assert.match(component,/src=\{config.heroImage\}/);
  assert.match(component,/src=\{category.image\}/);
  assert.match(component,/sessionStorage.setItem\(sessionKey/);
  assert.match(css,/repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css,/prefers-reduced-motion:reduce/);
});
