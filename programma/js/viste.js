/* Le schermate: sezioni (Lega, Gym, Trainers, Ho-Oh, Raid), scelta del team, pagina di una guida.
   La pagina di un combattimento sta in passi.js; i pezzi di grafica in pezzi.js. */
'use strict';

/* le «rerun» a tappe (Gym Rerun, Trainer Rerun): regioni in ordine, ogni tappa porta alla prossima */
const inGiro = c => c.sez === 'gym' || c.sez === 'trainer';
/* le sezioni divise per regioni: una guida per regione dello stesso team */
const aRegioni = c => c.sez === 'e4' || inGiro(c);
/* la voce della barra in basso a cui appartiene una guida */
const sezioneDi = c => ({ trainer: 'red', allenatore: 'red' }[c.sez] || c.sez || '');
const nomeRegione = r => L(REGIONI[r] ? scritta('regione.' + r) : r);
const regioneEd = r => mod(CC, ['testi', 'regione.' + r], 'scritta', nomeRegione(r));
const regioneMano = r => nomeRegione(r) + mano(CC, ['testi', 'regione.' + r], 'scritta');
/* il team e la strategia di una guida, col posto in cui stanno nel catalogo */
const viaTeam = (c, campo) => [LISTA[c.sotto || c.sez], c.ti, campo];
const teamEd = (c, titolo) => mod(CC, viaTeam(c, 'nome'), 'riga', esc(titolo ? nomeTeam(c.team.nome, titolo) : L(c.team.nome)));
const strategiaEd = c => mod(CC, ['raid', c.ri, 'strategie', c.si, 'nome'], 'riga', esc(c.strategia.nome));
const pokemonEd = (c, html) => mod(CC, viaTeam(c, 'pokemon'), 'squadra', html);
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
  if (!id) return mostra({ testata: Pezzi.testata({ titolo: titoloCatEd(cat, 0) }), corpo: gestione(cat) || `<p class="vuoto">${scrittaEd('vuota')}</p>`, sezione: cat, casa: true });
  return vistaGuida(id, await caricaGuida(id), null, true);
}
/* Trainers: una riga per allenatore, tre delle quali portano subito alla guida del team scelto */
function vistaTrainers() {
  const righe = TRAINERS.map(k => {
    const t = teamAttuale(k), ritr = titoloT(k, 2);
    return Pezzi.riga({ url: '#/t/' + k, figura: imgRitratto(ritr, 'tr', (ritr === 'yulikk' ? ' title="YulikK"' : '') + ed(CC, ['titoli', 't_' + k, 2], 'ritratto', { base: TITOLI_T[k] })), titolo: titoloTEd(k, 0), sotto: titoloTEd(k, 1), lato: t ? (t.pokemon || []).slice(0, 2).map(p => imgSprite(p, 'pk')).join('') : '' });
  }).join('');
  mostra({ testata: Pezzi.testata({ titolo: titoloCatEd('red', 0) }), corpo: `<div class="lista opzioni">${righe}</div>`, sezione: 'red', casa: true });
}
/* Raid: una riga per boss */
/* il nome di un team senza ripetere il titolo che ha accanto: «Red (Colorato)» sotto «Red» → «Colorato» */
function nomeTeam(nome, titolo) {
  if (MOD) return L(nome);
  const x = L(nome).replace(new RegExp(`(^|[\\s-])${rxEsc(titolo)}(\\s+strat)?(?=$|[\\s(])`, 'i'), ' ').replace(/^[\s—-]+|[\s—-]+$/g, '').replace(/^\((.*)\)$/, '$1');
  return x ? x[0].toUpperCase() + x.slice(1) : L(nome);
}
const breve = nome => L(nome).split(' · ')[0];   // «Percorso 9 · Centro Commerciale» → «Percorso 9» nei titoli grandi
const luogo = r => L(r.luogo || '').replace(' — ', ', ');
function vistaElencoRaid() {
  const righe = RAID.map(r => {
    const n = r.strategie.length;
    return Pezzi.riga({ url: href('raid', r.id), figura: imgSprite(r.icona || r.boss, 'pk grande'), titolo: esc(r.boss), sotto: esc(luogo(r)), lato: n > 1 ? `<small>${esc(scritta('raid.quante', { n }))}</small>` : '' });
  }).join('');
  mostra({ testata: Pezzi.testata({ titolo: titoloCatEd('raid', 0), sotto: scrittaEd('raid.sotto') }), corpo: (MOD ? '' : `<div class="lista opzioni">${righe}</div>`) + gestione('raid'), sezione: 'raid', casa: true });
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
    titolo: `<span${ed(CC, [LISTA[cat], ti, 'nome'], 'riga')}>${esc(nomeTeam(t.nome, nome))}</span>`, sotto: mod(CC, [LISTA[cat], ti, 'det'], 'riga', esc(t.det || (t.variante && !t.nome.includes(t.variante) ? t.variante : '')), { vuoto: 'descrizione' }),
    dentro: mod(CC, [LISTA[cat], ti, 'pokemon'], 'squadra', spritesTeam(t)), fine: az(CC, [LISTA[cat], ti], 'su giu del', { team: true })
  })).join('');
  mostra({ testata: Pezzi.testata({ titolo: scrittaEd('scegliTeam'), sotto: TRAINERS.includes(cat) ? titoloTEd(cat, 0) : titoloCatEd(cat, 0), bassa: true }), corpo: `<div class="lista opzioni">${voci}</div>${piu(CC, [LISTA[cat]], 'Nuovo team', 'team-' + cat)}`, sezione: sezioneDi({ sez: TRAINERS.includes(cat) ? 'allenatore' : cat }) });
}

