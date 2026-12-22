/* La pagina di un combattimento: le mosse come lastre colorate, chi hai davanti, la prossima palestra */
'use strict';

const AVANTI = '<span class="avanti" aria-hidden="true">›</span>';
/* indice del gruppo (palestra o membro della Lega) a cui appartiene l'ultimo ingresso del percorso */
function gruppoCorrente(g, percorso) {
  let ultimo = -1;
  percorso.forEach(nid => (g.groups || []).forEach((gr, gi) => { if (gr.entries.some(e => e.nodeId === nid)) ultimo = gi; }));
  return ultimo;
}
function etichettaIngresso(g, nid) {
  for (const gr of g.groups || []) {
    const e = gr.entries.find(e => e.nodeId === nid);
    if (e) return gr.entries.length === 1 ? gr.name : `${gr.name}: ${e.label}`;
  }
  const e = (g.entryPoints || []).find(e => e.nodeId === nid);
  return e ? e.label : null;
}

/* ---------- riconoscere i Pokémon scritti nei testi ---------- */
const SPRITE_NOTI = new Set(WISP.elencoSprite || []);
// «BRAVIARY/MANDIBUZZ», «TYRANITAR + PROBOPASS», «ARCANINE LV 85» → i Pokémon riconosciuti (hanno uno sprite) e il resto
function pokemonDa(testo) {
  const alternative = [], resto = [];
  String(testo).split(/\s*\/\s*|\s+o\s+/i).forEach(alt => {
    const coppia = [];
    alt.split(/\s*\+\s*/).forEach(pezzo => {
      const parole = pezzo.trim().split(/\s+/).filter(Boolean);
      for (let k = Math.min(3, parole.length); k > 0; k--) {
        const nome = parole.slice(0, k).join(' ');
        if (SPRITE_NOTI.has(fileSprite(nome))) { coppia.push(nome); if (parole.length > k) resto.push(parole.slice(k).join(' ')); return; }
      }
      if (pezzo.trim()) resto.push(pezzo.trim());
    });
    if (coppia.length) alternative.push(coppia);
  });
  return { alternative, resto: resto.join(' ') };
}
const senzaColori = s => String(s).replace(/\{[#\w][#\w ]*:([^}]*)\}/g, '$1').replace(/\{@([^:}]+):([^}]*)\}/g, '$2').trim();
/* «ZAMPILLO» → «Zampillo», «MR. MIME» → «Mr. Mime»: le guide usano il maiuscolo per farsi notare, le lastre no */
const normale = s => String(s) === String(s).toUpperCase() ? String(s).toLowerCase().replace(/(^|[\s.'’-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()) : String(s);

/* le parole tutte maiuscole dentro una frase, scritte normali: «usa TELETRASPORTO» → «usa Teletrasporto» */
const calma = s => String(s).replace(/\p{Lu}[\p{Lu}'’.-]{2,}(?:\s+\p{Lu}[\p{Lu}'’.-]+)*/gu, x => /^(PS|KO|RNG|EV|IV|NPC|OHKO|TODO)$/.test(x) ? x : normale(x));
/* «vs TORKOAL/HOUNDOOM:» → «Torkoal o Houndoom»; le frasi restano frasi */
const nomiDi = letto => letto.alternative.map(c => c.map(x => L(normale(x))).join(' e ')).join(' o ');
function soloPokemon(testo) {
  const t = senzaColori(testo), m = t.match(/^(?:vs\.?\s+)?(.+?)\s*:?\s*$/i), letto = pokemonDa(m ? m[1] : t);
  return letto.alternative.length && letto.resto.length <= 24 && !/^((se|if|nel caso|in caso|quando|con|senza)\b|⚠)/i.test(t) ? letto : null;
}

/* ---------- un'azione della guida letta come mosse ----------
   «Turno 2: ERUZIONE + GRANVOCE», «Gengar: Congiura x2 (+4 Att. Sp.)», «cambia con Scrafty», «sacrifica Politoed»
   → [{ mossa, chi, dopo } | { cambio, sopra }]. Se anche solo un pezzo non si riconosce si torna null e il passo resta una frase. */
function leggiAzione(grezzo) {
  const col = colAttivo;
  if (!col || !col.rx) return null;
  const coda = ((contestoNodo && contestoNodo.assegnate.get(grezzo)) || []).map(x => ({ ...x })), certe = [];
  let t = L(String(grezzo)).trim().replace(/\.$/, '').replace(/\{@([^:}]+):([^}]*)\}/g, (_, p, m) => `\u0001${certe.push([p.trim(), m.trim()]) - 1}\u0001`);
  if (/[{}*]/.test(t)) return null;
  const qui = rx => { const r = new RegExp(rx.source, 'yu'); return r; };
  const inizia = s => { const m = qui(col.rx).exec(s); return m ? m[0] : ''; };
  const soloSquadra = s => { let r = s; for (let n = 0; n < 4; n++) { r = r.replace(/^[\s+,e]*(?=\p{L})/u, ''); const p = inizia(r); if (!p || !col.nomeDa(p)) break; r = r.slice(p.length); } return !r.replace(/[\s+,]/g, ''); };
  let etichetta = '', m = t.match(/^(turno\s+\d+(?:\s*[/e,-]\s*\d+)*|primo turno[^:]{0,14}|poi|infine)\s*:?\s+(.+)$/i);
  if (m) { etichetta = m[1]; t = m[2]; }
  if ((m = t.match(/^([^:\u0001]{2,46}):\s*(.+)$/))) {
    if (soloSquadra(m[1])) t = m[2];
    else if (!etichetta && !inizia(m[1])) { etichetta = m[1]; t = m[2]; }
    else return null;
  }
  const noto = s => { s = s.trim(); return s && SPRITE_NOTI.has(fileSprite(s)) ? normale(s) : ''; };
  const coda_ = r => { r = r.trim().replace(/^[,;]\s*/, ''); return !r ? '' : r.length <= 30 && /^(x\s?\d+\b|×\s?\d+|\d+ volte|su\s|contro\s|per\s|\(|finch|fino)/i.test(r) ? r.replace(/^x\s?(\d+)/i, '×$1').replace(/\s*\(([^)]*)\)\s*$/, (_, z) => ' ' + z).replace(/^\((.*)\)$/, '$1').trim() : null; };
  const pezzi = [];
  for (const parte of t.split(/\s+\+\s+/)) {
    let p = parte.trim(), r;
    if ((r = p.match(/^\u0001(\d+)\u0001\s*(.*)$/))) {
      const [chi, mossa] = certe[+r[1]], dopo = coda_(r[2]); if (dopo == null) return null;
      const i = coda.findIndex(x => x.m === mossa.toUpperCase()); if (i >= 0) coda.splice(i, 1);
      pezzi.push({ mossa, chi, sopra: chi, dopo }); continue;
    }
    if ((r = p.match(/^s?cambia\s+(?:(.+?)\s+)?con\s+(.+)$/i))) { const [, chi, nota] = r[2].match(/^(.+?)(?:\s+((?:contro|per|e|finché)\s.+))?$/), a = noto(chi), da = r[1] ? noto(r[1]) : ''; if (!a || (r[1] && !da) || (nota && nota.length > 34)) return null; pezzi.push({ cambio: a, sopra: da ? scritta('mossa.posto', { nome: da }) : scritta('mossa.cambia'), dopo: nota || '' }); continue; }
    if ((r = p.match(/^sacrifica\s+(.+)$/i))) { const a = noto(r[1]); if (!a) return null; pezzi.push({ cambio: a, sopra: scritta('mossa.sacrifica') }); continue; }
    if ((r = p.match(/^(?:manda in campo|metti in campo|fai entrare|entra)\s+(.+)$/i))) { const a = noto(r[1]); if (!a) return null; pezzi.push({ cambio: a, sopra: scritta('mossa.entra') }); continue; }
    if ((r = p.match(/^(?:usa\s+)?([\p{L}. ]{3,20}\sX)(?:\s+(su\s.+))?$/u)) && !inizia(p)) { pezzi.push({ strumento: r[1], sopra: scritta('mossa.strumento'), dopo: r[2] || '' }); continue; }
    p = p.replace(/^usa\s+/i, '');
    let scritto = '', x = inizia(p);
    if (x && col.nomeDa(x)) { scritto = col.nomeDa(x); p = p.slice(x.length).replace(/^\s*:?\s*(?:usa\s+)?/i, ''); x = inizia(p); }
    if (scritto && !p && t.split(/\s+\+\s+/).length === 1) { pezzi.push({ cambio: scritto, sopra: scritta('mossa.manda') }); continue; }
    if (!x || !col.mosse.has(x)) return null;
    const dopo = coda_(p.slice(x.length)); if (dopo == null) return null;
    const i = coda.findIndex(y => y.m === x.toUpperCase()), a = i >= 0 ? coda.splice(i, 1)[0] : chiUsa(x, col, new Set(), null, contestoNodo);
    const chi = scritto && col.mosse.get(x).has(scritto) ? scritto : a.chi;
    pezzi.push({ mossa: x, chi, sopra: scritto || a.certo ? chi : [...col.mosse.get(x)].join(' o '), dopo });
  }
  // il nome scritto per bene come nel Pokepaste (non tutto maiuscolo)
  const proprio = n => [...col.mosse.keys()].find(k => k.toUpperCase() === n.toUpperCase() && k !== k.toUpperCase()) || normale(n);
  pezzi.forEach(x => { if (x.mossa) x.mossa = proprio(x.mossa); });
  return pezzi.length && pezzi.length <= 3 ? { etichetta, pezzi } : null;
}
const lastraDi = (x, classe) => x.mossa ? Pezzi.mossa({ pokemon: x.chi, sopra: x.sopra, nome: x.mossa, dopo: x.dopo, classe })
  : x.cambio ? Pezzi.mossa({ pokemon: x.cambio, sopra: x.sopra, nome: x.cambio, dopo: x.dopo, pietra: 'ossidiana-2', classe })
  : Pezzi.mossa({ sopra: x.sopra, nome: x.strumento, dopo: x.dopo, pietra: 'ossidiana-3', classe });

/* ---------- i passi ---------- */
/* Lega: «L'avversario usa il team 4»: col cursore sopra compaiono quei team, un'icona per Pokémon con lo strumento che tiene */
let avversariNodo = null;
function popupTeamAvv(html, testo) {
  const m = avversariNodo && /usa il team ([\d,\s]+)/i.exec(testo || '');
  const righe = m ? m[1].split(/[,\s]+/).filter(Boolean).map(k => [k, avversariNodo[k]]).filter(x => x[1]) : [];
  if (!righe.length) return html;
  const membri = t => t.map(([p, ic, st]) => `<span class="pa" title="${esc(L(p))}, ${esc(L(st))}">${imgSprite(p, 'pk')}<img class="pa-strum" src="img/items/${esc(ic)}.png" alt="" loading="lazy" onerror="this.remove()"><span class="pa-nome">${esc(L(st))}</span></span>`).join('');
  return `<span class="vola vola-team"><span class="grilletto">${html}</span><span class="popup popup-team">${righe.map(([k, t]) => `<span class="pt-riga"><span class="pt-num">Team ${esc(k)}</span><span class="pt-membri">${membri(t)}</span></span>`).join('')}</span></span>`;
}
function testoPasso(s) {
  if (s.tooltip) return `<details class="tip"${MOD ? ' open' : ''}><summary>${markup((s.text || 'Nota').replace(/\s*\((hover to see|passa sopra per vedere)\)/i, ''))}</summary><div>${markup(s.tooltip)}</div></details>`;
  return markup(s.text || '');
}
function renderPassi(passi, c, qui, g, D, P) {
  let n = 0;
  const letti = passi.map(s => !MOD && s.kind === 'action' && !s.tooltip ? leggiAzione(s.text || '') : null);
  const azioniTue = passi.filter(s => s.kind === 'action' && !/^\s*(→|->|➔|\+)/.test(s.text || '')).length;
  return passi.map((s, i) => {
    // nelle guide un passo è un oggetto { kind, text }; nei raid è una frase del documento, e il suo posto è in «via»
    const p = s.via || (P && [...P, i]), tipoEd = s.via ? 'testo' : 'passo', azioni = !s.via ? az(D, p, 'su giu tipo del') : typeof p[p.length - 1] === 'number' ? az(D, p, 'su giu del') : '';
    if (s.kind === 'conditional' && s.table) {
      const righe = s.table.rows.map(r => `<tr><td>${markup(r.move)}</td><td>${(r.targets || []).map(markup).join(', ')}</td></tr>`).join('');
      return `<li class="passo note"><span class="t"${ed(D, p, 'tabella')}><table class="cond"><caption>${markup(s.table.title || '')}</caption>${righe}</table></span>${azioni}</li>`;
    }
    if (s.kind === 'fly') {
      const dest = citta(c.regione, s.flyTo);
      const gr = dest && (g.groups || []).find(x => { const t = cittaGruppo(c.regione, x); return t && t.chiave === dest.chiave; });
      if (dest) dest.nome = gr ? L(gr.name) : dest.chiave;
      return `<li class="passo volo"><span class="t"${ed(D, p, 'passo')}>${popupMappa(markup(normaleFrase(s.text)), mappaSVG(c.regione, [qui, dest], 'volo'))}</span>${azioni}</li>`;
    }
    // «→ entra Mantine» è l'avversario: sta sotto il tuo turno, più discreto, col suo sprite
    if (s.kind === 'action' && /^\s*(→|->|➔)\s*/.test(s.text || '')) {
      const testo = s.text.replace(/^\s*(→|->|➔)\s*/, ''), m = testo.match(/^entra(?:no)?\s+(.+)$/i), poke = m ? pokemonDa(m[1]) : null;
      return `<li class="passo avversario"><span class="t"${ed(D, p, tipoEd)}>${!MOD && poke && poke.alternative.length ? `${esc(scritta('mossa.entra'))} ${piano(m[1])}` : MOD || s.tooltip ? testoPasso({ ...s, text: testo }) : `${esc(scritta('mossa.avversario'))} ${esc(calma(senzaColori(L(testo)))).replace(/^(\p{Lu})(?=\p{Ll})/u, x => x.toLowerCase())}`}</span>${poke ? poke.alternative.flat().slice(0, 4).map(x => imgSprite(x, 'pk')).join('') : ''}${azioni}</li>`;
    }
    const seguito = s.kind === 'action' && n > 0 && /^\s*\+\s*/.test(s.text || '');   // «+ Att. Speciale X» continua il turno prima
    const conta = s.kind === 'mio' || (s.kind === 'action' && !seguito), a = letti[i];
    if (conta) n++;
    const num = conta && azioniTue > 1 ? `<span class="n">${n}</span>` : azioniTue > 1 && s.kind === 'action' ? '<span class="n"></span>' : '';
    if (a) {
      const et = a.etichetta && !/^turno\s+\d+$/i.test(a.etichetta) ? `<span class="quando">${esc(a.etichetta[0].toUpperCase() + a.etichetta.slice(1))}</span>` : '';
      return `<li class="passo mosse${num ? ' numerato' : ''}">${num}<div class="lastre n${a.pezzi.length}">${et}${a.pezzi.map(x => lastraDi(x, a.pezzi.length === 1 ? 'intera' : '')).join('')}</div></li>`;
    }
    let testo = s.kind === 'setup' && !s.tooltip && !MOD ? popupTeamAvv(testoPasso(s), s.text) : testoPasso(s);
    if (s.ordine) testo = testo.replace(esc(ORDINE), () => (MOD ? '' : esc(scritta('raid.ordine')) + ' '));
    const intero = testo;
    if (conta && num && !MOD) testo = testo.replace(/^((?:<b>)?)turno\s+(\d+)\s*:?((?:<\/b>)?)\s*:?\s*(?=\S)/i, (x, a, k, z) => +k === n && !!a === !!z ? '' : x);
    if (testo !== intero) testo = testo.replace(/^\p{Ll}/u, x => x.toUpperCase());
    return `<li class="passo ${esc(s.kind)}${num ? ' numerato' : ''}">${num}<span class="t"${ed(D, p, tipoEd)}>${testo}</span>${azioni}</li>`;
  }).join('');
}
const normaleFrase = s => String(s || '').replace(/^VOLA A:?\s*(.+)$/, (_, x) => 'Vola a ' + (x === x.toUpperCase() && !/\sE\s/.test(x) ? normale(x) : x.toLowerCase().replace(/\p{L}+/gu, w => /^(e|a|vai)$/.test(w) ? w : w[0].toUpperCase() + w.slice(1))));
/* «Lead: Meloetta e Blastoise» → i due sprite con cui cominciare */
function leadCon(leadHint) {
  const nomi = pokemonDa(senzaColori(leadHint).replace(/\s+(e|and)\s+|\s*,\s*/gi, ' + ')).alternative.flat();
  if (!nomi.length) return '';
  return `<div class="lead-con"><span>${esc(scritta('iniziCon'))}</span>${nomi.map(p => `<span class="lc-p">${imgSprite(p, 'pk')}<b>${esc(L(normale(p)))}</b></span>`).join('')}</div>`;
}

/* ---------- le scelte ---------- */
/* «vs TORKOAL + HOUNDOOM» → una riga con i nomi e i loro sprite; le altre scelte restano una frase su una pietra */
const eFrase = letto => !letto || !!(letto.resto && !/^(lv\.?\s*\d.*|\([^)]*\)|\[[^\]]*\]|veloce|lento|contro\s.+)$/i.test(letto.resto));
function rigaScelta(url, o, D, p, davanti = false) {
  const qui = o.via ? [...o.via, 'se'] : p && [...p, 'label'];   // via: un caso particolare di un raid
  const letto = MOD ? null : soloPokemon(o.label);
  // «Blastoise è andato KO»: è una situazione, si scrive intera (con lo sprite accanto)
  if (eFrase(letto)) return Pezzi.riga({ url, classe: 'frase', lato: letto ? letto.alternative.flat().slice(0, 3).map(x => imgSprite(x, 'pk')).join('') : '', figura: o.portrait ? imgRitratto(o.portrait, 'tr') : '', titolo: `<span${qui ? ed(D, qui) : ''}>${MOD ? piano(o.label) : esc(calma(senzaColori(L(o.label)))).replace(/^⚠️?\s*/, '').replace(/(:|\s*→)$/, '')}</span>`, fine: o.via ? az(D, o.via, 'su giu del') : p ? az(D, p, 'su giu dest del') : '' });
  const sprite = letto.alternative.flat().slice(0, 4).map(x => imgSprite(x, 'pk')).join('');
  return Pezzi.riga({ url, classe: 'contro', titolo: esc(nomiDi(letto)), sotto: letto.resto ? esc(normale(letto.resto).replace(/^Lv\s*/i, 'livello ')) : '', figura: davanti ? `<span class="figure">${sprite}</span>` : '', lato: davanti ? '' : sprite });
}
/* tutte le scelte di un bivio, sempre nella stessa schermata: una colonna; due colonne quando sono cinque o più Pokémon.
   Se ogni scelta ha la sua figura sta davanti, in una colonna larga uguale per tutte (--figure: quante al massimo), così i nomi restano in fila */
function listaScelte(opzioni, url, D, P) {
  const letti = MOD ? [] : opzioni.map(o => soloPokemon(o.label)), nomi = !MOD && letti.every(x => !eFrase(x)), quante = nomi ? letti.map(x => x.alternative.flat().length) : [];
  if (nomi && opzioni.length > 4) return (opzioni.length > 8 ? CERCA() : '') + `<div class="griglia opzioni">${opzioni.map((o, i) => Pezzi.carta({ url: url(o), attr: ` data-cerca="${slug(o.label)}"`, figura: letti[i].alternative.flat().map(x => imgSprite(x, 'pk')).join(''), classe: ['', '', 'coppia'][quante[i]] ?? 'tanti', titolo: esc(nomiDi(letti[i])) + (letti[i].resto ? ` <small>${esc(normale(letti[i].resto).replace(/^Lv\s*/i, 'livello '))}</small>` : '') })).join('')}</div>`;
  return `<div class="lista opzioni"${nomi ? ` style="--figure:${Math.min(4, Math.max(...quante))}"` : ''}>${opzioni.map((o, i) => rigaScelta(url(o), o, D, P && [...P, i], nomi)).join('')}</div>`;
}

/* BARRA DEI TURNI: freccia, «Turno 3» sull'azzurro (sei qui), freccia. titolo, sotto: html · prima, dopo: indirizzi, vuoti se non c'è */
function barraTurno(titolo, sotto, prima, dopo) {
  const freccia = (url, verso, tasto, nome) => url ? `<a class="${Pezzi.piccola()} tn-b" href="${url}" data-tasto="${tasto}" title="${nome}" aria-label="${nome}">${verso}</a>` : `<span class="${Pezzi.piccola()} tn-b spento">${verso}</span>`;
  return `<div class="turno">${freccia(prima, '‹', 'ArrowLeft', 'Turno prima')}<div class="${Pezzi.piccola(true)}"><b>${titolo}</b>${sotto ? `<span>${sotto}</span>` : ''}</div>${freccia(dopo, '›', 'ArrowRight', 'Turno dopo')}</div>`;
}

/* ---------- la pagina ---------- */
function vistaNodo(id, g, percorso) {
  const c = contesto[id] || {}, D0 = docModificabile(id), nodi = g.nodes || {};
  ricorda(id);
  colAttivo = coloriPer(id);
  const nodoId = percorso[percorso.length - 1];
  const n = nodoId === '!fine' ? { id: '!fine', title: scritta('nessunaTitolo'), steps: [], branch: null } : nodi[nodoId];
  if (!n) return vistaErrore('Passaggio non trovato: ' + nodoId);
  if (c.sez === 'raid') return vistaTurno(id, g, percorso, n, c);
  // chi agisce in questo passaggio (tenendo conto di chi è entrato nei passaggi prima): decide i colori di mosse e Pokémon
  const singolo = ['e4', 'allenatore', 'trainer', 'hooh'].includes(c.sez) && c.team && c.team.pokemon && c.team.pokemon.length ? [c.team.pokemon[0]] : [];
  contestoNodo = analizzaNodo(n, colAttivo, percorso.slice(0, -1).map(x => nodi[x]).filter(Boolean), singolo);
  const D = nodoId === '!fine' ? null : D0, P = ['nodes', nodoId];
  const gi = gruppoCorrente(g, percorso), gr = gi >= 0 ? g.groups[gi] : null;
  const qui = c.sez === 'gym' && gr ? cittaGruppo(c.regione, gr) : null;
  // l'allenatore del passaggio: il gruppo da cui si è entrati, oppure quello con lo stesso prefisso nei passaggi (n1_… = il primo)
  const pre = /^(n\d+)_/.exec(nodoId) || [];
  const grAvv = gr || (pre[1] ? (g.groups || []).find(x => (x.entries || []).some(e => String(e.nodeId).startsWith(pre[1] + '_'))) : null);
  avversariNodo = c.sez === 'e4' && grAvv && WISP.avversariE4 ? (WISP.avversariE4[c.regione] || {})[String(grAvv.portrait || '').toLowerCase()] || null : null;

  const t = testataGuida(id, g, c, null);
  const testata = Pezzi.testata({ titolo: gr ? mod(D0, ['groups', gi, 'name'], 'riga', esc(breve(gr.name))) : t.titolo, sotto: sottotitolo(id, g, c), figura: gr && gr.portrait ? ritrattoEd(gr.portrait, 'eroe', D0, ['groups', gi, 'portrait']) : t.figura, lotta: true });
  // un turno per pagina, con un solo modo di andare avanti: si usa la barra dei turni, come nei raid
  const aTurni = !MOD && c.sez === 'hooh' && /^(.*·\s*)?Turno\s+\d+$/i.test(senzaColori(n.title || ''));
  const soloAvanti = aTurni && n.branch && n.branch.options && n.branch.options.length === 1;
  let h = tappeGuida(id, g, gi, c) + (aTurni ? '' : stradaFatta(id, g, percorso, nodi, gr));
  if (aTurni) {
    const [turno, ...prima] = senzaColori(n.title).split(/\s*·\s*/).reverse();
    h += barraTurno(esc(turno), esc(normale(prima.join(' '))), percorso.length > 1 ? href('g', id, percorso.slice(0, -1).join('~')) : '', soloAvanti ? href('g', id, percorso.join('~') + '~' + n.branch.options[0].nodeId) : '');
  }

  h += `<section class="nodo">`;
  const titolo = !aTurni && n.title && (!gr || slug(n.title) !== slug(gr.name)) ? markup(n.title) : '';
  if (nodoId === '!fine') h += `<h2 class="nodo-titolo">${scrittaEd('nessunaTitolo')}</h2>`;
  else if (titolo || (MOD && D)) h += `<h2 class="nodo-titolo"${ed(D, [...P, 'title'])}>${titolo || '<span class="ed-vuoto">＋ titolo del passaggio</span>'}</h2>`;
  if (n.leadHint) h += (!MOD && leadCon(n.leadHint)) || `<p class="lead-con">${scrittaEd('iniziCon')} <span${ed(D, [...P, 'leadHint'])}>${markup(n.leadHint)}</span></p>`;
  h += `<ol class="passi">${renderPassi(n.steps || [], c, qui, g, D, [...P, 'steps'])}</ol>`;
  h += piu(D, [...P, 'steps'], 'Passo', 'passo');
  if ((n.notesAfter && n.notesAfter.length) || (MOD && D)) h += `<div class="note-dopo">${(n.notesAfter || []).map((s, i) => `<div class="passo note"><span class="t"${ed(D, [...P, 'notesAfter', i, 'text'])}>${testoPasso(s)}</span>${az(D, [...P, 'notesAfter', i], 'su giu del')}</div>`).join('')}${piu(D, [...P, 'notesAfter'], 'Nota finale', 'nota')}</div>`;
  if (n.foto) h += `<img class="foto-tappa" src="${esc(n.foto)}" alt="" loading="lazy"${ed(D, [...P, 'foto'], 'riga')}>`;   // Trainer Rerun: dove sono gli allenatori
  h += `</section>`;

  const base = percorso.join('~'), b = n.branch, haVolo = (n.steps || []).some(s => s.kind === 'fly');
  if (b && b.kind === 'goto' && b.nodeId) h += `<div class="lista opzioni">${Pezzi.riga({ url: href('g', id, base + '~' + b.nodeId), classe: 'frase', titolo: scrittaEd('continua'), lato: AVANTI, fine: az(D, [...P, 'branch'], 'dest del', { goto: true }) })}</div>`;
  else if (b && b.options && b.options.length) {
    // «prosegui» solo se le scelte sono casi che possono anche non capitare:
    // - tutte situazioni («Se … :»), oppure
    // - nelle Gym Rerun, varianti («vs LANTURN:», «Con PIOVISCHIO:», «Nessun …:») quando il passaggio ha già la sua strategia
    const pulito = l => String(l).replace(/\{[#\w][#\w ]*:([^}]*)\}/g, '$1').trim();
    const situazione = l => /^(⚠|se\b|if\b|nel caso|in caso|quando|qualora)/i.test(pulito(l));
    const variante = l => situazione(l) || /^(vs|con|nessun[oa]?|senza)\b/i.test(pulito(l));
    const haStrategia = (n.steps || []).some(s => s.kind === 'action' || s.kind === 'fly');
    const facoltative = b.options.every(o => situazione(o.label)) || (c.sez === 'gym' && haStrategia && b.options.every(o => variante(o.label)));
    const prosegue = g.groups && !g.noNext && gi >= 0 && facoltative;
    const contro = b.options.every(o => /^vs\b/i.test(pulito(o.label)));
    const domanda = soloAvanti ? '' : b.prompt ? (!MOD && /^cosa ha fatto \/ mandato in campo l'avversario\?$/i.test(b.prompt) ? esc(scritta('eAvversario')) : markup(b.prompt)) : MOD && D ? '＋ domanda (es. «Com\'è andata?»)' : contro ? esc(scritta('davanti')) : '';
    if (domanda) h += `<h2 class="domanda"${ed(D, [...P, 'branch', 'prompt'], 'riga')}>${domanda}</h2>`;
    if (!soloAvanti) h += listaScelte(b.options, o => href('g', id, base + '~' + o.nodeId), D, [...P, 'branch', 'options']);
    h += piu(D, [...P, 'branch', 'options'], 'Situazione / scelta', 'opzione');
    if (prosegue && inGiro(c)) h += fineLinea(id, g, c, gi, qui, base, haVolo, D0);
    else if (prosegue) h += `<div class="lista opzioni">${Pezzi.riga({ url: href('g', id, base + '~!fine'), classe: 'frase', titolo: scrittaEd('nessuna'), lato: AVANTI })}</div>`;
  } else {
    if (MOD && D) h += `<div class="ed-riga">${piu(D, [...P, 'branch', 'options'], 'Aggiungi una scelta dopo questo passaggio', 'opzione')}${piu(D, [...P, 'branch'], 'Collega a un passaggio esistente', 'collega')}</div>`;
    h += fineLinea(id, g, c, gi, qui, base, haVolo, D0);
  }
  h += `<div class="azioni">${n.restartNodeId ? Pezzi.pulsante({ url: href('g', id, n.restartNodeId), testo: scrittaMano('ricomincia') }) : ''}${Pezzi.pulsante({ url: href('g', id), testo: scrittaMano('inizioGuida') })}</div>`;
  mostra({ testata, corpo: h + firmaGuida(c), sezione: sezioneDi(c) });
  segnaQui();
}
/* le scelte già fatte dentro questo combattimento, per tornare a una di loro («Iris Lapras › Se resta in campo») */
function stradaFatta(id, g, percorso, nodi, gr) {
  let da = 0;
  percorso.forEach((nid, i) => { if (gr && gr.entries.some(e => e.nodeId === nid)) da = i; });
  if (percorso.length - da < 2) return '';
  const voci = percorso.slice(da).map((nid, k) => {
    const i = da + k, prec = nodi[percorso[i - 1]], o = k && prec && prec.branch && (prec.branch.options || []).find(o => o.nodeId === nid);
    if (!k && gr && gr.entries.length === 1) return '';   // è il titolo della pagina
    // il posto di questa scritta nella guida, per la penna
    const via = nid === '!fine' ? null : o ? ['nodes', percorso[i - 1], 'branch', 'options', prec.branch.options.indexOf(o), 'label'] : gr && !k ? ['groups', g.groups.indexOf(gr), 'entries', gr.entries.findIndex(e => e.nodeId === nid), 'label'] : null, D = via && docModificabile(id);
    const testo = nid === '!fine' ? esc(scritta('avanti')) : o && MOD ? piano(o.label) : o ? esc(soloPokemon(o.label) ? nomiDi(soloPokemon(o.label)) : calma(senzaColori(L(o.label))).replace(/^vs\.?\s+|:$|^⚠️?\s*/gi, '')) : piano((etichettaIngresso(g, nid) || '').replace(/^.*?:\s*/, ''));
    return testo && (i < percorso.length - 1 ? `<a href="${href('g', id, percorso.slice(0, i + 1).join('~'))}">${testo}${mano(D, via, 'testo')}</a>` : `<span${ed(D, via)}>${testo}</span>`);
  }).filter(Boolean);
  return voci.length ? `<nav class="strada" aria-label="Scelte fatte">${voci.join('<i>›</i>')}</nav>` : '';
}

/* SEI QUI: un tocco su un turno numerato lo segna in azzurro; resta segnato (anche tornando sulla pagina) finché non se ne tocca un altro */
const seiQui = new Map();
function segnaQui() {
  const passi = [...vista.querySelectorAll('.nodo > .passi > .numerato')].filter(p => p.querySelector('.n').textContent), k = seiQui.get(location.hash);
  passi.forEach((p, i) => { p.classList.toggle('qui', i === k); p.toggleAttribute('aria-current', i === k); });
  return passi;
}

/* fine di una linea: prossima palestra, prossimo membro o prossima regione */
function fineLinea(id, g, c, gi, qui, base, haVolo = false, D = null) {
  let h = '';
  const giro = inGiro(c), T = c.sez === 'trainer' ? 'trainer.' : 'gym.';
  const poi = (gr, etichetta, url) => Pezzi.riga({ url, classe: 'poi', figura: imgRitratto(gr.portrait, 'tr'), titolo: mod(D, ['groups', g.groups.indexOf(gr), 'name'], 'riga', esc(L(gr.name))), sotto: etichetta, lato: AVANTI });
  // la prossima tappa del percorso: le palestre «opzionali» subito dopo non ne fanno parte, si propongono a parte
  let prossimo = null;
  const opzionali = [];
  if (!g.noNext && g.groups && gi >= 0) for (let k = gi + 1; k < g.groups.length; k++) {
    if (giro && g.groups[k].opzionale) { opzionali.push(g.groups[k]); continue; }
    prossimo = g.groups[k]; break;
  }
  // finito il percorso consigliato, le palestre «extra» si propongono a parte (dopo «Prossima regione» o la fine)
  const extra = giro && prossimo && prossimo.extra && !g.groups[gi].extra ? g.groups.slice(gi + 1).filter(gr => gr.extra) : [];
  if (extra.length) prossimo = null;
  const aParte = gruppi => `<div class="lista opzioni">${gruppi.map(gr => poi(gr, gr.det ? mod(D, ['groups', g.groups.indexOf(gr), 'det'], 'riga', esc(gr.det)) : scrittaEd('facoltativa'), href('g', id, gr.entries[0].nodeId))).join('')}</div>`;
  if (prossimo && giro) {
    const dove = cittaGruppo(c.regione, prossimo);
    // se il passaggio dice già «Vola a …» (con la sua mappa), qui non lo si ripete
    if (!haVolo && dove && !(qui && qui.chiave === dove.chiave)) h += `<p class="dove">${popupMappa(scrittaEd('doveVolare'), mappaSVG(c.regione, [qui, dove], 'volo'), '', Pezzi.piccola())}</p>`;
    h += `<div class="lista opzioni">${prossimo.entries.map(e => poi(prossimo, scrittaEd(T + 'prossima'), href('g', id, e.nodeId))).join('')}</div>`;
    if (opzionali.length) h += aParte(opzionali);
  } else if (prossimo) {
    h += `<h2 class="domanda">${scrittaEd('poi', { nome: L(prossimo.name) })}</h2>` + grigliaIngressi(id, prossimo.entries, null, D, ['groups', g.groups.indexOf(prossimo), 'entries']);
  } else if (giro) {
    if (opzionali.length) h += aParte(opzionali);
    const succ = c.team.guide[c.indice + 1];
    if (succ) h += `<div class="lista opzioni">${Pezzi.riga({ url: href('g', succ.guida), classe: 'poi', titolo: regioneEd(succ.regione), sotto: scrittaEd('prossimaRegione'), lato: AVANTI, attr: ` data-prossima-regione="${esc(succ.guida)}"` })}</div>`;
    else h += `<p class="fine">${scrittaEd(T + 'fine')}</p>`;
    if (extra.length) h += `<h2>${scrittaEd('avanzaTempo')}</h2>` + aParte(extra);
  }
  return h;
}

/* ---------- raid: un turno, con le mosse dei quattro giocatori ---------- */
function vistaTurno(id, g, percorso, n, c) {
  const nodi = g.nodes, nodoId = n.id, pos = nodoId.split('_')[0], base = percorso.join('~');
  contestoNodo = analizzaNodo(n, colAttivo, [], []);
  const R = docGuida(id), via = n.via || [], t = testataGuida(id, g, c, null);
  const testata = Pezzi.testata({ titolo: t.titolo, sotto: sottotitolo(id, g, c), figura: t.figura, lotta: true });
  // la propria posizione si cambia restando nello stesso turno
  const posti = (g.groups || []).map(gr => gr.entries[0] && gr.entries[0].nodeId.split('_')[0]).filter(Boolean);
  let h = Pezzi.linguette(posti.map(q => ({ testo: scrittaMano(posto(q)), scelta: q === pos, url: href('g', id, q + nodoId.slice(pos.length)) })), 'uguali posti');
  if (MOD) h += `<button type="button" class="bottone ed-apri ed-grande" data-raid="${esc(id.slice(5))}">✎ Tutto il raid in una pagina (aggiungere, togliere e spostare i turni)</button>`;
  const b = n.branch, avanti = b && (b.options || []).find(o => /^(Turno\s+\d+|Raid completato)/i.test(o.label));
  const caso = /_c\d+$/.test(nodoId), num = +(nodoId.match(/_t(\d+)/) || [])[1];
  const ordine = Object.keys(nodi).filter(x => x.startsWith(pos + '_t') && !/_c\d+$/.test(x)), k = ordine.indexOf(nodoId);
  const prima = caso ? pos + '_t' + num : nodoId.endsWith('_fine') ? ordine[ordine.length - 1] : ordine[k - 1];
  const [tit, ...ps] = String(n.title || '').split(' · ');
  const quanti = ordine.filter(x => !x.endsWith('_fine')).length, vai = nid => nid ? href('g', id, nid) : '';
  const eTurno = /^Turno/.test(tit), dettaglio = ps.length ? piano(ps.join(', ').replace(/\s*→\s*/g, ' ')) : '';
  h += barraTurno(eTurno ? `${scrittaEd('raid.turno')}${esc(tit.slice(5))}` : scrittaEd('raid.fine'), [eTurno && !caso ? scrittaEd('raid.di', { n: quanti }) : '',
    eTurno ? mod(R, caso ? [...via, 'se'] : [...via, 'hp'], caso ? 'testo' : 'riga', dettaglio, { vuoto: 'PS del boss' }) : ''].filter(Boolean).join(', '), vai(prima), vai(avanti && avanti.nodeId));
  const mosse = (n.steps || []).filter(s => s.pos), altri = (n.steps || []).filter(s => !s.pos);
  if (mosse.length) h += `<div class="lastre squadra">${mosse.map(s => lastraRaid(s, pos, ed(R, [...via, 'mosse', s.pos]))).join('')}</div>`;
  if (altri.length) h += `<ol class="passi">${renderPassi(altri, c, null, g, MOD ? R : null, null)}</ol>`;
  if (MOD && eTurno) h += '<div class="ed-riga">' + (caso ? piu(R, [...via, 'allora'], 'Cosa fare', 'frase')
    : (altri.some(s => s.ordine) ? '' : `<button type="button" class="ed-piu"${ed(R, [...via, 'ordine'])}>＋ Ordine d'attacco</button>`) + piu(R, [...via, 'note'], 'Nota', 'frase') + piu(R, [...via, 'reset'], 'Attenzione', 'frase') + piu(R, [...via, 'casi'], 'Se qualcosa va storto', 'caso')) + '</div>';
  const casi = b && b.options ? b.options.filter(o => o !== avanti) : [];
  if (casi.length) h += `<h2 class="domanda">${scrittaEd('raid.storto')}</h2>${listaScelte(casi, o => href('g', id, base + '~' + o.nodeId), MOD ? R : null)}`;
  h += `<div class="azioni">${Pezzi.pulsante({ url: href('g', id), testo: scrittaMano('inizioGuida') })}</div>`;
  mostra({ testata, corpo: h + firmaGuida(c), sezione: 'raid' });
}
/* «Jynx — Fortuncanto»: la lastra di un giocatore. La tua è larga il doppio */
function lastraRaid(s, pos, attr = '') {
  const mia = s.pos === pos, testo = L(s.mossa || ''), i = testo.indexOf(' — ');
  const sinistra = i < 0 ? testo : testo.slice(0, i), poke = primoPokemon(sinistra), noto = SPRITE_NOTI.has(fileSprite(poke));
  const nota = noto ? sinistra.slice(poke.length).trim().replace(/^\((.*)\)$/, '$1') : '';
  const destra = i < 0 ? (noto ? nota || scritta('raid.niente') : testo || scritta('raid.niente')) : testo.slice(i + 3);
  const [, nome, dopo] = destra.match(/^([^(:·]{2,40}?)\s*(?:\((.*)\))?$/) || [, '', ''];
  const classe = (mia ? 'intera mia' : '') + (noto ? '' : ' senza');
  // mosse che dipendono dalla situazione («Fuoco: Incanto · Terra: …»): la frase intera, su più righe
  if (!nome || nome.length > 26) return `<span class="lastra pietra ${noto ? pietraDi(poke) : 'ossidiana-1'} ${classe} frase"${attr}><span class="corpo"><small>${esc(scritta(posto(s.pos)))}${noto ? ' ' + esc(poke) : ''}</small><span class="nome-frase">${esc(destra).replace(/ · /g, '<br>')}</span></span>${noto ? imgSprite(poke, 'pk') : ''}</span>`;
  return Pezzi.mossa({ pokemon: noto ? poke : '', sopra: scritta(posto(s.pos)) + (noto ? ' ' + poke : ''), nome, dopo: [dopo, i >= 0 ? nota : ''].filter(Boolean).join(', '), pietra: noto ? '' : 'ossidiana-1', classe, attr });
}
