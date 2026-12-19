import { roleIdentity } from "./roleIdentity.js";
import { isOperatorProfile, OPERATOR_PROFILE_ID } from "./operator-identity.js";

const LEGACY_MARK = /^[♛♕♚♔★⭐]\s*/u;
const AUTOMATED_TYPES = new Set(["ROLE","POINTS","VERIFICATION","VERIFICATION_PROMPT","ACCOUNT_SUSPENSION","ACCOUNT_REACTIVATION","SUSPENSION","REACTIVATION","ADMIN_ACTION","GROUP_INVITE","PHOTO_MODERATION","AUTO_REPLY"]);
const nameOf = p => p?.nickname || [p?.first_name,p?.last_name].filter(Boolean).join(" ") || "Mitglied";

// Always identify a message by its actual sender_id, never by role words in the message.
export function resolveChatSender(message, candidates = []) {
  const id = message?.sender_id;
  if (!id) return null;
  const found = candidates.find(p => p?.id === id);
  if (found) return found;
  return id === OPERATOR_PROFILE_ID ? {id, nickname:"egga"} : null;
}

export function chatMessagePresentation(message, sender) {
  const raw = String(message?.content ?? "");
  if (!sender || sender.id !== message?.sender_id || !roleIdentity(sender).icon) return {body:raw, inline:false, showIdentity:false};
  const name = nameOf(sender);
  const mark = raw.match(LEGACY_MARK);
  if (!mark) return {body:raw, inline:false, showIdentity:true};
  const withoutMark = raw.slice(mark[0].length);
  const firstLine = withoutMark.split(/\r?\n/,1)[0].trim();
  const normalized = firstLine.toLocaleLowerCase("de-AT");
  const actualName = name.toLocaleLowerCase("de-AT");
  const operator = isOperatorProfile(sender);
  // Old verification messages had a separate actor line, including an old operator nickname typo.
  const legacyHeader = /^(?:hauptadmin|head[ -]?admin|global[ -]?admin|community[ -]?admin|admin|betreiber)\s+(.+)$/i.exec(firstLine);
  if (legacyHeader && (legacyHeader[1].toLocaleLowerCase("de-AT") === actualName ||
      (operator && legacyHeader[1].toLocaleLowerCase("de-AT") === "eggo")) &&
      /\r?\n/.test(withoutMark)) {
    const body = withoutMark.slice(withoutMark.indexOf("\n")+1);
    // Only strip a standalone historical actor header, not arbitrary private message text.
    if (AUTOMATED_TYPES.has(String(message?.message_type||"").toUpperCase()) || /^Dein Profil wurde erfolgreich verifiziert\b/i.test(body.trimStart()))
      return {body,inline:false,showIdentity:true};
  }
  if (normalized.startsWith(actualName+" ")) {
    const suffix=withoutMark.slice(name.length);
    // Account locks and unlocks were also sent as ordinary historical messages.
    if (/^\s+hat dein Konto (?:gesperrt|wieder freigegeben)\b/i.test(suffix) ||
        (AUTOMATED_TYPES.has(String(message?.message_type||"").toUpperCase()) && /^\s+(?:hat|bittet|möchte)\b/i.test(suffix)))
      return {body:suffix,inline:true,showIdentity:true};
  }
  return {body:raw,inline:false,showIdentity:true};
}
