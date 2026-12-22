/* Testi delle guide: segni della modalità modifica, immagini, inglese, pokepaste, colori di mosse e Pokémon */
'use strict';

/* ---------- modalità modifica: i campi della vista vengono segnati solo quando è attiva ---------- */
let MOD = false;
const campi = [];
const ed = (doc, path, tipo = 'testo', opz) => MOD && doc ? ` data-ed="${campi.push({ doc, path, tipo, ...opz }) - 1}"` : '';
/* mod: un pezzo di pagina che con la penna si tocca per cambiarlo (senza la penna resta com'è; se è vuoto la penna mostra «＋ …»). mano: la matitina accanto a un testo che porta altrove
   (linguette, pulsanti): lì il tocco sul testo naviga, quello sulla matita modifica */
const mod = (doc, path, tipo, html, opz) => MOD && doc ? `<span${ed(doc, path, tipo, opz)}>${html || `<span class="ed-vuoto">＋ ${(opz && opz.vuoto) || 'testo'}</span>`}</span>` : html;
const mano = (doc, path, tipo = 'riga', opz) => MOD && doc ? `<span class="ed-mano" title="Cambia il testo"${ed(doc, path, tipo, opz)}>✎</span>` : '';
const AZIONI = { su: ['↑', 'Sposta su'], giu: ['↓', 'Sposta giù'], del: ['🗑', 'Elimina'], tipo: ['⇄', 'Cambia tipo'], dest: ['↪', 'Cambia destinazione'] };
const az = (doc, path, azioni, opz) => MOD && doc ? `<span class="ed-az">${azioni.split(' ').map(a =>
  `<button type="button" class="ed-b" data-c="${campi.push({ doc, path, tipo: 'az', az: a, ...opz }) - 1}" title="${AZIONI[a][1]}">${AZIONI[a][0]}</button>`).join('')}</span>` : '';
const piu = (doc, path, etichetta, modello, opz) => MOD && doc ? `<button type="button" class="ed-piu" data-c="${campi.push({ doc, path, tipo: 'az', az: 'add', modello, ...opz }) - 1}">＋ ${esc(etichetta)}</button>` : '';

/* ---------- immagini ---------- */
const ALIAS_SPRITE = { rotomcalore: 'rotomheat', rotomlavaggio: 'rotomwash', rotomgelo: 'rotomfrost', rotomvortice: 'rotomfan', rotomtaglio: 'rotommow' };
const fileSprite = nome => ALIAS_SPRITE[slug(nome)] || slug(nome);
const imgSprite = (nome, cls = 'sprite', attr = '') => nome ? `<img class="${cls}" src="img/sprites/${fileSprite(nome)}.png" alt="" loading="lazy"${attr} onerror="this.style.visibility='hidden'">` : '';
const imgRitratto = (p, cls = 'ritratto', attr = '') => p ? `<img class="${cls}" src="img/trainers/${esc(p)}.png" alt=""${attr} onerror="this.style.visibility='hidden'">` : '';
/* versioni modificabili: in modalità modifica un'immagine vuota diventa un riquadro da cliccare */
const spriteEd = (nome, cls, doc, path, opz) => MOD && doc && !nome ? `<span class="ed-vuoto ${cls}"${ed(doc, path, 'sprite', opz)}>＋</span>` : imgSprite(nome, cls, ed(doc, path, 'sprite', opz));
const ritrattoEd = (p, cls, doc, path, opz) => MOD && doc && !p ? `<span class="ed-vuoto ${cls}"${ed(doc, path, 'ritratto', opz)}>＋</span>` : imgRitratto(p, cls, ed(doc, path, 'ritratto', opz));

/* ---------- nomi in inglese ---------- */
const NOMI_EN = WISP.nomiEN || {};
const mappaEN = {};
Object.keys(NOMI_EN).forEach(it => { mappaEN[it] = NOMI_EN[it]; mappaEN[it.toUpperCase()] = NOMI_EN[it].toUpperCase(); });
const rxEN = Object.keys(mappaEN).length
  ? new RegExp('(?<![\\p{L}])(' + Object.keys(mappaEN).sort((a, b) => b.length - a.length).map(rxEsc).join('|') + ')(?![\\p{L}])', 'gu')
  : null;
const inEN = s => (rxEN && s) ? String(s).replace(rxEN, m => mappaEN[m] || m) : s;
const L = s => linguaEN ? inEN(s) : s;

