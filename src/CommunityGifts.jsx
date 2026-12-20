import React,{useEffect,useRef,useState} from "react";
import {supabase} from "./supabaseClient";
import {roleIdentity,roleStarDisplaySrc} from "./roleIdentity.js";
import {nickColorProps} from "./market-nickname-color.js";
import "./community-gifts.css";
export const GIFTS={
 "gift-rose":{name:"Rose",icon:"🌹",price:20,color:"#fff0f2"},
 "gift-clover":{name:"Kleeblatt",icon:"🍀",price:30,color:"#e9f8ed"},
 "gift-heart":{name:"Herz",icon:"❤️",price:50,color:"#fff0f6"},
 "gift-star":{name:"Glücksstern",icon:"🌟",price:100,color:"#fff6d8"},
 "gift-points":{name:"Kaufpunkte",icon:"🎁",color:"#eaf2ff"}
};
export function giftLabel(sku){return GIFTS[sku]?.name ? GIFTS[sku].name+" verschenkt":null;}
function Nick({member}){
 const role=roleIdentity(member||{});
 return <span className="ec-gift-nick">{role.icon&&<img src={roleStarDisplaySrc(role.icon)} alt={role.label} title={role.label}/>}<strong {...nickColorProps(member||{})}>{member?.nickname||"Ehemaliges Mitglied"}</strong></span>;
}
export function GiftShop({userId,balance,recipient,onSent}){
 const [selected,setSelected]=useState(recipient||null),[search,setSearch]=useState(""),[members,setMembers]=useState([]),[sku,setSku]=useState("gift-rose"),[amount,setAmount]=useState(""),[dedication,setDedication]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState(""),[notice,setNotice]=useState(""),[loading,setLoading]=useState(!recipient);
 const [localBalance,setLocalBalance]=useState(null);
 const pending=useRef(null),locked=useRef(false);
 useEffect(()=>{if(balance!=null){setLocalBalance(Number(balance));return;}let live=true;supabase.rpc("kaufpunkte_my_marketplace").then(({data,error})=>{if(live&&!error)setLocalBalance(Number(data.balance));});return()=>{live=false;};},[balance,userId]);
 useEffect(()=>{if(recipient)return;let live=true;setLoading(true);const timer=setTimeout(async()=>{const {data,error}=await supabase.rpc("ec_gift_recipients",{p_search:search});if(live){setMembers(error?[]:data||[]);setLoading(false);if(error)setError(error.message);}},180);return()=>{live=false;clearTimeout(timer);};},[search,recipient,userId]);
 const gift=GIFTS[sku],price=sku==="gift-points"?Number(amount):gift.price;
 const valid=Number.isSafeInteger(price)&&price>0&&price<=2147483647;
 async function send(){
  if(locked.current||!selected||!valid||localBalance==null||price>localBalance)return;
  if(!window.confirm(gift.name+" für "+price+" [k] an "+selected.nickname+" verschenken?"))return;
  locked.current=true;setBusy(true);setError("");setNotice("");
  const payload={p_recipient_id:selected.id,p_sku:sku,p_amount:price,p_dedication:dedication.trim()};
  const key=JSON.stringify(payload);
  if(pending.current?.key!==key)pending.current={key,id:crypto.randomUUID()};
  try{
   const {data,error}=await supabase.rpc("ec_send_member_gift",{...payload,p_request_id:pending.current.id});
   if(error)throw error;
   if(!data?.id)throw new Error("Keine Bestätigung erhalten. Bitte erneut versuchen.");
   pending.current=null;setLocalBalance(Number(data.balance));setNotice("✓ "+gift.name+" erfolgreich an "+selected.nickname+" verschenkt!");setDedication("");setAmount("");window.dispatchEvent(new CustomEvent("ec:points-updated"));onSent?.(data);
  }catch(e){setError(e.message||"Geschenk konnte nicht verschickt werden.");}
  finally{locked.current=false;setBusy(false);}
 }
 return <div className="ec-gift-shop">
  <h3>🎁 Freude verschenken</h3><p>Überrasche ein Mitglied mit einem digitalen Geschenk oder mit deinen eigenen Kaufpunkten.</p>
  {localBalance!=null&&<p><strong>Dein Guthaben: {localBalance.toLocaleString("de-AT")} [k]</strong></p>}
  {recipient?<p>Empfänger: <Nick member={recipient}/></p>:<div className="ec-gift-picker">
   <label>Empfänger suchen<input type="search" value={search} disabled={busy} placeholder="Nickname eingeben" onChange={e=>{setSearch(e.target.value);setSelected(null);setMembers([]);}}/></label>
   {selected?<p>Ausgewählt: <Nick member={selected}/> <button type="button" className="ec-gift-link" disabled={busy} onClick={()=>setSelected(null)}>Ändern</button></p>:<div className="ec-gift-recipient-list">{loading?<small>Suche läuft …</small>:members.length?members.map(m=><button type="button" key={m.id} disabled={busy} onClick={()=>setSelected(m)}><Nick member={m}/></button>):<small>Keine passenden Mitglieder gefunden.</small>}</div>}
  </div>}
  <div className="ec-gift-options" role="group" aria-label="Geschenk auswählen">{Object.entries(GIFTS).map(([id,g])=><button type="button" key={id} disabled={busy} aria-pressed={sku===id} style={{"--gift-tint":g.color}} onClick={()=>{setSku(id);setNotice("");}}><span className="ec-gift-icon" aria-hidden="true">{g.icon}</span><strong>{g.name}</strong><small>{g.price?g.price+" [k]":"Freier Betrag"}</small></button>)}</div>
  {sku==="gift-points"&&<label>Wie viele Kaufpunkte möchtest du verschenken?<input type="number" inputMode="numeric" min="1" max={localBalance??2147483647} step="1" value={amount} disabled={busy} onChange={e=>setAmount(e.target.value)} placeholder="z. B. 25"/><small>Der Betrag wird deinem Guthaben abgezogen und dem Empfänger gutgeschrieben. Nur die Beteiligten und der Betreiber sehen die Buchung.</small></label>}
  <label>Persönliche Widmung (optional)<textarea maxLength={160} rows={2} value={dedication} disabled={busy} onChange={e=>setDedication(e.target.value)} placeholder="Ein paar nette Worte …"/><small>{dedication.length}/160 · {sku==="gift-points"?"Nur im privaten Kaufpunkte-Verlauf.":"Die Widmung ist in der Geschenk-Vitrine für Mitglieder sichtbar, bis der Empfänger das Geschenk verbirgt."}</small></label>
  <button type="button" className="ec-gift-send" disabled={busy||!selected||!valid||localBalance==null||price>localBalance} onClick={()=>void send()}>{busy?"Wird verschickt …":valid?"Für "+price+" [k] verschenken":"Betrag eingeben"}</button>
  {valid&&localBalance!=null&&price>localBalance&&<small>Du hast nicht genügend Kaufpunkte.</small>}
  {error&&<p role="alert" className="ec-gift-error">{error}</p>}{notice&&<p role="status" className="ec-gift-notice">{notice}</p>}
 </div>;
}
export function GiftShowcase({member,user}){
 const [entries,setEntries]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[open,setOpen]=useState(false),[busy,setBusy]=useState(null);
 const own=user?.id===member?.id;
 async function load(){if(!member?.id||!user?.id)return;setLoading(true);const {data,error}=await supabase.rpc("ec_gift_showcase",{p_member:member.id});if(error){setError(error.message);setEntries([]);}else{setEntries(data||[]);setError("");}setLoading(false);}
 useEffect(()=>{setOpen(false);void load();},[member?.id,user?.id]);
 async function toggle(g){setBusy(g.id);const {error}=await supabase.rpc("ec_gift_visibility",{p_gift_id:g.id,p_hidden:!g.hidden});if(error)setError(error.message);else await load();setBusy(null);}
 if(!member?.id||!user?.id)return null;
 return <section className="panel ec-gift-showcase"><div className="ec-gift-heading"><h3>🎁 Geschenk-Vitrine</h3>{!own&&<button type="button" className="ec-gift-send" onClick={()=>setOpen(!open)}>{open?"Schließen":"Geschenk schicken"}</button>}</div>
 {open&&<GiftShop key={member.id} userId={user.id} recipient={member} onSent={()=>void load()}/>}
 {loading?<small>Geschenke werden geladen …</small>:error?<p role="alert" className="ec-gift-error">{error}</p>:!entries.length?<p>Noch keine sichtbaren Geschenke.</p>:<div className="ec-gift-display">{entries.map(g=><article key={g.id} style={{"--gift-tint":GIFTS[g.sku]?.color||"#f4f4f4"}}><span className="ec-gift-icon">{GIFTS[g.sku]?.icon}</span><strong>{GIFTS[g.sku]?.name}</strong><small>Von <Nick member={g.sender}/></small>{g.dedication&&<p>{g.dedication}</p>}<small>{new Date(g.created_at).toLocaleDateString("de-AT",{timeZone:"Europe/Vienna"})}</small>{own&&<button type="button" className="ec-gift-link" disabled={busy===g.id} onClick={()=>void toggle(g)}>{g.hidden?"Verborgen · Anzeigen":"Sichtbar · Verbergen"}</button>}</article>)}</div>}
 </section>;
}
export function GiftPointHistory({userId}){
 const [rows,setRows]=useState(null),[error,setError]=useState("");
 useEffect(()=>{let live=true;supabase.rpc("ec_gift_point_history",{p_member:userId}).then(({data,error})=>{if(live){if(error)setError(error.message);else setRows(data||[]);}});return()=>{live=false;};},[userId]);
 return <section className="ec-gift-history"><h3>Kaufpunkte verschenkt & erhalten</h3>{error?<p role="alert">{error}</p>:rows===null?<p>Wird geladen …</p>:!rows.length?<p>Noch keine Kaufpunkte-Geschenke.</p>:rows.map(g=><div key={g.id} className="ec-gift-history-row"><div><strong>{g.amount>0?"Erhalten von":"Verschenkt an"}</strong> <Nick member={g.member}/><small>{new Date(g.date).toLocaleString("de-AT",{timeZone:"Europe/Vienna"})}</small>{g.dedication&&<small>{g.dedication}</small>}</div><strong className={g.amount>0?"ec-gift-positive":""}>{g.amount>0?"+":""}{g.amount} [k]</strong></div>)}</section>;
}

