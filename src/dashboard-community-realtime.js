import { nickColorAttr } from "./market-nickname-color.js";
import { roleIdentity, roleStarDisplaySrc } from './roleIdentity.js';
import { supabase } from './supabaseClient';
import { loadMemberScores } from './member-score.js';

let userId = null;
let channel = null;
let timer = null;
let refreshInFlight = null, refreshAgain = false;
let startPromise = null;
let channelSequence = 0;
let retryTimer = null;
let generation = 0;
let retryDelay = 1000;

function scheduleRealtimeRestart(delay = retryDelay) {
  clearTimeout(retryTimer);
  retryDelay = Math.min(delay * 2, 30_000);
  retryTimer = window.setTimeout(() => {
    if (!document.hidden && userId) void start();
  }, delay);
}
const visitProfiles = new Map();

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const fmt = (value) => value ? new Date(value).toLocaleString('de-AT', { day:'2-digit', month:'2-digit', year:'2-digit', hour:'2-digit', minute:'2-digit' }) : '';

function setCount(selector, value) {
  const node = document.querySelector(selector);
  if (!node) return;
  const text = String(value ?? 0);
  if (node.textContent !== text) node.textContent = text;
  node.hidden = false;
}

function bindProfileRows(panel) {
  panel?.querySelectorAll('[data-profile-id]').forEach((button) => {
    button.onclick = (event) => {
      const profileId = button.dataset.profileId;
      if (!profileId || profileId === userId || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (typeof window.__ecOpenProfile === 'function' && window.__ecOpenProfile(profileId)) {
        event.preventDefault();
        document.body.classList.remove('ec-dock-open');
        return;
      }
      const navigation = new CustomEvent('ec:open-profile', {cancelable:true,detail:{profileId,source:'profile-visitors'}});
      if (!window.dispatchEvent(navigation)) {event.preventDefault();document.body.classList.remove('ec-dock-open');}
      else if (button.tagName !== 'A') window.location.assign('/?profile='+encodeURIComponent(profileId));
    };
  });
}

function profileStar(profile) {
  return roleIdentity(profile).icon;
}

async function loadVisitProfiles(visits) {
  const currentGeneration = generation;
  const ids = [...new Set((visits || []).map((row) => row.visitor_id).filter((id) => id && id !== userId))];
  if (!ids.length) return new Map();
  const { data, error } = await supabase
    .from('profiles')
    .select('id,nickname,avatar_url,role,account_badge,role_star_url,points,is_primary_head_admin,supporter_until,market_nickname_color')
    .in('id', ids);
  if (error) return visitProfiles;
  const scores = await loadMemberScores(ids);
  if (currentGeneration !== generation) return new Map();
  (data || []).forEach(profile => visitProfiles.set(profile.id, { ...profile, total_score: scores.get(String(profile.id)) ?? Number(profile.points || 0) }));
  return visitProfiles;
}

function uniqueRecentVisits(visits, limit = 10) {
  const seen = new Set();
  const rows = [];
  for (const visit of visits || []) {
    const id = visit.visitor_id;
    if (!id || id === userId || seen.has(id)) continue;
    seen.add(id);
    rows.push(visit);
    if (rows.length >= limit) break;
  }
  return rows;
}

async function refreshData() {
  if (!userId || document.hidden || !document.querySelector('.ec-right-dock')) return;
  const currentGeneration = generation;
  const [visitsResult, updatesResult, actionsResult] = await Promise.all([
    supabase.from('profile_visits').select('visitor_id,visited_at').eq('profile_id',userId).order('visited_at',{ascending:false}).limit(40),
    supabase.from('public_profile_updates').select('profile_id,nickname,activity_type,created_at',{count:'exact'}).order('created_at',{ascending:false}).limit(10),
    supabase.from('profile_activity').select('actor_id,profile_id,target_user_id,activity_type,text,created_at',{count:'exact'}).order('created_at',{ascending:false}).limit(10)
  ]);

  if (currentGeneration !== generation) return;
  if (!visitsResult.error) {
    const visits = uniqueRecentVisits(visitsResult.data || []);
    const profiles = await loadVisitProfiles(visits);
    if (currentGeneration !== generation) return;
    const visitsPanel = document.querySelector('.ec-dock-detail[data-panel="visits"]');
    setCount('.ec-dock-visits-count', visits.length);
    if (visitsPanel) {
      visitsPanel.dataset.visitsOwner = 'dashboard';
      const remaining = new Set(visits.map(row=>row.visitor_id));
      visitsPanel.querySelectorAll('[data-profile-id]').forEach(row=>{if(!remaining.has(row.dataset.profileId))row.remove();});
      if(visits.length)visitsPanel.querySelectorAll('.ec-dock-empty').forEach(node=>node.remove());
      visits.forEach((row,index)=>{
        const person=profiles.get(row.visitor_id);
        let node=[...visitsPanel.children].find(node=>node.dataset.profileId===row.visitor_id);
        // Preserve the last resolved identity during temporary lookup failures.
        if(!person && node)return;
        const nickname=person?.nickname || 'Mitglied';
        const star=roleStarDisplaySrc(profileStar(person || {id:row.visitor_id}));
        const markup=`<span class="ec-profile-visitor-copy"><strong>${star?`<img class="ec-inline-role-star" src="${esc(star)}" alt="" aria-hidden="true">`:''}<span class="ec-profile-visitor-name" data-member-preview-id="${esc(row.visitor_id)}"><span${nickColorAttr(person)}>${esc(nickname)}</span> <span class="ec-inline-points">[${esc(Number(person?.total_score??person?.points??0).toLocaleString('de-AT'))}]</span></span></strong><small>hat dein Profil besucht</small><time datetime="${esc(row.visited_at)}">${esc(fmt(row.visited_at))}</time></span>`;
        if(node && node.tagName!=='A'){node.remove();node=null;}
        if(!node){node=document.createElement('a');node.className='ec-dock-detail-row ec-profile-visitor-link';node.dataset.profileId=row.visitor_id;}
        node.href='/?profile='+encodeURIComponent(row.visitor_id);
        if(node.dataset.visitMarkup!==markup){node.dataset.visitMarkup=markup;node.innerHTML=markup;node.setAttribute('aria-label',`Profil von ${nickname} öffnen`);}
        const reference=visitsPanel.children[index];
        if(reference!==node)visitsPanel.insertBefore(node,reference||null);
      });
      if(!visits.length && !visitsPanel.querySelector('.ec-dock-empty'))visitsPanel.innerHTML='<div class="ec-dock-empty">Noch keine Profilbesuche.</div>';
      bindProfileRows(visitsPanel);
    }
  }

  if (!updatesResult.error) setCount('.ec-dock-updates-count', updatesResult.count ?? updatesResult.data?.length ?? 0);
  if (!actionsResult.error) setCount('.ec-dock-actions-count', actionsResult.count ?? actionsResult.data?.length ?? 0);

  const updatesPanel = document.querySelector('.ec-dock-detail[data-panel="updates"]');
  if (updatesPanel && !updatesResult.error) {
    const rows = updatesResult.data || [];
    const updateIds=[...new Set(rows.map(row=>row.profile_id).filter(Boolean))];
    const lookup=updateIds.length?await supabase.from('profiles').select('id,market_nickname_color').in('id',updateIds):{data:[]};
    if (currentGeneration !== generation) return;
    const updatePeople=new Map((lookup.data||[]).map(person=>[person.id,person]));
    updatesPanel.innerHTML = rows.length ? rows.map((row) => `<button type="button" class="ec-dock-detail-row" data-profile-id="${esc(row.profile_id)}"><span><strong${nickColorAttr(updatePeople.get(row.profile_id))}>${esc(row.nickname || 'Mitglied')}</strong><small>${esc(row.activity_type || 'Profil aktualisiert')}</small></span><time>${esc(fmt(row.created_at))}</time></button>`).join('') : '<div class="ec-dock-empty">Noch keine Einträge.</div>';
    bindProfileRows(updatesPanel);
  }

  const actionsPanel = document.querySelector('.ec-dock-detail[data-panel="actions"]');
  if (actionsPanel && !actionsResult.error) {
    const rows = actionsResult.data || [];
    actionsPanel.innerHTML = rows.length ? rows.map((row) => {
      const profileId = row.actor_id || row.profile_id || row.target_user_id || '';
      return `<button type="button" class="ec-dock-detail-row" data-profile-id="${esc(profileId)}"><span><strong>${esc(row.activity_type || 'Community-Aktion')}</strong><small>${esc(row.text || 'Neue Aktivität')}</small></span><time>${esc(fmt(row.created_at))}</time></button>`;
    }).join('') : '<div class="ec-dock-empty">Noch keine Einträge.</div>';
    bindProfileRows(actionsPanel);
  }


}

function refresh(){
  if(refreshInFlight){refreshAgain=true;return refreshInFlight;}
  refreshInFlight=refreshData().catch(error=>console.warn('Dashboard konnte nicht aktualisiert werden:',error)).finally(()=>{refreshInFlight=null;if(refreshAgain){refreshAgain=false;queue(0);}});
  return refreshInFlight;
}

function queue(delay = 80) {
  clearTimeout(timer);
  timer = setTimeout(() => void refresh(), delay);
}

async function start() {
  // Multiple auth events or reconnect callbacks must never initialize the
  // dashboard channel concurrently.
  if (startPromise) return startPromise;
  const currentGeneration = generation;
  startPromise = (async () => {
    const { data: { session } } = await supabase.auth.getSession();
    const user = session?.user;
    if (currentGeneration !== generation || !user?.id || !session?.access_token) return;
    userId = user.id;
    clearTimeout(retryTimer);
    await supabase.realtime.setAuth(session.access_token);
    await refresh();
    if (currentGeneration !== generation || userId !== user.id) return;

    const previousChannel = channel;
    channel = null;
    if (previousChannel) await supabase.removeChannel(previousChannel);
    if (currentGeneration !== generation || userId !== user.id) return;

    // Each restart owns a fresh channel; register every callback before
    // subscribe(), as required by Supabase Realtime.
    const nextChannel = supabase.channel(`dashboard-community-${user.id}-${++channelSequence}`);
    nextChannel
      .on('postgres_changes', { event: '*', schema: 'public', table: 'public_profile_updates' }, () => queue())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profile_activity' }, () => queue());

    if (currentGeneration !== generation || userId !== user.id) {
      await supabase.removeChannel(nextChannel);
      return;
    }
    channel = nextChannel;
    nextChannel.subscribe((status) => {
      if (channel !== nextChannel || currentGeneration !== generation) return;
      if (status === 'SUBSCRIBED') retryDelay = 1000;
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        channel = null;
        void supabase.removeChannel(nextChannel);
        scheduleRealtimeRestart();
      }
    });
  })().catch(error => {
    console.warn('Dashboard-Realtime konnte nicht gestartet werden:', error);
    if(currentGeneration === generation && userId) scheduleRealtimeRestart();
  }).finally(() => {
    startPromise = null;
  });
  return startPromise;
}

