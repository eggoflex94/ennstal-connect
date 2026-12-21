import React,{useMemo,useState} from "react";
import { ShieldCheck, ShieldAlert, Users, Coins, Gavel, Activity, ChevronDown, Search, RefreshCw, CalendarDays, Trash2 } from "lucide-react";
import {isOperatorProfile,operatorStarSrc} from "./operator-identity.js";
import {presentEntry,CATEGORIES,roleText,statusText,dateKey,dateTitle,timeTitle} from "./admin-log-presentation.js";
import "./admin-logbook-v2.css";

const categories=Object.entries(CATEGORIES);
const categoryIcons={ROLES:Users,POINTS:Coins,MODERATION:Gavel,SECURITY:ShieldCheck,OTHER:Activity};
const memberName=(member)=>member?.nickname||[member?.first_name,member?.last_name].filter(Boolean).join(" ")||"Mitglied";
function Person({member,recordedRole,missing="Nicht mehr verfügbares Mitglied"}){
 const role=recordedRole||member?.role;
 const star=member&&isOperatorProfile(member)?operatorStarSrc:role==="HEAD_ADMIN"||role==="ADMIN"||role==="REGIONAL_ADMIN"?"/role-star-admin.svg":role==="SUPPORTER"?"/supporter-star.svg":role==="MUNICIPALITY"?"/role-star-green.svg":null;
 return <span className="ec-audit-person">{star&&<img src={star} alt="" aria-hidden="true"/>}<span className="ec-audit-name">{member?memberName(member):missing}</span>{roleText(role)&&<span className="ec-audit-role">{roleText(role)}</span>}</span>;
}
function EntryCard({item}){
 const {entry,view,actor,target}=item,d=entry.details||{};
 const Icon=view.denied?ShieldAlert:view.key==="OPERATOR_ACCOUNT_ERASURE"?Trash2:categoryIcons[view.category]||Activity;
 const actorNode=<Person member={actor} recordedRole={d.actor_role} missing={entry.actor_id?"Nicht mehr verfügbares Konto":"System"}/>;
 const targetNode=view.key==="OPERATOR_ACCOUNT_ERASURE"?<span>Gelöschtes Konto (anonymisiert)</span>:entry.target_id?<Person member={target} recordedRole={d.target_role}/>:null;
 const failed=view.key==="ACCOUNT_ERASURE_EMAIL_FAILED";
 const outcome=failed?"Fehlgeschlagen":view.key==="ACCOUNT_ERASURE_EMAIL_ACCEPTED"?"Übergeben":view.key==="ACCOUNT_ERASURE_EMAIL_QUEUED"?"Vorgemerkt":view.denied?"Abgelehnt":view.suspended?"Gesperrt":"Ausgeführt";
 return <details className={`ec-audit-entry ec-audit-${view.category.toLowerCase()} ${view.denied?"ec-audit-denied":""}`}>
  <summary className="ec-audit-summary">
   <div className="ec-audit-icon" aria-hidden="true"><Icon size={20} strokeWidth={1.8}/></div>
   <div className="ec-audit-entry-main">
    <div className="ec-audit-title-row"><h3>{view.title}</h3><span className={`ec-audit-status ${(view.denied||failed)?"ec-audit-status-bad":"ec-audit-status-ok"}`}>{outcome}</span></div>
    <div className="ec-audit-meta"><div><span className="ec-audit-meta-label">Durch</span>{actorNode}</div>{targetNode&&<div><span className="ec-audit-meta-label">Betroffen</span>{targetNode}</div>}</div>
    <div className="ec-audit-entry-foot"><span>{CATEGORIES[view.category]}</span><time dateTime={entry.created_at}>{timeTitle(entry.created_at)} Uhr</time></div>
   </div>
   <ChevronDown className="ec-audit-chevron" size={18} aria-hidden="true"/>
  </summary>
  <div className="ec-audit-expanded">
   <dl className="ec-audit-facts">
    {view.areaLabels.length>0&&<div><dt>Bereich</dt><dd>{view.areaLabels.join(", ")}</dd></div>}
    {view.fieldLabels.length>0&&<div><dt>Was wurde geändert?</dt><dd>{view.fieldLabels.join(", ")}</dd></div>}
    {(view.oldRole||view.newRole)&&<div><dt>Rollenänderung</dt><dd>{roleText(view.oldRole)||"Nicht hinterlegt"} → {roleText(view.newRole)||"Nicht hinterlegt"}</dd></div>}
    {(view.oldStatus||view.newStatus)&&<div><dt>Statusänderung</dt><dd>{statusText(view.oldStatus)||"Nicht hinterlegt"} → {statusText(view.newStatus)||"Nicht hinterlegt"}</dd></div>}
    {view.delta!==null&&<div><dt>Punkte</dt><dd>{view.delta>0?"+":""}{view.delta.toLocaleString("de-AT")}</dd></div>}
    <div><dt>{view.suspended?"Sperrgrund":"Begründung"}</dt><dd>{view.reason||"Nicht im Protokoll hinterlegt."}</dd></div>
    {d.admin_region&&<div><dt>Adminregion</dt><dd>{d.admin_region}</dd></div>}
    {d.target_region&&<div><dt>Betroffene Region</dt><dd>{d.target_region}{d.cross_region?" · Regionsübergreifend":""}</dd></div>}
    {view.error&&<div><dt>Grund der Ablehnung</dt><dd>{view.error}</dd></div>}
    {view.description&&<div><dt>Beschreibung</dt><dd>{view.description}</dd></div>}
    {view.key==="OPERATOR_ACCOUNT_ERASURE"&&<div><dt>Löschbestätigung per E-Mail</dt><dd>{d.email_status==="queued"?"Zum Versand vorgemerkt":d.email_status==="not_available"?"Keine E-Mail-Adresse verfügbar":"Nicht im Protokoll hinterlegt."}</dd></div>}
    <div><dt>Zeitpunkt</dt><dd>{dateTitle(entry.created_at)} · {timeTitle(entry.created_at)} Uhr</dd></div>
   </dl>
   <details className="ec-audit-technical"><summary>Technische Protokolldetails</summary><dl><div><dt>Aktionscode</dt><dd>{entry.action||"—"}</dd></div>{d.action_name&&<div><dt>Ursprüngliche Bezeichnung</dt><dd>{String(d.action_name)}</dd></div>}{view.areas.length>0&&<div><dt>Tabellen</dt><dd>{view.areas.join(", ")}</dd></div>}{view.fields.length>0&&<div><dt>Felder</dt><dd>{view.fields.join(", ")}</dd></div>}</dl></details>
  </div>
 </details>;
}
export default function AdminLogPage({adminLog=[],members=[],onRefresh}){
 const [filter,setFilter]=useState("IMPORTANT"),[search,setSearch]=useState(""),[sort,setSort]=useState("NEWEST"),[limit,setLimit]=useState(30),[refreshing,setRefreshing]=useState(false),[refreshError,setRefreshError]=useState("");
 const today=dateKey(new Date());
 const items=useMemo(()=>{const memberMap=new Map(members.map(m=>[m.id,m]));return adminLog.map(entry=>({entry,view:presentEntry(entry),actor:memberMap.get(entry.actor_id),target:memberMap.get(entry.target_id)}));},[adminLog,members]);
 const counts={IMPORTANT:items.filter(i=>i.view.important).length,DENIED:items.filter(i=>i.view.denied).length,TODAY:items.filter(i=>dateKey(i.entry.created_at)===today).length,ALL:items.length};
 const needle=search.trim().toLocaleLowerCase("de-AT");
 const rows=items.filter(i=>filter==="ALL"||filter==="IMPORTANT"&&i.view.important||filter==="DENIED"&&i.view.denied||filter==="TODAY"&&dateKey(i.entry.created_at)===today||i.view.category===filter).filter(i=>!needle||[i.view.title,i.view.key,i.actor&&memberName(i.actor),i.target&&memberName(i.target),i.view.reason,i.view.description,i.entry.details?.action_name,i.entry.details?.admin_region,i.entry.details?.target_region,...i.view.areaLabels,...i.view.fieldLabels].some(v=>String(v||"").toLocaleLowerCase("de-AT").includes(needle))).sort((a,b)=>sort==="OLDEST"?new Date(a.entry.created_at)-new Date(b.entry.created_at):new Date(b.entry.created_at)-new Date(a.entry.created_at));
 const groups=[];for(const item of rows.slice(0,limit)){const key=dateKey(item.entry.created_at);const last=groups[groups.length-1];if(last?.key===key)last.items.push(item);else groups.push({key,date:item.entry.created_at,items:[item]});}
 const choose=value=>{setFilter(value);setLimit(30);};
 return <section className="ec-audit-shell">
  <header className="ec-audit-header"><div><h1>Admin-Logbuch</h1><p>Verwaltungsaktionen nachvollziehen und prüfen.</p></div><button type="button" className="ec-audit-refresh" disabled={refreshing} onClick={async()=>{setRefreshing(true);setRefreshError("");try{await onRefresh?.();}catch{setRefreshError("Aktualisierung fehlgeschlagen. Bitte erneut versuchen.");}finally{setRefreshing(false);}}}><RefreshCw size={17} className={refreshing?"ec-audit-spin":""}/>{refreshing?"Lädt …":"Aktualisieren"}</button></header>
  {refreshError&&<p role="alert" className="ec-audit-empty">{refreshError}</p>}
  <div className="ec-audit-stat-grid" aria-label="Logbuch-Übersicht">{[["IMPORTANT","Wichtig",ShieldCheck],["DENIED","Abgelehnt",ShieldAlert],["TODAY","Heute",CalendarDays],["ALL","Alle Aktionen",Activity]].map(([key,label,Icon])=><button type="button" key={key} className={`ec-audit-stat ${filter===key?"ec-audit-selected":""}`} aria-pressed={filter===key} onClick={()=>choose(key)}><Icon size={18} aria-hidden="true"/><strong>{counts[key].toLocaleString("de-AT")}</strong><span>{label}</span></button>)}</div>
  <div className="ec-audit-controls">
   <div className="ec-audit-categories" aria-label="Nach Bereich filtern">{categories.map(([key,label])=><button type="button" key={key} aria-pressed={filter===key} onClick={()=>choose(filter===key?"ALL":key)}>{label}</button>)}</div>
   <div className="ec-audit-toolbar"><label className="ec-audit-search"><span>Durchsuchen</span><div><Search size={18} aria-hidden="true"/><input type="search" value={search} onChange={e=>{setSearch(e.target.value);setLimit(30);}} placeholder="Aktion, Mitglied, Admin …"/></div></label><label className="ec-audit-sort"><span>Sortieren</span><select value={sort} onChange={e=>{setSort(e.target.value);setLimit(30);}}><option value="NEWEST">Neueste zuerst</option><option value="OLDEST">Älteste zuerst</option></select></label></div>
  </div>
  <div className="ec-audit-count" role="status">{rows.length.toLocaleString("de-AT")} {rows.length===1?"Eintrag":"Einträge"} {rows.length>limit&&`· ${limit} angezeigt`}</div>
  {groups.map(group=><section className="ec-audit-day" key={group.key||"unknown"}><h2>{group.key===today?"Heute · ":""}{dateTitle(group.date)}</h2><div className="ec-audit-entries">{group.items.map(item=><EntryCard key={item.entry.id} item={item}/>)}</div></section>)}
  {!rows.length&&<div className="ec-audit-empty">Keine passenden Einträge.<button type="button" onClick={()=>{choose("ALL");setSearch("");}}>Alle Aktionen anzeigen</button></div>}
  {rows.length>limit&&<button type="button" className="ec-audit-more" onClick={()=>setLimit(n=>n+30)}>Weitere Einträge laden</button>}
 </section>;
}
