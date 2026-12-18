import { roleIdentity } from './roleIdentity.js';
import { isOperatorProfile } from './operator-identity.js';
// Display only; authorization belongs to the database.
export function directoryCardMember(member){
  const identity=roleIdentity(member);
  return {...member,directory_admin:identity.key==='admin',directory_supporter:false,directory_role_star:identity.icon,
    directory_responsibility_label:isOperatorProfile(member)?'Betreiber':identity.key==='admin'?'Admin':''};
}
