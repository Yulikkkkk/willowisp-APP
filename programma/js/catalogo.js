/* Catalogo: sezioni, team, regioni, e i raid portati nel formato delle guide */
'use strict';

/* ---------- catalogo ---------- */
const CATEGORIE = [
  { id: 'e4', nome: 'Lega' },
  { id: 'gym', nome: 'Gym' },
  { id: 'red', nome: 'Trainers' },
  { id: 'hooh', nome: 'Ho-Oh' },
  { id: 'raid', nome: 'Raid' }
];
// la scheda «Trainers» (id 'red' per non perdere le scelte salvate) raccoglie più allenatori, ognuno con i suoi team
const TRAINERS = ['red', 'trainer', 'morimoto', 'camilla'];
const LISTA = { e4: 'elite4', gym: 'palestre', red: 'red', hooh: 'hooh', trainer: 'trainer', morimoto: 'morimoto', camilla: 'camilla' };
let CAT = { elite4: [], palestre: [], red: [], hooh: [], raid: [] };
let RAID = [];
const contesto = {};
function preparaCatalogo(cat) {
  CAT = cat || {};
  ['elite4', 'palestre', 'red', 'hooh', 'raid', 'trainer', 'morimoto', 'camilla'].forEach(k => { CAT[k] = CAT[k] || []; });
  RAID = CAT.raid;
  for (const k in contesto) delete contesto[k];
  CAT.elite4.forEach((t, ti) => (t.guide || []).forEach((g, gi) => contesto[g.guida] = { sez: 'e4', team: t, ti, gi, regione: g.regione }));
  CAT.palestre.forEach((t, ti) => (t.guide || []).forEach((g, gi) => contesto[g.guida] = { sez: 'gym', team: t, ti, gi, regione: g.regione, indice: gi }));
  CAT.trainer.forEach((t, ti) => (t.guide || []).forEach((g, gi) => contesto[g.guida] = { sez: 'trainer', sotto: 'trainer', team: t, ti, gi, regione: g.regione, indice: gi }));
  ['red', 'morimoto', 'camilla'].forEach(k => CAT[k].forEach((t, ti) => contesto[t.guida] = { sez: 'allenatore', sotto: k, team: t, ti }));
  CAT.hooh.forEach((t, ti) => contesto[t.guida] = { sez: 'hooh', team: t, ti });
  RAID.forEach((r, ri) => r.strategie.forEach((s, si) => contesto['raid_' + s.id] = { sez: 'raid', raid: r, strategia: s, ri, si }));
}
const docGuida = id => id.startsWith('raid_') ? `raid/${id.slice(5)}.json` : `guide/${id}.json`;
const espansi = new WeakMap();
async function caricaGuida(id) {
  const src = await Dati.leggi(docGuida(id));
  if (!id.startsWith('raid_')) return src;
  if (!espansi.has(src)) espansi.set(src, espandiRaid(id.slice(5), src));
  return espansi.get(src);
}
async function preparaDati() {
  preparaCatalogo(await Dati.leggi('catalogo.json'));
  PASTE = await Dati.leggi('paste.json');
  coloriCache.clear();
}

/* ---------- nomi e figure delle sezioni ---------- */
const TITOLI = {
  e4: ['Superquattro', 'Scegli la regione per vedere i passaggi'],
  gym: ['Gym Rerun', 'Le regioni nell\'ordine consigliato'],
  red: ['Trainers', 'Red, Trainer Rerun, Morimoto e Camilla'],
  hooh: ['Ho-Oh', 'Torre Campana, rivincita settimanale'],
  raid: ['Raid', 'Boss leggendari ★6 per 4 giocatori']
};
const titoloCat = (cat, i) => ((CAT.titoli && CAT.titoli[cat]) || TITOLI[cat])[i] || TITOLI[cat][i];
// gli allenatori della scheda Trainers: titolo, sottotitolo, ritratto
const TITOLI_T = {
  red: ['Red', 'Monte Argento', 'red'],
  trainer: ['Trainer Rerun', 'Unima e Sinnoh in un\'ora', 'yulikk'],   // easter egg: lo sprite di PokeMMO di YulikK
  morimoto: ['Morimoto', 'Austropoli, ogni 18 ore', 'morimoto'],
  camilla: ['Camilla', 'Spiraria, primavera ed estate', 'cynthia']
};
const titoloT = (k, i) => ((CAT.titoli && CAT.titoli['t_' + k]) || TITOLI_T[k] || [k, ''])[i];
const titoloCatEd = (cat, i) => mod(CC, ['titoli', cat, i], 'riga', esc(titoloCat(cat, i)), { base: TITOLI[cat] });
const titoloTEd = (k, i) => mod(CC, ['titoli', 't_' + k, i], 'riga', esc(titoloT(k, i)), { base: TITOLI_T[k], vuoto: 'descrizione' });
const casaTeam = k => TRAINERS.includes(k) ? '#/t/' + k : '#/c/' + k;
const CAMPIONI = { kanto: 'gary', hoenn: 'wallace', unova: 'alder', sinnoh: 'cynthia', johto: 'lance' };

