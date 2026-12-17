import { recall } from './settings.js';

// The map data of the Path Finder website (route.json: every area with its level, stairs, portals and world maps), used by the
// Path Finder panel and the world map's tooltips. Fetched once per page; a different address can be set in localStorage
// FST_pathfinderUrl. After a failure the next call tries again. refreshMapData() asks the website again without the browser's
// copy (the site's files are kept by the browser for some minutes), for the button in the settings.
export const PF_SITE = 'https://cristimirt.github.io/fspathfinder/';
export const mapDataUrl = () => recall('pathfinderUrl') || PF_SITE + 'route.json';

let pending = null;
export function loadMapData() {
  if (!pending) {
    pending = fetch(mapDataUrl()).then((res) => {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
    pending.catch(() => { pending = null; });
  }
  return pending;
}
export async function refreshMapData() {
  const res = await fetch(mapDataUrl(), { cache: 'reload' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const data = await res.json();
  if (!data || !Array.isArray(data.areas)) throw new Error('not map data');
  pending = Promise.resolve(data);
  return data;
}
