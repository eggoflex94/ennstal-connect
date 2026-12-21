import { supabase } from './supabaseClient';

let access = null;
let pendingAccess = null;
let accessRevision = 0;
let refreshTimer = null;
let mountTimers = [];

const escapeHtml = (value) => String(value ?? '')
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&#039;');

function roleName(role) {
  const value = String(role || '').toUpperCase();
  if (value === 'HEAD_ADMIN') return 'Betreiber';
  if (value === 'ADMIN') return 'Admin';
  if (value === 'SUPPORTER') return 'Community Plus';
  return 'Moderation';
}

function selectedRegionId(regions, profile) {
  const pickerValue = document.querySelector('.ec-region-picker select')?.value || '';
  const storedSlug = localStorage.getItem('ec-active-region') || '';
  const datasetSlug = document.documentElement.dataset.ecRegion || '';
  const visibleName = document.querySelector('.ec-active-region-name')?.textContent?.trim() || '';
  return regions.find((region) => pickerValue && (region.slug === pickerValue || region.id === pickerValue))?.id
    || regions.find((region) => storedSlug && region.slug === storedSlug)?.id
    || regions.find((region) => datasetSlug && region.slug === datasetSlug)?.id
    || regions.find((region) => visibleName && region.name === visibleName)?.id
    || profile?.home_region_id
    || null;
}

function rightsFor({ profile, permissions, regionalAdmin, regionalPermissions, regionalProfileRights, accountReviewAllowed }) {
  const role = String(profile?.role || '').toUpperCase();
  const head = role === 'HEAD_ADMIN' && profile?.is_primary_head_admin === true;
  const global = role === 'ADMIN';
  const p = permissions || {};
  const rp = new Set(regionalPermissions || []);
  const regional = Boolean(regionalAdmin);
  const profileRights = new Set(regionalProfileRights || []);
  const has = (...keys) => keys.some((key) => rp.has(key));
  return {
    head,
    accountApprovals: accountReviewAllowed === true,
    global,
    regional,
    forum: head || !!profile?.forum_moderator,
    members: head || (global && ["warn_members","suspend_accounts","restore_accounts","edit_member_identity","request_verification","request_profile_photo","lock_forum","lock_messages","lock_friend_requests","view_point_history","award_points","deduct_points","manage_points","manage_media","manage_members","manage_messages","manage_friend_requests"].some(key => p[key] === true)) || (regional && (has('MEMBERS') || profileRights.size > 0)),
    groups: head || (global && !!p.manage_groups) || (regional && has('GROUPS')),
    news: head || (global && !!p.manage_news) || (regional && has('NEWS')),
    community: head || (global && !!p.manage_events) || (regional && has('EVENTS')),
    properties: head || (global && !!p.manage_marketplace) || (regional && has('PROPERTIES')),
    regionalManagement: regional && (rp.size > 0 || profileRights.size > 0),
    reports: head || (global && !!p.manage_reports),
    verifications: head || (global && !!p.manage_verifications),
    fullAdmin: head || (global && Object.entries(p).some(([key,value]) => key !== "free_marketplace" && value === true)),
  };
}

async function loadAccess() {
  if (!supabase) return null;
  if (pendingAccess) return pendingAccess;
  const revision = accessRevision;
  const request = resolveAccess(revision);
  pendingAccess = request;
  try {
    return await request;
  } finally {
    if (pendingAccess === request) pendingAccess = null;
  }
}

function invalidateAccess() {
  accessRevision += 1;
  access = null;
  pendingAccess = null;
}

function publishAccess(candidate, revision) {
  // A stale request must not publish permissions after logout or a region change.
  if (revision !== accessRevision) return null;
  access = candidate;
  return candidate;
}

