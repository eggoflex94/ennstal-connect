import React,{useEffect,useState} from 'react';
import {supabase} from './supabaseClient';
import {operatorStarSrc} from './operator-identity.js';

export function orderTeam(rows,activeRegion) {
 const rank=row=>row.role_label==='Betreiber'?0:row.region_id===activeRegion?.id?1:row.role_label==='Admin'?2:row.role_label==='Regional Admin'?3:4;
 return [...rows].sort((a,b)=>rank(a)-rank(b)||String(a.region_name||'').localeCompare(String(b.region_name||''),'de')||String(a.nickname||'').localeCompare(String(b.nickname||''),'de'));
}
export default function CommunityTeam({activeRegion,guest=false}){
 const [rows,setRows]=useState([]),[status,setStatus]=useState('loading'),[retry,setRetry]=useState(0);
 useEffect(()=>{let alive=true;setStatus('loading');supabase.rpc('ec_public_community_team').then(({data,error})=>{if(!alive)return;if(error){setStatus('error');return;}setRows(data||[]);setStatus('ready');}).catch(()=>{if(alive)setStatus('error');});return()=>{alive=false;};},[activeRegion?.id,retry]);
 return <article className="panel ec-community-team"><div role="heading" aria-level="2" className="ec-team-heading" style={{fontWeight:750,fontSize:"1.2rem",marginBottom:8}}>Team &amp; regionale Zuständigkeiten</div><p>Deine Ansprechpartner in {activeRegion?.name||'deiner Region'} und in den anderen Community-Regionen.</p>
 {status==='loading'&&<p role="status">Team wird geladen …</p>}{status==='error'&&<p role="alert">Zuständigkeiten konnten nicht geladen werden. <button className="secondary-button" onClick={()=>setRetry(x=>x+1)}>Erneut versuchen</button></p>}
 {status==='ready'&&(!rows.length?<p>Derzeit sind keine Ansprechpartner eingetragen.</p>:<div className="ec-team-cards">{orderTeam(rows,activeRegion).map(row=>{
 const regional=row.role_label==='Regional Admin';const operator=row.role_label==='Betreiber';const star=operator?operatorStarSrc:regional||row.role_label==='Admin'?'/role-star-admin.svg?v=20261219-orange':'/supporter-star.svg?v=20261219-violet';
 return <article className="ec-team-card" key={row.user_id+':'+(row.region_id||'all')} data-in-region={row.region_id===activeRegion?.id?'true':'false'}>
 <div className="ec-team-person"><img className="ec-team-avatar" src={row.avatar_url||'/community-default-avatar-fast.svg'} alt=""/><div><strong {...(!guest?{'data-member-preview-id':row.user_id}:{})}>{row.nickname}</strong><span className="ec-team-role"><img src={star} alt=""/>{row.role_label}</span></div></div>
 <span className="ec-team-region">{row.region_name||'Keine Region zugeordnet'}</span>
 {row.responsibilities?.length?<ul>{[...new Set(row.responsibilities)].map(item=><li key={item}>{item}</li>)}</ul>:<p className="ec-team-muted">Noch keine öffentlichen Zuständigkeiten hinterlegt.</p>}
 </article>})}</div>)}
 </article>
}
