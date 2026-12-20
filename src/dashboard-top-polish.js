import { nickColorAttr } from "./market-nickname-color.js";
import {isMemberOnline} from './memberPresence.js';
import { supabase } from './supabaseClient';
import { loadMemberScores } from './member-score.js';
import { renderPurchasePointOverview, wirePointListTabs } from './purchase-point-history.js';
import { pointScoreBreakdownMarkup } from './point-score-breakdown.js';
import { activityTimestamp } from './community-calendar.js';
import { isOperatorProfile, operatorStarSrc } from './operator-identity.js';

const ADMIN_STAR='/role-star-admin.svg';
const SUPPORTER_STAR='/supporter-star.svg';
const BUSINESS_STAR='/role-star-business.svg';
const MUNICIPALITY_STAR='/role-star-green.svg';
const ONLINE_WINDOW_MS=5*60*1000;
let state={profile:null,regions:[],regionalAdmins:[],friends:[],adminAlerts:0,municipalities:[]};
let loading=false;

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const role=p=>String(p?.role||'MEMBER').toUpperCase();
const activeRegion=()=>{const slug=document.documentElement.dataset.ecRegion||localStorage.getItem('ec-active-region')||'';return state.regions.find(r=>r.slug===slug)||state.regions.find(r=>r.id===state.profile?.home_region_id)||state.regions[0]||null};
const isRegionalAdmin=(p,regionId)=>state.regionalAdmins.some(a=>a.active&&a.user_id===p?.id&&a.region_id===regionId);
const defaultMunicipalityStar=p=>{if(role(p)==='MUNICIPALITY')return MUNICIPALITY_STAR;return''};
const starFor=(p,regionId)=>{if(isOperatorProfile(p))return operatorStarSrc;if(['HEAD_ADMIN','ADMIN'].includes(role(p))||isRegionalAdmin(p,regionId))return ADMIN_STAR;if(role(p)==='MUNICIPALITY')return p?.role_star_url||defaultMunicipalityStar(p);if(role(p)==='SUPPORTER')return SUPPORTER_STAR;if(String(p?.account_badge||'').toUpperCase()==='BUSINESS')return BUSINESS_STAR;return''};
const presenceTime=p=>{const raw=p?.last_active_at||p?.last_seen_at;if(!raw)return 0;const time=new Date(raw).getTime();return Number.isFinite(time)?time:0};
const isActuallyOnline=profile=>isMemberOnline(profile);

async function count(table,filter){try{let q=supabase.from(table).select('*',{count:'exact',head:true});if(filter)q=filter(q);const {count,error}=await q;return error?0:(count||0)}catch{return 0}}

async function load(){
  if(loading||!supabase)return;loading=true;
  try{
    const {data:{session}}=await supabase.auth.getSession();const user=session?.user;if(!user)return;
    const [{data:profile},{data:regions},{data:assignments},{data:friendships}]=await Promise.all([
      supabase.from('profiles').select('id,nickname,role,home_region_id,account_badge,account_status,points,purchase_points').eq('id',user.id).maybeSingle(),
      supabase.from('regions').select('id,slug,name').eq('is_active',true).order('sort_order'),
      supabase.from('regional_admin_assignments').select('user_id,region_id,active').eq('active',true),
      supabase.from('friendships').select('requester_id,receiver_id,status').eq('status','ACCEPTED').or(`requester_id.eq.${user.id},receiver_id.eq.${user.id}`)
    ]);
    state.profile=profile||null;
    if(state.profile){const [scores,wallet]=await Promise.all([loadMemberScores([user.id]),supabase.rpc('kaufpunkte_my_marketplace')]);state.profile.display_score=scores.get(String(user.id))??Number(profile.points||0);state.profile.display_buy=wallet.error?Number(profile.purchase_points||0):Number(wallet.data?.balance??profile.purchase_points??0)}
    state.regions=regions||[];state.regionalAdmins=assignments||[];
    const friendIds=(friendships||[]).map(f=>f.requester_id===user.id?f.receiver_id:f.requester_id).filter(id=>id&&id!==user.id);
    if(friendIds.length){
      const {data:friends}=await supabase.from('profiles').select('id,nickname,role,account_badge,points,is_online,hide_online_status,last_active_at,last_seen_at,home_region_id,account_status,role_display_label,role_star_url,role_accent_color,market_nickname_color,is_primary_head_admin,supporter_until').in('id',friendIds).eq('account_status','ACTIVE');
      const onlineFriends=(friends||[]).filter(isActuallyOnline);const scores=await loadMemberScores(onlineFriends.map(friend=>friend.id));state.friends=onlineFriends.map(friend=>({...friend,total_score:scores.get(String(friend.id))??Number(friend.points||0)})).sort((a,b)=>String(a.nickname||'').localeCompare(String(b.nickname||''),'de'));
    }else state.friends=[];
    if(['HEAD_ADMIN','ADMIN'].includes(role(profile))){const {data:attention,error:attentionError}=await supabase.rpc('admin_attention_summary');state.adminAlerts=attentionError?0:Number(attention?.total||0)}else state.adminAlerts=0;
    state.municipalities=[];
    if(!['HEAD_ADMIN','ADMIN'].includes(role(profile))){
      const municipalityResults=await Promise.all((state.regions||[]).map(async region=>{
        const {data,error}=await supabase.rpc('ec_municipality_directory',{p_region_slug:region.slug});
        if(error)return[];
        return (Array.isArray(data)?data:[]).filter(item=>item?.can_manage).map(item=>({...item,region_name:region.name,region_slug:region.slug}));
      }));
      state.municipalities=municipalityResults.flat();
    }
    render();
  }catch(error){console.warn('Dashboard-Zusatzdaten konnten nicht geladen werden:',error)}finally{loading=false}
}

