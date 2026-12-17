
const zone = 'Europe/Vienna';
export const DASHBOARD_LINKS = [
  {page:'members',label:'Mitglieder'}, {page:'events',label:'Veranstaltungen'},
  {page:'board',label:'Schwarzes Brett'}, {page:'marketplace',label:'Marktplatz'},
  {page:'groups',label:'Gruppen'}, {page:'community',label:'Community'},
  {page:'news',label:'Neuigkeiten'}, {page:'photos',label:'Fotos & Erlebnisse'}
];
export const DEFAULT_SHORTCUTS = ['members','events','board','marketplace'];
export function normalizeShortcuts(value) {
  const valid = Array.isArray(value) ? [...new Set(value.filter(page=>DASHBOARD_LINKS.some(item=>item.page===page)))].slice(0,4) : [];
  return valid.length ? valid : [...DEFAULT_SHORTCUTS];
}
export function localMagazineDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat('de-AT',{timeZone:zone,month:'numeric',hour:'numeric',hourCycle:'h23'}).formatToParts(now);
  const number = type => Number(parts.find(p=>p.type===type)?.value);
  const hour = number('hour'), month=number('month');
  return {
    greeting:hour<5?'Gute Nacht':hour<11?'Guten Morgen':hour<18?'Servus':'Guten Abend',
    season:month>=3&&month<=5?'spring':month>=6&&month<=8?'summer':month>=9&&month<=11?'autumn':'winter',
    date:new Intl.DateTimeFormat('de-AT',{timeZone:zone,weekday:'long',day:'numeric',month:'long'}).format(now)
  };
}
export function regionSummary({regionId, events=[], groups=[], sections=[], now=Date.now()}) {
  if(!regionId)return {events:0,groups:0,sections:0};
  const here = row => row?.region_id===regionId;
  return {
    events:events.filter(e=>here(e)&&String(e.status||'ACTIVE').toUpperCase()!=='CANCELLED'&&Number.isFinite(Date.parse(e.event_at))&&Date.parse(e.event_at)>=now).length,
    groups:groups.filter(g=>here(g)).length,
    sections:sections.filter(s=>here(s)).length
  };
}
