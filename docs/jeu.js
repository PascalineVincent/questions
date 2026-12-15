const CATS = [
  ["hist-ancien", "Antiquité et Moyen Âge", "#e0a020", ["antiquite", "moyen-age"]],
  ["hist-moderne", "Temps modernes et XIXe", "#c0392b", ["modernes", "xixe"]],
  ["hist-contemp", "XXe siècle et monde", "#1f6fd1", ["xxe", "monde"]],
  ["arts", "Arts", "#7a3fb0", ["arts"]],
  ["litterature", "Littérature", "#2a8a3e", ["litterature"]],
  ["musique", "Musique et cinéma", "#17a2b8", ["musique-cinema"]],
];
const NIVEAUX = ["Débutant", "Intermédiaire", "Avancé", "Expert"];
const CLE = "chronos-v1";
// Époques de la frise : clé, nom, première année, dernière année, couleur de l'onglet.
const ERES = [["antiquite", "Antiquité", -Infinity, 476, "#e0a020"], ["moyen-age", "Moyen Âge", 477, 1491, "#c0392b"],
  ["modernes", "Temps modernes", 1492, 1788, "#7a3fb0"], ["xixe", "XIXe siècle", 1789, 1913, "#2a8a3e"],
  ["xxe", "XXe siècle", 1914, Infinity, "#1f6fd1"]];
const ere = an => ERES.find(([, , a, b]) => an >= a && an <= b)[0];
const couleurCat = c => CATS.find(x => x[0] === c)[2];
const nomCat = c => CATS.find(x => x[0] === c)[1];
// Camembert d'un événement ou d'un personnage selon sa zone (M, A, L, S) ou son époque.
const CULTURE = { A: "arts", L: "litterature", S: "musique" };
const catPour = (zone, an) => zone === "M" ? "hist-contemp" : CULTURE[zone] ||
  (an <= 1491 ? "hist-ancien" : an <= 1913 ? "hist-moderne" : "hist-contemp");
const el = document.getElementById("jeu");
let banque = [], evts = [];
let stats = {}, chronoStats = {};
try { stats = JSON.parse(localStorage.getItem(CLE)) || {}; } catch (e) {}
try { chronoStats = JSON.parse(localStorage.getItem(CLE + "-chrono")) || {}; } catch (e) {}
const sauver = () => { try { localStorage.setItem(CLE, JSON.stringify(stats)); } catch (e) {} };
const sauverChrono = () => { try { localStorage.setItem(CLE + "-chrono", JSON.stringify(chronoStats)); } catch (e) {} };

let mode = "partie", cat = "antiquite", niveaux = new Set([1, 2, 3, 4]);
let gagnes = new Set(), posees = 0, courante = null;

const hasard = a => a[Math.floor(Math.random() * a.length)];
const melange = a => a.map(x => [Math.random(), x]).sort((p, q) => p[0] - q[0]).map(p => p[1]);

function ajouter(cat, p) {
  const [niveau, q, bonne, f1, f2, f3, expl] = p;
  banque.push({ id: `${cat}:${q}`, cat, niveau: +niveau, q, bonne, choix: [bonne, f1, f2, f3], expl });
}

async function lire(nom) {
  const r = await fetch(`questions/${nom}.txt`);
  if (!r.ok) throw new Error(`questions/${nom}.txt introuvable`);
  return (await r.text()).split(/\r?\n/).filter(l => l.trim()).map(l => l.split("|"));
}

const fmtAn = (an, approx = false) => (approx ? "vers " : "") + (an < 0 ? `${-an} av. J.-C.` : `${an}`);

// Écarts des fausses dates selon le niveau : plus c'est dur, plus elles sont proches.
const DECALS = { 1: [40, 80, 150, 300], 2: [15, 30, 60, 120], 3: [5, 10, 20, 40], 4: [2, 4, 8, 15] };
function fausseDates(e) {
  const base = DECALS[e.niveau].map(d => d * (e.an < -1000 ? 10 : 1));
  const pas = e.approx ? (e.niveau <= 1 ? 10 : 5) : 1;
  const vus = new Set([e.an]), res = [];
  for (let f = 1; res.length < 3 && f <= 16; f *= 2)
    for (const d of melange(base)) {
      for (const s of melange([-1, 1])) {
        let v = e.an + s * d * f;
        if (e.approx) v = Math.round(v / pas) * pas;
        if (v === 0 || (v < 0) !== (e.an < 0) || vus.has(v)) continue;
        vus.add(v); res.push(v);
        break;
      }
      if (res.length === 3) break;
    }
  return res;
}

