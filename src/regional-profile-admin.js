// Scoped regional profile tools; the authoritative permission and audit are in the RPC.
import { supabase } from './supabaseClient';

export const REGIONAL_PROFILE_RIGHTS = [
  ['warn_members','Mitglieder verwarnen'],
  ['suspend_accounts','Konten sperren'],
  ['restore_accounts','Konten freischalten'],
  ['edit_member_identity','Mitgliedsdaten ändern'],
  ['request_verification','Verifizierung mit Frist anfordern'],
  ['request_profile_photo','Profilfoto anfordern'],
  ['lock_forum','Forum sperren / freigeben'],
  ['lock_messages','Nachrichten sperren / freigeben'],
  ['lock_friend_requests','Freundschaftsanfragen sperren / freigeben'],
  ['view_point_history','Community-Punkteverlauf einsehen'],
  ['manage_verifications','Profil-Verifizierungen verwalten'],
  ['manage_reports','Profilmeldungen einsehen und bearbeiten'],
  ['manage_points','Erweiterte Punkteverwaltung (Sammelrecht)'],
  ['award_points','Community-Pluspunkte vergeben'],
  ['deduct_points','Community-Punkte abziehen'],
  ['manage_media','Profilmedien moderieren'],
  ['view_personal_data','Persönliche Profildaten einsehen'],
  ['manage_community_photographers','Regionale Community-Fotografen verwalten']
];
export const REGIONAL_SESSION_RIGHTS = [
  ['view_profile_visits','Eigene Profilbesucher einsehen'],
  ['free_marketplace','Marktplatzartikel kostenlos erwerben'],
  ['account_review','Neue Accounts der eigenen Region freigeben'],
  ['manage_messages','Nachrichtenempfang und automatische Antwort verwalten'],
  ['manage_friend_requests','Offene ausgehende Freundschaftsanfragen moderieren']
];
export const REGIONAL_CONTENT_RIGHTS = [
  ['MEMBERS','Mitgliederverwaltung der eigenen Region öffnen'],
  ['NEWS','Neuigkeiten verwalten'],
  ['EVENTS','Veranstaltungen verwalten'],
  ['HOMEPAGE','Startseite verwalten'],
  ['MARKETPLACE','Regionale Marktplatzpreise verwalten'],
  ['PROPERTIES','Immobilieninserate freigeben'],
  ['GROUPS','Gruppen verwalten'],
  ['FORUM','Forum-Moderation'],
  ['BUSINESSES','Regionale Unternehmenseinträge moderieren'],
  ['ANNOUNCEMENTS','Ankündigungen verwalten']
];
const esc = v => String(v ?? '').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');
const alert = text => window.alert(text);
const button = (label, action, attrs='') => '<button type="button" class="ec-profile-admin-action" data-regional-action="'+esc(action)+'" '+attrs+'>'+esc(label)+'</button>';
const reasonFor = label => {
  const value = window.prompt('Begründung für „'+label+'“ (mindestens 10 Zeichen, maximal 1000):','');
  if (value === null) return null;
  const reason = value.trim();
  if (reason.length<10 || reason.length>1000) {alert('Bitte eine nachvollziehbare Begründung mit 10 bis 1000 Zeichen angeben.'); return null;}
  return reason;
};

