import { publicImageVariant } from './imageDelivery.js';
import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, Users, CalendarDays, MessageSquare, ShoppingBag, Compass, Newspaper, Camera, MapPin, Settings2 } from 'lucide-react';
import { DASHBOARD_LINKS, DEFAULT_SHORTCUTS, normalizeShortcuts, localMagazineDate, regionSummary } from './homeDashboard.js';
import { createAnimationFrameTask } from './animationFrameTask.js';
import { MAGAZINE_LABELS, MAGAZINE_PAGES, normalizeMagazine, magazineWithImage, coverCoordinate, safeImageUrl, upcomingMagazineEvents } from './homeMagazine.js';

const navigate = page => { if (page === 'board') { const board = document.getElementById('ec-ennstal-board'); board?.focus({preventScroll:true}); board?.scrollIntoView({behavior:'smooth',block:'start'}); return; } window.dispatchEvent(new CustomEvent('ec:navigate', { detail: { page, source: 'homepage-magazine' } })); };
function MagazineImage({ src, deliveryWidth = 1280, ...props }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const url = publicImageVariant(safeImageUrl(src), deliveryWidth);
  if (!url || failed) return null;
  return <img {...props} src={url} onError={() => setFailed(true)}/>;
}

const shortcutIcons = { members:Users,events:CalendarDays,board:MessageSquare,marketplace:ShoppingBag,groups:Users,community:Compass,news:Newspaper,photos:Camera };
const sessionKey = 'ec-home-shortcuts-v1';
function readShortcuts() { try { return normalizeShortcuts(JSON.parse(sessionStorage.getItem(sessionKey)||'null')); } catch { return [...DEFAULT_SHORTCUTS]; } }
function Shortcuts({preview}) {
  const [selected,setSelected]=useState(readShortcuts);
  const change=(page)=>{const updated=selected.includes(page)?selected.filter(p=>p!==page):[...selected,page];if(!updated.length||updated.length>4)return;setSelected(updated);try{sessionStorage.setItem(sessionKey,JSON.stringify(updated));}catch{}};
  return <section className="ec-hm-shortcuts" aria-label="Deine Schnellzugriffe">
    <header className="ec-hm-title"><h2>Schnellzugriffe</h2>{!preview&&<details className="ec-hm-customize"><summary><Settings2 size={16}/> Anpassen</summary><div className="ec-hm-options"><p>Wähle bis zu vier Bereiche für diese Sitzung.</p>{DASHBOARD_LINKS.map(item=><label key={item.page}><input type="checkbox" checked={selected.includes(item.page)} disabled={selected.includes(item.page)?selected.length===1:selected.length===4} onChange={()=>change(item.page)}/>{item.label}</label>)}<button type="button" onClick={()=>{setSelected([...DEFAULT_SHORTCUTS]);try{sessionStorage.removeItem(sessionKey);}catch{}}}>Standard wiederherstellen</button></div></details>}</header>
    <div className="ec-hm-shortcut-grid">{selected.map(page=>{const item=DASHBOARD_LINKS.find(link=>link.page===page);if(!item)return null;const Icon=shortcutIcons[page]||Compass;return <button key={page} type="button" disabled={preview} onClick={()=>navigate(page)}><span className="ec-hm-link-icon"><Icon size={21} strokeWidth={1.8}/></span><strong>{item.label}</strong><ArrowUpRight size={15} className="ec-hm-arrow" aria-hidden="true"/></button>;})}</div>
  </section>;
}