// Questions de dates fabriquées à partir de la frise.
function generer() {
  const compte = {};
  for (const e of evts) compte[e.an] = (compte[e.an] || 0) + 1;
  for (const e of evts) {
    if (/\d{3,}/.test(e.titre)) continue;
    const f = fausseDates(e);
    if (f.length === 3) {
      const bonne = fmtAn(e.an, e.approx);
      banque.push({ id: `${e.cat}:g:A:${e.an}:${e.titre}`, cat: e.cat, niveau: e.niveau, gen: true, date: true,
        q: `${e.titre} : ${e.approx ? "vers quelle date" : "en quelle année"} ?`, bonne,
        choix: [bonne, ...f.map(v => fmtAn(v, e.approx))], expl: `${bonne}. ${e.detail}` });
    }
    if (e.approx || compte[e.an] > 1) continue;
    const loin = x => x.an !== e.an && Math.abs(x.an - e.an) >= (x.approx ? 20 : 3) && !/\d{3,}/.test(x.titre);
    let c = evts.filter(x => loin(x) && x.ere === e.ere);
    if (c.length < 3) c = evts.filter(loin);
    const autres = melange(c).slice(0, 3);
    if (autres.length < 3 || new Set([e.titre, ...autres.map(x => x.titre)]).size < 4) continue;
    banque.push({ id: `${e.cat}:g:B:${e.an}:${e.titre}`, cat: e.cat, niveau: e.niveau, gen: true, date: true,
      q: `Quel événement date de ${fmtAn(e.an)} ?`, bonne: e.titre, choix: [e.titre, ...autres.map(x => x.titre)],
      expl: `${e.titre} : ${fmtAn(e.an)}. ${e.detail}` });
  }
}

const vie = p => {
  if (p.mort === 9999) return `né en ${fmtAn(p.naiss)}`;
  return `${p.approx ? "vers " : ""}${fmtAn(p.naiss)} - ${fmtAn(p.mort)}`;
};

// Questions « Qui est-ce ? » fabriquées à partir de la liste de personnages.
function genererPersonnes(liste) {
  const groupe = d => (d === "H" || d === "M" ? "H" : d);
  for (const p of liste) {
    const memes = liste.filter(x => x !== p && groupe(x.dom) === groupe(p.dom));
    const proches = memes.filter(x => Math.abs(x.naiss - p.naiss) <= 250);
    const pool = proches.length >= 6 ? proches : memes;
    const noms = melange(pool).slice(0, 3);
    if (noms.length < 3) continue;
    banque.push({ id: `${p.cat}:g:P1:${p.nom}`, cat: p.cat, niveau: p.niveau, gen: true,
      q: `${p.desc} De qui s'agit-il ?`, bonne: p.nom, choix: [p.nom, ...noms.map(x => x.nom)],
      expl: `${p.nom} (${vie(p)}). ${p.det}` });
    const descs = melange(pool.filter(x => x.desc !== p.desc)).slice(0, 3);
    if (descs.length === 3 && p.desc.length <= 110 && descs.every(x => x.desc.length <= 110))
      banque.push({ id: `${p.cat}:g:P2:${p.nom}`, cat: p.cat, niveau: p.niveau, gen: true,
        q: `Quelle description correspond à ${p.nom} ?`, bonne: p.desc, choix: [p.desc, ...descs.map(x => x.desc)],
        expl: `${p.nom} (${vie(p)}). ${p.det}` });
  }
}

