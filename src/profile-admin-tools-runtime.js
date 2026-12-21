import { canEraseProfile, previewProfileErasure, commitProfileErasure, validErasurePlan, ERASURE_CONFIRMATION } from './profile-account-erasure.js';
import { preparePrivilegedAction, supabase } from './supabaseClient';
import { renderRegionalRightsEditor, renderRegionalProfileTools } from './regional-profile-admin.js';
import { renderPurchasePointOverview, wirePointListTabs } from './purchase-point-history.js';
import { pointScoreBreakdownMarkup, pointCategoryLabel } from './point-score-breakdown.js';
import { activityTimestamp } from './community-calendar.js';

const PERMISSIONS = [
  ["warn_members","Mitglieder verwarnen"],
  ["suspend_accounts","Konten sperren"],
  ["restore_accounts","Gesperrte Konten freischalten"],
  ["edit_member_identity","Mitgliedsdaten ändern"],
  ["request_verification","Verifizierung mit Frist anfordern"],
  ["request_profile_photo","Profilfoto anfordern"],
  ["lock_forum","Forum-Funktion sperren / freigeben"],
  ["lock_messages","Nachrichtenfunktion sperren / freigeben"],
  ["lock_friend_requests","Freundschaftsanfragen sperren / freigeben"],
  ["view_point_history","Community-Punkteverlauf einsehen"],
  ['manage_members','Ältere Mitglieder-Verwaltung (Kompatibilität)'],['manage_points','Erweiterte Punkteverwaltung (Sammelrecht)'],['manage_messages','Nachrichten verwalten'],['manage_media','Medien verwalten'],['view_profile_visits','Profilbesuche sehen'],['manage_news','Neuigkeiten verwalten'],['manage_groups','Gruppen verwalten'],['manage_events','Veranstaltungen verwalten'],['manage_marketplace','Marktplatz verwalten'],['manage_friend_requests','Freundschaftsanfragen verwalten'],['manage_homepage','Startseite verwalten'],['manage_reports','Meldungen verwalten'],['manage_community_photographers','Community-Fotografen verwalten'],['view_personal_data','Persönliche Daten einsehen'],["award_points","Community-Pluspunkte vergeben"],["deduct_points","Community-Punkte abziehen"],["manage_verifications","Profil-Verifizierungen verwalten"],["free_marketplace","Marktplatzartikel kostenlos erwerben"],["forum_moderator","Forum-Moderation"],["account_review","Neue Accounts freigeben"]
];
const REGIONAL_LABELS={FORUM:'Forum',GROUPS:'Gruppen',EVENTS:'Events',NEWS:'Neuigkeiten',HOMEPAGE:'Startseite',MEMBERS:'Mitglieder',BUSINESSES:'Unternehmen',ANNOUNCEMENTS:'Ankündigungen'};
let busy=false;
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');
const role=v=>String(v||'MEMBER').toUpperCase();
const roleLabel=v=>({HEAD_ADMIN:'Betreiber',ADMIN:'Admin',MUNICIPALITY:'Gemeinde',SUPPORTER:'Community Plus',MEMBER:'Mitglied'})[role(v)]||role(v);
const bool=v=>v===true;
const notify=text=>window.alert(text);

async function askReason(action){const value=window.prompt(`Begründung für „${action}“ (verpflichtend, mindestens 10 Zeichen):`,'');if(value===null)return null;const reason=value.trim();if(reason.length<10){notify('Bitte gib eine nachvollziehbare Begründung mit mindestens 10 Zeichen ein.');return null;}return reason;}
async function withPreparedAction(action,targetId,task){const reason=await askReason(action);if(!reason)return false;const prepared=await preparePrivilegedAction(action,targetId,reason);if(prepared?.error){notify(prepared.error.message||'Die Aktion konnte nicht vorbereitet werden.');return false;}const result=await task(reason);if(result?.error){notify(result.error.message||'Die Aktion konnte nicht durchgeführt werden.');return false;}return true;}

async function loadContext(targetId){
  const {data:{user}}=await supabase.auth.getUser(); if(!user?.id||!targetId||user.id===targetId)return null;
  const [viewerResult,targetResult,permResult,regionsResult,regionalAdminResult,regionalModResult,targetRegionalAdminResult,targetRegionalModResult,photographerAssignmentsResult,targetPermissionResult]=await Promise.all([
    supabase.from('profiles').select('id,nickname,role,account_status,forum_moderator,home_region_id,is_primary_head_admin').eq('id',user.id).maybeSingle(),
    supabase.from('profiles').select('id,nickname,first_name,last_name,birth_date,gender,role,account_status,forum_moderator,is_verified,is_test_account,account_badge,home_region_id,community_points,purchase_points,avatar_url,profile_background,bio_image_url,admin_responsibilities,is_primary_head_admin').eq('id',targetId).maybeSingle(),
    supabase.from('user_permissions').select('*').eq('user_id',user.id).maybeSingle(),
    supabase.from('regions').select('id,slug,name').eq('is_active',true).order('sort_order'),
    supabase.from('regional_admin_assignments').select('region_id,active').eq('user_id',user.id).eq('active',true),
    supabase.from('regional_moderation_assignments').select('region_id,permissions,active').eq('user_id',user.id).eq('active',true),
    supabase.from('regional_admin_assignments').select('region_id,active').eq('user_id',targetId).eq('active',true),
    supabase.from('regional_moderation_assignments').select('region_id,permissions,active').eq('user_id',targetId).eq('active',true),
    supabase.from('community_photographer_assignments').select('id,scope,region_id,active').eq('user_id',targetId).eq('active',true),
    supabase.from('user_permissions').select('manage_community_photographers').eq('user_id',targetId).maybeSingle()
  ]);
  const viewer=viewerResult.data,target=targetResult.data;if(!viewer||!target||viewer.account_status!=='ACTIVE')return null;
  const isHead=role(viewer.role)==='HEAD_ADMIN'&&bool(viewer.is_primary_head_admin);
  const isGlobalAdmin=role(viewer.role)==='ADMIN';
  const targetRegionalAdmins=(targetRegionalAdminResult.data||[]).filter(x=>x.active!==false);
  const targetProtected=role(target.role)==='HEAD_ADMIN'||role(target.role)==='ADMIN'||targetRegionalAdmins.length>0;
  // Global admins may open protected profiles as well; the individual tools
  // below still enforce their own permission checks. Regional admins and
  // moderators must not administer other protected admin profiles.
  if(targetProtected&&!isHead&&!isGlobalAdmin)return null;
  const permissions=permResult.data||{};
  const viewerRegionalAdmins=(regionalAdminResult.data||[]).filter(x=>x.active!==false);
  const isRegionalAdminForTarget=viewerRegionalAdmins.some(x=>x.region_id===target.home_region_id);
  const regionalMods=regionalModResult.data||[];
  const targetRegionalPermissions=new Set(regionalMods.filter(x=>x.active!==false&&x.region_id===target.home_region_id).flatMap(x=>Array.isArray(x.permissions)?x.permissions:[]).map(x=>String(x).toUpperCase()));
  const hasBasicAdmin=isHead;
  const hasExtraProfileTool=isGlobalAdmin&&(bool(viewer.forum_moderator)||Object.values(permissions).some(v=>v===true));
  let regionalProfileContext=null;
  if(!isHead&&!isGlobalAdmin&&viewerRegionalAdmins.length){
    const slug=window.localStorage.getItem('ec-active-region')||'global';
    const binding=await supabase.rpc('ec_bind_regional_profile_session',{p_region_slug:slug});
    if(!binding.error){const result=await supabase.rpc('ec_regional_profile_context',{p_target:targetId});if(!result.error)regionalProfileContext=result.data;}
  }
  if(!hasBasicAdmin&&!hasExtraProfileTool&&!regionalProfileContext)return null;
  let targetPermissions={};if(isHead){const {data}=await supabase.rpc('admin_get_permissions',{target_user:targetId});targetPermissions=data||{};}
  return {viewer,target,isHead,isGlobalAdmin,isRegionalAdminForTarget,regionalProfileContext,hasBasicAdmin,permissions,targetRegionalPermissions,targetPermissions,regions:regionsResult.data||[],targetRegionalAdmins,targetRegionalMods:targetRegionalModResult.data||[],photographerAssignments:(photographerAssignmentsResult.data||[]).filter(x=>x.active!==false),targetCanManagePhotographers:bool(targetPermissionResult.data?.manage_community_photographers)};
}

