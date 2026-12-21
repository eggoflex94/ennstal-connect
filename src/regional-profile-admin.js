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
  ['manage_reports','Profilmeldungen einsehen und bearbeiten']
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
  const {data,error}=await supabase.rpc('ec_manage_regional_profile_rights',{p_target:ctx.target.id,p_region:regionId,p_permissions:null});
  if (error) return alert(error.message);
  if (!panel.isConnected) return;
  const current=new Set(data||[]);
  panel.innerHTML='<section class="ec-profile-admin-section"><button type="button" class="ec-profile-admin-back">← Zurück</button><h3>Profilrechte · '+esc(region.name)+'</h3><p>Nur einzeln freigegebene Rechte sind aktiv. In dieser Community darf der Regional Admin auch andere Mitgliederprofile moderieren. Jeder regionsübergreifende Eingriff wird dir privat gemeldet und protokolliert.</p><div class="ec-profile-permission-list">'+REGIONAL_PROFILE_RIGHTS.map(([key,label])=>'<label><input type="checkbox" data-right="'+esc(key)+'" '+(current.has(key)?'checked':'')+'><span>'+esc(label)+'</span></label>').join('')+'</div><button type="button" class="ec-profile-permissions-save">Rechte speichern</button></section>';
  panel.querySelector('.ec-profile-admin-back').onclick=onBack;
  const save=panel.querySelector('.ec-profile-permissions-save');
  save.onclick=async()=>{
    save.disabled=true;
    try {
      const permissions=[...panel.querySelectorAll('[data-right]:checked')].map(node=>node.dataset.right);
      const result=await supabase.rpc('ec_manage_regional_profile_rights',{p_target:ctx.target.id,p_region:regionId,p_permissions:permissions});
      if(result.error) return alert(result.error.message);
      alert('Regionale Profilrechte gespeichert.');
      onBack();
    } finally {save.disabled=false;}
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
  note.textContent='Regional Admin · '+regional.region_name+(regional.cross_region?' | Profil aus '+regional.target_region_name+' – jede ausgeführte Adminaktion wird dem Betreiber privat gemeldet.':' | Nur ausdrücklich freigegebene Profilrechte.');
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
  add('manage_verifications',target.is_verified?'Verifizierung entfernen':'Profil verifizieren','verify');
  add('view_point_history','Community-Punkteverlauf einsehen','point_history');
  add('manage_reports','Profilmeldungen einsehen','reports');
  panel.innerHTML='<section class="ec-profile-admin-section"><h3>Freigegebene Profil-Moderation</h3><p>Rollen, Administratoren, Betreiberfunktionen und Punktebuchungen sind ausgeschlossen.</p><div class="ec-profile-admin-grid">'+(items.join('')||'<p>Für diese Region wurden noch keine individuellen Profilrechte freigegeben.</p>')+'</div></section>';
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
    if(['suspend','restore','verify','forum_lock','message_lock','friend_lock'].includes(action)&&!window.confirm(label+' bei '+(target.nickname||'diesem Mitglied')+'?'))return;
    const result=await perform(action,label,args);
    if(!result)return;
    if(action==='point_history')return showHistory(result.data);
    if(action==='reports')return showReports(result.data);
    alert('Adminaktion erfolgreich. '+(regional.cross_region?'Der Betreiber wurde benachrichtigt.':'Die Aktion wurde protokolliert.'));
    onBack();
  });
}