async function charger() {
  for (const [c, , , fichiers] of CATS)
    for (const f of fichiers) for (const p of await lire(f)) if (p.length === 7) ajouter(c, p);
  const gens = [];
  for (const p of await lire("personnages")) {
    if (p.length < 7) continue;
    const naiss = parseInt(p[2].replace("~", ""), 10), mort = parseInt(p[3].replace("~", ""), 10);
    if (isNaN(naiss) || isNaN(mort)) continue;
    gens.push({ niveau: +p[0], nom: p[1], naiss, mort, approx: p[2].startsWith("~") || p[3].startsWith("~"),
      dom: p[4], desc: p[5], det: p[6], cat: catPour(p[4], mort) });
  }
  for (const p of await lire("frise")) {
    if (p.length < 5) continue;
    const an = parseInt(p[0].replace("~", ""), 10);
    if (isNaN(an) || an === 0) continue;
    const e = { an, approx: p[0].startsWith("~"), niveau: +p[1], titre: p[2], detail: p[3], zone: p[4].trim() };
    e.ere = ere(an);
    e.cat = catPour(e.zone, an);
    evts.push(e);
  }
  evts.sort((a, b) => a.an - b.an);
  generer();
  genererPersonnes(gens);
}

// Questions éligibles selon le mode et les niveaux cochés.
function reserve() {
  const filtre = {
    partie: q => q.cat === cat && !q.date,
    train: q => q.cat === cat && !q.date,
    dates: q => q.date,
    erreurs: q => stats[q.id] && !stats[q.id].ok,
  }[mode];
  return filtre ? banque.filter(q => niveaux.has(q.niveau) && filtre(q)) : [];
}
// Priorité : jamais vue, puis ratée, puis la plus ancienne.
function tirer() {
  let pool = reserve();
  if (pool.length > 1) pool = pool.filter(q => q.id !== courante?.id && q.id !== precedente);
  if (!pool.length) return null;
  const neuves = pool.filter(q => !stats[q.id]);
  if (neuves.length) return hasard(neuves);
  const ratees = pool.filter(q => !stats[q.id].ok);
  if (ratees.length && Math.random() < 0.7) return hasard(ratees);
  const anciennes = [...pool].sort((a, b) => stats[a.id].t - stats[b.id].t);
  return hasard(anciennes.slice(0, Math.max(1, Math.ceil(pool.length / 4))));
}

function bouton(texte, action, classe = "") {
  const b = document.createElement("button");
  b.textContent = texte; b.className = classe; b.onclick = action;
  return b;
}
function bloc(classe = "", texte = "") {
  const d = document.createElement("div");
  d.className = classe; d.textContent = texte;
  return d;
}

const calme = matchMedia("(prefers-reduced-motion: reduce)").matches;
let minuteur = null, entree = false, nouveau = null, precedente = null, bilanOuvert = false, serie = 0;

function suivante() {
  clearInterval(minuteur);
  if (mode === "chrono") return nouvelleSerie();
  if (mode === "frise") return afficher();
  if (mode === "partie") cat = hasard(CATS.filter(c => !gagnes.has(c[0])))[0];
  const poser = () => {
    const q = tirer();
    precedente = courante?.id ?? precedente;
    courante = q && { ...q, ordre: melange(q.choix), reponse: null };
    entree = true;
    afficher();
  };
  if (mode !== "partie" || calme) return poser();
  precedente = courante?.id ?? precedente;
  lancerDe(poser);
}

// Le dé fait défiler les catégories avant de s'arrêter sur celle tirée.
function lancerDe(fin) {
  courante = null;
  afficher();
  const de = bloc("carte de"), icone = document.createElement("span"), nom = bloc();
  icone.textContent = "🎲";
  de.append(icone, nom);
  el.querySelector(".plateau").after(de);
  let i = 0;
  minuteur = setInterval(() => {
    const c = i < 9 ? CATS[i % 6] : CATS.find(x => x[0] === cat);
    nom.textContent = c[1];
    nom.style.color = de.style.borderTopColor = c[2];
    if (++i > 13) { clearInterval(minuteur); fin(); }
  }, 80);
}

function roue() {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 130 130");
  svg.setAttribute("class", "roue");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `${gagnes.size} camemberts sur 6`);
  const point = k => {
    const a = (k * 60 - 90) * Math.PI / 180;
    return `${65 + 62 * Math.cos(a)} ${65 + 62 * Math.sin(a)}`;
  };
  CATS.forEach(([c, , couleur], k) => {
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", `M65 65 L${point(k)} A62 62 0 0 1 ${point(k + 1)} Z`);
    p.setAttribute("fill", gagnes.has(c) ? couleur : "#1b3470");
    if (c === nouveau) p.setAttribute("class", "nouveau");
    svg.append(p);
  });
  return svg;
}