function roleScope(){const region=activeRegion(),p=state.profile,base=role(p);if(base==='HEAD_ADMIN'||base==='ADMIN')return null;if(region&&isRegionalAdmin(p,region.id))return null;if(base==='SUPPORTER')return{label:'COMMUNITY PLUS',kind:'supporter'};return null}
function ensureRoleScope(dock){const head=dock.querySelector('.ec-dock-head');if(!head)return;let chip=head.querySelector('.ec-dashboard-role-scope');const scope=roleScope();if(!scope){chip?.remove();return}if(!chip){chip=document.createElement('div');chip.className='ec-dashboard-role-scope';head.appendChild(chip)}chip.className=`ec-dashboard-role-scope is-${scope.kind}`;if(chip.textContent!==scope.label)chip.textContent=scope.label}
function ensureAdminLabel(dock){dock.querySelector('.ec-admin-tools-label')?.remove();dock.querySelectorAll('.ec-admin-visible-label').forEach(node=>node.remove())}
function ensureAdminBadge(dock){const button=dock.querySelector('.ec-admin-icon-button[data-ec-page="admin"]');if(!button)return;let badge=button.querySelector('.ec-admin-alert-badge');if(!state.adminAlerts){badge?.remove();return}if(!badge){badge=document.createElement('em');badge.className='ec-admin-alert-badge';button.appendChild(badge)}const text=state.adminAlerts>99?'99+':String(state.adminAlerts);if(badge.textContent!==text)badge.textContent=text;button.title=`Admin-Zentrale · ${state.adminAlerts} offene Aufgabe${state.adminAlerts===1?'':'n'}`}

function ensureOnlineFriends(dock){
  let panel=dock.querySelector('.ec-online-friends-panel');
  if(!panel){panel=document.createElement('section');panel.className='ec-online-friends-panel';if(dock.isConnected)dock.appendChild(panel)}
  panel.classList.add('is-always-open');panel.hidden=false;panel.removeAttribute('aria-expanded');
  const region=activeRegion();
  const rows=state.friends.map(friend=>{
    const star=starFor(friend,region?.id||null);
    const name=esc(friend.nickname||'Mitglied');
    const points=Number(friend.total_score??friend.points??0).toLocaleString('de-AT');
    return `<button type="button" class="ec-online-friend" data-profile-id="${esc(friend.id)}" aria-label="Profil von ${name} öffnen"><span class="ec-online-dot" aria-hidden="true"></span>${star?`<img class="ec-online-friend-star" src="${esc(star)}" alt="" aria-hidden="true">`:''}<strong class="ec-online-friend-name"><span class="ec-online-nickname" data-member-preview-id="${esc(friend.id)}"${nickColorAttr(friend)}>${name}</span><span class="ec-inline-points">[${esc(points)}]</span></strong></button>`;
  }).join('');
  const content=`<div class="ec-online-friends-head"><span>FREUNDE ONLINE</span><em>${state.friends.length}</em></div><div class="ec-online-friends-list">${rows||'<small>Derzeit keine Freunde online.</small>'}</div>`;
  if(panel.dataset.friendSignature===content&&panel.querySelector('.ec-online-friends-list'))return;
  panel.dataset.friendSignature=content;panel.innerHTML=content;
  panel.querySelectorAll('[data-profile-id]').forEach(btn=>btn.onclick=(clickEvent)=>{
    clickEvent.preventDefault();
    clickEvent.stopPropagation();
    const profileId=btn.dataset.profileId||'';
    const nickname=btn.querySelector('.ec-online-nickname')?.textContent||'';
    if(!profileId)return;

    if(typeof window.__ecOpenProfile==='function'&&window.__ecOpenProfile(profileId,nickname)){
      document.body.classList.remove('ec-dock-open');
      return;
    }

    const event=new CustomEvent('ec:open-profile',{cancelable:true,detail:{profileId,nickname,source:'friends-online'}});
    window.dispatchEvent(event);
    if(event.defaultPrevented){
      document.body.classList.remove('ec-dock-open');
      return;
    }

    const url=new URL(window.location.href);
    url.searchParams.set('profile',profileId);
    window.location.assign(url.toString());
  });
}