/* le pagine dei raid sono generate dal loro documento (raid/<id>.json): la penna ci arriva da lì, con i posti segnati in «via» */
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
  // figure fisse (campione di una regione, Ho-Oh): se si cambiano con la penna stanno fra i «testi» del catalogo
  const fissa = (k, base, fa) => fa(CAT.testi && CAT.testi[k] || base, 'eroe' + (fa === spriteEd ? ' boss' : ''), CC, ['testi', k], { base: { [k]: base } });
  if (c.sez === 'raid') return { titolo: mod(CC, ['raid', c.ri, 'boss'], 'riga', esc(c.raid.boss)), sotto: strategiaEd(c), figura: spriteEd(c.raid.icona || c.raid.boss, 'eroe boss', CC, ['raid', c.ri, 'icona']) };
  const allenatore = k => ritrattoEd(titoloT(k, 2), 'eroe', CC, ['titoli', 't_' + k, 2], { base: TITOLI_T[k] });
  if (aRegioni(c)) return { titolo: regioneEd(c.regione), sotto: teamEd(c), figura: c.sez === 'trainer' ? allenatore('trainer') : c.sez === 'e4' ? fissa('campione.' + c.regione, CAMPIONI[c.regione], ritrattoEd) : '' };
  if (c.sez === 'allenatore') return { titolo: titoloTEd(c.sotto, 0), sotto: teamEd(c, titoloT(c.sotto, 0)), figura: allenatore(c.sotto) };
  if (c.sez === 'hooh') return { titolo: titoloCatEd('hooh', 0), sotto: teamEd(c, 'Ho-Oh'), figura: fissa('figura.hooh', 'hooh', spriteEd) };
  return { titolo: `<span${ed(D, ['title'], 'riga')}>${esc(L(g.title))}</span>` };
}
/* appunto in cima a tutta una sezione («queste guide non workano…»): sta nel catalogo, in «avvisi», si cambia o si toglie con la penna e vale per tutti i team */
function avvisoSezione(k) {
  const t = CAT.avvisi && CAT.avvisi[LISTA[k]];
  return t || MOD ? `<p class="avviso di-sezione"${ed(CC, ['avvisi', LISTA[k]])}>${t ? markup(t) : '<span class="ed-vuoto">＋ appunto in cima alla sezione</span>'}</p>` : '';
}
/* le linguette in cima a una guida: regioni del team, versioni di un allenatore, strategie di un raid */
function linguetteGuida(id, c) {
  if (aRegioni(c)) return Pezzi.linguette(c.team.guide.map(g => ({ testo: regioneMano(g.regione), url: href('g', g.guida), scelta: g.guida === id })), 'uguali');
  if (c.sez === 'raid') return Pezzi.linguette(c.raid.strategie.map((s, si) => ({ testo: esc(s.nome) + mano(CC, ['raid', c.ri, 'strategie', si, 'nome']), url: href('g', 'raid_' + s.id), scelta: 'raid_' + s.id === id })), 'uguali');
  return '';
}