function confettis() {
  if (calme) return;
  for (let i = 0; i < 90; i++) {
    const c = bloc("confetti");
    c.style.cssText = `left:${Math.random() * 100}vw;animation-delay:${Math.random()}s;` +
      `background:${hasard(["#1d4ed8", "#60a5fa", "#bfdbfe", "#ffffff", "#facc15"])}`;
    document.body.append(c);
    setTimeout(() => c.remove(), 4000);
  }
}

function repondre(choix) {
  const ok = choix === courante.bonne;
  courante.reponse = choix;
  const s = stats[courante.id] || { n: 0, r: 0 };
  stats[courante.id] = { n: s.n + 1, r: s.r + (ok ? 1 : 0), ok, t: Date.now() };
  sauver();
  posees++;
  serie = ok ? serie + 1 : 0;
  if (ok && mode === "partie") { gagnes.add(courante.cat); nouveau = courante.cat; }
  afficher();
  if (ok && mode === "partie" && gagnes.size === 6) confettis();
}

function nouvellePartie() { gagnes = new Set(); posees = 0; courante = null; suivante(); }

function afficher() {
  el.replaceChildren();
  const barre = bloc("barre"), modes = bloc("modes"), niv = bloc("niveaux");
  for (const [m, nom] of [["partie", "Partie"], ["train", "Entraînement"], ["dates", "Dates"], ["chrono", "Chrono"], ["frise", "Frise"], ["erreurs", "Mes erreurs"]])
    modes.append(bouton(nom, () => { mode = m; nouvellePartie(); }, mode === m ? "actif" : ""));
  NIVEAUX.forEach((nom, i) => {
    const b = bouton(nom, () => {
      const n = i + 1;
      if (niveaux.has(n)) { if (niveaux.size > 1) niveaux.delete(n); } else niveaux.add(n);
      suivante();
    }, niveaux.has(i + 1) ? "coche" : "");
    b.setAttribute("aria-pressed", niveaux.has(i + 1));
    niv.append(b);
  });
  barre.append(modes, niv);
  el.append(barre);
  if (mode === "frise") return afficherFrise();
  if (mode === "chrono") return afficherChrono();

  const plateau = bloc("plateau"), legende = bloc("legende");
  for (const [c, nom, couleur] of CATS) {
    const plein = mode === "partie" ? gagnes.has(c) : cat === c;
    const x = mode === "partie" ? bloc("cam", nom)
      : bouton(nom, () => { cat = c; suivante(); }, "cam");
    x.style.cssText = `border-color:${couleur};` + (plein ? `background:${couleur};color:#fff` : "");
    legende.append(x);
  }
  if (mode === "partie") plateau.append(roue());
  if (mode === "partie" || mode === "train") plateau.append(legende);
  if (plateau.children.length) el.append(plateau);
  nouveau = null;

  const q = courante;
  if (!q) {
    if (!reserve().length) el.append(bloc("carte", mode === "erreurs"
      ? "Aucune erreur à revoir pour les niveaux cochés."
      : "Aucune question pour les niveaux cochés."), bilan());
    return;
  }
  const [, nomCat, couleur] = CATS.find(c => c[0] === q.cat);
  const carte = bloc(entree ? "carte entree" : "carte");
  entree = false;
  carte.style.setProperty("--cat", couleur);
  const tete = bloc("tete"), points = bloc("points", "●".repeat(q.niveau) + "○".repeat(4 - q.niveau));
  points.title = NIVEAUX[q.niveau - 1];
  const diff = bloc("diff", NIVEAUX[q.niveau - 1]);
  diff.append(points);
  tete.append(bloc("badge-cat", nomCat), diff);
  carte.append(tete, bloc("question", q.q));
  const liste = bloc("choix");
  for (const [i, c] of q.ordre.entries()) {
    let classe = "";
    if (q.reponse !== null) classe = c === q.bonne ? "juste" : c === q.reponse ? "faux" : "";
    const b = bouton(c, () => repondre(c), classe);
    b.disabled = q.reponse !== null;
    b.dataset.n = i + 1;
    liste.append(b);
  }
  carte.append(liste);

  if (q.reponse !== null) {
    carte.append(bloc(q.reponse === q.bonne ? "explication ok" : "explication ko", (q.reponse === q.bonne ? "Bravo. " : "Raté. ") + q.expl));
    if (mode === "partie" && gagnes.size === 6)
      carte.append(bloc("explication", `Gagné : six camemberts en ${posees} questions.`),
        bouton("Nouvelle partie", nouvellePartie, "actif"));
    else carte.append(bouton("Question suivante", suivante, "actif"));
  }
  el.append(carte);

  const vues = Object.values(stats);
  const essais = vues.reduce((a, s) => a + s.n, 0), reussis = vues.reduce((a, s) => a + s.r, 0);
  const connues = banque.filter(x => stats[x.id]).length;
  const tuiles = bloc("tuiles");
  const tuile = (valeur, nom) => {
    const t = bloc("tuile");
    t.append(bloc("valeur", valeur), bloc("nom", nom));
    tuiles.append(t);
  };
  tuile(`${connues}/${banque.length}`, "découvertes");
  tuile(essais ? `${Math.round(100 * reussis / essais)} %` : "–", "réussite");
  tuile(`${serie}`, "série en cours");
  if (mode === "partie") tuile(`${posees}`, "questions jouées");
  const progres = bloc("progres"), barreP = document.createElement("i");
  barreP.style.width = `${100 * connues / banque.length}%`;
  progres.append(barreP);
  el.append(tuiles, progres, bloc("aide", "Clavier : 1 à 4 pour répondre, Entrée pour continuer."), bilan());
}

