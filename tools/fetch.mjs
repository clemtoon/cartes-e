// Télécharge les cartes TCGdex : japonaises E1–E5 et anglaises e-Card (pour les images).
import { writeFileSync } from 'node:fs';
const out = process.argv[2];
const get = async u => { for (let i = 0; i < 4; i++) { try { const r = await fetch(u); if (r.ok) return r.json(); if (r.status === 404) return null; } catch (e) {} await new Promise(r => setTimeout(r, 1000 * (i + 1))); } throw new Error(u); };
async function pool(items, n, fn) { const res = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; res[k] = await fn(items[k]); } })); return res; }
const data = { ja: {}, en: {} };
for (const s of ['E1', 'E2', 'E3', 'E4', 'E5']) {
  const set = await get('https://api.tcgdex.net/v2/ja/sets/' + s);
  data.ja[s] = { name: set.name, cards: await pool(set.cards, 8, c => get('https://api.tcgdex.net/v2/ja/cards/' + c.id)) };
  console.log(s, set.cards.length);
}
for (const s of ['ecard1', 'ecard2', 'ecard3', 'wp', 'np']) {
  const set = await get('https://api.tcgdex.net/v2/en/sets/' + s); if (!set) continue;
  data.en[s] = { name: set.name, cards: await pool(set.cards, 8, c => get('https://api.tcgdex.net/v2/en/cards/' + c.id)) };
  console.log(s, set.cards.length);
}
writeFileSync(out, JSON.stringify(data));
