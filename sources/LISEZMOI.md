# Appli « Révisions ST2S » : sources

- `data.js` : groupes, thèmes (calés sur les programmes officiels BPH et STSS 2019), cartes (`CARDS`) et test diagnostique (`DIAG`, 3 QCM par thème).
- `cours/<id du thème>.html` : un cours par thème (fragment HTML, schémas SVG faits main). Un fichier présent = cours visible.
- `app.js`, `app.css`, `body.html` : l'appli (reprise de l'appli agrég de Chloé).
- `build.py` : assemble `dist/artifact.html` (aperçu claude.ai, https://claude.ai/artifact/5TydboAZtc419C9nY83wFC) et `dist/site/` (version installable : index.html, sw.js, manifest, icônes).
- `site/` et `revisions-st2s-site.zip` : dernière version construite, prête à héberger.

Règles pour ajouter du contenu sans perdre la progression des élèves :
- ne jamais changer l'id d'un thème ou d'une carte publiés ; nouvelles cartes à la suite (`pat-26`…) ;
- ne pas changer `LS_KEY` (`st2s-revisions-v1`) ;
- ajouter 3 questions `DIAG` pour chaque nouveau thème : les élèves déjà testés se voient proposer un mini-test ;
- reconstruire (`python3 build.py`), republier l'artifact et remplacer les fichiers du site hébergé à la même adresse.

Contenu au 30/11/2026 : agents pathogènes, antibiotiques et antibiorésistance, soi et non-soi, grippe (immunité innée), grippe (immunité adaptative et vaccination). 131 cartes, 15 questions de diagnostic.