// ---------- Mode Chrono : remettre quatre événements dans l'ordre ----------
let chrono = null;

function tirerSerie() {
  const pool = evts.filter(e => niveaux.has(e.niveau));
  for (let t = 0; t < 400; t++) {
    let src = pool;
    if (Math.random() < 0.5) { const er = hasard(ERES)[0]; src = pool.filter(e => e.ere === er); }
    if (src.length < 4) continue;
    const c = melange(src).slice(0, 4).sort((a, b) => a.an - b.an);
    if (c.every((e, i) => !i || e.an - c[i - 1].an >= (e.approx || c[i - 1].approx ? 25 : 3))) return c;
  }
  return null;
}

function nouvelleSerie() {
  const sol = tirerSerie();
  chrono = sol && { sol, ordre: melange(sol), places: new Set(), fautes: 0, ko: null, fini: false };
  afficher();
}

function cliquerCarte(e) {
  if (chrono.fini || chrono.places.has(e)) return;
  chrono.ko = null;
  if (chrono.sol[chrono.places.size] === e) {
    chrono.places.add(e);
    if (chrono.places.size === 4) {
      chrono.fini = true;
      chronoStats.jouees = (chronoStats.jouees || 0) + 1;
      if (!chrono.fautes) chronoStats.parfaites = (chronoStats.parfaites || 0) + 1;
      sauverChrono();
    }
  } else { chrono.fautes++; chrono.ko = e; }
  afficher();
}

