import React,{useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {supabase} from "./supabaseClient";
import "./regional-admin-actions.css";

export default function RegionalPointsAction({member,regionName,canAward,canDeduct,onChanged}){
  const [open,setOpen]=useState(false);
  const [kind,setKind]=useState(canAward?"award_points":"deduct_points");
  const [amount,setAmount]=useState("");
  const [reason,setReason]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  const [done,setDone]=useState("");
  const trigger=useRef(null);
  const focus=useRef(null);
  const previousFocus=useRef(null);
  function show(){setError("");setDone("");setAmount("");setReason("");setKind(canAward?"award_points":"deduct_points");previousFocus.current=document.activeElement;setOpen(true);}
  function close(){if(busy)return;setOpen(false);previousFocus.current?.focus();}
  useEffect(()=>{
    // Older profile enhancements can render their own points button. Route that
    // exact profile action through the same scoped dialog, never the global RPC.
    const handler=e=>{
      const button=e.target?.closest?.("button");
      const page=button?.closest?.(".member-profile-page[data-ec-scoped-regional-points='true']");
      if(!page||page.dataset.profileId!==member.id||button===trigger.current)return;
      if(!/^(?:[✚+★]\s*)?Punkte vergeben$/i.test(button.textContent.trim()))return;
      e.preventDefault();e.stopImmediatePropagation();show();
    };
    document.addEventListener("click",handler,true);
    return ()=>document.removeEventListener("click",handler,true);
  },[member.id,canAward,canDeduct]);
  useEffect(()=>{if(open)focus.current?.focus()},[open]);
  const count=Number(amount);const valid=Number.isInteger(count)&&count>=1&&count<=100&&reason.trim().length>=10&&reason.trim().length<=500&&(kind==="award_points"?canAward:canDeduct);
  async function submit(e){
    e.preventDefault();if(!valid||busy)return;
    setBusy(true);setError("");
    try{
      const {error:rpcError}=await supabase.rpc("ec_run_regional_profile_action",{p_target:member.id,p_action:kind,p_reason:reason.trim(),p_args:{amount:count}});
      if(rpcError){setError(rpcError.message||"Die Buchung ist fehlgeschlagen.");return;}
      setDone((kind==="award_points"?"+":"−")+count+" Community-Punkte wurden gebucht.");
      window.dispatchEvent(new CustomEvent("ec:points-updated",{detail:{userId:member.id}}));
      onChanged?.();
    }catch{setError("Die Aktion konnte nicht abgeschlossen werden. Bitte prüfe die Verbindung.");}
    finally{setBusy(false);}
  }
  return <><button ref={trigger} type="button" className="ec-regional-points-trigger" onClick={show}><span aria-hidden="true">★</span> {canAward&&canDeduct?"Punkte verwalten":canAward?"Punkte vergeben":"Punkte abziehen"}</button>
    {open&&createPortal(<div className="ec-regional-points-overlay" onMouseDown={e=>{if(e.target===e.currentTarget)close()}}><section className="ec-regional-points-dialog" role="dialog" aria-modal="true" aria-labelledby="ec-rp-title" onKeyDown={e=>{if(e.key==="Escape")close()}}>
      <div className="ec-rp-head"><div className="ec-rp-icon" aria-hidden="true">★</div><div><h2 id="ec-rp-title">Community-Punkte</h2><p>{member.nickname||"Mitglied"} · {regionName}</p></div><button type="button" className="ec-rp-close" onClick={close} disabled={busy} aria-label="Schließen">×</button></div>
      {done?<div className="ec-rp-success" role="status"><strong>{done}</strong><button className="ec-rp-submit" onClick={close}>Fertig</button></div>:<form onSubmit={submit}>
      <div className="ec-rp-mode" aria-label="Buchungsart">{canAward&&<button type="button" aria-pressed={kind==="award_points"} onClick={()=>setKind("award_points")} disabled={busy}>+ Vergeben</button>}{canDeduct&&<button type="button" aria-pressed={kind==="deduct_points"} onClick={()=>setKind("deduct_points")} disabled={busy}>− Abziehen</button>}</div>
      <label>Anzahl Punkte<input ref={focus} type="number" min="1" max="100" step="1" inputMode="numeric" value={amount} onChange={e=>setAmount(e.target.value)} required disabled={busy} placeholder="1–100"/></label>
      <label>Begründung<textarea value={reason} onChange={e=>setReason(e.target.value)} required minLength={10} maxLength={500} rows={3} disabled={busy} placeholder="Warum werden die Punkte gebucht?"/><small>{reason.trim().length}/500 · mindestens 10 Zeichen</small></label>
      {error&&<p className="ec-rp-error" role="alert">{error}</p>}
      <div className="ec-rp-footer"><button type="button" onClick={close} disabled={busy}>Abbrechen</button><button type="submit" className="ec-rp-submit" disabled={!valid||busy}>{busy?"Wird gebucht …":kind==="award_points"?"Punkte vergeben":"Punkte abziehen"}</button></div>
      </form>}
    </section></div>,document.body)}</>;
}
