/* Audio Metamaterial Calculator — bilingual FR/EN support.
 * Same mechanism as the JMLC horn calculator: French is the source
 * language in the HTML; a TreeWalker collects translatable text nodes and
 * the toggle swaps them. Dynamic strings use tr(fr, en). */
let currentLanguage = 'fr';

function tr(fr, en) {
    return currentLanguage === 'en' ? en : fr;
}

const englishText = {
    'Calculateur de métamatériaux audio': 'Audio Metamaterial Calculator',
    "Absorbeur acoustique à métamatériau à installer dans le caisson derrière un woofer": 'Acoustic metamaterial absorber for installation inside the enclosure behind a woofer',
    "Canaux quart d'onde repliés — modèle de panneau théorique, sans simulation du haut-parleur ni de la caisse": 'Folded quarter-wave channels — theoretical panel model without driver or enclosure simulation',
    "Projet expérimental : les prédictions sont théoriques. Les tolérances d'impression, l'assemblage et la porosité du matériau influencent les résultats réels. L'auteur n'est pas responsable des résultats.": 'Experimental project: predictions are theoretical. Print tolerances, assembly and material porosity affect real-world results. The author is not responsible for the results.',
    'Application de Sylvain Paquette': 'Application by Sylvain Paquette',
    'Envoyer un courriel à Sylvain Paquette': 'Email Sylvain Paquette',
    'Merci de me rapporter tout problème ou piste d\u2019amélioration par courriel.': 'Please report any problems or suggestions for improvement by email.',
    "Merci de me rapporter tout problème ou piste d'amélioration par courriel.": 'Please report any problems or suggestions for improvement by email.',
    'Configurateur': 'Configuration',
    'Choisir un outil': 'Choose a tool',
    'Absorption acoustique': 'Acoustic absorption',
    'Diffusion acoustique': 'Acoustic diffusion',
    'Outil en développement. Le concept et son modèle seront étudiés ultérieurement.': 'Tool under development. The concept and its model will be studied later.',
    'Absorbeur expérimental en plaques assemblées': 'Experimental assembled-plate absorber',
    'Un exemple initial est chargé. La conception se met à jour automatiquement lorsque vous modifiez les paramètres.': 'A starting example is loaded. The design updates automatically when parameters change.',
    'Unité de longueur': 'Length unit',
    'Millimètres (mm)': 'Millimetres (mm)',
    'Pouces (in)': 'Inches (in)',
    "L'absorbeur est ouvert dans le caisson. Le dégagement et la ventilation du woofer doivent être vérifiés séparément.": 'The absorber opens into the enclosure. Woofer clearance and ventilation must be checked separately.',
    'Objectif de conception': 'Design objective',
    'Bande de fréquences': 'Frequency band',
    'Pics personnalisés': 'Custom peaks',
    "Cliquez sur le graphique pour ajouter un pic (10 maximum), puis déplacez son repère horizontalement. Les champs ci-dessous permettent aussi l'édition au clavier.": 'Click the graph to add a peak (maximum 10), then drag its marker horizontally. The fields below also support keyboard editing.',
    "De 50 à 20 000 Hz ; Q de 0,5 à 50. Q = fréquence centrale / largeur en Hz. Les zones visées ne garantissent pas la forme ou le Q de la réponse calculée ; l'absorption ailleurs n'est pas pénalisée.": 'From 50 to 20,000 Hz; Q from 0.5 to 50. Q = centre frequency / bandwidth in Hz. Target regions do not guarantee the shape or Q of the calculated response; absorption elsewhere is not penalized.',
    'Ajouter un pic': 'Add a peak',
    "Rouge : pics indicatifs à hauteur 1, de largeur à mi-hauteur fréquence / Q ; leur forme n'est pas imposée au solveur. Vert : absorption théorique calculée. Le clic choisit la fréquence ; sa hauteur n'est pas une cible.": 'Red: illustrative peaks with height 1 and half-height width frequency / Q; their shape is not imposed on the solver. Green: calculated theoretical absorption. Clicking selects frequency; its height is not a target.',
    'Fréquence basse de la bande (Hz)': 'Lower band frequency (Hz)',
    'Fréquence haute de la bande (Hz)': 'Upper band frequency (Hz)',
    'Échelle logarithmique : de 50 Hz à 20 000 Hz ; écart supérieur à 10 %.': 'Logarithmic scale: 50 Hz to 20,000 Hz; separation greater than 10%.',
    'Forme de la face': 'Face shape',
    'Cercle': 'Circle',
    'Carré': 'Square',
    'Rectangle': 'Rectangle',
    'Diamètre du disque / de la face': 'Disc / face diameter',
    'Largeur de la face': 'Face width',
    'Hauteur de la face': 'Face height',
    'Maximum 24 pouces (609,6 mm) par côté, repères inclus. Prévoir la marge nécessaire sur le plateau.': 'Maximum 24 inches (609.6 mm) per side, including raised marks. Allow the necessary bed clearance.',
    'Facteur de pertes': 'Loss factor',
    '1 = parois lisses | 1,5 ≈ rugosité FDM | 3 ≈ mousse dans les canaux': '1 = smooth walls | 1.5 ≈ FDM roughness | 3 ≈ foam in the channels',
    'Largeur des canaux': 'Channel width',
    'Automatique': 'Automatic',
    'Manuelle': 'Manual',
    'Largeur choisie :': 'Selected width:',
    'Calcul parallèle (Web Workers)': 'Parallel calculation (Web Workers)',
    'Prototype monobloc à trajets repliés': 'Folded-path monolithic prototype',
    'Prototype expérimental en disques assemblés': 'Experimental assembled-disc prototype',
    "Profondeur maximale de l'assemblage": 'Maximum assembled depth',
    '0 = sans limite. Prévoir séparément le dégagement et la ventilation du haut-parleur.': '0 = no limit. Allow separately for driver clearance and ventilation.',
    'Numéro de la plaque à imprimer': 'Plate number to print',
    "Chaque plaque intérieure doit avoir au moins 4,8 mm d'épaisseur totale pour conserver une paroi entre les logements borgnes.": 'Each interior plate must be at least 4.8 mm thick overall to retain a web between its blind sockets.',
    'Télécharger cette plaque STL': 'Download this plate STL',
    'Télécharger les pièces STEP (.zip)': 'Download parts as STEP (.zip)',
    "Annuler l'export STEP": 'Cancel STEP export',
    'Le ZIP contient un STEP par plaque et un modèle de pion à dupliquer ; son nom indique le nombre total à imprimer. La génération peut prendre plusieurs minutes.': 'The ZIP contains one STEP per plate and one pin model to duplicate; its filename indicates the total quantity to print. Generation may take several minutes.',
    "Imprimer les plaques à plat, gorges vers le haut ; si un couvercle arrière est présent, l'imprimer face pleine sur le plateau. Assembler les plaques numérotées en retournant les paires autour de l'axe X, puis retourner le couvercle s'il est présent. Aligner les flèches. Prévoir les pions séparés de Ø 3 × 4 mm indiqués pour chaque jonction, dans des logements borgnes de Ø 3,4 mm et de 2,1 mm de profondeur. Leur jeu axial nominal est de 0,2 mm : ils ne sont pas exactement autocentrés. Tester l'ajustement et l'impression des logements avec votre filament. Coller et étanchéifier sans obstruer les canaux.": 'Print plates flat with grooves facing up; if a rear cap is present, print it with its solid face on the bed. Assemble numbered plates in order, flipping even-numbered plates around the X axis, then flip the cap if present. Align the arrows. Use the indicated number of separate Ø 3 × 4 mm pins per joint in blind sockets of Ø 3.4 mm and 2.1 mm depth. Their nominal axial play is 0.2 mm: they are not exactly self-centering. Test socket printing and fit with your filament. Glue and seal without blocking channels.',
    'Afficher uniquement le canal le plus long': 'Show only the longest channel',
    "Répartit l'optimisation acoustique entre plusieurs workers. La construction CAO est indépendante.": 'Distributes acoustic optimization across multiple workers. CAD construction is separate.',
    "Contraintes d'impression": 'Printer constraints',
    "Activer les contraintes d'impression": 'Enable printer constraints',
    "Sans limites d'imprimante : optimisation de 1 à 6 mm (maximum 1 000 canaux). Parois : 0,8 mm ; plaques : 1,2 mm, comme hypothèses géométriques.": 'Without printer limits: optimization from 1 to 6 mm (maximum 1,000 channels). Walls: 0.8 mm; plates: 1.2 mm, as geometric assumptions.',
    'Canal minimal imprimable': 'Smallest printable channel',
    'Épaisseur des parois': 'Wall thickness',
    '0,8 mm = deux passes de buse 0,4 mm.': '0.8 mm = two passes of a 0.4 mm nozzle.',
    'Épaisseur des plaques': 'Plate thickness',
    'Côté du plateau': 'Print bed size',
    'Résultats': 'Results',
    'Absorption théorique du panneau': 'Theoretical panel absorption',
    "Incidence normale idéale sur le panneau, pas une prédiction de l'absorption ou de la réponse du caisson.": 'Ideal normal incidence on the panel, not a prediction of enclosure absorption or response.',
    'Labyrinthe 2D': '2D maze',
    'Plaque à visualiser': 'Plate to view',
    'Face à visualiser': 'Face to view',
    'Face avant — côté entrée': 'Front face — inlet side',
    'Face arrière — côté fond': 'Rear face — back side',
    "Faces vues depuis l'extérieur de la plaque, dans son orientation assemblée.": 'Faces viewed from outside the plate in its assembled orientation.',
    'Vue 3D': '3D view',
    'Vue 3D affichée': 'Displayed 3D view',
    'Pièces': 'Parts',
    'Trajets théoriques': 'Theoretical paths',
    'Coupe — faites glisser pour explorer l\'intérieur': 'Cutaway — drag to explore inside',
    'Séparation des éléments — assemblés ↔ vue éclatée': 'Part separation — assembled ↔ exploded view',
    'Plaque de fond': 'Bottom plate',
    'Couche des canaux': 'Channel layer',
    'Plaque de face percée': 'Pierced face plate',
    'Rotation : glisser | Zoom : molette | Déplacement : clic droit': 'Rotate: drag | Zoom: wheel | Pan: right-click',
    'Télécharger le STL': 'Download STL',
    'Contenu du STEP': 'STEP contents',
    'Assemblé — 3 solides non fusionnés': 'Assembled — 3 unfused solids',
    'Télécharger le STEP': 'Download STEP',
    'Physique : canaux viscothermiques de Stinson (1991) · Yang, Chen, Fu & Sheng,': 'Physics: Stinson (1991) visco-thermal channels · Yang, Chen, Fu & Sheng,',
    ", Mater. Horiz. 4, 673 (2017). Le couplage au caisson n'est pas modélisé.": ', Mater. Horiz. 4, 673 (2017). Enclosure coupling is not modelled.',
};

