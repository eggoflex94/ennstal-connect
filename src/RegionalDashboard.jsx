import React,{useEffect,useRef,useState} from 'react';
import {supabase} from './supabaseClient';
import './community-upgrades.css';
const stats={
 members:['Freigegebene Mitglieder','Mitglieder','members'],new_members:['Neue Mitglieder','Letzte 30 Tage','members'],
 approvals:['Offene Account-Freigaben','Bearbeitung erforderlich','account-approvals'],
 reports:['Offene Meldungen','Zur Prüfung'],verifications:['Offene Profilprüfungen','Zur Prüfung'],
 events:['Kommende Veranstaltungen','Kalender öffnen','events'],groups:['Gruppen','Gruppen öffnen','groups'],
 properties:['Offene Immobilienangebote','Immobilien öffnen','properties'],businesses:['Aktive Unternehmenseinträge','Verwaltung','#ec-regional-business'],
};
export function visibleStats(data){return Object.entries(stats).filter(([key])=>Object.prototype.hasOwnProperty.call(data||{},key)).map(([key,[label,detail,page]])=>({key,label,detail,page,value:data[key]}));}
function openArea(page){if(page?.startsWith('#'))document.getElementById(page.slice(1))?.scrollIntoView({behavior:'smooth'});else if(page)window.dispatchEvent(new CustomEvent('ec:navigate',{detail:{page,source:'regional-dashboard'}}));}
export default function RegionalDashboard({region}){
 const [data,setData]=useState(null),[error,setError]=useState(''),[loading,setLoading]=useState(true),[busy,setBusy]=useState(false),[title,setTitle]=useState(''),[showDone,setShowDone]=useState(false);
 const mounted=useRef(false),request=useRef(0);
 async function load(){const seq=++request.current;setLoading(true);setError('');try{const result=await supabase.rpc('ec_regional_dashboard',{p_region:region.id});if(result.error)throw result.error;if(mounted.current&&seq===request.current&&result.data?.region_id===region.id)setData(result.data);}catch(e){if(mounted.current&&seq===request.current){setError(e.message||'Dashboard konnte nicht geladen werden.');setData(null);}}finally{if(mounted.current&&seq===request.current)setLoading(false);}}
 useEffect(()=>{mounted.current=true;setData(null);void load();return()=>{mounted.current=false;request.current++;};},[region.id]);
 async function save(task){if(busy||(!task&&!title.trim()))return;setBusy(true);setError('');try{const {data:row,error}=await supabase.rpc('ec_regional_task_set',{p_region:region.id,p_task_id:task?.id||null,p_title:task?null:title.trim(),p_completed:task?!task.completed:false});if(error)throw error;if(!row?.id)throw new Error('Keine Speicherbestätigung.');if(!task)setTitle('');await load();}catch(e){if(mounted.current)setError(e.message||'Aufgabe konnte nicht gespeichert werden.');}finally{if(mounted.current)setBusy(false);}}
 const cards=visibleStats(data?.stats),tasks=data?.tasks||[],open=tasks.filter(t=>!t.completed);
 return <section className="ec-regional-dashboard panel" aria-label="Regionales Admin-Dashboard"><header className="ec-upgrade-heading"><div><span className="eyebrow">DEINE REGION</span><h2>{region.name} – Dashboard</h2><p>Aktuelle Kennzahlen und deine persönlichen Aufgaben.</p></div><button type="button" className="secondary-button" disabled={loading||busy} onClick={load}>↻ Aktualisieren</button></header>
 {error&&<p role="alert" className="ec-upgrade-error">{error}</p>}{loading&&<p role="status">Dashboard wird geladen …</p>}
 {data&&<><div className="ec-dashboard-stats">{cards.map(c=><article key={c.key} className={'ec-dash-stat'+(['approvals','reports','verifications','properties'].includes(c.key)&&c.value>0?' ec-dash-pending':'')}><small>{c.label}</small><strong>{Number(c.value).toLocaleString('de-AT')}</strong>{c.page?<button type="button" onClick={()=>openArea(c.page)}>{c.detail} →</button>:<span>{c.detail}</span>}</article>)}</div>{!cards.length&&<p>Für deine freigegebenen Rechte sind derzeit keine zusätzlichen Kennzahlen verfügbar.</p>}
 <section className="ec-dashboard-tasks"><header className="ec-upgrade-heading"><div><h3>Meine Aufgaben</h3><p>{open.length} offen · {tasks.length-open.length} erledigt · Nur für dich in {region.name}</p></div><button type="button" className="secondary-button" onClick={()=>setShowDone(x=>!x)}>{showDone?'Nur offene':'Erledigte anzeigen'}</button></header><form onSubmit={e=>{e.preventDefault();void save(null);}} className="ec-task-form"><label>Neue Aufgabe<input value={title} onChange={e=>setTitle(e.target.value)} maxLength={160} placeholder="z. B. Veranstaltung prüfen" required/></label><button className="primary-button" disabled={busy||!title.trim()} type="submit">Hinzufügen</button></form>
 <div className="ec-task-list">{(showDone?tasks:open).map(t=><label key={t.id} className={t.completed?'ec-task-done':''}><input type="checkbox" checked={t.completed} disabled={busy} onChange={()=>save(t)}/><span>{t.title}</span><small>{t.completed?'Erledigt':'Offen'}</small></label>)}</div>{!(showDone?tasks:open).length&&<p>Keine {showDone?'':'offenen '}Aufgaben.</p>}</section></>}
 </section>;
}