export function HomeMagazine({ config, region, events, groups, sections, canEdit, onEdit, onDelete, preview = false, onTextPositionChange }) {
  const drag = useRef(null);
  const startDrag = event => {
    if (!onTextPositionChange || event.target.closest('button') || event.button !== 0) return;
    const copy = event.currentTarget, stage = copy.parentElement;
    drag.current = { x: event.clientX, y: event.clientY, startX: config.heroTextX, startY: config.heroTextY, width: (stage.clientWidth - copy.offsetWidth) * (stage.getBoundingClientRect().width / stage.clientWidth), height: (stage.clientHeight - copy.offsetHeight) * (stage.getBoundingClientRect().height / stage.clientHeight) };
    copy.setPointerCapture(event.pointerId);
  };
  const moveDrag = event => {
    const start = drag.current;
    if (!start || !onTextPositionChange) return;
    onTextPositionChange({ heroTextX: start.width > 0 ? coverCoordinate(start.startX + (event.clientX - start.x) / start.width * 100) : start.startX, heroTextY: start.height > 0 ? coverCoordinate(start.startY + (event.clientY - start.y) / start.height * 100) : start.startY });
  };
  const upcoming = upcomingMagazineEvents(events, region?.id);
  const [calendar,setCalendar]=useState(()=>localMagazineDate());
  useEffect(()=>{const timer=setInterval(()=>setCalendar(localMagazineDate()),60000);return()=>clearInterval(timer);},[]);
  const summary=regionSummary({regionId:region?.id,events,groups,sections});
  const regionName=region?.name||'Ennstal';
  const blocks = {
    hero: <section className={`ec-magazine-hero is-${config.heroHeight} ec-hm-season-${calendar.season}`} aria-label="Willkommen in deiner Region">
      <MagazineImage src={config.heroImage} deliveryWidth={1920} alt="" style={{ objectPosition: config.heroPosition }} fetchpriority="high"/>
      <div className="ec-magazine-hero-stage" style={{ gridTemplateColumns: `minmax(0, ${config.heroTextX}fr) minmax(0, 680px) minmax(0, ${100 - config.heroTextX}fr)`, gridTemplateRows: `minmax(0, ${config.heroTextY}fr) auto minmax(0, ${100 - config.heroTextY}fr)` }}><div className={`ec-magazine-hero-copy${onTextPositionChange ? ' is-draggable' : ''}`} onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}><span className="ec-magazine-kicker"><MapPin size={15} aria-hidden="true"/> {regionName} · {calendar.date}</span><span className="ec-hm-greeting">{calendar.greeting}!</span><h2>{config.title}</h2><p>{config.intro}</p>
        <div className="ec-magazine-hero-actions"><button type="button" className="primary-button" disabled={preview} onClick={() => navigate('community')}>Community entdecken <ArrowRight size={17} aria-hidden="true"/></button></div>
      </div></div>
    </section>,
    categories: <><Shortcuts preview={preview}/><section className="ec-magazine-categories" aria-label="Bereiche entdecken"><header className="ec-magazine-section-head"><div><h2>Entdecke deine Region</h2></div></header><div className="ec-magazine-category-grid">{config.categories.map((category, index) => {const Icon=shortcutIcons[category.page]||Compass;return <button key={index} type="button" className={`ec-magazine-category ${category.image?'has-photo':'no-photo'}`} disabled={preview} onClick={() => navigate(category.page)}>
      <MagazineImage src={category.image} deliveryWidth={640} alt="" loading="lazy" style={{ objectPosition: ['center', 'left', 'right', 'bottom'][index] }}/><span><Icon size={24} aria-hidden="true"/><strong>{category.title}</strong><small>{category.subtitle}</small><ArrowUpRight className="ec-hm-category-arrow" size={18} aria-hidden="true"/></span>
    </button>;})}</div></section></>,
    events: <>{region?.id&&<section className="ec-hm-pulse" aria-label="Deine Region auf einen Blick"><header className="ec-hm-title"><h2>{regionName} auf einen Blick</h2><span>{calendar.date}</span></header><div className="ec-hm-pulse-grid">{[{icon:CalendarDays,value:summary.events,label:'Kommende Termine',page:'events'},{icon:Users,value:summary.groups,label:'Gruppen',page:'groups'},{icon:Newspaper,value:summary.sections,label:'Magazinbeiträge',page:'content'}].map(({icon:Icon,value,label,page})=><button type="button" key={page} disabled={preview||page==='content'&&(!config.visible.content||!sections.length)} onClick={()=>page==='content'?document.getElementById('ec-hm-content')?.scrollIntoView({behavior:'smooth',block:'start'}):navigate(page)}><Icon size={20} aria-hidden="true"/><strong>{value}</strong><span>{label}</span></button>)}</div></section>}<section className="ec-magazine-events" aria-label="Veranstaltungen"><header className="ec-magazine-section-head"><div><h2>Nächste Veranstaltungen</h2></div><button type="button" disabled={preview} onClick={() => navigate('events')}>Alle Veranstaltungen →</button></header>
      {upcoming.length ? <div className="ec-magazine-event-grid">{upcoming.map(event => <button type="button" key={event.id} disabled={preview} className="ec-magazine-event" onClick={() => navigate('events')}><div className="ec-magazine-event-image"><MagazineImage src={event.image_url} deliveryWidth={640} alt="" loading="lazy"/><time dateTime={event.event_at}><b>{new Date(event.event_at).toLocaleDateString('de-AT', { day: '2-digit', timeZone: 'Europe/Vienna' })}</b>{new Date(event.event_at).toLocaleDateString('de-AT', { month: 'short', timeZone: 'Europe/Vienna' })}</time></div><div><h3>{event.title}</h3><p>{new Date(event.event_at).toLocaleString('de-AT', { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Vienna' })}{event.location && ` · ${event.location}`}</p><span>Veranstaltungen öffnen →</span></div></button>)}</div> : <div className="ec-magazine-empty"><strong>Neue Erlebnisse kommen bald.</strong><p>Aktuell gibt es keine bevorstehenden Veranstaltungen in der Community.</p><button type="button" disabled={preview} onClick={() => navigate('events')}>Veranstaltungen ansehen →</button></div>}
    </section></>,
    content: sections.length > 0 ? <section id={preview?undefined:"ec-hm-content"} className="ec-magazine-content" aria-label="Freier Inhaltsbereich"><header className="ec-magazine-section-head"><div><h2>{config.contentTitle}</h2></div></header><div className="ec-magazine-content-grid">{sections.map(row => <article key={row.id} className={`ec-magazine-content-card is-${row.frame_style || 'standard'}`}>
      {row.image_url && <MagazineImage src={row.image_url} alt="" loading="lazy"/>}<div><h3>{row.title}</h3><p>{row.content}</p>{canEdit && !preview && <div className="content-manage-actions"><button type="button" onClick={() => onEdit(row)}>Bearbeiten</button><button type="button" className="danger-button" onClick={() => onDelete(row)}>Löschen</button></div>}</div>
    </article>)}</div></section> : canEdit ? <section className="ec-magazine-empty"><h3>{config.contentTitle}</h3><p>Hier erscheinen deine Beiträge mit Text und Bildern. Füge sie unten im Startseiten-Editor hinzu.</p></section> : null
  };
  return <div className={`ec-home-magazine ec-hm-modern${preview?" is-preview":""}`} style={{ '--ec-magazine-accent': config.accent, '--ec-cover-font-size': `${config.heroFontSize}px`, '--ec-cover-text-color': config.heroTextColor, '--ec-cover-text-align': config.heroTextAlign, '--ec-cover-font-weight': config.heroFontWeight }}>{config.order.filter(key => config.visible[key]).map(key => <React.Fragment key={key}>{blocks[key]}</React.Fragment>)}</div>;
}

function LiveCoverPreview({ config, region, onTextPositionChange, busy }) {
  const viewport = useRef(null);
  const canvas = useRef(null);
  const [size, setSize] = useState({ width: 1000, scale: 0.5, height: 240 });
  useEffect(() => {
    const source = document.querySelector('.home-page > .ec-home-magazine');
    const measure = () => {
      if (!viewport.current || !canvas.current) return;
      const width = source?.clientWidth || viewport.current.clientWidth;
      const available = viewport.current.clientWidth;
      if (!width || !available) return;
      const scale = Math.min(1, available / width, window.innerWidth <= 680 ? 0.68 : 1);
      const height = Math.round(canvas.current.offsetHeight * scale * 2) / 2;
      setSize(current => current.width === width && current.scale === scale && current.height === height ? current : { width, scale, height });
    };
    const measurement = createAnimationFrameTask(measure);
    const observer = new ResizeObserver(() => measurement.schedule());
    observer.observe(viewport.current); observer.observe(canvas.current);
    if (source) observer.observe(source);
    measurement.schedule();
    return () => { observer.disconnect(); measurement.dispose(); };
  }, []);
  return <aside className="ec-cover-live-preview"><strong>Live-Vorschau</strong><p>Änderungen siehst du sofort. Du kannst den Text auch direkt im Bild ziehen.</p><div className="ec-cover-preview-viewport" ref={viewport} style={{ height: size.height }}><div ref={canvas} className="ec-cover-preview-canvas" style={{ width: size.width, transform: `scale(${size.scale})`, marginLeft: `max(0px, calc((100% - ${size.width * size.scale}px) / 2))` }}><HomeMagazine config={{ ...config, order: ['hero'], visible: { hero: true } }} region={region} events={[]} groups={[]} sections={[]} preview onTextPositionChange={onTextPositionChange}/></div></div><small>Zum Veröffentlichen „Magazin speichern & veröffentlichen“ wählen. Schrift im Bild selbst bleibt fest.</small><button type="submit" className="primary-button" disabled={busy}>Cover speichern & veröffentlichen</button></aside>;
}

export function MagazineEditor({ config, region, events, groups, sections, onSave, uploadImage }) {
  const [draft, setDraft] = useState(config);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [status, setStatus] = useState('');
  const generation = useRef(0);
  const dirty = useRef(false);
  const configSnapshot = JSON.stringify(config);
  useEffect(() => {
    if (dirty.current) return;
    generation.current++; setDraft(JSON.parse(configSnapshot));
  }, [configSnapshot]);
  const set = (key, value) => { dirty.current = true; generation.current++; setDraft(current => ({ ...current, [key]: value })); };
  const category = (index, key, value) => { dirty.current = true; generation.current++; setDraft(current => ({ ...current, categories: current.categories.map((item, i) => i === index ? { ...item, [key]: value } : item) })); };
  const upload = async (event, target, index) => {
    const input = event.target, file = input.files?.[0]; if (!file || uploading || saving) return;
    dirty.current = true; const token = generation.current; setUploading(true); setStatus('Bild wird hochgeladen und gespeichert …');
    try {
      const url = await uploadImage(file);
      if (token !== generation.current) throw new Error('Die Gestaltung hat sich geändert. Bitte das Bild erneut auswählen.');
      const nextDraft = magazineWithImage(draft, target, url, index);
      setDraft(nextDraft); generation.current++;
      await onSave(nextDraft);
      dirty.current = false;
      setStatus('✓ Bild und Gestaltung für diese Region gespeichert.');
    } catch (error) { setStatus(`${error.message || 'Bild konnte nicht gespeichert werden.'} Deine Änderungen bleiben im Entwurf; bitte erneut speichern.`); }
    finally { setUploading(false); input.value = ''; }
  };
  const changePosition = position => { dirty.current = true; generation.current++; setDraft(current => ({ ...current, ...position })); };
  const move = (key, direction) => { const order = [...draft.order]; const index = order.indexOf(key), target = index + direction; if (key === 'hero' || target < 1 || target >= order.length) return; [order[index], order[target]] = [order[target], order[index]]; set('order', order); };
  return <div className="ec-magazine-editor"><h2>Startseiten-Layout</h2><p>Gestalte die Startseite. Hochgeladene Bilder werden zusammen mit deiner Gestaltung direkt gespeichert. Weitere Änderungen veröffentlichst du mit „Magazin speichern & veröffentlichen“. Das Titelbild bleibt ganz oben. Fotos erscheinen nur, wenn du sie auswählst oder hochlädst.</p><form onSubmit={async event => { event.preventDefault(); if (saving || uploading) return; setSaving(true); setStatus('Wird gespeichert …'); try { await onSave(normalizeMagazine(draft)); dirty.current = false; setStatus('✓ Magazin für diese Region gespeichert.'); } catch (error) { setStatus(error.message || 'Speichern fehlgeschlagen.'); } finally { setSaving(false); } }}>
    <fieldset disabled={saving || uploading}><legend>Titelbild & Schrift gestalten</legend><div className="ec-cover-edit-layout"><div className="ec-magazine-fields ec-cover-controls"><label>Überschrift<input value={draft.title} maxLength={120} required onChange={event => set('title', event.target.value)}/></label><label>Einleitung<textarea value={draft.intro} maxLength={300} onChange={event => set('intro', event.target.value)}/></label><label>Titelbild-URL<input value={draft.heroImage} onChange={event => set('heroImage', event.target.value)} placeholder="https://…"/></label><label>Titelbild hochladen<input type="file" accept="image/*" onChange={event => upload(event, 'hero')}/></label><label>Schriftgröße · {draft.heroFontSize} px<input type="range" min="24" max="88" value={draft.heroFontSize} onChange={event => set('heroFontSize', Number(event.target.value))}/></label><label>Schriftfarbe<input type="color" value={draft.heroTextColor} onChange={event => set('heroTextColor', event.target.value)}/></label><label>Textausrichtung<select value={draft.heroTextAlign} onChange={event => set('heroTextAlign', event.target.value)}><option value="left">Links</option><option value="center">Mittig</option><option value="right">Rechts</option></select></label><label>Schriftstärke<select value={draft.heroFontWeight} onChange={event => set('heroFontWeight', Number(event.target.value))}><option value="400">Normal</option><option value="600">Kräftig</option><option value="800">Fett</option></select></label><label>Schrift links / rechts · {Math.round(draft.heroTextX)} %<input type="range" min="0" max="100" value={draft.heroTextX} onChange={event => set('heroTextX', Number(event.target.value))}/></label><label>Schrift oben / unten · {Math.round(draft.heroTextY)} %<input type="range" min="0" max="100" value={draft.heroTextY} onChange={event => set('heroTextY', Number(event.target.value))}/></label><label>Bildausschnitt<select value={draft.heroPosition} onChange={event => set('heroPosition', event.target.value)}><option value="top">Oben</option><option value="center">Mitte</option><option value="bottom">Unten</option></select></label><label>Bildhöhe<select value={draft.heroHeight} onChange={event => set('heroHeight', event.target.value)}><option value="large">Groß</option><option value="compact">Kompakt</option></select></label><label>Akzentfarbe<input type="color" value={draft.accent} onChange={event => set('accent', event.target.value)}/></label><label>Überschrift freier Bereich<input value={draft.contentTitle} maxLength={120} onChange={event => set('contentTitle', event.target.value)}/></label></div><LiveCoverPreview config={normalizeMagazine(draft)} region={region} busy={saving || uploading} onTextPositionChange={uploading || saving ? undefined : changePosition}/></div></fieldset>
    <fieldset disabled={saving || uploading}><legend>Bereiche & Reihenfolge</legend>{draft.order.map((key, index) => <div className="ec-magazine-order" key={key}><label><input type="checkbox" checked={draft.visible[key]} onChange={event => set('visible', { ...draft.visible, [key]: event.target.checked })}/>{MAGAZINE_LABELS[key]}</label><button type="button" disabled={index <= 1} aria-label={`${MAGAZINE_LABELS[key]} nach oben`} onClick={() => move(key, -1)}>↑</button><button type="button" disabled={key === 'hero' || index === draft.order.length - 1} aria-label={`${MAGAZINE_LABELS[key]} nach unten`} onClick={() => move(key, 1)}>↓</button></div>)}</fieldset>
    <fieldset disabled={saving || uploading}><legend>Bilder-Kategorien</legend><div className="ec-magazine-fields">{draft.categories.map((item, index) => <section className="ec-magazine-category-editor" key={index}><h3>Kategorie {index + 1}</h3><label>Titel<input value={item.title} maxLength={70} required onChange={event => category(index, 'title', event.target.value)}/></label><label>Kurztext<input value={item.subtitle} maxLength={100} onChange={event => category(index, 'subtitle', event.target.value)}/></label><label>Zielbereich<select value={item.page} onChange={event => category(index, 'page', event.target.value)}>{Object.entries(MAGAZINE_PAGES).map(([value, title]) => <option key={value} value={value}>{title}</option>)}</select></label><label>Bild-URL<input value={item.image} onChange={event => category(index, 'image', event.target.value)} placeholder="Leer = kein Foto"/></label><label>Bild hochladen<input type="file" accept="image/*" onChange={event => upload(event, 'category', index)}/></label></section>)}</div></fieldset>
    <div className="ec-magazine-editor-actions"><button type="submit" className="primary-button" disabled={saving || uploading}>{saving ? 'Wird gespeichert …' : 'Magazin speichern & veröffentlichen'}</button><button type="button" className="secondary-button" disabled={saving || uploading} onClick={() => { dirty.current = false; setDraft(config); generation.current++; setStatus('Änderungen zurückgesetzt.'); }}>Änderungen verwerfen</button></div><p role="status">{status}</p>
  </form><details className="ec-magazine-preview"><summary>Vorschau der gesamten Startseite</summary><p>Ziehe den Text im Cover oder nutze die Positionsregler. Schrift, die bereits im Bild enthalten ist, bleibt Teil des Bildes.</p><HomeMagazine config={normalizeMagazine(draft)} region={region} events={events} groups={groups} sections={sections} canEdit preview onTextPositionChange={uploading || saving ? undefined : position => { dirty.current = true; generation.current++; setDraft(current => ({ ...current, ...position })); }}/></details></div>;
}
