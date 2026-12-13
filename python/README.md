# Moteur de calcul — absorbeurs à métamatériaux

**Archive historique** : ce prototype Python conserve les anciens modes et
ne représente pas le calculateur web actuel, qui dimensionne un absorbeur
ouvert sur l'air du caisson à partir de la surface de sa face. Les exemples et
résultats ci-dessous décrivent uniquement l'ancien prototype.

## Fichiers

- `metamat_engine.py` — physique : pertes thermovisqueuses (Zwikker-Kosten circulaire,
  fente, rectangulaire Stinson semi-analytique), quart d'onde avec correction
  d'extrémité et facteur de pertes, réseau parallèle + écran résistif, limite de
  causalité, règles de conception Yang/Sheng (accord log, rayon critique).
- `validation.py` — comparaisons exploratoires avec la littérature :
  cohérence carré/circulaire, Cai 2014 (couplage critique 4,85 mm), Gao 2020
  (positions des pics ±4 %), Yang 2017 (tubes vides + mousse ×3,3, d_min causal).
  Ce sont des comparaisons historiques approximatives, avec des hypothèses
  propres à chaque cas, et non une validation expérimentale indépendante du
  calculateur actuel ni de ses pièces imprimées ; voir
  [le protocole de validation](../docs/VALIDATION.md).
- `generator.py` — générateur paramétrique, deux modes :
  - `duct` : absorbeur en bout de conduit (type KEF MAT) ;
  - `panel` : panneau en incidence normale (supercellule répétée, type Yang).
- `layout.py` — repliement géométrique : spirale d'Archimède segmentée
  (chaque canal = un segment de piste avec cloison et bouche sur la face),
  aperçu 2D PNG et export STL (3 solides étanches : fond, canaux, face percée).
- `demo_generateur2.py` — trois exemples (MAT-like, panneau 400-4000 Hz,
  panneau 250-1200 Hz).
- `demo_stl.py` — chaîne complète : conception -> labyrinthe -> `absorbeur_mat.stl`
  (Ø 100 x 4,4 mm, 35 canaux, piste 242/247 cm) + `labyrinthe_mat.png`.

## Usage

```bash
python validation.py        # reproduit les résultats publiés
python demo_generateur2.py  # trois conceptions types + demo_generateur.png
```

```python
from generator import design_absorber
d = design_absorber(620, 5000, mode="duct", D=100e-3, duct_diameter=14e-3,
                    loss_factor=1.5)
print(d.summary())
alpha = d.absorption(freqs)   # courbe prédite
```

## Résultat marquant

En mode historique `duct` (conduit Ø 14 mm, disque Ø 100 mm, 620–5000 Hz),
le prototype rapportait 35 canaux de 2 mm et un α moyen calculé de 0,95.
Ce résultat idéal ne valide ni une géométrie fabriquée ni les performances
d'un produit commercial.

## Limites connues (v1)

- Repliement : une seule couche de canaux (si la piste ne suffit pas,
  augmenter D ou la largeur de canal) ; pas encore de serpentin pour le
  mode `panel` ni d'empilement multi-couches avec puits verticaux.
- `loss_factor` est un paramètre empirique à calibrer sur impressions réelles ;
  les effets des coins sur la longueur acoustique restent à mesurer.
- Incidence normale uniquement (pas de champ diffus).
- Dépendances : numpy, scipy, matplotlib, shapely, trimesh, mapbox-earcut.
