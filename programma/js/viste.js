/* Le schermate: sezioni (Lega, Gym, Trainers, Ho-Oh, Raid), scelta del team, pagina di una guida.
   La pagina di un combattimento sta in passi.js; i pezzi di grafica in pezzi.js. */
'use strict';

/* le «rerun» a tappe (Gym Rerun, Trainer Rerun): regioni in ordine, ogni tappa porta alla prossima */
const inGiro = c => c.sez === 'gym' || c.sez === 'trainer';
/* le sezioni divise per regioni: una guida per regione dello stesso team */
const aRegioni = c => c.sez === 'e4' || inGiro(c);
/* la voce della barra in basso a cui appartiene una guida */
const sezioneDi = c => ({ trainer: 'red', allenatore: 'red' }[c.sez] || c.sez || '');
const nomeRegione = r => L(REGIONI[r] || r);
const spritesTeam = t => `<span class="sprites-team">${(t.pokemon || []).map(p => imgSprite(p, 'pk')).join('')}</span>`;

/* ---------- da dove si entra in una sezione ----------
   Lega, Gym, Trainer Rerun: l'ultima regione vista del team scelto. Ho-Oh e gli altri allenatori: la guida del team scelto.
   Così un tocco sulla barra porta già all'elenco delle palestre, senza pagine di mezzo. */
function guidaDiSezione(k) {
  const t = teamAttuale(k);
  if (!t) return null;
  if (t.guida) return t.guida;
  const g = (t.guide || []).find(x => x.regione === pref.leggi('regione.' + k, '')) || (t.guide || [])[0];
  return g ? g.guida : null;
}
/* chi apre una guida da un link la ritrova anche dalla barra: si ricordano team e regione */
function ricorda(id) {
  const c = contesto[id] || {}, k = c.sotto || c.sez;
  if (c.team && LISTA[k]) pref.scrivi('team.' + k, c.team.id);
  if (c.regione) pref.scrivi('regione.' + k, c.regione);
}
async function vistaSezione(cat) {
  cat = CATEGORIE.some(c => c.id === cat) ? cat : pref.leggi('categoria', 'gym');
  pref.scrivi('categoria', cat);
  if (cat === 'red') return vistaTrainers();
  if (cat === 'raid') return vistaElencoRaid();
  const id = guidaDiSezione(cat);
  if (!id) return mostra({ testata: Pezzi.testata({ titolo: esc(titoloCat(cat, 0)) }), corpo: gestione(cat) || '<p class="vuoto">Qui non c\'è ancora nessuna guida.</p>', sezione: cat, casa: true });
  return vistaGuida(id, await caricaGuida(id), null, true);
}
/* Trainers: una riga per allenatore, tre delle quali portano subito alla guida del team scelto */
function vistaTrainers() {
  const righe = TRAINERS.map(k => {
    const t = teamAttuale(k), ritr = titoloT(k, 2);
    return Pezzi.riga({ url: '#/t/' + k, figura: imgRitratto(ritr, 'tr', ritr === 'yulikk' ? ' title="YulikK"' : ''), titolo: esc(titoloT(k, 0)), sotto: esc(titoloT(k, 1)), lato: t ? (t.pokemon || []).slice(0, 2).map(p => imgSprite(p, 'pk')).join('') : '' });
  }).join('');
  mostra({ testata: Pezzi.testata({ titolo: `<span${ed(CC, ['titoli', 'red', 0], 'riga', { base: TITOLI.red })}>${esc(titoloCat('red', 0))}</span>` }), corpo: `<div class="lista opzioni">${righe}</div>`, sezione: 'red', casa: true });
}
/* Raid: una riga per boss */
const breve = nome => L(nome).split(' · ')[0];   // «Percorso 9 · Centro Commerciale» → «Percorso 9» nei titoli grandi
const luogo = r => L(r.luogo || '').replace(' — ', ', ');
function vistaElencoRaid() {
  const righe = RAID.map(r => {
    const n = r.strategie.length;
    return Pezzi.riga({ url: href('raid', r.id), figura: imgSprite(r.icona || r.boss, 'pk grande'), titolo: esc(r.boss), sotto: esc(luogo(r)), lato: n > 1 ? `<small>${n} strategie</small>` : '' });
  }).join('');
  mostra({ testata: Pezzi.testata({ titolo: esc(titoloCat('raid', 0)), sotto: 'Boss da affrontare in quattro' }), corpo: (MOD ? '' : `<div class="lista opzioni">${righe}</div>`) + gestione('raid'), sezione: 'raid', casa: true });
}
/* un raid: si entra nella prima strategia (o nell'ultima usata); le altre sono linguette in cima */
async function vistaRaid(id) {
  const r = RAID.find(x => x.id === id);
  if (!r) return vistaErrore('Raid non trovato.');
  if (MOD || !r.strategie.length) return vistaStrategie(r);
  const s = r.strategie.find(x => x.id === pref.leggi('strategia.' + id, '')) || r.strategie[0];
  return vistaGuida('raid_' + s.id, await caricaGuida('raid_' + s.id));
}

