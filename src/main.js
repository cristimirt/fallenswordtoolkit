// Entry point of the bundle. The loader (the small userscript in Tampermonkey) imports this file and calls the default
// export: ctx = { build, base, manifest, gmInfo }. It must only run once per page; the loader makes sure of that.
import { setInfo } from './core/info.js';
import { applyTheme } from './core/theme.js';
import { initMedalData } from './core/medals.js';
import { initMedalTips } from './features/medaltips.js';
import { initBestiary } from './features/bestiary.js';
import { useGameTips } from './core/tips.js';
import { $ } from './core/util.js';
import { initActionList } from './features/actionlist.js';
import { initCreatureProgress } from './features/creatureprogress.js';
import { installAutobreak } from './features/autobreak.js';
import { installBackpack } from './features/backpack.js';
import { initBackpackWindow } from './features/bagwindow.js';
import { initFootprints } from './features/footprints.js';
import { initTipCache } from './core/tipcache.js';
import { initNotifications } from './features/notifications.js';
import { initGuildStore } from './features/guildstore.js';
import { initBazaar } from './features/bazaar.js';
import { initComposeGold } from './features/composegold.js';
import { initArenaShop } from './features/arenashop.js';
import { initLoyalty } from './features/loyalty.js';
import { initMessaging } from './features/messaging.js';
import { initMasterMap } from './features/mastermap.js';
import { initSkillGuide } from './features/skillguide.js';
import { initAuctionHouse, initBuffMarket } from './features/markets.js';
import { initPathfinder } from './features/pathfinder.js';
import { initPlayerNotes } from './features/playernotes.js';
import { initNotepad } from './features/notepad.js';
import { initRelics } from './features/relics.js';
import { initSendItems } from './features/senditems.js';
import { initStoreWiki } from './features/storewiki.js';
import { initRowGuard } from './features/rowguard.js';
import { initPortalSearch } from './features/portalsearch.js';
import { initCombatSets } from './features/combatsets.js';
import { initGearBuilder } from './features/gearbuilder.js';
import { initBlueprints } from './features/blueprints.js';
import { initQuickBuffPopup } from './features/quickbuff.js';
import { initFstTab, installSettingsui } from './features/settingsui.js';
import { initSidebarWidgets } from './features/sidebars.js';
import { initWikiButton } from './features/wiki.js';
import { initWikiSim } from './features/wikisim.js';

export default function start(ctx) {
  // on the wiki only its own tool runs: everything below is for game pages
  if (location.hostname === 'wiki.fallensword.com') { initWikiSim(); return; }
  // www.fallensword.com and fallensword.com keep separate browser storage (settings, locks, logs): stay on the one without www
  if (location.hostname === 'www.fallensword.com') { location.replace(location.href.replace('//www.', '//')); return; }
  if (!$) return; // a page without jQuery is not a game page
  setInfo(ctx);
  applyTheme(); // before anything is drawn, so that nothing flashes in the other colours
  initActionList();
  initCreatureProgress();
  initBuffMarket();
  initAuctionHouse();
  initBackpackWindow();
  initSidebarWidgets();
  useGameTips();
  initWikiButton();
  initFootprints();
  initTipCache();
  initNotifications();
  initGuildStore();
  initLoyalty();
  initMessaging();
  initArenaShop();
  initBazaar();
  initComposeGold();
  initSkillGuide();
  initPathfinder();
  initRelics();
  initRowGuard();
  initSendItems();
  initStoreWiki();
  initPlayerNotes();
  initNotepad();
  initPortalSearch();
  initGearBuilder();
  initCombatSets();
  initBlueprints();
  initMasterMap();
  initMedalData();
  initMedalTips();
  initBestiary();
  initQuickBuffPopup();
  installAutobreak();
  installSettingsui();
  initFstTab();
  installBackpack();
}
