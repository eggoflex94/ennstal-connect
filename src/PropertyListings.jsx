import React,{useEffect,useMemo,useState} from "react";
import {prepareImageUpload} from "./prepareImageUpload.js";
import {supabase} from "./supabaseClient";

const TYPES={APARTMENT:"Wohnung",HOUSE:"Haus",LAND:"Grundstück",COMMERCIAL:"Gewerbe",OTHER:"Sonstiges"};
const empty={title:"",description:"",offer_type:"SALE",property_type:"APARTMENT",location:"",price:"",area_sqm:"",rooms:"",contact_info:"",image_url:"",scope:"REGION",feature_requested:false};

export default function PropertyListings({guestListings=null,onRequireAccount,onGuestReload,user,profile,activeRegion,regions=[],canManage=false}){
 const [items,setItems]=useState([]),[error,setError]=useState(""),[busy,setBusy]=useState(false),[form,setForm]=useState(empty),[showForm,setShowForm]=useState(false);
 const [approvalOnly,setApprovalOnly]=useState(false),[photoBusy,setPhotoBusy]=useState(false);
 const [query,setQuery]=useState(""),[type,setType]=useState("ALL"),[offer,setOffer]=useState("ALL"),[maxPrice,setMaxPrice]=useState(""),[editing,setEditing]=useState(null);
 const guest=Array.isArray(guestListings);
 const isGlobalView=activeRegion?.slug==="global";
 const activeRegionId=isGlobalView?null:activeRegion?.id||profile?.home_region_id||null;
 const activeRegionName=isGlobalView?"Global":activeRegion?.name||regions.find(r=>r.id===activeRegionId)?.name||"Region";
 const isBusiness=profile?.account_badge==="BUSINESS";

 async function load(){
  if(guest){onGuestReload?.();return;}
  const {data,error:e}=await supabase.from("property_listings").select("*").order("created_at",{ascending:false}).limit(250);
  if(e)setError(e.message);else{setItems(data||[]);setError("");}
 }
 useEffect(()=>{if(user?.id)void load();},[user?.id,activeRegion?.id,activeRegion?.slug]);

 const update=(key,value)=>setForm(old=>({...old,[key]:value}));

 async function uploadPhoto(file){
  if(!file)return;
  setPhotoBusy(true);setError("");
  try{
    if(!file.type.startsWith("image/")||file.size>12*1024*1024)throw new Error("Bitte ein Bild unter 12 MB auswählen.");
    const result=await prepareImageUpload(file,{maxEdge:1200,quality:0.72});
    if(result.type!=="image/webp"||result.size>2*1024*1024)throw new Error("Foto zu groß. Bitte ein anderes Bild verwenden.");
    const path=user.id+"/"+crypto.randomUUID()+".webp";
    const {error:uploadError}=await supabase.storage.from("real-estate-images").upload(path,result,{contentType:"image/webp",cacheControl:"31536000",upsert:false});
    if(uploadError)throw uploadError;
    update("image_url",supabase.storage.from("real-estate-images").getPublicUrl(path).data.publicUrl);
  }catch(err){setError(err.message||"Bild konnte nicht gespeichert werden.");}
  finally{setPhotoBusy(false);}
 }

 async function save(e){
  e.preventDefault();setBusy(true);setError("");
  const wantsGlobal=form.scope==="GLOBAL";
  const record={
    title:form.title.trim(),description:form.description.trim(),offer_type:form.offer_type,property_type:form.property_type,
    location:form.location.trim(),price:Number(form.price),area_sqm:form.area_sqm?Number(form.area_sqm):null,
    rooms:form.rooms?Number(form.rooms):null,contact_info:form.contact_info.trim(),image_url:form.image_url.trim()||null,
    is_global:wantsGlobal,region_id:wantsGlobal?null:(activeRegionId||profile?.home_region_id||null),
    feature_requested:Boolean(isBusiness&&form.feature_requested)
  };
  if(!Number.isFinite(record.price)||record.price<0){setError("Bitte einen gültigen Preis eingeben.");setBusy(false);return;}
  if(!record.is_global&&!record.region_id){setError("Für ein regionales Inserat konnte keine Region ermittelt werden.");setBusy(false);return;}
  const request=editing?supabase.from("property_listings").update(record).eq("id",editing):supabase.from("property_listings").insert({...record,owner_id:user.id});
  const {error:saveError}=await request;
  if(saveError)setError(saveError.message);
  else{setForm(empty);setEditing(null);setShowForm(false);await load();}
  setBusy(false);
 }

 async function review(item,status){
  if(!canManage)return;
  setBusy(true);setError("");
  const {error:e}=await supabase.rpc("ec_review_property_listing",{p_listing:item.id,p_status:status});
  if(e)setError(e.message);else await load();
  setBusy(false);
 }

 async function close(item){
  if(!window.confirm("Dieses Immobilienangebot schließen?"))return;
  setBusy(true);
  const {error:e}=await supabase.from("property_listings").update({status:"CLOSED"}).eq("id",item.id).eq("owner_id",user.id);
  if(e)setError(e.message);else await load();
  setBusy(false);
 }

 const scopeMatches=(item)=>{
  if(user?.id&&item.owner_id===user.id)return true;
  if(isGlobalView)return true;
  return item.is_global===true||item.region_id===activeRegionId;
 };

 const manageablePending=useMemo(()=>items.filter(item=>{
  if(item.status!=="PENDING")return false;
  if(isGlobalView)return !activeRegionId;
  return item.region_id===activeRegionId&&!item.is_global;
 }),[items,isGlobalView,activeRegionId]);

 const visible=(guest?guestListings.map(item=>({...item,status:"ACTIVE",region_id:activeRegionId})):items).filter(item=>
  scopeMatches(item)
  &&(!approvalOnly||!canManage||item.status==="PENDING")
  &&(item.status==="ACTIVE"||item.owner_id===user?.id||(canManage&&(!isGlobalView?item.region_id===activeRegionId:true)))
  &&(type==="ALL"||item.property_type===type)
  &&(offer==="ALL"||item.offer_type===offer)
  &&(!maxPrice||item.price<=Number(maxPrice))
  &&[item.title,item.location,item.description].join(" ").toLocaleLowerCase("de-AT").includes(query.toLocaleLowerCase("de-AT"))
 );

 const scopeLabel=(item)=>item.is_global?"Global":regions.find(r=>r.id===item.region_id)?.short_name||regions.find(r=>r.id===item.region_id)?.name||activeRegionName;

 return <section className="panel ec-property-market" aria-label="Immobilienmarkt">
 <div className="ec-property-head"><div><span className="eyebrow">{isGlobalView?"GLOBALER IMMOBILIENMARKT":"REGIONALER IMMOBILIENMARKT"}</span><h2>🏡 Immobilien kaufen & mieten</h2><p>{isGlobalView?"Angebote aus allen Regionen gemeinsam.":`Angebote aus ${activeRegionName} sowie globale Inserate.`}</p></div><button type="button" className="primary-button" onClick={()=>{if(guest){onRequireAccount?.();return;}setEditing(null);setForm({...empty,scope:isGlobalView?"GLOBAL":"REGION"});setShowForm(v=>!v);}}>{showForm?"Abbrechen":"+ Immobilie anbieten"}</button></div>

 {showForm&&<form onSubmit={save} className="ec-property-form">
 <h3>{editing?"Immobilienangebot bearbeiten":"Neues Immobilienangebot"}</h3>
 <label>Veröffentlichung<select value={form.scope} onChange={e=>update("scope",e.target.value)}><option value="REGION">Regional · {activeRegion?.slug==="global"?"Heimatregion":activeRegionName}</option><option value="GLOBAL">Global · in allen Regionen sichtbar</option></select></label>
 <small>{form.scope==="GLOBAL"?"Global veröffentlichte Inserate sind in jeder Region und in Global sichtbar.":"Regional veröffentlichte Inserate laufen unabhängig in ihrer Region."}</small>
 <label>Titel<input required minLength={5} maxLength={140} value={form.title} onChange={e=>update("title",e.target.value)} placeholder="z. B. 3-Zimmer-Wohnung in Liezen"/></label>
 <div className="ec-property-form-grid">
 <label>Angebot<select value={form.offer_type} onChange={e=>update("offer_type",e.target.value)}><option value="SALE">Verkauf</option><option value="RENT">Vermietung</option></select></label>
 <label>Objektart<select value={form.property_type} onChange={e=>update("property_type",e.target.value)}>{Object.entries(TYPES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>Ort<input required minLength={2} maxLength={160} value={form.location} onChange={e=>update("location",e.target.value)}/></label>
 <label>Preis in € {form.offer_type==="RENT"?"pro Monat":""}<input type="number" min="0" step="0.01" required value={form.price} onChange={e=>update("price",e.target.value)}/></label>
 <label>Fläche in m²<input type="number" min="1" step="0.01" value={form.area_sqm} onChange={e=>update("area_sqm",e.target.value)}/></label>
 <label>Zimmer<input type="number" min="0.5" step="0.5" value={form.rooms} onChange={e=>update("rooms",e.target.value)}/></label></div>
 <label>Beschreibung<textarea required minLength={15} maxLength={6000} rows={5} value={form.description} onChange={e=>update("description",e.target.value)}/></label>
 <label>Immobilienfoto hochladen (optional)<input type="file" accept="image/jpeg,image/png,image/webp" disabled={photoBusy} onChange={e=>{void uploadPhoto(e.target.files?.[0]);e.target.value="";}}/></label>
 {photoBusy&&<small>Foto wird verkleinert und hochgeladen …</small>}
 {form.image_url&&<img src={form.image_url} alt="Fotovorschau" className="ec-property-preview"/>}
 <small>Automatisch komprimiert: WebP, maximal 1200 Pixel und 2 MB.</small>
 <label>Kontakt (E-Mail, Telefonnummer oder Kontaktweg)<input required minLength={5} maxLength={250} value={form.contact_info} onChange={e=>update("contact_info",e.target.value)}/></label>
 {isBusiness&&<label className="ec-property-feature-request"><input type="checkbox" checked={Boolean(form.feature_requested)} onChange={e=>update("feature_requested",e.target.checked)}/><span>Hervorhebung beantragen</span><small>Unternehmenskonten können eine Hervorhebung beantragen. Freigabe erfolgt durch die Administration.</small></label>}
 <small>Das Angebot wird erst nach Prüfung und Freigabe durch einen zuständigen Admin öffentlich sichtbar. Änderungen werden erneut geprüft.</small>
 <button type="submit" className="primary-button" disabled={busy||photoBusy}>{busy?"Speichern…":"Zur Admin-Freigabe einreichen"}</button></form>}

 {canManage&&<div className="ec-property-approvals"><button type="button" onClick={()=>setApprovalOnly(v=>!v)}>{approvalOnly?"Alle Angebote":"Admin-Freigaben"} ({manageablePending.length} offen)</button><p>{isGlobalView?"Globale bzw. regionsübergreifende Freigaben.":`Nur Freigaben für ${activeRegionName}.`}</p></div>}

 <div className="ec-property-toolbar"><button type="button" onClick={()=>void load()} disabled={busy}>Angebote aktualisieren</button></div>
 <div className="ec-property-filters">
 <label>Suche<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Ort, Objekt, Stichwort"/></label>
 <label>Kaufen oder mieten<select value={offer} onChange={e=>setOffer(e.target.value)}><option value="ALL">Alle Angebote</option><option value="SALE">Kaufen</option><option value="RENT">Mieten</option></select></label>
 <label>Objektart<select value={type} onChange={e=>setType(e.target.value)}><option value="ALL">Alle Objektarten</option>{Object.entries(TYPES).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
 <label>Maximalpreis €<input type="number" min="0" value={maxPrice} onChange={e=>setMaxPrice(e.target.value)} placeholder="Ohne Limit"/></label></div>

 {error&&<p role="alert" className="ec-property-error">{error}</p>}
 <div className="ec-property-grid">{visible.map(item=><article key={item.id} className={`ec-property-card ${item.is_featured?"is-featured":""}`}>
 {item.image_url&&<img src={item.image_url} alt={item.title} loading="lazy"/>}
 <div><small>{item.offer_type==="RENT"?"Zur Miete":"Zum Kauf"} · {TYPES[item.property_type]} · {scopeLabel(item)} {item.status==="CLOSED"?"· Beendet":item.status==="PENDING"?"· Wartet auf Freigabe":item.status==="REJECTED"?"· Abgelehnt":""}</small>
 {item.is_featured&&<span className="ec-property-featured">★ Hervorgehoben</span>}
 <h3>{item.title}</h3><strong>{Number(item.price).toLocaleString("de-AT",{style:"currency",currency:"EUR"})}{item.offer_type==="RENT"?"/Monat":""}</strong><span>📍 {item.location}</span><span>{item.area_sqm?item.area_sqm+" m²":""}{item.rooms?" · "+item.rooms+" Zimmer":""}</span><p>{item.description}</p>{guest?<button type="button" className="secondary-button" onClick={onRequireAccount}>Kontakt & Details</button>:<p><b>Kontakt:</b> {item.contact_info}</p>}
 {canManage&&item.status==="PENDING"&&<div className="ec-property-actions"><button type="button" disabled={busy} onClick={()=>void review(item,"ACTIVE")}>✓ Freigeben</button><button type="button" disabled={busy} onClick={()=>void review(item,"REJECTED")}>✕ Ablehnen</button></div>}
 {(!guest&&(item.owner_id===user?.id||canManage))&&<div className="ec-property-actions">{item.status==="ACTIVE"&&<button type="button" disabled={busy} onClick={()=>{setForm({...empty,...item,scope:item.is_global?"GLOBAL":"REGION",price:String(item.price),area_sqm:item.area_sqm||"",rooms:item.rooms||"",image_url:item.image_url||""});setEditing(item.id);setShowForm(true);window.scrollTo({top:0,behavior:"smooth"});}}>Bearbeiten</button>}{item.owner_id===user?.id&&item.status==="ACTIVE"&&<button type="button" disabled={busy} onClick={()=>void close(item)}>Angebot beenden</button>}</div>}</div></article>)}</div>
 {!visible.length&&!error&&<p>Hier sind derzeit keine passenden Immobilienangebote vorhanden.</p>}
 </section>;
}