async function resolveAccess(revision) {
  try {
    const { data: { user } } = await supabase.auth.getSession().then(({data})=>({data:{user:data?.session?.user}}));
    if (!user) return publishAccess(null, revision);

    const [profileResult, permissionResult, regionalResult, moderationResult, regionResult] = await Promise.all([
      supabase.from('profiles').select('id,nickname,role,account_status,forum_moderator,home_region_id,is_primary_head_admin').eq('id', user.id).maybeSingle(),
      supabase.from('user_permissions').select('*').eq('user_id', user.id).maybeSingle(),
      supabase.from('regional_admin_assignments').select('region_id,active').eq('user_id', user.id).eq('active', true),
      supabase.from('regional_moderation_assignments').select('region_id,permissions,active').eq('user_id', user.id).eq('active', true),
      supabase.from('regions').select('id,slug,name').eq('is_active', true),
    ]);

    const profile = profileResult.data;
    if (!profile || profile.account_status !== 'ACTIVE') return publishAccess(null, revision);

    const activeRegionId = selectedRegionId(regionResult.data || [], profile);
    const regionalAdmin = Boolean(activeRegionId && (regionalResult.data || []).some((row) => row.region_id === activeRegionId && row.active !== false));
    // The app binds regional access to the current authentication session. Never infer profile rights
    // from a role or an assignment alone; only accept the server result for this exact region.
    const rightsResult = regionalAdmin ? await supabase.rpc('ec_current_regional_admin_rights') : {data:null};
    const verified = !rightsResult.error && rightsResult.data?.region_id === activeRegionId ? rightsResult.data : null;
    const regionalPermissions = verified?.content || [];
    const regionalProfileRights = verified?.profile || [];
    const candidate = {
      user,
      profile,
      permissions: permissionResult.data || {},
      regionalAdmin,
      regionalPermissions,
      regionalProfileRights,
      activeRegionId,
      regionName:(regionResult.data || []).find(r=>r.id===activeRegionId)?.name || "Region nicht ausgewählt",
    };
    const { data: accountReviewAllowed } = await supabase.rpc('ec_can_review_accounts');
    candidate.accountReviewAllowed = accountReviewAllowed === true;
    candidate.rights = rightsFor(candidate);

    const permissionValues = Object.entries(candidate.permissions || {})
      .filter(([key]) => key.startsWith('manage_') || key.startsWith('view_') || ["warn_members","suspend_accounts","restore_accounts","edit_member_identity","request_verification","request_profile_photo","lock_forum","lock_messages","lock_friend_requests","view_point_history","award_points","deduct_points"].includes(key))
      .some(([, value]) => value === true);
    const locallyAuthorized = candidate.rights.accountApprovals
      || candidate.rights.head
      || candidate.rights.regionalManagement
      || (candidate.rights.global && (Boolean(profile.forum_moderator) || permissionValues));

    if (!locallyAuthorized) {
      const { data: allowed, error: accessError } = await supabase.rpc('ec_has_admin_central_access', { p_user: user.id });
      if (accessError || allowed !== true) return publishAccess(null, revision);
    }

    if (selectedRegionId(regionResult.data || [], profile) !== activeRegionId) return publishAccess(null, revision);
    return publishAccess(candidate, revision);
  } catch (error) {
    console.warn('Admin-Zentrale konnte nicht geprüft werden:', error);
    return publishAccess(null, revision);
  }
}

function grid() {
  const dock = document.querySelector('.ec-right-dock');
  if (!dock) return null;
  dock.querySelector(':scope > .ec-admin-central-native-slot')?.remove();
  return dock.querySelector(':scope > .ec-compact-menu-grid');
}

function removeCompetingAdminButtons(keep) {
  document.querySelectorAll('[data-regional-admin-tools-bridge="1"], [data-ec-admin-primary="1"][data-ec-page="admin"], [data-head-admin-tool="admin-tools"]').forEach((node) => {
    if (node !== keep && node.dataset.ecAdminCentralHub !== '1') node.remove();
  });
}

async function ensureButton() {
  const revision = accessRevision;
  const ctx = access || await loadAccess();
  if (revision !== accessRevision) return false;
  const menu = grid();
  if (!menu) return false;

  // The regional quick-access list is the sole entry point in the sideboard.
  // Remove the previous compact-grid hub shortcut, including any stale copies.
  menu.querySelectorAll('[data-ec-admin-central-hub="1"], .ec-admin-central-entry').forEach(node => node.remove());
  if (!ctx) {
    renderQuickAccess(menu,null);
    return false;
  }

  removeCompetingAdminButtons(null);
  renderQuickAccess(menu,ctx);
  return true;
}

