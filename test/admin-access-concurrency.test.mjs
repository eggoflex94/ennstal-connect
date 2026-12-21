import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync as read} from 'node:fs';
import vm from 'node:vm';
const js=read(new URL('../src/admin-central-hub.js',import.meta.url),'utf8');

function deferred(){
  let resolve;
  const promise=new Promise(r=>resolve=r);
  return {promise,resolve};
}
function harness(){
  let region='ennstal',user='regional-admin';
  const reviewRequests=[];
  const data={
    profiles:{id:user,role:'SUPPORTER',account_status:'ACTIVE',home_region_id:'ennstal'},
    user_permissions:{},
    regional_admin_assignments:[{region_id:'ennstal',active:true},{region_id:'salzkammergut',active:true}],
    regional_moderation_assignments:[],
    regions:[{id:'ennstal',name:'Ennstal'},{id:'salzkammergut',name:'Salzkammergut'}],
  };
  const supabase={
    auth:{getSession:async()=>({data:{session:user?{user:{id:user}}:null}})},
    from(table){
      const response={data:data[table]};
      return {select(){return this},eq(){return this},maybeSingle(){return Promise.resolve(response)},then(resolve){return Promise.resolve(response).then(resolve)}};
    },
    rpc(name){
      if(name==='ec_current_regional_admin_rights')return Promise.resolve({data:{region_id:region,content:['NEWS'],profile:[]}});
      if(name==='ec_can_review_accounts'){
        const request=deferred();reviewRequests.push(request);return request.promise;
      }
      if(name==='ec_has_admin_central_access')return Promise.resolve({data:false});
      throw Error(name);
    }
  };
  const script=js.slice(js.indexOf('function rightsFor('),js.indexOf('function grid('));
  const api=vm.runInNewContext('let access=null,pendingAccess=null,accessRevision=0;\n'+script+'\n({loadAccess,invalidateAccess,cached:()=>access})',{supabase,selectedRegionId:()=>region,console});
  return {api,reviewRequests,setRegion:r=>region=r,signOut:()=>user=null};
}
async function waitForRequest(h,n){
  for(let i=0;i<30 && h.reviewRequests.length<n;i++)await new Promise(r=>setImmediate(r));
  assert.equal(h.reviewRequests.length,n);
}
test('concurrent access readers never receive the half-built context before account rights arrive',async()=>{
  const h=harness();
  const first=h.api.loadAccess();
  await waitForRequest(h,1);
  assert.equal(h.api.cached(),null);
  const second=h.api.loadAccess();
  let finished=false;second.then(()=>finished=true);
  await new Promise(r=>setImmediate(r));
  assert.equal(finished,false);
  assert.equal(h.reviewRequests.length,1);
  h.reviewRequests[0].resolve({data:false});
  const [a,b]=await Promise.all([first,second]);
  assert.equal(a,b);
  assert.equal(a.rights.regionalManagement,true);
  assert.equal(h.api.cached(),a);
});
test('late response for previous region cannot overwrite the current rights',async()=>{
  const h=harness();
  const old=h.api.loadAccess();
  await waitForRequest(h,1);
  h.setRegion('salzkammergut');h.api.invalidateAccess();
  const current=h.api.loadAccess();
  await waitForRequest(h,2);
  h.reviewRequests[1].resolve({data:false});
  const next=await current;
  assert.equal(next.activeRegionId,'salzkammergut');
  h.reviewRequests[0].resolve({data:true});
  assert.equal(await old,null);
  assert.equal(h.api.cached(),next);
  assert.equal(h.api.cached().rights.accountApprovals,false);
});
test('signing out during a permission request prevents late authorization',async()=>{
  const h=harness();
  const stale=h.api.loadAccess();
  await waitForRequest(h,1);
  h.signOut();h.api.invalidateAccess();
  assert.equal(await h.api.loadAccess(),null);
  h.reviewRequests[0].resolve({data:true});
  assert.equal(await stale,null);
  assert.equal(h.api.cached(),null);
});
