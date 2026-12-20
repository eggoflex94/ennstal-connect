// Read the authoritative component totals from profile_point_feed. Do not invent
// dated transactions for score components that are recalculated from activity.
const COMPONENTS = [
 ['online','Onlinezeit'],['forum_posts','Forenbeiträge'],
 ['forum_replies','Forenantworten'],['friendships','Freundschaften'],
 ['groups','Gruppenmitgliedschaften'],['events','Event-Teilnahmen'],
 ['polls','Umfragen'],['community_requests','Community-Anfragen'],
 ['profile','Profilangaben']
];
export function pointScoreBreakdown(data){
 const c=data?.components;
 if(!c||typeof c!=='object'||Array.isArray(c)||!Object.keys(c).length)return null;
 const rows=[], known=new Set(['adjustments']);
 for(const [key,label] of COMPONENTS){
  known.add(key);
  if(!Object.hasOwn(c,key))continue;
  const amount=Number(c[key]);if(Number.isFinite(amount)&&amount!==0)rows.push({key,label,amount});
 }
 const other=Object.entries(c).reduce((sum,[key,value])=>!known.has(key)&&Number.isFinite(Number(value))?sum+Number(value):sum,0);
 if(other)rows.push({key:'other',label:'Weitere Aktivitätspunkte',amount:other});
 const activity=rows.reduce((sum,row)=>sum+row.amount,0);
 const booked=Number(c.adjustments??data.manual_adjustment??0);
 const total=Number(data.score);
 if(!Number.isFinite(booked)||!Number.isFinite(total))return null;
 return {rows,activity,booked,total,difference:total-activity-booked};
}
const number=value=>Number(value).toLocaleString('de-AT');
const signed=value=>(value>0?'+':'')+number(value);
export function pointScoreBreakdownMarkup(data){
 const b=pointScoreBreakdown(data);if(!b)return '';
 const rows=b.rows.map(row=>`<div class="ec-point-breakdown-row"><span>${row.label}</span><strong>${signed(row.amount)}</strong></div>`).join('');
 return `<section class="ec-point-breakdown" aria-label="Zusammensetzung der Community-Punkte">
 <h4>So setzt sich der Punktestand zusammen</h4>
 <div class="ec-point-breakdown-heading">Automatische Aktivitätspunkte</div>
 ${rows||'<div class="ec-point-breakdown-row"><span>Noch keine Aktivitätspunkte</span><strong>0</strong></div>'}
 <div class="ec-point-breakdown-row ec-point-breakdown-subtotal"><span>Aktivitätspunkte gesamt</span><strong>${signed(b.activity)}</strong></div>
 <div class="ec-point-breakdown-row"><span>Gebuchte Punkte (Saldo)</span><strong>${signed(b.booked)}</strong></div>
 ${b.difference?`<div class="ec-point-breakdown-row"><span>Weitere, nicht einzeln aufgeschlüsselte Punkte</span><strong>${signed(b.difference)}</strong></div>`:''}
 <div class="ec-point-breakdown-total"><span>Gesamtpunktestand</span><strong>${number(b.total)}</strong></div>
 <small>Aktivitätspunkte werden aus den aktuellen Aktivitäten berechnet. Einzelne Buchungen sind im Verlauf darunter enthalten.</small>
 </section>`;
}
const CATEGORIES={CHRISTMAS_2026:'Weihnachtsgeschenk',BIRTHDAY:'Geburtstagsgeschenk',EVENT_REWARD:'Eventpunkte',DAILY_ACTIVE:'Tägliche Aktivität',ADMIN_ADJUSTMENT:'Admin-Anpassung',ADMIN_BONUS:'Bonus',ADMIN_WARNING:'Verwarnung',RULE_VIOLATION:'Regelverstoß',FORUM_HELPFUL:'Hilfreicher Forenbeitrag',COMMUNITY_HELPFUL:'Community-Hilfe',EVENT_HELP:'Event-Hilfe',INACTIVITY:'Inaktivität',INACTIVITY_30D_PENALTY:'Inaktivitätsabzug',SUSPENSION_HOLD:'Abzug bei Kontosperre',SUSPENSION_REFUND:'Rückerstattung bei Kontofreischaltung',ONLINE_TIME:'Onlinezeit',FORUM_POST:'Forenbeitrag',FORUM_REPLY:'Forenantwort',OTHER:'Sonstiges',PLUS:'Pluspunkte',MINUS:'Minuspunkte'};
export const pointCategoryLabel = value => CATEGORIES[String(value||'').toUpperCase()] || String(value||'Punkte');
