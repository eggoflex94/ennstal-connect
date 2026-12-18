import React, { useEffect, useState } from 'react';
import { defaultSideboardPreferences, fetchSideboardPreferences, downloadSideboardImage, saveSideboardPreferences, prepareSideboardImage, uploadSideboardImage, deleteSideboardImage } from './sideboard-background.js';
import './sideboard-background-editor.css';

export default function SideboardBackgroundEditor({ userId }) {
  const [prefs,setPrefs] = useState(defaultSideboardPreferences);
  const [file,setFile] = useState(null);
  const [stored,setStored] = useState(null);
  const [preview,setPreview] = useState('');
  const [busy,setBusy] = useState(true);
  const [message,setMessage] = useState('');
  const [failed,setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    setBusy(true);setFailed(false);setMessage('');setStored(null);setFile(null);setPrefs(defaultSideboardPreferences);
    (async () => {
      try {
        const saved = await fetchSideboardPreferences(userId);
        if (!alive) return;
        if (saved) {
          setPrefs(saved);
          try { const image = await downloadSideboardImage(userId); if (alive) setStored(image); }
          catch { if (alive) setPrefs(current => ({...current,enabled:false})); }
        }
      } catch(e) { if (alive) {setFailed(true);setMessage(e.message || 'Einstellungen konnten nicht geladen werden.');} }
      finally { if (alive) setBusy(false); }
    })();
    return () => {alive=false;};
  },[userId]);
  useEffect(() => {
    const blob = file || stored;
    if (!blob) {setPreview('');return;}
    const url = URL.createObjectURL(blob);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  },[file,stored]);
  async function chooseImage(input) {
    const selected = input.files?.[0];
    input.value = '';
    if (!selected) return;
    setBusy(true);setMessage('');
    try {const ready=await prepareSideboardImage(selected);setFile(ready);setPrefs(p=>({...p,enabled:true}));}
    catch(e){setMessage(e.message);}
    finally{setBusy(false);}
  }
  async function save() {
    setBusy(true);setMessage('');
    try {
      if (prefs.enabled && !(file || stored)) throw new Error('Bitte zuerst ein Bild auswählen.');
      if (file) { await uploadSideboardImage(userId,file); setStored(file);setFile(null); }
      await saveSideboardPreferences(userId,prefs);
      setMessage('Sideboard gespeichert.');
    } catch(e){setMessage(e.message || 'Speichern nicht möglich.');}
    finally{setBusy(false);}
  }
  async function reset(remove = false) {
    setBusy(true);setMessage('');
    try {
      await saveSideboardPreferences(userId,defaultSideboardPreferences);
      setPrefs(defaultSideboardPreferences);setFile(null);
      if (remove) {await deleteSideboardImage(userId);setStored(null);}
      setMessage(remove?'Eigenes Bild entfernt.':'Bergskizze wieder aktiviert.');
    } catch(e){setMessage(e.message || 'Änderung nicht möglich.');}
    finally{setBusy(false);}
  }
  const personal = prefs.enabled && preview;
  const previewStyle = personal ? {
    backgroundImage:`linear-gradient(rgba(250,252,248,${1-prefs.image_strength/100}),rgba(250,252,248,${1-prefs.image_strength/100})),url("${preview}")`,
    backgroundPosition:`center,${prefs.position_x}% ${prefs.position_y}%`,
    backgroundSize:'100% 100%,cover'
  } : undefined;
  return <section className="ec-sideboard-editor" aria-label="Sideboard-Hintergrund gestalten">
    <h3>Dein Sideboard gestalten</h3>
    <p>Nur für dich sichtbar. Im Standarddesign; die übrigen Designs bleiben unverändert.</p>
    <div className="ec-sideboard-preview" style={previewStyle} aria-label="Hintergrundvorschau"><strong>Mein Bereich</strong><span>Mein Profil · Nachrichten</span><span>Freunde · Einstellungen</span></div>
    <label className="ec-sideboard-upload">Eigenes Bild auswählen (JPG, PNG, WebP · max. 5 MB)<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||failed} onChange={e=>void chooseImage(e.currentTarget)}/></label>
    <label className="ec-sideboard-check"><input type="checkbox" checked={prefs.enabled} disabled={busy||failed||!preview} onChange={e=>setPrefs(p=>({...p,enabled:e.target.checked}))}/>Eigenes Bild verwenden</label>
    {['position_x','position_y','image_strength'].map((key,i)=><label className="ec-sideboard-range" key={key}>{['Ausschnitt horizontal','Ausschnitt vertikal','Bildstärke'][i]} <output>{prefs[key]} %</output><input type="range" min={i===2?8:0} max={i===2?24:100} value={prefs[key]} disabled={busy||failed||!prefs.enabled||!preview} onChange={e=>setPrefs(p=>({...p,[key]:Number(e.target.value)}))}/></label>)}
    <button className="ec-shop-buy" type="button" disabled={busy||failed} onClick={()=>void save()}>Sideboard speichern</button>
    <button className="ec-shop-secondary" type="button" disabled={busy||failed} onClick={()=>void reset()}>Bergskizze wiederherstellen</button>
    {stored&&<button className="ec-shop-secondary" type="button" disabled={busy||failed} onClick={()=>{if(window.confirm('Eigenes Sideboard-Bild dauerhaft entfernen?'))void reset(true);}}>Eigenes Bild entfernen</button>}
    {busy&&<p role="status">Bitte warten …</p>}{message&&<p role="status">{message}</p>}
  </section>;
}