function afficherChrono() {
  if (!chrono) {
    el.append(bloc("carte", "Pas assez d'événements pour les niveaux cochés."));
    return;
  }
  const carte = bloc("carte");
  carte.append(bloc("question", "Classez ces événements du plus ancien au plus récent."),
    bloc("aide", "Cliquez-les dans l'ordre chronologique, ou touches 1 à 4."));
  const liste = bloc("cartes-chrono");
  chrono.ordre.forEach((e, i) => {
    const rang = chrono.sol.indexOf(e);
    const pose = chrono.places.has(e);
    const b = bouton("", () => cliquerCarte(e), "carte-chrono" + (pose ? " posee" : "") + (chrono.ko === e ? " secoue" : ""));
    b.disabled = pose || chrono.fini;
    b.style.setProperty("--cat", couleurCat(e.cat));
    b.append(bloc("num", pose ? `${rang + 1}` : `${i + 1}`), bloc("titre-ev", e.titre));
    if (chrono.fini) b.append(bloc("date-ev", fmtAn(e.an, e.approx)), bloc("detail-ev", e.detail));
    liste.append(b);
  });
  carte.append(liste);
  if (chrono.fini) {
    carte.append(bloc(chrono.fautes ? "explication ko" : "explication ok",
      chrono.fautes ? `Terminé avec ${chrono.fautes} erreur${chrono.fautes > 1 ? "s" : ""}. Voici les dates.` : "Parfait, sans erreur !"),
      bouton("Nouvelle série", nouvelleSerie, "actif"));
  } else if (chrono.fautes) carte.append(bloc("aide", `Erreurs : ${chrono.fautes}`));
  el.append(carte);
  const tuiles = bloc("tuiles");
  for (const [v, n] of [[`${chronoStats.jouees || 0}`, "séries jouées"], [`${chronoStats.parfaites || 0}`, "séries parfaites"]]) {
    const t = bloc("tuile");
    t.append(bloc("valeur", v), bloc("nom", n));
    tuiles.append(t);
  }
  el.append(tuiles);
}

// ---------- Mode Frise : réviser sur une ligne du temps ----------
let ereFrise = "antiquite", revision = 0, horsEurope = true, culture = true, frisePos = 0, choisi = null, revele = new Set();
const REVISIONS = ["Tout afficher", "Masquer les titres", "Masquer les dates"];

function afficherFrise() {
  const onglets = bloc("legende");
  for (const [c, nom, , , couleur] of ERES) {
    const b = bouton(nom, () => { ereFrise = c; frisePos = 0; choisi = null; revele = new Set(); afficher(); }, "cam");
    b.style.cssText = `border-color:${couleur};` + (ereFrise === c ? `background:${couleur};color:#fff` : "");
    onglets.append(b);
  }
  const reglages = bloc("modes");
  REVISIONS.forEach((nom, i) => reglages.append(bouton(nom, () => { revision = i; revele = new Set(); afficher(); }, revision === i ? "actif" : "")));
  const hors = bouton("Monde hors Europe", () => { horsEurope = !horsEurope; frisePos = 0; choisi = null; afficher(); }, horsEurope ? "coche" : "");
  hors.setAttribute("aria-pressed", horsEurope);
  reglages.append(hors);
  const cult = bouton("Arts et lettres", () => { culture = !culture; frisePos = 0; choisi = null; afficher(); }, culture ? "coche" : "");
  cult.setAttribute("aria-pressed", culture);
  reglages.append(cult);
  el.append(onglets, reglages);

  const liste = evts.filter(e => e.ere === ereFrise && niveaux.has(e.niveau) && (horsEurope || e.zone !== "M") && (culture || !CULTURE[e.zone]));
  if (!liste.length) { el.append(bloc("carte", "Aucun événement pour ces réglages.")); return; }
  const ppy = 2400 / Math.max(1, liste.at(-1).an - liste[0].an);
  let x = 90;
  const xs = liste.map((e, i) => (x += i ? Math.min(360, Math.max(130, (e.an - liste[i - 1].an) * ppy)) : 0));
  const H = 440;

  const zone = bloc("frise-zone"), fr = bloc("frise");
  zone.tabIndex = 0;
  zone.setAttribute("aria-label", "Frise chronologique : défilez horizontalement");
  fr.style.cssText = `width:${x + 110}px;height:${H}px`;
  const axe = bloc("axe");
  fr.append(axe);

  const detail = bloc("carte frise-det");
  const boutons = new Map();
  const remplir = (b, e) => {
    const vu = revision === 0 || revele.has(e);
    b.replaceChildren(bloc("d", !vu && revision === 2 ? "date ?" : fmtAn(e.an, e.approx)),
      bloc("t", !vu && revision === 1 ? "titre ?" : e.titre));
    b.classList.toggle("masque", !vu);
    b.classList.toggle("choisi", e === choisi);
  };
  const montrer = () => {
    detail.replaceChildren();
    if (!choisi) { detail.append(bloc("aide", "Cliquez sur un événement pour le détail. Flèches gauche et droite pour défiler.")); return; }
    const t = bloc("tete");
    t.append(bloc("badge-cat", nomCat(choisi.cat)), bloc("diff", NIVEAUX[choisi.niveau - 1]));
    detail.style.setProperty("--cat", couleurCat(choisi.cat));
    detail.append(t, bloc("question", `${fmtAn(choisi.an, choisi.approx)} : ${choisi.titre}`), bloc("explication", choisi.detail));
  };
  liste.forEach((e, i) => {
    const lane = i % 4, haut = lane % 2 === 0, tige = lane >= 2 ? 110 : 36;
    const couleur = couleurCat(e.cat);
    const pos = (d) => haut ? `bottom:${H / 2 + d}px` : `top:${H / 2 + d}px`;
    const st = bloc("tige");
    st.style.cssText = `left:${xs[i]}px;height:${tige}px;${pos(0)};background:${couleur}`;
    const pt = bloc("pt");
    pt.style.cssText = `left:${xs[i]}px;background:${couleur}`;
    const b = bouton("", () => {
      revele.add(e);
      const avant = choisi;
      choisi = e;
      remplir(b, e);
      if (avant && boutons.has(avant)) remplir(boutons.get(avant), avant);
      montrer();
    }, "fiche");
    b.style.cssText = `left:${xs[i]}px;${pos(tige)};border-color:${couleur}`;
    boutons.set(e, b);
    remplir(b, e);
    fr.append(st, pt, b);
  });
  zone.append(fr);
  zone.onscroll = () => { frisePos = zone.scrollLeft; };
  montrer();
  el.append(bloc("aide", `${liste.length} événements, du plus ancien au plus récent.`), zone, detail);
  zone.scrollLeft = frisePos;
}

