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

export async function eraseProfile(ctx, { invoke, confirm, prompt, notify, isCurrent }) {
  if (!canEraseProfile(ctx) || !isCurrent()) return false;
  const targetId = ctx.target.id;
  const name = ctx.target.nickname || targetId;
  try {
    const plan = await invokeErasure(invoke, { action: 'preview', targetId });
    if (!isCurrent()) return false;
    if (plan?.eligible !== true || !Array.isArray(plan.blockers) || plan.blockers.length ||
        !Number.isSafeInteger(plan.fileCount) || plan.fileCount < 0) {
      notify('Löschung nicht freigegeben.\n' + (Array.isArray(plan?.blockers) ? plan.blockers.join('\n') : 'Prüfung fehlgeschlagen.'));
      return false;
    }
    if (!confirm('Konto von „' + name + '“ und zugeordnete aktive Daten unwiderruflich löschen?\n\n' +
      'Zugeordnete Dateien: ' + plan.fileCount + '\n' +
      'Bestätige nur, wenn Identität und privater Löschantrag überprüft wurden. ' +
      'Gesetzlich aufzubewahrende Unterlagen, gemeinsame Inhalte und Sicherungskopien können gesonderte Schritte benötigen.')) return false;
    if (prompt('Letzte Sicherheitsbestätigung für „' + name + '“: Tippe exakt ' + ERASURE_CONFIRMATION, '') !== ERASURE_CONFIRMATION || !isCurrent()) return false;
    const result = await invokeErasure(invoke, { action: 'erase', targetId, confirmation: ERASURE_CONFIRMATION, verifiedRequest: true });
    if (result?.completed !== true) throw new Error('Keine vollständige Löschung bestätigt. Bitte erneut prüfen.');
    notify('Konto und zugeordnete aktive Daten wurden gelöscht.');
    return true;
  } catch (error) {
    notify(error?.message || 'Keine vollständige Löschung bestätigt.');
    return false;
  }
}
