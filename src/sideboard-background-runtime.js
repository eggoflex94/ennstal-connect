import { supabase } from './supabaseClient';
import { fetchSideboardPreferences, downloadSideboardImage } from './sideboard-background.js';

let currentUser = null;
let revision = 0;
let imageUrl = null;
const root = document.documentElement;
function clearBackground() {
  root.removeAttribute('data-ec-sideboard-custom');
  for (const key of ['--ec-sideboard-custom-image','--ec-sideboard-custom-position','--ec-sideboard-custom-tint']) root.style.removeProperty(key);
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = null;
}
async function refreshBackground(userId) {
  const request = ++revision;
  if (!userId) return clearBackground();
  try {
    const prefs = await fetchSideboardPreferences(userId);
    if (request !== revision || userId !== currentUser) return;
    if (!prefs?.enabled) return clearBackground();
    const image = await downloadSideboardImage(userId);
    if (request !== revision || userId !== currentUser) return;
    const nextUrl = URL.createObjectURL(image);
    clearBackground();
    imageUrl = nextUrl;
    root.style.setProperty('--ec-sideboard-custom-image', `url("${imageUrl}")`);
    root.style.setProperty('--ec-sideboard-custom-position', `${prefs.position_x}% ${prefs.position_y}%`);
    root.style.setProperty('--ec-sideboard-custom-tint', String(1-prefs.image_strength/100));
    root.setAttribute('data-ec-sideboard-custom','1');
  } catch {
    // Network failures and lack of an entitlement safely fall back to Standard.
    if (request === revision && userId === currentUser) clearBackground();
  }
}
supabase.auth.onAuthStateChange((event,session) => {
  const id = session?.user?.id ?? null;
  if (id !== currentUser) {
    ++revision;
    clearBackground();
    currentUser = id;
    // Do not call the auth client inside its synchronous event callback.
    setTimeout(() => { if (id===currentUser) void refreshBackground(id); },0);
  }
});
window.addEventListener('ec:sideboard-background-saved', () => { if (currentUser) void refreshBackground(currentUser); });
