import { renderGiftThanks } from "./gift-thanks-runtime.js";
import { supabase } from "./supabaseClient";

let uid=null,mounted=false,channel=null,opening=false,badgeTimer=null;
const el=(t,c,x)=>{const n=document.createElement(t);if(c)n.className=c;if(x!==undefined)n.textContent=x;return n;};
const fmt=v=>{try{return new Date(v).toLocaleString("de-AT",{day:"2-digit",month:"2-digit",year:"2-digit",hour:"2-digit",minute:"2-digit"})}catch{return""}};
const icon=t=>t==="GIFT_RECEIVED"?"🎁":t==="MESSAGE"?"💬":t==="FRIEND_REQUEST"?"👥":t==="FORUM_REPLY"?"💭":t==="POKE"||t==="NUDGE"?"👋":t==="BUSINESS_ACCOUNT"?"★":t==="SYSTEM_ERROR"?"⚠":t==="PHOTO_LIKE"?"♥":t==="PHOTO_COMMENT"?"💬":t==="WELCOME_GREETING"?"👋":t==="RELATIONSHIP_CONFIRMATION"||t==="RELATIONSHIP_ACCEPTED"?"🤝":t==="ADMIN_FORUM_POST"?"▤":t==="ACTIVITY_REWARD"?"✦":"🔔";
const typeLabel=t=>t==="GIFT_RECEIVED"?"Geschenke":t==="MESSAGE"?"Nachrichten":t==="FRIEND_REQUEST"?"Freundschaftsanfragen":t==="FORUM_REPLY"?"Forum-Antworten":t==="POKE"||t==="NUDGE"?"Anstupser":t==="BUSINESS_ACCOUNT"?"Unternehmerkonto":t==="SYSTEM_ERROR"?"Systemfehler":t==="PHOTO_LIKE"?"Foto-Likes":t==="PHOTO_COMMENT"?"Fotokommentare":t==="WELCOME_GREETING"?"Willkommensgrüße":t==="RELATIONSHIP_CONFIRMATION"||t==="RELATIONSHIP_ACCEPTED"?"Beziehungen":t==="ADMIN_FORUM_POST"?"Admin-Forum":t==="ACTIVITY_REWARD"?"Aktivitätsbelohnungen":"Benachrichtigungen";
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const withTimeout=(promise,ms=9000,message="Zeitüberschreitung")=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error(message)),ms);Promise.resolve(promise).then(v=>{clearTimeout(timer);resolve(v)},e=>{clearTimeout(timer);reject(e)})});
const isNetworkError=e=>/failed to fetch|networkerror|network request failed|load failed|timeout|zeitüberschreitung/i.test(String(e?.message||e||""));

async function retry(task,attempts=2){
  let last;
  for(let i=0;i<attempts;i+=1){
    try{return await task()}catch(error){last=error;if(!isNetworkError(error)||i===attempts-1)throw error;await sleep(450*(i+1))}
  }
  throw last;
}

function cleanupPanels(){
  document.querySelectorAll(".ec-notification-panel").forEach((node,index)=>{if(index>0)node.remove()});
  if(!document.querySelector(".ec-notification-panel"))document.body.classList.remove("ec-notification-open");
}

function navigate(type){
  closeCenter();
  document.body.classList.remove("ec-dock-open");
  if(type==="SYSTEM_ERROR"){
    window.dispatchEvent(new CustomEvent("ec:open-system-errors"));
    return;
  }
  const isNudge=type==="POKE"||type==="NUDGE";
  const page=type==="GIFT_RECEIVED"?"notifications":type==="MESSAGE"?"messages":type==="FRIEND_REQUEST"?"requests":type==="FORUM_REPLY"?"home":type==="ADMIN_FORUM_POST"?"admin-forum":isNudge?"notifications":type==="RELATIONSHIP_CONFIRMATION"||type==="RELATIONSHIP_ACCEPTED"?"members":type==="PHOTO_LIKE"||type==="PHOTO_COMMENT"?"photos":"home";
  window.dispatchEvent(new CustomEvent("ec:navigate",{detail:{page,focus:isNudge?"nudges":null}}));
  if(isNudge){
    window.setTimeout(()=>{
      const box=document.querySelector(".nudge-inbox");
      box?.scrollIntoView({behavior:"smooth",block:"start"});
      box?.classList.add("is-focused");
      window.setTimeout(()=>box?.classList.remove("is-focused"),1800);
    },120);
  }
}