const canGlobal=(ctx,key)=>ctx.isHead||(ctx.isGlobalAdmin&&bool(ctx.permissions?.[key]));
const canRegional=(ctx,key)=>ctx.isHead||ctx.targetRegionalPermissions.has(key);
const canWarn=ctx=>canGlobal(ctx,'warn_members');
const canSuspend=ctx=>canGlobal(ctx,ctx.target.account_status==='SUSPENDED'?'restore_accounts':'suspend_accounts');
const canForumLock=ctx=>canGlobal(ctx,'lock_forum');
const canMessageLock=ctx=>canGlobal(ctx,'lock_messages');
const canFriendLock=ctx=>canGlobal(ctx,'lock_friend_requests');
const canVerificationRequest=ctx=>canGlobal(ctx,'request_verification');
const canPoints=ctx=>!(bool(ctx.target?.is_primary_head_admin)&&ctx.viewer?.id!==ctx.target?.id)&&(ctx.hasBasicAdmin||canGlobal(ctx,'manage_points')||canGlobal(ctx,'award_points')||canGlobal(ctx,'deduct_points'));
const canVerify=ctx=>ctx.isHead||(!['HEAD_ADMIN','ADMIN'].includes(role(ctx.target.role))&&canGlobal(ctx,'manage_verifications'));
const canReports=ctx=>ctx.hasBasicAdmin||canGlobal(ctx,'manage_reports')||canRegional(ctx,'MEMBERS');
const canManagePhotographers=ctx=>ctx.isHead||(ctx.isGlobalAdmin&&bool(ctx.permissions?.manage_community_photographers));
const canEditIdentity=ctx=>canGlobal(ctx,'edit_member_identity');
const canPointHistory=ctx=>!(bool(ctx.target?.is_primary_head_admin)&&ctx.viewer?.id!==ctx.target?.id)&&canGlobal(ctx,'view_point_history');
const targetName=t=>t.nickname||[t.first_name,t.last_name].filter(Boolean).join(' ')||'Mitglied';
const toolButton=(label,action,cls='')=>`<button type="button" class="ec-profile-admin-action ${cls}" data-admin-action="${esc(action)}">${esc(label)}</button>`;
const section=(icon,title,subtitle,body,cls='')=>`<section class="ec-profile-admin-section ${cls}"><header class="ec-profile-admin-section-head"><span class="ec-profile-admin-section-icon">${icon}</span><div><h3>${esc(title)}</h3>${subtitle?`<p>${esc(subtitle)}</p>`:''}</div></header>${body}</section>`;

