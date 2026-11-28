// ---------------------------------------------------------------- links to the Fallen Sword wiki and the official guide
const WIKI = 'https://wiki.fallensword.com/index.php';
const GUIDE = 'https://guide.fallensword.com/index.php';

// the wiki page of that name (items, creatures, quests, shops, zones...: their pages have their names)
export const wikiUrl = (name) => WIKI + '/' + encodeURIComponent(name.replace(/ /g, '_')).replace(/%28/g, '(').replace(/%29/g, ')').replace(/%2C/g, ',').replace(/%27/g, "'");
// for what may have no page: opens it when there is one, and the wiki's search results when not
export const wikiSearchUrl = (name) => WIKI + '?title=Special%3ASearch&go=Go&search=' + encodeURIComponent(name);

// kind: 'item' (recipes too), 'creature', 'quest' or 'shop'
export const guideUrl = (kind, id) => GUIDE + '?cmd=' + kind + 's&subcmd=view&' + kind + '_id=' + Number(id);
export const guideSetUrl = (id) => GUIDE + '?cmd=items&search_set_id=' + Number(id);