async function markRead(id){
  if(!id)return;
  try{await withTimeout(supabase.rpc("member_mark_notification_read",{p_notification_id:id}),7000)}catch{}
}

async function refreshBadge(){
  if(!uid||!supabase)return;
  try{
    const result=await retry(()=>withTimeout(supabase.from("notifications").select("id",{count:"exact",head:true}).eq("user_id",uid).is("read_at",null),7000,"Benachrichtigungszähler antwortet nicht."));
    if(result.error)throw result.error;
    const count=result.count||0,value=count>99?"99+":String(count);
    document.querySelectorAll(".ec-notification-count,.ec-dock-notification-badge").forEach(b=>{b.textContent=value;b.hidden=!count;b.setAttribute("aria-label",`${count} ungelesene Benachrichtigungen`)});
  }catch(error){console.warn("Benachrichtigungszähler konnte nicht aktualisiert werden:",error?.message||error)}
}
function scheduleBadge(){clearTimeout(badgeTimer);badgeTimer=setTimeout(()=>void refreshBadge(),180)}

function closeCenter(){
  document.querySelectorAll(".ec-notification-panel").forEach(node=>node.remove());
  document.body.classList.remove("ec-notification-open");
  opening=false;
}

function renderError(list,text,onRetry){
  list.replaceChildren();
  const box=el("div","ec-notification-error");
  box.append(el("p",null,text));
  const retryButton=el("button","secondary-button","Erneut versuchen");retryButton.type="button";retryButton.onclick=onRetry;
  box.append(retryButton);list.append(box);
}

async function renderList(root){
  const list=root.querySelector(".ec-notification-list");if(!list)return;
  list.textContent="Lade …";
  try{
    const result=await retry(()=>withTimeout(supabase.from("notifications").select("id,title,body,type,read_at,created_at").eq("user_id",uid).order("created_at",{ascending:false}).limit(50),9000,"Benachrichtigungen antworten nicht."));
    if(result.error)throw result.error;
    const data=result.data||[];
    list.replaceChildren();
    if(!data.length){list.append(el("p","ec-notification-empty","Alles ruhig – noch keine Benachrichtigungen."));return}
    const groups=[];
    for(const n of data){const prev=groups.at(-1);if(n.type!=="GIFT_RECEIVED"&&prev&&prev.type===n.type&&!prev.read_at&&!n.read_at&&Math.abs(new Date(prev.created_at)-new Date(n.created_at))<3600000)prev.items.push(n);else groups.push({...n,items:[n]})}
    groups.forEach(g=>{if(g.type==="GIFT_RECEIVED"){const row=el("article",`ec-notification-row ec-gift-notification${g.read_at?"":" unread"}`);row.append(el("span","ec-notification-icon","🎁"));const txt=el("span","notification-copy");txt.append(el("strong",null,g.title||"Geschenk erhalten"),el("small",null,g.body||""),el("time",null,fmt(g.created_at)));row.append(txt);if(!g.read_at){const read=el("button","ec-gift-read","Als gelesen markieren");read.type="button";read.onclick=async()=>{await markRead(g.id);row.classList.remove("unread");read.remove();scheduleBadge()};txt.append(read);}const thanks=el("div");row.append(thanks);list.append(row);void renderGiftThanks(thanks,{refId:g.id,kind:"notification",onSent:async()=>{await markRead(g.id);row.classList.remove("unread");scheduleBadge()}});return;}const r=el("button",`ec-notification-row${g.read_at?"":" unread"}`);r.type="button";r.append(el("span","ec-notification-icon",icon(g.type)));const txt=el("span"),many=g.items.length>1;txt.append(el("strong",null,many?`${g.items.length} neue ${typeLabel(g.type)}`:(g.title||typeLabel(g.type))),el("small",null,many?"Mehrere neue Hinweise wurden zusammengefasst.":(g.body||"Neue Aktivität")),el("time",null,fmt(g.created_at)));r.append(txt);r.onclick=async()=>{r.disabled=true;await Promise.all(g.items.map(n=>markRead(n.id)));navigate(g.type);scheduleBadge()};list.append(r)});
  }catch(error){
    console.warn("Benachrichtigungen konnten nicht geladen werden:",error?.message||error);
    renderError(list,isNetworkError(error)?"Verbindung zu den Benachrichtigungen unterbrochen.":"Benachrichtigungen konnten nicht geladen werden.",()=>void renderList(root));
  }
}