function buildModal(ctx){
  const t=ctx.target,homeRegion=ctx.regions.find(r=>r.id===t.home_region_id)||null,isSuspended=t.account_status==='SUSPENDED';
  const blocks=[];
  if(ctx.isHead){
    const regionOptions=ctx.regions.map(r=>`<option value="${esc(r.slug)}" ${r.id===t.home_region_id?'selected':''}>${esc(r.name)}</option>`).join('');
    const targetRegionalAdminIds=new Set(ctx.targetRegionalAdmins.map(x=>x.region_id));
    const targetRegionalModIds=new Set((ctx.targetRegionalMods||[]).filter(x=>x.active!==false).map(x=>x.region_id));
    const groupMod=bool(ctx.targetPermissions?.manage_groups)||(t.admin_responsibilities||[]).some(x=>/gruppen verwalten/i.test(String(x)));
    blocks.push(section('★','Rolle & Zuständigkeiten','Nur Betreiber – Ernennung und separate Rechtevergabe',`<div class="ec-profile-admin-grid">${toolButton('Rolle entfernen → Mitglied','role:MEMBER')}${toolButton('Zum Gemeindekonto machen','role:MUNICIPALITY')}${toolButton('Zum Community Plus machen','role:SUPPORTER')}${toolButton('Zum Admin ernennen (mit Standardrechten)','role:ADMIN')}${role(t.role)==='ADMIN'?toolButton('Einzelrechte verwalten','permissions')+toolButton(t.forum_moderator?'Forum-Moderation entfernen':'Forum-Moderation vergeben','forum-moderator'):''}</div>`,'head-only'));
    blocks.push(section('⌖','Mitgliedsregion',`Aktuell: ${homeRegion?.name||'Keine Region'}`,`<label class="ec-profile-admin-region-picker">Neue Heimatregion<select class="ec-home-region-select">${regionOptions}</select></label><div class="ec-profile-admin-grid">${toolButton('Heimatregion speichern','home-region')}</div>`,'head-only'));
    const regionalAdminSummary = ctx.regions
      .filter((region) => targetRegionalAdminIds.has(region.id))
      .map((region) => region.name)
      .join(' · ');
    blocks.push(section('★','Regional Admin',regionalAdminSummary ? `Aktiv für: ${regionalAdminSummary}` : 'Noch keiner Region als Regional Admin zugewiesen',
      `<label class="ec-profile-admin-region-picker">Region<select class="ec-admin-region-select">${ctx.regions.map(r=>`<option value="${esc(r.slug)}">${esc(r.name)}</option>`).join('')}</select></label><div class="ec-profile-admin-grid">${toolButton('Regional Admin für Region umschalten','regional-admin')}</div><div class="ec-profile-admin-grid">${ctx.regions.filter(r=>targetRegionalAdminIds.has(r.id)).map(r=>toolButton('Einzelrechte · '+r.name,'regional-profile-rights:'+r.id)).join('')}</div>`,
      'head-only'));
  }

  if(canManagePhotographers(ctx)){
    const regionOptions=ctx.regions.map(r=>`<option value="${esc(r.slug)}">${esc(r.name)}</option>`).join('');
    const hasGlobal=ctx.photographerAssignments.some(x=>x.scope==='GLOBAL');
    const regionalIds=new Set(ctx.photographerAssignments.filter(x=>x.scope==='REGIONAL').map(x=>x.region_id));
    const regionalNames=ctx.regions.filter(r=>regionalIds.has(r.id)).map(r=>r.name);
    const status=hasGlobal?'Global · alle Regionen':regionalNames.length?`Regional · ${regionalNames.join(' · ')}`:'Nicht vergeben';
    blocks.push(section('📷','Community-Fotograf',`Aktuell: ${status}`,`<label class="ec-profile-admin-region-picker">Region<select class="ec-photographer-region-select">${regionOptions}</select></label><div class="ec-profile-admin-grid">${toolButton(hasGlobal?'Globale Fotografenfreigabe entfernen':'Global vergeben','photographer-global')}${toolButton('Regionale Freigabe umschalten','photographer-regional')}${ctx.isHead&&role(t.role)==='ADMIN'?toolButton(ctx.targetCanManagePhotographers?'Zusatzrecht Fotografenverwaltung entfernen':'Global Admin: Fotografenverwaltung erlauben','photographer-manager-right'):''}</div>`));
  }

  if(canEditIdentity(ctx))blocks.push(section('✎','Mitgliedsdaten','Name, Geburtsdatum und Geschlecht ändern – automatische Nachricht an das Mitglied',`<div class="ec-profile-admin-grid">${toolButton('Name / Geburtsdatum ändern','identity-edit')}</div>`));

  const moderation=[];
  if(canWarn(ctx)){moderation.push(toolButton('Verwarnung senden','warn'));moderation.push(toolButton('Vor- und Nachname überprüfen / verwarnen','warn-name'));}
  if(canSuspend(ctx))moderation.push(toolButton(isSuspended?'Konto freischalten':'Profil/Konto sperren','suspend',isSuspended?'success':'danger'));
  if(canReports(ctx))moderation.push(toolButton('Meldungen bearbeiten','reports'));
  if(canVerificationRequest(ctx)&&!t.is_verified)moderation.push(toolButton('Verifizierung mit Frist anfordern','verification-request'));
  if(canGlobal(ctx,'request_profile_photo')&&!t.avatar_url)moderation.push(toolButton('Profilfoto anfordern','photo-request'));
  if(moderation.length)blocks.push(section('⚠','Moderation',ctx.hasBasicAdmin?'Admin-Grundfunktionen für dieses Profil':'Freigegebene Moderationsrechte',`<div class="ec-profile-admin-grid">${moderation.join('')}</div>`));

  const locks=[];
  if(canForumLock(ctx))locks.push(toolButton('Forum sperren / freigeben','feature:FORUM_POSTING'));
  if(canMessageLock(ctx))locks.push(toolButton('Nachrichten sperren / freigeben','feature:MESSAGING'));
  if(canFriendLock(ctx))locks.push(toolButton('Freundschaftsanfragen sperren / freigeben','feature:FRIEND_REQUESTS'));
  if(!ctx.isHead && canGlobal(ctx,'manage_messages'))locks.push(toolButton('Nachrichtenempfang verwalten','direct-message-policy'));
  if(canGlobal(ctx,'manage_friend_requests'))locks.push(toolButton('Offene ausgehende Anfragen zurückziehen','cancel-friend-requests'));
  if(locks.length)blocks.push(section('⛔','Funktionssperren','Forum, Nachrichten und Freundschaftsanfragen verwalten',`<div class="ec-profile-admin-grid">${locks.join('')}</div>`));

  if(!ctx.isHead&&canVerify(ctx))blocks.push(section('✓','Verifizierungen','Freigegebene Profilprüfung',`<div class="ec-profile-admin-grid">${toolButton(t.is_verified?'Verifizierung entfernen':'Profil verifizieren','verify')}</div>`));
  if(canPoints(ctx)||canPointHistory(ctx))blocks.push(section('★','Punkte',ctx.hasBasicAdmin?'Admin-Grundfunktion':'Zusätzlich freigegebenes Punkterecht',`<div class="ec-profile-admin-summary"><span>Community-Punkte · aktueller Stand</span><strong>${Number(t.community_points||0).toLocaleString('de-AT')}</strong><span>Kaufpunkte · aktueller Stand</span><strong>${Number(t.purchase_points||0).toLocaleString('de-AT')}</strong></div><div class="ec-profile-admin-grid">${canPoints(ctx)?toolButton('Community-Punkte vergeben / abziehen','points'):''}${canPointHistory(ctx)?toolButton('Punkteverläufe nachvollziehen','point-history'):''}</div>`));

  if(!ctx.isHead && canGlobal(ctx,'manage_media')){
    const media=[String(t.avatar_url||'').startsWith('http')&&toolButton('Profilbild entfernen','media:avatar_url','danger'),String(t.profile_background||'').startsWith('http')&&toolButton('Hintergrundfoto entfernen','media:profile_background','danger'),String(t.bio_image_url||'').startsWith('http')&&toolButton('Über-mich-Bild entfernen','media:bio_image_url','danger')].filter(Boolean).join('');
    if(media)blocks.push(section('▣','Profilmedien','Freigegebene Medienmoderation',`<div class="ec-profile-admin-grid">${media}</div>`));
  }
  if(ctx.isHead){
    const media=[String(t.avatar_url||'').startsWith('http')&&toolButton('Profilbild entfernen','media:avatar_url','danger'),String(t.profile_background||'').startsWith('http')&&toolButton('Hintergrundfoto entfernen','media:profile_background','danger'),String(t.bio_image_url||'').startsWith('http')&&toolButton('Über-mich-Bild entfernen','media:bio_image_url','danger')].filter(Boolean).join('');
    blocks.push(section('♛','Hauptadmin-Werkzeuge','Verifizierung, Kontoart, Direktnachrichten, Testkonto und Profilmedien',`<div class="ec-profile-admin-grid">${toolButton(t.is_verified?'Verifizierung entfernen':'Profil verifizieren','verify')}${toolButton(t.account_badge==='BUSINESS'?'Unternehmenskonto entfernen':'Unternehmenskonto vergeben','business')}${toolButton('✉ Direktnachrichten verwalten','direct-message-policy')}${toolButton(t.is_test_account?'Testkonto wieder sichtbar machen':'Als Testkonto ausblenden','test-account')}${media}</div>`,'head-only'));
  }

  if(canEraseProfile(ctx))blocks.push(section('⚠','Kontolöschung','Nur Betreiber – eine endgültige Löschung kann nicht rückgängig gemacht werden.',`<div class="ec-profile-admin-grid">${toolButton('Konto unwiderruflich löschen','erase-account','danger')}</div>`,'head-only'));

  let accessNote='';
  if(ctx.isHead)accessNote='Hauptadmin: vollständiger Zugriff auf alle Profilwerkzeuge.';
  else if(ctx.isGlobalAdmin)accessNote='Admin: Nur die individuell freigegebenen Rechte sind aktiv.';
  else if(ctx.isRegionalAdminForTarget)accessNote='Regional Admin: Grundfunktionen für Mitglieder deiner zugewiesenen Region.';
  else {const granted=[];PERMISSIONS.forEach(([k,l])=>{if(bool(ctx.permissions?.[k]))granted.push(l);});ctx.targetRegionalPermissions.forEach(k=>granted.push(`Regional: ${REGIONAL_LABELS[k]||k}`));if(ctx.viewer.forum_moderator)granted.push('Forum-Moderator');accessNote=`Zusatzrechte: ${granted.join(' · ')||'keine'}`;}
  return `<div class="ec-profile-admin-overlay" role="dialog" aria-modal="true" aria-label="Admin Tools"><div class="ec-profile-admin-modal"><header class="ec-profile-admin-modal-head"><div><span>ADMIN TOOLS</span><h2>${esc(targetName(t))}</h2><p>${esc(roleLabel(t.role))}${homeRegion?` · ${esc(homeRegion.name)}`:''}</p></div><button type="button" class="ec-profile-admin-close" aria-label="Schließen">×</button></header><div class="ec-profile-admin-access-note">${esc(accessNote)}</div><div class="ec-profile-admin-body">${blocks.join('')||'<p class="ec-profile-admin-empty">Für dieses Profil stehen dir keine Admin-Werkzeuge zur Verfügung.</p>'}</div></div></div>`;
}

