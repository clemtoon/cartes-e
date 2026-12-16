import { readFileSync, writeFileSync } from 'node:fs';
const raw = JSON.parse(readFileSync('raw.json'));
const fr = Object.fromEntries(['ecard1','ecard2'].map(s => [s, Object.fromEntries(JSON.parse(readFileSync('fr_'+s+'.json')).cards.map(c => [c.localId, c.name]))]));
const BP = { E1: ['Expedition','Base Expansion Pack'], E2: ['Aquapolis','The Town on No Map'], E3: ['Aquapolis','Wind from the Sea'], E4: ['Skyridge','Split Earth'], E5: ['Skyridge','Mysterious Mountains'] };
const EN_OF = { E1: ['ecard1'], E2: ['ecard2'], E3: ['ecard2'], E4: ['ecard3'], E5: ['ecard3'] };
const bp = {};
for (const p of ['Expedition','Aquapolis','Skyridge']) {
  const w = JSON.parse(readFileSync('bp_'+p+'.json')).parse.wikitext;
  for (const e of w.matchAll(/\{\{Setlist\/nmentry\|([^|]+)\|\{\{TCG ID\|([^|]+)\|([^|}]+)(?:\|([^}]*))?\}\}\|([^|]*)\|([^|]*)\|([^|}]*)/g))
    (bp[e[2]] = bp[e[2]] || []).push({ num: e[1], name: e[3], disp: e[4], type: e[5], rar: e[7] });
}
const k = s => String(s||'').replace(/α/g,'alpha').replace(/β/g,'beta').replace(/γ/g,'gamma').replace(/δ/g,'delta').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
const en = Object.fromEntries(['ecard1','ecard2','ecard3'].map(s => [s, raw.en[s].cards.filter(Boolean)]));
const dmg = c => (c.attacks||[]).map(a => String(a.damage||'')).join('|');
const out = [], used = new Set(); const stats = { ok: 0, name: 0, none: 0, other: 0 };
for (const s of Object.keys(BP)) {
  const list = bp[BP[s][1]], ja = raw.ja[s].cards;
  list.forEach((b, i) => {
    const j = ja.find(c => +c.localId === +b.num.split('/')[0]) || {};
    const pick = sets => { let c = sets.flatMap(x => en[x]).filter(e => k(e.name) === k(b.name) || k(e.name) === k(b.disp));
      if (c.length > 1 && j.hp) { const h = c.filter(e => e.hp === j.hp); if (h.length) c = h; }
      if (c.length > 1) { const d = c.filter(e => dmg(e) === dmg(j)); if (d.length) c = d; }
      if (c.length > 1) { const holo = /Holo/.test(b.rar); const r = c.filter(e => /Holo/.test(e.rarity||'') === holo); if (r.length) c = r; }
      if (c.length > 1) { const lvl = x => /Holo/.test(x) ? 'H' : /Uncommon/.test(x) ? 'U' : /Rare/.test(x) ? 'R' : 'C'; const r = c.filter(e => lvl(e.rarity||'') === lvl(b.rar)); if (r.length) c = r; }
      if (c.length > 1) { const u = c.filter(e => !used.has(e.id)); if (u.length) c = u; }
      return c; };
    let c = pick(EN_OF[s]), where = 'ok';
    if (!c.length) { c = pick(['ecard1','ecard2','ecard3']); where = c.length ? 'other' : 'none'; }
    stats[where]++;
    const e = c[0]; if (e) used.add(e.id);
    out.push({ set: s, n: b.num.split('/')[0], en: b.name, type: b.type, rar: b.rar, dex: (j.dexId||[])[0] || 0,
      ed1: (j.variants_detailed||[]).some(v => (v.stamp||[]).includes('1st edition')),
      img: e ? (e.set.id === 'ecard3' ? 'en/ecard/ecard3/' : 'ecard/' + e.set.id + '/') + e.localId : '',
      frName: e && fr[e.set.id] ? fr[e.set.id][e.localId] : '', amb: c.length });
  });
}
console.log(stats, out.filter(o => o.amb > 1).length, 'ambigus');
console.log(out.filter(o => !o.img).map(o => o.set+'-'+o.n+' '+o.en+' '+o.rar).join('\n'));
writeFileSync('matched.json', JSON.stringify(out, null, 0));
