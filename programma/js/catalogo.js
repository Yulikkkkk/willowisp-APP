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
const titoloT = (k, i) => (TITOLI_T[k] || [k, ''])[i];
const casaTeam = k => TRAINERS.includes(k) ? '#/t/' + k : '#/c/' + k;
const CAMPIONI = { kanto: 'gary', hoenn: 'wallace', unova: 'alder', sinnoh: 'cynthia', johto: 'lance' };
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
      if (t.ordine) steps.push({ kind: 'note', text: 'Ordine d\'attacco: ' + t.ordine });
      (t.note || []).forEach(x => steps.push({ kind: 'note', text: x }));
      (t.reset || []).forEach(x => steps.push({ kind: 'warning', text: x }));
      const succ = turni[i + 1];
      const avanti = succ ? { label: `Turno ${succ.n} →`, nodeId: `${p}_t${succ.n}` } : { label: 'Raid completato ✓', nodeId: `${p}_fine` };
      const options = [avanti];
      (t.casi || []).forEach((caso, k) => {
        const cid = `${p}_t${t.n}_c${k}`;
        options.push({ label: '⚠ ' + caso.se, nodeId: cid });
        nodes[cid] = {
          id: cid, title: `Turno ${t.n} · ${caso.se}`,
          steps: [].concat(caso.allora || []).map(x => ({ kind: /^(resa|reset|ricomincia)/i.test(x) ? 'warning' : 'action', text: x })),
          branch: caso.fineRaid ? null : { kind: 'choice', options: [avanti] }
        };
      });
      nodes[nid] = { id: nid, title: `Turno ${t.n}${t.hp ? ' · ' + src.boss + ' ' + t.hp : ''}`, steps,
        branch: { kind: 'choice', prompt: t.casi && t.casi.length ? 'Com\'è andato il turno?' : '', options } };
    });
    nodes[`${p}_fine`] = { id: `${p}_fine`, title: 'Raid completato', steps: [{ kind: 'note', text: src.fine || 'Ottimo lavoro!' }], branch: null };
  });
  const groups = [...pos, 'TUTTI'].map(p => {
    const gi = (src.giocatori || {})[p] || {};
    return {
      name: p === 'TUTTI' ? 'Tutta la squadra' : `Giocatore ${p.slice(1)} (${p})`,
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
