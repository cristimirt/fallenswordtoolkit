import { medalById, refreshMedals } from '../core/medals.js';
import { $, esc } from '../core/util.js';

// ---------------------------------------------------------------- medal rewards in the tooltips of medals
// The medals of a profile (your own or someone else's) and of the Medal Collection page have a tooltip "Name: Rank". This
// adds what the medal has rewarded up to that rank and, below the highest rank, in brackets what it rewards at that one.

// a profile; the collection page's "On your profile" row, its set cards and the large pictures at the top of a set
const MEDALS = 'a.mc-strip-medal, a.mc-showcase-medal, .mc-set-medals img, .mc-set-mosaic img';

// -> { now, max } (either may be ''), or null when the medal is not known
// the picture is <id>_<rank>.png or <id>_<rank>_sm.png, with rank 0 for a medal that has not been earned
function rewards(img) {
  const art = ((img && img.getAttribute('src')) || '').match(/(\d+)_(\d+)(?:_sm)?\.\w+(?:\?.*)?$/);
  if (!art) return null;
  const rank = +art[2];
  const medal = medalById(art[1]);
  const tiers = medal ? medal.tiers.slice().sort((a, b) => a.tier - b.tier) : [];
  const tier = tiers.filter((t) => +t.tier === rank)[0];
  if (!medal || (rank && !tier)) { refreshMedals(); return null; }
  const top = tiers[tiers.length - 1];
  return {
    now: (tier && tier.total_text) || '', // some medals reward nothing
    max: (top && rank < +top.tier && top.total_text) || '',
  };
}

const line = (cls, color, text) => '<br><span class="' + cls + '" style="color:' + color + '">' + esc(text) + '</span>';

export function initMedalTips() {
  // caught on the way down, so that the lines are there before the tooltip is drawn
  document.addEventListener('mouseover', (e) => {
    const el = e.target.closest && e.target.closest(MEDALS);
    if (!el || el.hasAttribute('data-fsb-reward') || !$.fn.qtip) return;
    const hasTip = el.getAttribute('data-hasqtip') !== null;
    const img = el.tagName === 'IMG' ? el : el.querySelector('img');
    const found = rewards(img);
    if (!found) return; // not known yet: try again on the next visit of the pointer
    el.setAttribute('data-fsb-reward', '');
    if (!found.now && !found.max) return;
    const name = el.getAttribute('oldtitle') || el.getAttribute('title') || (img && img.getAttribute('alt')) || '';
    const html = esc(name) +
      (found.now ? line('fsbMedalReward', '#9fe06a', found.now) : '') +
      (found.max ? line('fsbMedalMax', '#d9c79a', '(Max: ' + found.max + ')') : '');
    if (hasTip) {
      const api = $(el).qtip('api');
      if (api) api.set('content.text', html);
      return;
    }
    // one with only the browser's own tooltip gets one that looks like the others
    el.removeAttribute('title');
    el.setAttribute('oldtitle', name);
    $(el).qtip({
      content: { text: html },
      style: { classes: 'qtip-tipsy qtip-custom' },
      position: { my: 'bottom center', at: 'top center' },
      show: { ready: true },
    });
  }, true);
}
