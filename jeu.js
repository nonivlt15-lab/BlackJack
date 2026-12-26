/* L'affichage : les cartes qui volent, les boutons, le solde, les réglages.
   Les règles sont dans regles.js, ce fichier ne fait que les montrer. */
(function () {
  'use strict';

  const { Table, compter, valeur, conseiller, estBlackjack } = window.Blackjack;
  const $ = (s) => document.querySelector(s);

  const SOLDE_DEPART = 1000;
  const CLE = 'blackjack-partie';
  // Durées en millièmes de seconde : le vol d'une carte, l'attente avant la suivante,
  // l'attente entre deux cartes de la banque, le mélange.
  const RYTHMES = {
    normale: { vol: 330, entre: 200, banque: 620, melange: 950 },
    rapide: { vol: 200, entre: 110, banque: 360, melange: 650 },
    eclair: { vol: 90, entre: 30, banque: 120, melange: 260 },
  };
  const LETTRES = ['', 'A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
  const RANGS_LUS = ['', 'as', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'valet', 'dame', 'roi'];
  const DESSINS = ['pique', 'coeur', 'trefle', 'carreau'];
  const COULEURS_LUES = ['pique', 'cœur', 'trèfle', 'carreau'];
  const SIGNES = { 1: 'oui', 0: 'egal', '-1': 'non' };
  const CONSEILS = { tirer: 'tirer', rester: 'rester', doubler: 'doubler', separer: 'séparer', abandonner: 'abandonner' };

  /* ---------- Ce qui est gardé sur l'appareil ---------- */

  function lire(cle) {
    try { return JSON.parse(localStorage.getItem(cle)) || {}; } catch { return {}; }
  }
  function ecrire(cle, contenu) {
    try { localStorage.setItem(cle, JSON.stringify(contenu)); } catch { /* navigation privée : on joue sans garder */ }
  }
  const garder = () => ecrire(CLE, { solde: table.solde, mise, reglages, stats });

  const garde = lire(CLE);
  const reglages = { vitesse: 'rapide', jeux: 4, conseil: false, sons: false, vibrations: true, ...garde.reglages };
  if (!RYTHMES[reglages.vitesse]) reglages.vitesse = 'rapide';
  if (![4, 6, 8].includes(reglages.jeux)) reglages.jeux = 4;
  const stats = { mains: 0, gagnees: 0, blackjacks: 0, record: SOLDE_DEPART, serie: [], ...garde.stats };
  const soldeGarde = Number.isFinite(garde.solde) && garde.solde >= 0 ? garde.solde : SOLDE_DEPART;
  const table = new Table({ solde: soldeGarde, nbJeux: reglages.jeux });
  let mise = Number.isInteger(garde.mise) && garde.mise > 0 ? garde.mise : 25;

  /* ---------- Les éléments de la page ---------- */

  const zone = $('#table'), milieu = $('#milieu'), annonce = $('#annonce'), joueur = $('#joueur'), sabot = $('#sabot');
  const texteMontant = $('#montant'), texteRaison = $('#raison'), texteSerie = $('#serie');
  const pile = $('.pile'), menu = $('#menu'), assurance = $('#assurance');
  const jouer = $('#jouer'), effacer = $('#effacer'), rejouer = $('#rejouer'), changer = $('#changer'), miseDouble = $('#mise-double');
  const coups = [...document.querySelectorAll('[data-coup]')];
  const jetons = [...document.querySelectorAll('[data-jeton]')];
  const vueBanque = { el: $('#banque .main'), boite: $('#banque .cartes'), points: $('#banque .points'), cartes: [] };
  let vues = []; // une par main du joueur

  const rythme = () => RYTHMES[reglages.vitesse];
  const calme = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Petites aides ---------- */

  const euros = (m) => m.toLocaleString('fr-FR', { minimumFractionDigits: Number.isInteger(m) ? 0 : 2 }) + '\u00a0€';
  const signe = (m) => (m > 0 ? '+\u00a0' : '\u2212\u00a0') + euros(Math.abs(m));
  const lirePoints = ({ points, souple }, mot) => (souple && points < 21 ? `${points - 10}${mot}${points}` : String(points));

  function annoncer(texte, bon = false) {
    annonce.textContent = texte;
    annonce.classList.toggle('bon', bon);
    annonce.classList.toggle('long', texte.length > 22);
  }

  function vibrer(motif) {
    if (reglages.vibrations) try { navigator.vibrate?.(motif); } catch { /* pas de vibreur */ }
  }

  /* ---------- Les sons ---------- */

  // Des sons ronds et discrets : ils montent doucement et n'ont presque pas d'aigus. Aucun fichier à charger.
  let audio, sortie, souffle, derniereCarte = 0;
  function ouvrirSon() {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') audio.resume().catch(() => {}); // le téléphone coupe le son quand on change d'application
    if (sortie) return;
    sortie = audio.createBiquadFilter();
    sortie.type = 'lowpass';
    sortie.frequency.value = 1300;
    sortie.connect(audio.destination);
    souffle = audio.createBuffer(1, audio.sampleRate * 0.12, audio.sampleRate); // le frottement d'une carte
    const grains = souffle.getChannelData(0);
    for (let i = 0; i < grains.length; i++) grains[i] = Math.random() * 2 - 1;
  }

  /* Le son met un instant à démarrer : on le prépare dès l'entrée, sinon la deuxième carte serait muette. */
  function preparerSon() {
    if (reglages.sons) try { ouvrirSon(); } catch { /* pas de son possible */ }
  }

  /* Le volume monte en quelques millièmes de seconde puis s'éteint : c'est ce qui évite le claquement. */
  function doser(debut, montee, duree, force) {
    const g = audio.createGain();
    g.gain.setValueAtTime(0, debut);
    g.gain.linearRampToValueAtTime(force, debut + montee);
    g.gain.exponentialRampToValueAtTime(0.0001, debut + duree);
    g.connect(sortie);
    return g;
  }
  function note(debut, haut, bas, duree, force, montee = 0.012) {
    const o = audio.createOscillator();
    o.frequency.setValueAtTime(haut, debut);
    o.frequency.exponentialRampToValueAtTime(bas, debut + duree);
    o.connect(doser(debut, montee, duree, force));
    o.start(debut);
    o.stop(debut + duree);
  }

  function son(nom, dans = 0) {
    if (!reglages.sons) return;
    try {
      ouvrirSon();
      const t = audio.currentTime + dans;
      if (nom === 'carte') {
        if (t - derniereCarte < 0.07) return; // très vite, un son sur deux suffit
        derniereCarte = t;
        const ton = 0.93 + Math.random() * 0.14; // jamais deux fois exactement le même
        note(t, 400 * ton, 230 * ton, 0.12, 0.14);
        const frottement = audio.createBufferSource();
        frottement.buffer = souffle;
        frottement.connect(doser(t, 0.015, 0.08, 0.035));
        frottement.start(t);
      }
      if (nom === 'jeton') { note(t, 560, 500, 0.09, 0.08); note(t + 0.055, 740, 680, 0.09, 0.045); }
      if (nom === 'gagne') [523, 659, 784].forEach((f, i) => note(t + i * 0.1, f, f, 0.5, 0.05, 0.03));
    } catch { /* pas de son possible */ }
  }

  /* Une attente que l'on peut écourter en touchant la table pendant que la banque joue. */
  let presse = false, reveil = null;
  const pause = (ms) => (presse || !ms ? Promise.resolve() : new Promise((fini) => {
    const minuteur = setTimeout(() => reveil?.(), ms);
    reveil = () => { clearTimeout(minuteur); reveil = null; fini(); };
  }));

  /* ---------- Le solde ---------- */

  const affichageSolde = $('#solde');
  let soldeVu = table.solde, compteur = 0;
  function montrerSolde(nouveau) {
    const depart = soldeVu;
    soldeVu = nouveau;
    cancelAnimationFrame(compteur);
    if (nouveau <= depart || calme.matches) { affichageSolde.textContent = euros(nouveau); return; }
    affichageSolde.classList.remove('monte');
    void affichageSolde.offsetWidth; // relance l'animation
    affichageSolde.classList.add('monte');
    const debut = performance.now();
    (function avancer(maintenant) {
      const part = Math.min(1, Math.max(0, (maintenant - debut) / 420));
      affichageSolde.textContent = euros(part === 1 ? nouveau : Math.round(depart + (nouveau - depart) * (1 - (1 - part) ** 3)));
      if (part < 1) compteur = requestAnimationFrame(avancer);
    })(debut);
  }

  /* ---------- Les cartes ---------- */

  function creerCarte({ rang, couleur }) {
    const el = document.createElement('div');
    el.className = 'carte';
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', `${RANGS_LUS[rang]} de ${COULEURS_LUES[couleur]}`);
    el.innerHTML = `<div class="vol"><div class="corps"><div class="face${couleur % 2 ? ' rougeoie' : ''}"><b>${LETTRES[rang]}</b><svg class="petit"><use href="#${DESSINS[couleur]}"/></svg><svg class="grand"><use href="#${DESSINS[couleur]}"/></svg></div><i class="dos"></i></div></div>`;
    return el;
  }

  /* Répartit les cartes d'une main autour de son centre, en les serrant s'il y en a beaucoup. */
  function ranger(vue) {
    const { boite } = vue;
    const cartes = boite.children, n = cartes.length;
    if (!n) return;
    const place = boite.clientWidth / cartes[0].offsetWidth;
    const ideal = n < 4 ? 0.6 : 0.5;
    // La banque a le sabot à sa gauche : une longue main déborde vers la droite.
    const plus = vue === vueBanque ? Math.max(0, Math.min(0.85, 1 + (n - 1) * ideal - place)) : 0;
    const pas = n < 2 ? 0 : Math.min(ideal, (place + plus - 1) / (n - 1));
    const marche = vue === vueBanque || n < 2 ? 0 : Math.min(0.1, 0.3 / (n - 1)); // vos cartes montent un peu
    for (let i = 0; i < n; i++) {
      const ecart = i - (n - 1) / 2;
      cartes[i].style.setProperty('--x', (ecart * pas + plus / 2).toFixed(3));
      cartes[i].style.setProperty('--y', (-ecart * marche).toFixed(3));
    }
  }

  const GLISSE = 'cubic-bezier(.2,.75,.3,1)';
  const vols = new Set();
  function animer(el, etapes, duree, allure = GLISSE) {
    const a = el.animate(etapes, { duration: calme.matches ? 0 : duree, easing: allure });
    vols.add(a);
    return a.finished.catch(() => {}).then(() => vols.delete(a));
  }

  /* Pose une carte : elle part du sabot, vole et se retourne. La promesse se termine à l'arrivée. */
  function poser(vue, carte) {
    const el = creerCarte(carte);
    vue.boite.append(el);
    ranger(vue);
    const de = pile.getBoundingClientRect(), a = el.getBoundingClientRect(), { vol } = rythme();
    const corps = el.querySelector('.corps');
    animer(corps, [{ transform: 'rotateY(180deg)' }, { transform: 'rotateY(180deg)', offset: 0.2 }, { transform: 'rotateY(0)' }], vol, 'ease-out');
    son('carte', vol * 0.6 / 1000); // au moment où la carte se pose
    return animer(el.firstElementChild, [{ transform: `translate(${de.left - a.left}px,${de.top - a.top}px) scale(${de.width / a.width})` }, { transform: 'none' }], vol).then(() => {
      el.querySelector('.dos')?.remove(); // le dos ne sert plus, une couche de moins à dessiner
      vue.posees = (vue.posees || 0) + 1;
      montrerPoints(vue);
    });
  }

  /* L'étiquette sous les cartes : le total pendant la main, puis aussi un signe et un mot à la fin. */
  function montrerPoints(vue) {
    const cartes = vue.cartes.slice(0, vue.posees);
    vue.points.hidden = !cartes.length;
    if (cartes.length) vue.points.textContent = lirePoints(compter(cartes), '/');
  }
  function marquer(vue, [signe, mot, couleur] = [], court = false) {
    vue.points.textContent = compter(vue.cartes).points;
    if (signe) vue.points.insertAdjacentHTML('beforeend', `<svg><use href="#${signe}"/></svg>${court ? '' : `<b>${mot}</b>`}`);
    if (couleur) vue.el.classList.add(couleur);
  }

  /* Fait glisser les cartes déjà posées quand les mains changent de place (séparation). */
  function glisser(changer) {
    const cartes = [...joueur.querySelectorAll('.carte')];
    const avant = cartes.map((el) => el.getBoundingClientRect());
    joueur.classList.add('fige');
    changer();
    const apres = cartes.map((el) => el.getBoundingClientRect());
    joueur.classList.remove('fige');
    return Promise.all(cartes.map((el, i) => animer(el.firstElementChild, [
      { transform: `translate(${avant[i].left - apres[i].left}px,${avant[i].top - apres[i].top}px) scale(${avant[i].width / apres[i].width})` },
      { transform: 'none' },
    ], rythme().vol)));
  }

  function montrerSabot() {
    $('.jauge i').style.width = `${(100 * table.sorties) / table.sabot.length}%`;
    $('#nb-jeux').textContent = `${table.sabot.length / 52} jeux`;
  }

  /* ---------- Les mains du joueur ---------- */

  function nouvelleVue(montant) {
    const el = document.createElement('div');
    el.className = 'main';
    el.innerHTML = '<div class="cartes"></div><div class="pied"><output class="points" hidden></output><span class="jeton"></span></div>';
    const vue = { el, boite: el.firstElementChild, points: el.querySelector('.points'), jeton: el.querySelector('.jeton'), cartes: [], posees: 0 };
    montrerMise(vue, montant);
    return vue;
  }

  function montrerMise({ jeton }, montant) {
    jeton.hidden = !montant;
    jeton.className = `jeton j${[500, 100, 25, 5].find((v) => montant >= v) ?? 5}`;
    jeton.textContent = montant < 10000 ? montant : `${Math.floor(montant / 1000)}k`;
    jeton.setAttribute('aria-label', `Mise ${euros(montant)}`);
  }

  function debarrasser() {
    vueBanque.boite.replaceChildren();
    vueBanque.cartes = [];
    vueBanque.posees = 0;
    vueBanque.points.hidden = true;
    vueBanque.el.classList.remove('gagne', 'perd');
    assurance.hidden = true;
    vues = [nouvelleVue(mise)];
    joueur.dataset.n = 1;
    joueur.replaceChildren(vues[0].el);
  }

  /* ---------- Rejouer à l'écran ce que les règles ont décidé ---------- */

  let occupe = false, pretA = 0, arrivee = null;

  const etapes = {
    async melange() {
      annoncer('On mélange les cartes');
      montrerPanneau('mot');
      sabot.classList.add('melange');
      await pause(rythme().melange);
      sabot.classList.remove('melange');
      cacherPanneau();
      montrerSabot();
    },
    async carte({ banque, main, carte }) {
      const vue = banque ? vueBanque : vues[main];
      vue.cartes.push(carte);
      arrivee = poser(vue, carte);
      montrerSabot();
      await pause(banque && vue.cartes.length > 1 ? rythme().banque : rythme().entre);
    },
    async doubler({ main }) {
      const montant = table.mains[main].mise;
      montrerMise(vues[main], montant);
      montrerSolde(soldeVu - montant / 2);
      son('jeton');
    },
    async separer({ main }) {
      const montant = table.mains[main].mise;
      montrerSolde(soldeVu - montant);
      await glisser(() => {
        const vue = vues[main], neuve = nouvelleVue(montant);
        neuve.boite.append(vue.boite.lastElementChild);
        neuve.cartes.push(vue.cartes.pop());
        vue.posees = neuve.posees = 1;
        vue.el.after(neuve.el);
        vues.splice(main + 1, 0, neuve);
        joueur.dataset.n = vues.length;
        for (const v of vues) { ranger(v); montrerPoints(v); }
      });
    },
    async assurance() {
      montrerSolde(soldeVu - table.assurance);
      assurance.lastElementChild.textContent = euros(table.assurance);
      assurance.hidden = false;
      son('jeton');
    },
    async active() { await arrivee; },
    async banque() {
      await arrivee;
      for (const vue of vues) vue.el.classList.remove('active');
      joueur.setAttribute('data-fini', '');
      cacherPanneau();
      await pause(rythme().entre);
    },
    async fin() {
      await arrivee;
      const banqueBlackjack = estBlackjack(vueBanque.cartes);
      if (banqueBlackjack) marquer(vueBanque, ['etoile', 'Blackjack', 'gagne']);
      else marquer(vueBanque, compter(vueBanque.cartes).points > 21 ? ['non', 'Dépassé', 'perd'] : []);
      const plusieurs = vues.length > 1;
      vues.forEach((vue, i) => {
        const main = table.mains[i];
        vue.el.classList.remove('active');
        marquer(vue, issue(main), plusieurs);
        if (plusieurs || main.gain < 0) vue.jeton.hidden = true; // la banque ramasse les mises perdues
        if (!plusieurs) return;
        const verdict = document.createElement('span'); // le résultat de chaque main, le total est dans le panneau
        verdict.className = 'verdict';
        verdict.textContent = main.gain ? signe(main.gain) : 'Égalité';
        vue.jeton.after(verdict);
      });
      if (table.assurance) assurance.lastElementChild.textContent = banqueBlackjack ? signe(table.assurance * 2) : 'perdue';
      montrerSolde(table.solde);

      const gagne = table.bilan > 0, naturel = table.mains[0].etat === 'blackjack';
      stats.mains++;
      if (gagne) stats.gagnees++;
      if (naturel) stats.blackjacks++;
      stats.record = Math.max(stats.record, table.solde);
      stats.serie = [...stats.serie, Math.sign(table.bilan)].slice(-7);
      mise = Math.min(mise, Math.floor(table.solde / 5) * 5);
      garder();
      if (gagne) { son('gagne'); vibrer(naturel ? [30, 50, 30, 50, 60] : [25, 40, 25]); }
    },
  };

  /* Ce qui s'écrit sous une main finie : le signe, le mot, la couleur. */
  function issue({ etat, gain }) {
    if (etat === 'blackjack') return gain > 0 ? ['etoile', 'Blackjack', 'gagne'] : ['egal', 'Égalité'];
    if (etat === 'depassee') return ['non', 'Dépassé', 'perd'];
    if (etat === 'abandonnee') return ['non', 'Abandon', 'perd'];
    if (!gain) return ['egal', 'Égalité'];
    return gain > 0 ? ['oui', 'Gagné', 'gagne'] : ['non', 'Perdu', 'perd'];
  }

  function titreDeFin() {
    const { bilan, mains } = table;
    if (mains[0].etat === 'blackjack' && bilan > 0) return 'Blackjack\u00a0!';
    if (mains[0].etat === 'abandonnee') return 'Abandon';
    if (bilan) return bilan > 0 ? 'Gagné' : 'Perdu';
    return mains.length > 1 || table.assurance ? 'Ni gagné ni perdu' : 'Égalité';
  }

  function raisonDeFin() {
    const { mains } = table, [main] = mains;
    const moi = compter(main.cartes).points, elle = compter(table.banque).points;
    const gagnees = mains.filter((m) => m.gain > 0).length, s = gagnees > 1 ? 's' : '';
    const blackjack = estBlackjack(table.banque);
    let texte;
    if (blackjack) texte = main.etat === 'blackjack' ? 'Deux blackjacks, la mise est rendue' : 'La banque a un blackjack';
    else if (mains.length > 1) texte = gagnees === mains.length ? `Les ${gagnees} mains gagnent` : gagnees ? `${gagnees} main${s} gagnée${s} sur ${mains.length}` : 'Aucune main gagnée';
    else if (main.etat === 'blackjack') texte = 'Il paie 3 pour 2';
    else if (main.etat === 'depassee') texte = 'Vous dépassez 21';
    else if (main.etat === 'abandonnee') texte = 'La moitié de la mise est rendue';
    else if (elle > 21) texte = 'La banque dépasse 21';
    else if (main.gain) texte = `${moi} contre ${elle}`;
    else texte = table.assurance ? `${moi} partout` : `${moi} partout, la mise est rendue`;
    if (table.assurance) texte += blackjack ? ', l\'assurance paie' : ', assurance perdue';
    return texte;
  }

  async function derouler(suite) {
    occupe = true;
    zone.setAttribute('aria-busy', 'true');
    presse = false;
    arrivee = null;
    for (const evenement of suite) await etapes[evenement.type](evenement);
    await arrivee;
    occupe = false;
    zone.setAttribute('aria-busy', 'false');
    afficher();
  }

  /* ---------- Le panneau ---------- */

  const banqueLue = () => (table.banque[0].rang === 1 ? 'un as' : valeur(table.banque[0]));
  const ruine = () => table.phase !== 'jeu' && table.solde < 5;

  /* Le panneau a quatre visages : 'mise', 'jeu', 'fin', ou un simple 'mot'. Il s'efface quand les cartes bougent seules. */
  function montrerPanneau(mode) {
    // Un appui parti trop tôt ne doit pas tomber sur un bouton qui vient d'apparaître, surtout pas sur « Rejouer ».
    const neuf = milieu.dataset.mode !== mode || milieu.classList.contains('efface');
    if (neuf || mode === 'jeu') pretA = performance.now() + (!neuf ? 60 : mode === 'fin' ? 400 : 240);
    milieu.dataset.mode = mode;
    milieu.classList.remove('efface');
  }
  const cacherPanneau = () => milieu.classList.add('efface');

  function afficher() {
    joueur.toggleAttribute('data-fini', table.phase !== 'jeu');
    if (table.phase === 'jeu') montrerCoups();
    else if (table.phase === 'fin') montrerResultat();
    else montrerMises();
  }

  function montrerMises() {
    const reste = table.solde - mise;
    for (const b of jetons) b.disabled = Number(b.dataset.jeton) > reste;
    effacer.disabled = !mise;
    jouer.disabled = !mise && !ruine();
    jouer.textContent = ruine() ? `Reprendre ${euros(SOLDE_DEPART)}` : mise ? `Jouer ${euros(mise)}` : 'Posez un jeton';
    annoncer(ruine() ? 'Plus de jetons' : 'Faites vos jeux');
    montrerPanneau('mise');
  }

  function montrerCoups() {
    const permis = table.permis();
    vues.forEach((vue, i) => vue.el.classList.toggle('active', i === table.active));
    for (const b of coups) { b.hidden = !permis[b.dataset.coup]; b.classList.remove('conseil'); }
    const total = compter(table.mains[table.active].cartes);
    annoncer(`${vues.length > 1 ? `Main ${table.active + 1}\u00a0: ${lirePoints(total, '/')}` : `Votre ${lirePoints(total, ' ou ')}`} contre ${banqueLue()}`);
    montrerPanneau('jeu');
    if (reglages.conseil) montrerConseil();
  }

  function montrerResultat() {
    const { bilan } = table, fauche = ruine();
    annoncer(titreDeFin(), bilan > 0);
    texteMontant.textContent = bilan ? signe(bilan) : euros(0);
    texteMontant.className = ['moins', '', 'plus'][Math.sign(bilan) + 1];
    texteRaison.textContent = fauche ? 'Vous n\'avez plus de jetons' : raisonDeFin();
    const gagnees = stats.serie.filter((r) => r > 0).length;
    texteSerie.innerHTML = stats.serie.map((r) => `<svg class="s${r}"><use href="#${SIGNES[r]}"/></svg>`).join('') + `<span>${gagnees} sur ${stats.serie.length} gagnée${gagnees > 1 ? 's' : ''}</span>`;
    rejouer.textContent = fauche ? `Reprendre ${euros(SOLDE_DEPART)}` : `Rejouer ${euros(mise)}`;
    changer.hidden = fauche;
    miseDouble.hidden = fauche || mise * 2 > table.solde;
    montrerPanneau('fin');
  }

  function montrerConseil() {
    if (table.phase !== 'jeu') return;
    const coup = conseiller(table.mains[table.active].cartes, table.banque[0], table.permis());
    for (const b of coups) b.classList.toggle('conseil', b.dataset.coup === coup);
    annoncer(`Le bon coup\u00a0: ${CONSEILS[coup]}`, true);
  }

  /* ---------- Ce que fait le joueur ---------- */

  const libre = () => !occupe && performance.now() >= pretA;

  function jouerCoup(coup) {
    if (!libre() || !table.permis()[coup]) return;
    vibrer(8);
    for (const b of coups) b.classList.remove('conseil');
    derouler(table.jouer(coup));
  }

  function distribuer() {
    if (!libre() || table.phase === 'jeu') return;
    if (ruine()) return nouvellePartie();
    if (!mise) return;
    vibrer(8);
    debarrasser();
    const suite = table.distribuer(mise);
    montrerSolde(soldeVu - mise);
    joueur.removeAttribute('data-fini');
    cacherPanneau();
    derouler(suite);
  }

  /* Après une main : débarrasser la table pour choisir une autre mise. */
  function changerDeMise() {
    if (!libre() || table.phase !== 'fin') return;
    table.ramasser();
    debarrasser();
    afficher();
  }

  function changerMise(voulue) {
    if (!libre() || table.phase !== 'mise') return;
    mise = Math.max(0, Math.min(voulue, Math.floor(table.solde / 5) * 5));
    debarrasser();
    son('jeton');
    vibrer(8);
    garder();
    afficher();
  }

  function nouvellePartie() {
    table.phase = 'fin'; // la main en cours est abandonnée sans être comptée
    table.ramasser();
    table.solde = SOLDE_DEPART;
    mise = 25;
    montrerSolde(SOLDE_DEPART);
    debarrasser();
    garder();
    afficher();
    ecrireAccueil();
  }

  for (const b of coups) b.addEventListener('click', () => jouerCoup(b.dataset.coup));
  for (const b of jetons) b.addEventListener('click', () => changerMise(mise + Number(b.dataset.jeton)));
  effacer.addEventListener('click', () => changerMise(0));
  $('#strategie').addEventListener('click', () => { if (libre()) montrerConseil(); });
  jouer.addEventListener('click', distribuer);

  // Celui qui tape très vite sur « Tirer » ne doit pas relancer une main : après une fin, le doigt marque une pause.
  let appui = 0, ecartAppuis = Infinity;
  document.addEventListener('pointerdown', () => { ecartAppuis = performance.now() - appui; appui = performance.now(); }, true);
  const posement = (action) => () => { if (ecartAppuis > 350) action(); };
  rejouer.addEventListener('click', posement(distribuer));
  changer.addEventListener('click', posement(changerDeMise));
  miseDouble.addEventListener('click', posement(() => {
    if (!libre() || table.phase !== 'fin' || mise * 2 > table.solde) return;
    mise *= 2;
    distribuer();
  }));

  // Toucher la table pendant que la banque joue passe directement au résultat.
  zone.addEventListener('pointerdown', () => {
    if (!occupe || table.phase !== 'fin') return;
    presse = true;
    reveil?.();
    for (const vol of vols) vol.finish();
  });

  // Au clavier : T tirer, R rester, D doubler, S séparer, A abandonner ou assurance, C conseil, Espace jouer.
  document.addEventListener('keydown', (e) => {
    if (!accueil.hidden || menu.open || fenetre.open || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const touche = e.key.toLowerCase();
    const coup = { t: 'tirer', r: 'rester', d: 'doubler', s: 'separer' }[touche];
    if (coup) jouerCoup(coup);
    else if (touche === 'a') jouerCoup(table.permis().assurer ? 'assurer' : 'abandonner');
    else if (touche === 'c' && libre()) montrerConseil();
    else if ((touche === ' ' || touche === 'enter') && !e.target.closest?.('button')) { e.preventDefault(); distribuer(); }
  });

  addEventListener('resize', () => { for (const vue of [vueBanque, ...vues]) ranger(vue); });

  /* ---------- L'accueil ---------- */

  const accueil = $('#accueil');
  let aLaTable = false;

  function ecrireAccueil() {
    $('#solde-accueil').textContent = `Votre solde\u00a0: ${euros(table.solde)}`;
    $('#entrer').textContent = table.phase === 'jeu' ? 'Reprendre la main' : 'Jouer';
  }
  function montrerAccueil() {
    aLaTable = false;
    ecrireAccueil();
    accueil.hidden = false;
    zone.inert = true; // la table est dessous : on ne peut plus la toucher
  }
  function montrerTable() {
    aLaTable = true;
    zone.inert = false;
    accueil.inert = true;
    animer(accueil, [{ opacity: 1 }, { opacity: 0, transform: 'scale(1.05)' }], 170, 'ease-in').then(() => {
      accueil.hidden = aLaTable; // faux si on est déjà revenu en arrière
      accueil.inert = false;
    });
  }

  // La table compte comme une page : le bouton Retour du téléphone ramène à l'accueil au lieu de quitter.
  $('#entrer').addEventListener('click', () => {
    preparerSon();
    history.pushState('table', '');
    montrerTable();
  });
  $('#enseigne').addEventListener('click', () => { if (history.state === 'table') history.back(); else montrerAccueil(); });
  addEventListener('popstate', () => (history.state === 'table' ? montrerTable() : montrerAccueil()));

  /* ---------- Le menu ---------- */

  const recommencer = $('#recommencer');
  let confirmation = 0;
  const texteRecommencer = () => { confirmation = 0; recommencer.textContent = `Repartir de ${euros(SOLDE_DEPART)}`; };

  function ouvrirMenu() {
    const part = stats.mains ? ` (${Math.round((100 * stats.gagnees) / stats.mains)}\u00a0%)` : '';
    const lignes = [['Mains jouées', stats.mains.toLocaleString('fr-FR')], ['Mains gagnées', stats.gagnees.toLocaleString('fr-FR') + part], ['Blackjacks', stats.blackjacks.toLocaleString('fr-FR')], ['Meilleur solde', euros(stats.record)]];
    $('#stats').innerHTML = lignes.map(([nom, v]) => `<dt>${nom}</dt><dd>${v}</dd>`).join('');
    texteRecommencer();
    $('#installer').hidden = installee() || encadre;
    menu.showModal();
    menu.scrollTop = 0;
  }
  $('#ouvrir').addEventListener('click', ouvrirMenu);
  $('#regler').addEventListener('click', ouvrirMenu);
  menu.addEventListener('click', (e) => {
    const r = menu.getBoundingClientRect();
    if (e.target === menu && (e.clientY < r.top || e.clientX < r.left || e.clientX > r.right)) menu.close();
  });
  for (const champ of menu.querySelectorAll('input')) {
    champ.checked = champ.type === 'checkbox' ? reglages[champ.name] : String(reglages[champ.name]) === champ.value;
    champ.addEventListener('change', () => {
      reglages[champ.name] = champ.type === 'checkbox' ? champ.checked : champ.name === 'jeux' ? Number(champ.value) : champ.value;
      if (champ.name === 'jeux') table.changerJeux(reglages.jeux);
      if (champ.name === 'conseil' && table.phase === 'jeu' && !occupe) afficher();
      if (champ.name === 'sons') son('jeton');
      if (champ.name === 'vibrations') vibrer(20);
      garder();
    });
  }
  recommencer.addEventListener('click', () => {
    if (occupe) return; // les cartes finissent d'abord leur chemin
    if (!confirmation) {
      recommencer.textContent = 'Appuyez encore pour confirmer';
      confirmation = setTimeout(texteRecommencer, 3000);
      return;
    }
    clearTimeout(confirmation);
    menu.close();
    nouvellePartie();
  });

  /* ---------- Installation sur le téléphone ---------- */

  const CLE_INSTALLATION = 'blackjack-installation';
  const RAPPEL = 14 * 24 * 3600 * 1000; // après trois « Plus tard », on n'en reparle pas avant deux semaines
  const installation = lire(CLE_INSTALLATION);
  const fenetre = $('#invitation'), marche = $('#marche'), accepter = $('#accepter'), plusTard = $('#plus-tard');
  const installee = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  const encadre = window.top !== window.self; // dans une autre page, on ne peut rien installer
  let invitation = null; // l'installation directe, quand le navigateur la propose

  function noterInstallation(ajout) {
    Object.assign(installation, ajout);
    ecrire(CLE_INSTALLATION, installation);
  }

  /* Où toucher quand le navigateur n'a pas d'installation directe. */
  function etapesInstallation() {
    const nav = navigator.userAgent;
    if (/iPhone|iPad|iPod/.test(nav) || (/Mac/.test(nav) && navigator.maxTouchPoints > 1)) return ['Touchez le bouton Partager, le carré avec une flèche vers le haut. S\'il ne se voit pas, touchez d\'abord les trois points.', 'Choisissez «\u00a0Sur l\'écran d\'accueil\u00a0».', 'Touchez «\u00a0Ajouter\u00a0».'];
    if (/SamsungBrowser/.test(nav)) return ['Touchez le menu, les trois traits en bas à droite.', 'Choisissez d\'ajouter la page à l\'écran d\'accueil.', 'Confirmez.'];
    if (/Android/.test(nav)) return ['Touchez les trois points en haut à droite. S\'il n\'y en a pas, ouvrez d\'abord ce lien dans votre navigateur habituel.', 'Choisissez «\u00a0Ajouter à l\'écran d\'accueil\u00a0» ou «\u00a0Installer\u00a0».', 'Confirmez.'];
    return ['Cliquez sur l\'icône d\'installation, à droite dans la barre d\'adresse. S\'il n\'y en a pas, ce navigateur ne sait pas installer le jeu.'];
  }

  function preparerFenetre(avecEtapes) {
    marche.replaceChildren(...(avecEtapes ? etapesInstallation() : []).map((texte) => Object.assign(document.createElement('li'), { textContent: texte })));
    marche.hidden = !avecEtapes;
    accepter.hidden = avecEtapes;
    plusTard.textContent = avecEtapes ? 'D\'accord' : 'Plus tard';
  }
  function proposerInstallation() {
    if (fenetre.open || installee() || encadre) return;
    preparerFenetre(false);
    fenetre.showModal();
  }
  /* La fenêtre s'ouvre toute seule sur un téléphone, à l'accueil, jamais pendant une partie. */
  function proposerSiUtile() {
    const refusRecent = (installation.fois || 0) >= 3 && Date.now() - (installation.refus || 0) < RAPPEL;
    if (accueil.hidden || menu.open || refusRecent || installation.faite || !matchMedia('(pointer: coarse)').matches) return;
    proposerInstallation();
  }

  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    invitation = e;
    if (installation.faite) noterInstallation({ faite: false }); // le jeu a été désinstallé
    if (fenetre.open) preparerFenetre(false);
    else proposerSiUtile();
  });
  addEventListener('appinstalled', () => { noterInstallation({ faite: true }); fenetre.close(); });
  accepter.addEventListener('click', async () => {
    if (!invitation) { preparerFenetre(true); return; }
    const demande = invitation;
    invitation = null; // elle ne sert qu'une fois
    fenetre.close();
    await demande.prompt();
    if ((await demande.userChoice).outcome === 'accepted') noterInstallation({ faite: true });
  });
  plusTard.addEventListener('click', () => fenetre.close());
  fenetre.addEventListener('close', () => noterInstallation({ refus: Date.now(), fois: (installation.fois || 0) + 1 }));
  $('#installer').addEventListener('click', () => { menu.close(); proposerInstallation(); });

  /* ---------- Début ---------- */

  mise = Math.min(mise, Math.floor(table.solde / 5) * 5);
  affichageSolde.textContent = euros(table.solde);
  montrerSabot();
  debarrasser();
  afficher();
  if (history.state === 'table') history.replaceState(null, '');
  montrerAccueil();
  if (installee()) noterInstallation({ faite: true });
  else setTimeout(proposerSiUtile, 900);

  // Garde le jeu sur l'appareil pour qu'il s'ouvre sans connexion (voir sw.js).
  try {
    if (location.protocol.startsWith('http')) navigator.serviceWorker?.register('sw.js').catch(() => {});
  } catch { /* interdit ici : le jeu marche aussi sans */ }
})();
