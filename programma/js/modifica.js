/* willowisp app — modalità modifica (solo admin) e pubblicazione delle guide su GitHub.
   Un admin è chi ha i permessi di scrittura sul repository delle guide: lo decide GitHub, non l'app. */
'use strict';
(function () {
  const A = WISP.app;
  const { Dati, CONFIG, esc, slug, markup, imgSprite, imgRitratto, avviso } = A, inglese = () => A.inglese();
  const $ = s => document.querySelector(s);
  const admin = { token: null, utente: null, scrive: false, locale: false };

  /* ---------- percorsi dentro i documenti ---------- */
  const prendi = (o, p) => p.reduce((x, k) => (x == null ? x : x[k]), o);
  function metti(o, p, v) {
    let x = o;
    for (let i = 0; i < p.length - 1; i++) {
      if (x[p[i]] == null) x[p[i]] = typeof p[i + 1] === 'number' ? [] : {};
      x = x[p[i]];
    }
    x[p[p.length - 1]] = v;
  }
  const nuovoId = pre => pre + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const valore = c => prendi(Dati.corrente(c.doc), c.path);
  /* scrive il valore di un campo. base: da dove partire se nessuno l'ha mai scritto (un elenco di partenza); insieme: un altro valore da scrivere con questo */
  function scrivi(o, c, v) {
    const padre = c.path.slice(0, -1);
    if (c.base && padre.length && prendi(o, padre) == null) metti(o, padre, Array.isArray(c.base) ? [...c.base] : {});
    metti(o, c.path, v);
    if (c.insieme) metti(o, ...c.insieme);
  }
  const togli = (o, c) => { const p = prendi(o, c.path.slice(0, -1)); if (p) delete p[c.path[c.path.length - 1]]; };

  /* ---------- un passo indietro: come erano le modifiche prima di ogni tocco (vale finché l'app resta aperta) ---------- */
  const passati = [];
  async function conMemoria(fa) {
    const prima = JSON.stringify(Dati.bozza);
    try { await fa(); } finally { if (JSON.stringify(Dati.bozza) !== prima) { passati.push(prima); if (passati.length > 30) passati.shift(); aggiornaBarra(); } }
  }
  async function indietroDiUno() {
    Dati.bozza = JSON.parse(passati.pop()); Dati.salvaBozza();
    await A.preparaDati(); A.instrada(true); aggiornaBarra();
  }

  /* dopo ogni modifica: riassunti del catalogo, cache, ridisegno */
  function dopo(doc) {
    const m = doc.match(/^guide\/(.+)\.json$/);
    if (m) {
      const g = Dati.corrente(doc), cat = Dati.corrente('catalogo.json');
      ['elite4', 'palestre'].forEach(k => (cat[k] || []).forEach((t, ti) => (t.guide || []).forEach((v, vi) => {
        if (v.guida !== m[1] || !g.groups) return;
        const gruppi = g.groups.map(x => ({ nome: x.name, ritratto: x.portrait || '' }));
        if (JSON.stringify(gruppi) !== JSON.stringify(v.gruppi)) Dati.modifica('catalogo.json', c => { c[k][ti].guide[vi].gruppi = gruppi; });
      })));
    }
    const o = Dati.corrente(doc);
    if (o && typeof o === 'object') A.espansi.delete(o);
    A.ridisegna();
    aggiornaBarra();
  }
  const cambia = (doc, fn) => { Dati.modifica(doc, fn); dopo(doc); };

  /* ---------- finestrelle ---------- */
  function finestra({ titolo, html = '', bottoni = [{ t: 'Chiudi', v: null }], larga = false, dopoApertura }) {
    return new Promise(fine => {
      const f = document.createElement('div');
      f.className = 'finestrella-sfondo';
      f.innerHTML = `<div class="finestrella${larga ? ' larga' : ''}" role="dialog"><div class="fs-testa"><b>${esc(titolo)}</b><button type="button" class="ed-b" data-v="__x" title="Chiudi">✕</button></div>
        <div class="fs-corpo">${html}</div><div class="fs-piede">${bottoni.map((b, i) => `<button type="button" class="bottone${b.primario ? ' primario' : ''}" data-i="${i}">${esc(b.t)}</button>`).join('')}</div></div>`;
      const chiudi = v => { f.remove(); document.removeEventListener('keydown', tasti, true); fine(v); };
      const tasti = e => { if (e.key === 'Escape') { e.stopPropagation(); chiudi(null); } };
      f.addEventListener('mousedown', e => { if (e.target === f) chiudi(null); });
      f.addEventListener('click', e => {
        const b = e.target.closest('[data-i], [data-v]');
        if (!b) return;
        if (b.dataset.v === '__x') return chiudi(null);
        if (b.dataset.i != null) { const bt = bottoni[+b.dataset.i]; chiudi(typeof bt.v === 'function' ? bt.v(f) : bt.v); }
      });
      document.addEventListener('keydown', tasti, true);
      document.body.appendChild(f);
      if (dopoApertura) dopoApertura(f, chiudi);
      const primo = f.querySelector('input, textarea, select');
      if (primo) setTimeout(() => primo.focus(), 30);
    });
  }
  const conferma = (titolo, testo, si = 'Elimina') => finestra({ titolo, html: `<p>${esc(testo)}</p>`, bottoni: [{ t: 'Annulla', v: false }, { t: si, v: true, primario: true }] });

  /* ---------- scelte di immagini ---------- */
  const SPRITE = () => WISP.elencoSprite || [];
  const RITRATTI = () => WISP.elencoRitratti || [];
  function scegliImmagine(tipo, attuale) {
    const elenco = tipo === 'ritratto' ? RITRATTI() : SPRITE();
    const img = n => tipo === 'ritratto' ? imgRitratto(n, 'ritratto') : imgSprite(n, 'sprite');
    const griglia = q => {
      const s = slug(q);
      return elenco.filter(n => !s || slug(n).includes(s)).slice(0, 150)
        .map(n => `<button type="button" class="ed-img${slug(n) === slug(attuale) ? ' scelta' : ''}" data-n="${esc(n)}" title="${esc(n)}">${img(n)}<span>${esc(n)}</span></button>`).join('') || '<p class="vuoto">Nessuna immagine con questo nome.</p>';
    };
    return finestra({
      titolo: tipo === 'ritratto' ? 'Scegli il ritratto' : 'Scegli lo sprite', larga: true,
      html: `<input class="cerca" type="search" placeholder="Cerca per nome (es. heatran, cynthia)…" value=""><p class="ed-aiuto">Puoi anche scrivere un nome e premere Invio. ${tipo === 'ritratto' ? 'I ritratti sono in img/trainers.' : 'Gli sprite sono in img/sprites (nome in inglese, es. «rotomheat»).'}</p><div class="ed-galleria">${griglia('')}</div>`,
      bottoni: [{ t: 'Nessuna immagine', v: '' }, { t: 'Annulla', v: null }],
      dopoApertura(f, chiudi) {
        const q = f.querySelector('.cerca'), g = f.querySelector('.ed-galleria');
        q.addEventListener('input', () => { g.innerHTML = griglia(q.value); });
        q.addEventListener('keydown', e => { if (e.key === 'Enter' && q.value.trim()) chiudi(q.value.trim()); });
        g.addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b) chiudi(b.dataset.n); });
      }
    });
  }

  /* ---------- editor di testo con barra: grassetto, colori, dimensioni ---------- */
  const COLORI = [['#e4eef9', 'Bianco'], ['#c0aec4', 'Cenere'], ['#c9a6d6', 'Ametista'], ['#e8cd72', 'Oro'], ['#f0a070', 'Brace'], ['#e58a7c', 'Ruggine'],
    ['#97cf95', 'Verde'], ['#8fbdea', 'Blu'], ['#9fd9df', 'Ghiaccio'], ['#ec9dbb', 'Rosa'], ['#cbb58c', 'Sabbia']];
  function barraTesto() {
    return `<div class="ed-strumenti">
      <button type="button" class="ed-t" data-avvolgi="**|**" title="Grassetto"><b>B</b></button>
      <button type="button" class="ed-t" data-avvolgi="{grande:|}" title="Testo grande">A<small>+</small></button>
      <button type="button" class="ed-t" data-avvolgi="{piccolo:|}" title="Testo piccolo">a<small>−</small></button>
      <span class="ed-sep"></span>
      ${COLORI.map(([c, n]) => `<button type="button" class="ed-colore" style="background:${c}" data-avvolgi="{colore ${c}:|}" title="${n}"></button>`).join('')}
      <label class="ed-colore libero" title="Altro colore"><input type="color" value="#c9a6d6"></label>
      <span class="ed-sep"></span>
      <button type="button" class="ed-t" data-mossa title="Mossa con lo sprite del Pokémon">{@}</button>
    </div>`;
  }
  function collegaBarra(f) {
    const ta = f.querySelector('textarea.ed-testo');
    if (!ta) return;
    const anteprima = f.querySelector('.ed-anteprima');
    const aggiorna = () => { if (anteprima) anteprima.innerHTML = ta.value.split('\n').map(r => markup(r)).join('<br>') || '<span class="ed-vuoto">anteprima</span>'; };
    const avvolgi = (pre, post) => {
      const a = ta.selectionStart, b = ta.selectionEnd, sel = ta.value.slice(a, b) || 'testo';
      ta.setRangeText(pre + sel + post, a, b, 'select');
      ta.setSelectionRange(a + pre.length, a + pre.length + sel.length);
      ta.focus(); aggiorna();
    };
    f.querySelectorAll('[data-avvolgi]').forEach(b => b.addEventListener('click', () => { const [p, q] = b.dataset.avvolgi.split('|'); avvolgi(p, q); }));
    const libero = f.querySelector('.ed-colore.libero input');
    if (libero) libero.addEventListener('change', () => avvolgi(`{colore ${libero.value}:`, '}'));
    const mossa = f.querySelector('[data-mossa]');
    if (mossa) mossa.addEventListener('click', async () => {
      const poke = await scegliImmagine('sprite', '');
      if (poke) avvolgi(`{@${poke}:`, '}');
    });
    ta.addEventListener('input', aggiorna);
    aggiorna();
  }
  const AIUTO_TESTO = '<p class="ed-aiuto">Seleziona un pezzo di testo e premi un pulsante. Le mosse e il Pokémon che le usa si colorano da soli (anche in doppio: «Turno 1: MOSSA1 + MOSSA2» = prima mossa al primo Pokémon in campo). Un colore scelto qui vale sempre.</p>';

  const TIPI_PASSO = { action: 'Azione', mio: 'La tua mossa (evidenziata)', setup: 'Preparazione', note: 'Nota', warning: 'Attenzione', fly: 'Volo verso una città' };

  /* ---------- apertura dell'editor di un campo ---------- */
  async function apri(c) {
    let v = valore(c);
    if (v == null && c.base) v = c.base[c.path[c.path.length - 1]];
    if (c.tipo === 'sprite' || c.tipo === 'ritratto') {
      const n = await scegliImmagine(c.tipo, v);
      if (n != null) cambia(c.doc, o => scrivi(o, c, n));
      return;
    }
    if (c.tipo === 'squadra') return apriSquadra(c, v || []);
    if (c.tipo === 'paste') return apriPaste(c, v);
    if (c.tipo === 'set' || (c.tipo === 'setriga' && inglese())) return apriSet(c, v);
    if (c.tipo === 'setriga') return apriRigaSet(c, v);
    if (c.tipo === 'scritta') return apriScritta(c);
    if (c.tipo === 'regione') {
      const r = await finestra({ titolo: 'Regione', html: `<select class="ed-campo">${Object.entries(A.REGIONI).map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${n}</option>`).join('')}</select>`,
        bottoni: [{ t: 'Annulla', v: null }, { t: 'Salva', primario: true, v: f => f.querySelector('select').value }] });
      if (r) cambia(c.doc, o => metti(o, c.path, r));
      return;
    }
    if (c.tipo === 'numero') {
      const r = await finestra({ titolo: 'Stelle', html: `<input class="ed-campo" type="number" min="0" max="10" value="${+v || 0}">`,
        bottoni: [{ t: 'Annulla', v: null }, { t: 'Salva', primario: true, v: f => f.querySelector('input').value }] });
      if (r != null) cambia(c.doc, o => metti(o, c.path, +r));
      return;
    }
    if (c.tipo === 'righe') {
      // tratto: solo una parte delle righe della sezione; base: righe ricavate dal documento, finché nessuno le scrive a mano
      const tutte = v || [], [da, a] = c.tratto || [0, tutte.length], scritte = valore(c) != null;
      v = tutte.slice(da, a);
      const r = await finestra({ titolo: c.titolo || 'Testo della sezione', larga: true,
        html: barraTesto() + `<textarea class="ed-campo ed-testo" rows="10">${esc((v || []).join('\n'))}</textarea>
          <p class="ed-aiuto">Un paragrafo per riga. Una riga che inizia con «## » diventa un sottotitolo; un link (https://…) diventa un pulsante.${c.base ? ' Lascia vuoto per non mostrare niente.' : ''}</p><div class="ed-anteprima"></div>`,
        bottoni: [...(c.base && scritte ? [{ t: 'Come all\'inizio', v: ORIGINALE }] : []), { t: 'Annulla', v: null }, { t: 'Salva', primario: true, v: f => f.querySelector('textarea').value }], dopoApertura: collegaBarra });
      if (r === ORIGINALE) return cambia(c.doc, o => togli(o, c));
      if (r == null) return;
      const nuove = r.split('\n').map(x => x.trimEnd()).filter(Boolean);
      if (nuove.join('\n') === v.join('\n')) return;
      cambia(c.doc, o => scrivi(o, c, c.tratto ? [...tutte.slice(0, da), ...nuove, ...tutte.slice(a)] : nuove));
      return;
    }
    if (c.tipo === 'tabella') {
      const s = v || {}, t = s.table || { title: '', rows: [] };
      const r = await finestra({ titolo: 'Tabella', larga: true,
        html: `<label class="ed-etichetta">Titolo</label><input class="ed-campo" value="${esc(t.title || '')}">
          <label class="ed-etichetta">Righe: «mossa = bersaglio, bersaglio»</label><textarea class="ed-campo" rows="8">${esc(t.rows.map(x => `${x.move} = ${(x.targets || []).join(', ')}`).join('\n'))}</textarea>`,
        bottoni: [{ t: 'Annulla', v: null }, { t: 'Salva', primario: true, v: f => [f.querySelector('input').value, f.querySelector('textarea').value] }] });
      if (r) cambia(c.doc, o => { const p = prendi(o, c.path); p.table = { title: r[0], rows: r[1].split('\n').filter(x => x.trim()).map(x => { const [m, ...b] = x.split('='); return { move: m.trim(), targets: b.join('=').split(',').map(y => y.trim()).filter(Boolean) }; }) }; });
      return;
    }
    if (c.tipo === 'passo') {
      const s = v || {};
      const citta = s.kind === 'fly';
      const r = await finestra({ titolo: 'Passo della guida', larga: true,
        html: `<label class="ed-etichetta">Tipo</label><select class="ed-campo ed-kind">${Object.entries(TIPI_PASSO).map(([k, n]) => `<option value="${k}"${k === s.kind ? ' selected' : ''}>${n}</option>`).join('')}</select>
          ${barraTesto()}<textarea class="ed-campo ed-testo" rows="5">${esc(s.text || '')}</textarea>${AIUTO_TESTO}
          <label class="ed-etichetta">Testo nascosto, si apre con un clic (facoltativo)</label><textarea class="ed-campo ed-tip" rows="3">${esc(s.tooltip || '')}</textarea>
          <div class="ed-volo"${citta ? '' : ' hidden'}><label class="ed-etichetta">Città di destinazione (nome inglese, es. Lavaridge)</label><input class="ed-campo ed-flyto" value="${esc(s.flyTo || '')}"></div>
          <div class="ed-anteprima"></div>`,
        bottoni: [{ t: 'Annulla', v: null }, { t: 'Salva', primario: true, v: f => ({ kind: f.querySelector('.ed-kind').value, text: f.querySelector('.ed-testo').value, tooltip: f.querySelector('.ed-tip').value, flyTo: f.querySelector('.ed-flyto').value }) }],
        dopoApertura(f) { collegaBarra(f); const k = f.querySelector('.ed-kind'); k.addEventListener('change', () => { f.querySelector('.ed-volo').hidden = k.value !== 'fly'; }); } });
      if (r) cambia(c.doc, o => {
        const p = prendi(o, c.path);
        p.kind = r.kind; p.text = r.text;
        if (r.tooltip.trim()) p.tooltip = r.tooltip; else delete p.tooltip;
        if (r.kind === 'fly') p.flyTo = r.flyTo.trim(); else delete p.flyTo;
      });
      return;
    }
    // testo semplice ('riga') o con colori ('testo')
    const lungo = c.tipo === 'testo', turno = c.path[c.path.length - 2] === 'mosse';   // turno: la mossa di un giocatore in un raid
    let r = await finestra({ titolo: lungo ? 'Modifica il testo' : 'Modifica', larga: lungo,
      html: lungo ? `${barraTesto()}<textarea class="ed-campo ed-testo" rows="5">${esc(v ?? '')}</textarea>${turno ? '<p class="ed-aiuto">Scrivi così: <b>Kingdra — Surf</b>. Vuoto o «—» = niente da fare.</p>' : ''}${AIUTO_TESTO}<div class="ed-anteprima"></div>`
        : `<input class="ed-campo" value="${esc(v ?? '')}">`,
      bottoni: [{ t: 'Annulla', v: null }, { t: 'Salva', primario: true, v: f => f.querySelector('.ed-campo').value }],
      dopoApertura(f, chiudi) {
        collegaBarra(f);
        const i = f.querySelector('input.ed-campo');
        if (i) { i.select(); i.addEventListener('keydown', e => { if (e.key === 'Enter') chiudi(i.value); }); }
      } });
    if (r == null) return;
    if (r === String(v ?? '')) return;   // non è cambiato niente
    // un'azione o una nota di un raid lasciata vuota: si toglie
    if (!r.trim() && c.doc.startsWith('raid/') && Array.isArray(prendi(Dati.corrente(c.doc), c.path.slice(0, -1)))) return cambia(c.doc, o => prendi(o, c.path.slice(0, -1)).splice(c.path[c.path.length - 1], 1));
    // «Kingdra: Surf» o «Kingdra - Surf» → «Kingdra — Surf», la forma che l'app sa leggere
    const nome = turno && !r.includes(' — ') && r.match(/^([^:()]+?)( \([^)]*\))?\s*(?::| -)\s+/);
    if (nome && (WISP.tipi || {})[A.fileSprite(nome[1])]) r = `${nome[1]}${nome[2] || ''} — ${r.slice(nome[0].length)}`;
    cambia(c.doc, o => scrivi(o, c, typeof v === 'number' && r.trim() !== '' && !isNaN(+r) ? +r : r));
  }

  /* ---------- le scritte fisse dell'app («Prossima palestra», «Indietro»…): stanno in SCRITTE (catalogo.js), quelle cambiate in «testi» del catalogo ---------- */
  const ORIGINALE = '\u0000originale';
  const pezziFissi = t => (String(t).match(/\{\w+\}/g) || []).join(' ');
  async function apriScritta(c) {
    const k = c.path[c.path.length - 1], base = A.SCRITTE[k], v = valore(c), fissi = pezziFissi(base);
    const r = await finestra({ titolo: 'Scritta dell\'app', html: `<input class="ed-campo" value="${esc(v ?? base)}"><p class="ed-aiuto">Cambia in tutte le pagine in cui compare.${fissi ? ` Lascia ${esc(fissi)}: lo riempie l'app.` : ''}</p>`,
      bottoni: [...(v != null && v !== base ? [{ t: `Torna a «${base}»`, v: ORIGINALE }] : []), { t: 'Annulla', v: null }, { t: 'Salva', primario: true, v: f => f.querySelector('input').value }],
      dopoApertura(f, chiudi) { const i = f.querySelector('input'); i.select(); i.addEventListener('keydown', e => { if (e.key === 'Enter') chiudi(i.value); }); } });
    if (r == null || r === (v ?? base)) return;
    cambia(c.doc, o => r === ORIGINALE || r === base ? togli(o, c) : scrivi(o, c, r.trim()));
  }
  /* tutte insieme, con la ricerca: ci sono anche quelle che si vedono solo durante una lotta o col cursore sopra */
  async function tutteLeScritte() {
    const voci = Object.entries(A.SCRITTE), CC = 'catalogo.json', testi = () => (Dati.corrente(CC) || {}).testi || {};
    const r = await finestra({ titolo: 'Tutte le scritte dell\'app', larga: true,
      html: `<input class="cerca" type="search" placeholder="Cerca una scritta…"><p class="ed-aiuto">Pulsanti, titoli e parole che non stanno dentro una guida. In grigio com'era all'inizio. I pezzi fra graffe li riempie l'app: lasciali.</p>
        <div class="ed-scritte">${voci.map(([k, b]) => `<label data-s="${slug(b + ' ' + (testi()[k] || ''))}"><span>${esc(b)}</span><input data-k="${k}" value="${esc(testi()[k] ?? b)}"></label>`).join('')}</div>`,
      bottoni: [{ t: 'Annulla', v: null }, { t: 'Salva', primario: true, v: f => [...f.querySelectorAll('[data-k]')].map(i => [i.dataset.k, i.value.trim()]) }],
      dopoApertura(f) { const q = f.querySelector('.cerca'); q.addEventListener('input', () => f.querySelectorAll('[data-s]').forEach(l => { l.hidden = !l.dataset.s.includes(slug(q.value)); })); } });
    if (!r) return;
    const nuove = Object.fromEntries(r.filter(([k, v]) => v !== A.SCRITTE[k]));
    if (JSON.stringify(nuove) !== JSON.stringify(testi())) cambia(CC, o => { const altri = Object.entries(o.testi || {}).filter(([k]) => !(k in A.SCRITTE)); o.testi = { ...Object.fromEntries(altri), ...nuove }; });
  }

  async function apriSquadra(c, lista) {
    lista = [...lista];
    const disegna = f => {
      f.querySelector('.ed-squadra').innerHTML = lista.map((n, i) => `<span class="ed-chip">${imgSprite(n, '')}${esc(n)}<button type="button" data-tolgo="${i}" title="Togli">✕</button></span>`).join('') || '<span class="ed-vuoto">Nessun Pokémon</span>';
    };
    const r = await finestra({ titolo: 'Pokémon del team', larga: true,
      html: `<div class="ed-squadra"></div><button type="button" class="ed-piu" data-aggiungo>＋ Aggiungi un Pokémon</button><p class="ed-aiuto">L'ordine è quello in cui appaiono. I colori nelle guide seguono il tipo di questi Pokémon.</p>`,
      bottoni: [{ t: 'Annulla', v: null }, { t: 'Salva', primario: true, v: () => lista }],
      dopoApertura(f) {
        disegna(f);
        f.addEventListener('click', async e => {
          const t = e.target.closest('[data-tolgo]');
          if (t) { lista.splice(+t.dataset.tolgo, 1); disegna(f); }
          if (e.target.closest('[data-aggiungo]')) {
            const n = await scegliImmagine('sprite', '');
            if (n) { lista.push(n.charAt(0).toUpperCase() + n.slice(1)); disegna(f); }
          }
        });
      } });
    if (r) cambia(c.doc, o => metti(o, c.path, r));
  }

  /* ---------- un solo Pokémon (o una sola riga) del Pokepaste ----------
     blocchi: quali pezzi del testo sono (più di uno se la scheda dice «×2»). La versione inglese segue da sola: le righe rimaste uguali tengono la loro */
  const pezzi = t => String(t || '').split(/\n\s*\n/), righeDi = b => String(b || '').split('\n').map(x => x.trim()).filter(Boolean);
  function scriviSet(c, nuove, en) {
    cambia(c.doc, o => {
      const p = o[c.path[0]], it = pezzi(p.it), ing = p.en ? pezzi(p.en) : null, pari = ing && ing.length === it.length;
      c.blocchi.forEach(b => {
        const prima = righeDi(it[b]), sue = pari ? righeDi(ing[b]) : [], ugualiEn = sue.length === prima.length;
        it[b] = nuove.join('\n');
        if (pari) ing[b] = (en || nuove.map(x => { const k = ugualiEn ? prima.indexOf(x) : -1; return k >= 0 ? sue[k] : A.inglesePaste(x); })).join('\n');
      });
      p.it = it.filter(x => x.trim()).join('\n\n');
      if (pari) p.en = ing.filter(x => x.trim()).join('\n\n');
      else if (ing) delete p.en;   // le due versioni non si corrispondono più: l'inglese si traduce da solo
    });
  }
  async function apriRigaSet(c, v) {
    const righe = righeDi(pezzi(v.it)[c.blocchi[0]]), nome = righe[0].split(' @ ')[0], mossa = righe[c.n].startsWith('-');
    const r = await finestra({ titolo: nome, html: `<input class="ed-campo" value="${esc(righe[c.n].replace(/^-\s*/, ''))}"><p class="ed-aiuto">Lascia vuoto per togliere la riga. Per aggiungerne una tocca il nome del Pokémon.</p>`,
      bottoni: [{ t: 'Annulla', v: null }, { t: 'Salva', primario: true, v: f => f.querySelector('input').value }],
      dopoApertura(f, chiudi) { const i = f.querySelector('input'); i.select(); i.addEventListener('keydown', e => { if (e.key === 'Enter') chiudi(i.value); }); } });
    if (r == null) return;
    const nuova = r.trim() && (mossa ? '- ' : '') + r.trim();
    if (nuova !== righe[c.n]) scriviSet(c, righe.map((x, i) => i === c.n ? nuova : x).filter(Boolean));
  }
  async function apriSet(c, v) {
    const b = c.blocchi[0], it = righeDi(pezzi(v.it)[b]), ing = v.en ? pezzi(v.en) : [], en = ing.length === pezzi(v.it).length ? righeDi(ing[b]) : [];
    const r = await finestra({ titolo: it[0].split(' @ ')[0], larga: true,
      html: `<label class="ed-etichetta">Come su pokepast.es: nome @ strumento, poi una riga per ogni cosa; le mosse cominciano con «- »</label><textarea class="ed-campo" rows="${Math.max(9, it.length + 1)}" spellcheck="false">${esc(it.join('\n'))}</textarea>
        ${en.length ? `<details class="ed-inglese"><summary>Versione inglese (se non la tocchi si aggiorna da sola)</summary><textarea class="ed-campo ed-en" rows="9" spellcheck="false">${esc(en.join('\n'))}</textarea></details>` : ''}
        <p class="ed-aiuto">Vuoto = il Pokémon viene tolto.</p>`,
      bottoni: [{ t: 'Annulla', v: null }, { t: 'Salva', primario: true, v: f => [f.querySelector('textarea').value, f.querySelector('.ed-en') ? f.querySelector('.ed-en').value : ''].map(righeDi) }] });
    if (!r) return;
    const [nuove, nuoveEn] = r, enCambiato = en.length && nuoveEn.join('\n') !== en.join('\n');
    if (!nuove.length && !await conferma('Togliere questo Pokémon?', 'Finché non pubblichi puoi sempre tornare indietro.', 'Togli')) return;
    if (nuove.join('\n') !== it.join('\n') || enCambiato) scriviSet(c, nuove, nuove.length && enCambiato ? nuoveEn : null);
  }

  async function apriPaste(c, v) {
    v = v || {};
    const r = await finestra({ titolo: 'Pokepaste', larga: true,
      html: `<label class="ed-etichetta">Testo del Pokepaste (in italiano), come su pokepast.es</label><textarea class="ed-campo" rows="14" spellcheck="false">${esc(v.it || '')}</textarea>
        <label class="ed-etichetta">Versione inglese (facoltativa: se vuota viene tradotta da sola)</label><textarea class="ed-campo ed-en" rows="5" spellcheck="false">${esc(v.en || '')}</textarea>`,
      bottoni: [{ t: 'Annulla', v: null }, { t: 'Salva', primario: true, v: f => ({ it: f.querySelector('textarea').value.trim(), en: f.querySelector('.ed-en').value.trim() }) }] });
    if (!r) return;
    cambia(c.doc, o => { if (r.it) { const { note } = o[c.path[0]] || {}; o[c.path[0]] = { it: r.it, ...(r.en ? { en: r.en } : {}), ...(note ? { note } : {}) }; } else delete o[c.path[0]]; });
  }

  /* ---------- scelta di un passaggio della guida (per collegare una scelta) ---------- */
  async function scegliNodo(doc, attuale) {
    const g = Dati.corrente(doc), nodi = Object.values(g.nodes || {});
    const testo = n => String(n.title || n.id).replace(/\{[^:}]*:([^}]*)\}/g, '$1').replace(/\*\*/g, '');
    const lista = q => nodi.filter(n => !q || slug(testo(n) + n.id).includes(slug(q))).slice(0, 80)
      .map(n => `<button type="button" class="ed-nodo${n.id === attuale ? ' scelta' : ''}" data-n="${esc(n.id)}"><b>${esc(testo(n))}</b><small>${esc(n.id)}</small></button>`).join('');
    return finestra({ titolo: 'A quale passaggio porta?', larga: true,
      html: `<input class="cerca" type="search" placeholder="Cerca un passaggio…"><div class="ed-nodi">${lista('')}</div>`,
      bottoni: [{ t: 'Annulla', v: null }, { t: '＋ Nuovo passaggio', v: '__nuovo', primario: true }],
      dopoApertura(f, chiudi) {
        const q = f.querySelector('.cerca'), l = f.querySelector('.ed-nodi');
        q.addEventListener('input', () => { l.innerHTML = lista(q.value); });
        l.addEventListener('click', e => { const b = e.target.closest('[data-n]'); if (b) chiudi(b.dataset.n); });
      } });
  }
  const creaNodo = (o, titolo = 'Nuovo passaggio') => { const id = nuovoId('n'); o.nodes = o.nodes || {}; o.nodes[id] = { id, title: titolo, steps: [{ kind: 'action', text: 'Cosa fare' }], branch: null }; return id; };

  /* ---------- nuove guide ---------- */
  const guidaVuota = (id, titolo, gruppi) => gruppi
    ? { id, title: titolo, groupPrompt: 'Scegli', groups: [], nodes: {} }
    : { id, title: titolo, homePrompt: 'Con cosa inizia l\'avversario?', entryPoints: [], nodes: {} };
  const raidVuoto = boss => ({ titolo: boss + ' — Nuova strategia', boss, lead: '', avviso: '',
    giocatori: { P1: { team: [], ruolo: '' }, P2: { team: [], ruolo: '' }, P3: { team: [], ruolo: '' }, P4: { team: [], ruolo: '' } },
    turni: [{ n: 1, hp: '', mosse: { P1: '', P2: '', P3: '', P4: '' }, note: [] }], fine: 'Ottimo lavoro!' });

  /* ---------- pulsanti: sposta, elimina, aggiungi, cambia tipo/destinazione ---------- */
  async function azione(c) {
    const p = c.path, padre = p.slice(0, -1), i = p[p.length - 1];
    if (c.az === 'su' || c.az === 'giu') {
      const j = c.az === 'su' ? i - 1 : i + 1;
      const arr = prendi(Dati.corrente(c.doc), padre);
      if (!Array.isArray(arr) || j < 0 || j >= arr.length) return;
      return cambia(c.doc, o => { const a = prendi(o, padre); [a[i], a[j]] = [a[j], a[i]]; });
    }
    if (c.az === 'del') {
      if (c.goto) return cambia(c.doc, o => { metti(o, p, null); });
      if (!await conferma('Eliminare?', c.guida || c.team || c.raid ? 'Verrà eliminata anche la guida collegata. Finché non pubblichi puoi annullare.' : 'Finché non pubblichi puoi sempre annullare.')) return;
      const v = valore(c);
      // guide collegate alle voci del catalogo
      const guide = [];
      if (c.guida) guide.push(`guide/${c.guida}.json`);
      if (c.team && v && v.guide) v.guide.forEach(x => guide.push(`guide/${x.guida}.json`));
      if (c.team && v && v.guida) guide.push(`guide/${v.guida}.json`);
      if (c.raid) guide.push(`raid/${c.raid}.json`);
      if (padre[0] === 'raid' && padre.length === 1 && v) v.strategie.forEach(s => guide.push(`raid/${s.id}.json`));
      guide.forEach(d => Dati.elimina(d));
      return cambia(c.doc, o => { prendi(o, padre).splice(i, 1); });
    }
    if (c.az === 'tipo') {
      const s = valore(c);
      const k = await finestra({ titolo: 'Tipo di passo', html: `<div class="ed-scelte">${Object.entries(TIPI_PASSO).map(([k, n]) => `<button type="button" class="bottone${k === s.kind ? ' primario' : ''}" data-k="${k}">${n}</button>`).join('')}</div>`,
        bottoni: [{ t: 'Annulla', v: null }], dopoApertura(f, chiudi) { f.addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) chiudi(b.dataset.k); }); } });
      if (k) cambia(c.doc, o => { prendi(o, p).kind = k; });
      return;
    }
    if (c.az === 'dest') {
      const att = valore(c) && valore(c).nodeId;
      const n = await scegliNodo(c.doc, att);
      if (!n) return;
      return cambia(c.doc, o => { const x = prendi(o, p); x.nodeId = n === '__nuovo' ? creaNodo(o) : n; });
    }
    if (c.az === 'add') return aggiungi(c);
  }

  async function aggiungi(c) {
    const p = c.path, m = c.modello;
    const push = (o, v) => { let a = prendi(o, p); if (!Array.isArray(a)) { metti(o, p, []); a = prendi(o, p); } a.push(v); return a.length - 1; };
    if (m === 'passo') { let i; cambia(c.doc, o => { i = push(o, { kind: 'action', text: 'Nuovo passo' }); }); return apri({ doc: c.doc, path: [...p, i], tipo: 'passo' }); }
    if (m === 'frase') return apri({ doc: c.doc, path: [...p, (prendi(Dati.corrente(c.doc), p) || []).length], tipo: 'testo' });   // nei raid note e azioni sono frasi: si scrive e poi si aggiunge
    if (m === 'caso') { let i; cambia(c.doc, o => { i = push(o, { se: 'Se succede…', allora: ['Cosa fare'] }); }); return apri({ doc: c.doc, path: [...p, i, 'se'], tipo: 'testo' }); }
    if (m === 'nota') { let i; cambia(c.doc, o => { i = push(o, { kind: 'note', text: 'Nota' }); }); return apri({ doc: c.doc, path: [...p, i, 'text'], tipo: 'testo' }); }
    if (m === 'info') return cambia(c.doc, o => push(o, { titolo: 'Nuova sezione', righe: ['Scrivi qui'] }));
    if (m === 'legenda') return cambia(c.doc, o => push(o, { term: 'Termine', meaning: 'Significato' }));
    if (m === 'opzione') {
      const branch = p.slice(0, -1);
      let i;
      cambia(c.doc, o => {
        const b = prendi(o, branch);
        if (!b || b.kind !== 'choice') metti(o, branch, { kind: 'choice', prompt: '', options: [] });
        i = push(o, { label: 'Nuova situazione', nodeId: creaNodo(o) });
      });
      return apri({ doc: c.doc, path: [...p, i, 'label'], tipo: 'testo' });
    }
    if (m === 'collega') {
      const n = await scegliNodo(c.doc, null);
      if (n) cambia(c.doc, o => metti(o, p, { kind: 'goto', nodeId: n === '__nuovo' ? creaNodo(o) : n }));
      return;
    }
    if (m === 'gruppo') return cambia(c.doc, o => push(o, { name: 'Nuovo', portrait: '', entries: [{ label: 'Lead', nodeId: creaNodo(o, 'Turno 1') }] }));
    if (m === 'ingresso') return cambia(c.doc, o => push(o, { label: 'Nuovo lead', nodeId: creaNodo(o, 'Turno 1') }));

    // catalogo: team, regioni, raid, strategie
    const cat = 'catalogo.json';
    if (m === 'team-e4' || m === 'team-gym') {
      const id = nuovoId('team');
      cambia(cat, o => push(o, { id, nome: 'Nuovo team', icona: '', pokemon: [], guide: [] }));
      localStorage.setItem('wisp.team.' + m.slice(5), id);
      location.hash = '#/c/' + m.slice(5);
      return;
    }
    if (m === 'regione-e4' || m === 'regione-gym') {
      const r = await finestra({ titolo: 'Nuova regione', html: `<select class="ed-campo">${Object.entries(A.REGIONI).map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select>`,
        bottoni: [{ t: 'Annulla', v: null }, { t: 'Crea', primario: true, v: f => f.querySelector('select').value }] });
      if (!r) return;
      const sez = m.slice(8), team = prendi(Dati.corrente(cat), p.slice(0, -1));
      const id = `${sez}_${r}__${slug(team.id)}_${Date.now().toString(36)}`;
      const g = guidaVuota(id, `${A.REGIONI[r]} — ${team.nome}`, true);
      Dati.crea(`guide/${id}.json`, g);
      cambia(cat, o => push(o, { regione: r, guida: id, gruppi: [] }));
      return;
    }
    if (m === 'team-red' || m === 'team-hooh') {
      const sez = m.slice(5), id = nuovoId(sez);
      Dati.crea(`guide/${id}.json`, guidaVuota(id, sez === 'red' ? 'Red — nuova versione' : 'Ho-Oh — nuovo team', false));
      return cambia(cat, o => push(o, { id, nome: 'Nuovo team', icona: '', pokemon: [], guida: id, gilda: true }));
    }
    if (m === 'raid') {
      const rid = nuovoId('raid'), sid = nuovoId('strategia');
      Dati.crea(`raid/${sid}.json`, raidVuoto('Nuovo boss'));
      return cambia(cat, o => push(o, { id: rid, boss: 'Nuovo boss', icona: '', stelle: 6, luogo: '', strategie: [{ id: sid, nome: 'Strategia', det: '', icona: '' }] }));
    }
    if (m === 'strategia') {
      const sid = nuovoId('strategia'), raid = prendi(Dati.corrente(cat), p.slice(0, -1));
      Dati.crea(`raid/${sid}.json`, raidVuoto(raid.boss));
      return cambia(cat, o => push(o, { id: sid, nome: 'Nuova strategia', det: '', icona: '' }));
    }
  }

  /* ---------- modulo dei raid: turni, giocatori e testi in un'unica pagina ---------- */
  async function editorRaid(sid) {
    const doc = `raid/${sid}.json`;
    const src = structuredClone(await Dati.leggi(doc));
    src.giocatori = src.giocatori || { P1: {}, P2: {}, P3: {}, P4: {} };
    src.turni = src.turni || [];
    const pos = Object.keys(src.giocatori);
    const righe = a => esc((a || []).join('\n'));
    const turno = (t, i) => `<div class="ed-turno" data-t="${i}">
      <div class="ed-turno-testa"><b>Turno</b><input class="ed-n" data-k="n" value="${esc(t.n)}"><label>PS del boss</label><input data-k="hp" value="${esc(t.hp || '')}" placeholder="es. → 87%">
        <span class="ed-az"><button type="button" class="ed-b" data-su="${i}" title="Sposta su">↑</button><button type="button" class="ed-b" data-giu="${i}" title="Sposta giù">↓</button><button type="button" class="ed-b" data-tolgo-turno="${i}" title="Elimina il turno">🗑</button></span></div>
      <div class="ed-mosse">${pos.map(q => `<label>${q}</label><input data-m="${q}" value="${esc((t.mosse || {})[q] || '')}" placeholder="Pokémon — mossa">`).join('')}</div>
      <label class="ed-etichetta">Ordine d'attacco (facoltativo)</label><input data-k="ordine" value="${esc(t.ordine || '')}">
      <div class="ed-due"><div><label class="ed-etichetta">Note (una per riga)</label><textarea data-k="note" rows="3">${righe(t.note)}</textarea></div>
      <div><label class="ed-etichetta">Reset / attenzione (una per riga)</label><textarea data-k="reset" rows="3">${righe(t.reset)}</textarea></div></div>
      <div class="ed-casi">${(t.casi || []).map((k, j) => `<div class="ed-caso" data-c="${j}"><label class="ed-etichetta">Se succede…</label><input data-ck="se" value="${esc(k.se)}">
        <label class="ed-etichetta">…allora (una azione per riga)</label><textarea data-ck="allora" rows="2">${righe([].concat(k.allora || []))}</textarea>
        <label class="ed-spunta"><input type="checkbox" data-ck="fineRaid"${k.fineRaid ? ' checked' : ''}> il raid finisce qui</label><button type="button" class="ed-b" data-tolgo-caso="${i}:${j}" title="Togli il caso">🗑</button></div>`).join('')}
        <button type="button" class="ed-piu" data-caso="${i}">＋ Caso particolare (es. «manca la mossa»)</button></div></div>`;
    const leggiModulo = f => {
      const q = s => f.querySelector(s);
      src.titolo = q('[data-g="titolo"]').value; src.boss = q('[data-g="boss"]').value; src.lead = q('[data-g="lead"]').value;
      src.avviso = q('[data-g="avviso"]').value; src.fine = q('[data-g="fine"]').value;
      pos.forEach(p => { const b = f.querySelector(`[data-pos="${p}"]`); src.giocatori[p] = { ...src.giocatori[p], team: b.querySelector('[data-pk="team"]').value.split(',').map(x => x.trim()).filter(Boolean), ruolo: b.querySelector('[data-pk="ruolo"]').value }; });
      src.turni = [...f.querySelectorAll('.ed-turno')].map(el => {
        const t = { n: isNaN(+el.querySelector('[data-k="n"]').value) ? el.querySelector('[data-k="n"]').value : +el.querySelector('[data-k="n"]').value, mosse: {} };
        const hp = el.querySelector('[data-k="hp"]').value; if (hp) t.hp = hp;
        el.querySelectorAll('[data-m]').forEach(i => { t.mosse[i.dataset.m] = i.value; });
        const ordine = el.querySelector('[data-k="ordine"]').value; if (ordine) t.ordine = ordine;
        const linee = k => el.querySelector(`[data-k="${k}"]`).value.split('\n').map(x => x.trim()).filter(Boolean);
        if (linee('note').length) t.note = linee('note');
        if (linee('reset').length) t.reset = linee('reset');
        const casi = [...el.querySelectorAll('.ed-caso')].map(k => ({ se: k.querySelector('[data-ck="se"]').value, allora: k.querySelector('[data-ck="allora"]').value.split('\n').map(x => x.trim()).filter(Boolean), fineRaid: k.querySelector('[data-ck="fineRaid"]').checked || undefined }));
        if (casi.length) t.casi = casi;
        return t;
      });
    };
    const corpo = () => `<div class="ed-sezione"><h3>Testi</h3>
        <label class="ed-etichetta">Titolo</label><input class="ed-campo" data-g="titolo" value="${esc(src.titolo || '')}">
        <label class="ed-etichetta">Boss</label><input class="ed-campo" data-g="boss" value="${esc(src.boss || '')}">
        <label class="ed-etichetta">Introduzione</label><textarea class="ed-campo" data-g="lead" rows="3">${esc(src.lead || '')}</textarea>
        <label class="ed-etichetta">Avviso importante</label><textarea class="ed-campo" data-g="avviso" rows="2">${esc(src.avviso || '')}</textarea>
        <label class="ed-etichetta">Messaggio finale</label><input class="ed-campo" data-g="fine" value="${esc(src.fine || '')}"></div>
      <div class="ed-sezione"><h3>Giocatori</h3>${pos.map(p => `<div class="ed-giocatore" data-pos="${p}"><b>${p}</b>
        <label class="ed-etichetta">Team (separati da virgola)</label><input class="ed-campo" data-pk="team" value="${esc((src.giocatori[p].team || []).join(', '))}">
        <label class="ed-etichetta">Ruolo</label><input class="ed-campo" data-pk="ruolo" value="${esc(src.giocatori[p].ruolo || '')}"></div>`).join('')}
        <p class="ed-aiuto">I Pokepaste dei giocatori si modificano dalla pagina della strategia (pannelli «Pokepaste P1…P4»).</p></div>
      <div class="ed-sezione"><h3>Turni</h3>${src.turni.map(turno).join('')}<button type="button" class="ed-piu" data-nuovo-turno>＋ Turno</button></div>`;
    const ok = await finestra({ titolo: 'Modifica il raid', larga: true, html: `<div class="ed-raid">${corpo()}</div>`,
      bottoni: [{ t: 'Annulla', v: false }, { t: 'Salva il raid', primario: true, v: f => { leggiModulo(f); return true; } }],
      dopoApertura(f) {
        const ridisegna = () => { leggiModulo(f); const y = f.querySelector('.fs-corpo').scrollTop; f.querySelector('.ed-raid').innerHTML = corpo(); f.querySelector('.fs-corpo').scrollTop = y; };
        f.addEventListener('click', e => {
          const d = e.target.closest('button'); if (!d) return;
          const ds = d.dataset;
          if ('nuovoTurno' in ds) { leggiModulo(f); const ult = src.turni[src.turni.length - 1]; src.turni.push({ n: ult ? (+ult.n || src.turni.length) + 1 : 1, mosse: {} }); f.querySelector('.ed-raid').innerHTML = corpo(); }
          else if (ds.tolgoTurno != null) { leggiModulo(f); src.turni.splice(+ds.tolgoTurno, 1); f.querySelector('.ed-raid').innerHTML = corpo(); }
          else if (ds.su != null || ds.giu != null) { leggiModulo(f); const i = +(ds.su ?? ds.giu), j = ds.su != null ? i - 1 : i + 1; if (j >= 0 && j < src.turni.length) [src.turni[i], src.turni[j]] = [src.turni[j], src.turni[i]]; f.querySelector('.ed-raid').innerHTML = corpo(); }
          else if (ds.caso != null) { leggiModulo(f); const t = src.turni[+ds.caso]; (t.casi = t.casi || []).push({ se: '', allora: [] }); ridisegna(); }
          else if (ds.tolgoCaso) { leggiModulo(f); const [i, j] = ds.tolgoCaso.split(':').map(Number); src.turni[i].casi.splice(j, 1); ridisegna(); }
        });
      } });
    if (ok) cambia(doc, o => { Object.keys(o).forEach(k => delete o[k]); Object.assign(o, src); });
  }

  /* ---------- clic in modalità modifica ---------- */
  document.addEventListener('click', e => {
    if (!A.MOD || e.target.closest('.finestrella-sfondo, #ed-barra')) return;
    const b = e.target.closest('[data-c], [data-ed], [data-raid]');
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (b.dataset.raid) return conMemoria(() => editorRaid(b.dataset.raid));
    const c = A.campi[+(b.dataset.c ?? b.dataset.ed)];
    if (!c) return;
    conMemoria(() => b.dataset.c != null ? azione(c) : apri(c));
  }, true);

  /* ---------- pennetta e barra delle modifiche ---------- */
  const pennetta = $('#btn-modifica');
  pennetta.onclick = () => {
    A.MOD = !A.MOD;
    document.body.classList.toggle('modifica', A.MOD);
    pennetta.classList.toggle('attivo', A.MOD);
    A.instrada(true);
    aggiornaBarra();
  };
  function mostraPennetta() { pennetta.hidden = !(admin.scrive || admin.locale); aggiornaBarra(); }
  function aggiornaBarra() {
    let b = $('#ed-barra');
    const n = Object.keys(Dati.bozza).length;
    if (!(admin.scrive || admin.locale) || (!A.MOD && !n && !admin.appNuova)) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('div'); b.id = 'ed-barra'; document.body.appendChild(b); }
    const primaVolta = admin.scrive && !Dati.remoto();
    b.innerHTML = `<span class="ed-stato" title="Modifiche salvate su questo PC, non ancora pubblicate">✎ ${n ? `<b>${n}</b> da pubblicare` : 'nessuna modifica'}</span>
      ${A.MOD ? '<button type="button" class="ed-b" data-b="scritte" title="Tutte le scritte dell\'app: pulsanti, titoli, parole fisse">Aa</button>' : ''}
      ${passati.length ? '<button type="button" class="ed-b" data-b="undo" title="Torna indietro di una modifica">↶</button>' : ''}
      ${n ? '<button type="button" class="bottone" data-b="annulla" title="Annulla tutte le modifiche non pubblicate">Annulla tutto</button>' : ''}
      ${admin.scrive && (n || primaVolta) ? `<button type="button" class="bottone primario" data-b="pubblica">${primaVolta ? 'Pubblica tutte le guide' : 'Pubblica'}</button>` : ''}
      ${!admin.scrive && n ? '<span class="ed-aiuto" title="Per pubblicare serve l\'accesso admin">solo su questo PC</span>' : ''}
      ${admin.appNuova ? `<button type="button" class="bottone" data-b="app" title="Pubblica la grafica e il codice di questo PC per tutti">⬆ App ${esc(admin.appLocale)}</button>` : ''}
      ${admin.scrive ? `<button type="button" class="ed-b" data-b="esci" title="Esci da admin (${esc(admin.utente)})">⏏</button>` : ''}`;
    b.onclick = async e => {
      const k = e.target.closest('[data-b]') && e.target.closest('[data-b]').dataset.b;
      if (k === 'annulla' && await conferma('Annullare tutte le modifiche?', 'Torneranno le guide come sono adesso per tutti.', 'Annulla tutto')) { passati.length = 0; Dati.annulla(); await A.preparaDati(); A.instrada(true); aggiornaBarra(); }
      if (k === 'scritte') conMemoria(tutteLeScritte);
      if (k === 'undo') indietroDiUno();
      if (k === 'pubblica') pubblicaBozza();
      if (k === 'app') pubblicaApp();
      if (k === 'esci') { if (A.ospite) A.ospite.postMessage(JSON.stringify({ t: 'logout' })); esciAdmin(); }
    };
  }

  /* ---------- GitHub ---------- */
  async function gh(metodo, percorso, corpo) {
    const r = await fetch('https://api.github.com' + percorso, {
      method: metodo, cache: 'no-store',
      headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + admin.token, ...(corpo ? { 'Content-Type': 'application/json' } : {}) },
      body: corpo ? JSON.stringify(corpo) : undefined
    });
    if (!r.ok) { const t = await r.text(); const e = new Error(`GitHub ${r.status}: ${t.slice(0, 200)}`); e.stato = r.status; throw e; }
    return r.status === 204 ? null : r.json();
  }
  const b64 = s => { const b = new TextEncoder().encode(s); let x = ''; for (let i = 0; i < b.length; i += 0x8000) x += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(x); };
  const R = () => `/repos/${CONFIG.repo}`;
  async function testa() {
    try { return await gh('GET', `${R()}/git/ref/heads/${CONFIG.ramo}`); }
    catch (e) {
      if (e.stato !== 404 && e.stato !== 409) throw e;
      // repository vuoto: serve un primo file
      await gh('PUT', `${R()}/contents/LEGGIMI.md`, { message: 'Inizio delle guide willØwisp', content: b64('# Guide della gilda willØwisp\n\nQuesti file sono gestiti dalla willowisp app: si modificano dall\'app (modalità modifica).\n') });
      return gh('GET', `${R()}/git/ref/heads/${CONFIG.ramo}`);
    }
  }
  /* un commit con le voci già pronte: [{ path, sha }] (sha null = elimina) oppure [{ path, content }] (testo) */
  async function commitVoci(voci, messaggio) {
    if (!voci.length) return;
    const ref = await testa();
    const base = await gh('GET', `${R()}/git/commits/${ref.object.sha}`);
    const albero = await gh('POST', `${R()}/git/trees`, { base_tree: base.tree.sha, tree: voci.map(v => ({ mode: '100644', type: 'blob', ...v })) });
    const c = await gh('POST', `${R()}/git/commits`, { message: messaggio, tree: albero.sha, parents: [ref.object.sha] });
    await gh('PATCH', `${R()}/git/refs/heads/${CONFIG.ramo}`, { sha: c.sha });
  }
  /* un solo commit con tutti i documenti: { percorso: oggetto | null (da eliminare) } */
  async function commit(file, messaggio, progresso) {
    await testa();
    const voci = [], elenco = Object.entries(file);
    let fatti = 0;
    for (let i = 0; i < elenco.length; i += 4) {
      await Promise.all(elenco.slice(i, i + 4).map(async ([p, obj]) => {
        if (obj === null) { if (Dati.indice && Dati.indice.file[p]) voci.push({ path: p, sha: null }); }
        else { const b = await gh('POST', `${R()}/git/blobs`, { content: JSON.stringify(obj, null, 1), encoding: 'utf-8' }); voci.push({ path: p, sha: b.sha }); }
        progresso && progresso(++fatti, elenco.length);
      }));
    }
    await commitVoci(voci, messaggio);
  }

  /* ---------- versione nuova dell'app (grafica e codice): va nella cartella programma/ del repository ----------
     Si pubblica solo se la versione di questo PC è più nuova di quella online (così un admin con l'app vecchia non la sovrascrive). */
  const ESCLUSI = /^(dati\/guide\/|dati\/raid\/|dati\/catalogo-battguide\.js$|dati\/raid\.js$|dati\/paste\.js$|base\.json$|bozze\/)/;   // le guide arrivano già dal repository, le bozze restano su questo PC
  const TESTO = /\.(html|css|js|json|svg|txt|md)$/i;
  const leggiJson = async u => { try { const r = await fetch(u, { cache: 'no-store' }); return r.ok ? await r.json() : null; } catch { return null; } };
  const maggiore = (a, b) => { const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };
  async function controllaVersioneApp() {
    admin.appLocale = (await leggiJson('versione.json') || {}).versione;
    let remota = '0';
    try { const f = await gh('GET', `${R()}/contents/programma/versione.json?ref=${encodeURIComponent(CONFIG.ramo)}`); remota = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(f.content.replace(/\n/g, '')), c => c.charCodeAt(0)))).versione; } catch { /* mai pubblicata */ }
    admin.appRemota = remota;
    admin.appNuova = !!(A.ospite && admin.appLocale && maggiore(admin.appLocale, remota));
    aggiornaBarra();
  }
  const elencoApp = () => new Promise((ok, ko) => {
    const t = setTimeout(() => ko(new Error('il launcher non risponde')), 20000);
    const f = e => { let m = {}; try { m = JSON.parse(e.data); } catch { return; } if (m.t === 'elenco-app') { clearTimeout(t); A.ospite.removeEventListener('message', f); ok(m.file); } };
    A.ospite.addEventListener('message', f);
    A.ospite.postMessage(JSON.stringify({ t: 'elenco-app' }));
  });
  async function pubblicaApp() {
    const conGuide = serveTutto();
    if (!await finestra({ titolo: `Pubblica l'app ${admin.appLocale}`,
      html: `<p>La grafica e il codice di questo PC diventano la versione <b>${esc(admin.appLocale)}</b> per tutti (online ora: ${esc(admin.appRemota === '0' ? 'nessuna' : admin.appRemota)}).</p><p class="ed-aiuto">Chi ha l'app aperta la riceve entro 30 minuti, gli altri al prossimo avvio. ${conGuide ? 'Insieme partono tutte le guide di questa app, perché sono più nuove di quelle online.' : 'Le guide non vengono toccate.'}</p>`,
      bottoni: [{ t: 'Annulla', v: false }, { t: 'Pubblica', primario: true, v: true }] })) return;
    const barra = $('#ed-barra');
    const stato = t => { const s = barra && barra.querySelector('.ed-stato'); if (s) s.textContent = t; };
    try {
      stato('Confronto i file…');
      const locali = (await elencoApp()).filter(f => !ESCLUSI.test(f.p));
      const base = await leggiJson('base.json') || {};
      const ref = await testa();
      const albero = await gh('GET', `${R()}/git/trees/${ref.object.sha}?recursive=1`);
      const remoti = {};
      (albero.tree || []).forEach(e => { if (e.path.startsWith('programma/')) remoti[e.path.slice(10)] = e.sha; });
      // da caricare: diversi da quelli online e, se online non ci sono, diversi da quelli già dati alla gilda col pacchetto
      const da = locali.filter(f => remoti[f.p] ? remoti[f.p] !== f.s : base[f.p] !== f.s || f.p === 'versione.json');
      const voci = [];
      let n = 0;
      for (const f of da) {
        stato(`Pubblico l'app… ${++n}/${da.length}`);
        const r = await fetch(f.p, { cache: 'no-store' });
        if (TESTO.test(f.p)) voci.push({ path: 'programma/' + f.p, content: await r.text() });
        else {
          const b = new Uint8Array(await r.arrayBuffer()); let x = ''; for (let i = 0; i < b.length; i += 0x8000) x += String.fromCharCode(...b.subarray(i, i + 0x8000));
          const blob = await gh('POST', `${R()}/git/blobs`, { content: btoa(x), encoding: 'base64' });
          voci.push({ path: 'programma/' + f.p, sha: blob.sha });
          await new Promise(ok => setTimeout(ok, 900));   // GitHub limita i caricamenti al minuto
        }
      }
      if (conGuide) for (const [p, d] of Object.entries(await tuttiIDocumenti(false))) voci.push({ path: p, content: JSON.stringify(d, null, 1) });
      // un solo commit: chi scarica vede la versione nuova solo quando tutti i file ci sono
      stato('Creo la versione…');
      await commitVoci(voci, `App versione ${admin.appLocale} (${voci.length} file) di ${admin.utente}`);
      if (conGuide) await A.aggiornaDaGitHub(admin.token);
      avviso(`App ${admin.appLocale} pubblicata ✓ Arriverà a tutti da sola.`, 4000);
    } catch (e) {
      avviso('Pubblicazione dell\'app non riuscita: ' + e.message, 7000);
    }
    await controllaVersioneApp();
  }
  /* Quando le guide incluse nell'app sono più nuove di quelle su GitHub (o su GitHub non ce ne sono), la prossima pubblicazione le porta tutte:
     se ne partisse una sola, da quel momento varrebbe GitHub e a tutti tornerebbero le altre guide vecchie. */
  const serveTutto = () => !Dati.remoto() || Dati.inclusiPrima();
  async function tuttiIDocumenti(conBozze) {
    const file = {};
    const prendiDoc = async p => { try { file[p] = conBozze || !(p in Dati.bozza) ? await Dati.leggi(p) : await Dati.leggiDavvero(p); } catch { /* eliminata */ } };
    await prendiDoc('catalogo.json'); await prendiDoc('paste.json');
    const cat = file['catalogo.json'];
    const guide = new Set();
    ['elite4', 'palestre', 'trainer'].forEach(k => (cat[k] || []).forEach(t => (t.guide || []).forEach(g => guide.add(`guide/${g.guida}.json`))));
    ['red', 'hooh', 'morimoto', 'camilla'].forEach(k => (cat[k] || []).forEach(t => guide.add(`guide/${t.guida}.json`)));
    (cat.raid || []).forEach(r => r.strategie.forEach(s => guide.add(`raid/${s.id}.json`)));
    for (const p of guide) await prendiDoc(p);
    return file;
  }
  async function pubblicaBozza() {
    if (!admin.scrive) return;
    const prima = serveTutto();
    const nomi = Object.keys(Dati.bozza);
    if (!await finestra({ titolo: prima ? 'Pubblica tutte le guide' : 'Pubblica le modifiche',
      html: prima ? '<p>Le guide di questa app sono più nuove di quelle online: vengono pubblicate tutte insieme, con le tue modifiche. Chi apre l\'app le riceve da sole.</p>'
        : `<p>Le modifiche arriveranno a tutti al prossimo avvio dell'app (o entro 5 minuti se è aperta).</p><ul class="ed-elenco">${nomi.map(n => `<li>${esc(n)}${Dati.bozza[n] === null ? ' <i>(eliminata)</i>' : ''}</li>`).join('')}</ul>`,
      bottoni: [{ t: 'Annulla', v: false }, { t: 'Pubblica', primario: true, v: true }] })) return;
    const barra = $('#ed-barra');
    const stato = t => { const s = barra && barra.querySelector('.ed-stato'); if (s) s.textContent = t; };
    try {
      stato('Preparo i file…');
      const file = prima ? await tuttiIDocumenti(true) : { ...Dati.bozza };
      if (prima) Object.assign(file, Dati.bozza);
      await commit(file, `${prima ? 'Tutte le guide e modifiche' : 'Modifiche'} di ${admin.utente}: ${nomi.slice(0, 6).join(', ')}${nomi.length > 6 ? '…' : ''}`.trim(),
        (f, t) => stato(`Pubblico… ${f}/${t}`));
      Dati.annulla();
      await A.aggiornaDaGitHub(admin.token);
      await A.preparaDati(); A.instrada(true);
      avviso('Pubblicato ✓ Le guide sono aggiornate per tutti.', 3500);
    } catch (e) {
      avviso('Pubblicazione non riuscita: ' + e.message, 7000);
    }
    aggiornaBarra();
  }

  /* ---------- accesso admin ---------- */
  async function verifica(token) {
    if (!CONFIG.repo) return;
    admin.token = token;
    try {
      const [u, r] = await Promise.all([gh('GET', '/user'), gh('GET', `/repos/${CONFIG.repo}`)]);
      admin.utente = u.login;
      admin.scrive = !!(r.permissions && (r.permissions.push || r.permissions.admin));
      if (!r.permissions) {
        try { const p = await gh('GET', `/repos/${CONFIG.repo}/collaborators/${u.login}/permission`); admin.scrive = ['admin', 'maintain', 'write'].includes(p.permission); } catch { /* nessun permesso */ }
      }
      if (admin.scrive) { avviso(`Ciao ${u.login}: sei admin ✎`); controllaVersioneApp(); guardaBozze(); }
      else { avviso(`L'account ${u.login} non ha i permessi per modificare le guide.`, 5000); admin.token = null; }
    } catch (e) {
      admin.token = null; admin.scrive = false;
      if (e.stato === 401) { avviso('Accesso admin scaduto: accedi di nuovo.', 5000); if (A.ospite) A.ospite.postMessage(JSON.stringify({ t: 'logout' })); }
    }
    mostraPennetta();
  }
  /* le guide preparate da Zefiro: «Guarda» le mette fra le modifiche da pubblicare */
  const guardaBozze = () => Bozze.controlla(finestra).then(si => { if (si) aggiornaBarra(); }).catch(e => avviso('Bozza non leggibile: ' + e.message, 6000));
  function esciAdmin() {
    Object.assign(admin, { token: null, utente: null, scrive: false });
    if (A.MOD) pennetta.onclick();
    mostraPennetta();
  }
  let finestraCodice = null;
  function accedi() {
    if (!A.ospite) return avviso('L\'accesso admin funziona dentro l\'app.');
    if (!CONFIG.repo || !CONFIG.clientId) return avviso('L\'accesso admin non è ancora configurato (app/config.json).', 5000);
    A.ospite.postMessage(JSON.stringify({ t: 'login' }));
  }
  function messaggio(e) {
    const m = typeof e.data === 'string' ? (() => { try { return JSON.parse(e.data); } catch { return {}; } })() : e.data;
    if (m.t === 'token' && m.token) { if (finestraCodice) finestraCodice(null); verifica(m.token); }
    if (m.t === 'login-codice') {
      finestra({ titolo: 'Accesso admin con GitHub',
        html: `<p>1. Apri GitHub (si apre nel browser)<br>2. Inserisci questo codice:</p><p class="ed-codice">${esc(m.codice)}</p><p class="ed-aiuto">Il codice è già copiato: incollalo con Ctrl+V. Quando hai autorizzato, torna qui: la pennetta compare da sola.</p>`,
        bottoni: [{ t: 'Annulla', v: null }, { t: 'Apri GitHub', primario: true, v: () => { A.ospite.postMessage(JSON.stringify({ t: 'apri', url: m.url })); return 'aperto'; } }],
        dopoApertura(f, chiudi) { finestraCodice = chiudi; navigator.clipboard?.writeText(m.codice).catch(() => { /* niente appunti */ }); }
      }).then(v => { if (v === 'aperto') avviso('Inserisci il codice su GitHub e autorizza: poi torna qui.', 6000); finestraCodice = null; });
    }
    if (m.t === 'login-errore') { if (finestraCodice) finestraCodice(null); avviso('Accesso non riuscito: ' + (m.msg || ''), 6000); }
    if (m.t === 'login-apri') accedi();
  }

  WISP.modifica = {
    token: () => admin.token,
    avvio() {
      admin.locale = /[?&]admin=locale/.test(location.search);   // solo per provare l'app nel browser: modifica senza pubblicare
      if (A.ospite) { A.ospite.addEventListener('message', messaggio); A.ospite.postMessage(JSON.stringify({ t: 'token?' })); }
      document.addEventListener('keydown', e => { if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a') { e.preventDefault(); accedi(); } });
      mostraPennetta();
      // prova nel browser, senza GitHub: ?admin=locale propone le bozze, ?admin=locale&bozza=<nome> ne apre subito una
      const prova = new URLSearchParams(location.search).get('bozza');
      if (admin.locale && prova) Bozze.prendi(prova).then(aggiornaBarra, e => avviso(e.message, 6000));
      else if (admin.locale) guardaBozze();
    }
  };
})();
