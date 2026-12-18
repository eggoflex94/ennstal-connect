import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {roleIdentity, roleStarDisplaySrc} from '../src/roleIdentity.js';
import {OPERATOR_PROFILE_ID} from '../src/operator-identity.js';
const source = p => readFileSync(new URL('../src/'+p,import.meta.url),'utf8');

test('profile visitors show the current star for every role',()=>{
 const cases=[
  [{id:OPERATOR_PROFILE_ID,role:'HEAD_ADMIN'},'/role-star-red.svg'],
  [{role:'ADMIN'},'/role-star-admin.svg?v=20261219-orange'],
  [{role:'SUPPORTER'},'/supporter-star.svg?v=20261219-violet'],
  [{role:'MEMBER',account_badge:'BUSINESS'},'/role-star-business.svg'],
  [{role:'MUNICIPALITY'},'/role-star-green.svg'],
  [{role:'MEMBER'},null]
 ];
 for(const [profile,expected] of cases) assert.equal(roleStarDisplaySrc(roleIdentity(profile).icon),expected);
});

test('all profile visitor rendering paths use the shared identity and versioned star',()=>{
 const main=source('dashboard-community-realtime.js');
 const fallback=source('personal-dashboard-final-fix.js');
 const shell=source('regional-shell.js');
 assert.match(main,/function profileStar\(profile\) \{\s*return roleIdentity\(profile\)\.icon/);
 assert.match(main,/roleStarDisplaySrc\(profileStar\(/);
 assert.match(fallback,/function personStar\(p\)\{return roleIdentity\(p\)\.icon/);
 assert.match(fallback,/roleStarDisplaySrc\(personStar\(/);
 assert.match(shell,/function roleStar\(person\)\{return roleIdentity\(person\)\.icon/);
 assert.match(shell,/roleStarDisplaySrc\(roleStar\(person\)\)/);
});
