// Public profile identity for the single designated platform operator.
// Never infer operator status from HEAD_ADMIN: other admins use the ordinary admin badge.
export const OPERATOR_PROFILE_ID = '0016da9f-eb6d-43e4-870c-05709a5d56d4';
export function isOperatorProfile(profile){return Boolean(profile && (profile.is_primary_head_admin === true || String(profile.id || profile.user_id || '') === OPERATOR_PROFILE_ID));}
// Reserve the red role star for the designated operator. Legacy exports remain compatible.
export const operatorCrownSrc = '/role-star-red.svg';
export const operatorStarSrc = operatorCrownSrc;
