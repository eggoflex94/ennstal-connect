import { GiftShop, GiftPointHistory, giftLabel } from "./CommunityGifts.jsx";
import { NICK_COLORS, nickColorProps } from "./market-nickname-color.js";
import { roleIdentity, roleStarDisplaySrc } from './roleIdentity.js';
import { prepareImageUpload } from './prepareImageUpload.js';
import React,{useEffect,useState} from "react";
import {supabase} from "./supabaseClient";
import {loadMemberScores} from "./member-score.js";
import "./kaufpunkte-market-modern.css";
import SideboardBackgroundEditor from "./SideboardBackgroundEditor.jsx";
import { DesignPreviewButton, AppearanceControl } from "./DesignPreview.jsx";
import { SIDEBOARD_SKU } from "./sideboard-background.js";
function ShopAuthorIdentity({author}) {
 const identity=roleIdentity(author);
 return <div className="ec-shop-author-line">{identity.icon?<img className="ec-shop-role-star" alt={identity.label} title={identity.label} src={roleStarDisplaySrc(identity.icon)}/>:<span className="ec-shop-member-dot" aria-hidden="true">●</span>}<strong className="ec-shop-preview-nick" {...nickColorProps(author)}>{author?.nickname||"Nicht zugeordnet"}</strong></div>;
}
function ShopAuthorEditor({item,busy,setBusy,onSaved,onCancel}) {
 const [search,setSearch]=useState(""),[members,setMembers]=useState([]),[selected,setSelected]=useState(null);
 const [loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState("");
 useEffect(()=>{
  let live=true;
  const timer=setTimeout(async()=>{
   try {
    let query=supabase.from("profiles").select("id,nickname,role,is_primary_head_admin,account_badge,role_star_url,role_display_label,role_accent_color,supporter_until,market_nickname_color").eq("account_status","ACTIVE").not("nickname","is",null).neq("nickname","");
    if(search.trim())query=query.ilike("nickname","%"+search.trim().replace(/[\\%_]/g,"\\$&")+"%");
    const result=await query.order("nickname").order("id").limit(30);
    if(result.error)throw result.error;
    if(live){setMembers(result.data||[]);setError("");}
   }catch(err){if(live){setMembers([]);setError(err?.message||"Mitglieder konnten nicht geladen werden.");}}
   finally{if(live)setLoading(false);}
  },180);
  return()=>{live=false;clearTimeout(timer);};
 },[search]);
 async function save(){
  if(!selected||saving||busy)return;
  setSaving(true);setBusy(true);setError("");
  try{
   const {data,error:saveError}=await supabase.rpc("kaufpunkte_set_author_by_id",{p_sku:item.sku,p_author_id:selected.id});
   if(saveError)throw saveError;
   if(!data||data.sku!==item.sku||!data.nickname)throw new Error("Keine Speicherbestätigung erhalten. Bitte erneut versuchen.");
   onSaved({...selected,...data});
  }catch(err){setError(err?.message||"Autor konnte nicht gespeichert werden.");}
  finally{setSaving(false);setBusy(false);}
 }
 return <div className="ec-shop-author-editor" aria-label={"Autor ändern: "+item.title}>
  <strong>Artikelautor auswählen</strong>
  <label className="ec-shop-author-search">Mitglied suchen<input type="search" autoFocus value={search} disabled={saving} placeholder="Nickname eingeben …" onChange={e=>{setSearch(e.target.value);setSelected(null);setMembers([]);setLoading(true);setError("");}}/></label>
  {loading?<small role="status">Mitglieder werden geladen …</small>:members.length===0&&!error?<small>Keine aktiven Mitglieder gefunden.</small>:null}
  <div className="ec-shop-author-results" role="group" aria-label="Mitglieder">
   {members.map(member=><button key={member.id} type="button" className="ec-shop-author-option" aria-pressed={selected?.id===member.id} disabled={busy||saving} onClick={()=>setSelected(member)}><ShopAuthorIdentity author={member}/>{selected?.id===member.id&&<span aria-label="Ausgewählt">✓</span>}</button>)}
  </div>
  {members.length===30&&<small>Weitere Mitglieder über die Suche finden.</small>}
  {error&&<p role="alert" className="ec-shop-author-error">{error}</p>}
  <div className="ec-shop-author-actions"><button type="button" className="ec-shop-buy" disabled={!selected||busy||saving||loading} onClick={()=>void save()}>{saving?"Wird gespeichert …":"Autor speichern"}</button><button type="button" className="ec-shop-secondary" disabled={saving} onClick={onCancel}>Abbrechen</button></div>
 </div>;
}
function GraphitePreview(){return <div className="ec-graphite-preview" aria-label="Vorschau des Graphit-Layouts"><img src="/ennstal-connect-wordmark-graphite.svg" alt="Ennstal Connect in Graphit"/><div className="ec-graphite-preview-nav"><span>Startseite</span><span>Mitglieder</span><span>Community</span></div><div className="ec-graphite-preview-body"><div><strong>Graphit</strong><small>Hellgrau &amp; Anthrazit</small></div><aside>Mein Bereich<span>★</span></aside></div></div>;}
export default function KaufpunkteMarket({guestCatalog=null,onRequireAccount,user,profile,canManage=false,onNickColorChange}) {
 const [market,setMarket]=useState(null),[error,setError]=useState(""),[busy,setBusy]=useState(false),[visible,setVisible]=useState(true);
 const isHead=Boolean(canManage || (profile?.is_primary_head_admin && profile?.account_status==="ACTIVE"));
 const [tab,setTab]=useState("shop");
 const [uploadingSku,setUploadingSku]=useState("");
 const [loading,setLoading]=useState(true);
 const [score,setScore]=useState(null);
 const [authors,setAuthors]=useState({});
 const [editingSku,setEditingSku]=useState(null),[authorNotice,setAuthorNotice]=useState(null);
 const canChangeAuthor=profile?.is_primary_head_admin===true&&profile?.account_status==='ACTIVE';
 const [sideboardFree,setSideboardFree]=useState(null);
 useEffect(()=>{let alive=true;setSideboardFree(null);if(user?.id)supabase.rpc("ec_sideboard_background_free_admin").then(({data,error})=>{if(alive&&!error)setSideboardFree(data===true);});return()=>{alive=false;};},[user?.id,profile?.role]);
 const weekNumber=Math.floor(Date.now()/(7*24*60*60*1000));
 const weeklyItems=(market?.catalog||[]).filter(item=>item.kind==="LAYOUT").sort((a,b)=>a.sku.localeCompare(b.sku));
 const weeklyPick=weeklyItems.length?weeklyItems[weekNumber%weeklyItems.length]:null;
 async function load(){if(!user)return;setLoading(true);try{const [result,scores]=await Promise.all([supabase.rpc("kaufpunkte_my_marketplace"),loadMemberScores([user.id])]);if(scores.has(String(user.id)))setScore(scores.get(String(user.id)));if(!result.error){setMarket(result.data);setError("");return;}const [catalog,account]=await Promise.all([supabase.from("kaufpunkte_catalog").select("sku,title,description,price,kind,active,image_url,author_id").eq("active",true).order("price"),supabase.from("profiles").select("points,purchase_points").eq("id",user.id).maybeSingle()]);if(catalog.error)throw result.error;setMarket(current=>({catalog:catalog.data||[],balance:account.data?.purchase_points??profile?.purchase_points??0,normal_points:account.data?.points??profile?.points??0,owned:current?.owned||[],wishlist:current?.wishlist||[],purchase_history:current?.purchase_history||[]}));setError("Die vollständigen Kontodaten konnten nicht geladen werden. Die Angebote werden angezeigt; bitte bei Problemen erneut laden.");}catch(err){setError(err?.message||"Marktplatz konnte nicht geladen werden.");}finally{setLoading(false);}}
 useEffect(()=>{void load();},[user?.id,profile?.role,profile?.account_badge]);
 useEffect(()=>{if(!user)return;let live=true;supabase.rpc("kaufpunkte_catalog_authors_v2").then(async ({data,error})=>{if(error||!live)return;const catalog=market?.catalog||[];const ids=[...new Set(catalog.map(item=>item.author_id).filter(Boolean))];const result=ids.length?await supabase.from("profiles").select("id,market_nickname_color").in("id",ids):{data:[]};const colors=Object.fromEntries((result.data||[]).map(p=>[p.id,p.market_nickname_color]));const bySku=Object.fromEntries(catalog.map(item=>[item.sku,item.author_id]));if(live)setAuthors(Object.fromEntries((data||[]).map(row=>[row.sku,{...row,market_nickname_color:colors[bySku[row.sku]]}])));});return()=>{live=false;};},[user?.id,market?.catalog,profile?.market_nickname_color]);
 function authorSaved(author){setAuthors(current=>({...current,[author.sku]:author}));setAuthorNotice({sku:author.sku,nickname:author.nickname});setEditingSku(null);}

 async function activateNick(sku,title,needsPurchase){
  if(needsPurchase&&!window.confirm(title+" für 150 [k] Kaufpunkte kaufen und aktivieren?"))return;
  setBusy(true);setError("");
  try{const {data,error}=await supabase.rpc("ec_activate_nick_color",{p_sku:sku});if(error)throw error;
   if(onNickColorChange)onNickColorChange(data?.sku??null,data?.balance);
   await load();window.dispatchEvent(new CustomEvent("ec:points-updated"));
  }catch(err){setError(err?.message||"Nickfarbe konnte nicht aktiviert werden.");}finally{setBusy(false);}
 }
 async function buy(sku,title,price){if(!window.confirm(title+" für "+price+" [k] Kaufpunkte kaufen?"))return;setBusy(true);const {error}=await supabase.rpc("kaufpunkte_buy",{p_sku:sku});if(error)setError(error.message);else {await load();window.dispatchEvent(new CustomEvent("ec:points-updated"));}setBusy(false);}
 async function changePrice(sku,current){const raw=window.prompt("Neuer Preis in Kaufpunkten [k]",String(current));if(raw===null)return;const price=Number(raw);if(!Number.isSafeInteger(price)||price<0){setError("Bitte eine gültige ganze Zahl angeben.");return;}setBusy(true);const {error}=await supabase.rpc("kaufpunkte_set_price",{p_sku:sku,p_price:price});if(error)setError(error.message);else await load();setBusy(false);}
 async function uploadImage(sku,file){if(!file)return;if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>5*1024*1024){setError("Bitte JPG, PNG oder WebP bis 5 MB wählen.");return;}setUploadingSku(sku);setBusy(true);setError("");try{file=await prepareImageUpload(file,{maxEdge:1280});const ext=file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";const safe=sku.replace(/[^a-zA-Z0-9_-]/g,"-");const path=`marketplace/${safe}-${Date.now()}.${ext}`;const uploaded=await supabase.storage.from("community-images").upload(path,file,{contentType:file.type,upsert:false,cacheControl:"31536000"});if(uploaded.error)throw uploaded.error;const url=supabase.storage.from("community-images").getPublicUrl(path).data.publicUrl;const saved=await supabase.rpc("kaufpunkte_set_image",{p_sku:sku,p_image_url:url});if(saved.error)throw saved.error;await load();}catch(e){setError(e.message||"Bild konnte nicht hochgeladen werden.");}finally{setUploadingSku("");setBusy(false);}}
 async function wish(sku){const selected=(market?.wishlist||[]).includes(sku);setBusy(true);const req=selected?supabase.from("kaufpunkte_wishlist").delete().eq("user_id",user.id).eq("sku",sku):supabase.from("kaufpunkte_wishlist").insert({user_id:user.id,sku});const {error}=await req;if(error)setError(error.message);else await load();setBusy(false);}
 if(!user)return <section className="panel" style={{margin:"16px 0",padding:18}} aria-label="Kaufpunkte-Marktplatz"><div className="ec-shop-heading"><span className="eyebrow">MARKTPLATZ</span><h2>🛍️ Kaufpunkte-Marktplatz</h2><p>Gestalte dein Profil mit Kaufpunkten.</p><AppearanceControl/></div><div className="ec-shop-tabs" role="group" aria-label="Marktplatzansichten"><button className="ec-shop-tab is-active" type="button">Shop</button>{["Wunschliste","🎁 Geschenke","Meine Käufe"].map(label=><button key={label} type="button" className="ec-shop-tab" onClick={onRequireAccount}>{label}</button>)}</div><div className="ec-market-grid" style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,245px),1fr))",gap:12}}>{(guestCatalog||[]).map(item=><article key={item.sku} className={`ec-market-member-card ec-shop-card ec-shop-${item.sku.replace(/^theme-/,"")}`} style={{border:"2px solid #e0e8ef",padding:14,borderRadius:16,background:"#fff"}}>{item.sku==="theme-graphite"?<GraphitePreview/>:item.image_url?<img className="ec-shop-product-image" src={item.image_url} alt={item.title} loading="lazy"/>:<div className="ec-shop-image-placeholder"><span>🎨</span><strong>{item.title}</strong></div>}<strong>{item.title}</strong><p>{item.description}</p>{item.kind==="LAYOUT"&&<DesignPreviewButton sku={item.sku}/>}<p><strong>Preis nach Anmeldung</strong></p><button className="ec-shop-buy" type="button" onClick={onRequireAccount}>Jetzt kaufen</button><p className="ec-shop-wishlist"><button className="ec-shop-secondary" type="button" onClick={onRequireAccount}>♡ Merken</button></p></article>)}</div></section>;
 return <section className="panel" style={{margin:"16px 0",padding:18}} aria-label="Kaufpunkte-Marktplatz">
 <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",alignItems:"center"}}>
 <div className="ec-shop-heading"><span className="eyebrow">NEU · MARKTPLATZ</span><h2 style={{margin:"4px 0"}}>🛍️ Kaufpunkte-Marktplatz</h2><p>Gestalte dein Profil mit Kaufpunkten. Gekaufte Designs bleiben dein Eigentum.</p><AppearanceControl/></div>
 <button className="ec-shop-visibility" type="button" onClick={()=>setVisible(v=>!v)}>{visible?"Marktplatz schließen":"Marktplatz ansehen"}</button>
 </div>
 {loading&&!market&&<p role="status">Marktplatz-Angebote werden geladen …</p>}
 {!loading&&!market&&<button type="button" onClick={()=>void load()}>Erneut laden</button>}
 <div className="ec-market-balances" role="group" aria-label="Deine Punkte und Kaufpunkte"><div className="ec-market-balance"><small>Deine Gesamtpunkte</small><strong>{Number(score??market?.normal_points??profile?.points??0).toLocaleString("de-AT")}</strong><span>Community-Punkte</span></div><div className="ec-market-balance"><small>Verfügbar zum Einkaufen</small><strong>{Number(market?.balance??profile?.purchase_points??0).toLocaleString("de-AT")} [k]</strong><span>Kaufpunkte-Guthaben</span></div></div><p className="ec-market-balance-note">Zwei getrennte Guthaben: Einkäufe reduzieren ausschließlich Kaufpunkte [k], nicht deine Community-Punkte.</p>
 {visible&&<>{!loading&&market&&(market.catalog||[]).length===0&&<p>Derzeit sind noch keine Angebote verfügbar. Neue Artikel erscheinen hier automatisch.</p>}{weeklyPick&&<div style={{padding:14,marginBottom:16,borderRadius:12,background:"linear-gradient(130deg,#17374f,#265c6c)",color:"#fff"}}><strong>✨ Shop der Woche: {weeklyPick.title}</strong><p>{weeklyPick.description} · {weeklyPick.price} [k]</p><small>Jede Woche ein anderes Design im Fokus. Der reguläre Preis bleibt gleich.</small></div>}<div className="ec-shop-tabs" role="group" aria-label="Marktplatzansichten">{[["shop","Shop"],["wishlist","Wunschliste"],["gifts","🎁 Geschenke"],["history","Meine Käufe"]].map(([id,title])=><button key={id} className={`ec-shop-tab ${tab===id?"is-active":""}`} type="button" aria-pressed={tab===id} onClick={()=>setTab(id)}>{title}</button>)}</div>{tab==="history"&&<div>{(market?.purchase_history||[]).length?(market.purchase_history||[]).map((p,i)=><p key={i}>{NICK_COLORS[p.sku]?.label||giftLabel(p.sku)||p.sku} · {p.price} [k] · {new Date(p.date).toLocaleDateString("de-AT")}</p>):<p>Noch keine Käufe.</p>}<GiftPointHistory userId={user.id}/></div>}{tab==="gifts"&&<GiftShop userId={user.id} balance={market?.balance} onSent={()=>void load()}/>}{market?.highlight_until && new Date(market.highlight_until)>new Date() && <p role="status">✨ Dein Profil ist bis {new Date(market.highlight_until).toLocaleDateString("de-AT")} hervorgehoben. Offizielle Rollen haben immer Vorrang.</p>}<p className="ec-shop-intro">Kaufpunkte erhältst du zusätzlich zu deinen normalen Punkten. Jeder Kauf reduziert nur dein [k]-Guthaben.</p><div className="ec-market-grid" style={{display:["history","gifts"].includes(tab)?"none":"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(100%,245px),1fr))",gap:12}}>
 {(market?.catalog||[]).filter(item=>tab!=="wishlist"||(market?.wishlist||[]).includes(item.sku)).map(item=>{const nick=NICK_COLORS[item.sku];const nickFree=nick&&market.nick_free===true;const nickActive=nick&&market.nick_color===item.sku;const free=item.sku===SIDEBOARD_SKU && sideboardFree===true;const marketFree=market.market_free===true;const effectivePrice=marketFree?0:item.price;const checking=item.sku===SIDEBOARD_SKU && sideboardFree===null;const owned=free||(!["SUPPORTER","HIGHLIGHT"].includes(item.kind) && (market.owned||[]).includes(item.sku));return <article key={item.sku} className={`ec-market-member-card ec-shop-card ec-shop-${item.kind==="HIGHLIGHT"?"highlight":item.sku.replace(/^theme-/,"")}`} style={{border:"2px solid #e0e8ef",padding:14,borderRadius:16,background:"#fff",boxShadow:"0 5px 18px rgba(25,60,90,.07)"}}>\n {nick?<div className="ec-shop-nick-preview ec-shop-nick-preview-neon"><span data-ec-nick-color={item.sku}>{profile?.nickname||"Dein Nickname"}</span><small>{nick.label}</small></div>:item.sku==="theme-graphite"?<GraphitePreview/>:item.image_url?<img className="ec-shop-product-image" src={item.image_url} alt={`Artikelfoto: ${item.title}`} loading="lazy"/>:item.sku===SIDEBOARD_SKU?<img className="ec-shop-product-image" src="/sideboard-mountain-sketch.webp" alt="Bergskizze – kostenloser Standardhintergrund" loading="lazy"/>:<div className="ec-shop-image-placeholder"><span>{item.kind==="LAYOUT"?"🎨":item.kind==="HIGHLIGHT"?"✨":item.kind==="SUPPORTER"?"⭐":"🛍️"}</span><strong>{item.title}</strong></div>}
 <div className="ec-shop-preview-identity"><div className="ec-shop-preview-author"><small className="ec-shop-author-label">Autor</small><ShopAuthorIdentity author={authors[item.sku]}/></div></div>
 <strong>{item.kind==="LAYOUT"?"🎨":item.kind==="SUPPORTER"?"⭐":item.kind==="HIGHLIGHT"?"✨":item.kind==="DECORATION"?"🎨":"👀"} {item.title}</strong><p>{item.description}</p>{item.kind==="LAYOUT"&&<DesignPreviewButton sku={item.sku}/>}<p><strong>{nickFree?"Für deine Rolle kostenlos":free||marketFree?"Für Admins kostenlos":item.price+" [k]"}</strong></p>
 {nick?<><button className="ec-shop-buy" type="button" disabled={busy||loading||typeof market.nick_free!=="boolean"||nickActive||(!nickFree&&!owned&&Number(market?.balance??0)<150)} onClick={()=>activateNick(item.sku,item.title,!nickFree&&!owned)}>{nickActive?"✓ Aktiv":nickFree||owned?"Aktivieren":Number(market?.balance??0)<150?"Nicht genug [k]":"Kaufen & aktivieren"}</button>{nickActive&&<button className="ec-shop-secondary" type="button" disabled={busy} onClick={()=>activateNick(null,"Standard",false)}>Standardfarbe wiederherstellen</button>}</>:<button className="ec-shop-buy" type="button" disabled={busy||owned||checking||Number(market?.balance??0)<effectivePrice} onClick={()=>buy(item.sku,item.title,effectivePrice)}>{free?"Kostenlos freigeschaltet":owned?"Bereits erworben":checking?"Freischaltung wird geprüft …":Number(market?.balance??0)<effectivePrice?"Nicht genug [k]":marketFree?"Kostenlos erwerben":"Jetzt kaufen"}</button>}
 {item.sku===SIDEBOARD_SKU && owned && <SideboardBackgroundEditor key={user.id} userId={user.id}/>}
 <p className="ec-shop-wishlist"><button className="ec-shop-secondary" type="button" disabled={busy} onClick={()=>wish(item.sku)}>{(market?.wishlist||[]).includes(item.sku)?"♥ Von Wunschliste entfernen":"♡ Merken"}</button></p>
 {isHead&&<div style={{display:"grid",gap:8,marginTop:12}}>{canChangeAuthor&&(editingSku===item.sku?<ShopAuthorEditor key={item.sku} item={item} busy={busy} setBusy={setBusy} onSaved={authorSaved} onCancel={()=>setEditingSku(null)}/>:<button className="ec-shop-secondary" type="button" disabled={busy} onClick={()=>{setAuthorNotice(null);setEditingSku(item.sku);}}>✎ Autor ändern</button>)}{authorNotice?.sku===item.sku&&<p className="ec-shop-author-success" role="status">✓ Autor gespeichert: {authorNotice.nickname}</p>}{!nick&&<button className="ec-shop-secondary ec-shop-edit" type="button" disabled={busy} onClick={()=>changePrice(item.sku,item.price)}>✎ Preis bearbeiten</button>}<label className="ec-shop-upload">Artikelfoto hochladen (max. 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{void uploadImage(item.sku,e.target.files?.[0]);e.target.value="";}}/></label>{uploadingSku===item.sku&&<small>Foto wird hochgeladen …</small>}</div>}</article>})}</div></>}
 {error&&<div role="alert" style={{padding:12,border:"1px solid #e7a19c",borderRadius:12,marginTop:12}}><strong>Marktplatz konnte nicht vollständig geladen werden.</strong><p>{error}</p><button type="button" onClick={()=>void load()}>Erneut versuchen</button></div>}
 </section>;
}

