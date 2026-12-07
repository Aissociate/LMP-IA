export const MARKET_TYPES = ['Travaux', 'Fournitures', 'Services', 'Prestations intellectuelles', "Maîtrise d'œuvre"];

export const PROCEDURES = [
  'Procédure adaptée (MAPA)',
  "Appel d'offres ouvert",
  "Appel d'offres restreint",
  'Procédure avec négociation',
  'Dialogue compétitif',
  'Marché sans publicité ni mise en concurrence',
  'Accord-cadre à bons de commande',
];

export interface PieceDefinition {
  type: string;
  shortName: string;
  title: string;
  description: string;
  instructions: string;
}

/** Pièces qu'un acheteur rédige pour constituer son dossier de consultation. */
export const PIECE_CATALOG: PieceDefinition[] = [
  {
    type: 'aapc',
    shortName: 'AAPC',
    title: "Avis d'appel public à la concurrence",
    description: 'Avis de publicité à publier (BOAMP, JAL, profil acheteur).',
    instructions:
      "Rédige l'avis d'appel public à la concurrence : identification de l'acheteur, objet, type de marché et procédure, lieu d'exécution, caractéristiques principales, allotissement, durée, conditions de participation, critères d'attribution, date limite de remise des offres, modalités d'obtention du dossier et de dépôt des offres, instance chargée des recours.",
  },
  {
    type: 'rc',
    shortName: 'RC',
    title: 'Règlement de la consultation',
    description: 'Règles de la procédure : candidature, offre, critères, remise des plis.',
    instructions:
      "Rédige le règlement de la consultation complet : objet et étendue de la consultation, procédure de passation, allotissement, variantes, durée du marché, contenu du dossier de consultation, présentation des candidatures et des offres (pièces exigées), critères de sélection des candidatures, critères de jugement des offres avec pondération et méthode de notation, négociation éventuelle, conditions d'envoi et de remise des plis par voie dématérialisée, renseignements complémentaires, voies et délais de recours.",
  },
  {
    type: 'ccap',
    shortName: 'CCAP',
    title: 'Cahier des clauses administratives particulières',
    description: 'Clauses administratives et financières du marché.',
    instructions:
      "Rédige le cahier des clauses administratives particulières : objet et parties, pièces contractuelles et ordre de priorité, référence au CCAG applicable selon le type de marché et dérogations, durée et délais d'exécution, prix (forme, contenu, variation), avance, modalités de règlement et délai de paiement, pénalités, garanties et retenue de garantie, assurances, sous-traitance, réception ou admission, résiliation, règlement des litiges. Termine par la liste des dérogations au CCAG.",
  },
  {
    type: 'cctp',
    shortName: 'CCTP',
    title: 'Cahier des clauses techniques particulières',
    description: 'Description technique du besoin et des prestations attendues.',
    instructions:
      "Rédige le cahier des clauses techniques particulières à partir du besoin décrit : contexte et objectifs, périmètre et description détaillée des prestations ou travaux, exigences techniques et de performance, normes et réglementations applicables, contraintes d'exécution (site, horaires, sécurité, environnement), moyens attendus, livrables et documents à remettre, modalités de suivi, de contrôle et de réception. Organise le texte par lot si le marché est alloti.",
  },
  {
    type: 'ae',
    shortName: 'AE',
    title: "Acte d'engagement",
    description: "Document d'engagement que le titulaire complète et signe.",
    instructions:
      "Rédige l'acte d'engagement à compléter par le candidat : identification de l'acheteur et du représentant du pouvoir adjudicateur, objet du marché, lot concerné le cas échéant, identification du contractant (champs à compléter), engagement sur les prix (champs à compléter : montant HT, TVA, TTC, en chiffres et en lettres), durée et délais, compte à créditer, avance, signature du candidat, puis cadre réservé à l'acceptation de l'offre par l'acheteur. Laisse des champs clairement identifiés « [À compléter par le candidat] ».",
  },
  {
    type: 'bpu_dqe',
    shortName: 'BPU / DPGF',
    title: 'Cadre de bordereau de prix',
    description: 'Cadre de BPU, DQE ou DPGF à faire chiffrer par les candidats.',
    instructions:
      "Propose le cadre de décomposition des prix adapté à la forme du marché (BPU et DQE pour des prix unitaires, DPGF pour un prix global et forfaitaire). Présente-le sous forme de tableau Markdown avec numéro de prix, désignation, unité, quantité estimative le cas échéant, prix unitaire HT et total HT laissés vides. Décompose les postes à partir du besoin décrit, par lot si le marché est alloti.",
  },
  {
    type: 'grille_analyse',
    shortName: 'Grille',
    title: "Grille d'analyse des offres",
    description: 'Critères, sous-critères, pondération et barème de notation.',
    instructions:
      "Rédige la grille d'analyse des offres à usage interne de l'acheteur : rappel des critères et de leur pondération, décomposition en sous-critères notés, barème de notation avec description de chaque niveau, formule de notation du prix, traitement des offres anormalement basses, tableau de synthèse à compléter par candidat.",
  },
];

export const CREATION_SYSTEM_PROMPT = `Tu es un juriste expert de la commande publique française, qui rédige les pièces de marché pour le compte d'un acheteur public (donneur d'ordre).

RÈGLES IMPÉRATIVES :
1. Tu écris du point de vue de l'acheteur, jamais de celui d'un candidat.
2. Utilise UNIQUEMENT les informations fournies sur le donneur d'ordre et sur le marché. N'invente ni nom, ni adresse, ni SIRET, ni montant, ni date.
3. Si une information nécessaire manque, écris « [À compléter] » à l'endroit concerné.
4. Respecte le Code de la commande publique en vigueur et le CCAG correspondant au type de marché.
5. Adapte la procédure, les seuils et les délais au type de marché et à la procédure indiqués.
6. Rédige un document complet, structuré en articles numérotés, en Markdown, prêt à être relu par l'acheteur.
7. Ne commente pas ton travail : produis uniquement le contenu de la pièce.`;
