// The same regional prompt is shown to every member, regardless of device time zone.
// Prompts are invitations, never automatically published content.
const prompts = {
  Mon: { label: 'Frage der Woche', text: 'Was würdest du im Ennstal gerne öfter gemeinsam unternehmen?', action: 'Idee teilen', category: 'REGIONALER_TIPP', title: 'Meine Idee fürs Ennstal' },
  Tue: { label: 'Wer macht mit?', text: 'Lust auf Wandern, Kaffee oder Sport? Finde jemanden, der mitmacht.', action: 'Begleitung suchen', category: 'WANDERPARTNER', title: 'Wer hat Lust mitzukommen?' },
  Wed: { label: 'Ennstal in Bildern', text: 'Zeig deinen Lieblingsmoment aus der Region in deiner Profilgalerie.', action: 'Mein Profil öffnen', page: 'profile' },
  Thu: { label: 'Regionaler Geheimtipp', text: 'Kennst du einen Ausflug, einen Lieblingsbetrieb oder ein besonderes Angebot?', action: 'Tipp teilen', category: 'REGIONALER_TIPP', title: 'Mein regionaler Geheimtipp' },
  Fri: { label: 'Was geht am Wochenende?', text: 'Entdecke Veranstaltungen und verabrede dich mit anderen Mitgliedern.', action: 'Veranstaltungen ansehen', page: 'events' },
  Sat: { label: 'Ennstaler helfen Ennstalern', text: 'Brauchst du Unterstützung oder kennst du jemanden, dem du helfen kannst? Teile einen Aufruf.', action: 'Aufruf erstellen', category: 'REGIONALER_TIPP', title: 'Nachbarschaftshilfe im Ennstal' },
  Sun: { label: 'Menschen aus dem Ennstal', text: 'Entdecke ein neues Mitglied und lerne Menschen aus deiner Region kennen.', action: 'Mitglieder entdecken', page: 'members' },
};
const regionalWeekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'Europe/Vienna' });
export function connectMoment(now = new Date()) {
  return prompts[regionalWeekday.format(now)] || prompts.Mon;
}
