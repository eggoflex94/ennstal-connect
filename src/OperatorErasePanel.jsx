import React, { useState } from "react";
import { supabase } from "./supabaseClient";
import "./operator-erase.css";
const PHRASE = "KONTO ENDGÜLTIG LÖSCHEN";
export default function OperatorErasePanel({profile, members=[]}) {
  const [target,setTarget]=useState(""), [plan,setPlan]=useState(null), [verified,setVerified]=useState(false), [phrase,setPhrase]=useState(""), [busy,setBusy]=useState(false), [notice,setNotice]=useState(""), [removed,setRemoved]=useState([]);
  if (!profile?.is_primary_head_admin || profile?.role!=="HEAD_ADMIN") return null;
  const candidates=members.filter(m=>m.id!==profile.id && m.role!=="HEAD_ADMIN" && !removed.includes(m.id));
  const selected=candidates.find(m=>m.id===target);
  const label=m=>[m.nickname,[m.first_name,m.last_name].filter(Boolean).join(" ")].filter(Boolean).join(" · ") || m.id;
  function reset(v) {setTarget(v);setPlan(null);setVerified(false);setPhrase("");setNotice("");}
  async function run(action) {
    if (!selected || busy) return;
    if(action==="erase" && (!plan?.eligible || !verified || phrase!==PHRASE || !window.confirm("Konto von "+label(selected)+" wirklich unwiderruflich löschen?"))) return;
    setBusy(true);setNotice("");
    try {
      const {data,error}=await supabase.functions.invoke("operator-account-erasure",{body:{action,targetId:target,confirmation:phrase,verifiedRequest:verified}});
      if(error) {let message=error.message;try {const body=await error.context?.json();message=body?.error||message;}catch{} throw new Error(message);}
      if(data?.error) throw new Error(data.error);
      if(action==="preview") {setPlan(data);setVerified(false);setPhrase("");}
      else if(data?.completed===true) {setRemoved(v=>[...v,target]);reset("");setNotice("Konto und zugeordnete aktive Daten gelöscht. Aktualisiere die Seite, um die Mitgliederliste neu zu laden.");}
      else throw new Error("Keine vollständige Löschung bestätigt. Bitte erneut prüfen.");
    } catch(e) {setNotice(String(e.message||"Vorgang fehlgeschlagen."));setPlan(null);setVerified(false);setPhrase("");} finally {setBusy(false);}
  }
  return <details className="panel ec-operator-erase"><summary>Konten &amp; Daten endgültig löschen</summary><p>Nur für den Betreiber. Prüfe die Identität und den privaten Löschantrag, bevor du fortfährst. Diese Aktion ist nicht rückgängig zu machen.</p>
    <label>Mitglied auswählen<select value={target} disabled={busy} onChange={e=>reset(e.target.value)}><option value="">Bitte auswählen</option>{candidates.map(m=><option key={m.id} value={m.id}>{label(m)}</option>)}</select></label>
    <button type="button" disabled={!selected||busy} onClick={()=>run("preview")}>Löschung prüfen</button>
    {plan && <div className="ec-erase-result"><strong>{plan.eligible?"Löschung kann vorbereitet werden":"Löschung momentan gesperrt"}</strong><p>Zugeordnete Dateien: {plan.fileCount}</p>{plan.blockers?.length>0 && <ul>{plan.blockers.map((b,i)=><li key={i}>{b}</li>)}</ul>}{plan.eligible&&<><p>Login, Profil und verknüpfte aktive Daten werden entfernt. Gesetzlich aufzubewahrende Unterlagen, gemeinsame Inhalte und Sicherungskopien können gesonderte Schritte benötigen.</p><label className="ec-erase-check"><input type="checkbox" checked={verified} disabled={busy} onChange={e=>setVerified(e.target.checked)}/>Ich habe den Löschantrag und die Identität überprüft.</label><label>Zur Bestätigung: {PHRASE}<input value={phrase} disabled={busy} onChange={e=>setPhrase(e.target.value)} autoComplete="off"/></label><button className="ec-erase-danger" type="button" disabled={busy||!verified||phrase!==PHRASE} onClick={()=>run("erase")}>Unwiderruflich löschen</button></>}</div>}
    {notice&&<p role="status">{notice}</p>}
  </details>;
}