/* ---------- pokepaste ---------- */
let PASTE = {};
function testoPaste(chiave) {
  const p = PASTE[chiave];
  if (!p) return null;
  return linguaEN ? (p.en || inEN(p.it)) : p.it;
}
function leggiPaste(testo) {
  return (testo || '').split(/\n\s*\n/).map((blocco, b) => {
    const righe = blocco.split('\n').map(r => r.trim()).filter(Boolean);
    if (!righe.length) return null;
    const [testa, strumento] = righe[0].split(/\s+@\s+/);
    let nome = testa.trim(), specie = nome;
    const m = nome.match(/^(.*?)\s*\(([^)]+)\)\s*(\((?:M|F)\))?$/);
    if (m) specie = /^(M|F)$/.test(m[2]) ? m[1] : m[2];
    const set = { nome, specie: specie.trim(), strumento: strumento || '', mosse: [], righe: [], b, nMosse: [], nRighe: [] };   // b, n…: dove stanno nel testo (per la penna)
    righe.slice(1).forEach((r, i) => {
      if (r.startsWith('-')) { set.mosse.push(r.replace(/^-\s*/, '')); set.nMosse.push(i + 1); }
      else if (!/^Tera Type/i.test(r)) { set.righe.push(r); set.nRighe.push(i + 1); }
    });
    return set;
  }).filter(Boolean);
}
/* una riga di Pokepaste in inglese, come la scrive pokepast.es: serve quando un admin cambia la riga italiana con la penna */
const STAT_EN = { ps: 'HP', att: 'Atk', dif: 'Def', atsp: 'SpA', disp: 'SpD', vel: 'Spe' };
const NOTE_EN = [[/mossa uovo/gi, 'Egg Move'], [/nascosta/gi, 'HA'], [/facoltativ[ao]/gi, 'optional'], [/qualsiasi/gi, 'Any'], [/consigliat[oa]/gi, 'recommended']];
function inglesePaste(r) {
  let m;
  NOTE_EN.forEach(([rx, en]) => { r = r.replace(rx, en); });
  r = r.replace(/\[(\p{L}+)\]/gu, (x, tipo) => { const k = Object.keys(NOMI_TIPO).find(k => NOMI_TIPO[k].toLowerCase() === tipo.toLowerCase()); return k ? `[${k[0].toUpperCase()}${k.slice(1)}]` : x; });   // Introforza [Ghiaccio]
  if (/^[EI]Vs?\s*:/i.test(r)) return r.replace(/(?<!\p{L})(AtSp|DiSp|PS|Att|Dif|Vel)(?!\p{L})/giu, s => STAT_EN[s.toLowerCase()]);
  if ((m = r.match(/^Natura\s*:\s*(.+)$/i))) return m[1].replace(/\p{L}+/gu, w => NATURE_IT[w.toLowerCase()] ? NATURE_IT[w.toLowerCase()].replace(/^./, x => x.toUpperCase()) : w) + ' Nature';
  if ((m = r.match(/^Abilità\s*:\s*(.+)$/i))) return 'Ability: ' + inEN(m[1]);
  if ((m = r.match(/^Livello\s*:\s*(.+)$/i))) return 'Level: ' + m[1];
  return inEN(r);
}
const nomeMossa = m => m.replace(/\s*[[(].*$/, '').replace(/\s*\/\s*.*$/, '').trim();

/* ---------- colori: ogni Pokémon ha il colore del suo tipo (sfumature diverse se il tipo si ripete),
   e lo stesso colore passa alle mosse che usa ---------- */

function tipoDi(nome) {
  let t = ((WISP.tipi || {})[fileSprite(nome)] || []).filter(x => x !== 'fairy');   // PokeMMO è alla 5ª generazione: niente tipo Folletto
  return t[0] || 'normal';
}
const coloriCache = new Map();
function coloriPer(id) {
  if (coloriCache.has(id)) return coloriCache.get(id);
  const c = contesto[id] || {};
  const specie = new Map();   // nome -> colore dei testi
  const pietre = new Map();   // nome -> classe della pietra delle sue mosse (stile/pietre.css)
  const mosse = new Map();    // nome mossa -> Set di nomi di Pokémon
  const usati = {};
  const aggiungiSpecie = n => {
    if (!n) return null;
    if (!specie.has(n)) { const t = tipoDi(n); const i = usati[t] = (usati[t] ?? -1) + 1; specie.set(n, FAMIGLIE[t][i % 3]); pietre.set(n, `mossa-${t}-${i % 3 + 1}`); }
    return n;
  };
  (c.team && c.team.pokemon || []).forEach(aggiungiSpecie);
  pasteDi(id).forEach(chiave => {
    leggiPaste(testoPaste(chiave)).forEach(set => {
      const chi = aggiungiSpecie(set.specie);
      set.mosse.forEach(m => {
        const n = nomeMossa(m);
        if (!n) return;
        [n, n.toUpperCase()].forEach(v => { if (!mosse.has(v)) mosse.set(v, new Set()); mosse.get(v).add(chi); });
      });
    });
  });
  // mosse che non sono in un Pokepaste ma di cui la guida dice chi le usa (le scrive tools/guida.mjs nel team): { Eruzione: ['Typhlosion'] }
  Object.entries(c.team && c.team.usa || {}).forEach(([m, chi]) => [L(m), L(m).toUpperCase()].forEach(v => { if (!mosse.has(v)) mosse.set(v, new Set(chi.map(aggiungiSpecie))); }));
  const nomi = [...specie.keys(), ...[...specie.keys()].map(s => s.toUpperCase()), ...mosse.keys()];
  const rx = nomi.length ? new RegExp('(?<![\\p{L}])(' + [...new Set(nomi)].sort((a, b) => b.length - a.length).map(rxEsc).join('|') + ')(?![\\p{L}])', 'gu') : null;
  const upper = new Map([...specie.keys()].map(k => [k.toUpperCase(), k]));
  const ris = { specie, pietre, mosse, rx, nomeDa: m => specie.has(m) ? m : (upper.get(m) || null) };
  coloriCache.set(id, ris);
  return ris;
}
/* la pietra del colore di un Pokémon: quella del team se ne fa parte, altrimenti quella del suo tipo */
const pietraDi = nome => (colAttivo && colAttivo.pietre.get(nome)) || `mossa-${tipoDi(nome)}-1`;
const colore = (col, nome) => col && nome && col.specie.get(nome);
const spanPoke = (col, nome, testo) => { const c = colore(col, nome); return c ? `<span style="color:${c}">${esc(testo)}</span>` : esc(testo); };
function pasteDi(id) {
  const c = contesto[id] || {};
  if (c.sez === 'raid') return ['P1', 'P2', 'P3', 'P4'].map(p => `raid_${c.strategia.id}_${p}`).filter(k => PASTE[k]);
  return c.team && PASTE[c.team.id] ? [c.team.id] : [];
}
/* ---------- colori solo dove servono: ogni mossa nel colore del Pokémon che la usa, e quel Pokémon nello stesso colore.
   Gli altri Pokémon (avversari, chi non usa mosse in quel passaggio) e le scelte restano bianchi. ---------- */
let contestoNodo = null;    // { citati, utenti } dell'intero passaggio che si sta disegnando
let analisiTesto = null;    // { citati, utenti } della frase che si sta disegnando
let ultimoCitato = null;    // l'ultimo Pokémon del team nominato nel passaggio, frase dopo frase
let codaTesto = null;       // mosse della frase con chi le usa, già decise leggendo il passaggio
/* chi usa la mossa m: chi la passa (il Pokémon della scheda), l'unico che la conosce, chi è nominato nella frase,
   l'ultimo nominato prima («manda in campo Bisharp» → «usa Danzaspada»), oppure chi è nominato nel resto del passaggio;
   se resta ambigua, il primo del team (il pop-up li elenca tutti) */
function chiUsa(m, col, citati, preferito, contesto) {
  const prop = [...col.mosse.get(m)];
  if (preferito && prop.includes(preferito)) return { chi: preferito, certo: true };
  if (prop.length === 1) return { chi: prop[0], certo: true };
  const qui = prop.filter(x => citati.has(x));
  if (qui.length === 1) return { chi: qui[0], certo: true };
  if (contesto && ultimoCitato && prop.includes(ultimoCitato)) return { chi: ultimoCitato, certo: true };
  for (const insieme of [contesto && contesto.citati, contesto && contesto.utenti]) {
    if (!insieme) continue;
    const c = prop.filter(x => insieme.has(x));
    if (c.length === 1) return { chi: c[0], certo: true };
  }
  return { chi: prop[0], certo: false };
}
function analizza(testo, col, contesto) {
  const citati = new Set(), utenti = new Set(), mosse = [];
  if (!col || !col.rx) return { citati, utenti };
  String(testo).replace(col.rx, m => { const n = col.nomeDa(m); if (n) citati.add(n); else if (col.mosse.has(m)) mosse.push(m); return m; });
  mosse.forEach(m => { const u = chiUsa(m, col, citati, null, contesto); if (u.certo) utenti.add(u.chi); });
  return { citati, utenti };
}
/* il passaggio letto come lo legge un giocatore:
   - chi è in campo: «Lead: A e B», «Poi entrano A + B», «cambia X con Y», «manda in campo X» (anche dai passaggi prima);
   - in doppio «A + B: MOSSA1 + MOSSA2» o «Turno 1: MOSSA1 + MOSSA2» = la prima mossa al primo Pokémon, la seconda al secondo;
   - «Gengar: usa Ripeti» = la mossa è di Gengar.
   Ogni mossa viene assegnata (se il Pokémon la conosce davvero) e l'app la colora di conseguenza. */
const testiNodo = n => {
  const pezzi = [n.title, n.leadHint && 'Lead: ' + n.leadHint];
  (n.steps || []).forEach(s => { pezzi.push(s.text, s.tooltip); if (s.table) s.table.rows.forEach(r => pezzi.push(r.move, ...(r.targets || []))); });
  (n.notesAfter || []).forEach(s => pezzi.push(s.text));
  return pezzi.filter(Boolean);
};
function analizzaNodo(n, col, precedenti = [], iniziale = []) {
  const ris = { citati: new Set(), utenti: new Set(), assegnate: new Map(), ultimo: null };
  if (!col || !col.rx) return ris;
  let campo = iniziale.filter(p => col.specie.has(p));   // in singolo (Lega, Red, Ho-Oh) si parte col primo Pokémon del team
  const ordine = [...col.specie.keys()], usciti = new Set();   // ordine del team (come nel Pokepaste) e chi ha già lasciato il campo
  // {@Heatran:LAVASBUFFO} diventa «Heatran LAVASBUFFO»: il nome vale solo per la sua mossa (con «Heatran: …» sembrerebbe
  // l'intestazione di tutta la riga e anche la mossa dell'altro Pokémon finirebbe a lui)
  const pulisci = t => L(String(t)).replace(/\{@([^:}]+):([^}]*)\}/g, '$1 $2').replace(/\{[#\w][#\w ]*:([^}]*)\}/g, '$1');
  const team = s => { const out = []; String(s).replace(col.rx, m => { const p = col.nomeDa(m); if (p && !out.includes(p)) out.push(p); return m; }); return out; };
  const conosce = (p, m) => !!(p && col.mosse.has(m) && col.mosse.get(m).has(p));
  const leggi = (grezzo, registra) => {
    const t = pulisci(grezzo);
    let m;
    // «Se il lead porta la pioggia: scambia Heatran ➔ Torkoal»: vale solo in quel caso, non cambia chi resta in campo dopo
    const condizionale = /^\s*(se|if|nel caso|in caso)\b/i.test(t);
    const campoPrima = [...campo], uscitiPrima = new Set(usciti);
    // {@Pokémon:MOSSA}: chi la usa è scritto esplicitamente
    if (registra) for (const x of String(grezzo).matchAll(/\{@([^:}]+):/g)) team(x[1]).forEach(p => ris.utenti.add(p));
    // chi entra in campo
    if ((m = t.match(/\blead\b\s*:?\s*(.+)/i)) && team(m[1]).length) campo = team(m[1]);
    else if ((m = t.match(/\bentran[oa]\s+(.+?)(?::|$)/i)) && team(m[1]).length) campo = team(m[1]);
    for (const c of t.matchAll(/\b(?:s?cambia|switch|swap)\s+(entrambi[^:+]*?\s+)?(?:([^,;:+➔→»]+?)\s*)?(?:\bcon\b|➔|->|→|»)\s*([^,;:+.→»]+)/gi)) {
      const da = c[2] ? team(c[2]) : [], a = team(c[3]);
      if (!a.length) continue;
      if (c[1] || a.length >= 2) { campo.forEach(p => usciti.add(p)); campo = a; }
      else if (da.length && campo.includes(da[0])) { usciti.add(da[0]); campo[campo.indexOf(da[0])] = a[0]; }
      else if (campo.length <= 1) { campo.forEach(p => usciti.add(p)); campo = [a[0]]; }
    }
    if ((m = t.match(/\b(?:manda in campo|metti in campo|fai entrare)\s+([^,;:+.]+)/i)) && team(m[1]).length === 1 && campo.length <= 1) campo = team(m[1]);
    const citatiQui = team(t);
    citatiQui.forEach(p => ris.citati.add(p));
    if (citatiQui.length) ris.ultimo = citatiQui[citatiQui.length - 1];
    // mosse, segmento per segmento
    const due = t.lastIndexOf(':');
    const prefisso = due >= 0 ? t.slice(0, due) : '', corpo = due >= 0 ? t.slice(due + 1) : t;
    const pp = team(prefisso);
    if (pp.length >= 2) campo = pp;
    const coppia = pp.length >= 2 ? pp : campo;
    const confini = []; let pos = 0;
    corpo.split(/\s\+\s/).forEach(seg => { confini.push([pos, pos + seg.length]); pos += seg.length + 3; });
    const coda = [];
    corpo.replace(col.rx, (mm, _g, at) => {
      if (col.nomeDa(mm) || !col.mosse.has(mm)) return mm;
      const si = Math.max(0, confini.findIndex(([a, b]) => at >= a && at <= b));
      const nelSegmento = team(corpo.slice(confini[si][0], at)).filter(p => conosce(p, mm));
      let chi = null;
      if (pp.length === 1 && conosce(pp[0], mm)) chi = pp[0];
      else if (nelSegmento.length) chi = nelSegmento[nelSegmento.length - 1];
      else if (confini.length >= 2 && coppia.length >= 2 && si < 2) {
        if (conosce(coppia[si], mm)) chi = coppia[si];
        else if (conosce(coppia[1 - si], mm)) chi = coppia[1 - si];
        else {
          // chi era in quel posto non conosce la mossa: è uscito (KO o cambio) ed è entrato il prossimo del team che la conosce
          const nuovo = ordine.find(p => !coppia.includes(p) && !usciti.has(p) && conosce(p, mm)) || ordine.find(p => !coppia.includes(p) && conosce(p, mm));
          if (nuovo) { chi = nuovo; usciti.add(coppia[si]); coppia[si] = nuovo; }
        }
      }
      if (!chi) { const inCampo = campo.filter(p => conosce(p, mm)); if (inCampo.length === 1) chi = inCampo[0]; }
      if (!chi && ris.ultimo && conosce(ris.ultimo, mm)) chi = ris.ultimo;
      const r = chi ? { chi, certo: true } : chiUsa(mm, col, new Set(citatiQui), null, null);
      coda.push({ m: mm.toUpperCase(), ...r });
      if (registra && r.certo) ris.utenti.add(r.chi);
      return mm;
    });
    if (registra) ris.assegnate.set(grezzo, coda);
    if (condizionale) { campo = campoPrima; usciti.clear(); uscitiPrima.forEach(p => usciti.add(p)); }
  };
  precedenti.forEach(p => testiNodo(p).forEach(t => leggi(t, false)));
  ris.citati = new Set();
  testiNodo(n).forEach(t => leggi(t, true));
  // ultime ambigue: tra chi conosce la mossa, quello nominato nel passaggio (anche più avanti: «…salta il Protezione» → chi entra dopo)
  ris.assegnate.forEach(coda => coda.forEach(x => {
    if (x.certo) return;
    const c = [...(col.mosse.get(x.m) || [])].filter(p => ris.citati.has(p));
    if (c.length === 1) { x.chi = c[0]; x.certo = true; ris.utenti.add(c[0]); }
  }));
  return ris;
}
const pokeColorato = poke => (analisiTesto && analisiTesto.utenti.has(poke)) || (contestoNodo && contestoNodo.utenti.has(poke));
/* colora un testo semplice (non ancora escapato) */
function colora(testo, col, preferito) {
  if (!col || !col.rx) return esc(testo);
  const an = analisiTesto || analizza(testo, col, contestoNodo);
  let out = '', ultimo = 0;
  testo.replace(col.rx, (m, _g, pos) => {
    out += esc(testo.slice(ultimo, pos));
    const poke = col.nomeDa(m);
    if (poke) out += poke === preferito || pokeColorato(poke) || an.utenti.has(poke) ? spanPoke(col, poke, m) : esc(m);
    else if (col.mosse.has(m)) {
      // se il passaggio dice già chi la usa (per posizione o per nome), vale quello
      const i = !preferito && codaTesto ? codaTesto.findIndex(x => x.m === m.toUpperCase()) : -1;
      const { chi, certo } = i >= 0 ? codaTesto.splice(i, 1)[0] : chiUsa(m, col, an.citati, preferito, contestoNodo);
      const testoChi = L(certo ? chi : [...col.mosse.get(m)].join(' / '));
      out += `<span class="mossa" data-chi="${esc(testoChi)}" style="color:${colore(col, chi)}">${esc(m)}</span>`;
    } else out += esc(m);
    ultimo = pos + m.length;
    return m;
  });
  return out + esc(testo.slice(ultimo));
}
/* testo delle scelte (pulsanti, lead, percorso): sempre bianco, senza colori né formattazione */
const piano = s => esc(L(String(s ?? '')).replace(/\{@([^:}]+):([^}]*)\}/g, '$2').replace(/\{[#\w][#\w ]*:([^}]*)\}/g, '$1').replace(/\*\*(.+?)\*\*/g, '$1'));
const COLORE_NOME = { red: '#e58a7c', blue: '#8fbdea', ice: '#9fd9df', steel: '#b7c2cd', acc: '#c9a6d6', purple: '#b1a3e2', yellow: '#e8cd72', orange: '#f0a070', cream: '#e8d3a9', rock: '#cbb58c', green: '#97cf95' };
/* testo con markup: **grassetto**, {@Pokémon:MOSSA}, {#rrggbb:Testo}, {grande:Testo}, {piccolo:Testo},
   anche insieme ({grande #ff4d72:Testo}); i nomi della squadra vengono colorati */
let colAttivo = null;
function markup(s) {
  const testo = L(String(s ?? ''));
  const col = colAttivo;
  // prima si guarda la frase intera (senza segni di formattazione): chi viene nominato, quali mosse e di chi
  const prima = analisiTesto, codaPrima = codaTesto;
  const coda = contestoNodo && contestoNodo.assegnate.get(s);
  codaTesto = coda ? coda.map(x => ({ ...x })) : null;
  analisiTesto = analizza(testo.replace(/\{@([^:}]+):([^}]*)\}/g, '$1 $2').replace(/\{[#\w][#\w ]*:([^}]*)\}/g, '$1'), col, contestoNodo);
  const parti = testo.split(/(\{[@#\w][#\w ]*:[^}]*\}|\*\*.+?\*\*)/);
  const html = parti.map(p => {
    let m;
    if ((m = p.match(/^\*\*(.+)\*\*$/))) return `<b>${colora(m[1], col)}</b>`;
    if ((m = p.match(/^\{@([^:}]+):([^}]*)\}$/))) {
      const c = colore(col, m[1]);
      return `<span class="mk-poke">${imgSprite(m[1], '')}<span class="mossa" data-chi="${esc(L(m[1]))}"${c ? ` style="color:${c}"` : ''}>${esc(m[2])}</span></span>`;
    }
    if ((m = p.match(/^\{([#\w][#\w ]*):([^}]*)\}$/))) {
      const spec = m[1].trim().split(/\s+/), t = m[2];
      const hex = spec.find(w => /^#[0-9a-f]{3,8}$/i.test(w));
      const nominato = spec.map(w => COLORE_NOME[w]).find(Boolean);
      const dim = spec.includes('grande') ? 'mk-grande' : spec.includes('piccolo') ? 'mk-piccolo' : '';
      // colore scelto da un admin con la penna ({colore #rrggbb:…}): vale sempre, anche su Pokémon e mosse.
      // Altrimenti un Pokémon o una mossa seguono le regole dei colori; un testo qualsiasi tiene il colore indicato
      const specieNota = (WISP.tipi || {})[fileSprite(t)];
      let corpo, c = null;
      if (spec.includes('colore') && hex) { c = hex; corpo = esc(t); }
      else if (specieNota || (col && col.rx && col.mosse.has(t))) corpo = colora(t, col);
      else { c = hex || nominato; corpo = esc(t); }
      return c || dim ? `<span${dim ? ` class="${dim}"` : ''}${c ? ` style="color:${c}"` : ''}>${corpo}</span>` : corpo;
    }
    return colora(p, col);
  }).join('');
  if (analisiTesto.citati.size) ultimoCitato = [...analisiTesto.citati].pop();
  analisiTesto = prima; codaTesto = codaPrima;
  return html;
}
