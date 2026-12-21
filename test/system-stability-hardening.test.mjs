import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
import {createNetworkFetch} from '../src/networkFetch.js';
const source=p=>read(new URL('../src/'+p,import.meta.url),'utf8');
const url='https://example.supabase.co/rest/v1/profiles';
const tick=()=>new Promise(r=>setImmediate(r));
const reply=(value='ok')=>new Response(JSON.stringify(value),{status:200});
test('a real TimeoutError with German text retries a safe read, never a write',async()=>{
  let calls=0;
  const fetcher=createNetworkFetch(async (_,init)=>{
    calls++;
    if(calls===1)return new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true}));
    return reply();
  },10,0);
  assert.equal((await fetcher(url)).status,200);
  assert.equal(calls,2);
  let writes=0;
  const write=createNetworkFetch(async (_,init)=>{
    writes++;return new Promise((_,reject)=>init.signal.addEventListener('abort',()=>reject(new DOMException('Aborted','AbortError')),{once:true}));
  },10,0);
  await assert.rejects(write(url,{method:'PATCH'}),{name:'TimeoutError'});
  assert.equal(writes,1);
});
test('limits concurrent REST reads, cancels queued reads, and does not block writes',async()=>{
  let peak=0,active=0,writes=0;
  const pending=[];
  const fetcher=createNetworkFetch(async (_,init)=>{
    if(init.method==='PATCH'){writes++;return reply();}
    active++;peak=Math.max(peak,active);
    await new Promise(resolve=>pending.push(resolve));
    active--;return reply();
  },3000,0);
  const reads=Array.from({length:9},(_,i)=>fetcher(url+'?i='+i));
  await tick();
  assert.equal(pending.length,6);
  const controller=new AbortController();
  const canceled=fetcher(url+'?cancel=1',{signal:controller.signal});
  const rejection=assert.rejects(canceled,{name:'AbortError'});
  controller.abort();
  await rejection;
  assert.equal((await fetcher(url,{method:'PATCH'})).status,200);
  assert.equal(writes,1);
  pending.splice(0,6).forEach(resolve=>resolve());
  await tick();
  assert.equal(pending.length,3);
  pending.splice(0).forEach(resolve=>resolve());
  await Promise.all(reads);
  assert.equal(peak,6);
});
test('read-after-write never uses an old pending response or caches its result',async()=>{
  let calls=0,resolveOld;
  const fetcher=createNetworkFetch(async (_,init)=>{
    if(init.method==='PATCH')return reply('write');
    calls++;
    if(calls===1)return new Promise(resolve=>resolveOld=()=>resolve(reply('old')));
    return reply('new');
  },3000,1000);
  const old=fetcher(url);await tick();
  await fetcher(url,{method:'PATCH'});
  assert.equal(await (await fetcher(url)).json(),'new');
  resolveOld();assert.equal(await (await old).json(),'old');
  assert.equal(await (await fetcher(url)).json(),'new');
  assert.equal(calls,2);
});
test('distinct range/prefer headers never share cached REST responses',async()=>{
  let calls=0;
  const fetcher=createNetworkFetch(async()=>reply(++calls),1000,1000);
  assert.equal(await(await fetcher(url,{headers:{Range:'0-9'}})).json(),1);
  assert.equal(await(await fetcher(url,{headers:{Range:'10-19'}})).json(),2);
  assert.equal(await(await fetcher(url,{headers:{Range:'0-9',Prefer:'count=exact'}})).json(),3);
  assert.equal(await(await fetcher(url,{headers:{Range:'0-9'}})).json(),1);
});
test('verified stable municipality and founding RPCs coalesce, but marketplace mutation never does',async()=>{
  let calls=0;
  const fetcher=createNetworkFetch(async()=>reply(++calls),1000,1000);
  const rpc='https://example.supabase.co/rest/v1/rpc/';
  for(const name of ['ec_municipality_directory','ec_head_municipality_directory','ec_active_founding_members','ec_todays_birthdays']){
    const before=calls;
    await Promise.all([fetcher(rpc+name,{method:'POST',body:'{}'}),fetcher(rpc+name,{method:'POST',body:'{}'})]);
    assert.equal(calls,before+1);
  }
  const before=calls;
  await Promise.all([fetcher(rpc+'kaufpunkte_my_marketplace',{method:'POST'}),fetcher(rpc+'kaufpunkte_my_marketplace',{method:'POST'})]);
  assert.equal(calls,before+2);
});
test('layout sync observes only geometry inputs and avoids repeated style writes',()=>{
  const frames=[],observers=[],writes=[],props=new Map(),classes=new Set();
  const nodes=Object.fromEntries(['.ec-brand-masthead','.ec-top-nav','.modern-main','.content-root','.ec-right-dock'].map(name=>[name,{name,children:[],getBoundingClientRect:()=>({height:60})}]));
  const context={document:{readyState:'loading',addEventListener(){},querySelector:s=>nodes[s],documentElement:{style:{getPropertyValue:k=>props.get(k),setProperty:(k,v)=>{writes.push(k);props.set(k,v)}},classList:{contains:k=>classes.has(k),add:k=>classes.add(k)}}},window:{innerWidth:1000,innerHeight:800,matchMedia:()=>({matches:true}),dispatchEvent(){}},CustomEvent:class{},requestAnimationFrame:cb=>{frames.push(cb);return frames.length},ResizeObserver:class {constructor(cb){this.cb=cb;this.nodes=[];observers.push(this)}observe(n){this.nodes.push(n.name)}disconnect(){this.nodes=[]}}};
  const api=vm.runInNewContext(source('layout-runtime-sync.js')+'\n({refreshStructure,schedule})',context);
  api.refreshStructure();api.refreshStructure();
  assert.equal(observers.length,1);
  assert.deepEqual(observers[0].nodes,['.ec-brand-masthead','.ec-top-nav']);
  assert.equal(frames.length,1);
  frames.shift()();assert.equal(writes.length,3);
  observers[0].cb();observers[0].cb();assert.equal(frames.length,1);
  frames.shift()();assert.equal(writes.length,3);
});
test('Realtime initialization attaches all callbacks before subscribing and serializes concurrent starts',async()=>{
  const js=source('dashboard-community-realtime.js');
  const fn=js.slice(js.indexOf('async function start()'),js.indexOf("window.addEventListener('ec:dashboard-visits-refresh'"));
  let channels=0,subscribes=0;
  const supabase={auth:{getSession:async()=>({data:{session:{user:{id:'test'},access_token:'token'}}})},realtime:{setAuth:async()=>{}},removeChannel:async()=>{},channel:()=>{
    channels++;let subscribed=false,callbacks=0;
    return {on(){assert.equal(subscribed,false);callbacks++;return this},subscribe(cb){assert.equal(callbacks,2);subscribed=true;subscribes++;cb('SUBSCRIBED')}};
  }};
  const api=vm.runInNewContext('let startPromise=null,generation=0,userId=null,retryTimer=null,channel=null,channelSequence=0,retryDelay=1000;\n'+fn+'\n({start,invalidate:()=>generation++})',{supabase,refresh:async()=>{},clearTimeout(){},scheduleRealtimeRestart:()=>assert.fail('unexpected restart'),console});
  await Promise.all([api.start(),api.start(),api.start()]);
  assert.equal(channels,1);assert.equal(subscribes,1);
});