function navigateAdmin(action) {
  document.body.classList.remove('ec-dock-open');
  if(action==='system-errors') return window.dispatchEvent(new CustomEvent('ec:open-system-errors'));
  if(action==='admin-tools') return window.dispatchEvent(new CustomEvent('ec:open-admin-tools'));
  window.dispatchEvent(new CustomEvent('ec:navigate',{detail:{page:action,source:'admin-central'}}));
}

function renderQuickAccess(menu,ctx){
  const dock=menu.parentElement;
  let section=dock.querySelector(':scope > .ec-admin-quick-access');
  if(!ctx?.rights){section?.remove();return;}
  const r=ctx.rights;
  const items=[
    ['Admin-Zentrale','hub',true],
    ['Regionales Dashboard','admin',r.regionalManagement],
    ['Mitglieder','members',r.members],
    ['Account-Freigaben','account-approvals',r.accountApprovals],
    ['Meldungen','reports',r.reports],
    ['Admin-Forum','admin-forum',r.forum],
    ['Verwaltung','admin',r.fullAdmin && !r.regionalManagement],
    ['Fehlerzentrale','system-errors',r.head],
    ['Admin-Protokoll','admin-log',r.head],
  ].filter(x=>x[2]);
  const signature=JSON.stringify([ctx.user?.id,ctx.activeRegionId,ctx.regionName,items]);
  if(section?.dataset.signature===signature)return;
  if(!section){section=document.createElement('section');section.className='ec-admin-quick-access';menu.insertAdjacentElement('afterend',section);}
  section.dataset.signature=signature;
  section.innerHTML=`<header class="ec-admin-quick-head"><strong>Admin Tools</strong><small>${escapeHtml(ctx.regionName)} · Schnellzugriff</small></header><div class="ec-admin-quick-list">${items.map(([label,action])=>`<button type="button" class="ec-admin-quick-button" data-quick-action="${action}"><span class="ec-admin-quick-label">${escapeHtml(label)}</span><span class="ec-admin-quick-arrow" aria-hidden="true">›</span></button>`).join('')}</div>`;
  section.querySelectorAll('button').forEach(button=>button.onclick=async()=>{
    // Re-check the current region and permissions when a shortcut is used.
    const revision=accessRevision;
    const next=await loadAccess();
    if(revision!==accessRevision)return;
    if(!next?.rights||next.user?.id!==ctx.user?.id||next.activeRegionId!==ctx.activeRegionId){scheduleRefresh(0);return;}
    const action=button.dataset.quickAction;
    const allowed={hub:true,admin:next.rights.fullAdmin||next.rights.regionalManagement,members:next.rights.members,'account-approvals':next.rights.accountApprovals,reports:next.rights.reports,'admin-forum':next.rights.forum,'system-errors':next.rights.head,'admin-log':next.rights.head};
    if(!allowed[action]){scheduleRefresh(0);return;}
    if(action==='hub'){document.body.classList.remove('ec-dock-open');return openHub();}
    navigateAdmin(action);
  });
}

function tile(label, detail, action, icon, tone) {
  return `<button type="button" class="ec-admin-hub-tile" data-admin-hub-action="${escapeHtml(action)}" data-tone="${escapeHtml(tone)}"><span class="ec-admin-hub-tile-icon">${icon}</span><span><strong>${escapeHtml(label)}</strong><small>${escapeHtml(detail)}</small></span></button>`;
}

