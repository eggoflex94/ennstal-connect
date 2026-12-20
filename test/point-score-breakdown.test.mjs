import test from 'node:test';
import assert from 'node:assert/strict';
import { pointScoreBreakdown, pointScoreBreakdownMarkup, pointCategoryLabel } from '../src/point-score-breakdown.js';
test('activity and bookings reconcile 27 points without counting transactions twice',()=>{
 const data={score:27,manual_adjustment:20,components:{online:0,forum_posts:0,forum_replies:0,friendships:3,groups:0,events:0,polls:0,community_requests:0,profile:4,adjustments:20},history:[{amount:20,category:'CHRISTMAS_2026'}]};
 const b=pointScoreBreakdown(data);
 assert.equal(b.activity,7);assert.equal(b.booked,20);assert.equal(b.total,27);assert.equal(b.difference,0);
 assert.deepEqual(b.rows.map(r=>[r.label,r.amount]),[['Freundschaften',3],['Profilangaben',4]]);
 const markup=pointScoreBreakdownMarkup(data);
 assert.match(markup,/Freundschaften.*\+3/);assert.match(markup,/Profilangaben.*\+4/);
 assert.match(markup,/Gesamtpunktestand.*27/);
 assert.equal(pointCategoryLabel('CHRISTMAS_2026'),'Weihnachtsgeschenk');
});
test('negative booking balance is displayed and missing component data is not invented',()=>{
 const b=pointScoreBreakdown({score:-4,components:{profile:4,adjustments:-8}});
 assert.equal(b.booked,-8);assert.equal(b.difference,0);
 assert.equal(pointScoreBreakdown({score:10}),null);
});
