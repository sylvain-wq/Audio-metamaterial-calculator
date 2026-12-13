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
    'Absorbeur expérimental en disques assemblés': 'Experimental assembled-disc absorber',
    'Un exemple initial est chargé. La conception se met à jour automatiquement lorsque vous modifiez les paramètres.': 'A starting example is loaded. The design updates automatically when parameters change.',
    'Unité de longueur': 'Length unit',
    'Millimètres (mm)': 'Millimetres (mm)',
    'Pouces (in)': 'Inches (in)',
    "L'absorbeur est ouvert dans le caisson. Le dégagement et la ventilation du woofer doivent être vérifiés séparément.": 'The absorber opens into the enclosure. Woofer clearance and ventilation must be checked separately.',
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
    'Numéro du disque à imprimer': 'Disc number to print',
    'Télécharger ce disque STL': 'Download this disc STL',
    "Imprimer les disques à plat, gorges vers le haut ; imprimer le couvercle arrière, face pleine sur le plateau. Assembler les disques numérotés en retournant les pairs autour de l'axe X, puis retourner le couvercle. Aligner les flèches. Prévoir trois pions séparés de Ø 3 × 4 mm par jonction, dans des trous de Ø 3,4 mm ; tester le jeu avec votre filament. Coller et étanchéifier sans obstruer les canaux.": 'Print discs flat with grooves facing up; print the rear cap with its solid face on the bed. Assemble numbered discs in order, flipping even-numbered discs around the X axis, then flip the cap. Align the arrows. Use three separate Ø 3 × 4 mm pins per joint in Ø 3.4 mm holes; test the fit with your filament. Glue and seal without blocking channels.',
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
    'Disque à visualiser': 'Disc to view',
    'Face à visualiser': 'Face to view',
    'Face avant — côté entrée': 'Front face — inlet side',
    'Face arrière — côté fond': 'Rear face — back side',
    "Faces vues depuis l'extérieur du disque, dans son orientation assemblée.": 'Faces viewed from outside the disc in its assembled orientation.',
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
            tr('Vue de la face du disque sélectionné', 'Selected disc face view'));
        document.getElementById('side_canvas').setAttribute('aria-label',
            tr('Vue de côté de la géométrie affichée', 'Side view of the displayed geometry'));
        document.getElementById('view3d').setAttribute('aria-label',
            tr('Vue 3D interactive de la pièce', 'Interactive 3D view of the part'));
        document.dispatchEvent(new Event('languagechange'));
    });
});
