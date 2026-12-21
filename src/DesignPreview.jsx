import React,{useEffect,useState} from 'react';
import './community-upgrades.css';
export const layoutNames={'standard':'Standard','theme-red':'Connect Rot','theme-blue':'Connect Blau','theme-alpine':'Alpin Grün','theme-teal':'Bergsee Türkis','theme-violet':'Enzian Violett','theme-copper':'Kupfer Nacht','theme-aurora':'Polarlicht','theme-neon':'Neon Grün','theme-neon-pink':'Neon Pink','theme-graphite':'Graphit'};
export function previewDesign(sku){if(Object.hasOwn(layoutNames,sku))window.dispatchEvent(new CustomEvent('ec:theme-preview',{detail:{layout:sku}}));}
export function DesignPreviewButton({sku}){return Object.hasOwn(layoutNames,sku)?<button type="button" className="ec-shop-secondary ec-live-preview-button" onClick={()=>previewDesign(sku)}>Live ausprobieren</button>:null;}
export function AppearanceControl(){const read=()=>{try{return localStorage.getItem('ec-appearance-mode')||'light';}catch{return 'light';}};const [mode,setMode]=useState(read);
 useEffect(()=>{const listener=()=>setMode(read());window.addEventListener('ec:appearance-change',listener);return()=>window.removeEventListener('ec:appearance-change',listener);},[]);
 return <label className="ec-appearance-control">Darstellung<select value={mode} onChange={e=>{setMode(e.target.value);window.dispatchEvent(new CustomEvent('ec:appearance-change',{detail:{mode:e.target.value}}));}}><option value="light">Hell</option><option value="dark">Dunkel</option><option value="system">Systemeinstellung</option></select></label>;
}