function ensureMunicipalityPanel(dock){
  let panel=dock.querySelector('.ec-dashboard-municipality-panel');
  const items=state.municipalities||[];
  if(!items.length){panel?.remove();return}
  if(!panel){
    panel=document.createElement('section');
    panel.className='ec-dashboard-municipality-panel';
    if(dock.isConnected)dock.appendChild(panel);
  }
  const selected=items.find(item=>item.region_id===activeRegion()?.id)||items[0];
  const total=items.reduce((sum,item)=>sum+Number(item.new_total||0),0);
  const star=state.profile?.role_star_url||selected?.role_star_url||MUNICIPALITY_STAR;
  const color=state.profile?.role_accent_color||selected?.accent_color||'#20a866';
  panel.style.setProperty('--ec-municipality-dashboard-accent',color);
  panel.innerHTML=`<div class="ec-dashboard-municipality-head">
    <div class="ec-dashboard-municipality-title"><img src="${esc(star)}" alt="" aria-hidden="true"><div><span>GEMEINDE</span><strong>${esc(selected?.nav_label||selected?.official_name||'Gemeindebereich')}</strong><small>${esc(selected?.region_name||'')}</small></div></div>
    ${total?`<em class="ec-dashboard-municipality-alert">${total>99?'99+':total}</em>`:''}
  </div>
  ${items.length>1?`<label class="ec-dashboard-municipality-switch"><span>Gemeinde</span><select>${items.map(item=>`<option value="${esc(item.id)}" ${item.id===selected.id?'selected':''}>${esc(item.official_name||item.nav_label||'Gemeinde')}</option>`).join('')}</select></label>`:''}
  <div class="ec-dashboard-municipality-actions">
    <button type="button" data-municipality-action="overview"><b>⌂</b><span>Übersicht</span></button>
    <button type="button" data-municipality-action="profile"><b>✎</b><span>Profil</span></button>
    <button type="button" data-municipality-action="notices"><b>▣</b><span>Hinweise</span></button>
    <button type="button" data-municipality-action="requests"><b>!</b><span>Anliegen</span>${Number(selected?.new_requests||0)?`<em>${Number(selected.new_requests)>99?'99+':Number(selected.new_requests)}</em>`:''}</button>
  </div>
  <button type="button" class="ec-dashboard-municipality-open" data-municipality-action="manage">Gemeinde-Verwaltung öffnen</button>`;
  const selectedId=()=>panel.querySelector('select')?.value||selected.id;
  panel.querySelector('select')?.addEventListener('change',()=>ensureMunicipalityPanel(dock));
  panel.querySelectorAll('[data-municipality-action]').forEach(button=>button.addEventListener('click',()=>{
    window.dispatchEvent(new CustomEvent('ec:open-municipality-manager',{detail:{municipalityId:selectedId(),action:button.dataset.municipalityAction}}));
  }));
}