window.addEventListener('ec:dashboard-visits-refresh',()=>queue());
window.addEventListener('ec:points-updated',()=>queue());
window.addEventListener('ec:region-change',() => queue());
window.addEventListener('focus',() => queue(),{passive:true});
document.addEventListener('visibilitychange',() => { if (!document.hidden) { queue(); if(userId && !channel) void start(); } });
let observedDock = null, observedVisitsPanel = null;
new MutationObserver(() => {
  const dock = document.querySelector('.ec-right-dock');
  const panel = dock?.querySelector('.ec-dock-detail[data-panel="visits"]');
  if (dock === observedDock && panel === observedVisitsPanel) return;
  observedDock = dock;
  observedVisitsPanel = panel;
  if (dock) queue(120);
}).observe(document.documentElement,{childList:true,subtree:true});

supabase.auth.onAuthStateChange((event, session) => {
  const nextId = session?.user?.id || null;
  if (nextId === userId && event !== 'SIGNED_OUT') return;
  generation += 1;
  userId = nextId;
  retryDelay = 1000;
  clearTimeout(retryTimer);
  visitProfiles.clear();
  clearTimeout(timer);
  if (channel) void supabase.removeChannel(channel);
  channel = null;
  if (!nextId) return;
  // Wait for any stale initialization to finish and start outside the auth
  // callback. A new session cannot inherit a channel from the old session.
  const currentGeneration = generation;
  window.setTimeout(async () => {
    await startPromise;
    if (currentGeneration === generation && userId === nextId && !channel) void start();
  }, 0);
});

void start();


window.addEventListener('ec:profile-visits-changed', (event) => {
  if (event.detail?.userId && event.detail.userId !== userId) return;
  queue(0);
});