export async function renderRegionalRightsEditor(ctx,modal,regionId,onBack) {
  const region = ctx.regions.find(r=>r.id===regionId);
  if (!ctx.isHead || !region || !ctx.targetRegionalAdmins.some(a=>a.region_id===regionId)) return;
  const panel=modal.querySelector('.ec-profile-admin-body');
  const {data,error}=await supabase.rpc('ec_manage_regional_admin_rights',{p_target:ctx.target.id,p_region:regionId,p_profile_rights:null,p_content_rights:null});
  if (error) return alert(error.message);
  if (!panel.isConnected) return;
  const current=new Set([...(data?.profile||[]),...(data?.content||[])]);
  const checks=rights=>'<div class="ec-profile-permission-list">'+rights.map(([key,label])=>'<label><input type="checkbox" data-right="'+esc(key)+'" '+(current.has(key)?'checked':'')+'><span>'+esc(label)+'</span></label>').join('')+'</div>';
  panel.innerHTML='<section class="ec-profile-admin-section"><button type="button" class="ec-profile-admin-back">← Zurück</button><h3>Einzelrechte · '+esc(region.name)+'</h3><p>Nur einzeln freigegebene Rechte sind aktiv. Rollenvergabe, Admin-Ernennung und Betreiberfunktionen bleiben dem Betreiber vorbehalten.</p><h4>Profil-Moderation</h4>'+checks(REGIONAL_PROFILE_RIGHTS)+'<h4>Regionale Verwaltung</h4>'+checks(REGIONAL_CONTENT_RIGHTS)+'<h4>Weitere Rechte</h4>'+checks(REGIONAL_SESSION_RIGHTS)+'<button type="button" class="ec-profile-permissions-save">Rechte speichern</button></section>';
  panel.querySelector('.ec-profile-admin-back').onclick=onBack;
  const save=panel.querySelector('.ec-profile-permissions-save');
  save.onclick=async()=>{
    save.disabled=true;
    try {
      const permissions=[...panel.querySelectorAll('[data-right]:checked')].map(node=>node.dataset.right);
      const contentKeys=new Set(REGIONAL_CONTENT_RIGHTS.map(([key])=>key));
      const result=await supabase.rpc('ec_manage_regional_admin_rights',{p_target:ctx.target.id,p_region:regionId,p_profile_rights:permissions.filter(k=>!contentKeys.has(k)),p_content_rights:permissions.filter(k=>contentKeys.has(k))});
      if(result.error) return alert(result.error.message);
      const check=await supabase.rpc('ec_manage_regional_admin_rights',{p_target:ctx.target.id,p_region:regionId,p_profile_rights:null,p_content_rights:null});
      if(check.error)throw check.error;
      const saved=new Set([...(check.data?.profile||[]),...(check.data?.content||[])]);
      if(saved.size!==permissions.length||permissions.some(k=>!saved.has(k)))throw new Error('Die gespeicherten Rechte stimmen nicht mit der Auswahl überein. Bitte erneut prüfen.');
      alert(`Regionale Einzelrechte für ${region.name} gespeichert (${saved.size} Rechte).`);
      onBack();
    } catch(error){alert(error.message||'Die Rechte konnten nicht bestätigt werden.');} finally {save.disabled=false;}
  };
}

export async function runRegionalProfileAction(targetId,action,reason,args={}) {
  return supabase.rpc('ec_run_regional_profile_action',{p_target:targetId,p_action:action,p_reason:reason,p_args:args});
}

