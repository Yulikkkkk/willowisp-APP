/* Schede informative: Pokepaste, sezioni di testo, tabella delle mosse, sezioni dei raid */
'use strict';

/* pannello con i Pokepaste ricreati dentro l'app: una scheda per Pokémon.
   titolo: html del titolo · extra: html in fondo · extraSet: { specie: [righe] } aggiunte alla scheda di quel Pokémon (le note scritte con la penna,
   in «note» del Pokepaste, vengono prima) · c: contesto della guida, per cambiare il link.
   Con la penna: un tocco su una riga cambia quella riga, sul nome tutto il Pokémon, sotto la scheda le note */
function pannelloPaste(chiave, url, titolo = 'Pokepaste del team', extra = '', extraSet = {}, c = null) {
  const testo = testoPaste(chiave);
  const modifica = MOD ? `<button type="button" class="bottone ed-apri"${ed('paste.json', [chiave], 'paste')}>✎ Tutto il Pokepaste</button>` : '';
  if (!testo) return MOD || extra ? Pezzi.pannello({ titolo, aperto: MOD, contenuto: extra + (modifica ? `<div class="paste-azioni">${modifica}</div>` : '') }) : '';
  const col = colAttivo;
  // due Pokémon uguali di fila (es. i due Metagross): una scheda sola con «×2»
  const uguali = (a, b) => a && b && a.specie === b.specie && a.strumento === b.strumento && a.righe.join() === b.righe.join() && a.mosse.join() === b.mosse.join();
  const gruppi = [];
  leggiPaste(testo).forEach(s => { const u = gruppi[gruppi.length - 1]; if (uguali(u, s)) { u.volte++; u.blocchi.push(s.b); } else gruppi.push({ ...s, volte: 1, blocchi: [s.b] }); });
  const note = (PASTE[chiave] || {}).note || {};
  const schede = gruppi.map(s => {
    const tocco = n => ed('paste.json', [chiave], n == null ? 'set' : 'setriga', { blocchi: s.blocchi, n });
    const righe = s.righe.map((r, i) => { const [a, ...b] = r.split(':'), q = tocco(s.nRighe[i]); return b.length ? `<div class="riga-set"${q}>${esc(a)}: <span>${esc(b.join(':').trim())}</span></div>` : `<div class="riga-set"${q}><span>${esc(r)}</span></div>`; }).join('');
    const chi = slug(s.specie), sotto = note[chi] || extraSet[chi] || [], quali = ed('paste.json', [chiave, 'note', chi], 'righe', { titolo: `Sotto la scheda di ${s.nome}`, base: { [chi]: extraSet[chi] || [] } });
    const aggiunta = sotto.length ? `<div class="build-set"${quali}>${sotto.map(rigaAggiunta).join('')}</div>` : MOD ? `<div class="build-set"${quali}><span class="ed-vuoto">＋ nota sotto la scheda</span></div>` : '';
    const c = colore(col, s.specie);
    return `<div class="set"><div class="set-testa"${tocco()}>${imgSprite(s.specie, 'pk')}<div><b${c ? ` style="color:${c}"` : ''}>${esc(s.nome)}${s.volte > 1 ? ' ×' + s.volte : ''}</b>
      <span class="str">${esc(scritta('tipo.' + tipoDi(s.specie)))}${s.strumento ? ', ' + esc(s.strumento) : ''}</span></div></div>${righe}
      ${s.mosse.length ? `<ul>${s.mosse.map((m, i) => `<li${tocco(s.nMosse[i])}>${colora(m, col, col && col.specie.has(s.specie) ? s.specie : null)}</li>`).join('')}</ul>` : ''}${aggiunta}</div>`;
  }).join('');
  return Pezzi.pannello({ titolo, aperto: MOD, contenuto: `<div class="paste">${schede}</div>${extra}
    <div class="paste-azioni"><button type="button" class="bottone" data-copia="${esc(chiave)}">${scrittaMano('copia')}</button>${modifica}
    ${url ? `<a class="chip" href="${esc(url)}" target="_blank" rel="noopener">${scrittaMano('originale')}</a>` : ''}${MOD && c ? mod(CC, viaTeam(c, 'pokepaste'), 'riga', url ? '✎ link' : '＋ link al Pokepaste') : ''}</div>` });
}