const hubIcons = {
  forum: '<svg viewBox="0 0 24 24"><path d="M4 5h16v11H8l-4 4V5Z"/><path d="M8 9h8M8 12h5"/></svg>',
  members: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3"/><circle cx="17" cy="9" r="2.5"/><path d="M3 20c.7-3.5 2.8-5 6-5s5.3 1.5 6 5M14.5 15.5c3.4-.7 5.7.7 6.5 4.5"/></svg>',
  groups: '<svg viewBox="0 0 24 24"><circle cx="8" cy="8" r="3"/><circle cx="16" cy="8" r="3"/><path d="M2.5 20c.7-3.5 2.5-5 5.5-5M21.5 20c-.7-3.5-2.5-5-5.5-5M8 20c.7-3.5 2-5 4-5s3.3 1.5 4 5"/></svg>',
  news: '<svg viewBox="0 0 24 24"><path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
  community: '<svg viewBox="0 0 24 24"><path d="M12 3 14.7 8.5 21 9.4l-4.5 4.4 1.1 6.2L12 17l-5.6 3 1.1-6.2L3 9.4l6.3-.9L12 3Z"/></svg>',
  manage: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1l2-1.5-2-3.4-2.5 1a7 7 0 0 0-1.8-1L14.2 3h-4.4l-.4 3.1a7 7 0 0 0-1.8 1l-2.5-1-2 3.4L5.1 11a7 7 0 0 0 0 2l-2 1.5 2 3.4 2.5-1a7 7 0 0 0 1.8 1l.4 3.1h4.4l.4-3.1a7 7 0 0 0 1.8-1l2.5 1 2-3.4-2-1.5c.1-.3.1-.7.1-1Z"/></svg>',
  approvals: '<svg viewBox="0 0 24 24"><path d="M12 3 5 6v6c0 4 3 6.5 7 9 4-2.5 7-5 7-9V6z"/><path d="m8.5 12 2.3 2.3 4.7-5"/></svg>',
  activity: '<svg viewBox="0 0 24 24"><path d="M5 4h14v16H5z"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
};

async function openHub() {
  const revision = accessRevision;
  const ctx = await loadAccess();
  if (revision !== accessRevision) return;
  if (!ctx?.rights) return window.alert('Für dein Konto ist die Admin-Zentrale nicht freigeschaltet.');
  document.querySelector('.ec-admin-hub-overlay')?.remove();
  const r = ctx.rights;
  const tiles = [
    r.forum && tile('Admin-Forum', 'Interner Austausch des Admin- und Moderationsteams', 'admin-forum', hubIcons.forum, 'violet'),
    r.members && tile('Mitglieder', 'Mitglieder und freigegebene Moderationsfunktionen', 'members', hubIcons.members, 'blue'),
    r.groups && tile('Gruppen', 'Gruppenverwaltung nach deinen Rechten', 'groups', hubIcons.groups, 'teal'),
    r.news && tile('Neuigkeiten', 'Regionale Beiträge verwalten', 'news', hubIcons.news, 'orange'),
    r.community && tile('Veranstaltungen', 'Termine und Veranstaltungen verwalten', 'events', hubIcons.community, 'green'),
    r.properties && tile('Immobilien', 'Regionale Immobilienangebote', 'properties', hubIcons.manage, 'teal'),
    r.regionalManagement && tile('Regionales Dashboard', 'Kennzahlen, Aufgaben und regionale Verwaltung', 'admin', hubIcons.manage, 'blue'),
    r.reports && tile('Meldungen', 'Offene Meldungen prüfen', 'reports', hubIcons.approvals, 'orange'),
    r.verifications && tile('Profil-Verifizierungen', 'Profilprüfungen bearbeiten', 'admin-account-review', hubIcons.approvals, 'green'),
    r.fullAdmin && tile('Verwaltung', 'Freigegebene Verwaltungsfunktionen', 'admin', hubIcons.manage, 'red'),
    r.accountApprovals && tile('Accounts freigeben', 'Accounts prüfen, Auflagen senden und Brevo-Mailversand einrichten', 'account-approvals', hubIcons.approvals, 'green'),
    r.head && tile('Fehlerzentrale', 'Technische Meldungen und Fehler prüfen', 'system-errors', hubIcons.activity, 'red'),
    (r.head || r.global) && tile('Weitere Admin Tools', 'Systemdiagnose und Backup-Prüfung', 'admin-tools', hubIcons.manage, 'blue'),
    r.head && tile('Team-Aktivitäten', 'Alle privilegierten Aktionen kontrollieren', 'admin-log', hubIcons.activity, 'gold'),
  ].filter(Boolean).join('');

  document.body.insertAdjacentHTML('beforeend', `<div class="ec-admin-hub-overlay" role="dialog" aria-modal="true" aria-label="Admin-Zentrale"><section class="ec-admin-hub"><header><div><span>ADMIN-ZENTRALE</span><h2>${escapeHtml(ctx.rights.regional && !ctx.rights.head && !ctx.rights.global ? 'Regional Admin' : roleName(ctx.profile.role))}</h2><p><strong>Aktive Region: ${escapeHtml(ctx.regionName)}</strong> · Nur für dich freigegebene Werkzeuge.</p></div><button type="button" class="ec-admin-hub-close" aria-label="Schließen">×</button></header><div class="ec-admin-hub-grid">${tiles}</div><div class="ec-admin-hub-forum-host" hidden></div></section></div>`);
  const overlay = document.querySelector('.ec-admin-hub-overlay');
  if (!overlay) return;
  const closeButton = overlay.querySelector('.ec-admin-hub-close');
  if (closeButton) closeButton.onclick = () => overlay.remove();
  overlay.onclick = (event) => { if (event.target === overlay) overlay.remove(); };
  overlay.querySelectorAll('[data-admin-hub-action]').forEach((button) => {
    button.onclick = async () => {
      const action = button.dataset.adminHubAction;
      overlay.remove();
      navigateAdmin(action);
    };
  });
}

