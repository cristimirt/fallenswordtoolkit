# Fallen Sword Toolkit

A userscript for [Fallen Sword](https://fallensword.com/) that improves the backpack, the Guild Store and other pages. Free and open source (MIT).

**Install:** open **https://cristimirt.github.io/fallenswordtoolkit/** and click Install (you need the [Tampermonkey](https://www.tampermonkey.net/) browser extension). What you install is a small loader; the toolkit itself is fetched from the site on every page load, so it updates by itself.

## What it does

- **Backpack:** search as you type, filters for level, set, rarity, craft, hell forge, guild tagged and more, item counts on the type icons, locked items. The bag icon of the top bar opens the backpack, with the same filters, sorting, locks and settings, and your components, in a window of its own on any game page: drag it by its title bar and keep using the page behind it. On your profile page, where the backpack already is, the icon scrolls to it.
- **Combat Sets:** the Combat Sets link of your profile opens a window with a panel laid out like your gear (what you wear, or the items of the set you pick), a searchable table of your sets with the ones that have fewer than 9 items marked incomplete, counters for saved, incomplete and maximum sets, buttons to save what you wear as a new set or over an existing one, to repair a set that lost items (equips it and the items that came back, then saves them over it), to use or delete one, and one that finds the maximum by saving temporary sets until the game refuses one.
- **Loadout Builder:** suggests complete loadouts from all the items in the game or your guild's tagged ones, by level, quality, the stats or enhancements that matter to you, and with or without complete sets. Exclude items or whole sets and regenerate, count items as fully hell forged and perfect crafted, save loadouts in the toolkit (your Combat Sets are not touched), export the ones you pick and import them elsewhere, see what each enhancement does by pointing at it, open any item's details (stats, craft and hell forge, set, where to get it, guide and wiki links) with the info button next to it, and compare two loadouts, or one with your equipped gear. Add any buff at the level you choose from a searchable list (so far counted: those that raise your base stats; Epic Craft and Epic Forge (with “Fully upgraded” on); those for a single piece, such as Enchant Weapon, Iron Fist or Cursed Ring; those that depend on your sets or item levels, such as Keen Edge, Smashing Hammer and the Coordinated and Balanced ones; and those that only act in a fight, which your profile doesn’t show, such as Constitution, Counter Attack, Fortitude, Chi Strike and the ones that move one stat to another, like Nightmare Visage; each added buff says whether it is counted). Totals can also include your base stats and your guild’s structures, relics and completed achievements, each with its own switch, so that the search does not chase an enhancement your guild already gives. The Customizer tab lets you build a loadout yourself or change one (starting empty, from your equipped gear, a search result or a saved loadout): × takes an item out, an empty slot opens a search by name, level, rarity, set and required stats or enhancements that shows what each item would add, started sets list what they still miss, and what you are editing is kept until you load another one.
- **Bestiary progress:** under every titan of the Scout Tower report (a tick, the kills still needed, or New), and next to every creature in the action list, the kills still needed to finish its Bestiary entry, with the kills so far and the next stage on hover. Kills are counted as you fight (with the Doubler or Titan Doubler) and checked against the Bestiary every 10 seconds.
- **Break down:** a button next to world loot, and an optional automatic break down with a log.
- **Guild Store:** a list or tile window with search, filters and sorting. Take or deposit several items at once, and take or recall items from other members.
- **Reward pages:** on the Loyalty and PvP Ladder rewards pages, the details of every item next to it, and search and type filters; on the Loyalty page, also buying several at once.
- **Per character:** the settings, item locks, windows, player notes and the message history are kept per character (by the name in the top bar), so players who share a browser do not see each other's. What an earlier version kept goes to the first character that opens the game after the update.
- **Private player notes:** write a note on a player's profile page that only you see; it also shows in the tooltip of the name (guild members, allies and other links to a profile). Kept in this browser, separately for each character.
- **Notepad tabs:** the game’s Notepad split into tabs that you can add, rename, delete and drag into another order, saved by its own button (50,000 characters in total); a tab can be switched to Formatted, for bold, italic, underline, colours, lists and clickable links, kept as light marks in the text. From the toolkit’s settings, a button saves them to a tab of the Notepad and another loads them, for another browser. A button on the Notepad backs up the Fallen Sword Helper’s settings to a tab, in the form its own Export or Load Settings page takes.
- **Relic Control list:** all the relics in one list, 50 to a page without loading the page again, sorted by name, level, guild or time held, and filtered by level, guild, controlled or not, and bonuses. Kept for a day, with a Refresh link and a switch to turn the keeping off.
- **Send Items:** the backpack's search, type icons, sort and filters over your items on the Player to Player Trading page, and the name under every item. A ticked item is never hidden.
- **Messages:** a Classic / Modern switch on the Messages page. Modern shows conversations, one per player with received and sent messages together, with search through all the text, search by player, a date range, unread, sorting and a quick reply. All pages are read once (a button, with a progress bar); the history is kept in your browser and new messages are added when you open the page. Classic is the game's own page, unchanged. With Live on, new messages show up within about a second while the view is in front.
- **Potion Bazaar:** the name and buffs of every potion under it, and buying several at once (the Helper's multi-buy is left to the Helper).
- **Composing:** when there is not enough gold to start or instantly finish a potion, one button withdraws what is missing from the bank and does it; or switch on Automatic Bank Withdrawal.
- **Arena Token Shop:** item names, and search and type filters.
- **Skills Guide:** every skill with its type, who can learn it, the potions that give it (with Guide, Wiki and, for potions that are not bound, Auction House buttons) and a bonus calculator.
- **Inventing:** every blueprint of every folder in one paged list, with the folders to pick from, search by name or ingredient, filters, sorting, what you have of each ingredient, inventing and moving from the list, and a star to keep a blueprint in Favorites as well.
- **Markets:** a searchable Buff Market, and search boxes and colour filters in the Auction House.
- **Bestiary:** on a creature’s page, hovering an enhancement says what it does; the creature and each of its drops have Guide and Wiki buttons; each known habitat shows the realm’s level and has Guide, Wiki and Path Finder buttons. On the Collection tab, a medal’s tooltip has the requirement, the reward and the state on separate rows.
- **Medals:** pointing at a medal on a profile, yours or someone else’s, or on the Medal Collection page also shows what it has rewarded and, below the highest rank, what it rewards at that one.
- **World map:** clicking a creature's row in the action list no longer attacks, only its attack icon does, or, with another switch, it opens the creature's info (the icon it would use is lit); a wiki button, Footprints kept after a reload, a Path Finder (with a switch for portals; it only uses maps of your level or lower), and a search box over the portal's list of destinations; on world maps, tooltips that sit under each place and show the zone's level.
- **Wiki editing:** on a wiki template’s page (or a sandbox copy of it), **Simulate template** shows a page that uses it as it would look with that text: the saved one, or, on the edit page, what is in the edit box, without saving.
- **Colour theme:** everything the toolkit draws has an orange look and a grayscale look. **Auto** (the default) follows the game: grayscale when you use the game's Grayscale theme, orange otherwise; Orange and Grayscale force one of them. It is a setting in the FST tab (General > Looks) and applies at once. The colours are CSS variables (`src/core/theme.js`, the greys in `src/core/themecolors.js`).
- **Quick Buff:** a draggable window with the buffs a target already has.
- **Also:** draggable sidebar widgets, and it works next to the Fallen Sword Helper.

Settings are in the **FST** tab of the game's Preferences page. To see a game page without the toolkit, add `toolkit=off` to its address.

## How it is built

The toolkit is ES modules under `src/`, bundled with esbuild into one file. A small userscript, the loader (`loader/fs_toolkit.user.js`), is all that is installed in Tampermonkey: on every page it reads `manifest.json` from the GitHub Pages site, imports the bundle it names and starts it.

| Path | What |
|---|---|
| `loader/fs_toolkit.user.js` | the loader (rarely changes; Tampermonkey updates it from the install page) |
| `src/main.js` | the entry point: starts every feature |
| `src/core/` | shared pieces: jQuery, dialogs, settings storage, requests to the game, tooltips, item data, item type buttons, the medals and their rewards, the toggle switch, windows and right-click menus, what the profile page's backpack and the backpack window share (filter panel, filter rules, locks, requests), search and multi-buy for the shops |
| `src/features/` | one module per feature: `backpack`, `actionlist` (break down button), `markets`, `bagwindow` (+ `bagcomponents` and `giftwindow`, which opens containers), `sidebars`, `wiki`, `wikisim` (runs on the wiki; the template filling is in `core/wikitemplate`), `bestiary`, `pathfinder` (+ `route`), `guildstore`, `loyalty`, `arenashop`, `bazaar`, `skillguide`, `gearbuilder` (+ `gearworker`, with the search in `core/gearsearch`), `blueprints`, `notifications`, `quickbuff`, `autobreak`, `medaltips`, `settingsui` (quick settings and the FST tab) |
| `tools/build.mjs` | builds `dist/`: the bundle, `manifest.json`, the loader and the install page |
| `tools/serve.mjs` | the development server (see below) |
| `data/gear.json` | every item and set of the official guide, with craft values and where each item is got, for the Loadout Builder (the format is described in `tools/make-gear-data.mjs`). To renew it: paste `tools/collect-gear.js` into the console of a guide page, download what `gearCollect.result()` returns, and run `node tools/make-gear-data.mjs <file>` |
| `tools/test-gearsearch.mjs` | checks the Loadout Builder's search against trying every build, on small made-up games |
| `tools/test-wikisim.mjs` | checks how the wiki's Simulate template fills a template |
| `tools/test-bonuses.mjs` | checks what the Loadout Builder reads from the guild's tooltips and how it is added to the gear |
| `.github/workflows/` | `deploy.yml` publishes `dist/` to GitHub Pages on every push to `main`; `check.yml` builds on pull requests |

`src/features/route.js` is generated by `tools/sync-helper.js` of the Fallen Sword Path Finder project (`node tools/sync-helper.js <path>/src/features/route.js`): edit the routing there, not in this copy.

## Developing and testing

```
npm install
npm run dev
```

(or run `dev-server.bat`). This builds the dev bundle, serves it on `http://127.0.0.1:8787/` (`PORT=1234 npm run dev` for another port) and builds again whenever a file in `src/` changes.

Tell the loader to use it, once, in the console of a game tab (`fallensword.com`, not `www`):

```js
localStorage.setItem('FST_dev_base', '8787')   // a port, host:port or a whole address
```

Reload the game page after each change. `localStorage.removeItem('FST_dev_base')` goes back to the published toolkit. Run `npm run check` before pushing.

## Releasing

Work on the `Dev` branch, open a pull request to `main`. A push to `main` builds and publishes the site (the build number is the workflow run number; every page load of a player picks up the new build). Raise `version` in `package.json` for a new toolkit version. The loader only needs a new `@version` when the loader itself changes. One-time setup: in the repository on GitHub, Settings > Pages > Source: **GitHub Actions**.
