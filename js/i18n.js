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
    'La conception se met à jour automatiquement lorsque vous modifiez les paramètres.': 'The design updates automatically when parameters change.',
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
    '0 = optimisation automatique de la largeur.': '0 = automatic width optimization.',
    'Calcul parallèle (Web Workers)': 'Parallel calculation (Web Workers)',
    'Prototype monobloc à trajets repliés': 'Folded-path monolithic prototype',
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
    'Vue 3D': '3D view',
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
        document.getElementById('side_canvas').setAttribute('aria-label',
            tr('Vue de côté de la géométrie affichée', 'Side view of the displayed geometry'));
        document.getElementById('view3d').setAttribute('aria-label',
            tr('Vue 3D interactive de la pièce', 'Interactive 3D view of the part'));
        document.dispatchEvent(new Event('languagechange'));
    });
});
