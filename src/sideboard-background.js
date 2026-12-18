import { supabase } from './supabaseClient';
import { fittedImageSize } from './prepareImageUpload.js';

export const SIDEBOARD_SKU = 'sideboard-background';
export const SIDEBOARD_BUCKET = 'personal-sideboard-backgrounds';
export const SIDEBOARD_TABLE = 'personal_sideboard_backgrounds';
export const defaultSideboardPreferences = { enabled: false, position_x: 50, position_y: 50, image_strength: 18 };
export const sideboardPath = userId => `${userId}/background.jpg`;
const clamp = (value, low, high, fallback) => Number.isFinite(Number(value)) ? Math.min(high, Math.max(low, Math.round(Number(value)))) : fallback;
export function normalizeSideboardPreferences(value = {}) {
  return {
    enabled: value.enabled === true,
    position_x: clamp(value.position_x, 0, 100, 50),
    position_y: clamp(value.position_y, 0, 100, 50),
    image_strength: clamp(value.image_strength, 8, 24, 18)
  };
}
export async function fetchSideboardPreferences(userId) {
  const { data, error } = await supabase.from(SIDEBOARD_TABLE).select('enabled,position_x,position_y,image_strength').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data ? normalizeSideboardPreferences(data) : null;
}
export async function downloadSideboardImage(userId) {
  const { data, error } = await supabase.storage.from(SIDEBOARD_BUCKET).download(sideboardPath(userId));
  if (error) throw error;
  if (!data?.size || !['image/jpeg','image/jpg'].includes(data.type)) throw new Error('Das gespeicherte Bild konnte nicht gelesen werden.');
  return data;
}
export async function saveSideboardPreferences(userId, preferences) {
  const { error } = await supabase.from(SIDEBOARD_TABLE).upsert({ user_id: userId, ...normalizeSideboardPreferences(preferences), updated_at: new Date().toISOString() }, { onConflict:'user_id' });
  if (error) throw error;
  window.dispatchEvent(new CustomEvent('ec:sideboard-background-saved'));
}
export async function prepareSideboardImage(file) {
  if (!file?.size || !['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) throw new Error('Bitte JPG, PNG oder WebP bis 5 MB wählen.');
  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve,reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('Das Bild konnte nicht gelesen werden.'));
      img.src = url;
    });
    const canvas = document.createElement('canvas');
    Object.assign(canvas, fittedImageSize(image.naturalWidth, image.naturalHeight, 1440));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Bildverarbeitung wird nicht unterstützt.');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.drawImage(image,0,0,canvas.width,canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/jpeg',.84));
    if (!blob?.size || blob.type !== 'image/jpeg' || blob.size > 5 * 1024 * 1024) throw new Error('Das Bild konnte nicht optimiert werden.');
    return blob;
  } finally { URL.revokeObjectURL(url); }
}
export async function uploadSideboardImage(userId, blob) {
  const { error } = await supabase.storage.from(SIDEBOARD_BUCKET).upload(sideboardPath(userId),blob,{ contentType:'image/jpeg',upsert:true,cacheControl:'0' });
  if (error) throw error;
}
export async function deleteSideboardImage(userId) {
  const { error } = await supabase.storage.from(SIDEBOARD_BUCKET).remove([sideboardPath(userId)]);
  if (error) throw error;
}