/* ---------- righe di build dei raid ----------
   La scheda del Pokepaste dice già strumento, abilità, natura, IV, EV e mosse: della riga di build si mostra solo quello che aggiunge
   (statistiche finali, IV o EV diversi, alternative, ruolo), una voce per riga con il nome davanti, come le altre righe della scheda. */
const NATURE = { hardy: 'Ardita', lonely: 'Schiva', brave: 'Audace', adamant: 'Decisa', naughty: 'Birbona', bold: 'Sicura', docile: 'Docile', relaxed: 'Placida', impish: 'Scaltra', lax: 'Fiacca', timid: 'Timida', hasty: 'Lesta', serious: 'Seria', jolly: 'Allegra', naive: 'Ingenua', modest: 'Modesta', mild: 'Mite', quiet: 'Quieta', bashful: 'Ritrosa', rash: 'Ardente', calm: 'Calma', gentle: 'Gentile', sassy: 'Vivace', careful: 'Cauta', quirky: 'Furba' };
const NATURE_IT = Object.fromEntries(Object.entries(NATURE).map(([en, it]) => [it.toLowerCase(), en]));
const natureIt = t => linguaEN ? t : t.replace(/\b[A-Z][a-z]+\b/g, m => NATURE[m.toLowerCase()] || m);
const STAT = '(?:Att(?:acco|\\.)? ?Sp\\.?|AtSp|Sp\\.? ?A(?:tk)?|Dif(?:esa|\\.)? ?Sp\\.?|DiSp|Sp\\. ?Dif|SpDef|SpD|P[Ss]|HP|Attacco|Att|Atk|Difesa|Dif|Def|Velocità|Vel|Spe)';
const NOMI_STAT = ['PS', 'Att', 'Dif', 'Att. Sp.', 'Dif. Sp.', 'Vel'];
const numStat = t => { const x = t.toLowerCase().replace(/[^a-z]/g, ''); return /^(ps|hp)$/.test(x) ? 0 : /^(at.*sp|spa(tk)?)$/.test(x) ? 3 : /^(di.*sp|spd(ef|if)?)$/.test(x) ? 4 : /^at/.test(x) ? 1 : /^(dif|def)/.test(x) ? 2 : 5; };
const valore = v => v.replace(/[–—]/g, '-').replace(/^0+(?=\d)/, '');
/* divide sulle virgole (o su un altro segno) che non stanno fra parentesi */
function pezziFuori(t, segno) {
  const out = ['']; let dentro = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '(') dentro++; else if (t[i] === ')') dentro--;
    if (!dentro && t.startsWith(segno, i)) { out.push(''); i += segno.length - 1; } else out[out.length - 1] += t[i];
  }
  return out.map(x => x.trim()).filter(Boolean);
}
/* quello che la scheda dice già */
function saputo(st) {
  const riga = rx => st.righe.filter(r => rx.test(r)).join(' ');
  const quali = t => {
    const v = {}; for (const m of t.matchAll(new RegExp('(\\d+(?:\\s*[-–]\\s*\\d+|[+-])?)\\s*(' + STAT + ')(?![a-z])', 'g'))) { const n = numStat(m[2]); if (!(n in v)) v[n] = valore(m[1].replace(/\s/g, '')); }
    return v;
  };
  const natura = riga(/^(natur|any nature)|nature$/i), iv = riga(/^IV/i), ev = riga(/^EV/i), abilita = riga(/^(abilit|ability)/i);
  return {
    IV: quali(iv), EV: quali(ev), rigaEV: ev, ivLiberi: /qualsiasi|any/i.test(iv), evLiberi: !/\d/.test(ev),
    natura, nature: new Set((natura.toLowerCase().match(/[a-z]+/g) || []).map(n => NATURE_IT[n] || n)), segni: segniNatura(natura),
    abilita: slug(abilita.replace(/^[^:]*:/, '').replace(/\(.*?\)/g, '')), nascosta: /nascosta|hidden|\bHA\b/i.test(abilita),
    strumento: slug(st.strumento), mosse: st.mosse.map(m => slug(m.replace(/[([].*$/, ''))), uovo: st.mosse.filter(m => /uovo|egg/i.test(m)).map(m => slug(m.replace(/[([].*$/, '')))
  };
}
/* «tranne -Dif. Sp. e -Vel», «non +DiSp» → "-4 -5" */
const segniNatura = t => [...t.matchAll(new RegExp('([+-])\\s*(' + STAT + ')', 'g'))].map(m => m[1] + numStat(m[2])).sort().join(' ');
function aggiunte(riga, st, pos) {
  const S = saputo(st), finali = [], diversi = { IV: [], EV: [] }, nature = [], altro = [];
  const uguale = x => { const k = slug(L(x)); return !k || k === S.abilita || k === S.strumento || S.mosse.includes(k) || k === slug(st.specie) || k === slug(st.nome); };
  const statistica = (tipo, v, n) => {
    v = valore(v);
    if (S[tipo][n] === v || (tipo === 'EV' && v === '0' && !S.EV[n]) || (tipo === 'IV' && /^[0x]\+$/.test(v))) return;
    diversi[tipo].push(v + ' ' + NOMI_STAT[n]);
  };
  const rxNumeri = new RegExp('^(\\d+(?:\\s*[-–]\\s*\\d+|[+-])?)\\s*(?:(IV|EV)\\s+)?(' + STAT + '(?:\\s*(?:/|e)\\s*' + STAT + ')*)$');
  const rxFinale = new RegExp('^' + STAT + '\\s+(?:sotto\\s+|almeno\\s+)?[\\d]');
  const nota = (t, tipo) => {   // il testo fra parentesi, quando quello che sta fuori è già nella scheda
    if (/^(HA|abilità nascosta)$/i.test(t)) { if (!S.nascosta) altro.push('abilità nascosta'); return; }
    if (/^mossa uovo$/i.test(t)) return;
    if (t === 'obbligatoria') { altro.push('natura obbligatoria'); return; }
    if (rxFinale.test(t)) { finali.push(t); return; }
    if (tipo === 'EV' && /^\d+/.test(t) && S.rigaEV.includes(t.match(/^\d+/)[0] + ' ')) return;
    altro.push(t);
  };
  for (const seg0 of riga.split(/\s+·\s+/)) {
    let seg = seg0.trim(), tipo = null, ultimo = null;
    if (/✧/.test(seg)) { altro.push('si può sostituire'); seg = seg.replace(/\s*✧\s*/g, ' ').trim(); }
    // «Nome: PS 357», «Nome (HA) @ Strumento», «Nome»
    const chi = seg.match(/^([^:@(]+?)\s*(?:\((.*?)\)\s*)?(?::\s*|@\s*|$)/);
    if (seg0 === riga.split(/\s+·\s+/)[0] && chi && [slug(st.specie), slug(st.nome)].includes(slug(chi[1]))) { if (chi[2]) nota(chi[2]); seg = seg.slice(chi[0].length).trim(); if (/@\s*$/.test(chi[0])) { if (!uguale(seg)) altro.push('strumento nel documento: ' + seg); continue; } }
    if (!seg) continue;
    const uovo = seg.match(/^mossa uovo:?\s+(.+)$/i);
    if (uovo) { for (const m of pezziFuori(uovo[1], ',')) { const [, nome, n] = m.match(/^(.*?)\s*(?:\((.*)\))?$/); if (!S.mosse.includes(slug(L(nome)))) { if (!n || !/^P\d/.test(n) || n.includes(pos)) altro.push(seg); } else if (!S.uovo.includes(slug(L(nome)))) altro.push(nome + ' è una mossa uovo'); else if (n && !/^P\d/.test(n)) altro.push(n); } continue; }
    const pre = seg.match(/^(IV|EV)(?:\s+(P\d))?:?\s+(.*)$/);
    if (pre && pre[2] && pre[2] !== pos) continue;
    if (pre) { tipo = pre[1]; seg = pre[3]; } else if (/^[^(]*?:\s/.test(seg) || /^(tenete|con) /i.test(seg)) { altro.push(seg); continue; }
    const fila = seg.match(/^((?:x|\d+(?:[-–]\d+|\+)?)(?:\/(?:x|\d+(?:[-–]\d+|\+)?)){5})\s*(?:\((.*)\))?$/);   // 31/x/x/x/31/31
    if (fila) { fila[1].split('/').forEach((v, n) => { if (v !== 'x') statistica(tipo || 'IV', v, n); }); if (fila[2]) nota(fila[2]); continue; }
    if (/^(tutto indifferente|qualsiasi)$/i.test(seg) && !tipo) { if (!/qualsiasi|any/i.test(S.natura)) altro.push('natura qualsiasi'); continue; }
    const atomi = pezziFuori(seg, ',').flatMap(x => tipo ? pezziFuori(x, ' / ') : [x]);
    for (const atomo of atomi) {
      let [, cuore, n] = atomo.match(/^(.*?)\s*(?:\(([^()]*(?:\([^()]*\)[^()]*)*)\))?$/);
      if (n && /^P\d/.test(n)) {   // «Acqua Magica (P1)», «Terremoto (P4: Giravvita)», «Pioggiadanza (P1, quando serve)»
        const m = n.match(/^((?:P\d(?:\s*[,\/]\s*(?=P\d))?)+)\s*([:,])?\s*(.*)$/), mia = m[1].includes(pos);
        if (m[2] === ':') { if (mia && !/\d/.test(m[3])) { cuore = m[3]; n = ''; } else if (mia) { finali.push(cuore.match(new RegExp('^' + STAT))?.[0] + ' ' + m[3]); continue; } else n = ''; }
        else if (!mia && !/ o /.test(atomo)) continue; else n = m[3];
      }
      const num = cuore.match(rxNumeri);
      if (num) { const t = num[2] || tipo || 'EV'; tipo = tipo || t; ultimo = [t, num[1]]; num[3].split(/\s*(?:\/| e )\s*/).forEach(x => statistica(t, num[1], numStat(x))); if (n) nota(n, t); continue; }
      const soli = cuore.match(new RegExp('^' + STAT + '(?:\\s+e\\s+' + STAT + ')*(\\s+bassi)?$'));
      if (soli && (ultimo || soli[1])) { if (!soli[1]) cuore.split(/\s+e\s+/).forEach(x => statistica(ultimo[0], ultimo[1], numStat(x))); if (n) nota(n); continue; }
      if (rxFinale.test(cuore)) { if (n && /^(sostitut[oi]:|se è troppo|il sesso)/.test(n)) { finali.push(cuore); altro.push(n); } else finali.push(atomo); continue; }
      if (tipo === 'IV' && /^qualsiasi$/i.test(cuore)) { if (!S.ivLiberi) diversi.IV.push('qualsiasi'); if (n) nota(n); continue; }
      const nomi = cuore.split(/\s*\/\s*|\s+o\s+/);
      if (nomi.every(x => NATURE[x.toLowerCase()] || /^neutra$/i.test(x))) { nomi.forEach(x => { if (!S.nature.has(x.toLowerCase()) && !/^neutra$/i.test(x)) nature.push(x); }); if (n) nota(n); continue; }
      if (/^(qualsiasi natura|natura non|tutto tranne)/i.test(cuore)) { if (segniNatura(cuore) === S.segni) { if (n) nota(n); } else if (/ (non|tranne) /.test(cuore)) { nature.push('tutte quelle ' + cuore.replace(/^.*?(non|tranne) /, 'non ').replace(/ e non /g, ' né ')); if (n) nota(n); } else altro.push(atomo); continue; }
      const scelte = cuore.replace(/\s*\(P\d[^)]*\)/g, '').split(/\s+o\s+/);
      if (scelte.some(uguale)) { if (n) { if (/^(NON|non) /.test(n)) altro.push(atomo); else if (S.mosse.includes(slug(L(cuore))) && !/^mossa uovo$/i.test(n)) altro.push(cuore + ' ' + n); else if (/^mossa uovo$/i.test(n)) { if (!S.uovo.includes(slug(L(cuore)))) altro.push(cuore + ' è una mossa uovo'); } else nota(n); } continue; }
      altro.push(/^[A-Z][\p{L}' ]+$/u.test(atomo) ? 'altre mosse: ' + atomo : atomo);
    }
  }
  const out = [];
  const maiuscola = t => t.charAt(0).toUpperCase() + t.slice(1);
  if (finali.length) out.push('Statistiche finali: ' + finali.join(', '));
  for (const t of ['IV', 'EV']) if (diversi[t].length) out.push(t + ' diversi nel documento: ' + diversi[t].join(' / '));
  if (nature.length) out.push('Altre nature: ' + [...new Set(nature)].join(', '));
  const sostituti = altro.some(x => /^(sostitut|alternativ)/i.test(x));
  altro.filter(x => !(sostituti && x === 'si può sostituire')).forEach(x => out.push(maiuscola(x)));
  return out.map(natureIt);
}
/* «Ruolo: danno» → nome in grigio e valore chiaro, come le righe del Pokepaste */
const rigaAggiunta = t => { const m = t.match(/^([^:(]{2,40}):\s+(.+)$/); return m ? `<div class="riga-set">${esc(m[1])}: <span>${markup(m[2])}</span></div>` : `<div class="riga-set"><span>${markup(t)}</span></div>`; };
/* righe di testo delle sezioni: «## » = sottotitolo, un link = pulsante. «Video: https://…» diventa il pulsante «Video»;
   senza etichetta il nome viene dal sito (video, Pokepaste o documento). Si aprono nel browser (launcher: NewWindowRequested). */
const nomeLink = u => /youtu\.?be/.test(u) ? 'Video' : /pokepast\.es/.test(u) ? 'Pokepaste' : 'Documento originale';
const righeInfo = righe => (righe || []).map(r => {
  if (r.startsWith('## ')) return `<p class="riga-titolo">${markup(r.slice(3))}</p>`;
  // una foto inclusa nell'app (es. «img/trainer-rerun/occorrente.jpg»)
  if (/^img\/[\w\/.-]+\.(jpe?g|png|webp)$/i.test(r.trim())) return `<img class="foto-tappa" src="${esc(r.trim())}" alt="" loading="lazy">`;
  const m = /^(?:(.*?):?\s+)?(https?:\/\/\S+)$/.exec(r.trim());
  if (m) return `<p><a class="chip" href="${esc(m[2])}" target="_blank" rel="noopener">${esc(m[1] ? m[1].trim() : nomeLink(m[2]))}</a></p>`;
  return `<p>${markup(r)}</p>`;
}).join('');
/* tabella delle mosse dei raid: per ogni turno, di ogni giocatore lo sprite del Pokémon e la mossa; in fondo i PS del boss.
   Le mosse sono scritte «Pokémon — Mossa»: markup traduce e colora la frase intera, qui si tiene solo la parte della mossa. */
function tabellaTurni(t, R) {
  const cella = (testo, team, pos, k) => {
    const q = ed(R, ['turni', k, 'mosse', pos]);
    if (!testo || testo === '—') return `<td class="tt-poke" data-pos="${esc(pos)}"></td><td class="tt-mossa tt-vuota"${q}>—</td>`;
    const i = testo.indexOf(' — ');
    const sinistra = i < 0 ? testo : testo.slice(0, i);
    // il Pokémon è il nome del team con cui comincia la cella (o il primo nome, se il team non c'è)
    const poke = team.find(p => sinistra.startsWith(p)) || (sinistra.match(/^[A-Z][\w.'-]+(?: [A-Z][\w.'-]+)?/) || [''])[0];
    const nota = sinistra.slice(poke.length).trim();
    let mossa;
    if (i < 0) mossa = markup(testo.slice(poke.length).trim() || testo);
    else { const html = markup(testo), j = html.indexOf(' — '); mossa = j < 0 ? html : html.slice(j + 3); }
    const sprite = poke ? imgSprite(poke, 'tt-sprite', ` title="${esc(L(poke))}"`) : '';
    return `<td class="tt-poke" data-pos="${esc(pos)}">${sprite}</td><td class="tt-mossa"${q}>${mossa}${i >= 0 && nota ? `<small>${markup(nota)}</small>` : ''}</td>`;
  };
  return `<div class="scroll-x tt-scorri"><table class="tabella-mosse"><thead><tr><th>${scrittaEd('raid.turno')}</th>${t.pos.map(p => `<th colspan="2">${scrittaEd(posto(p))}</th>`).join('')}<th>${scrittaEd('raid.ps')}</th></tr></thead>
    <tbody>${t.righe.map((r, k) => `<tr><th scope="row">T${esc(String(r.n))}</th>${r.mosse.map((m, q) => cella(m, t.team[q] || [], t.pos[q], k)).join('')}<td class="tt-ps"${ed(R, ['turni', k, 'hp'], 'riga')}>${k === 0 ? imgSprite(t.boss, 'tt-sprite', ` title="${esc(L(t.boss))}"`) : ''}${esc(r.hp)}</td></tr>`).join('')}</tbody></table></div>`;
}
function sezioneInfo(s, D, i) {
  let corpo = '';
  if (s.turni) corpo += tabellaTurni(s.turni, D);
  const q = (via, tipo) => i == null ? '' : ed(D, ['info', i, 'tabella', ...via], tipo);
  if (s.tabella) {
    corpo += `<div class="scroll-x"><table class="tabella-turni"><tr>${s.tabella.intestazione.map((c, x) => `<th${q(['intestazione', x], 'riga')}>${esc(c)}</th>`).join('')}</tr>
      ${s.tabella.righe.map((r, y) => `<tr>${r.map((c, x) => `<td${q(['righe', y, x])}>${markup(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
  }
  const righe = righeInfo(s.righe);
  const modificabile = D && i != null;
  if (modificabile && MOD) corpo += `<div class="ed-blocco"${ed(D, ['info', i, 'righe'], 'righe')}>${righe || '<span class="ed-vuoto">＋ testo</span>'}</div>`;
  else corpo += righe;
  return Pezzi.pannello({ titolo: s.turni ? scrittaEd('raid.tabella') : `<span${modificabile ? ed(D, ['info', i, 'titolo'], 'riga') : ''}>${esc(L(s.titolo))}</span>${modificabile ? az(D, ['info', i], 'su giu del') : ''}`, contenuto: corpo, aperto: MOD });
}

/* ---------- raid: sezioni sempre nello stesso ordine e con gli stessi nomi, per tutte le strategie ----------
   Luogo e requisiti · Avversari e meccaniche · Crediti · Pokepaste P1–P4 (con le build di quella posizione) · Checklist */
const SEZIONI_RAID = [
  ['luogo', 'Luogo e requisiti', /luogo|requisit|arrivare/i],
  ['avversari', 'Avversari e meccaniche', /meccanic|avversari/i],
  ['crediti', 'Crediti', /credit/i],
  ['checklist', 'Checklist', /checklist|note/i]
];
function sezioniRaid(id, g) {
  const R = docGuida(id), sid = id.slice(5);
  const gruppi = { luogo: [], avversari: [], crediti: [], checklist: [], build: [], altro: [] };
  (g.info || []).forEach((s, i) => {
    if (s.turni) return gruppi.altro.push([s, null]);   // tabella dei turni: generata, ogni casella porta al suo turno
    if (s.tabella) return gruppi.altro.push([s, i]);
    if (/^build/i.test(s.titolo || '')) return gruppi.build.push([s, i]);
    const cat = SEZIONI_RAID.find(x => s.sez ? x[0] === s.sez : x[2].test(s.titolo || ''));   // sez: scritto dalla penna, così un titolo cambiato non sposta la sezione
    gruppi[cat ? cat[0] : 'altro'].push([s, i, cat && cat[0]]);
  });
  const blocco = ([s, i, sez], conTitolo) => (conTitolo ? `<p class="riga-titolo">${i == null ? markup(s.titolo) : mod(R, ['info', i, 'titolo'], 'riga', markup(s.titolo), { insieme: sez && [['info', i, 'sez'], sez] })}</p>` : '')
    + (MOD && i != null ? `<div class="ed-blocco"${ed(R, ['info', i, 'righe'], 'righe')}>${righeInfo(s.righe) || '<span class="ed-vuoto">＋ testo</span>'}</div>` : righeInfo(s.righe));
  const pannello = (titolo, voci) => voci.length ? Pezzi.pannello({ titolo, contenuto: voci.map(v => blocco(v, voci.length > 1)).join(''), aperto: MOD }) : '';
  const sezione = k => pannello(scrittaEd('raid.' + k), gruppi[k]);
  // build: l'introduzione comune una volta sola; i pezzi «## …» con P1…P4 nel titolo vanno a quelle posizioni (quelli senza, a tutte)
  // e ogni riga finisce sotto la scheda del suo Pokémon, senza ripetere quello che il Pokepaste dice già
  const intro = [], pezzi = [];
  let introFino = 0;
  gruppi.build.forEach(([s, i]) => {
    let cur = null;
    (s.righe || []).forEach((r, j) => {   // tratto: da che riga a che riga del documento sta questo pezzo (per la penna)
      if (r.startsWith('## ')) pezzi.push(cur = { testa: r.slice(3), righe: [], i, tratto: [j, j + 1] });
      else if (cur) { cur.righe.push(r); cur.tratto[1] = j + 1; } else { intro.push(r); if (i === gruppi.build[0][1]) introFino = j + 1; }
    });
  });
  const trattoEd = x => ed(R, ['info', x.i, 'righe'], 'righe', { tratto: x.tratto, titolo: 'Note di ' + x.testa });
  const nomeIn = t => slug(String(t).replace(/[✧*]/g, '').split(/\s*(?:@|·|—|–|\(|,|:)\s*/)[0]);
  const POS = ['P1', 'P2', 'P3', 'P4'];
  const setsDi = {}; POS.forEach(p => { setsDi[p] = leggiPaste(testoPaste(`raid_${sid}_${p}`)); });
  const setIn = (p, n) => n && setsDi[p].find(st => [slug(st.specie), slug(st.nome)].some(x => x === n || x.startsWith(n) || n.startsWith(x)));
  // una riga può avere parti per posizioni diverse: «P1/P2: … · P4: …» → a ogni posizione solo la sua parte
  const parteDi = (r, p) => r.split(/\s*·\s*(?=P[1-4](?:\s*\/\s*P[1-4])*\s*:)/).map(x => {
    const m = x.match(/^(P[1-4](?:\s*\/\s*P[1-4])*)\s*:\s*/);
    return !m ? x : m[1].includes(p) ? x.slice(m[0].length) : null;
  }).filter(Boolean).join(' · ');
  // note che non riguardano nessun Pokémon né posizione (es. «MN insegnabili»): una volta sola, non in ogni Pokepaste
  const condiviso = x => !/\bP[1-4]\b/.test(x.testa) && !x.righe.some(r => /(^|·\s*)P[1-4](\s*\/\s*P[1-4])*\s*:/.test(r))
    && !POS.some(p => setIn(p, nomeIn(x.testa)) || x.righe.some(r => setIn(p, nomeIn(r))));
  const comuni = pezzi.filter(condiviso);
  const buildDi = p => {
    const setPer = n => setIn(p, n);
    const perSet = {}, resto = [];
    const metti = (st, r) => (perSet[slug(st.specie)] = perSet[slug(st.specie)] || []).push(...aggiunte(r, st, p));
    pezzi.filter(x => !comuni.includes(x) && (!/\bP[1-4]\b/.test(x.testa) || new RegExp(`\\b${p}\\b`).test(x.testa))).forEach(x => {
      const righe = x.righe.map(r => parteDi(r, p)).filter(Boolean);
      const st = setPer(nomeIn(x.testa));
      if (st) righe.forEach(r => metti(st, r));   // titolo = un Pokémon: le righe sono sue
      else {
        const soloPosizione = /^P[1-4]\b[\s,·—-]*$/.test(x.testa.trim());
        const sue = righe.filter(r => { const s2 = setPer(nomeIn(r)); if (s2) metti(s2, r); return !s2; });
        if (sue.length) resto.push([x, [...(soloPosizione ? [] : ['## ' + x.testa]), ...sue]]);
      }
    });
    const html = {};
    Object.entries(perSet).forEach(([k, righe]) => { const r = righe.filter(Boolean); if (r.length) html[k] = [...new Set(r)]; });
    return { perSet: html, resto: resto.length ? `<div class="build"><p class="build-titolo">${scrittaEd('raid.altre')}</p>${resto.map(([x, righe]) => MOD ? `<div class="ed-blocco"${trattoEd(x)}>${righeInfo(righe)}</div>` : righeInfo(righe)).join('')}</div>` : '' };
  };
  let h = sezione('luogo') + sezione('avversari') + sezione('crediti');
  if (intro.length) h += `<div class="nota-build"><b>${scrittaEd('raid.build')}</b> ${mod(R, ['info', gruppi.build[0][1], 'righe'], 'righe', intro.map(r => markup(r)).join(' '), { tratto: [0, introFino] })}</div>`;
  POS.forEach(p => { const b = buildDi(p); h += pannelloPaste(`raid_${sid}_${p}`, null, scrittaEd('raid.paste', { posto: scritta(posto(p)) }), b.resto, b.perSet); });
  if (comuni.length) {
    const uno = comuni.length === 1, testo = (x, conTesta) => { const righe = righeInfo(conTesta ? ['## ' + x.testa, ...x.righe] : x.righe); return MOD ? `<div class="ed-blocco"${trattoEd(x)}>${righe || '＋ testo'}</div>` : righe; };
    h += Pezzi.pannello({ titolo: uno ? mod(R, ['info', comuni[0].i, 'righe'], 'righe', esc(L(comuni[0].testa)), { tratto: comuni[0].tratto }) : scrittaEd('raid.noteBuild'), contenuto: comuni.map(x => testo(x, !uno)).join(''), aperto: MOD });
  }
  h += sezione('checklist');
  h += gruppi.altro.map(([s, i]) => i == null || s.tabella ? sezioneInfo(s, R, i) : pannello(mod(R, ['info', i, 'titolo'], 'riga', esc(L(s.titolo))), [[s, i]])).join('');
  if (MOD) h += piu(R, ['info'], 'Sezione informativa', 'info');
  return h;
}
