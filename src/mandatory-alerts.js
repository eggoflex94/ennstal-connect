import { supabase } from "./supabaseClient";

// Acknowledgement is deliberately separate from read status: a message remains
// unread until the existing chat code actually marks its conversation as read.
const MESSAGE_TARGETS = '[data-ec-page="messages"],[data-ec-alert-target="messages"]';
let uid = null, channel = null, generation = 0, pending = new Map(), acknowledged = new Set();
let unread = 0, queued = false, inFlight = false, rerun = false, dialog = null, fallback = null;
const make = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text) node.textContent = text; return node; };
const keyFor = id => 'ec-confirmed-alerts-v1:' + id;
function restore(id) {
  try { const data = JSON.parse(localStorage.getItem(keyFor(id)) || '[]'); return new Set(Array.isArray(data) ? data.filter(v => typeof v === 'string') : []); }
  catch { return new Set(); }
}
function persist() {
  if (!uid) return;
  try { localStorage.setItem(keyFor(uid), JSON.stringify([...acknowledged].slice(-6000))); } catch {}
}
function navigateMessages() { window.dispatchEvent(new CustomEvent('ec:navigate', {detail:{page:'messages'}})); }
function visible(node) {
  const box = node.getBoundingClientRect();
  const style = getComputedStyle(node);
  if (!box.width || !box.height || box.bottom <= 0 || box.top >= innerHeight || box.right <= 0 || box.left >= innerWidth || style.visibility === 'hidden' || style.pointerEvents === 'none') return false;
  // A collapsed, clipped or covered drawer button must not suppress the always-visible shortcut.
  const x = Math.max(0, Math.min(innerWidth - 1, box.left + box.width / 2));
  const y = Math.max(0, Math.min(innerHeight - 1, box.top + box.height / 2));
  const hit = document.elementFromPoint(x, y);
  return hit === node || Boolean(hit && node.contains(hit));
}
function syncIndicator() {
  const active = Boolean(uid && document.querySelector('.app .modern-main'));
  const targets = [...document.querySelectorAll(MESSAGE_TARGETS)];
  const count = active ? unread : 0;
  targets.forEach(node => {
    if (count) { const label = count > 99 ? '99+' : String(count); if (node.dataset.ecUnread !== label) node.dataset.ecUnread = label; }
    else node.removeAttribute('data-ec-unread');
  });
  if (!fallback && count) {
    fallback = make('button','ec-unread-message-float');
    fallback.type = 'button';
    fallback.onclick = navigateMessages;
    document.body.append(fallback);
  }
  if (fallback) {
    const label = '✉ Nachrichten · ' + (count > 99 ? '99+' : count);
    if (fallback.textContent !== label) fallback.textContent = label;
    // Show an always-accessible shortcut even when the sidebar is collapsed
    // or the regular action has scrolled out of the viewport.
    fallback.hidden = !count || targets.some(visible);
  }
}
function acknowledge() {
  for (const id of pending.keys()) acknowledged.add(id);
  pending.clear();
  persist();
  if (dialog?.open) dialog.close();
  scheduleUI();
}
function renderPopup() {
  if (!uid || !document.querySelector('.app .modern-main') || !pending.size) return;
  const messages = [...pending.values()].filter(item => item === 'message').length;
  const notifications = pending.size - messages;
  if (!dialog) {
    dialog = make('dialog','ec-mandatory-alert');
    dialog.setAttribute('aria-labelledby','ec-mandatory-alert-title');
    dialog.setAttribute('aria-describedby','ec-mandatory-alert-description');
    dialog.addEventListener('cancel', event => event.preventDefault());
    const icon = make('div','ec-mandatory-alert-icon','✦');
    icon.setAttribute('aria-hidden','true');
    const title = make('h2',null,'Neue Aktivitäten'); title.id = 'ec-mandatory-alert-title';
    const copy = make('p',null,''); copy.id = 'ec-mandatory-alert-description';
    const actions = make('div','ec-mandatory-alert-actions');
    const open = make('button','ec-alert-open',''); open.type='button';
    open.onclick = () => { const hasMessages = [...pending.values()].includes('message'); acknowledge(); if (hasMessages) navigateMessages(); else window.dispatchEvent(new CustomEvent('ec:open-notifications')); };
    const ok = make('button','ec-alert-ok','✓ Bestätigen'); ok.type='button'; ok.onclick=acknowledge;
    actions.append(open,ok);
    dialog.append(icon,title,copy,actions);
    document.body.append(dialog);
  }
  const title = messages && notifications ? 'Neue Aktivitäten' : messages ? (messages===1?'Neue Nachricht':'Neue Nachrichten') : (notifications===1?'Neue Benachrichtigung':'Neue Benachrichtigungen');
  const copy = [messages ? messages + (messages===1?' ungelesene Nachricht':' ungelesene Nachrichten') : '',notifications ? notifications + (notifications===1?' neue Benachrichtigung':' neue Benachrichtigungen') : ''].filter(Boolean).join(' und ') + '. Bitte bestätige diesen Hinweis.';
  if (dialog.querySelector('h2').textContent !== title) dialog.querySelector('h2').textContent = title;
  if (dialog.querySelector('p').textContent !== copy) dialog.querySelector('p').textContent = copy;
  const button = dialog.querySelector('.ec-alert-open');
  const label = messages ? 'Nachrichten öffnen' : 'Benachrichtigungen öffnen';
  if(button.textContent!==label)button.textContent=label;
  if (!dialog.open) { dialog.showModal(); dialog.querySelector('.ec-alert-ok').focus(); }
}
function syncUI() { syncIndicator(); renderPopup(); }
function scheduleUI() {
  if (queued) return; queued = true;
  requestAnimationFrame(() => { queued=false; syncUI(); });
}
function collect(rows, prefix, type) {
  for (const row of rows || []) {
    const id = prefix + row.id;
    if (!acknowledged.has(id)) pending.set(id,type);
  }
}
async function refresh() {
  if (!uid || !supabase) return;
  if (inFlight) { rerun=true; return; }
  inFlight=true; const account=uid, revision=generation;
  try {
    const [messages, notifications] = await Promise.all([
      supabase.from('messages').select('id',{count:'exact'}).eq('receiver_id',account).or('is_read.eq.false,is_read.is.null').order('created_at',{ascending:false}).limit(250),
      supabase.from('notifications').select('id,type').eq('user_id',account).is('read_at',null).order('created_at',{ascending:false}).limit(250)
    ]);
    if (account!==uid || revision!==generation) return;
    if(!messages.error) { unread=messages.count ?? messages.data?.length ?? 0; collect(messages.data,'m:','message'); }
    // MESSAGE notifications mirror private-message records. Acknowledge them
    // together, without showing a second popup for the very same message.
    if(!notifications.error) {
      for (const row of notifications.data || []) {
        const id='n:'+row.id;
        if (row.type==='MESSAGE' && !messages.error && unread>0) {
          if (!acknowledged.has(id)) acknowledged.add(id);
        } else if(row.type!=='MESSAGE') collect([row],'n:','notification');
        else if (!messages.error && unread===0) collect([row],'n:','notification');
      }
      persist();
    }
    syncUI();
  } catch (error) { console.warn('Neue Aktivitäten konnten nicht geprüft werden:',error?.message||error); }
  finally { inFlight=false; if(rerun) {rerun=false; void refresh();} }
}
function switchAccount(next) {
  if(next===uid) { void refresh(); return; }
  ++generation;
  if(channel) { void supabase.removeChannel(channel); channel=null; }
  if(dialog?.open)dialog.close();
  dialog?.remove(); dialog=null;
  uid=next; pending.clear(); unread=0; acknowledged=next?restore(next):new Set();
  syncUI();
  if(!next)return;
  channel=supabase.channel('ec-required-alerts-'+next)
    .on('postgres_changes',{event:'*',schema:'public',table:'messages',filter:'receiver_id=eq.'+next},()=>void refresh())
    .on('postgres_changes',{event:'*',schema:'public',table:'notifications',filter:'user_id=eq.'+next},()=>void refresh())
    .subscribe(()=>void refresh());
  void refresh();
}
if(supabase) {
  supabase.auth.onAuthStateChange((_event, session)=>setTimeout(()=>switchAccount(session?.user?.id||null),0));
  void supabase.auth.getSession().then(result=>switchAccount(result.data?.session?.user?.id||null));
  setInterval(()=>{if(!document.hidden)void refresh();},15000);
  window.addEventListener('focus',()=>void refresh());
  window.addEventListener('ec:network-restored',()=>void refresh());
  window.addEventListener('ec:navigate',()=>{scheduleUI();setTimeout(()=>void refresh(),800);});
  window.addEventListener('scroll',scheduleUI,{passive:true,capture:true});
  window.addEventListener('resize',scheduleUI,{passive:true});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
  window.addEventListener('storage',event=>{
    if(uid && event.key===keyFor(uid)) {
      for(const id of restore(uid)) {acknowledged.add(id); pending.delete(id);}
      if(!pending.size && dialog?.open) dialog.close();
      scheduleUI();
    }
  });
  new MutationObserver(scheduleUI).observe(document.documentElement,{subtree:true,childList:true});
  // Closing/opening the sideboard changes only a class, and the slide animation
  // can finish after the class change. Recheck both, without waiting for polling.
  new MutationObserver(scheduleUI).observe(document.body,{attributes:true,attributeFilter:['class']});
  document.addEventListener('transitionend',event=>{if(event.target?.closest?.('.ec-right-dock'))scheduleUI();},true);
}
