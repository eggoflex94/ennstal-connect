import { roleIdentity } from './roleIdentity.js';
import { isOperatorProfile } from './operator-identity.js';

const normalized = (value) => String(value || '').trim().toUpperCase();

// Display only; authorization belongs to the database.
export function regionalAdminIdentity(member, context = {}) {
  const { regions = [], regionalAssignments = [] } = context;
  const baseRole = normalized(member?.role);
  if (isOperatorProfile(member) || ['HEAD_ADMIN','ADMIN','GLOBAL_ADMIN'].includes(baseRole)) return null;
  const ids = [...new Set(regionalAssignments
    .filter(item => item?.user_id === member?.id && item?.active !== false && item?.region_id)
    .map(item => item.region_id))];
  if (!ids.length) return null;
  const names = ids.map(id => {
    const region = regions.find(item => item.id === id);
    return region?.short_name || region?.name;
  }).filter(Boolean);
  return { ids, label: names.length ? `Regional Admin · ${names.join(' · ')}` : 'Regional Admin' };
}

export function profileRoleIdentity(member, context = {}) {
  const regional = regionalAdminIdentity(member, context);
  return regional
    ? { ...roleIdentity({role:'ADMIN'}), label: regional.label }
    : roleIdentity(member);
}

export function directoryCardMember(member, context = {}){
  const { activeRegion = null } = context;
  const baseIdentity = roleIdentity(member);
  if (isOperatorProfile(member)) {
    return {...member,directory_admin:true,directory_supporter:false,directory_role_star:baseIdentity.icon,directory_responsibility_label:'Betreiber'};
  }
  const baseRole = normalized(member?.role);
  if (baseRole === 'HEAD_ADMIN' || baseRole === 'ADMIN' || baseRole === 'GLOBAL_ADMIN') {
    return {...member,directory_admin:true,directory_supporter:false,directory_role_star:baseIdentity.icon,directory_responsibility_label:'Admin'};
  }
  const regional = regionalAdminIdentity(member, context);
  const adminHere = Boolean(activeRegion?.id && !activeRegion?.isGlobal && regional?.ids.includes(activeRegion.id));
  if (adminHere) {
    return {...member,role:'ADMIN',directory_admin:true,directory_supporter:false,directory_role_star:'/role-star-admin.svg',directory_responsibility_label:'Regional Admin',directory_regional_admin_label:regional.label};
  }
  if (regional) {
    return {...member,role:'SUPPORTER',directory_admin:false,directory_supporter:true,directory_role_star:'/supporter-star.svg',directory_responsibility_label:'Community Plus',directory_regional_admin_label:regional.label};
  }
  return {...member,directory_admin:baseIdentity.key==='admin',directory_supporter:false,directory_role_star:baseIdentity.icon,
    directory_responsibility_label:baseIdentity.key==='admin'?'Admin':''};
}
