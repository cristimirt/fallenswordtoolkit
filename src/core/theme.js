import { SET } from './settings.js';
import { GRAY } from './themecolors.js';

// ---------------------------------------------------------------- colour theme
// Two looks: orange (the parchment look the toolkit was made with) and grayscale (for players who use the game's Grayscale theme).
// Every colour in the toolkit's styles is a variable, var(--fst-ink, #3b2a14): the orange value is the fallback, so the orange look
// needs nothing here. For the grayscale look this adds one rule that gives the variables their grey values (themecolors.js).
// The setting is Auto (follow the game), Orange or Grayscale. Every theme of the game adds its own stylesheet,
// /media/dist/css/themes/<theme>.min.<hash>.css (default.min for the orange look, grayscale.min for the grayscale one), so the
// grayscale theme is recognised by that stylesheet. Any other theme is treated like the orange one.
export const THEME_CHOICES = [['auto', 'Auto'], ['orange', 'Orange'], ['gray', 'Grayscale']];

export function gameIsGray() {
  try { return !!document.querySelector('link[rel~="stylesheet"][href*="themes/grayscale"]'); } catch (e) { return false; }
}

export const activeTheme = () => (SET.theme === 'gray' || SET.theme === 'orange' ? SET.theme : gameIsGray() ? 'gray' : 'orange');

// puts the theme on the page (the first time also its colours); the settings call it again after a change
export function applyTheme() {
  const de = document.documentElement;
  if (!document.getElementById('fstThemeCss')) {
    const s = document.createElement('style');
    s.id = 'fstThemeCss';
    s.textContent = 'html[data-fst-theme="gray"]{' + Object.keys(GRAY).map((k) => '--fst-' + k + ':' + GRAY[k]).join(';') + '}';
    (document.head || de).appendChild(s);
  }
  const t = activeTheme();
  if (de.getAttribute('data-fst-theme') !== t) de.setAttribute('data-fst-theme', t);
  return t;
}