/* ---------- scelta del team per una sezione: viene ricordato ---------- */
function vistaSceltaTeam(cat) {
  const lista = listaTeam(cat), attuale = teamAttuale(cat);
  const nome = TRAINERS.includes(cat) ? titoloT(cat, 0) : titoloCat(cat, 0);
  const voci = lista.map((t, ti) => Pezzi.riga({
    url: `#/usa/${cat}/${encodeURIComponent(t.id)}`, scelta: !!attuale && t.id === attuale.id, classe: 'riga-team',
    figura: MOD ? spriteEd(t.icona, 'pk', CC, [LISTA[cat], ti, 'icona']) : '',
    titolo: `<span${ed(CC, [LISTA[cat], ti, 'nome'], 'riga')}>${esc(L(t.nome))}</span>`, sotto: esc(t.det || (t.variante && !t.nome.includes(t.variante) ? t.variante : '')),
    dentro: spritesTeam(t), fine: az(CC, [LISTA[cat], ti], 'su giu del', { team: true })
  })).join('');
  mostra({ testata: Pezzi.testata({ titolo: 'Scegli il team', sotto: esc(nome), bassa: true }), corpo: `<div class="lista opzioni">${voci}</div>${piu(CC, [LISTA[cat]], 'Nuovo team', 'team-' + cat)}<div class="azioni">${INDIETRO()}</div>`, sezione: sezioneDi({ sez: TRAINERS.includes(cat) ? 'allenatore' : cat }) });
}

/* in modalità modifica le guide dei raid si cambiano dal modulo dei turni (sono generate da lì) */
const docModificabile = id => id.startsWith('raid_') ? null : docGuida(id);
/* i crediti in fondo alla guida: si cambiano con la penna («crediti» nel catalogo, valgono per tutte le regioni del team). Finché nessuno li ha scritti
   si ricavano da «guidaDi» (chi l'ha creata) e «traduzione» («nessuna» = scritta dalla gilda). Una guida di un autore esterno la gilda l'ha solo tradotta, e si deve capire */