// Taux de réussite (toutes tentatives) par catégorie et par niveau.
function bilan() {
  const d = document.createElement("details");
  d.className = "bilan";
  d.open = bilanOuvert;
  d.ontoggle = () => { bilanOuvert = d.open; };
  const taux = filtre => {
    let n = 0, r = 0;
    for (const q of banque.filter(filtre)) if (stats[q.id]) { n += stats[q.id].n; r += stats[q.id].r; }
    return n ? `${Math.round(100 * r / n)} % (${n})` : "–";
  };
  const t = document.createElement("table");
  const rangee = cellules => {
    const tr = t.insertRow();
    for (const c of cellules) {
      const td = tr.insertCell();
      td.textContent = c;
      const pct = /^(\d+) %/.exec(c);
      if (pct) td.style.background = `hsl(${pct[1] * 1.2} 60% 30% / .75)`;
    }
  };
  rangee(["Réussite (essais)", ...NIVEAUX, "Total"]);
  for (const [c, nom] of CATS)
    rangee([nom, ...NIVEAUX.map((_, i) => taux(q => q.cat === c && q.niveau === i + 1)), taux(q => q.cat === c)]);
  const titre = document.createElement("summary");
  titre.textContent = "Tableau de bord";
  d.append(titre, t);
  return d;
}

addEventListener("keydown", e => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
  if (mode === "frise") {
    const z = el.querySelector(".frise-zone");
    if (z && (e.key === "ArrowRight" || e.key === "ArrowLeft") && !e.target.closest("input, select")) {
      e.preventDefault();
      z.scrollBy({ left: e.key === "ArrowRight" ? 400 : -400, behavior: calme ? "auto" : "smooth" });
    }
    return;
  }
  if (mode === "chrono") {
    if (!chrono) return;
    if (!chrono.fini && /^[1-4]$/.test(e.key)) el.querySelectorAll(".cartes-chrono button")[+e.key - 1]?.click();
    else if (e.key === "Enter" && chrono.fini && !e.target.closest("button, summary, a")) {
      e.preventDefault();
      nouvelleSerie();
    }
    return;
  }
  if (!courante) return;
  if (courante.reponse === null && /^[1-4]$/.test(e.key)) {
    el.querySelectorAll(".choix button")[+e.key - 1]?.click();
  } else if (e.key === "Enter" && courante.reponse !== null && !e.target.closest("button, summary, a")) {
    e.preventDefault();
    if (mode === "partie" && gagnes.size === 6) nouvellePartie(); else suivante();
  }
});

charger().then(suivante).catch(e => { el.textContent = "Erreur de chargement : " + e.message; });