async function toggleFeature(targetId,feature){const {data}=await supabase.from('user_feature_locks').select('is_locked').eq('user_id',targetId).eq('feature_key',feature).maybeSingle();const next=!bool(data?.is_locked);return withPreparedAction(`${feature} ${next?'sperren':'freigeben'}`,targetId,reason=>supabase.rpc('admin_set_feature_lock',{p_target_user:targetId,p_feature_key:feature,p_is_locked:next,p_reason:reason}));}
async function showPointHistory(ctx,modal){
 if(bool(ctx.target?.is_primary_head_admin)&&ctx.viewer?.id!==ctx.target?.id)return notify('Die Punkteliste des Hauptadmins ist privat.');
 const panel=modal.querySelector('.ec-profile-admin-body');
 panel.classList.add('ec-profile-admin-point-history');
 panel.innerHTML=`<button class="ec-profile-admin-back" type="button">← Zurück</button><div class="ec-point-history-explainer"><strong>Zwei getrennte Punktesysteme</strong><span>Community-Punkte dokumentieren Community-Aktivität und Admin-Buchungen. Kaufpunkte sind das Guthaben für Marktplatz/Käufe und haben einen eigenen Verlauf.</span></div>${ctx.isHead?'<div class="ec-point-list-tabs"></div>':''}<section class="ec-profile-admin-section ec-admin-community-overview"><h3>Community-Punkte · Buchungsverlauf</h3><div class="ec-profile-point-feed" role="status">Community-Punkte werden geladen …</div></section>${ctx.isHead?'<div class="ec-profile-admin-section ec-admin-purchase-overview"></div>':''}`;
 panel.querySelector('.ec-profile-admin-back').onclick=()=>openTools(ctx.target.id);
 const feed=panel.querySelector('.ec-profile-point-feed');
 const purchases=panel.querySelector('.ec-admin-purchase-overview');
 if(purchases)wirePointListTabs(panel.querySelector('.ec-point-list-tabs'),panel.querySelector('.ec-admin-community-overview'),purchases);
 const purchaseLoad=purchases?renderPurchasePointOverview(purchases,ctx.target.id):Promise.resolve();
 try{
  const {data,error}=await supabase.rpc('profile_point_feed',{p_user_id:ctx.target.id});
  if(!feed.isConnected)return;
  if(error)throw error;
  const rows=(data?.history||[]).map(x=>`<tr><td data-label="Zeitpunkt">${esc(activityTimestamp(x.created_at))}</td><td data-label="Punkte" class="${Number(x.amount)<0?'minus':'plus'}">${Number(x.amount)>0?'+':''}${Number(x.amount)}</td><td data-label="Art">${esc(pointCategoryLabel(x.category||x.kind))}${x.actor_nickname?`<small class="ec-point-history-actor">von ${esc(x.actor_nickname)}</small>`:""}</td><td data-label="Grund">${esc(x.reason||'Kein Grund gespeichert')}</td></tr>`).join('');
  feed.innerHTML=`<p><strong>Aktueller Punktestand: ${Number(data?.score??0).toLocaleString('de-AT')}</strong></p>${pointScoreBreakdownMarkup(data)}<h4 class="ec-point-history-heading">Buchungsverlauf</h4><div class="ec-profile-admin-table-wrap"><table><thead><tr><th>Zeitpunkt</th><th>Punkte</th><th>Art</th><th>Grund</th></tr></thead><tbody>${rows||'<tr><td colspan="4">Noch keine Einträge.</td></tr>'}</tbody></table></div>`;
 }catch(error){if(feed.isConnected)feed.textContent='Punkteliste konnte nicht geladen werden: '+(error?.message||'Unbekannter Fehler');}
 await purchaseLoad;
}
async function showReports(ctx,modal){const {data,error}=await supabase.rpc('admin_profile_reports',{p_target_user:ctx.target.id});if(error)return notify(error.message);const panel=modal.querySelector('.ec-profile-admin-body');const rows=(data||[]).map(r=>`<article class="ec-profile-report-card ${r.status==='PENDING'?'pending':'resolved'}"><header><div><strong>${esc(r.reporter_name||'Mitglied')}</strong><small>${new Date(r.created_at).toLocaleString('de-AT')}</small></div><span>${r.status==='PENDING'?'OFFEN':r.status==='CONFIRMED'?'BESTÄTIGT':'UNBEGRÜNDET'}</span></header><p>${esc(r.reason||'Keine Begründung')}</p>${r.admin_note?`<div class="ec-profile-report-note"><b>Admin-Notiz:</b> ${esc(r.admin_note)}</div>`:''}${r.status==='PENDING'?`<div class="ec-profile-admin-grid"><button type="button" class="ec-profile-admin-action success" data-report-id="${r.id}" data-report-status="CONFIRMED">Meldung bestätigen</button><button type="button" class="ec-profile-admin-action" data-report-id="${r.id}" data-report-status="UNFOUNDED">Als unbegründet ablehnen</button></div>`:''}</article>`).join('');panel.innerHTML=`<section class="ec-profile-admin-section"><button class="ec-profile-admin-back" type="button">← Zurück</button><h3>Meldungen zu ${esc(targetName(ctx.target))}</h3><p>Offene Meldungen können direkt hier entschieden werden.</p><div class="ec-profile-report-list">${rows||'<p>Zu diesem Profil liegen keine Meldungen vor.</p>'}</div></section>`;panel.querySelector('.ec-profile-admin-back').onclick=()=>openTools(ctx.target.id);panel.querySelectorAll('[data-report-id]').forEach(button=>button.onclick=async()=>{const note=window.prompt(button.dataset.reportStatus==='CONFIRMED'?'Maßnahme / Begründung:':'Begründung für die Ablehnung:','');if(note===null||note.trim().length<3)return notify('Bitte eine Begründung eingeben.');const {error:resolveError}=await supabase.rpc('admin_resolve_report',{p_report_id:button.dataset.reportId,p_status:button.dataset.reportStatus,p_action_note:note.trim()});if(resolveError)return notify(resolveError.message);notify('Meldung wurde bearbeitet.');showReports(ctx,modal);});}

