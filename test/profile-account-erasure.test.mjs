import test from 'node:test';
import assert from 'node:assert/strict';
import { canEraseProfile, eraseProfile, ERASURE_CONFIRMATION } from '../src/profile-account-erasure.js';
import { readFileSync } from 'node:fs';

const context = { isHead: true, viewer: { id: 'operator', role: 'HEAD_ADMIN', is_primary_head_admin: true, account_status: 'ACTIVE' }, target: { id: 'member', role: 'MEMBER', nickname: 'Test' } };
function harness({ plan = { eligible: true, blockers: [], fileCount: 2 }, confirm = true, phrase = ERASURE_CONFIRMATION, result = { completed: true }, current = true } = {}) {
  const calls = [], notices = [];
  return { calls, notices, deps: {
    invoke: async (name, { body }) => { assert.equal(name, 'operator-account-erasure'); calls.push(body); return { data: body.action === 'preview' ? plan : result }; },
    confirm: () => confirm, prompt: () => phrase, notify: message => notices.push(message), isCurrent: () => current
  }};
}
test('only active primary operator can erase other non-head-admin profiles', () => {
  assert.equal(canEraseProfile(context), true);
  for (const ctx of [
    {...context, isHead:false},
    {...context, viewer:{...context.viewer, is_primary_head_admin:false}},
    {...context, viewer:{...context.viewer, account_status:'SUSPENDED'}},
    {...context, target:{...context.target, role:'HEAD_ADMIN'}},
    {...context, target:{...context.target, is_primary_head_admin:true}},
    {...context, target:{...context.target, id:context.viewer.id}}
  ]) assert.equal(canEraseProfile(ctx), false);
});
test('blocked, invalid or cancelled preview never invokes erase', async () => {
  for (const options of [{plan:{eligible:false,blockers:['hold'],fileCount:1}}, {plan:{eligible:true}}, {confirm:false}, {phrase:'LÖSCHEN'}]) {
    const h=harness(options);
    assert.equal(await eraseProfile(context,h.deps),false);
    assert.deepEqual(h.calls,[{action:'preview',targetId:'member'}]);
  }
});
test('confirmed erasure uses exact target and confirmation', async () => {
  const h=harness();
  assert.equal(await eraseProfile(context,h.deps),true);
  assert.deepEqual(h.calls,[{action:'preview',targetId:'member'},{action:'erase',targetId:'member',confirmation:ERASURE_CONFIRMATION,verifiedRequest:true}]);
});
test('does not report success for incomplete server response or detached modal', async () => {
  const h=harness({result:{completed:false}});
  assert.equal(await eraseProfile(context,h.deps),false);
  assert.match(h.notices[0],/Keine vollständige Löschung/);
  const closed=harness({current:false});
  assert.equal(await eraseProfile(context,closed.deps),false);
  assert.equal(closed.calls.length,0);
});
test('profile tools contain protected entry and handler', () => {
  const source=readFileSync(new URL('../src/profile-admin-tools-runtime.js',import.meta.url),'utf8');
  assert.match(source,/if\(canEraseProfile\(ctx\)\)blocks\.push\(section\('⚠','Kontolöschung'/);
  assert.match(source,/action==='erase-account'&&canEraseProfile\(ctx\)/);
});