export const GIFT_THANKS=[
 ["thanks","Vielen Dank für dein Geschenk! 😊"],
 ["happy","Du hast mir eine riesige Freude gemacht! ❤️"],
 ["sweet","Wie lieb von dir! Danke, dass du an mich gedacht hast. 🥰"],
 ["surprise","Was für eine schöne Überraschung – herzlichen Dank! 🌟"]
];
export function GiftThanks({refId,kind,onSent}){
 const [gift,setGift]=useState(null),[loading,setLoading]=useState(true),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const locked=useRef(false);
 useEffect(()=>{
  let live=true;
  const refresh=async()=>{const {data,error}=await supabase.rpc("ec_gift_notice",{p_ref:refId,p_kind:kind});if(live){setGift(data||null);setError(error?.message||"");setLoading(false);}};
  void refresh();
  window.addEventListener("ec:gift-thanked",refresh);
  return()=>{live=false;window.removeEventListener("ec:gift-thanked",refresh);};
 },[refId,kind]);
 async function thank(choice){
  if(locked.current||!gift?.can_reply||gift.thanked_at)return;
  locked.current=true;setBusy(true);setError("");
  try{
   const {data,error}=await supabase.rpc("ec_gift_thank",{p_gift_id:gift.id,p_choice:choice});
   if(error)throw error;
   if(!data?.thanked_at)throw new Error("Keine Versandbestätigung erhalten. Bitte erneut versuchen.");
   setGift(current=>({...current,...data}));window.dispatchEvent(new CustomEvent("ec:gift-thanked"));onSent?.();
  }catch(e){setError(e.message||"Dankesnachricht konnte nicht gesendet werden.");}
  finally{locked.current=false;setBusy(false);}
 }
 if(loading)return <div className="ec-gift-thanks"><small>Dankesantworten werden geladen …</small></div>;
 if(!gift)return error?<p className="ec-gift-error" role="alert">{error}</p>:null;
 return <div className="ec-gift-thanks">
  {kind==="notification"&&<div className="ec-gift-thanks-sender">Geschenk von <Nick member={gift.sender}/></div>}
  {gift.thanked_at?<div className="ec-gift-thank-sent" role="status"><strong>✓ Dein Dank wurde gesendet</strong><small>{gift.thank_text}</small></div>:gift.can_reply?<><strong>Bedanke dich direkt</strong><small>Wähle deine Antwort. Sie wird als private Nachricht verschickt.</small><div className="ec-gift-thank-options">{GIFT_THANKS.map(([id,label])=><button key={id} type="button" disabled={busy} onClick={()=>void thank(id)}>{label}</button>)}</div></>:<small>Eine private Dankesnachricht ist momentan nicht möglich.</small>}
  {error&&<p role="alert" className="ec-gift-error">{error}</p>}
 </div>;
}
