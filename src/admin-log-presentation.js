const ACTIONS={
 REGIONAL_PROFILE_CROSS_REGION:["Regionsübergreifende Profilaktion","SECURITY"],REGIONAL_PROFILE_ACTION:["Regionale Profilaktion","MODERATION"],REGIONAL_PROFILE_RIGHTS:["Regionale Profilrechte geändert","ROLES"],
 OPERATOR_ACCOUNT_ERASURE:["Mitgliedskonto endgültig gelöscht","SECURITY"],
 ACCOUNT_ERASURE_EMAIL_ACCEPTED:["Löschbestätigung an Maildienst übergeben","SECURITY"],ACCOUNT_ERASURE_EMAIL_FAILED:["Versand der Löschbestätigung fehlgeschlagen","SECURITY"],ACCOUNT_ERASURE_EMAIL_QUEUED:["Löschbestätigung zum Versand vorgemerkt","SECURITY"],
 ACCOUNT_APPROVAL_DECISION:["Konto-Freigabe bearbeitet","MODERATION"],
 ACCOUNT_EMAIL_CONFIGURED:["Konto-E-Mail-Einstellungen geändert","SECURITY"],
 NOTIFICATION_CLEANUP:["Benachrichtigungen bereinigt","OTHER"],
 SYSTEM_DIAGNOSTICS:["Systemdiagnose ausgeführt","SECURITY"],
 ROLE_ASSIGNED:["Mitgliedsrolle vergeben","ROLES"],ROLE_REMOVED:["Mitgliedsrolle entfernt","ROLES"],ROLE_CHANGED:["Mitgliedsrolle geändert","ROLES"],SET_ROLE:["Mitgliedsrolle geändert","ROLES"],
 REGIONAL_ADMIN_ENTFERNT:["Regional-Admin-Rechte entfernt","ROLES"],REGIONAL_ADMIN_ZU_SUPPORTER:["Regional Admin zu Community Plus zurückgestuft","ROLES"],GLOBAL_ADMIN_ZU_REGIONAL_ADMIN:["Global Admin zum Regional Admin zurückgestuft","ROLES"],
 POINTS_AWARDED:["Punkte vergeben","POINTS"],SYSTEM_POINTS_AWARDED:["Automatische Aktivitätspunkte vergeben","POINTS"],COMMUNITY_PHOTOGRAPHER_ASSIGNED:["Community-Fotograf-Berechtigung geändert","ROLES"],
 KONTO_GESPERRT:["Mitglied gesperrt","MODERATION"],ACCOUNT_SUSPENDED:["Mitglied gesperrt","MODERATION"],KONTO_FREIGEGEBEN:["Mitglied freigeschaltet","MODERATION"],ADMIN_DENIED:["Admin-Aktion abgelehnt","SECURITY"]
};
export const CATEGORIES={ROLES:"Rollen & Rechte",POINTS:"Punkte",MODERATION:"Moderation",SECURITY:"Sicherheit",OTHER:"Sonstiges"};
const AREAS={
 profiles:["Mitgliederprofil","MODERATION"],user_permissions:["Admin-Berechtigungen","ROLES"],admin_permissions:["Admin-Berechtigungen","ROLES"],regional_admin_assignments:["Regional-Admin-Zuweisung","ROLES"],regional_moderation_assignments:["Regionale Moderationsrechte","ROLES"],user_feature_locks:["Funktionssperre","SECURITY"],user_reports:["Mitgliedsmeldung","MODERATION"],messages:["Nachricht","MODERATION"],news:["Neuigkeit","OTHER"],community_events:["Veranstaltung","OTHER"],community_ads:["Werbefläche","OTHER"],community_groups:["Gruppe","MODERATION"],community_group_members:["Gruppenmitgliedschaft","MODERATION"],group_members:["Gruppenmitgliedschaft","MODERATION"],forum_posts:["Forumsbeitrag","MODERATION"],forum_replies:["Forumsantwort","MODERATION"],member_photos:["Mitgliederfoto","MODERATION"],member_photo_comments:["Fotokommentar","MODERATION"],homepage_sections:["Startseitenbereich","OTHER"],community_requests:["Community-Anfrage","OTHER"],community_activities:["Community-Aktivität","OTHER"],point_transactions:["Punktebuchung","POINTS"],verification_requests:["Verifizierungsanfrage","MODERATION"]
};
const FIELDS={role:"Rolle",account_status:"Kontostatus",status:"Status",account_badge:"Kontoart",is_verified:"Verifizierung",verification_required_at:"Verifizierungsanforderung",verification_due_at:"Verifizierungsfrist",verified_at:"Verifizierungszeitpunkt",avatar_url:"Profilbild",profile_background:"Titelbild",bio_image_url:"Über-mich-Bild",nickname:"Nickname",first_name:"Vorname",last_name:"Nachname",birth_date:"Geburtsdatum",gender:"Geschlecht",home_region_id:"Heimatregion",community_points:"Community-Punkte",purchase_points:"Kaufpunkte",points:"Punkte",is_read:"Lesestatus",is_suspended:"Kontosperre",suspended_at:"Sperrzeitpunkt",suspension_reason:"Sperrgrund",active:"Aktivstatus",permissions:"Berechtigungen",is_test_account:"Testkonto",last_seen:"Letzte Aktivität",last_seen_at:"Letzte Aktivität",last_active_at:"Letzte Aktivität",last_online_at:"Letzte Aktivität",online_seconds:"Onlinezeit",total_online_seconds:"Onlinezeit",is_online:"Onlinestatus"};
const ROUTINE=new Set(["last_seen","last_seen_at","last_active_at","last_online_at","online_seconds","total_online_seconds","is_online"]);
const unique=a=>[...new Set(a.filter(Boolean))];
export const roleText=v=>({HEAD_ADMIN:"Hauptadmin",ADMIN:"Global Admin",SUPPORTER:"Community Plus",MEMBER:"Mitglied",MUNICIPALITY:"Gemeinde",REGIONAL_ADMIN:"Regional Admin"})[String(v||"").toUpperCase()]||"";
export const statusText=v=>({ACTIVE:"Aktiv",SUSPENDED:"Gesperrt",PENDING:"Ausstehend",APPROVED:"Freigegeben",REJECTED:"Abgelehnt",RESOLVED:"Gelöst",OPEN:"Offen",CLOSED:"Geschlossen",DENIED:"Abgelehnt"})[String(v||"").toUpperCase()]||String(v||"");
export const fieldLabel=f=>FIELDS[f]||null;
const operationLabel=op=>({INSERT:"erstellt",UPDATE:"geändert",DELETE:"gelöscht"})[op]||"bearbeitet";
const humanName=v=>{const s=String(v||"").trim();return s&&!/^[A-Z0-9_]+$/.test(s)&&!/^Verwaltungsaktion\s*·/i.test(s)?s:"";};
export function presentEntry(entry){
 const d=entry.details||{},key=String(entry.action||"").toUpperCase();
 const changes=Array.isArray(d.changes)?d.changes:[];
 const areas=unique(changes.map(c=>String(c?.area||"").toLowerCase()));
 const fields=unique(changes.flatMap(c=>Array.isArray(c?.changed_fields)?c.changed_fields:[]).map(f=>String(f).toLowerCase()));
 const actualOps=unique(changes.map(c=>String(c?.operation||"").toUpperCase()));
 const op=actualOps.length===1?actualOps[0]:actualOps.length?"MIXED":key.endsWith("DELETE")?"DELETE":key.endsWith("INSERT")?"INSERT":"UPDATE";
 const denied=key==="ADMIN_DENIED"||String(d.outcome).toUpperCase()==="DENIED";
 const suspended=/KONTO_GESPERRT|ACCOUNT_SUSPENDED|AUTO_SUSPEND|SUSPEND_USER|USER_SUSPENDED/.test(key)||(fields.some(f=>/suspend|account_status/.test(f))&&String(d.new_status||d.status||"").toUpperCase()==="SUSPENDED");
 const routine=key==="SYSTEM_ERROR_STATUS"||areas.length===1&&areas[0]==="messages"&&fields.length===1&&fields[0]==="is_read"||areas.length===1&&areas[0]==="profiles"&&fields.length>0&&fields.every(f=>ROUTINE.has(f));
 let category=ACTIONS[key]?.[1]||"OTHER";
 if(!ACTIONS[key]){
  if(/POINT|REWARD|SCORE/.test(key)||fields.some(f=>/points|score|balance/.test(f)))category="POINTS";
  else if(/ROLE|PERMISSION|HEAD_ADMIN|ADMIN_ASSIGNED|ADMIN_REMOVED/.test(key)||areas.some(a=>AREAS[a]?.[1]==="ROLES")||fields.some(f=>["role","account_badge","is_primary_head_admin","permissions"].includes(f)))category="ROLES";
  else if(/SECURITY|SYSTEM_ERROR|DENIED|EVIDENCE|INTEGRITY|LOGIN|AUTH|LOCK|FAKE/.test(key)||areas.some(a=>AREAS[a]?.[1]==="SECURITY"))category="SECURITY";
  else if(/SUSPEND|BLOCK|REPORT|MODERAT|FORUM|MEDIA|DELETE|REMOVE|VERIFY|ACCOUNT/.test(key)||areas.some(a=>AREAS[a]?.[1]==="MODERATION"))category="MODERATION";
 }
 let title=ACTIONS[key]?.[0]||"";
 if(denied)title="Admin-Aktion abgelehnt";
 else if(suspended)title="Mitglied gesperrt";
 else if(key==="SYSTEM_ERROR_STATUS")title=d.status==="RESOLVED"?"Systemfehler als gelöst markiert":"Status eines Systemfehlers geändert";
 else if(key==="POINTS_AWARDED"&&d.category==="EVENT_REWARD")title="Eventpunkte vergeben";
 else if(key==="COMMUNITY_PHOTOGRAPHER_ASSIGNED")title=d.enabled===false?"Community-Fotograf entfernt":"Community-Fotograf freigeschaltet";
 else if(!title&&areas.length===1&&areas[0]==="messages"&&fields.includes("is_read"))title="Nachricht als gelesen markiert";
 else if(!title&&areas.includes("profiles")&&fields.includes("role"))title="Mitgliedsrolle geändert";
 else if(!title&&areas.includes("profiles")&&fields.some(f=>f.includes("verif")))title="Profil-Verifizierung geändert";
 else if(!title&&areas.includes("profiles")&&fields.some(f=>f.includes("suspend")||f==="account_status"))title="Mitgliedsstatus geändert";
 else if(!title&&areas.includes("profiles")&&fields.includes("avatar_url"))title="Profilbild geändert";
 else if(!title&&areas.includes("profiles")&&fields.some(f=>/points|score|balance/.test(f)))title="Punktestand geändert";
 const named=humanName(d.action_name);
 if(!title&&named)title=named;
 if(!title&&areas.length===1&&AREAS[areas[0]])title=AREAS[areas[0]][0]+" "+operationLabel(op);
 if(!title&&areas.length>1)title="Verwaltungsänderung in mehreren Bereichen";
 if(!title)title=/DELETE/.test(key)?"Eintrag gelöscht":/INSERT/.test(key)?"Eintrag erstellt":/UPDATE/.test(key)?"Eintrag geändert":"Verwaltungsvorgang";
 const important=Boolean(denied||suspended||key==="OPERATOR_ACCOUNT_ERASURE"||key==="REGIONAL_PROFILE_ACTION"||!routine&&(["ROLES","POINTS","SECURITY"].includes(category)||category==="MODERATION"&&(/SUSPEND|BLOCK|REPORT|DELETE|REMOVE|VERIFY|ACCOUNT|FAKE|FEATURE/.test(key)||fields.some(f=>/verification|suspend|status|role|feature/.test(f)))||/BUSINESS|VERIFICATION|FEATURE|PRIVILEGED|ACCOUNT_|DELETION/.test(key)));
 let description="";
 if(key==="OPERATOR_ACCOUNT_ERASURE")description="Die Löschung des Kontos und seiner zugeordneten aktiven Daten wurde serverseitig abgeschlossen. Das betroffene Konto wird im Logbuch nicht namentlich geführt.";
 else if(named&&named!==title)description=named;
 const areaLabels=unique(areas.map(a=>AREAS[a]?.[0]));
 const fieldLabels=unique(fields.map(fieldLabel));
 return {key,title,category,important,denied,suspended,routine,description,areaLabels,fieldLabels,fields,areas,reason:String(d.reason||d.suspension_reason||d.last_point_reason||""),error:denied?String(d.error||""):"",oldRole:d.old_role||d.alte_rolle,newRole:d.new_role||d.neue_rolle,oldStatus:d.old_status,newStatus:d.new_status,delta:key==="POINTS_AWARDED"&&Number.isFinite(Number(d.delta))&&d.delta!=null?Number(d.delta):null};
}
const zone="Europe/Vienna";
export const dateKey=value=>{const d=new Date(value);if(!Number.isFinite(d.getTime()))return "";return new Intl.DateTimeFormat("sv-SE",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(d);};
export const dateTitle=value=>{const d=new Date(value);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat("de-AT",{timeZone:zone,weekday:"short",day:"numeric",month:"long",year:"numeric"}).format(d):"Unbekanntes Datum";};
export const timeTitle=value=>{const d=new Date(value);return Number.isFinite(d.getTime())?new Intl.DateTimeFormat("de-AT",{timeZone:zone,hour:"2-digit",minute:"2-digit",second:"2-digit"}).format(d):"—";};