export function renderRegionalProfileTools(ctx,modal,onBack) {
  const regional=ctx.regionalProfileContext;
  const panel=modal.querySelector('.ec-profile-admin-body');
  const allowed=new Set(regional.permissions||[]);
  const target=ctx.target;
  const note=modal.querySelector('.ec-profile-admin-access-note');
  note.textContent='Regional Admin · '+regional.region_name+(regional.cross_region?' | Profil aus '+regional.target_region_name:'')+' | Nur ausdrücklich freigegebene Profilrechte.';
  const items=[];
  const add=(permission,label,action,attrs='')=>{if(allowed.has(permission))items.push(button(label,action,attrs));};
  add('warn_members','Verwarnung senden','warn');
  if(target.account_status==='SUSPENDED')add('restore_accounts','Konto freischalten','restore');else if(target.account_status==='ACTIVE')add('suspend_accounts','Konto sperren','suspend');
  add('edit_member_identity','Mitgliedsdaten ändern','identity');
  if(!target.is_verified)add('request_verification','Verifizierung anfordern','request_verification');
  if(!target.avatar_url)add('request_profile_photo','Profilfoto anfordern','request_photo');
  for(const [permission,label,action] of [['lock_forum','Forum','forum_lock'],['lock_messages','Nachrichten','message_lock'],['lock_friend_requests','Freundschaftsanfragen','friend_lock']]){
    add(permission,label+' sperren',action,'data-locked="true"');add(permission,label+' freigeben',action,'data-locked="false"');
  }
  add('manage_messages','Nachrichtenempfang deaktivieren','message_policy','data-disabled="true"');
  add('manage_messages','Nachrichtenempfang wieder aktivieren','message_policy','data-disabled="false"');
  add('manage_friend_requests','Offene ausgehende Freundschaftsanfragen zurückziehen','cancel_friend_requests');
  add('manage_verifications',target.is_verified?'Verifizierung entfernen':'Profil verifizieren','verify');
  add('view_point_history','Community-Punkteverlauf einsehen','point_history');
  add('manage_reports','Profilmeldungen einsehen','reports');
  if(allowed.has('manage_points')||allowed.has('award_points'))items.push(button('Community-Punkte vergeben','award_points'));
  if(allowed.has('manage_points')||allowed.has('deduct_points'))items.push(button('Community-Punkte abziehen','deduct_points'));
  add('view_personal_data','Persönliche Profildaten einsehen','personal_data');
  add('manage_community_photographers','Regionale Fotografenfreigabe vergeben','photographer','data-enabled="true"');
  add('manage_community_photographers','Regionale Fotografenfreigabe entfernen','photographer','data-enabled="false"');
  for(const [field,label] of [['avatar_url','Profilbild'],['profile_background','Hintergrundfoto'],['bio_image_url','Über-mich-Bild']]) if(String(target[field]||'').startsWith('http'))add('manage_media',label+' entfernen','remove_media','data-field="'+esc(field)+'"');
  panel.innerHTML='<section class="ec-profile-admin-section"><h3>Freigegebene Profil-Moderation</h3><p>Rollenvergabe, Admin-Ernennung und Betreiberfunktionen sind ausgeschlossen.</p><div class="ec-profile-admin-grid">'+(items.join('')||'<p>Für diese Region wurden noch keine individuellen Profilrechte freigegeben.</p>')+'</div></section>';
  let busy=false;
  async function perform(action,label,args,reason) {
    if(busy)return null;
    const why=reason??reasonFor(label);
    if(!why)return null;
    busy=true;
    try{const result=await runRegionalProfileAction(target.id,action,why,args);
      if(result.error){alert(result.error.message);return null;}
      return {data:result.data};
    }finally{busy=false;}
  }
  function showHistory(data){
    const rows=(data?.history||[]).map(r=>'<tr><td>'+esc(new Date(r.created_at).toLocaleString('de-AT'))+'</td><td>'+esc(r.amount)+'</td><td>'+esc(r.category||r.kind)+'</td><td>'+esc(r.reason||'–')+'</td></tr>').join('');
    panel.innerHTML='<section class="ec-profile-admin-section"><button type="button" class="ec-profile-admin-back">← Zurück</button><h3>Community-Punkteverlauf</h3><p>Aktueller Punktestand: '+esc(Number(data?.score||0).toLocaleString('de-AT'))+'</p><div class="ec-profile-admin-table-wrap"><table><thead><tr><th>Zeitpunkt</th><th>Punkte</th><th>Art</th><th>Begründung</th></tr></thead><tbody>'+rows+'</tbody></table></div></section>';
    panel.querySelector('.ec-profile-admin-back').onclick=onBack;
  }
  function showReports(data){
    panel.innerHTML='<section class="ec-profile-admin-section"><button type="button" class="ec-profile-admin-back">← Zurück</button><h3>Profilmeldungen</h3>'+(data||[]).map(r=>'<article class="ec-profile-report-card"><header><strong>'+esc(r.reporter_name||'Mitglied')+'</strong><span>'+esc(r.status)+'</span></header><p>'+esc(r.reason)+'</p>'+(r.status==='PENDING'?button('Bestätigen','resolve_report','data-report-id="'+esc(r.id)+'" data-status="CONFIRMED"')+button('Unbegründet ablehnen','resolve_report','data-report-id="'+esc(r.id)+'" data-status="UNFOUNDED"'):'')+'</article>').join('')+((data||[]).length?'':'<p>Keine Meldungen vorhanden.</p>')+'</section>';
    panel.querySelector('.ec-profile-admin-back').onclick=onBack;
    panel.querySelectorAll('[data-regional-action="resolve_report"]').forEach(el=>el.onclick=async()=>{
      const result=await perform('resolve_report',el.textContent,{report_id:el.dataset.reportId,status:el.dataset.status});
      if(result){alert('Meldung bearbeitet.');onBack();}
    });
  }
  panel.querySelectorAll('[data-regional-action]').forEach(el=>el.onclick=async()=>{
    if(busy)return;
    const action=el.dataset.regionalAction;const label=el.textContent;let args={};
    if(action==='identity'){
      for(const [key,caption] of [['nickname','Nickname'],['first_name','Vorname'],['last_name','Nachname'],['birth_date','Geburtsdatum (JJJJ-MM-TT)'],['gender','Geschlecht']]){
        const value=window.prompt(caption,target[key]||'');if(value===null)return;args[key]=value.trim();
      }
    }
    if(action==='request_verification'){const days=window.prompt('Frist in Tagen (1–30)','7');if(days===null)return;args.days=Number(days);if(!Number.isInteger(args.days)||args.days<1||args.days>30)return alert('Ungültige Frist.');}
    if(action.endsWith('_lock'))args.locked=el.dataset.locked==='true';
    if(action==='verify')args.verified=!target.is_verified;
    if(action==='award_points'||action==='deduct_points'){const entered=window.prompt('Anzahl Community-Punkte (1–100)','');if(entered===null)return;args.amount=Number(entered);if(!Number.isInteger(args.amount)||args.amount<1||args.amount>100)return alert('Bitte 1 bis 100 Punkte eingeben.');}
    if(action==='message_policy'){args.disabled=el.dataset.disabled==='true';if(args.disabled){const reply=window.prompt('Automatische Antwort an den Absender (10–500 Zeichen)','');if(reply===null)return;args.auto_reply=reply.trim();if(args.auto_reply.length<10||args.auto_reply.length>500)return alert('Bitte 10 bis 500 Zeichen eingeben.');}}
    if(action==='photographer')args.enabled=el.dataset.enabled==='true';
    if(action==='remove_media')args.field=el.dataset.field;
    if(['suspend','restore','verify','forum_lock','message_lock','friend_lock','remove_media','photographer','award_points','deduct_points','message_policy','cancel_friend_requests'].includes(action)&&!window.confirm(label+' bei '+(target.nickname||'diesem Mitglied')+'?'))return;
    const result=await perform(action,label,args);
    if(!result)return;
    if(action==='point_history')return showHistory(result.data);
    if(action==='reports')return showReports(result.data);
    if(action==='personal_data'){const data=result.data||{};panel.innerHTML='<section class="ec-profile-admin-section"><button type="button" class="ec-profile-admin-back">← Zurück</button><h3>Persönliche Profildaten</h3>'+[['nickname','Nickname'],['first_name','Vorname'],['last_name','Nachname'],['birth_date','Geburtsdatum'],['gender','Geschlecht']].map(([key,label])=>'<p><strong>'+esc(label)+':</strong> '+esc(data[key]||'–')+'</p>').join('')+'</section>';panel.querySelector('.ec-profile-admin-back').onclick=onBack;return;}
    if(action==='cancel_friend_requests')alert(`${result.data?.count||0} offene Anfragen zurückgezogen.`);else alert('Adminaktion erfolgreich.');
    onBack();
  });
}