async function savePermissionSet(targetId,values){const rights=Object.fromEntries(PERMISSIONS.map(([key])=>[key,!!values[key]]));let result=await supabase.rpc('ec_save_complete_admin_permissions',{p_user_id:targetId,p_rights:rights});if(result.error)return result;const responsibilities=PERMISSIONS.filter(([key])=>values[key]).map(([,label])=>label);return supabase.rpc('admin_set_responsibilities',{p_target_user:targetId,p_responsibilities:responsibilities});}
async function managePermissions(ctx,modal){const {data,error}=await supabase.rpc('ec_get_complete_admin_permissions',{p_user_id:ctx.target.id});if(error)return notify(error.message);const panel=modal.querySelector('.ec-profile-admin-body');panel.innerHTML=`<section class="ec-profile-admin-section"><button class="ec-profile-admin-back" type="button">← Zurück</button><h3>Zusatzrechte für ${esc(targetName(ctx.target))}</h3><p>Neue Admins erhalten die festgelegten Standardrechte. Jede Freigabe kannst du hier ändern. Die Rollen- und Adminverwaltung bleibt dem Betreiber vorbehalten.</p><div class="ec-profile-permission-list">${PERMISSIONS.map(([key,label])=>`<label><input type="checkbox" data-permission="${key}" ${data?.[key]?'checked':''}><span>${esc(label)}</span></label>`).join('')}</div><button type="button" class="ec-profile-permissions-save">Rechte speichern</button></section>`;panel.querySelector('.ec-profile-admin-back').onclick=()=>openTools(ctx.target.id);panel.querySelector('.ec-profile-permissions-save').onclick=async()=>{const values=Object.fromEntries(PERMISSIONS.map(([key])=>[key,!!panel.querySelector(`[data-permission="${key}"]`)?.checked]));const ok=await withPreparedAction('Berechtigungen ändern',ctx.target.id,()=>savePermissionSet(ctx.target.id,values));if(ok){notify('Berechtigungen und Zuständigkeiten wurden gespeichert.');openTools(ctx.target.id);}};}

async function manageIdentity(ctx,modal){
  if(!canEditIdentity(ctx))return;
  const t=ctx.target,panel=modal.querySelector('.ec-profile-admin-body');
  panel.innerHTML=`<section class="ec-profile-admin-section"><button class="ec-profile-admin-back" type="button">← Zurück</button><h3>Mitgliedsdaten ändern</h3><p>Das Mitglied wird automatisch über jede Änderung und den angegebenen Grund informiert.</p><div class="ec-profile-permission-list"><label>Nickname<input data-id-field="nickname" value="${esc(t.nickname||'')}"></label><label>Vorname<input data-id-field="first_name" value="${esc(t.first_name||'')}"></label><label>Nachname<input data-id-field="last_name" value="${esc(t.last_name||'')}"></label><label>Geburtsdatum<input data-id-field="birth_date" type="date" value="${esc(t.birth_date||'')}"></label><label>Geschlecht<select data-id-field="gender"><option value="">Nicht angegeben</option><option value="männlich" ${t.gender==='männlich'?'selected':''}>Männlich</option><option value="weiblich" ${t.gender==='weiblich'?'selected':''}>Weiblich</option><option value="divers" ${t.gender==='divers'?'selected':''}>Divers</option></select></label><label>Änderungsgrund<textarea data-id-field="reason" minlength="10" placeholder="Warum werden diese Daten geändert?"></textarea></label></div><button type="button" class="ec-profile-permissions-save">Speichern & Mitglied informieren</button></section>`;
  panel.querySelector('.ec-profile-admin-back').onclick=()=>openTools(t.id);
  panel.querySelector('.ec-profile-permissions-save').onclick=async()=>{
    const get=n=>panel.querySelector(`[data-id-field="${n}"]`)?.value?.trim()||'';
    const nickname=get('nickname'),first=get('first_name'),last=get('last_name'),birth=get('birth_date'),gender=get('gender')||null,reason=get('reason');
    if(!nickname||!first||!last||!birth)return notify('Nickname, Vorname, Nachname und Geburtsdatum müssen ausgefüllt sein.');
    if(reason.length<10)return notify('Bitte einen nachvollziehbaren Änderungsgrund mit mindestens 10 Zeichen eingeben.');
    const prepared=await preparePrivilegedAction('Mitgliedsdaten ändern',t.id,reason);
    if(prepared?.error)return notify(prepared.error.message||'Die Änderung konnte nicht vorbereitet werden.');
    const {error}=await supabase.rpc('admin_update_member_identity',{p_user_id:t.id,p_nickname:nickname,p_first_name:first,p_last_name:last,p_birth_date:birth,p_gender:gender,p_reason:reason});
    if(error)return notify(error.message);
    notify('Mitgliedsdaten gespeichert. Das Mitglied wurde automatisch informiert.');
    return openTools(t.id);
  };
}