document.addEventListener('DOMContentLoaded', () => {
    const walker = document.createTreeWalker(document.querySelector('.container'), NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) {
        const node = walker.currentNode;
        const text = node.nodeValue.trim();
        if (englishText[text]) nodes.push({ node, text, original: node.nodeValue });
    }
    const toggle = document.getElementById('language_toggle');
    toggle.addEventListener('click', () => {
        currentLanguage = currentLanguage === 'fr' ? 'en' : 'fr';
        document.documentElement.lang = currentLanguage;
        document.title = tr('Calculateur de métamatériaux audio', 'Audio Metamaterial Calculator');
        toggle.textContent = tr('English', 'Français');
        document.getElementById('audioatrium_home').setAttribute('aria-label',
            tr('AudioAtrium, site web (nouvel onglet)', 'AudioAtrium website (opens in a new tab)'));
        for (const item of nodes) {
            item.node.nodeValue = currentLanguage === 'fr'
                ? item.original : item.original.replace(item.text, englishText[item.text]);
        }
        document.getElementById('chart').setAttribute('aria-label',
            tr("Absorption théorique du panneau en incidence normale", 'Theoretical panel absorption at normal incidence'));
        document.getElementById('maze').setAttribute('aria-label',
            tr('Aperçu 2D du labyrinthe', '2D maze preview'));
        document.getElementById('disc_face_canvas').setAttribute('aria-label',
            tr('Vue de la face de la plaque sélectionnée', 'Selected plate face view'));
        document.getElementById('side_canvas').setAttribute('aria-label',
            tr('Vue de côté de la géométrie affichée', 'Side view of the displayed geometry'));
        document.getElementById('view3d').setAttribute('aria-label',
            tr('Vue 3D interactive de la pièce', 'Interactive 3D view of the part'));
        document.dispatchEvent(new Event('languagechange'));
    });
});
