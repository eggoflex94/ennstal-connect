import { isOperatorProfile, operatorStarSrc } from './operator-identity.js';
export const ROLE_ORDER = { HEAD_ADMIN: 1, ADMIN: 2, MUNICIPALITY: 3, SUPPORTER: 4, MEMBER: 5 };

export function roleIdentity(profile = {}) {
  profile = profile || {};
  const role = String(profile.role || "MEMBER").toUpperCase();
  const badge = String(profile.account_badge || "").toUpperCase();
  if (isOperatorProfile(profile)) return { key:"admin", label:"Betreiber", mark:"", icon:operatorStarSrc, color:"#ef4444" };
  if (["HEAD_ADMIN","ADMIN","GLOBAL_ADMIN"].includes(role)) return { key:"admin", label:"Admin", mark:"", icon:"/role-star-admin.svg", color:"#ff7918" };
  if (role === "SUPPORTER" || (role === "MEMBER" && !badge && profile.supporter_until && Date.parse(profile.supporter_until)>Date.now())) return { key:"supporter", label:"Community Plus", mark:"", icon:"/supporter-star.svg", color:"#bca3ed" };
  if (role === "MUNICIPALITY") { const identity={ key:"municipality", label:"Gemeinde", mark:"", icon:"/role-star-green.svg", color:"#20a866" }; identity.label=profile.role_display_label||identity.label; identity.icon=profile.role_star_url||identity.icon; identity.color=profile.role_accent_color||identity.color; return identity; }
  if (badge === "BUSINESS" || badge.includes("UNTERNEHM")) return { key:"business", label:"Unternehmenskonto", mark:"", icon:"/role-star-business.svg", color:"#dfa470" };
  return { key:"member", label:"Mitglied", mark:"", icon:null, color:profile.nickname_color || "#f7fbff" };
}
export const roleClass=p=>roleIdentity(typeof p==="string"?{role:p}:p).key;
export const roleLabel=p=>roleIdentity(typeof p==="string"?{role:p}:p).label;
export const roleMark=p=>roleIdentity(typeof p==="string"?{role:p}:p).mark;
export const roleIcon=p=>roleIdentity(typeof p==="string"?{role:p}:p).icon;
export const isAdminRole=role=>["HEAD_ADMIN","ADMIN"].includes(String(role||"").toUpperCase());
export const isHeadAdminRole=role=>String(role||"").toUpperCase()==="HEAD_ADMIN";

export function verifiedState(profile={}){
  return profile.is_verified===true || profile.verified===true || String(profile.account_status||"").toUpperCase()==="VERIFIED" || String(profile.verification_status||"").toUpperCase()==="VERIFIED";
}
function eagerImage(src,alt,title,className){
  const img=document.createElement("img");
  img.src=src;img.alt=alt;img.title=title||alt;img.className=className;img.loading="eager";img.decoding="async";img.fetchPriority="high";
  return img;
}
export function makeRoleIcon(profile,size="normal"){
  const ident=roleIdentity(profile); if(!ident.icon)return null;
  return eagerImage(roleStarDisplaySrc(ident.icon),ident.label,ident.label,`ec-role-star ec-role-star-${size}`);
}
export function makeVerifiedBadge(profile,size="small"){
  if(!verifiedState(profile))return null;
  return eagerImage("/badge-verified.svg","Verifiziert","Verifiziert",`ec-status-badge ec-status-badge-${size}`);
}
export function makeFriendBadge(size="normal"){
  return eagerImage("/badge-friendship.png","Befreundet","Befreundet",`ec-status-badge ec-status-badge-${size}`);
}

// Distinct URLs so clients never reuse previous role artwork.
export function roleStarDisplaySrc(src) {
  if (src === "/role-star-admin.svg") return "/role-star-admin.svg?v=20261219-orange";
  return src === "/supporter-star.svg" ? "/supporter-star.svg?v=20261219-violet" : src;
}