function ensurePointsWallet(dock){
 const head=dock.querySelector('.ec-dock-head');if(!head||!state.profile)return;
 let wallet=dock.querySelector('.ec-top-points-wallet');
 if(!wallet){
  wallet=document.createElement('div');wallet.className='ec-top-points-wallet';
  wallet.innerHTML='<div class="ec-wallet-points"><strong class="ec-wallet-normal"></strong><span class="ec-wallet-divider" aria-hidden="true">|</span><span class="ec-wallet-buy"></span><button type="button" class="ec-points-list-link">Punkteliste →</button></div>';
  head.insertAdjacentElement('afterend',wallet);
  wallet.querySelector('.ec-points-list-link').addEventListener('click',async event=>{
   event.preventDefault();event.stopPropagation();
   const prior=document.querySelector('.ec-self-points-overlay');prior?.remove();
   const overlay=document.createElement('div');overlay.className='ec-self-points-overlay';
   overlay.innerHTML='<section role="dialog" aria-modal="true" aria-label="Meine Punkteliste"><header><strong>Meine Punkteliste</strong><button type="button" aria-label="Schließen">×</button></header><div class="ec-point-list-tabs"></div><div class="ec-self-points-rows" role="status">Punkteliste wird geladen …</div><div class="ec-self-purchase-overview"></div></section>';
   document.body.appendChild(overlay);
   const close=()=>overlay.remove();overlay.querySelector('header button').onclick=close;overlay.addEventListener('click',e=>{if(e.target===overlay)close()});
   const targetId=state.profile?.id;
   if(!targetId){overlay.remove();return;}
   wirePointListTabs(overlay.querySelector('.ec-point-list-tabs'),overlay.querySelector('.ec-self-points-rows'),overlay.querySelector('.ec-self-purchase-overview'));
   void renderPurchasePointOverview(overlay.querySelector('.ec-self-purchase-overview'),targetId);
   const {data,error}=await supabase.rpc('profile_point_feed',{p_user_id:targetId});
   if(!overlay.isConnected)return;
   const rows=overlay.querySelector('.ec-self-points-rows');rows.replaceChildren();
   if(error){rows.textContent='Punkteliste konnte nicht geladen werden: '+error.message;return}
   const entries=Array.isArray(data)?data:Array.isArray(data?.entries)?data.entries:Array.isArray(data?.history)?data.history:[];
   const heading=document.createElement('h3');heading.textContent='Community-Punkte: '+Number(data?.score??state.profile?.display_score??0).toLocaleString('de-AT');rows.appendChild(heading);
   rows.insertAdjacentHTML('beforeend',pointScoreBreakdownMarkup(data));
   const historyTitle=document.createElement('h4');historyTitle.textContent='Buchungsverlauf';rows.appendChild(historyTitle);
   if(!entries.length){const empty=document.createElement('p');empty.textContent='Keine Punktbuchungen vorhanden.';rows.appendChild(empty);return}
   entries.slice(0,50).forEach(entry=>{const line=document.createElement('p');line.textContent=[entry.created_at?activityTimestamp(entry.created_at):'',entry.reason||entry.description||'Punkte',String(entry.delta??entry.amount??entry.points??'')].filter(Boolean).join(' · ');rows.appendChild(line)});
  });
 }
 const normal=Number(state.profile.display_score??state.profile.points??0).toLocaleString('de-AT');const normalNode=wallet.querySelector('.ec-wallet-normal');if(normalNode.textContent!==normal)normalNode.textContent=normal;
 const buy=Number(state.profile.display_buy??state.profile.purchase_points??0).toLocaleString('de-AT')+' [k]';const buyNode=wallet.querySelector('.ec-wallet-buy');if(buyNode.textContent!==buy)buyNode.textContent=buy;
}

function render(){const dock=document.querySelector('.ec-right-dock');if(!dock)return;dock.classList.add('ec-dashboard-top-integrated');ensureRoleScope(dock);ensurePointsWallet(dock);ensureOnlineFriends(dock);ensureMunicipalityPanel(dock);ensureAdminLabel(dock);ensureAdminBadge(dock)}
function boot(){render();void load();const observer=new MutationObserver(()=>{clearTimeout(window.__ecDashboardTopPolish);window.__ecDashboardTopPolish=setTimeout(render,70)});observer.observe(document.documentElement,{childList:true,subtree:true});window.addEventListener('ec:region-change',()=>setTimeout(()=>{render();void load()},80));window.addEventListener('focus',()=>void load());window.addEventListener('ec:points-updated',()=>void load());document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void load()});setInterval(()=>void load(),30000)}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
// Auth callbacks must stay synchronous; load outside the auth lock.
if(supabase)supabase.auth.onAuthStateChange(()=>window.setTimeout(()=>void load(),0));