/* ---------- pagina di una guida ----------
   gruppo: indice di una palestra o di un allenatore, quando bisogna ancora dire con cosa inizia l'avversario */
function vistaGuida(id, g, gruppo = null, casa = false) {
  const c = contesto[id] || {}, D = docModificabile(id), k = c.sotto || c.sez;
  const R = c.sez === 'raid' ? docGuida(id) : null, W = D || R;   // il documento con introduzione, avviso, gruppi: la guida o il raid
  ricorda(id);
  if (c.sez === 'raid') pref.scrivi('strategia.' + c.raid.id, c.strategia.id);
  colAttivo = coloriPer(id);
  if (gruppo != null && g.groups && g.groups[gruppo]) return vistaLead(id, g, gruppo, c, D);
  const t = testataGuida(id, g, c, D);
  const lato = [];
  const princ = (g.groups || []).filter(gr => !gr.extra && !gr.opzionale);
  if (inGiro(c)) {
    const giro = mappaSVG(c.regione, princ.map(gr => cittaGruppo(c.regione, gr)), 'giro');
    if (giro) lato.push(popupMappa(scrittaEd('mappa'), giro, esc(scritta('mappaNota')), Pezzi.piccola()));
  }
  if (c.team && (listaTeam(k).length > 1 || MOD)) lato.push(Pezzi.pulsante({ url: '#/team/' + k, testo: scrittaMano('cambiaTeam') }));
  const testata = Pezzi.testata({ ...t, lato: lato.join('') });

  let h = (LISTA[k] ? avvisoSezione(k) : '') + linguetteGuida(id, c);
  if (MOD && !D) h += `<button type="button" class="bottone ed-apri ed-grande" data-raid="${esc(id.slice(5))}">✎ Tutto il raid in una pagina (aggiungere, togliere e spostare i turni)</button>`;
  if (MOD && D && c.sez) h += `<p class="ed-aiuto">Titolo della guida: <span${ed(D, ['title'], 'riga')}>${esc(L(g.title))}</span></p>`;
  // le frasi di introduzione: nelle sezioni a regioni vengono dopo l'elenco (palestre e allenatori subito in vista), nelle altre prima
  let intro = '';
  const avv = R ? 'avviso' : 'warning';
  if (g.lead || (MOD && W)) intro += `<div class="lead"${ed(W, ['lead'])}>${g.lead ? markup(g.lead) : '<span class="ed-vuoto">＋ testo introduttivo</span>'}</div>`;
  if (g.warning) intro += [].concat(g.warning).map((w, i) => `<div class="avviso"${ed(W, Array.isArray(g.warning) ? [avv, i] : [avv])}>${markup(MOD ? w : w.replace(/^\s*⚠️?\s*/, ''))}</div>`).join('');
  else if (MOD && W) intro += `<div class="avviso"${ed(W, [avv])}><span class="ed-vuoto">＋ avviso</span></div>`;
  const unico = !MOD && !(g.groups && g.groups.length) && g.entryPoints && g.entryPoints.length === 1;
  if (!aRegioni(c) && !unico) h += intro;

  if (g.groups && g.groups.length) {
    // le palestre «extra» (in caso di tempo avanzato) stanno in una sezione a parte, fuori dal percorso consigliato
    // (le «opzionali» restano in elenco al loro posto, ma fuori dalla mappa)
    const voce = (gr, i) => {
      const diretto = gr.entries.length === 1;
      const base = gr.opzionale ? scritta('facoltativa') : diretto || c.sez === 'e4' ? '' : scritta('possibiliInizi', { n: gr.entries.length });
      const det = gr.det || base;
      if (R) {   // una posizione del raid (P1…P4) o «Tutti»
        const p = ['giocatori', gr.posto], tutti = gr.posto === 'TUTTI';
        return Pezzi.riga({
          url: diretto ? href('g', id, gr.entries[0].nodeId) : href('g', id), attr: ` data-cerca="${slug(gr.name)}"`, titolo: scrittaEd(posto(gr.posto)),
          sotto: tutti ? scrittaEd('raid.tuttiDet') : gr.det || MOD ? mod(R, [...p, 'ruolo'], 'riga', esc(gr.det), { vuoto: 'ruolo' }) : '',
          lato: tutti ? '' : mod(R, [...p, 'team'], 'squadra', (gr.pokemon || []).slice(0, 3).map(x => imgSprite(x, 'pk')).join(''), { vuoto: 'team' })
        });
      }
      const amici = diretto ? pokemonLead(g, gr.entries[0].nodeId) : [];
      return Pezzi.riga({
        url: diretto && !MOD ? href('g', id, gr.entries[0].nodeId) : href('g', id, '@' + i), attr: ` data-cerca="${slug(gr.name)}"`,
        figura: ritrattoEd(gr.portrait, 'tr', D, ['groups', i, 'portrait']),
        titolo: `<span${ed(D, ['groups', i, 'name'], 'riga')}>${esc(L(gr.name))}</span>`,
        sotto: det || MOD ? `<span${ed(D, ['groups', i, 'det'], 'riga', { base: { det: base } })}>${esc(det || '＋ descrizione')}</span>` : '',
        lato: (gr.pokemon || amici).slice(0, 2).map(p => imgSprite(p, 'pk')).join(''), fine: az(D, ['groups', i], 'su giu del')
      });
    };
    const domanda = L(g.groupPrompt || '');
    if (R) h += `<h2>${scrittaEd('raid.posizione')}</h2>`;
    else if (MOD && D) h += `<h2${ed(D, ['groupPrompt'], 'riga')}>${esc(domanda || 'Scegli')}</h2>`;
    h += `<div class="lista opzioni">${g.groups.map((gr, i) => gr.extra ? '' : voce(gr, i)).join('')}</div>`;
    if (princ.length < g.groups.length && g.groups.some(gr => gr.extra)) h += `<h2>${scrittaEd('avanzaTempo')}</h2><div class="lista opzioni">${g.groups.map((gr, i) => gr.extra ? voce(gr, i) : '').join('')}</div>`;
    h += piu(D, ['groups'], c.sez === 'gym' ? 'Palestra' : c.sez === 'e4' ? 'Membro' : 'Gruppo', 'gruppo');
  } else if (g.entryPoints) {
    if (!unico) h += `<h2${ed(D, ['homePrompt'], 'riga')}>${esc(L(g.homePrompt || 'Scegli'))}</h2>`;
    h += unico ? `<div class="lista opzioni">${Pezzi.riga({ url: href('g', id, g.entryPoints[0].nodeId), titolo: esc(L(g.entryPoints[0].label)).replace(/^Turno/, () => esc(scritta('iniziaTurno'))), lato: (c.team && c.team.pokemon || []).slice(0, 3).map(p => imgSprite(p, 'pk')).join('') })}</div>${intro}` : grigliaIngressi(id, g.entryPoints, null, D, ['entryPoints']);
    h += piu(D, ['entryPoints'], 'Punto di partenza', 'ingresso');
  }

  // da consultare prima di partire: squadra, sezioni informative, legenda
  let sotto = aRegioni(c) ? intro : '';
  if (c.sez === 'raid') sotto += sezioniRaid(id, g);
  else {
    if (c.team) sotto += pannelloPaste(c.team.id, c.team.pokepaste, `<span class="squadra-titolo">${scrittaEd('squadra')}${pokemonEd(c, spritesTeam(c.team))}</span>`, '', {}, c);
    if (g.info) sotto += g.info.map((s, i) => sezioneInfo(s, D, i)).join('');
    if (MOD && D) sotto += piu(D, ['info'], 'Sezione informativa', 'info');
  }
  if (g.legend) sotto += Pezzi.pannello({ titolo: scrittaEd('legenda'), aperto: MOD, contenuto: `${g.legend.map((l, i) => `<p><b${ed(D, ['legend', i, 'term'])}>${markup(l.term)}</b>: <span${ed(D, ['legend', i, 'meaning'])}>${markup(l.meaning)}</span>${az(D, ['legend', i], 'del')}</p>`).join('')}${piu(D, ['legend'], 'Voce della legenda', 'legenda')}` });
  if (sotto) h += `<section class="consulta"><h2>${scrittaEd('prima')}</h2>${sotto}</section>`;
  if (casa) h += gestione(k);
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
  const testata = Pezzi.testata({ titolo: `<span${ed(D, ['groups', gruppo, 'name'], 'riga')}>${esc(L(gr.name))}</span>`, sotto: sottotitolo(id, g, c), figura: ritrattoEd(gr.portrait, 'eroe', D, ['groups', gruppo, 'portrait']), lotta: true });
  mostra({ testata, corpo: tappeGuida(id, g, gruppo, c) + `<h2>${scrittaEd('conCosaInizia')}</h2>` + grigliaIngressi(id, gr.entries, null, D, p) + piu(D, p, 'Lead dell\'avversario', 'ingresso') + firmaGuida(c), sezione: sezioneDi(c) });
}
/* «Hoenn, 7 Hells»: porta all'elenco della regione */
function sottotitolo(id, g, c) {
  const testo = c.sez === 'raid' ? strategiaEd(c) : aRegioni(c) ? `${regioneEd(c.regione)}, ${teamEd(c)}` : c.team ? teamEd(c, c.sez === 'allenatore' ? titoloT(c.sotto, 0) : 'Ho-Oh') : esc(L(g.title));
  return `<a href="${href('g', id)}">${testo}</a>`;
}
/* le altre palestre (o gli altri membri) della stessa guida, sempre a un tocco */
function tappeGuida(id, g, gi, c) {
  if (!g.groups || !aRegioni(c) || !g.groups.some(x => x.portrait)) return '';
  return Pezzi.tappe(g.groups.map((gr, i) => ({ ritratto: gr.portrait, nome: L(gr.name), scelta: i === gi, extra: gr.extra, url: gr.entries.length === 1 && !MOD ? href('g', id, gr.entries[0].nodeId) : href('g', id, '@' + i) })).filter(x => !x.extra || x.scelta));
}
const CERCA = () => `<input class="cerca" type="search" placeholder="${esc(scritta('cerca'))}" aria-label="${esc(scritta('cerca'))}">`;
function grigliaIngressi(id, voci, base, D, p) {
  return (voci.length > 8 ? CERCA() : '')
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
  mostra({ testata: Pezzi.testata({ titolo: mod(CC, ['raid', ri, 'boss'], 'riga', esc(r.boss)), sotto: mod(CC, ['raid', ri, 'luogo'], 'riga', esc(L(r.luogo || '')), { vuoto: 'luogo' }), figura: spriteEd(r.icona || r.boss, 'eroe boss', CC, ['raid', ri, 'icona']) }), corpo: `<h2>${scrittaEd('raid.strategie')}</h2><div class="lista opzioni">${voci}</div>${piu(CC, ['raid', ri, 'strategie'], 'Strategia', 'strategia')}`, sezione: 'raid' });
}