async function showErasureForm(ctx,modal){
  const button=modal.querySelector('[data-admin-action="erase-account"]');
  if(!button||button.disabled||!modal.isConnected)return;
  button.disabled=true;
  const panel=modal.querySelector('.ec-profile-admin-body');
  panel.innerHTML=`<section class="ec-profile-admin-section" style="grid-column:1/-1">
    <button class="ec-profile-admin-back" type="button">← Zurück</button>
    <h3>Konto unwiderruflich löschen</h3>
    <p><strong>${esc(targetName(ctx.target))}</strong></p>
    <p class="ec-erasure-status" role="status" aria-live="polite">Löschprüfung läuft …</p>
    <form class="ec-profile-erasure-form" hidden>
      <p>Kontodaten und zugeordnete aktive Daten werden unwiderruflich gelöscht. Gesetzlich aufzubewahrende Unterlagen, gemeinsame Inhalte und Sicherungskopien können gesonderte Schritte benötigen.</p>
      <label style="display:flex;align-items:flex-start;gap:8px;margin:12px 0"><input type="checkbox" class="ec-erasure-verified" style="width:20px;height:20px;flex-shrink:0">Ich habe die Identität und den privaten Löschantrag überprüft.</label>
      <label class="ec-profile-admin-region-picker">Tippe exakt: ${ERASURE_CONFIRMATION}<input class="ec-erasure-phrase" type="text" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" style="min-height:44px;padding:10px;font-size:16px;width:100%;box-sizing:border-box"></label>
      <button class="ec-profile-admin-action danger ec-erasure-submit" type="submit" disabled>Jetzt endgültig löschen</button>
    </form>
  </section>`;
  panel.scrollTop=0;
  const back=panel.querySelector('.ec-profile-admin-back'), status=panel.querySelector('.ec-erasure-status'), form=panel.querySelector('.ec-profile-erasure-form'), checkbox=form.querySelector('.ec-erasure-verified'), input=form.querySelector('.ec-erasure-phrase'), submit=form.querySelector('.ec-erasure-submit');
  let plan=null, submitting=false;
  const isCurrent=()=>modal.isConnected&&form.isConnected;
  const invoke=(name,options)=>supabase.functions.invoke(name,options);
  const refresh=()=>{submit.disabled=submitting||!validErasurePlan(plan)||!checkbox.checked||input.value!==ERASURE_CONFIRMATION;};
  back.onclick=()=>{if(!submitting)void openTools(ctx.target.id);};
  checkbox.addEventListener('change',refresh);input.addEventListener('input',refresh);
  form.onsubmit=async event=>{
    event.preventDefault();
    if(submitting||submit.disabled||!isCurrent())return;
    submitting=true;refresh();checkbox.disabled=true;input.disabled=true;back.disabled=true;
    status.textContent='Kontolöschung läuft … Bitte nicht schließen.';
    try{
      await commitProfileErasure(ctx,{invoke,plan,verified:checkbox.checked,confirmation:input.value,isCurrent});
      if(!isCurrent())return;
      form.hidden=true;status.textContent='Konto und zugeordnete aktive Daten wurden gelöscht.';
      back.textContent='Mitgliederliste aktualisieren';back.disabled=false;back.onclick=()=>location.reload();
    }catch(error){
      if(!isCurrent())return;
      status.textContent=error?.message||'Keine vollständige Löschung bestätigt.';
      plan=null;form.hidden=true;back.disabled=false;
      back.textContent='← Zurück und erneut prüfen';back.onclick=()=>void openTools(ctx.target.id);
    }finally{submitting=false;}
  };
  try{
    plan=await previewProfileErasure(ctx,invoke);
    if(!isCurrent())return;
    if(!validErasurePlan(plan)){
      status.textContent='Löschung nicht freigegeben. '+(Array.isArray(plan?.blockers)?plan.blockers.join(' '):'Prüfung fehlgeschlagen.');
      return;
    }
    status.textContent='Löschung freigegeben. Zugeordnete Dateien: '+plan.fileCount;
    form.hidden=false;refresh();
  }catch(error){
    if(isCurrent())status.textContent=error?.message||'Löschprüfung fehlgeschlagen.';
  }
}

