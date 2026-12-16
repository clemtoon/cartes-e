// Construit e.json (cartes japonaises E1–E5) et les tables à coller dans index.html (image, type, Édition 1).
import { readFileSync, writeFileSync } from 'node:fs';
const o = JSON.parse(readFileSync('matched.json'));
const html = readFileSync(process.argv[2], 'utf8');
const DEX = /const DEX = '([^']+)'/.exec(html)[1].split(',');
const FR = { 'Energy Charge': "Charge d'énergie", 'Buried Fossil': 'Fossile enfoui', 'Hyper Potion': 'Hyper potion', 'Desert Shaman': 'Chaman du désert', Oracle: 'Oracle',
  'Underground Expedition': 'Expédition souterraine', 'Crystal Shard': 'Éclat de cristal', 'Star Piece': "Morceau d'étoile", 'Underground Lake': 'Lac souterrain',
  'Mirage Stadium': 'Stade mirage', 'Fast Ball': 'Speed Ball', 'Friend Ball': 'Copain Ball', 'Lure Ball': 'Appât Ball', 'Relic Hunter': 'Chasseuse de reliques',
  Fisherman: 'Pêcheur', 'Apricorn Maker': 'Artisan Noigrume', 'Ancient Ruins': 'Ruines antiques', 'Mystery Zone': 'Zone mystère', 'Cyclone Energy': 'Énergie cyclone',
  'Mystery Plate': 'Plaque mystère', 'Miracle Sphere': 'Sphère miracle', 'Bounce Energy': 'Énergie rebond', 'Retro Energy': 'Énergie rétro' };
const frOf = x => x.dex ? DEX[x.dex - 1] : x.frName || FR[x.en] || FR[x.en.replace(/ [αβγδ]$/, '')] && FR[x.en.replace(/ [αβγδ]$/, '')] + x.en.slice(-2) || x.en;
const T = { Grass: 'G', Fire: 'R', Water: 'W', Lightning: 'L', Psychic: 'P', Fighting: 'F', Darkness: 'D', Metal: 'M', Colorless: 'C', Trainer: 'T', Energy: 'E' };
const R = { Common: 'C', Uncommon: 'U', Rare: 'R', 'Rare Holo': 'H', 'SuperRare Holo': 'H' };
const sets = { E1: 'Base Expansion Pack', E2: 'The Town on No Map', E3: 'Wind from the Sea', E4: 'Split Earth', E5: 'Mysterious Mountains' };
const cards = {}, img = {}, types = {}, ed1 = [];
for (const x of o) {
  const path = 'e/' + x.set + '/' + x.n;
  (cards[x.set] = cards[x.set] || []).push([x.n, frOf(x), path, R[x.rar] || 'C']);
  if (x.img) img[x.set + '/' + x.n] = x.img;
  (types[x.set] = types[x.set] || {})[x.n] = T[x.type] || (x.dex ? 'C' : 'T');
  if (x.ed1) ed1.push(x.set + '/' + x.n);
  if (!R[x.rar] || !T[x.type]) console.log('?', x.set, x.n, x.rar, x.type);
}
writeFileSync('e.json', JSON.stringify({ sets, cards }));
writeFileSync('tables.js', 'const E_IMG = ' + JSON.stringify(img) + ';\nconst E_TYPES = ' + JSON.stringify(types) + ';\nconst E_ED1 = new Set(' + JSON.stringify(ed1) + ');\n');
console.log(Object.values(cards).flat().slice(0, 3), Object.values(cards).flat().filter(c => /[a-z]/.test(c[1]) && /^[A-Z][a-z]+ [A-Z]/.test(c[1])).map(c => c[1]));