/* ---------- le scritte fisse ----------
   Tutte le parole che non stanno dentro una guida. Qui c'è quella di partenza; quando un admin la cambia con la penna la nuova sta nel catalogo
   («testi») e vale per tutti. I pezzi fra graffe ({n}, {nome}) li riempie l'app. Per usarne una: scritta('chiave') nel codice, scrittaEd('chiave') in una pagina */
const SCRITTE = {
  'barra.e4': 'Lega', 'barra.gym': 'Gym', 'barra.red': 'Trainers', 'barra.hooh': 'Ho-Oh', 'barra.raid': 'Raid', indietro: 'Indietro',
  'tasti.scegli': 'scegli', 'tasti.turni': 'turni', 'tasti.indietro': 'indietro', 'tasti.cristallo': 'cristallo',
  'regione.kanto': 'Kanto', 'regione.johto': 'Johto', 'regione.hoenn': 'Hoenn', 'regione.sinnoh': 'Sinnoh', 'regione.unova': 'Unima',
  prima: 'Prima di partire', squadra: 'Squadra', legenda: 'Legenda', copia: 'Copia il testo', copiato: 'Copiato', originale: 'originale su pokepast.es',
  scegliTeam: 'Scegli il team', cambiaTeam: 'Cambia team', mappa: 'Mappa', mappaNota: 'Le tappe nell\'ordine consigliato per questo team.', doveVolare: 'Dove volare',
  avanzaTempo: 'Se ti avanza tempo', facoltativa: 'Facoltativa', possibiliInizi: '{n} possibili inizi', iniziaTurno: 'Inizia dal turno', vuota: 'Qui non c\'è ancora nessuna guida.', cerca: 'Cerca un Pokémon',
  conCosaInizia: 'Con cosa inizia?', poi: 'Poi {nome}: con cosa inizia?', iniziCon: 'Inizi con', davanti: 'Chi hai davanti?', eAvversario: 'E l\'avversario?', avanti: 'Avanti',
  continua: 'Continua', nessuna: 'Nessuna di queste, vai avanti', nessunaTitolo: 'Nessuna di queste situazioni: si prosegue', ricomincia: 'Ricomincia', inizioGuida: 'Inizio guida',
  'gym.prossima': 'Prossima palestra', 'gym.fine': 'Gym Rerun completata', 'trainer.prossima': 'Prossima tappa', 'trainer.fine': 'Trainer Rerun completata', prossimaRegione: 'Prossima regione',
  'mossa.cambia': 'Cambia con', 'mossa.posto': 'Al posto di {nome}', 'mossa.manda': 'Manda in campo', 'mossa.sacrifica': 'Sacrifica', 'mossa.entra': 'Entra', 'mossa.strumento': 'Strumento', 'mossa.avversario': 'L\'avversario',
  'raid.sotto': 'Boss da affrontare in quattro', 'raid.quante': '{n} strategie', 'raid.strategie': 'Strategie', 'raid.posizione': 'Scegli la tua posizione', 'raid.tutti': 'Tutti', 'raid.tuttiDet': 'Le mosse di tutti, turno per turno',
  'posto.P1': 'P1', 'posto.P2': 'P2', 'posto.P3': 'P3', 'posto.P4': 'P4', 'raid.turno': 'Turno', 'raid.di': 'di {n}', 'raid.niente': 'Niente', 'raid.ordine': 'Ordine d\'attacco:', 'raid.storto': 'Se qualcosa va storto', 'raid.fine': 'Raid completato',
  'raid.luogo': 'Luogo e requisiti', 'raid.avversari': 'Avversari e meccaniche', 'raid.crediti': 'Crediti', 'raid.checklist': 'Checklist', 'raid.build': 'Build', 'raid.noteBuild': 'Note sulle build', 'raid.altre': 'Altre indicazioni',
  'raid.paste': 'Pokepaste {posto}', 'raid.tabella': 'Tabella delle mosse', 'raid.ps': 'PS boss',
  ...Object.fromEntries(Object.entries(NOMI_TIPO).map(([k, n]) => ['tipo.' + k, n]))
};
const scritta = (k, dati = {}) => String((CAT.testi && CAT.testi[k]) ?? SCRITTE[k] ?? k).replace(/\{(\w+)\}/g, (x, n) => n in dati ? dati[n] : x);
const scrittaEd = (k, dati) => mod(CC, ['testi', k], 'scritta', esc(scritta(k, dati)), { vuoto: 'scritta' });
const scrittaMano = (k, dati) => esc(scritta(k, dati)) + mano(CC, ['testi', k], 'scritta');
const posto = q => q === 'TUTTI' ? 'raid.tutti' : 'posto.' + q;
const listaTeam = cat => CAT[LISTA[cat]] || [];
function teamAttuale(cat) {
  const lista = listaTeam(cat);
  const id = pref.leggi('team.' + cat, '');
  return lista.find(t => t.id === id) || lista[0];
}
const elenco = nomi => { nomi = nomi.map(n => L(n)); return nomi.length > 1 ? nomi.slice(0, -1).join(', ') + ' e ' + nomi[nomi.length - 1] : nomi.join(''); };
const CC = 'catalogo.json';

