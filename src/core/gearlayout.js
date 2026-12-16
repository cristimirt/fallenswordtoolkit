import { SLOTS } from './gearsearch.js';

// ---------------------------------------------------------------- the gear you wear, as the game lays it out
// Shared by the windows that draw a loadout: the places of the slots (three rows of three, like the game's profile), the sizes of
// the tiles and the game's silhouettes for an empty slot.
export const CDN = 'https://cdn2.fallensword.com/';
export const GRID = ['Gloves', 'Helmet', 'Amulet', 'Weapon', 'Armor', 'Shield', 'Ring', 'Boots', 'Rune'].map((name) => SLOTS.indexOf(name));
export const TALL = ['Weapon', 'Armor', 'Shield']; // the pictures of these are 60x90, of the small ones 30x30, of the others 60x60
export const SMALL = ['Amulet', 'Ring', 'Rune'];
const SILHOUETTES = '/media/ui/equipment-slots/'; // the game's own, on the profile
const SILHOUETTE_SIZE = { Boots: '76% 76%', Gloves: '76% 76%', Weapon: '70% 80%', Rune: '58% 58%' };

// the style of an empty tile (class `tile empty at<Slot>`, `tile` being the class of a tile) inside `scope`
export const emptyTileCss = (scope, tile) => {
  const t = scope + ' .' + tile + '.empty';
  return t + '::before{content:"";position:absolute;left:0;top:0;right:0;bottom:0;margin:auto;width:70%;height:70%;background:color-mix(in srgb, var(--fst-c18140e, #18140e) 20%, transparent);-webkit-mask:var(--gb-slot) center/contain no-repeat;mask:var(--gb-slot) center/contain no-repeat;pointer-events:none;}' +
    SLOTS.map((name) => t + '.at' + name + '{--gb-slot:url(' + SILHOUETTES + name.toLowerCase() + '.svg);}' +
      (SILHOUETTE_SIZE[name] ? t + '.at' + name + '::before{width:' + SILHOUETTE_SIZE[name].split(' ')[0] + ';height:' + SILHOUETTE_SIZE[name].split(' ')[1] + ';}' : '')).join('');
};
