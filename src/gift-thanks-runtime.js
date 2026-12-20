import {supabase} from "./supabaseClient";
import {makeRoleIcon} from "./roleIdentity.js";
import {applyNickColor} from "./market-nickname-color.js";
import {GIFT_THANKS} from "./CommunityGifts.jsx";
import "./community-gifts.css";

const node=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
export async function renderGiftThanks(host,{refId,kind,onSent}){
 if(!host||!refId)return;
 host.classList.add("ec-gift-thanks");
 host.replaceChildren(node("small","","Dankesantworten werden geladen …"));
 try{
  const {data:gift,error}=await supabase.rpc("ec_gift_notice",{p_ref:refId,p_kind:kind});
  if(!host.isConnected)return;
  if(error)throw error;
  if(!gift){host.remove();return;}
  const sender=()=>{
   if(kind!=="notification")return null;
   const line=node("div","ec-gift-thanks-sender","Geschenk von ");
   const identity=node("span","ec-gift-nick"),star=makeRoleIcon(gift.sender,"small");
   if(star)identity.append(star);
   const name=node("strong","",gift.sender?.nickname||"Ehemaliges Mitglied");applyNickColor(name,gift.sender);
   identity.append(name);line.append(identity);return line;
  };
  const showThanked=entry=>{
   host.replaceChildren();
   const line=sender();if(line)host.append(line);
   const status=node("div","ec-gift-thank-sent");status.setAttribute("role","status");status.append(node("strong","","✓ Dein Dank wurde gesendet"),node("small","",entry.thank_text));host.append(status);
  };
  if(gift.thanked_at){showThanked(gift);return;}
  host.replaceChildren();
  const line=sender();if(line)host.append(line);
  if(!gift.can_reply){host.append(node("small","","Eine private Dankesnachricht ist momentan nicht möglich."));return;}
  host.append(node("strong","","Bedanke dich direkt"),node("small","","Wähle deine Antwort. Sie wird als private Nachricht verschickt."));
  const options=node("div","ec-gift-thank-options"),feedback=node("p","ec-gift-error");feedback.setAttribute("role","alert");feedback.hidden=true;
  let busy=false;
  for(const [choice,label] of GIFT_THANKS){
   const b=node("button","",label);b.type="button";
   b.addEventListener("click",async()=>{
    if(busy)return;busy=true;feedback.hidden=true;for(const btn of options.querySelectorAll("button"))btn.disabled=true;
    try{
     const {data,error}=await supabase.rpc("ec_gift_thank",{p_gift_id:gift.id,p_choice:choice});
     if(error)throw error;
     if(!data?.thanked_at)throw new Error("Keine Versandbestätigung erhalten.");
     if(host.isConnected)showThanked(data);
     window.dispatchEvent(new CustomEvent("ec:gift-thanked"));
     onSent?.();
    }catch(error){if(host.isConnected){feedback.textContent=error?.message||"Dankesnachricht konnte nicht gesendet werden.";feedback.hidden=false;for(const btn of options.querySelectorAll("button"))btn.disabled=false;}}
    finally{busy=false;}
   });
   options.append(b);
  }
  host.append(options,feedback);
 }catch(error){if(host.isConnected){host.replaceChildren(node("p","ec-gift-error",error?.message||"Dankesantworten konnten nicht geladen werden."));}}
}