const DELLA_GILDA = /^(willoz|masongod|yulikk)$/i;
function creditiBase(t) {
  const nostra = t.traduzione === 'nessuna' || (!t.traduzione && DELLA_GILDA.test(t.guidaDi || ''));
  const trad = nostra ? '' : t.traduzione || (t.guidaDi ? 'team willØwisp' : ''), gruppo = /^team\b/i.test(trad);
  if (t.guidaDi) return `Guida di **${t.guidaDi}**` + (!trad ? ', willØwisp community' : gruppo ? `\nTraduzione ${trad}` : `\nTraduzione di **${trad}**, willØwisp community`);
  return !trad ? 'Traduzione a cura di willØwisp community' : gruppo ? `Traduzione ${trad}` : `Traduzione e adattamento di **${trad}**, willØwisp community`;
}
const righeCrediti = (testo, vuoto) => testo ? String(testo).split('\n').map(r => markup(r)).join('<br>') : MOD ? `<span class="ed-vuoto">＋ ${vuoto}</span>` : '';
const firmaGuida = c => {
  const t = c.strategia || c.team;
  if (!t) return '';
  const base = creditiBase(t), via = c.strategia ? ['raid', c.ri, 'strategie', c.si, 'crediti'] : [LISTA[c.sotto || c.sez], c.ti, 'crediti'];
  return `<p class="firma-guida"${ed(CC, via, 'testo', { base: { crediti: base } })}>${righeCrediti(t.crediti ?? base, 'crediti della guida')}</p>`;
};
/* i crediti dell'app, in fondo a ogni pagina: anche questi si cambiano con la penna */
const CREDITI_APP = 'App di **Yulikk** e del team willØwisp, icona di **dietranch**';
function creditiApp() {
  const p = $('#crediti-app');
  p.outerHTML = `<span id="crediti-app"${ed(CC, ['crediti'], 'testo', { base: { crediti: CREDITI_APP } })}>${righeCrediti(CAT.crediti ?? CREDITI_APP, 'crediti dell\'app')}</span>`;
  marchia($('.crediti'));
}
/* titolo, sottotitolo e figura della testata di una guida */
function testataGuida(id, g, c, D) {
  const eroe = p => imgRitratto(p, 'eroe'), boss = p => imgSprite(p, 'eroe boss');
  if (c.sez === 'raid') return { titolo: esc(c.raid.boss), sotto: esc(c.strategia.nome), figura: boss(c.raid.icona || c.raid.boss) };
  if (aRegioni(c)) return { titolo: nomeRegione(c.regione), sotto: esc(L(c.team.nome)), figura: c.sez === 'trainer' ? eroe('yulikk') : c.sez === 'e4' ? eroe(CAMPIONI[c.regione]) : '' };
  if (c.sez === 'allenatore') return { titolo: esc(titoloT(c.sotto, 0)), sotto: esc(L(c.team.nome)), figura: eroe(titoloT(c.sotto, 2)) };
  if (c.sez === 'hooh') return { titolo: 'Ho-Oh', sotto: esc(L(c.team.nome)), figura: boss('hooh') };
  return { titolo: `<span${ed(D, ['title'], 'riga')}>${esc(L(g.title))}</span>` };
}
/* appunto in cima a tutta una sezione («queste guide non workano…»): sta nel catalogo, in «avvisi», si cambia o si toglie con la penna e vale per tutti i team */
function avvisoSezione(k) {
  const t = CAT.avvisi && CAT.avvisi[LISTA[k]];
  return t || MOD ? `<p class="avviso di-sezione"${ed(CC, ['avvisi', LISTA[k]])}>${t ? markup(t) : '<span class="ed-vuoto">＋ appunto in cima alla sezione</span>'}</p>` : '';
}
/* le linguette in cima a una guida: regioni del team, versioni di un allenatore, strategie di un raid */
function linguetteGuida(id, c) {
  if (aRegioni(c)) return Pezzi.linguette(c.team.guide.map(g => ({ testo: nomeRegione(g.regione), url: href('g', g.guida), scelta: g.guida === id })), 'uguali');
  if (c.sez === 'raid') return Pezzi.linguette(c.raid.strategie.map(s => ({ testo: esc(s.nome), url: href('g', 'raid_' + s.id), scelta: 'raid_' + s.id === id })), 'uguali');
  return '';
}

/* ---------- pagina di una guida ----------
   gruppo: indice di una palestra o di un allenatore, quando bisogna ancora dire con cosa inizia l'avversario */
