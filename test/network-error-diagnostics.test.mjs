import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const monitor=readFileSync(new URL('../src/error-monitor.js',import.meta.url),'utf8');
const center=readFileSync(new URL('../src/admin-error-center.js',import.meta.url),'utf8');
test('network endpoint strips query parameters and provides useful diagnostics',()=>{
 assert.match(monitor,/url\.origin \+ url\.pathname/);
 assert.match(monitor,/endpoint: safeEndpoint/);
 assert.match(monitor,/occurred_at: new Date\(\)\.toISOString\(\)/);
 assert.match(center,/ec-error-hint/);
});


import vm from 'node:vm';
import { createNetworkFetch } from '../src/networkFetch.js';

test('HTTP 500 reports the actual Supabase origin without query strings and never retries PATCH', async () => {
  const events = [];
  const previous = globalThis.window;
  globalThis.window = { dispatchEvent: event => events.push(event) };
  let calls = 0;
  try {
    const fetcher = createNetworkFetch(async () => {
      calls++;
      return new Response('{}', { status: 500 });
    });
    const response = await fetcher('https://example.supabase.co/rest/v1/profiles?id=eq.private', { method: 'PATCH' });
    assert.equal(response.status, 500);
    assert.equal(calls, 1);
    assert.equal(events.length, 1);
    assert.equal(events[0].detail.endpoint, 'https://example.supabase.co/rest/v1/profiles');
    assert.equal(events[0].detail.method, 'PATCH');
  } finally { globalThis.window = previous; }
});

test('error reporting requires an authenticated session and preserves distinct read/write errors', async () => {
  const listeners = new Map(), reports = [];
  let session = null;
  const context = vm.createContext({
    supabase: { auth: { getSession: async () => ({ data: { session } }) }, rpc: async (_, data) => reports.push(data) },
    location: { origin: 'https://ennstal-connect.com', pathname: '/', search: '?private=1', hash: '#secret' },
    navigator: { onLine: true, userAgent: 'test' },
    document: { readyState: 'loading', visibilityState: 'visible', addEventListener() {} },
    window: { addEventListener: (name, fn) => listeners.set(name, fn), innerWidth: 1000, innerHeight: 700 },
    URL, setTimeout, clearTimeout
  });
  vm.runInContext(monitor.replace(/^import[^\n]+\n/gm, ''), context);
  const event = { detail: { endpoint: 'https://example.supabase.co/rest/v1/profiles', status: 500, kind: 'server', method: 'PATCH' } };
  listeners.get('ec:network-error')(event);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reports.length, 0);
  session = { access_token: 'test-token' };
  listeners.get('ec:network-error')({ detail: { ...event.detail, method: 'GET' } });
  listeners.get('ec:network-error')({ detail: { ...event.detail, method: 'PATCH' } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reports.length, 2);
  assert.notEqual(reports[0].p_fingerprint, reports[1].p_fingerprint);
  assert.equal(reports[0].p_path, '/');
  assert.equal(reports[0].p_source, 'https://example.supabase.co/rest/v1/profiles');
  assert.equal(reports[0].p_metadata.host, 'example.supabase.co');
});

test('legacy malformed diagnostic URL is displayed with its true API host', () => {
  const context = vm.createContext({ location: { origin: 'https://ennstal-connect.com' }, URL });
  const fn = center.slice(center.indexOf('function displayEndpoint'), center.indexOf('const fmt'));
  vm.runInContext(fn + '\nglobalThis.display = displayEndpoint;', context);
  assert.equal(context.display('https://ennstal-connect.com/example.supabase.co/rest/v1/profiles'), 'https://example.supabase.co/rest/v1/profiles');
  assert.equal(context.display('https://example.supabase.co/rest/v1/profiles'), 'https://example.supabase.co/rest/v1/profiles');
});
