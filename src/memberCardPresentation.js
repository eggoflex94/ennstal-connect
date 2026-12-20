import { roleIdentity } from './roleIdentity.js';
import { isOperatorProfile } from './operator-identity.js';

const normalized = (value) => String(value || '').trim().toUpperCase();

// Display only; authorization belongs to the database.
export function directoryCardMember(member, context = {}){
  const { activeRegion = null, regionalAssignments = [] } = context;
  const baseIdentity = roleIdentity(member);
  if (isOperatorProfile(member)) {
    return {...member,directory_admin:true,directory_supporter:false,directory_role_star:baseIdentity.icon,directory_responsibility_label:'Betreiber'};
  }
  const baseRole = normalized(member?.role);
  if (baseRole === 'HEAD_ADMIN' || baseRole === 'ADMIN' || baseRole === 'GLOBAL_ADMIN') {
    return {...member,directory_admin:true,directory_supporter:false,directory_role_star:baseIdentity.icon,directory_responsibility_label:'Admin'};
  }
  const assigned = regionalAssignments.filter((item) => item?.user_id === member?.id && item?.active !== false);
  const adminHere = Boolean(activeRegion?.id && assigned.some((item) => item.region_id === activeRegion.id));
  if (adminHere) {
    return {...member,role:'ADMIN',directory_admin:true,directory_supporter:false,directory_role_star:'/role-star-admin.svg',directory_responsibility_label:'Regional Admin'};
  }
  if (assigned.length) {
    return {...member,role:'SUPPORTER',directory_admin:false,directory_supporter:true,directory_role_star:'/supporter-star.svg',directory_responsibility_label:'Community Plus'};
  }
  return {...member,directory_admin:baseIdentity.key==='admin',directory_supporter:false,directory_role_star:baseIdentity.icon,
    directory_responsibility_label:baseIdentity.key==='admin'?'Admin':''};
}