function vistaGuida(id, g, gruppo = null, casa = false) {
  const c = contesto[id] || {}, D = docModificabile(id), k = c.sotto || c.sez;
  ricorda(id);
  if (c.sez === 'raid') pref.scrivi('strategia.' + c.raid.id, c.strategia.id);
  colAttivo = coloriPer(id);
  if (gruppo != null && g.groups && g.groups[gruppo]) return vistaLead(id, g, gruppo, c, D);
  const t = testataGuida(id, g, c, D);
  const lato = [];
  const princ = (g.groups || []).filter(gr => !gr.extra && !gr.opzionale);
  if (inGiro(c)) {
    const giro = mappaSVG(c.regione, princ.map(gr => cittaGruppo(c.regione, gr)), 'giro');
    if (giro) lato.push(popupMappa('Mappa', giro, 'Le tappe nell\'ordine consigliato per questo team.'));
  }
  if (c.team && (listaTeam(k).length > 1 || MOD)) lato.push(Pezzi.pulsante({ url: '#/team/' + k, testo: 'Cambia team' }));
  const testata = Pezzi.testata({ ...t, lato: lato.join('') });

  let h = (LISTA[k] ? avvisoSezione(k) : '') + linguetteGuida(id, c);
  if (MOD && !D) h += `<button type="button" class="bottone ed-apri ed-grande" data-raid="${esc(id.slice(5))}">✎ Modifica questo raid (turni, giocatori, testi)</button>`;
  if (MOD && D && t.titolo && !t.titolo.includes('data-ed')) h += `<p class="ed-aiuto">Titolo della guida: <span${ed(D, ['title'], 'riga')}>${esc(L(g.title))}</span></p>`;
  // le frasi di introduzione: nelle sezioni a regioni vengono dopo l'elenco (palestre e allenatori subito in vista), nelle altre prima
  let intro = '';
  if (g.lead || (MOD && D)) intro += `<div class="lead"${ed(D, ['lead'])}>${g.lead ? markup(g.lead) : '<span class="ed-vuoto">＋ testo introduttivo</span>'}</div>`;
  if (g.warning) intro += [].concat(g.warning).map((w, i) => `<div class="avviso"${ed(D, Array.isArray(g.warning) ? ['warning', i] : ['warning'])}>${markup(MOD ? w : w.replace(/^\s*⚠️?\s*/, ''))}</div>`).join('');
  else if (MOD && D) intro += `<div class="avviso"${ed(D, ['warning'])}><span class="ed-vuoto">＋ avviso</span></div>`;
  if (!aRegioni(c)) h += intro;

  if (g.groups && g.groups.length) {
    // le palestre «extra» (in caso di tempo avanzato) stanno in una sezione a parte, fuori dal percorso consigliato
    // (le «opzionali» restano in elenco al loro posto, ma fuori dalla mappa)
    const voce = (gr, i) => {
      const diretto = gr.entries.length === 1;
      const det = gr.det || (gr.opzionale ? 'Facoltativa' : diretto || c.sez === 'e4' ? '' : `${gr.entries.length} possibili inizi`);
      const amici = diretto ? pokemonLead(g, gr.entries[0].nodeId) : [];
      return Pezzi.riga({
        url: diretto && !MOD ? href('g', id, gr.entries[0].nodeId) : href('g', id, '@' + i), attr: ` data-cerca="${slug(gr.name)}"`,
        figura: ritrattoEd(gr.portrait, 'tr', D, ['groups', i, 'portrait']),
        titolo: `<span${ed(D, ['groups', i, 'name'], 'riga')}>${esc(L(gr.name))}</span>`,
        sotto: det || MOD ? `<span${ed(D, ['groups', i, 'det'], 'riga')}>${esc(det || '＋ descrizione')}</span>` : '',
        lato: (gr.pokemon || amici).slice(0, c.sez === 'raid' ? 3 : 2).map(p => imgSprite(p, 'pk')).join(''), fine: az(D, ['groups', i], 'su giu del')
      });
    };
    const domanda = L(g.groupPrompt || '');
    if (c.sez === 'raid') h += `<h2>${esc(domanda)}</h2>`;
    else if (MOD && D) h += `<h2${ed(D, ['groupPrompt'], 'riga')}>${esc(domanda || 'Scegli')}</h2>`;
    h += `<div class="lista opzioni">${g.groups.map((gr, i) => gr.extra ? '' : voce(gr, i)).join('')}</div>`;
    if (princ.length < g.groups.length && g.groups.some(gr => gr.extra)) h += `<h2>Se ti avanza tempo</h2><div class="lista opzioni">${g.groups.map((gr, i) => gr.extra ? voce(gr, i) : '').join('')}</div>`;
    h += piu(D, ['groups'], c.sez === 'gym' ? 'Palestra' : c.sez === 'e4' ? 'Membro' : 'Gruppo', 'gruppo');
  } else if (g.entryPoints) {
    h += `<h2${ed(D, ['homePrompt'], 'riga')}>${esc(L(g.homePrompt || 'Scegli'))}</h2>`;
    h += g.entryPoints.length === 1 && !MOD ? `<div class="lista opzioni">${Pezzi.riga({ url: href('g', id, g.entryPoints[0].nodeId), titolo: esc(L(g.entryPoints[0].label)).replace(/^Turno/, 'Inizia dal turno'), lato: (c.team && c.team.pokemon || []).slice(0, 3).map(p => imgSprite(p, 'pk')).join('') })}</div>` : grigliaIngressi(id, g.entryPoints, null, D, ['entryPoints']);
    h += piu(D, ['entryPoints'], 'Punto di partenza', 'ingresso');
  }

  // da consultare prima di partire: squadra, sezioni informative, legenda
  let sotto = aRegioni(c) ? intro : '';
  if (c.sez === 'raid') sotto += sezioniRaid(id, g);
  else {
    if (c.team) sotto += pannelloPaste(c.team.id, c.team.pokepaste, `<span class="squadra-titolo">Squadra${spritesTeam(c.team)}</span>`);
    if (g.info) sotto += g.info.map((s, i) => sezioneInfo(s, D, i)).join('');
    if (MOD && D) sotto += piu(D, ['info'], 'Sezione informativa', 'info');
  }
  if (g.legend) sotto += Pezzi.pannello({ titolo: 'Legenda', aperto: MOD, contenuto: `${g.legend.map((l, i) => `<p><b${ed(D, ['legend', i, 'term'])}>${markup(l.term)}</b>: <span${ed(D, ['legend', i, 'meaning'])}>${markup(l.meaning)}</span>${az(D, ['legend', i], 'del')}</p>`).join('')}${piu(D, ['legend'], 'Voce della legenda', 'legenda')}` });
  if (sotto) h += `<section class="consulta"><h2>Prima di partire</h2>${sotto}</section>`;
  if (casa) h += gestione(k); else h += `<div class="azioni">${INDIETRO()}</div>`;
  h += firmaGuida(c);
  mostra({ testata, corpo: h, sezione: sezioneDi(c), casa });
}
/* i Pokémon con cui si comincia un passaggio («Lead: A e B»), per mostrarli accanto alla palestra */
function pokemonLead(g, nid) {
  const n = (g.nodes || {})[nid];
  return n && n.leadHint ? pokemonDa(senzaColori(n.leadHint).replace(/\s+(e|and)\s+|\s*,\s*/gi, ' + ')).alternative.flat() : [];
}
/* «Con cosa inizia l'avversario?»: una carta per ogni Pokémon possibile */
function vistaLead(id, g, gruppo, c, D) {
  const gr = g.groups[gruppo], p = ['groups', gruppo, 'entries'];
  const testata = Pezzi.testata({ titolo: `<span${ed(D, ['groups', gruppo, 'name'], 'riga')}>${esc(L(gr.name))}</span>`, sotto: sottotitolo(id, g, c), figura: ritrattoEd(gr.portrait, 'eroe', D, ['groups', gruppo, 'portrait']) });
  mostra({ testata, corpo: tappeGuida(id, g, gruppo, c) + `<h2>Con cosa inizia?</h2>` + grigliaIngressi(id, gr.entries, null, D, p) + piu(D, p, 'Lead dell\'avversario', 'ingresso') + `<div class="azioni">${INDIETRO()}</div>` + firmaGuida(c), sezione: sezioneDi(c) });
}
/* «Hoenn, 7 Hells»: porta all'elenco della regione */
function sottotitolo(id, g, c) {
  const testo = c.sez === 'raid' ? c.strategia.nome : aRegioni(c) ? `${nomeRegione(c.regione)}, ${L(c.team.nome)}` : c.team ? L(c.team.nome) : L(g.title);
  return `<a href="${href('g', id)}">${esc(testo)}</a>`;
}
/* le altre palestre (o gli altri membri) della stessa guida, sempre a un tocco */
function tappeGuida(id, g, gi, c) {
  if (!g.groups || !aRegioni(c) || !g.groups.some(x => x.portrait)) return '';
  return Pezzi.tappe(g.groups.map((gr, i) => ({ ritratto: gr.portrait, nome: L(gr.name), scelta: i === gi, extra: gr.extra, url: gr.entries.length === 1 && !MOD ? href('g', id, gr.entries[0].nodeId) : href('g', id, '@' + i) })).filter(x => !x.extra || x.scelta));
}
function grigliaIngressi(id, voci, base, D, p) {
  return (voci.length > 8 ? '<input class="cerca" type="search" placeholder="Cerca un Pokémon" aria-label="Cerca un Pokémon">' : '')
    + `<div class="griglia opzioni">${voci.map((e, i) => Pezzi.carta({
      url: href('g', id, base ? base + '~' + e.nodeId : e.nodeId), attr: ` data-cerca="${slug(e.label)}"`,
      figura: e.portrait ? ritrattoEd(e.portrait, 'tr', D, p && [...p, i, 'portrait']) : SPRITE_NOTI.has(fileSprite(primoPokemon(e.label))) ? imgSprite(primoPokemon(e.label), 'pk') : '',
      titolo: `<span${ed(D, p && [...p, i, 'label'])}>${piano(e.label)}</span>`, fine: p ? az(D, [...p, i], 'del') : ''
    })).join('')}</div>`;
}
/* «Gengar veloce» → Gengar (per mostrarne lo sprite) */
function primoPokemon(testo) {
  const parole = senzaColori(testo).replace(/^vs\.?\s+/i, '').split(/\s+/);
  for (let k = Math.min(3, parole.length); k > 0; k--) { const n = parole.slice(0, k).join(' '); if (SPRITE_NOTI.has(fileSprite(n))) return n; }
  return testo;
}