/* ---------- raid: dal formato compatto al formato delle guide ---------- */
/*
  src = { titolo, boss, avviso, lead, info: [{titolo, righe, tabella}],
          giocatori: { P1: { team, ruolo, paste }, ... },
          turni: [{ n, hp, mosse: { P1..P4 }, ordine, note: [], reset: [], casi: [{ se, allora: [], fineRaid }] }], fine }
  Ne escono i gruppi P1–P4 + "Tutta la squadra", con un nodo per turno: stesso formato delle altre guide.
*/
const ORDINE = 'Ordine d\'attacco: ';
function espandiRaid(id, src) {
  const pos = Object.keys(src.giocatori || { P1: 1, P2: 1, P3: 1, P4: 1 });
  const nodes = {};
  const turni = src.turni || [];
  [...pos, 'TUTTI'].forEach(p => {
    turni.forEach((t, i) => {
      const nid = `${p}_t${t.n}`;
      const mosse = t.mosse || {};
      const steps = [];
      if (p === 'TUTTI') pos.forEach(q => steps.push({ kind: 'action', text: `${q} · ${mosse[q] || '—'}`, pos: q, mossa: mosse[q] }));
      else {
        steps.push({ kind: 'mio', text: mosse[p] || '— (niente da fare / già KO)', pos: p, mossa: mosse[p] });
        pos.filter(q => q !== p).forEach(q => steps.push({ kind: 'setup', text: `${q} · ${mosse[q] || '—'}`, pos: q, mossa: mosse[q] }));
      }
      // via: dove sta ogni testo nel documento del raid (serve alla penna)
      if (t.ordine) steps.push({ kind: 'note', text: ORDINE + t.ordine, ordine: true, via: ['turni', i, 'ordine'] });
      (t.note || []).forEach((x, j) => steps.push({ kind: 'note', text: x, via: ['turni', i, 'note', j] }));
      (t.reset || []).forEach((x, j) => steps.push({ kind: 'warning', text: x, via: ['turni', i, 'reset', j] }));
      const succ = turni[i + 1];
      const avanti = succ ? { label: `Turno ${succ.n} →`, nodeId: `${p}_t${succ.n}` } : { label: 'Raid completato ✓', nodeId: `${p}_fine` };
      const options = [avanti];
      (t.casi || []).forEach((caso, k) => {
        const cid = `${p}_t${t.n}_c${k}`, via = ['turni', i, 'casi', k];
        options.push({ label: '⚠ ' + caso.se, nodeId: cid, via });
        nodes[cid] = {
          id: cid, title: `Turno ${t.n} · ${caso.se}`, via,
          steps: [].concat(caso.allora || []).map((x, j) => ({ kind: /^(resa|reset|ricomincia)/i.test(x) ? 'warning' : 'action', text: x, via: Array.isArray(caso.allora) ? [...via, 'allora', j] : [...via, 'allora'] })),
          branch: caso.fineRaid ? null : { kind: 'choice', options: [avanti] }
        };
      });
      nodes[nid] = { id: nid, via: ['turni', i], hp: t.hp, title: `Turno ${t.n}${t.hp ? ' · ' + src.boss + ' ' + t.hp : ''}`, steps,
        branch: { kind: 'choice', prompt: t.casi && t.casi.length ? 'Com\'è andato il turno?' : '', options } };
    });
    nodes[`${p}_fine`] = { id: `${p}_fine`, title: 'Raid completato', steps: [{ kind: 'note', text: src.fine || 'Ottimo lavoro!', via: ['fine'] }], branch: null };
  });
  const groups = [...pos, 'TUTTI'].map(p => {
    const gi = (src.giocatori || {})[p] || {};
    return {
      posto: p, name: p === 'TUTTI' ? 'Tutti' : p,
      det: p === 'TUTTI' ? 'Le mosse di tutti, turno per turno' : (gi.ruolo || ''),
      pokemon: p === 'TUTTI' ? null : gi.team,
      entries: turni.length ? [{ label: `Turno ${turni[0].n}`, nodeId: `${p}_t${turni[0].n}` }] : []
    };
  });
  const info = [...(src.info || [])];
  if (turni.length) info.push({ titolo: 'Tabella delle mosse', turni: { boss: src.boss, pos,
    team: pos.map(q => ((src.giocatori || {})[q] || {}).team || []),
    righe: turni.map(t => ({ n: t.n, hp: t.hp || '', mosse: pos.map(q => (t.mosse || {})[q] || '') })) } });
  return { id: 'raid_' + id, title: src.titolo, lead: src.lead, warning: src.avviso, groupPrompt: 'Scegli la tua posizione', noNext: true, info, groups, nodes };
}
