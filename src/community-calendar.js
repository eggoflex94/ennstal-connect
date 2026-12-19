// Statistics use Austrian calendar dates, independently of the visitor's device zone.
export const COMMUNITY_TIME_ZONE = "Europe/Vienna";
const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: COMMUNITY_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit"
});
function validDate(value) {
  if (value == null || value === "") return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}
function calendarDay(value) {
  const date = validDate(value);
  if (!date) return null;
  const parts = Object.fromEntries(dayFormatter.formatToParts(date).map(({type,value}) => [type,value]));
  return Date.UTC(Number(parts.year), Number(parts.month)-1, Number(parts.day))/86400000;
}
export function activityDaysAgo(value, now=Date.now()) {
  const day = calendarDay(value), today = calendarDay(now);
  return day === null || today === null ? null : Math.max(0, today-day);
}
export function activityLabel(value, now=Date.now()) {
  const days = activityDaysAgo(value, now);
  if (days === null) return "Noch keine Aktivität";
  if (days === 0) return "Heute aktiv";
  if (days === 1) return "Gestern aktiv";
  return `Seit ${days} Tagen inaktiv`;
}
export function activityClass(value, now=Date.now()) {
  const days = activityDaysAgo(value, now);
  if (days === null || days >= 30) return "is-critical";
  if (days >= 14) return "is-warning";
  if (days >= 7) return "is-watch";
  return "is-ok";
}
export function activityTimestamp(value) {
  const date = validDate(value);
  return date ? date.toLocaleString("de-AT",{timeZone:COMMUNITY_TIME_ZONE,dateStyle:"short",timeStyle:"short"}) : "";
}
export function activityCounts(values, now=Date.now()) {
  const days = values.map(value => activityDaysAgo(value, now));
  return {active7:days.filter(day=>day!==null&&day<7).length,inactive14:days.filter(day=>day===null||day>=14).length};
}