/* ---------- modalità modifica: gestire team, regioni, raid e strategie del catalogo ---------- */
function gestione(k) {
  if (!MOD) return '';
  const p = [LISTA[k]], titolo = t => `<h2>${t}</h2>`;
  if (k === 'raid') return titolo('Raid') + `<div class="lista">${RAID.map((r, ri) => Pezzi.riga({ url: href('raid', r.id), figura: spriteEd(r.icona || r.boss, 'pk grande', CC, ['raid', ri, 'icona']),
    titolo: `<span${ed(CC, ['raid', ri, 'boss'], 'riga')}>${esc(r.boss)}</span> <small${ed(CC, ['raid', ri, 'stelle'], 'numero')}>${'★'.repeat(r.stelle || 0) || '＋ stelle'}</small>`,
    sotto: `<span${ed(CC, ['raid', ri, 'luogo'], 'riga')}>${esc(L(r.luogo || '＋ luogo'))}</span>`, fine: az(CC, ['raid', ri], 'su giu del') })).join('')}</div>` + piu(CC, ['raid'], 'Nuovo raid', 'raid');
  const t = teamAttuale(k), ti = listaTeam(k).indexOf(t);
  if (!t) return piu(CC, p, 'Nuovo team', 'team-' + k);
  const tp = [...p, ti];
  let h = titolo('Gestione del team') + `<div class="gestione"><p>Nome: <span${ed(CC, [...tp, 'nome'], 'riga')}>${esc(t.nome)}</span></p><p>Variante: <span${ed(CC, [...tp, 'variante'], 'riga')}>${esc(t.variante || '＋ variante')}</span></p>
    <p>Icona: ${spriteEd(t.icona, 'pk', CC, [...tp, 'icona'])}</p><div class="sprites-team"${ed(CC, [...tp, 'pokemon'], 'squadra')}>${(t.pokemon || []).map(x => imgSprite(x, 'pk')).join('') || '<span class="ed-vuoto">＋ Pokémon del team</span>'}</div></div>`;
  if (t.guide) h += titolo('Regioni') + `<div class="lista">${t.guide.map((g, i) => Pezzi.riga({ url: href('g', g.guida), titolo: `<span${ed(CC, [...tp, 'guide', i, 'regione'], 'regione')}>${nomeRegione(g.regione)}</span>`, fine: az(CC, [...tp, 'guide', i], 'su giu del', { guida: g.guida }) })).join('')}</div>` + (k === 'e4' || k === 'gym' ? piu(CC, [...tp, 'guide'], 'Regione', 'regione-' + k) : '');
  return h;
}
function vistaStrategie(r) {
  const ri = RAID.indexOf(r);
  const voci = r.strategie.map((s, si) => Pezzi.riga({ url: href('g', 'raid_' + s.id), figura: spriteEd(s.icona, 'pk grande', CC, ['raid', ri, 'strategie', si, 'icona']),
    titolo: `<span${ed(CC, ['raid', ri, 'strategie', si, 'nome'], 'riga')}>${esc(s.nome)}</span>`, sotto: `<span${ed(CC, ['raid', ri, 'strategie', si, 'det'], 'riga')}>${esc(s.det || '＋ descrizione')}</span>`, fine: az(CC, ['raid', ri, 'strategie', si], 'su giu del', { raid: s.id }) })).join('');
  mostra({ testata: Pezzi.testata({ titolo: esc(r.boss), sotto: esc(L(r.luogo || '')), figura: imgSprite(r.icona || r.boss, 'eroe boss') }), corpo: `<h2>Strategie</h2><div class="lista opzioni">${voci}</div>${piu(CC, ['raid', ri, 'strategie'], 'Strategia', 'strategia')}<div class="azioni">${INDIETRO()}</div>`, sezione: 'raid' });
}
