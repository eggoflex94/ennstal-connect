import React,{useEffect,useMemo,useState} from "react";
import {supabase} from "./supabaseClient.js";

const TYPES={APARTMENT:"Wohnung",HOUSE:"Haus",LAND:"Grundstück",COMMERCIAL:"Gewerbe",OTHER:"Sonstiges"};
const DEFAULT_AVATAR="/community-default-avatar-fast.svg";

export default function GuestRegionPreview({regionSlug,onBack,onRegister}){
  const [tab,setTab]=useState("home");
  const [home,setHome]=useState(null);
  const [members,setMembers]=useState([]);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState("");

  useEffect(()=>{
    let cancelled=false;
    setBusy(true);setError("");setHome(null);setMembers([]);
    Promise.all([
      supabase.rpc("guest_region_home",{p_region_slug:regionSlug}),
      supabase.rpc("guest_region_members",{p_region_slug:regionSlug})
    ]).then(([homeResult,memberResult])=>{
      if(cancelled)return;
      if(homeResult.error||memberResult.error){
        setError(homeResult.error?.message||memberResult.error?.message||"Gastansicht konnte nicht geladen werden.");
      }else{
        setHome(homeResult.data||null);
        setMembers(memberResult.data||[]);
      }
    }).catch((err)=>{if(!cancelled)setError(err?.message||"Gastansicht konnte nicht geladen werden.");})
      .finally(()=>{if(!cancelled)setBusy(false);});
    return()=>{cancelled=true;};
  },[regionSlug]);

  const regionName=home?.region?.name||"Region";
  const sortedMembers=useMemo(()=>[...members].sort((a,b)=>Number(b.is_operator)-Number(a.is_operator)||String(a.nickname||"").localeCompare(String(b.nickname||""),"de-AT")),[members]);

  return <section className="ec-guest-preview" aria-label={`Gastansicht ${regionName}`}>
    <header className="ec-guest-preview-head">
      <button type="button" className="text-button" onClick={onBack}>← Zurück zur Regionsauswahl</button>
      <div><span className="eyebrow">GASTANSICHT</span><h1>{regionName}</h1><p>Du siehst bewusst nur öffentliche, datensparsame Informationen.</p></div>
      <div className="ec-guest-preview-tabs">
        <button type="button" className={tab==="home"?"is-active":""} onClick={()=>setTab("home")}>Startseite</button>
        <button type="button" className={tab==="members"?"is-active":""} onClick={()=>setTab("members")}>Mitglieder</button>
      </div>
    </header>

    <aside className="ec-guest-cta">
      <strong>Mehr sehen?</strong>
      <span>Wir freuen uns auf deine Registrierung. Nach der Anmeldung stehen dir Profile, Nachrichten, Gruppen, Community-Funktionen und weitere regionale Inhalte zur Verfügung.</span>
      <button type="button" className="primary-button" onClick={onRegister}>Jetzt registrieren</button>
    </aside>

    {busy&&<div className="panel">Öffentliche Vorschau wird geladen …</div>}
    {error&&<div className="panel" role="alert">{error}</div>}

    {!busy&&!error&&tab==="home"&&<div className="ec-guest-home">
      <section className="ec-guest-stats">
        <article><strong>{Number(home?.member_count||0).toLocaleString("de-AT")}</strong><span>Mitglieder</span></article>
        <article><strong>{Number(home?.business_count||0).toLocaleString("de-AT")}</strong><span>Unternehmen</span></article>
      </section>
      {!!home?.sections?.length&&<section className="ec-guest-section-grid">{home.sections.map((item)=><article key={item.id} className="panel">{item.image_url&&<img src={item.image_url} alt="" loading="lazy"/>}<h2>{item.title}</h2><p>{item.content}</p></article>)}</section>}
      {!!home?.news?.length&&<section className="panel"><span className="eyebrow">NEUIGKEITEN</span><div className="ec-guest-list">{home.news.map((item)=><article key={item.id}><strong>{item.title}</strong><p>{item.content}</p></article>)}</div></section>}
      {!!home?.events?.length&&<section className="panel"><span className="eyebrow">TERMINE</span><div className="ec-guest-list">{home.events.map((item)=><article key={item.id}><strong>{item.title}</strong><span>{item.event_at?new Date(item.event_at).toLocaleString("de-AT"):""}{item.location?` · ${item.location}`:""}</span><p>{item.description}</p></article>)}</div></section>}
      {!!home?.groups?.length&&<section className="panel"><span className="eyebrow">COMMUNITY-GRUPPEN</span><div className="ec-guest-list">{home.groups.map((item)=><article key={item.id}><strong>{item.name}</strong><p>{item.description}</p></article>)}</div></section>}
      {!!home?.properties?.length&&<section className="panel"><span className="eyebrow">IMMOBILIEN</span><div className="ec-guest-property-grid">{home.properties.map((item)=><article key={item.id}>{item.image_url&&<img src={item.image_url} alt="" loading="lazy"/>}<small>{item.offer_type==="RENT"?"Miete":"Kauf"} · {TYPES[item.property_type]||"Immobilie"}</small><strong>{item.title}</strong><span>{Number(item.price||0).toLocaleString("de-AT",{style:"currency",currency:"EUR"})}</span><p>📍 {item.location}</p></article>)}</div></section>}
    </div>}

    {!busy&&!error&&tab==="members"&&<section className="ec-guest-members">
      <div className="ec-guest-privacy-note">Öffentlich sichtbar sind hier nur Nickname, freigegebenes Profilbild, öffentliche Rollenanzeige und Region. Keine Klarnamen, Kontaktdaten, Altersangaben, Online-Status oder privaten Profildetails.</div>
      <div className="ec-guest-member-grid">{sortedMembers.map((member)=><article key={member.id} className={`ec-guest-member-card ${member.account_badge==="BUSINESS"?"is-business":""} ${member.is_operator?"is-operator":""}`}>
        <img src={member.avatar_url||DEFAULT_AVATAR} alt="" loading="lazy"/>
        <div><strong>{member.nickname}</strong><span>{member.display_role}</span>{member.company_name&&<small>{member.company_name}</small>}<small>{member.region_name}</small></div>
      </article>)}</div>
    </section>}
  </section>;
}
