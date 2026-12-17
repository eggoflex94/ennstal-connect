import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { connectMoment } from '../src/connectMoment.js';

test('daily prompts use Vienna local time and cover seven activities', () => {
  const moments=Array.from({length:7},(_,i)=>connectMoment(new Date(Date.UTC(2026,11,14+i,12))));
  assert.equal(new Set(moments.map(moment=>moment.label)).size,7);
  assert.equal(connectMoment(new Date('2026-12-13T23:01:00Z')).label,'Frage der Woche');
  assert.equal(connectMoment(new Date('2026-12-13T22:59:00Z')).label,'Menschen aus dem Ennstal');
  for(const moment of moments){
    assert.ok(moment.action && moment.text);
    assert.ok(moment.page ? ['profile','members','events'].includes(moment.page) : ['REGIONALER_TIPP','WANDERPARTNER'].includes(moment.category) && moment.title);
  }
});
test('connect moments reuse the board and keep all posts accessible',()=>{
  const app=readFileSync(new URL('../src/App.jsx',import.meta.url),'utf8');
  assert.match(app,/visibleRequests=showAll\?activeRequests:activeRequests\.slice\(0,3\)/);
  assert.match(app,/className="ec-connect-moment"/);
  assert.match(app,/defaultValue=\{draft\?\.category\|\|"REGIONALER_TIPP"\}/);
  assert.match(app,/onSubmit=\{onCreateRequest\}/);
  assert.match(app,/Alle \$\{activeRequests\.length\} Beiträge anzeigen/);
});
