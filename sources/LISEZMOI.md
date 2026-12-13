# Appli « Révisions ST2S » : sources

- `data.js` : groupes, chapitres (`THEMES` : un cours et 3 QCM de diagnostic chacun), arborescence du programme officiel (`BO` : grand thème > sous-thème > notion, programmes BPH 2019), cartes (`CARDS`) et test diagnostique (`DIAG`, 3 QCM par chapitre).
- `cours/<id du thème>.html` : un cours par thème (fragment HTML, schémas SVG faits main). Un fichier présent = cours visible.
- `app.js`, `app.css`, `body.html` : l'appli (reprise de l'appli agrég de Chloé).
- `build.py` : assemble `dist/artifact.html` (aperçu claude.ai, https://claude.ai/artifact/5TydboAZtc419C9nY83wFC) et `dist/site/` (version installable : index.html, sw.js, manifest, icônes).
- `site/` et `revisions-st2s-site.zip` : dernière version construite, prête à héberger.

Règles pour ajouter du contenu sans perdre la progression des élèves :
- ne jamais changer l'id d'un thème, d'une notion ou d'une carte publiés ; nouvelles cartes à la suite (`pat-26`…) ;
- chaque carte porte `t` (son chapitre) et `n` (sa notion du BO) ; `build.py` refuse une carte sans notion valide ;
- ne pas changer `LS_KEY` (`st2s-revisions-v1`) ;
- ajouter 3 questions `DIAG` pour chaque nouveau thème : les élèves déjà testés se voient proposer un mini-test ;
- reconstruire (`python3 build.py`), republier l'artifact et remplacer les fichiers du site hébergé à la même adresse.

Contenu au 08/12/2026 (programmes de 2019) :
- terminale : agents pathogènes, antibiotiques et antibiorésistance, soi et non-soi, grippe (immunité innée), grippe (immunité adaptative et vaccination), le sang, glycémie et diabètes ;
- première : organisation du corps humain, squelette et radiographie, système nerveux, imagerie et AVC, influx nerveux et contraction musculaire, aliments et équilibre alimentaire, appareil digestif, cœur et circulation, explorations et pathologies cardiovasculaires, appareil respiratoire.
396 cartes, 48 questions de diagnostic.

Classe de l'élève : réglage `settings.level` (`bph1`, `bphT` ou `all`). Un nouvel élève choisit à la première ouverture ; un élève qui avait déjà de la progression est mis en terminale. Les nouvelles cartes, le diagnostic et les listes de thèmes suivent ce choix ; les cartes déjà commencées continuent d'être revues.

Révision « à la carte » (13/12/2026) : l'onglet S'entraîner présente le programme officiel (thèmes 1 à 9 du BO, puis sous-thèmes et notions). L'élève coche des notions, un sous-thème ou un thème entier, puis lance une session de 20 cartes (à revoir d'abord, puis nouvelles en alternant les notions). La sélection est gardée sur l'appareil (`state.pick`). L'onglet Apprendre range les cours par thème du BO.