async function handleAction(ctx,action,modal){
  if(action==='erase-account'&&canEraseProfile(ctx))return showErasureForm(ctx,modal);
  if(action==='identity-edit'&&canEditIdentity(ctx))return manageIdentity(ctx,modal);
  if(action.startsWith('role:')&&ctx.isHead){const next=action.split(':')[1];const label=next==='MEMBER'?'Rolle entfernen':`Rolle auf ${roleLabel(next)} ändern`;let result;if(next==='HEAD_ADMIN'){result=await supabase.rpc('head_admin_set_role',{target_user:ctx.target.id,new_role:next});}else{const ok=await withPreparedAction(label,ctx.target.id,()=>supabase.rpc('admin_set_role',{target_user:ctx.target.id,new_role:next}));if(!ok)return;result={error:null};}if(result?.error)return notify(result.error.message||'Rollenänderung konnte nicht durchgeführt werden.');notify('Rolle wurde aktualisiert.');location.reload();return;}
  if(action==='permissions'&&ctx.isHead)return managePermissions(ctx,modal);
  if(action.startsWith('regional-profile-rights:')&&ctx.isHead)return renderRegionalRightsEditor(ctx,modal,action.split(':')[1],()=>openTools(ctx.target.id));
  if(action==='forum-moderator'&&ctx.isHead){const enabled=!bool(ctx.target.forum_moderator);const ok=await withPreparedAction(`Forum-Moderation ${enabled?'vergeben':'entfernen'}`,ctx.target.id,()=>supabase.rpc('admin_set_forum_moderator',{p_target_user:ctx.target.id,p_enabled:enabled}));if(ok){notify('Forum-Moderationsrolle wurde aktualisiert.');openTools(ctx.target.id);}return;}
  if(action==='group-moderator'&&ctx.isHead){const current=bool(ctx.targetPermissions?.manage_groups)||(ctx.target.admin_responsibilities||[]).some(x=>/gruppen verwalten/i.test(String(x)));const enabled=!current;if(enabled&&role(ctx.target.role)!=='SUPPORTER'){const roleOk=await withPreparedAction('Community Plus-Rolle für Gruppenmoderation vergeben',ctx.target.id,()=>supabase.rpc('admin_set_role',{target_user:ctx.target.id,new_role:'SUPPORTER'}));if(!roleOk)return;}const {data,error}=await supabase.rpc('admin_get_permissions',{target_user:ctx.target.id});if(error)return notify(error.message);const ok=await withPreparedAction(`Gruppenmoderation ${enabled?'vergeben':'entfernen'}`,ctx.target.id,()=>savePermissionSet(ctx.target.id,{...(data||{}),manage_groups:enabled}));if(ok){notify(enabled?'Gruppenmoderation wurde vergeben.':'Gruppenmoderation wurde entfernt.');openTools(ctx.target.id);}return;}
  if((action==='regional-admin'||action==='regional-moderator')&&ctx.isHead){const slug=modal.querySelector('.ec-admin-region-select')?.value,region=ctx.regions.find(r=>r.slug===slug);if(!region)return notify('Bitte eine Region auswählen.');if(action==='regional-admin'){const enabled=!ctx.targetRegionalAdmins.some(x=>x.region_id===region.id);const ok=await withPreparedAction(`Regionaladmin ${enabled?'vergeben':'entfernen'} – ${region.name}`,ctx.target.id,()=>supabase.rpc('head_admin_set_regional_admin',{p_target:ctx.target.id,p_region:region.id,p_active:enabled,p_permissions:[]}));if(ok){notify(enabled?`Regional Admin für ${region.name} wurde vergeben.`:`Regional Admin für ${region.name} wurde entfernt.`);openTools(ctx.target.id);}}else{const enabled=!(ctx.targetRegionalMods||[]).some(x=>x.active!==false&&x.region_id===region.id);const permissions=enabled?['FORUM','GROUPS','EVENTS','NEWS','HOMEPAGE','MEMBERS','BUSINESSES','ANNOUNCEMENTS']:[];const ok=await withPreparedAction(`Regionale Moderation ${enabled?'vergeben':'entfernen'} – ${region.name}`,ctx.target.id,()=>supabase.rpc('ec_set_regional_moderator',{p_target:ctx.target.id,p_region_slug:region.slug,p_permissions:permissions,p_enabled:enabled}));if(ok){notify('Regionale Moderationsrolle wurde aktualisiert.');openTools(ctx.target.id);}}return;}
  if(action==='home-region'&&ctx.isHead){
    const slug=modal.querySelector('.ec-home-region-select')?.value;
    const region=ctx.regions.find(r=>r.slug===slug);
    if(!region)return notify('Bitte eine Region auswählen.');
    if(region.id===ctx.target.home_region_id)return notify(`${targetName(ctx.target)} ist bereits ${region.name} zugeordnet.`);
    const ok=await withPreparedAction(`Heimatregion auf ${region.name} ändern`,ctx.target.id,()=>supabase.rpc('ec_head_set_home_region',{p_target:ctx.target.id,p_region_slug:region.slug}));
    if(ok){
      notify(`Heimatregion wurde auf ${region.name} geändert.`);
      openTools(ctx.target.id);
    }
    return;
  }
  if(action==='photographer-global'&&canManagePhotographers(ctx)){
    const enabled=!ctx.photographerAssignments.some(x=>x.scope==='GLOBAL');
    const {error}=await supabase.rpc('set_community_photographer_assignment',{p_target_user:ctx.target.id,p_scope:'GLOBAL',p_region_id:null,p_enabled:enabled});
    if(error)return notify(error.message);
    notify(enabled?'Community-Fotograf wurde global freigeschaltet.':'Globale Community-Fotografenfreigabe wurde entfernt.');
    return openTools(ctx.target.id);
  }
  if(action==='photographer-regional'&&canManagePhotographers(ctx)){
    const slug=modal.querySelector('.ec-photographer-region-select')?.value;
    const region=ctx.regions.find(r=>r.slug===slug);
    if(!region)return notify('Bitte eine Region auswählen.');
    const enabled=!ctx.photographerAssignments.some(x=>x.scope==='REGIONAL'&&x.region_id===region.id);
    const {error}=await supabase.rpc('set_community_photographer_assignment',{p_target_user:ctx.target.id,p_scope:'REGIONAL',p_region_id:region.id,p_enabled:enabled});
    if(error)return notify(error.message);
    notify(enabled?`Community-Fotograf wurde für ${region.name} freigeschaltet.`:`Fotografenfreigabe für ${region.name} wurde entfernt.`);
    return openTools(ctx.target.id);
  }
  if(action==='photographer-manager-right'&&ctx.isHead&&role(ctx.target.role)==='ADMIN'){
    const enabled=!ctx.targetCanManagePhotographers;
    const {error}=await supabase.rpc('head_admin_set_photographer_manager',{p_target_user:ctx.target.id,p_enabled:enabled});
    if(error)return notify(error.message);
    notify(enabled?'Der Global Admin darf jetzt Community-Fotografen verwalten.':'Das Zusatzrecht zur Fotografenverwaltung wurde entfernt.');
    return openTools(ctx.target.id);
  }
  if(action==='warn-name'&&canWarn(ctx)){
    const warning='Offizielle Verwarnung – Vor- und Nachname: Uns liegen Hinweise vor, dass dein angegebener Vor- oder Nachname möglicherweise nicht korrekt ist. Bei Ennstal Connect MÜSSEN Vor- und Nachnamen vollständig und wahrheitsgemäß angegeben werden. Bitte korrigiere deine Angaben zeitnah in deinem Profil und übermittle deinen richtigen Vor- und Nachnamen. Sollten die Angaben trotz dieser Aufforderung weiterhin nicht korrekt sein, kann nach einer erneuten Prüfung eine Sperre deines Accounts erfolgen. Bei einem Missverständnis kontaktiere bitte die Administration.';
    if(!window.confirm(`Namensverwarnung an ${targetName(ctx.target)} senden?`))return;
    const {error}=await supabase.rpc('admin_warn_user',{target_user:ctx.target.id,warning_text:warning});
    return notify(error?error.message:'Namensverwarnung wurde gesendet.');
  }
  if(action==='warn'&&canWarn(ctx)){const text=window.prompt(`Verwarnung für ${targetName(ctx.target)}:`,'Bitte beachte die Community-Regeln.');if(text===null||text.trim().length<10)return notify('Bitte einen Verwarnungstext mit mindestens 10 Zeichen eingeben.');const {error}=await supabase.rpc('admin_warn_user',{target_user:ctx.target.id,warning_text:text.trim()});return notify(error?error.message:'Verwarnung wurde gesendet.');}
  if(action==='suspend'&&canSuspend(ctx)){const next=ctx.target.account_status==='SUSPENDED'?'ACTIVE':'SUSPENDED';const ok=await withPreparedAction(next==='SUSPENDED'?'Profil/Konto sperren':'Profil/Konto freischalten',ctx.target.id,reason=>supabase.rpc('admin_set_account_status',{target_user:ctx.target.id,new_status:next,p_reason:reason}));if(ok){notify(next==='SUSPENDED'?'Profil wurde gesperrt.':'Profil wurde freigeschaltet. Belegte Sperrabzüge werden automatisch zurückgebucht.');openTools(ctx.target.id);}return;}
  if(action.startsWith('feature:')){const feature=action.split(':')[1],allowed=feature==='FORUM_POSTING'?canForumLock(ctx):feature==='MESSAGING'?canMessageLock(ctx):canFriendLock(ctx);if(!allowed)return;const ok=await toggleFeature(ctx.target.id,feature);if(ok){notify('Funktionsstatus wurde aktualisiert.');openTools(ctx.target.id);}return;}
  if(action==='reports'&&canReports(ctx))return showReports(ctx,modal);
  if(action==='photo-request'&&canGlobal(ctx,'request_profile_photo')){if(!window.confirm('Offizielle Profilfoto-Empfehlung senden?'))return;const {error}=await supabase.rpc('admin_request_profile_photo',{p_target_user:ctx.target.id});return notify(error?error.message:'Profilfoto-Empfehlung wurde gesendet.');}
  if(action==='verification-request'&&canVerificationRequest(ctx)){const reason=window.prompt(`Warum soll ${targetName(ctx.target)} sein Profil verifizieren?`,'Bitte bestätige zur Sicherheit die Echtheit deines Profils.');if(reason===null||reason.trim().length<3)return;const days=Number(window.prompt('Frist in Tagen (1 bis 30):','7'));if(!Number.isInteger(days)||days<1||days>30)return notify('Bitte eine Frist zwischen 1 und 30 Tagen eingeben.');const {error}=await supabase.rpc('admin_require_profile_verification',{p_target_user:ctx.target.id,p_reason:reason.trim(),p_due_days:days});return notify(error?error.message:'Verifizierung wurde angefordert.');}
  if(action==='points'&&canPoints(ctx)){const amount=Number(window.prompt('Punkteänderung: positive Zahl für Pluspunkte, negative Zahl für Minuspunkte:',''));if(!Number.isInteger(amount)||amount===0)return notify('Bitte eine ganze Zahl ungleich 0 eingeben.');if(!ctx.isHead&&!canGlobal(ctx,'manage_points')&&!canGlobal(ctx,amount>0?'award_points':'deduct_points'))return notify('Dieses Punkterecht wurde nicht freigegeben.');const actionLabel=amount>0?'Pluspunkte vergeben':'Minuspunkte vergeben';let reason='';if(ctx.isHead){const entered=window.prompt(`Begründung für „${actionLabel}“ (optional):`,'');if(entered===null)return;reason=entered.trim();if(reason.length>500)return notify('Die Begründung darf maximal 500 Zeichen lang sein.');}else{reason=await askReason(actionLabel);if(!reason)return;}const prepared=await preparePrivilegedAction(actionLabel,ctx.target.id,reason);if(prepared?.error)return notify(prepared.error.message);const {error}=await supabase.rpc('award_member_points',{target_user:ctx.target.id,point_delta:amount,reason_text:reason,category_text:'ADMIN_ADJUSTMENT',notify_member:true});if(error)return notify(error.message);notify(reason?'Punkte wurden mit Begründung aktualisiert.':'Punkte wurden aktualisiert.');return openTools(ctx.target.id);}
  if(action==='point-history'&&canPointHistory(ctx))return showPointHistory(ctx,modal);
  if(action==='verify'&&canVerify(ctx)){const enabled=!bool(ctx.target.is_verified);const ok=await withPreparedAction(`Profilverifizierung ${enabled?'vergeben':'entfernen'}`,ctx.target.id,()=>supabase.rpc('admin_set_profile_verification',{p_user_id:ctx.target.id,p_verified:enabled}));if(ok){notify('Verifizierung wurde aktualisiert.');openTools(ctx.target.id);}return;}
  if(action==='cancel-friend-requests'&&canGlobal(ctx,'manage_friend_requests')){if(!window.confirm('Alle offenen ausgehenden Anfragen dieses Mitglieds zurückziehen? Bestätigte Freundschaften bleiben erhalten.'))return;const ok=await withPreparedAction('Offene Freundschaftsanfragen zurückziehen',ctx.target.id,reason=>supabase.rpc('ec_admin_cancel_pending_friend_requests',{p_target:ctx.target.id,p_reason:reason}));if(ok){notify('Offene Anfragen wurden moderiert.');openTools(ctx.target.id);}return;}
  if(action==='direct-message-policy'&&canGlobal(ctx,'manage_messages')){
    const {data,error}=await supabase.rpc('head_admin_get_direct_message_policy',{p_target_user:ctx.target.id});
    if(error)return notify(error.message);
    const policy=Array.isArray(data)?data[0]:data;
    const disabled=bool(policy?.disabled);
    if(disabled){
      if(!window.confirm(`Direktnachrichten für ${targetName(ctx.target)} wieder aktivieren?`))return;
      const {error:updateError}=await supabase.rpc('head_admin_set_direct_message_policy',{p_target_user:ctx.target.id,p_disabled:false,p_auto_reply:policy?.auto_reply||null});
      if(updateError)return notify(updateError.message);
      notify('Direktnachrichten wurden wieder aktiviert.');
      return openTools(ctx.target.id);
    }
    const fallback='Hallo! 👋 Dieser Account wird nicht für Direktnachrichten verwendet. Bitte nutze den vorgesehenen Support- bzw. Kontaktbereich in der Ennstal Connect Community.';
    const reply=window.prompt(`Automatische Antwort für ${targetName(ctx.target)}:`,policy?.auto_reply||fallback);
    if(reply===null)return;
    const clean=reply.trim();
    if(clean.length<10)return notify('Die automatische Antwort muss mindestens 10 Zeichen lang sein.');
    const {error:updateError}=await supabase.rpc('head_admin_set_direct_message_policy',{p_target_user:ctx.target.id,p_disabled:true,p_auto_reply:clean});
    if(updateError)return notify(updateError.message);
    notify('Direktnachrichten wurden deaktiviert und die automatische Antwort aktiviert.');
    return openTools(ctx.target.id);
  }
  if(action==='test-account'&&ctx.isHead){const enabled=!bool(ctx.target.is_test_account);const ok=await withPreparedAction(`Testkonto ${enabled?'aktivieren':'deaktivieren'}`,ctx.target.id,()=>supabase.rpc('admin_set_test_account',{p_user_id:ctx.target.id,p_is_test:enabled}));if(ok){notify('Testkonto-Status wurde aktualisiert.');openTools(ctx.target.id);}return;}
  if(action==='business'&&ctx.isHead){const enabled=ctx.target.account_badge!=='BUSINESS';let company=null;if(enabled){company=window.prompt('Firmen- oder Vereinsname:','');if(company===null||company.trim().length<2)return;}const ok=await withPreparedAction(`Unternehmenskonto ${enabled?'vergeben':'entfernen'}`,ctx.target.id,()=>supabase.rpc('admin_set_business_account',{p_user_id:ctx.target.id,p_enabled:enabled,p_company_name:company?.trim()||null,p_company_description:null}));if(ok){notify('Unternehmenskonto wurde aktualisiert.');openTools(ctx.target.id);}return;}
  if(action.startsWith('media:')&&canGlobal(ctx,'manage_media')){const field=action.split(':')[1],labels={avatar_url:'Profilbild',profile_background:'Hintergrundfoto',bio_image_url:'Über-mich-Bild'},label=labels[field]||'Profilmedium';const ok=await withPreparedAction(`${label} bei Regelverstoß entfernen`,ctx.target.id,()=>supabase.rpc('admin_remove_profile_media',{p_user_id:ctx.target.id,p_field:field}));if(ok){notify(`${label} wurde entfernt.`);openTools(ctx.target.id);}}
}

