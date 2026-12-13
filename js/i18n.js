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
    "Conception d'absorbeurs acoustiques à métamatériaux imprimables en 3D": 'Design 3D-printable acoustic metamaterial absorbers',
    "Réseaux de canaux quart d'onde repliés en labyrinthe — physique validée contre Cai 2014, Gao 2020 et Yang 2017": 'Folded quarter-wave channel mazes — physics validated against Cai 2014, Gao 2020 and Yang 2017',
    "Projet expérimental : les prédictions sont théoriques. Les tolérances d'impression, l'assemblage et la porosité du matériau influencent les résultats réels. L'auteur n'est pas responsable des résultats.": 'Experimental project: predictions are theoretical. Print tolerances, assembly and material porosity affect real-world results. The author is not responsible for the results.',
    'Application de Sylvain Paquette': 'Application by Sylvain Paquette',
    'Envoyer un courriel à Sylvain Paquette': 'Email Sylvain Paquette',
    'Merci de me rapporter tout problème ou piste d\u2019amélioration par courriel.': 'Please report any problems or suggestions for improvement by email.',
    "Merci de me rapporter tout problème ou piste d'amélioration par courriel.": 'Please report any problems or suggestions for improvement by email.',
    'Configurateur': 'Configuration',
    'La conception se met à jour automatiquement lorsque vous modifiez les paramètres.': 'The design updates automatically when parameters change.',
    "Configuration de l'absorbeur": 'Absorber configuration',
    'Disque en bout de conduit (derrière un tweeter)': 'Duct-loaded disc (behind a tweeter)',
    'Panneau en incidence normale (pièce / enceinte)': 'Normal-incidence panel (room / enclosure)',
    "Le mode conduit reproduit le principe du KEF MAT : l'adaptation se fait sur la section du conduit.": 'Duct mode follows the KEF MAT principle: impedance is matched to the duct cross-section.',
    'Fréquence basse de la bande (Hz)': 'Lower band frequency (Hz)',
    'Fréquence haute de la bande (Hz)': 'Upper band frequency (Hz)',
    'Diamètre du disque / de la face (mm)': 'Disc / face diameter (mm)',
    'Diamètre du conduit (mm)': 'Duct diameter (mm)',
    "La sortie arrière du moteur ou du guide d'onde qui alimente l'absorbeur.": 'The rear outlet of the driver or waveguide feeding the absorber.',
    'Facteur de pertes': 'Loss factor',
    '1 = parois lisses | 1,5 ≈ rugosité FDM | 3 ≈ mousse dans les canaux': '1 = smooth walls | 1.5 ≈ FDM roughness | 3 ≈ foam in the channels',
    'Largeur des canaux (mm)': 'Channel width (mm)',
    '0 = optimisation automatique de la largeur.': '0 = automatic width optimization.',
    "Contraintes d'impression": 'Printer constraints',
    'Canal minimal imprimable (mm)': 'Smallest printable channel (mm)',
    'Épaisseur des parois (mm)': 'Wall thickness (mm)',
    '0,8 mm = deux passes de buse 0,4 mm.': '0.8 mm = two passes of a 0.4 mm nozzle.',
    'Épaisseur des plaques (mm)': 'Plate thickness (mm)',
    'Côté du plateau (mm)': 'Print bed size (mm)',
    'Résultats': 'Results',
    "Courbe d'absorption": 'Absorption curve',
    'Labyrinthe 2D': '2D maze',
    'Vue 3D': '3D view',
    'Coupe de construction — faites glisser pour voir l\u2019intérieur, couche par couche': 'Construction cutaway — drag to look inside, layer by layer',
    'Coupe de construction — faites glisser pour voir l\'intérieur, couche par couche': 'Construction cutaway — drag to look inside, layer by layer',
    'Plaque de fond': 'Bottom plate',
    'Couche des canaux': 'Channel layer',
    'Plaque de face percée': 'Pierced face plate',
    'Rotation : glisser | Zoom : molette | Déplacement : clic droit': 'Rotate: drag | Zoom: wheel | Pan: right-click',
    'Télécharger le STL': 'Download STL',
    "Physique : conduits viscothermiques de Stinson (1991) · Yang, Chen, Fu & Sheng,": 'Physics: Stinson (1991) visco-thermal ducts · Yang, Chen, Fu & Sheng,',
    ', Mater. Horiz. 4, 673 (2017) · limite de causalité intégrée. Ce projet n\u2019est affilié ni à KEF ni à AMG ; il implémente la physique publiée.': ', Mater. Horiz. 4, 673 (2017) · built-in causality limit. This project is not affiliated with KEF or AMG; it implements the openly published physics.',
    ", Mater. Horiz. 4, 673 (2017) · limite de causalité intégrée. Ce projet n'est affilié ni à KEF ni à AMG ; il implémente la physique publiée.": ', Mater. Horiz. 4, 673 (2017) · built-in causality limit. This project is not affiliated with KEF or AMG; it implements the openly published physics.',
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
            tr("Courbe d'absorption prédite", 'Predicted absorption curve'));
        document.getElementById('maze').setAttribute('aria-label',
            tr('Aperçu 2D du labyrinthe', '2D maze preview'));
        document.getElementById('view3d').setAttribute('aria-label',
            tr('Vue 3D interactive de la pièce', 'Interactive 3D view of the part'));
        document.dispatchEvent(new Event('languagechange'));
    });
});