async function openAdminForum(overlay, ctx) {
  const host = overlay?.querySelector?.('.ec-admin-hub-forum-host');
  const gridEl = overlay?.querySelector?.('.ec-admin-hub-grid');
  if (!host || !gridEl) return;
  gridEl.hidden = true;
  host.hidden = false;
  host.innerHTML = '<div class="ec-admin-forum-loading">Admin-Forum wird geladen …</div>';

  const { data: posts, error } = await supabase.from('forum_posts').select('id,author_id,title,content,created_at,edited_at').eq('scope', 'ADMIN').order('created_at', { ascending: false }).limit(100);
  if (!overlay?.isConnected || !host?.isConnected || !gridEl?.isConnected) return;
  if (error) { host.innerHTML = `<p class="ec-admin-forum-error">${escapeHtml(error.message)}</p>`; return; }
  const postIds = (posts || []).map((post) => post.id);
  const [{ data: replies }, { data: members }] = await Promise.all([
    postIds.length ? supabase.from('forum_replies').select('id,post_id,author_id,content,created_at').in('post_id', postIds).order('created_at', { ascending: true }) : Promise.resolve({ data: [] }),
    supabase.from('profiles').select('id,nickname,role').eq('account_status', 'ACTIVE'),
  ]);
  const memberMap = new Map((members || []).map((member) => [member.id, member]));
  const nameFor = (id) => memberMap.get(id)?.nickname || 'Admin-Team';
  const roleFor = (id) => roleName(memberMap.get(id)?.role);

  const postHtml = (posts || []).map((post) => {
    const postReplies = (replies || []).filter((reply) => reply.post_id === post.id);
    return `<article class="ec-admin-forum-post"><div class="ec-admin-forum-meta"><strong>${escapeHtml(nameFor(post.author_id))}</strong><span>${escapeHtml(roleFor(post.author_id))} · ${new Date(post.created_at).toLocaleString('de-AT')}</span></div><h3>${escapeHtml(post.title)}</h3><p>${escapeHtml(post.content)}</p><div class="ec-admin-forum-replies">${postReplies.map((reply) => `<div><strong>${escapeHtml(nameFor(reply.author_id))}</strong><span>${escapeHtml(reply.content)}</span><small>${new Date(reply.created_at).toLocaleString('de-AT')}</small></div>`).join('')}</div><form data-admin-reply-form="${post.id}"><textarea name="reply" minlength="2" required placeholder="Antwort schreiben …"></textarea><button type="submit">Antwort senden</button></form></article>`;
  }).join('');

  host.innerHTML = `<div class="ec-admin-forum-head"><button type="button" class="ec-admin-forum-back">← Zur Admin-Zentrale</button><div><span>INTERN · ÜBERREGIONAL</span><h2>Admin-Forum</h2><p>Gemeinsamer interner Austausch für alle Admins und berechtigten Moderatorinnen und Moderatoren.</p></div></div><form class="ec-admin-forum-create"><input name="title" minlength="3" required placeholder="Überschrift"><textarea name="content" minlength="3" required placeholder="Beitrag für das Admin-Team …"></textarea><button type="submit">Beitrag veröffentlichen</button></form><div class="ec-admin-forum-list">${postHtml || '<p class="ec-admin-forum-empty">Noch keine Beiträge vorhanden.</p>'}</div>`;
  const backButton = host.querySelector('.ec-admin-forum-back');
  if (backButton) backButton.onclick = () => {
    if (!host.isConnected || !gridEl.isConnected) return;
    host.hidden = true;
    gridEl.hidden = false;
  };
  const createForm = host.querySelector('.ec-admin-forum-create');
  if (createForm) createForm.onsubmit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const title = String(form.get('title') || '').trim();
    const content = String(form.get('content') || '').trim();
    const regionId = document.querySelector('.ec-region-picker select')?.value || null;
    const { error: createError } = await supabase.rpc('ec_forum_create_regional_post', { p_scope: 'ADMIN', p_title: title, p_content: content, p_font_family: 'modern', p_font_size: 'normal', p_emphasis: 'normal', p_region: regionId && /^[0-9a-f-]{36}$/i.test(regionId) ? regionId : null });
    if (createError) return window.alert(createError.message);
    await openAdminForum(overlay, ctx);
  };
  host.querySelectorAll('[data-admin-reply-form]').forEach((form) => {
    form.onsubmit = async (event) => {
      event.preventDefault();
      const text = String(new FormData(form).get('reply') || '').trim();
      const { error: replyError } = await supabase.rpc('forum_create_reply', { p_post_id: form.dataset.adminReplyForm, p_content: text });
      if (replyError) return window.alert(replyError.message);
      await openAdminForum(overlay, ctx);
    };
  });
}

