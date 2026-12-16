import test from 'node:test';
import assert from 'node:assert/strict';
import { createNetworkFetch } from '../src/networkFetch.js';

test('identical profile reads are cached briefly and writes invalidate the cache', async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls += 1;
    return new Response(JSON.stringify({ calls }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    });
  };
  const fetcher = createNetworkFetch(fakeFetch, 1000, 25);
  const url = 'https://example.supabase.co/rest/v1/profiles?select=id&id=eq.test';

  const first = await fetcher(url, { method: 'GET', headers: { authorization: 'Bearer test' } });
  const second = await fetcher(url, { method: 'GET', headers: { authorization: 'Bearer test' } });
  assert.equal((await first.json()).calls, 1);
  assert.equal((await second.json()).calls, 1);
  assert.equal(calls, 1, 'second identical profile read should use the short-lived cache');

  await fetcher('https://example.supabase.co/rest/v1/messages', {
    method: 'POST',
    headers: { authorization: 'Bearer test', 'content-type': 'application/json' },
    body: '{}'
  });
  assert.equal(calls, 2);

  const afterWrite = await fetcher(url, { method: 'GET', headers: { authorization: 'Bearer test' } });
  assert.equal((await afterWrite.json()).calls, 3);
  assert.equal(calls, 3, 'a real write must invalidate cached reads');
});

test('region reads receive the extended cache without merging different auth contexts', async () => {
  let calls = 0;
  const fakeFetch = async () => {
    calls += 1;
    return new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const fetcher = createNetworkFetch(fakeFetch, 1000, 25);
  const url = 'https://example.supabase.co/rest/v1/regions?select=id,name&is_active=eq.true';

  await fetcher(url, { method: 'GET', headers: { authorization: 'Bearer one' } });
  await fetcher(url, { method: 'GET', headers: { authorization: 'Bearer one' } });
  await fetcher(url, { method: 'GET', headers: { authorization: 'Bearer two' } });

  assert.equal(calls, 2, 'same auth context is cached, different auth context remains isolated');
});
