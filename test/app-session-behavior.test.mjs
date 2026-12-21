import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import { transform } from 'esbuild';
import { loadSections } from '../src/sectionLoader.js';
import { createRefreshScheduler } from '../src/refreshScheduler.js';

const source = await fs.readFile(new URL('../src/App.jsx', import.meta.url), 'utf8');
const { code } = await transform(source, { loader: 'jsx', format: 'cjs' });
const names = [...source.matchAll(/const\s+\[(\w+),\s*\w+\]\s*=\s*useState\(/g)].map(match => match[1]);
const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};

function mountApp(getSession, responseForTable, approval = { status: "APPROVED" }) {
  const state = {}, refs = [], effects = [], timers = new Set(), queriedTables = [];
  let stateIndex = 0, authListener;
  const React = {
    createElement: () => null,
    useState(initial) {
      const name = names[stateIndex++];
      const value = typeof initial === "function" ? initial() : initial;
      state[name] = value;
      return [value, value => { state[name] = typeof value === 'function' ? value(state[name]) : value; }];
    },
    useMemo: fn => fn(),
    useRef: value => { const ref = { current: value }; refs.push(ref); return ref; },
    useEffect: fn => effects.push(fn)
  };
  const supabase = {
    auth: {
      getSession,
      onAuthStateChange: fn => { authListener = fn; return { data: { subscription: { unsubscribe() {} } } }; }
    },
    rpc: async name => ({ data: name === "ec_my_account_approval" ? approval : [], error: null }),
    from(table) {
      queriedTables.push(table);
      let id;
      const query = new Proxy({}, { get(_target, key) {
        if (key === 'then') return (resolve, reject) => Promise.resolve(responseForTable?.(table, id) ?? {
          data: table === 'profiles' ? { id, role: 'MEMBER', account_status: 'ACTIVE' } : [], error: null
        }).then(resolve, reject);
        return (...args) => { if (key === 'eq' && args[0] === 'id') id = args[1]; return query; };
      } });
      return query;
    }
  };
  const context = {
    module: { exports: {} }, exports: {}, console, setTimeout, clearTimeout,
    location: { hash: '' },
    window: { setTimeout(fn,ms){const id=setTimeout(fn,ms);timers.add(id);return id;}, clearTimeout(id){clearTimeout(id);timers.delete(id);}, sessionStorage: {getItem(){return null;}}, addEventListener() {}, removeEventListener() {} },
    require(name) {
      if (name === 'react') return React;
      if (name.includes('supabaseClient')) return { supabase, supabaseUnavailableMessage: 'offline' };
      if (name.includes('member-score')) return { loadMemberScores: async () => new Map() };
      if (name.includes('sectionLoader')) return { loadSections };
      if (name.includes('refreshScheduler')) return { createRefreshScheduler };
      return { default() {} };
    }
  };
  vm.runInNewContext(code, context);
  context.module.exports.default();
  const load = refs.find(ref => typeof ref.current === 'function').current;
  const authEffect = effects.find(effect => effect.toString().includes('onAuthStateChange'));
  return { state, load, queriedTables, dispose: () => {for(const timer of timers)clearTimeout(timer);timers.clear();}, subscribe: () => authEffect(), auth: (...args) => authListener(...args) };
}

test('a delayed response from an older session cannot overwrite the newer account', async t => {
  const oldSession = deferred();
  let calls = 0;
  const app = mountApp(() => ++calls === 1 ? oldSession.promise : Promise.resolve({ data: { session: { user: { id: 'new-user' } } } }));
  t.after(()=>{oldSession.resolve({data:{session:null}});app.dispose();});
  const oldLoad = app.load();
  await app.load();
  assert.equal(app.state.profile.id, 'new-user');
  oldSession.resolve({ data: { session: { user: { id: 'old-user' } } } });
  await oldLoad;
  assert.equal(app.state.user.id, 'new-user');
  assert.equal(app.state.profile.id, 'new-user');
});

test('sign-out clears private state immediately and invalidates an in-flight load', async t => {
  const session = deferred();
  const app = mountApp(() => session.promise);
  const cleanup = app.subscribe();
  t.after(()=>{session.resolve({data:{session:null}});cleanup();app.dispose();});
  app.state.messages = [{ content: 'private' }];
  app.state.memberEmails = { admin: 'private@example.test' };
  const pending = app.load();
  app.auth('SIGNED_OUT', null);
  assert.equal(app.state.messages.length, 0);
  assert.equal(Object.keys(app.state.memberEmails).length, 0);
  assert.equal(app.state.user, null);
  session.resolve({ data: { session: { user: { id: 'old-user' } } } });
  await pending;
  assert.equal(app.state.user, null);
  assert.equal(app.state.profile, null);
  cleanup();
});

test('profile and other sections appear while one data request is still pending', async t => {
  const slow = deferred();
  const app = mountApp(async () => ({ data: { session: { user: { id: 'member' } } } }), table => table === 'messages' ? slow.promise : undefined);
  t.after(()=>{slow.resolve({data:[],error:null});app.dispose();});
  const loading = app.load();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(app.state.profile.id, 'member');
  assert.ok(app.state.sectionStatus.pending.includes('Nachrichten'));
  assert.ok(!app.state.sectionStatus.pending.includes('Forum'));
  slow.resolve({ data: [{ id: 'message' }], error: null });
  await loading;
  assert.equal(app.state.messages[0].id, 'message');
  assert.equal(app.state.sectionStatus.pending.length, 0);
});

test('failed background reload preserves existing messages and exposes a retry state', async t => {
  const app = mountApp(async () => ({ data: { session: { user: { id: 'member' } } } }), table => table === 'messages' ? { data: null, error: { message: 'offline' } } : undefined);
  t.after(app.dispose);
  app.state.messages = [{ id: 'existing' }];
  await app.load();
  assert.equal(app.state.messages[0].id, 'existing');
  assert.ok(app.state.sectionStatus.failed.includes('Nachrichten'));
  assert.equal(app.state.sectionStatus.pending.length, 0);
});


test('pending account does not query private community sections', async t => {
 const app=mountApp(async()=>({data:{session:{user:{id:"pending-member"}}}}),undefined,{status:"PENDING"});t.after(app.dispose);await app.load();assert.equal(app.state.approvalGate.status,"PENDING");assert.equal(app.state.profile,null);assert.equal(app.state.messages.length,0);assert.ok(!app.queriedTables.includes("messages"));assert.ok(!app.queriedTables.includes("friendships"));
});
