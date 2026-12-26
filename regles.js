/* Les règles du blackjack. Ce fichier ne dessine rien : il mélange, distribue, compte et paie.
   Tout ce qui se voit à l'écran est dans jeu.js. */
(function (racine) {
  'use strict';

  const PART_DU_SABOT = 0.75; // on remélange quand les trois quarts des cartes sont sorties
  const MAINS_MAX = 4;        // on peut séparer jusqu'à avoir quatre mains

  /* Une carte, c'est un rang (1 = as, 11 = valet, 12 = dame, 13 = roi) et une couleur (0 à 3). */
  const valeur = (carte) => Math.min(carte.rang, 10);

  /* Compte une main. L'as vaut 11 tant que ça ne fait pas dépasser 21 : la main est alors « souple ». */
  function compter(cartes) {
    let points = 0;
    let as = false;
    for (const carte of cartes) {
      points += valeur(carte);
      if (carte.rang === 1) as = true;
    }
    const souple = as && points <= 11;
    return { points: souple ? points + 10 : points, souple };
  }

  const estBlackjack = (cartes) => cartes.length === 2 && compter(cartes).points === 21;

  /* Un nombre au hasard entre 0 et n - 1, sans favoriser aucun nombre. */
  function hasard(n) {
    const limite = Math.floor(2 ** 32 / n) * n;
    const tirage = new Uint32Array(1);
    do racine.crypto.getRandomValues(tirage); while (tirage[0] >= limite);
    return tirage[0] % n;
  }

  /* Un sabot neuf : toutes les cartes, puis un vrai mélange (chaque ordre a la même chance). */
  function nouveauSabot(nbJeux, alea = hasard) {
    const sabot = [];
    for (let jeu = 0; jeu < nbJeux; jeu++)
      for (let couleur = 0; couleur < 4; couleur++)
        for (let rang = 1; rang <= 13; rang++) sabot.push({ rang, couleur });
    for (let i = sabot.length - 1; i > 0; i--) {
      const k = alea(i + 1);
      [sabot[i], sabot[k]] = [sabot[k], sabot[i]];
    }
    return sabot;
  }

  const RIEN = { tirer: false, rester: false, doubler: false, separer: false, abandonner: false, assurer: false };

  /* La table : l'argent, le sabot, les cartes. Chaque coup renvoie la liste de ce qui s'est passé,
     dans l'ordre, pour que l'affichage puisse le rejouer carte par carte. */
  class Table {
    constructor({ solde = 1000, nbJeux = 4, alea } = {}) {
      this.solde = solde;
      this.nbJeux = nbJeux;
      this.alea = alea;
      this.phase = 'mise'; // 'mise', puis 'jeu', puis 'fin'
      this.banque = [];
      this.mains = [];
      this.active = 0;
      this.assurance = 0;
      this.bilan = 0;
      this.melanger();
    }

    melanger() {
      this.sabot = nouveauSabot(this.nbJeux, this.alea);
      this.sorties = 0;
      this.coupe = Math.round(this.sabot.length * PART_DU_SABOT);
    }

    changerJeux(nbJeux) {
      this.nbJeux = nbJeux;
      this.coupe = 0; // le nouveau sabot arrive à la prochaine main
    }

    piocher() {
      if (this.sorties >= this.sabot.length) this.melanger();
      return this.sabot[this.sorties++];
    }

    donner(i, suite) {
      const main = this.mains[i];
      const carte = this.piocher();
      main.cartes.push(carte);
      suite.push({ type: 'carte', main: i, carte });
      const { points } = compter(main.cartes);
      if (points > 21) main.etat = 'depassee';
      else if (points === 21) main.etat = 'restee';
    }

    donnerBanque(suite) {
      const carte = this.piocher();
      this.banque.push(carte);
      suite.push({ type: 'carte', banque: true, carte });
    }

    distribuer(mise) {
      if (this.phase === 'jeu' || !(mise > 0) || mise > this.solde) return [];
      const suite = [];
      if (this.sorties >= this.coupe) {
        this.melanger();
        suite.push({ type: 'melange' });
      }
      this.solde -= mise;
      this.phase = 'jeu';
      this.banque = [];
      this.mains = [{ cartes: [], mise, etat: 'en cours' }];
      this.active = 0;
      this.assurance = 0;
      this.donner(0, suite);
      this.donnerBanque(suite);
      this.donner(0, suite);
      if (estBlackjack(this.mains[0].cartes)) this.mains[0].etat = 'blackjack';
      this.continuer(suite);
      return suite;
    }

    /* Débarrasse la table pour choisir une autre mise. */
    ramasser() {
      if (this.phase === 'jeu') return;
      this.phase = 'mise';
      this.banque = [];
      this.mains = [];
      this.assurance = 0;
    }

    /* Les coups permis en ce moment. */
    permis() {
      const main = this.mains[this.active];
      if (this.phase !== 'jeu' || !main || main.etat !== 'en cours') return RIEN;
      const deuxCartes = main.cartes.length === 2;
      const peutRemiser = this.solde >= main.mise;
      const debut = deuxCartes && this.mains.length === 1;
      const contreAs = this.banque[0].rang === 1;
      return {
        tirer: true,
        rester: true,
        doubler: deuxCartes && peutRemiser,
        separer: deuxCartes && peutRemiser && this.mains.length < MAINS_MAX && valeur(main.cartes[0]) === valeur(main.cartes[1]),
        abandonner: debut && !contreAs,
        assurer: debut && contreAs && !this.assurance && this.solde >= main.mise / 2,
      };
    }

    jouer(coup) {
      if (!this.permis()[coup]) return [];
      const suite = [];
      const i = this.active;
      const main = this.mains[i];

      if (coup === 'tirer') this.donner(i, suite);
      if (coup === 'rester') main.etat = 'restee';
      if (coup === 'abandonner') main.etat = 'abandonnee';
      if (coup === 'assurer') {
        this.assurance = main.mise / 2;
        this.solde -= this.assurance;
        suite.push({ type: 'assurance' });
        return suite;
      }
      if (coup === 'doubler') {
        this.solde -= main.mise;
        main.mise *= 2;
        suite.push({ type: 'doubler', main: i });
        this.donner(i, suite);
        if (main.etat === 'en cours') main.etat = 'restee'; // une seule carte après un double
      }
      if (coup === 'separer') {
        this.solde -= main.mise;
        const as = main.cartes[0].rang === 1;
        this.mains.splice(i + 1, 0, { cartes: [main.cartes.pop()], mise: main.mise, etat: 'en cours' });
        suite.push({ type: 'separer', main: i });
        for (const k of [i, i + 1]) {
          this.donner(k, suite);
          if (as) this.mains[k].etat = 'restee'; // une seule carte sur chaque as
        }
      }
      this.continuer(suite);
      return suite;
    }

    /* Passe à la main suivante. S'il n'y en a plus, la banque joue et on paie. */
    continuer(suite) {
      while (this.active < this.mains.length && this.mains[this.active].etat !== 'en cours') this.active++;
      if (this.active < this.mains.length) suite.push({ type: 'active', main: this.active });
      else this.finir(suite);
    }

    finir(suite) {
      const enJeu = this.mains.some((m) => m.etat === 'restee');
      const naturel = this.mains[0].etat === 'blackjack';
      const menace = valeur(this.banque[0]) === 10 || this.banque[0].rang === 1;
      if (enJeu || this.assurance || (naturel && menace)) {
        suite.push({ type: 'banque' });
        this.donnerBanque(suite);
        while (enJeu && compter(this.banque).points < 17) this.donnerBanque(suite);
      }
      this.payer();
      this.phase = 'fin';
      suite.push({ type: 'fin' });
    }

    payer() {
      const banque = compter(this.banque).points;
      const blackjackBanque = estBlackjack(this.banque);
      let mises = this.assurance;
      let rendu = blackjackBanque ? this.assurance * 3 : 0;
      for (const main of this.mains) {
        const { points } = compter(main.cartes);
        let part; // ce qui revient au joueur, en nombre de fois la mise
        if (main.etat === 'abandonnee') part = 0.5;
        else if (main.etat === 'depassee') part = 0;
        else if (main.etat === 'blackjack') part = blackjackBanque ? 1 : 2.5;
        else if (blackjackBanque) part = 0;
        else if (banque > 21 || points > banque) part = 2;
        else part = points === banque ? 1 : 0;
        main.gain = main.mise * part - main.mise;
        mises += main.mise;
        rendu += main.mise * part;
      }
      this.solde += rendu;
      this.bilan = rendu - mises;
    }
  }

  /* La stratégie de base, calculée pour ces règles précises (4 à 8 jeux).
     Une lettre par carte de la banque, dans l'ordre 2 3 4 5 6 7 8 9 10 as.
     T tirer, R rester, S séparer, A abandonner (sinon tirer),
     D doubler (sinon tirer), d doubler (sinon rester). */
  const PAIRES = {
    1: 'SSSSSSSSS.', 2: 'SSSSSS....', 3: 'SSSSSS....', 4: '...SS.....',
    6: 'SSSSS.....', 7: 'SSSSSS....', 8: 'SSSSSSSS..', 9: 'SSSSS.SS..',
  };
  const DURS = {
    9: 'TDDDDTTTTT', 10: 'DDDDDDDDTT', 11: 'DDDDDDDDTT', 12: 'TTRRRTTTTT',
    13: 'RRRRRTTTTT', 14: 'RRRRRTTTAT', 15: 'RRRRRTTTAT', 16: 'RRRRRTTAAT',
  };
  const SOUPLES = {
    12: 'TTTTDTTTTT', 13: 'TTTDDTTTTT', 14: 'TTTDDTTTTT', 15: 'TTDDDTTTTT',
    16: 'TTDDDTTTTT', 17: 'TDDDDTTTTT', 18: 'RddddRRTTT',
  };

  function conseiller(cartes, carteBanque, permis) {
    const colonne = carteBanque.rang === 1 ? 9 : valeur(carteBanque) - 2;
    if (permis.separer && PAIRES[valeur(cartes[0])]?.[colonne] === 'S') return 'separer';
    const { points, souple } = compter(cartes);
    const code = (souple ? SOUPLES : DURS)[points]?.[colonne] ?? (points >= 17 ? 'R' : 'T');
    if (code === 'A') return permis.abandonner ? 'abandonner' : 'tirer';
    if (code === 'D') return permis.doubler ? 'doubler' : 'tirer';
    if (code === 'd') return permis.doubler ? 'doubler' : 'rester';
    return code === 'T' ? 'tirer' : 'rester';
  }

  racine.Blackjack = { Table, compter, estBlackjack, valeur, nouveauSabot, conseiller };
})(globalThis);