function clearMountTimers() {
  mountTimers.forEach((timer) => clearTimeout(timer));
  mountTimers = [];
}

function scheduleMountAttempts() {
  clearMountTimers();
  mountTimers = [0, 180, 550, 1200].map((delay) => setTimeout(() => void ensureButton(), delay));
}

function scheduleRefresh(delay = 80) {
  clearTimeout(refreshTimer);
  clearMountTimers();
  invalidateAccess();
  const revision = accessRevision;
  refreshTimer = setTimeout(async () => {
    await loadAccess();
    if (revision === accessRevision) scheduleMountAttempts();
  }, delay);
}

window.addEventListener('ec:open-admin-central', () => void openHub());
window.addEventListener('focus', () => scheduleRefresh(30));
window.addEventListener('ec:navigate', scheduleMountAttempts);
window.addEventListener('ec:region-change', () => {document.querySelector('.ec-admin-quick-access')?.remove();document.querySelector('.ec-admin-hub-overlay')?.remove();scheduleRefresh(30);});
window.addEventListener('ec:regional-rights-ready',()=>scheduleRefresh(30));
supabase?.auth?.onAuthStateChange?.((event) => {
  if (event === 'SIGNED_OUT') {
    invalidateAccess();
    clearTimeout(refreshTimer);
    clearMountTimers();
    document.querySelector('.ec-admin-hub-overlay')?.remove();
    document.querySelector('[data-ec-admin-central-hub="1"]')?.remove();
    document.querySelector('.ec-admin-quick-access')?.remove();
    return;
  }
  scheduleRefresh(50);
});
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => scheduleRefresh(0), { once: true });
else scheduleRefresh(0);

