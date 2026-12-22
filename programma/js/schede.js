/* Schede informative: Pokepaste, sezioni di testo, tabella delle mosse, sezioni dei raid */
'use strict';

/* pannello con i Pokepaste ricreati dentro l'app: una scheda per Pokémon.
   titolo: html del titolo · extra: html in fondo · extraSet: { specie: html } aggiunto alla scheda di quel Pokémon */
function pannelloPaste(chiave, url, titolo = 'Pokepaste del team', extra = '', extraSet = {}) {
  const testo = testoPaste(chiave);
  const modifica = MOD ? `<button type="button" class="bottone ed-apri"${ed('paste.json', [chiave], 'paste')}>✎ Modifica il Pokepaste</button>` : '';
  if (!testo) return MOD || extra ? Pezzi.pannello({ titolo, aperto: MOD, contenuto: extra + (modifica ? `<div class="paste-azioni">${modifica}</div>` : '') }) : '';
  const col = colAttivo;
  const schede = leggiPaste(testo).map(s => {
    const righe = s.righe.map(r => { const [a, ...b] = r.split(':'); return b.length ? `<div class="riga-set">${esc(a)}: <span>${esc(b.join(':').trim())}</span></div>` : `<div class="riga-set"><span>${esc(r)}</span></div>`; }).join('');
    const c = colore(col, s.specie);
    return `<div class="set"><div class="set-testa">${imgSprite(s.specie, 'pk')}<div><b${c ? ` style="color:${c}"` : ''}>${esc(s.nome)}</b>
      <span class="str">${esc(NOMI_TIPO[tipoDi(s.specie)] || '')}${s.strumento ? ', ' + esc(s.strumento) : ''}</span></div></div>${righe}
      ${s.mosse.length ? `<ul>${s.mosse.map(m => `<li>${colora(m, col, col && col.specie.has(s.specie) ? s.specie : null)}</li>`).join('')}</ul>` : ''}${extraSet[slug(s.specie)] || ''}</div>`;
  }).join('');
  return Pezzi.pannello({ titolo, aperto: MOD, contenuto: `<div class="paste">${schede}</div>${extra}
    <div class="paste-azioni"><button type="button" class="bottone" data-copia="${esc(chiave)}">Copia il testo</button>${modifica}
    ${url ? `<a class="chip" href="${esc(url)}" target="_blank" rel="noopener">originale su pokepast.es</a>` : ''}</div>` });
}

