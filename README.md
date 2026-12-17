# MaxStock

Suivi d'une collection de cartes Pokémon **japonaises de la série e** (E1 à E5, plus Pokémon Card ★VS) : achats, binder, ventes et marges.
L'app est une seule page (`index.html`) servie par GitHub Pages, installable sur l'écran d'accueil du téléphone.

- **Données** : projet Supabase dédié (`supabase/schema.sql`). La table n'est lisible que par la fonction `api()`, qui vérifie la clé de l'app.
  La clé arrive une fois par le lien d'installation (`…/cartes-e/#k=…`) puis reste sur le téléphone.
- **Cartes** : `e.json` (636 cartes : Base Expansion Pack, The Town on No Map, Wind from the Sea, Split Earth, Mysterious Mountains, Pokémon Card ★VS ; images de ★VS dans `vs/` (scans Pokellector, TCGdex n'en a pas)),
  construit par `tools/` depuis TCGdex et Bulbapedia. TCGdex n'a pas d'image des cartes japonaises : l'app montre la même carte
  en français (Expédition, Aquapolis) ou en anglais (Skyridge).
- **Robot** : `.github/workflows/keep-alive.yml` interroge la base chaque jour pour que Supabase ne la mette pas en pause.
- **Sauvegardes** : chaque nuit dans `private.backups` (60 jours). Restaurer : `select private.restore('<taken_at>');`

Reconstruire `e.json` : `node tools/fetch.mjs raw.json`, récupérer les pages Bulbapedia (Expedition, Aquapolis, Skyridge) en `bp_*.json`,
puis `node tools/match.mjs` et `node tools/build.mjs index.html`.
