import { roleIdentity, roleStarDisplaySrc } from "./roleIdentity.js";
import { applyNickColor } from "./market-nickname-color.js";
import { supabase } from './supabaseClient';
import { isOperatorProfile, operatorStarSrc } from './operator-identity.js';

const STAR_BY_THEME={admin:'/role-star-admin.svg',municipality:'/role-star-green.svg',supporter:'/supporter-star.svg',business:'/role-star-business.svg'};
let state={userId:null,profile:null,regions:[],regionalAdmins:[]};
let busy=false;

const role=p=>String(p?.role||'MEMBER').toUpperCase();
const currentRegion=()=>{
  const slug=document.documentElement.dataset.ecRegion||localStorage.getItem('ec-active-region')||'';
  return state.regions.find(r=>r.slug===slug)||state.regions.find(r=>r.id===state.profile?.home_region_id)||state.regions[0]||null;
};
const themeFor=(p)=>roleIdentity(p).key;

async function load(){
  if(busy||!supabase)return;
  busy=true;
  try{
    const {data:auth}=await supabase.auth.getSession();
    const uid=auth?.session?.user?.id||null;
    if(!uid)return;
    const [{data:profile},{data:regions}]=await Promise.all([
      supabase.from('profiles').select('id,nickname,role,account_badge,home_region_id,role_display_label,role_star_url,role_accent_color,market_nickname_color,is_primary_head_admin,supporter_until').eq('id',uid).maybeSingle(),
      supabase.from('regions').select('id,slug,name,is_active').eq('is_active',true)
    ]);
    state={userId:uid,profile:profile||null,regions:regions||[],regionalAdmins:[]};
    apply();
  }catch(error){console.warn('Sidebar-Rollenanzeige konnte nicht gesetzt werden:',error)}
  finally{busy=false}
}

function apply(){
  const dock=document.querySelector('.ec-right-dock');
  const heading=dock?.querySelector('.ec-dock-head strong');
  const profile=state.profile;
  if(!dock||!heading||!profile)return;
  const region=currentRegion();
  const theme=themeFor(profile,region?.id||null);
  dock.dataset.ecSidebarRoleTheme=theme;
  heading.dataset.ecSidebarRoleTheme=theme;
  heading.dataset.ecNickname=profile.nickname||'Mitglied';
  heading.title='';

  const existing=[...heading.querySelectorAll('img.ec-sidebar-role-star,img.ec-global-role-star,img.ec-role-person-star')];
  existing.forEach(img=>img.remove());
  const label=heading.querySelector('span')||heading;
  applyNickColor(label,profile);
  if(label!==heading&&label.textContent!==(profile.nickname||'Mitglied'))label.textContent=profile.nickname||'Mitglied';
  if(label===heading&&heading.textContent!==(profile.nickname||'Mitglied'))heading.textContent=profile.nickname||'Mitglied';

  const star=roleStarDisplaySrc(roleIdentity(profile).icon);
  if(star)dock.style.setProperty('--ec-sidebar-role-star',`url("${star}")`);
  else dock.style.removeProperty('--ec-sidebar-role-star');
}

function boot(){
  void load();
  window.addEventListener('ec:points-updated',()=>void load());
  window.addEventListener('ec:region-change',()=>setTimeout(()=>{apply();void load();},40));
  const observer=new MutationObserver(()=>{clearTimeout(window.__ecSidebarRolePin);window.__ecSidebarRolePin=setTimeout(apply,60)});
  observer.observe(document.documentElement,{childList:true,subtree:true});
}

if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});else boot();