async function openCenter(){
  cleanupPanels();
  if(opening)return;
  if(document.querySelector(".ec-notification-panel")){closeCenter();return}
  opening=true;
  try{
    if(!uid){await mount();if(!uid)throw new Error("Keine aktive Anmeldung gefunden.")}
    const overlay=el("div","ec-notification-panel");overlay.setAttribute("role","dialog");overlay.setAttribute("aria-modal","true");overlay.setAttribute("aria-label","Benachrichtigungen");
    const card=el("section","ec-notification-card");
    const head=el("div","ec-notification-head");
    const title=el("div");title.append(el("span","ec-notification-eyebrow","MEIN BEREICH"),el("strong",null,"Benachrichtigungen"));
    const actions=el("div","ec-notification-head-actions");
    const all=el("button",null,"Alle gelesen");all.type="button";all.onclick=async()=>{all.disabled=true;try{const r=await withTimeout(supabase.rpc("member_mark_all_notifications_read"),8000);if(r.error)throw r.error;await renderList(card);scheduleBadge()}catch(error){renderError(card.querySelector(".ec-notification-list"),"Alle Benachrichtigungen konnten nicht als gelesen markiert werden.",()=>void renderList(card))}finally{all.disabled=false}};
    const close=el("button","ec-notification-close","×");close.type="button";close.setAttribute("aria-label","Schließen");close.onclick=closeCenter;
    actions.append(all,close);head.append(title,actions);card.append(head);

    card.append(el("p","ec-notification-popup-info","Neue Benachrichtigungen werden angezeigt, bis du sie bestätigst."),el("div","ec-notification-list","Lade …"));overlay.append(card);document.body.append(overlay);document.body.classList.add("ec-notification-open");
    overlay.onclick=e=>{if(e.target===overlay)closeCenter()};
    void renderList(card);
    close.focus();
  }catch(error){
    closeCenter();
    console.warn("Benachrichtigungscenter konnte nicht geöffnet werden:",error?.message||error);
  }finally{opening=false}
}

function ensureOptionalBell(){
  if(document.querySelector(".ec-regional-shell"))return;
  const nav=document.querySelector(".modern-nav,nav");if(!nav||nav.querySelector(".ec-notification-bell-wrap"))return;
  const wrap=el("div","ec-notification-bell-wrap"),btn=el("button","ec-notification-bell","🔔 Benachrichtigungen"),count=el("span","ec-notification-count","0");count.hidden=true;btn.type="button";btn.title="Benachrichtigungen";btn.onclick=e=>{e.preventDefault();e.stopPropagation();void openCenter()};wrap.append(btn,count);nav.append(wrap);
}

async function mount(){
  if(mounted||!supabase)return;
  try{
    const result=await withTimeout(supabase.auth.getSession(),7000,"Anmeldung antwortet nicht.");
    const user=result.data?.session?.user;if(!user)return;
    uid=user.id;mounted=true;ensureOptionalBell();scheduleBadge();
    if(channel)try{await supabase.removeChannel(channel)}catch{}
    channel=supabase.channel(`ec-notification-center-${uid}`).on("postgres_changes",{event:"INSERT",schema:"public",table:"notifications",filter:`user_id=eq.${uid}`},scheduleBadge).on("postgres_changes",{event:"UPDATE",schema:"public",table:"notifications",filter:`user_id=eq.${uid}`},scheduleBadge).subscribe();
  }catch(error){console.warn("Benachrichtigungscenter konnte nicht initialisiert werden:",error?.message||error)}
}

window.addEventListener("ec:open-notifications",()=>void openCenter());
window.addEventListener("ec:region-change",()=>{ensureOptionalBell();scheduleBadge()});
window.addEventListener("ec:network-restored",()=>{scheduleBadge();if(!mounted)void mount()});
window.addEventListener("focus",scheduleBadge);
document.addEventListener("visibilitychange",()=>{if(!document.hidden){cleanupPanels();scheduleBadge()}});
document.addEventListener("keydown",e=>{if(e.key==="Escape")closeCenter()});
const obs=new MutationObserver(()=>{clearTimeout(window.__ecNotificationDom);window.__ecNotificationDom=setTimeout(()=>{ensureOptionalBell();cleanupPanels()},120)});obs.observe(document.documentElement,{childList:true,subtree:true});
void mount();
window.addEventListener("beforeunload",()=>{if(channel)supabase.removeChannel(channel)});