/* riga di build accanto alla scheda del Pokepaste: via il nome del Pokémon, lo strumento e l'abilità già scritti nella scheda */
function compatta(riga, st) {
  const abilita = st.righe.map(r => r.split(':')).filter(([k]) => /^(abilit|ability)/i.test(k.trim())).map(([, v]) => slug(v));
  const natura = st.righe.map(r => r.split(':')).filter(([k]) => /^(natura|nature)/i.test(k.trim())).map(([, v]) => slug(v));
  const out = [];
  let sostituibile = false;
  riga.split(/\s+·\s+/).forEach((seg, i) => {
    let s = seg.trim();
    if (/✧/.test(s)) { sostituibile = true; s = s.replace(/✧/g, '').trim(); }
    if (i === 0) {
      const m = s.match(/^(.*?)\s*@\s*(.+)$/);
      if (m) { if (slug(L(m[2])) !== slug(L(st.strumento))) out.push('@ ' + m[2]); return; }
      if ([slug(st.specie), slug(st.nome)].includes(slug(s.replace(/\(.*?\)/g, '')))) { const extra = s.match(/\((.*?)\)/); if (extra) out.push(extra[1]); return; }
    }
    if (!s || abilita.includes(slug(s)) || natura.includes(slug(s)) || slug(s) === slug(st.strumento)) return;
    out.push(s);
  });
  if (sostituibile) out.unshift('✧ sostituibile');
  return out.join(' · ');
}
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
function tabellaTurni(t) {
  const cella = (testo, team, pos) => {
    if (!testo || testo === '—') return `<td class="tt-poke" data-pos="${esc(pos)}"></td><td class="tt-mossa tt-vuota">—</td>`;
    const i = testo.indexOf(' — ');
    const sinistra = i < 0 ? testo : testo.slice(0, i);
    // il Pokémon è il nome del team con cui comincia la cella (o il primo nome, se il team non c'è)
    const poke = team.find(p => sinistra.startsWith(p)) || (sinistra.match(/^[A-Z][\w.'-]+(?: [A-Z][\w.'-]+)?/) || [''])[0];
    const nota = sinistra.slice(poke.length).trim();
    let mossa;
    if (i < 0) mossa = markup(testo.slice(poke.length).trim() || testo);
    else { const html = markup(testo), j = html.indexOf(' — '); mossa = j < 0 ? html : html.slice(j + 3); }
    const sprite = poke ? imgSprite(poke, 'tt-sprite', ` title="${esc(L(poke))}"`) : '';
    return `<td class="tt-poke" data-pos="${esc(pos)}">${sprite}</td><td class="tt-mossa">${mossa}${i >= 0 && nota ? `<small>${markup(nota)}</small>` : ''}</td>`;
  };
  return `<div class="scroll-x tt-scorri"><table class="tabella-mosse"><thead><tr><th>Turno</th>${t.pos.map(p => `<th colspan="2">${esc(p)}</th>`).join('')}<th>PS boss</th></tr></thead>
    <tbody>${t.righe.map((r, k) => `<tr><th scope="row">T${esc(String(r.n))}</th>${r.mosse.map((m, q) => cella(m, t.team[q] || [], t.pos[q])).join('')}<td class="tt-ps">${k === 0 ? imgSprite(t.boss, 'tt-sprite', ` title="${esc(L(t.boss))}"`) : ''}${esc(r.hp)}</td></tr>`).join('')}</tbody></table></div>`;
}
function sezioneInfo(s, D, i) {
  let corpo = '';
  if (s.turni) corpo += tabellaTurni(s.turni);
  if (s.tabella) {
    corpo += `<div class="scroll-x"><table class="tabella-turni"><tr>${s.tabella.intestazione.map(c => `<th>${esc(c)}</th>`).join('')}</tr>
      ${s.tabella.righe.map(r => `<tr>${r.map(c => `<td>${markup(c)}</td>`).join('')}</tr>`).join('')}</table></div>`;
  }
  const righe = righeInfo(s.righe);
  const modificabile = D && i != null;
  if (modificabile && MOD) corpo += `<div class="ed-blocco"${ed(D, ['info', i, 'righe'], 'righe')}>${righe || '<span class="ed-vuoto">＋ testo</span>'}</div>`;
  else corpo += righe;
  return Pezzi.pannello({ titolo: `<span${modificabile ? ed(D, ['info', i, 'titolo'], 'riga') : ''}>${esc(L(s.titolo))}</span>${modificabile ? az(D, ['info', i], 'su giu del') : ''}`, contenuto: corpo, aperto: MOD });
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
    if (s.tabella || s.turni) return gruppi.altro.push([s, null]);   // tabella dei turni: generata, non si modifica qui
    if (/^build/i.test(s.titolo || '')) return gruppi.build.push([s, i]);
    const cat = SEZIONI_RAID.find(x => x[2].test(s.titolo || ''));
    gruppi[cat ? cat[0] : 'altro'].push([s, i]);
  });
  const blocco = ([s, i], conTitolo) => (conTitolo ? `<p class="riga-titolo">${markup(s.titolo)}</p>` : '')
    + (MOD && i != null ? `<div class="ed-blocco"${ed(R, ['info', i, 'righe'], 'righe')}>${righeInfo(s.righe) || '<span class="ed-vuoto">＋ testo</span>'}</div>` : righeInfo(s.righe));
  const pannello = (titolo, voci) => voci.length ? Pezzi.pannello({ titolo: esc(L(titolo)), contenuto: voci.map(v => blocco(v, voci.length > 1)).join(''), aperto: MOD }) : '';
  // build: l'introduzione comune una volta sola; i pezzi «## …» con P1…P4 nel titolo vanno a quelle posizioni (quelli senza, a tutte)
  // e ogni riga finisce sotto la scheda del suo Pokémon, senza ripetere quello che il Pokepaste dice già
  const intro = [], pezzi = [];
  gruppi.build.forEach(([s, i]) => {
    let cur = null;
    (s.righe || []).forEach(r => {
      if (r.startsWith('## ')) pezzi.push(cur = { testa: r.slice(3), righe: [], i });
      else if (cur) cur.righe.push(r); else intro.push(r);
    });
  });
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
    const metti = (st, r) => (perSet[slug(st.specie)] = perSet[slug(st.specie)] || []).push(compatta(r, st));
    pezzi.filter(x => !comuni.includes(x) && (!/\bP[1-4]\b/.test(x.testa) || new RegExp(`\\b${p}\\b`).test(x.testa))).forEach(x => {
      const righe = x.righe.map(r => parteDi(r, p)).filter(Boolean);
      const st = setPer(nomeIn(x.testa));
      if (st) righe.forEach(r => metti(st, r));   // titolo = un Pokémon: le righe sono sue
      else {
        const soloPosizione = /^P[1-4]\b[\s,·—-]*$/.test(x.testa.trim());
        const sue = righe.filter(r => { const s2 = setPer(nomeIn(r)); if (s2) metti(s2, r); return !s2; });
        if (sue.length) resto.push(...(soloPosizione ? [] : ['## ' + x.testa]), ...sue);
      }
    });
    const html = {};
    Object.entries(perSet).forEach(([k, righe]) => { const r = righe.filter(Boolean); if (r.length) html[k] = `<div class="build-set">${r.map(x => `<p>${markup(x)}</p>`).join('')}</div>`; });
    return { perSet: html, resto: resto.length ? `<div class="build"${ed(R, ['info', pezzi[0] ? pezzi[0].i : 0, 'righe'], 'righe')}><p class="build-titolo">Altre indicazioni</p>${righeInfo(resto)}</div>` : '' };
  };
  let h = pannello('Luogo e requisiti', gruppi.luogo) + pannello('Avversari e meccaniche', gruppi.avversari) + pannello('Crediti', gruppi.crediti);
  if (intro.length) h += `<div class="nota-build"${gruppi.build[0] ? ed(R, ['info', gruppi.build[0][1], 'righe'], 'righe') : ''}><b>Build</b> ${intro.map(r => markup(r)).join(' ')}</div>`;
  POS.forEach(p => { const b = buildDi(p); h += pannelloPaste(`raid_${sid}_${p}`, null, 'Pokepaste ' + p, b.resto, b.perSet); });
  if (comuni.length) h += pannello(comuni.length === 1 ? comuni[0].testa : 'Note sulle build', comuni.map(x => [{ titolo: x.testa, righe: x.righe }, null]));
  h += pannello('Checklist', gruppi.checklist);
  h += gruppi.altro.map(([s, i]) => i == null ? sezioneInfo({ ...s, aperto: false }) : pannello(s.titolo, [[s, i]])).join('');
  if (MOD) h += piu(R, ['info'], 'Sezione informativa', 'info');
  return h;
}
