export const ERASURE_CONFIRMATION = 'KONTO ENDGÜLTIG LÖSCHEN';

export function canEraseProfile(ctx) {
  return ctx?.isHead === true &&
    ctx.viewer?.role === 'HEAD_ADMIN' &&
    ctx.viewer?.is_primary_head_admin === true &&
    ctx.viewer?.account_status === 'ACTIVE' &&
    Boolean(ctx.target?.id && ctx.viewer?.id && ctx.target.id !== ctx.viewer.id) &&
    ctx.target.role !== 'HEAD_ADMIN' &&
    ctx.target.is_primary_head_admin !== true;
}

async function invokeErasure(invoke, body) {
  const { data, error } = await invoke('operator-account-erasure', { body });
  if (error) {
    let message = error.message;
    try { message = (await error.context?.json())?.error || message; } catch {}
    throw new Error(message || 'Kontolöschung fehlgeschlagen.');
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

export function validErasurePlan(plan) {
  return plan?.eligible === true && Array.isArray(plan.blockers) && plan.blockers.length === 0 &&
    Number.isSafeInteger(plan.fileCount) && plan.fileCount >= 0;
}

export async function previewProfileErasure(ctx, invoke) {
  if (!canEraseProfile(ctx)) throw new Error('Keine Löschberechtigung.');
  return await invokeErasure(invoke, { action: 'preview', targetId: ctx.target.id });
}

export async function commitProfileErasure(ctx, { invoke, plan, verified, confirmation, isCurrent }) {
  if (!canEraseProfile(ctx) || !isCurrent() || !validErasurePlan(plan) ||
      verified !== true || confirmation !== ERASURE_CONFIRMATION) {
    throw new Error('Löschprüfung oder Sicherheitsbestätigung fehlt.');
  }
  const result = await invokeErasure(invoke, { action: 'erase', targetId: ctx.target.id, confirmation, verifiedRequest: true });
  if (result?.completed !== true) throw new Error('Keine vollständige Löschung bestätigt. Bitte erneut prüfen.');
  return true;
}
