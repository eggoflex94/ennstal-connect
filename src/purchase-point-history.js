import { supabase } from './supabaseClient';

const formatPoints = value => Number(value ?? 0).toLocaleString('de-AT') + ' [k]';
const formatDate = value => {
  const date = new Date(value);
  return value && Number.isFinite(date.getTime()) ? date.toLocaleString('de-AT') : 'Datum unbekannt';
};
function node(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
function renderItems(container, entries, emptyLabel, spending = false, signed = false) {
  if (!entries.length) {
    container.append(node('p','ec-purchase-empty',emptyLabel));
    return;
  }
  const list = node('ul','ec-purchase-items');
  for (const entry of entries) {
    const row = node('li','ec-purchase-item');
    const info = node('div','ec-purchase-item-info');
    info.append(node('strong','', entry.title || entry.sku || 'Artikel'), node('small','',formatDate(entry.date)));
    row.append(info,node('strong','ec-purchase-item-price',(spending && Number(entry.price)>0 ? '−' : signed&&Number(entry.price)>0 ? '+' : '')+formatPoints(entry.price)));
    list.append(row);
  }
  container.append(list);
}

export async function renderPurchasePointOverview(container, targetId) {
  if (!container || !targetId) return;
  container.classList.add('ec-purchase-overview');
  container.replaceChildren(node('h3','','Kaufpunkte & Marktplatz'),node('p','ec-purchase-empty','Kaufpunkte werden geladen …'));
  try {
    const [{ data, error }, transfers] = await Promise.all([supabase.rpc('kaufpunkte_point_overview', { p_user_id: targetId }),Promise.resolve().then(()=>supabase.rpc('ec_gift_point_history',{p_member:targetId})).catch(error=>({error}))]);
    if (error) throw error;
    if (!data || data.member_id !== targetId || !Array.isArray(data.owned) || !Array.isArray(data.purchase_history)) throw new Error('Keine gültige Antwort erhalten.');
    if (!container.isConnected) return;
    const balance = node('div','ec-purchase-balance');
    balance.append(node('span','','Verfügbare Kaufpunkte'),node('strong','',formatPoints(data.balance)));
    const owned = node('div','ec-purchase-group');
    owned.append(node('h4','','Gekaufte Gegenstände (dauerhaft)'));
    renderItems(owned, data.owned, 'Keine dauerhaft gekauften Gegenstände vorhanden.');
    const history = node('div','ec-purchase-group');
    history.append(node('h4','','Kaufverlauf / Ausgaben'));
    renderItems(history, data.purchase_history, 'Keine Kaufpunkte-Ausgaben erfasst.',true);
    if (Number(data.history_count) > data.purchase_history.length) history.append(node('small','', 'Die letzten '+data.purchase_history.length+' von '+data.history_count+' Buchungen werden angezeigt.'));
    const gifted = node('div','ec-purchase-group');
    gifted.append(node('h4','','Kaufpunkte verschenkt & erhalten'));
    if(transfers.error || !Array.isArray(transfers.data)) gifted.append(node('p','ec-purchase-error','Geschenke konnten nicht geladen werden.'));
    else renderItems(gifted,(transfers.data||[]).map(g=>({title:(g.amount>0?'Erhalten von ':'Verschenkt an ')+(g.member?.nickname||'Ehemaliges Mitglied')+(g.dedication?' · '+g.dedication:''),price:g.amount,date:g.date})),'Keine Kaufpunkte-Geschenke.',false,true);
    container.replaceChildren(node('h3','','Kaufpunkte & Marktplatz'),balance,owned,history,gifted);
  } catch (error) {
    if (!container.isConnected) return;
    const retry = node('button','ec-purchase-retry','Erneut versuchen');
    retry.type = 'button';
    retry.addEventListener('click',()=>void renderPurchasePointOverview(container,targetId));
    container.replaceChildren(node('h3','','Kaufpunkte & Marktplatz'),node('p','ec-purchase-error','Kaufpunkte konnten nicht geladen werden: '+(error?.message || 'Unbekannter Fehler')),retry);
  }
}

export function wirePointListTabs(host, community, purchases) {
  if (!host || !community || !purchases) return;
  const normalButton = node('button','ec-point-list-tab','Community-Punkte');
  const purchaseButton = node('button','ec-point-list-tab','Kaufpunkte & Käufe');
  normalButton.type = purchaseButton.type = 'button';
  host.setAttribute('role','group');
  host.setAttribute('aria-label','Punkteliste auswählen');
  const select = showPurchases => {
    community.hidden = showPurchases;
    purchases.hidden = !showPurchases;
    normalButton.setAttribute('aria-pressed',String(!showPurchases));
    purchaseButton.setAttribute('aria-pressed',String(showPurchases));
  };
  normalButton.addEventListener('click',()=>select(false));
  purchaseButton.addEventListener('click',()=>select(true));
  host.replaceChildren(normalButton,purchaseButton);
  select(false);
}