async function openTools(targetId,rightsRegionId=null){if(busy)return;busy=true;try{document.querySelector('.ec-profile-admin-overlay')?.remove();const ctx=await loadContext(targetId);if(!ctx)return notify('Für dieses Profil stehen dir keine Admin Tools zur Verfügung.');document.body.insertAdjacentHTML('beforeend',buildModal(ctx));const modal=document.querySelector('.ec-profile-admin-overlay');modal.querySelector('.ec-profile-admin-close').onclick=()=>modal.remove();modal.onclick=e=>{if(e.target===modal)modal.remove();};if(ctx.regionalProfileContext)return renderRegionalProfileTools(ctx,modal,()=>openTools(ctx.target.id));if(rightsRegionId&&ctx.isHead&&ctx.targetRegionalAdmins.some(a=>a.region_id===rightsRegionId))return await renderRegionalRightsEditor(ctx,modal,rightsRegionId,()=>openTools(ctx.target.id));modal.querySelectorAll('[data-admin-action]').forEach(button=>button.onclick=()=>handleAction(ctx,button.dataset.adminAction,modal));}finally{busy=false;}}

async function openPointHistoryDirect(targetId){
  if(busy)return;
  busy=true;
  try{
    document.querySelector('.ec-profile-admin-overlay')?.remove();
    const ctx=await loadContext(targetId);
    if(!ctx||(!canPointHistory(ctx)&&!ctx.regionalProfileContext?.permissions?.includes('view_point_history')))return notify('Für dieses Profil steht dir keine Punkteliste zur Verfügung.');
    document.body.insertAdjacentHTML('beforeend',buildModal(ctx));
    const modal=document.querySelector('.ec-profile-admin-overlay');
    modal.querySelector('.ec-profile-admin-close').onclick=()=>modal.remove();
    modal.onclick=e=>{if(e.target===modal)modal.remove();};
    if(ctx.regionalProfileContext){renderRegionalProfileTools(ctx,modal,()=>openTools(ctx.target.id));modal.querySelector('[data-regional-action="point_history"]')?.click();return;}
    await showPointHistory(ctx,modal);
  }finally{busy=false;}
}

window.ecOpenUnifiedProfileAdminTools=openTools;
window.ecOpenUnifiedProfilePointHistory=openPointHistoryDirect;
