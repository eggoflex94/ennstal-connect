import test from 'node:test';
import assert from 'node:assert/strict';
import { activityDaysAgo, activityLabel, activityTimestamp, activityCounts, activityClass } from '../src/community-calendar.js';

test('Vienna midnight changes activity label even when less than one hour elapsed',()=>{
 const last='2026-12-19T22:55:00Z';
 assert.equal(activityLabel(last,'2026-12-19T22:59:00Z'),'Heute aktiv');
 assert.equal(activityLabel(last,'2026-12-19T23:01:00Z'),'Gestern aktiv');
 assert.match(activityTimestamp(last),/23:55/);
 assert.equal(activityDaysAgo('2026-12-19T23:05:00Z','2026-12-20T08:00:00Z'),0);
});
test('calendar differences are not elapsed 24-hour periods around DST and new year',()=>{
 assert.equal(activityDaysAgo('2026-03-29T00:30:00Z','2026-03-29T22:15:00Z'),1);
 assert.equal(activityDaysAgo('2026-10-25T00:30:00Z','2026-10-25T23:15:00Z'),1);
 assert.equal(activityDaysAgo('2026-12-31T22:30:00Z','2026-12-31T23:10:00Z'),1);
});
test('statistics thresholds and missing dates stay consistent with labels',()=>{
 const now='2026-12-20T00:00:00Z';
 assert.deepEqual(activityCounts(['2026-12-14T01:00:00Z','2026-12-13T23:30:00Z','2026-12-13T12:00:00Z','2026-12-06T12:00:00Z',null,'invalid'],now),{active7:2,inactive14:3});
 assert.equal(activityClass('2026-12-06T12:00:00Z',now),'is-warning');
 assert.equal(activityLabel(null,now),'Noch keine Aktivität');
 assert.equal(activityTimestamp('invalid'),'');
});
