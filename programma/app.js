/* willowisp app — motore delle guide (nessuna dipendenza) */
'use strict';

const WISP = window.WISP = window.WISP || {};

/* ---------- utilità ---------- */
const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const rxEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const href = (...parti) => '#/' + parti.map(p => encodeURIComponent(p)).join('/');
const REGIONI = { kanto: 'Kanto', johto: 'Johto', hoenn: 'Hoenn', sinnoh: 'Sinnoh', unova: 'Unima' };

/* ---------- archivio dei dati ----------
   Ogni documento ha un percorso: catalogo.json, paste.json, guide/<id>.json, raid/<id>.json.
   Si legge, nell'ordine: bozza (modifiche di un admin non ancora pubblicate) → copia scaricata da GitHub → copia inclusa nell'app. */
const CONFIG = { repo: '', ramo: 'main', clientId: '' };
const caricaScript = src => new Promise((ok, ko) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ok; s.onerror = () => ko(new Error('File mancante: ' + src));
  document.head.appendChild(s);
});
const Dati = {
  inclusi: {},   // percorso → oggetto incluso nell'app
  mem: {},       // percorso → oggetto già letto (incluso o scaricato)
  bozza: {},     // percorso → oggetto modificato, oppure null se eliminato
  indice: null,  // { sha, etag, file: { percorso: sha del blob } } dell'ultima versione scaricata da GitHub
  attese: {},
  carica() {
    try { this.bozza = JSON.parse(localStorage.getItem('wisp.bozza') || '{}'); } catch { this.bozza = {}; }
    try { this.indice = JSON.parse(localStorage.getItem('wisp.remoto') || 'null'); } catch { this.indice = null; }
  },
  remoto() { return !!(this.indice && this.indice.file && this.indice.file['catalogo.json']); },
  script(p) {
    let m = p.match(/^guide\/(.+)\.json$/);
    if (m) return `dati/guide/${m[1]}.js`;
    m = p.match(/^raid\/(.+)\.json$/);
    return m ? `dati/raid/${m[1]}.js` : null;
  },
  async leggi(p) {
    if (p in this.bozza) { if (this.bozza[p] === null) throw new Error('Questa guida è stata eliminata.'); return this.bozza[p]; }
    if (this.mem[p]) return this.mem[p];
    return this.attese[p] = this.attese[p] || this.leggiDavvero(p).finally(() => delete this.attese[p]);
  },
  async leggiDavvero(p) {
    if (this.remoto()) {   // dopo la prima pubblicazione fa fede GitHub
      if (!this.indice.file[p]) throw new Error('Guida non trovata.');
      let testo = null;
      try { const r = await (await caches.open('wisp-remoto')).match('/remoto/' + p); if (r) testo = await r.text(); } catch { /* cache non disponibile */ }
      if (testo == null) testo = await this.scarica(p, this.indice.sha);
      return this.mem[p] = JSON.parse(testo);
    }
    if (!this.inclusi[p] && this.script(p)) await caricaScript(this.script(p));
    if (!this.inclusi[p]) throw new Error('Guida non trovata.');
    return this.mem[p] = this.inclusi[p];
  },
  corrente(p) { return p in this.bozza ? this.bozza[p] : this.mem[p]; },
  async scarica(p, sha) {
    const r = await fetch(`https://raw.githubusercontent.com/${CONFIG.repo}/${sha}/${p}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('Download non riuscito: ' + p);
    const testo = await r.text();
    JSON.parse(testo);
    try { await (await caches.open('wisp-remoto')).put('/remoto/' + p, new Response(testo, { headers: { 'Content-Type': 'application/json' } })); } catch { /* niente cache */ }
    return testo;
  },
  /* controlla se su GitHub c'è una versione nuova e scarica solo i file cambiati */
  async sincronizza(token) {
    if (!CONFIG.repo) return false;
    const h = { Accept: 'application/vnd.github+json' };
    if (token) h.Authorization = 'Bearer ' + token;
    const ind = this.indice || { file: {} };
    const r = await fetch(`https://api.github.com/repos/${CONFIG.repo}/commits/${encodeURIComponent(CONFIG.ramo)}`, { headers: ind.etag ? { ...h, 'If-None-Match': ind.etag } : h, cache: 'no-store' });
    if (r.status === 304 || !r.ok) return false;
    const sha = (await r.json()).sha, etag = r.headers.get('ETag');
    if (sha === ind.sha) { this.salvaIndice({ ...ind, etag }); return false; }
    const t = await fetch(`https://api.github.com/repos/${CONFIG.repo}/git/trees/${sha}?recursive=1`, { headers: h, cache: 'no-store' });
    if (!t.ok) return false;
    const file = {};
    ((await t.json()).tree || []).forEach(e => { if (e.type === 'blob' && /\.json$/.test(e.path)) file[e.path] = e.sha; });
    const da = Object.keys(file).filter(p => ind.file[p] !== file[p]);
    for (let i = 0; i < da.length; i += 6) await Promise.all(da.slice(i, i + 6).map(p => this.scarica(p, sha)));
    try { const c = await caches.open('wisp-remoto'); for (const p of Object.keys(ind.file)) if (!file[p]) await c.delete('/remoto/' + p); } catch { /* niente cache */ }
    this.mem = {};
    this.salvaIndice({ sha, etag, file });
    return true;
  },
  salvaIndice(ind) { this.indice = ind; try { localStorage.setItem('wisp.remoto', JSON.stringify(ind)); } catch { /* storage pieno */ } },
  salvaBozza() {
    try { localStorage.setItem('wisp.bozza', JSON.stringify(this.bozza)); }
    catch { avviso('Le modifiche sono troppe per essere salvate sul PC: pubblicale.'); }
  },
  /* modifiche (solo in modalità modifica): lavorano su una copia, che resta in bozza fino alla pubblicazione */
  modifica(p, fn) {
    if (!(p in this.bozza) || this.bozza[p] === null) this.bozza[p] = structuredClone(this.corrente(p) ?? {});
    fn(this.bozza[p]);
    this.salvaBozza();
  },
  crea(p, obj) { this.bozza[p] = obj; this.mem[p] = obj; this.salvaBozza(); },
  elimina(p) { this.bozza[p] = null; this.salvaBozza(); },
  annulla() { this.bozza = {}; this.salvaBozza(); }
};
WISP.guida = (id, g) => { Dati.inclusi[`guide/${id}.json`] = g; };
WISP.raid = (id, src) => { Dati.inclusi[`raid/${id}.json`] = src; };

/* ---------- impostazioni ---------- */
const pref = {
  leggi(k, d) { try { return localStorage.getItem('wisp.' + k) ?? d; } catch { return d; } },
  scrivi(k, v) { try { localStorage.setItem('wisp.' + k, v); } catch { /* storage non disponibile */ } }
};
let linguaEN = pref.leggi('lingua', 'it') === 'en';
const inglese = () => linguaEN;
function aggiornaLingua() { $('#btn-lingua').textContent = linguaEN ? 'EN' : 'IT'; }
$('#btn-lingua').onclick = () => { linguaEN = !linguaEN; pref.scrivi('lingua', linguaEN ? 'en' : 'it'); aggiornaLingua(); coloriCache.clear(); instrada(true); };
aggiornaLingua();

function avviso(testo, ms = 2600) {
  let t = $('#avviso');
  if (!t) { t = document.createElement('div'); t.id = 'avviso'; document.body.appendChild(t); }
  t.textContent = testo; t.classList.add('su');
  clearTimeout(avviso.t); avviso.t = setTimeout(() => t.classList.remove('su'), ms);
}

/* dentro la finestra del launcher (WebView2): la pagina le dice quando tornare nel cristallo,
   quando trascinarla (intestazione) e quando ridimensionarla (bordi) */
const ospite = window.chrome && window.chrome.webview;
function riduciNelCristallo() {
  if (ospite) { ospite.postMessage('cristallo'); return; }
  document.title = 'willowisp app ‹icona›';
  setTimeout(() => { document.title = 'willowisp app'; }, 1200);
}
/* nell'app il cristallo in alto a sinistra è lo stesso cristallo galleggiante: un clic e l'app ci rientra.
   Il launcher apre l'app in modo che questo logo cada esattamente dove stava il cristallo. */
const inApp = /[?&]app=1/.test(location.search);
if (inApp) {
  const logo = $('#logo-img');
  logo.src = 'img/cristallo-icona.png'; logo.width = 30; logo.height = 33; logo.classList.add('cristallo-logo');
  $('#btn-cristallo').title = 'Torna nel cristallo (Esc)';
  $('#btn-cristallo').onclick = riduciNelCristallo;
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !document.querySelector('.ed-pannello, .finestrella')) riduciNelCristallo(); });
} else $('#btn-cristallo').onclick = () => { location.hash = '#/'; };
if (ospite) {
  const x = $('#btn-chiudi');
  x.hidden = false;
  x.onclick = () => ospite.postMessage(JSON.stringify({ t: 'esci' }));
  // il launcher deve sapere dove sta il logo (in pixel della pagina) per far coincidere app e cristallo
  const dov = () => { const r = $('#logo-img').getBoundingClientRect(); ospite.postMessage(JSON.stringify({ t: 'logo', x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width })); };
  addEventListener('load', dov); addEventListener('resize', dov); setTimeout(dov, 300);
}
if (ospite) {
  document.documentElement.classList.add('in-finestra');
  // nella finestra la scritta «willowisp» non porta alla home (c'è il pulsante in basso): serve per trascinare
  $('.logo-testo').removeAttribute('href');
  $('.barra').addEventListener('mousedown', e => {
    if (e.button !== 0 || e.target.closest('a[href], button, input, .trasp-pannello')) return;
    e.preventDefault();
    ospite.postMessage('muovi:2');
  });
  // codici di Windows: 10 sx, 11 dx, 12 su, 13 su-sx, 14 su-dx, 15 giù, 16 giù-sx, 17 giù-dx
  for (const ht of [10, 11, 12, 13, 14, 15, 16, 17]) {
    const d = document.createElement('div');
    d.className = 'bordo b' + ht;
    d.addEventListener('mousedown', e => { if (e.button === 0) { e.preventDefault(); ospite.postMessage('muovi:' + ht); } });
    document.body.appendChild(d);
  }
}

/* trasparenza della finestra (come un overlay sopra il gioco): il cursore la regola, il launcher la applica e
   l'app la ricorda. Il pulsante compare solo se il launcher dice di saperlo fare. */
function trasparenza() {
  const tr = $('#trasparenza'), pan = $('#trasp-pannello'), val = $('#trasp-valore'), perc = $('#trasp-perc');
  if (!tr || !tr.hidden) return;
  tr.hidden = false;
  // un solo messaggio per fotogramma al launcher: il cursore scorre liscio anche trascinandolo veloce
  let attesa = 0, daMandare = 100;
  const manda = v => { daMandare = v; if (!attesa) attesa = requestAnimationFrame(() => { attesa = 0; ospite.postMessage(JSON.stringify({ t: 'opacita', v: daMandare / 100 })); }); };
  const imposta = v => { v = Math.max(30, Math.min(100, Math.round(v))); val.value = v; perc.textContent = v + '%'; val.style.setProperty('--pieno', ((v - 30) / 70 * 100) + '%'); manda(v); };
  imposta(+pref.leggi('opacita', 100));
  val.addEventListener('input', () => imposta(+val.value));
  val.addEventListener('change', () => pref.scrivi('opacita', +val.value));
  const btn = $('#btn-trasparenza');
  btn.onclick = e => { e.stopPropagation(); pan.hidden = !pan.hidden; };
  // rotella sul logo (o sulla barra): la si regola senza aprire niente
  [btn, pan].forEach(el => el.addEventListener('wheel', e => { e.preventDefault(); imposta(+val.value - Math.sign(e.deltaY) * 5); pref.scrivi('opacita', +val.value); }, { passive: false }));
  document.addEventListener('mousedown', e => { if (!tr.contains(e.target)) pan.hidden = true; });
}

/* ---------- modalità modifica: i campi della vista vengono segnati solo quando è attiva ---------- */
let MOD = false;
const campi = [];
const ed = (doc, path, tipo = 'testo', opz) => MOD && doc ? ` data-ed="${campi.push({ doc, path, tipo, ...opz }) - 1}"` : '';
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
const spriteEd = (nome, cls, doc, path) => MOD && doc && !nome ? `<span class="ed-vuoto ${cls}"${ed(doc, path, 'sprite')}>＋</span>` : imgSprite(nome, cls, ed(doc, path, 'sprite'));
const ritrattoEd = (p, cls, doc, path) => MOD && doc && !p ? `<span class="ed-vuoto ${cls}"${ed(doc, path, 'ritratto')}>＋</span>` : imgRitratto(p, cls, ed(doc, path, 'ritratto'));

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
  return (testo || '').split(/\n\s*\n/).map(blocco => {
    const righe = blocco.split('\n').map(r => r.trim()).filter(Boolean);
    if (!righe.length) return null;
    const [testa, strumento] = righe[0].split(/\s+@\s+/);
    let nome = testa.trim(), specie = nome;
    const m = nome.match(/^(.*?)\s*\(([^)]+)\)\s*(\((?:M|F)\))?$/);
    if (m) specie = /^(M|F)$/.test(m[2]) ? m[1] : m[2];
    const set = { nome, specie: specie.trim(), strumento: strumento || '', mosse: [], righe: [] };
    righe.slice(1).forEach(r => {
      if (r.startsWith('-')) set.mosse.push(r.replace(/^-\s*/, ''));
      else if (!/^Tera Type/i.test(r)) set.righe.push(r);
    });
    return set;
  }).filter(Boolean);
}
const nomeMossa = m => m.replace(/\s*[[(].*$/, '').replace(/\s*\/\s*.*$/, '').trim();

/* ---------- colori: ogni Pokémon ha il colore del suo tipo (sfumature diverse se il tipo si ripete),
   e lo stesso colore passa alle mosse che usa ---------- */
const FAMIGLIE = {
  fire: ['#ffd166', '#ff9a4d', '#ff6457'], water: ['#7fc8ff', '#5b9bff', '#a9e4ff'], grass: ['#8fdc8a', '#c4e86a', '#5ccf9f'],
  electric: ['#ffe066', '#f4c430', '#fff3a3'], ice: ['#a8ecff', '#d0f6ff', '#82d4ec'], fighting: ['#f2957c', '#d9775d', '#f8b6a1'],
  poison: ['#c99cf3', '#a97be7', '#ddc0ff'], ground: ['#e6c37a', '#d1a157', '#f1dba9'], flying: ['#a9b8ff', '#c9d3ff', '#8b9df5'],
  psychic: ['#ff9cc8', '#ff76ae', '#ffc4de'], bug: ['#c6d96a', '#a6c049', '#dceb95'], rock: ['#d6bf8c', '#bea06a', '#e5d5b0'],
  ghost: ['#ab9ef2', '#8b7ce6', '#c6bdff'], dragon: ['#8f9eff', '#717ff2', '#aeb8ff'], dark: ['#c4aea8', '#a8918a', '#d9c8c3'],
  steel: ['#bcc9d8', '#9fb0c3', '#d4dde9'], normal: ['#e2ddcf', '#c9c2ae', '#f0ede4']
};
const NOMI_TIPO = { fire: 'Fuoco', water: 'Acqua', grass: 'Erba', electric: 'Elettro', ice: 'Ghiaccio', fighting: 'Lotta', poison: 'Veleno', ground: 'Terra', flying: 'Volante', psychic: 'Psico', bug: 'Coleottero', rock: 'Roccia', ghost: 'Spettro', dragon: 'Drago', dark: 'Buio', steel: 'Acciaio', normal: 'Normale' };
function tipoDi(nome) {
  let t = ((WISP.tipi || {})[fileSprite(nome)] || []).filter(x => x !== 'fairy');   // PokeMMO è alla 5ª generazione: niente tipo Folletto
  return t[0] || 'normal';
}
const coloriCache = new Map();
function coloriPer(id) {
  if (coloriCache.has(id)) return coloriCache.get(id);
  const c = contesto[id] || {};
  const specie = new Map();   // nome -> colore
  const mosse = new Map();    // nome mossa -> Set di nomi di Pokémon
  const usati = {};
  const aggiungiSpecie = n => {
    if (!n) return null;
    if (!specie.has(n)) { const t = tipoDi(n); const i = usati[t] = (usati[t] ?? -1) + 1; specie.set(n, FAMIGLIE[t][i % 3]); }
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
  const nomi = [...specie.keys(), ...[...specie.keys()].map(s => s.toUpperCase()), ...mosse.keys()];
  const rx = nomi.length ? new RegExp('(?<![\\p{L}])(' + [...new Set(nomi)].sort((a, b) => b.length - a.length).map(rxEsc).join('|') + ')(?![\\p{L}])', 'gu') : null;
  const upper = new Map([...specie.keys()].map(k => [k.toUpperCase(), k]));
  const ris = { specie, mosse, rx, nomeDa: m => specie.has(m) ? m : (upper.get(m) || null) };
  coloriCache.set(id, ris);
  return ris;
}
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
const COLORE_NOME = { red: '#ff6b7e', blue: '#7fc8ff', ice: '#a8ecff', steel: '#bcc9d8', acc: '#7fd3e6', purple: '#ab9ef2', yellow: '#ffe066', orange: '#ff9a4d', cream: '#f1dba9', rock: '#d6bf8c', green: '#8fdc8a' };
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

/* ---------- catalogo ---------- */
const CATEGORIE = [
  { id: 'e4', nome: 'Lega' },
  { id: 'gym', nome: 'Gym Rerun' },
  { id: 'red', nome: 'Red' },
  { id: 'hooh', nome: 'Ho-Oh' },
  { id: 'raid', nome: 'Raid' }
];
const LISTA = { e4: 'elite4', gym: 'palestre', red: 'red', hooh: 'hooh' };
let CAT = { elite4: [], palestre: [], red: [], hooh: [], raid: [] };
let RAID = [];
const contesto = {};
function preparaCatalogo(cat) {
  CAT = cat || {};
  ['elite4', 'palestre', 'red', 'hooh', 'raid'].forEach(k => { CAT[k] = CAT[k] || []; });
  RAID = CAT.raid;
  for (const k in contesto) delete contesto[k];
  CAT.elite4.forEach((t, ti) => (t.guide || []).forEach((g, gi) => contesto[g.guida] = { sez: 'e4', team: t, ti, gi, regione: g.regione }));
  CAT.palestre.forEach((t, ti) => (t.guide || []).forEach((g, gi) => contesto[g.guida] = { sez: 'gym', team: t, ti, gi, regione: g.regione, indice: gi }));
  CAT.red.forEach((t, ti) => contesto[t.guida] = { sez: 'red', team: t, ti });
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

/* ---------- mappe ---------- */
const ALIAS_CITTA = { vermillion: 'vermilion' };
function citta(regione, chiave) {
  const m = WISP.mappe && WISP.mappe[regione];
  if (!m || !chiave) return null;
  let k = slug(String(chiave).replace(/_.*$/, ''));
  k = ALIAS_CITTA[k] || k;
  const nome = Object.keys(m.towns).find(t => slug(t) === k);
  return nome ? { chiave: nome, x: m.towns[nome][0], y: m.towns[nome][1] } : null;
}
/* punti: [{x, y, nome}] · modo 'giro' = tappe numerate, 'volo' = sei qui → destinazione */
function mappaSVG(regione, punti, modo) {
  const m = WISP.mappe && WISP.mappe[regione];
  punti = punti.filter(Boolean);
  if (!m || !punti.length) return '';
  const k = m.width / 430;   // le mappe vengono rimpicciolite: testi e segni crescono in proporzione
  let h = `<svg class="mappa-svg" viewBox="0 0 ${m.width} ${m.height}" role="img" style="--k:${k.toFixed(2)}">
    <defs><marker id="punta" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse"><path class="punta" d="M0 0 L10 5 L0 10 Z"/></marker></defs>
    <image href="img/${esc(m.image)}" width="${m.width}" height="${m.height}"/>`;
  if (punti.length > 1) {
    // la freccia si ferma prima della destinazione, così non copre il punto
    const accorcia = (a, b, d) => { const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 1; return { x: b.x - dx / l * d, y: b.y - dy / l * d }; };
    const tratti = punti.slice(1).map((b, i) => { const a = punti[i]; const f = accorcia(a, b, (modo === 'giro' ? 15 : 13) * k); return `${a.x},${a.y} ${f.x.toFixed(1)},${f.y.toFixed(1)}`; });
    tratti.forEach(t => { h += `<polyline class="rotta-traccia" points="${t}"/>`; });
    tratti.forEach(t => { h += `<polyline class="rotta" points="${t}" marker-end="url(#punta)"/>`; });
  }
  if (modo === 'giro') {
    if (punti[0]) h += `<circle class="anello" cx="${punti[0].x}" cy="${punti[0].y}" r="${12 * k}"/>`;
    punti.forEach((p, i) => { h += `<circle class="tappa" cx="${p.x}" cy="${p.y}" r="${12 * k}"/><text class="tappa-n" x="${p.x}" y="${p.y}" style="font-size:${13 * k}px">${i + 1}</text>`; });
  } else {
    const a = punti[0], b = punti[punti.length - 1];
    if (punti.length > 1) h += `<circle class="anello" cx="${a.x}" cy="${a.y}" r="${9 * k}"/><circle class="qui" cx="${a.x}" cy="${a.y}" r="${7 * k}"/>` + etichetta(a.x, a.y, 'Sei qui', m, k);
    h += `<circle class="meta" cx="${b.x}" cy="${b.y}" r="${9 * k}"/>` + etichetta(b.x, b.y, b.nome, m, k);
  }
  return h + '</svg>';
}
function etichetta(x, y, testo, m, k = 1) {
  const w = (String(testo).length * 8.4 + 18) * k, alt = 26 * k;
  let lx = x + 14 * k, ly = y - alt - 8 * k;
  if (lx + w > m.width - 4) lx = x - 14 * k - w;
  if (ly < 4) ly = y + 12 * k;
  return `<g class="etichetta"><rect x="${lx}" y="${ly}" width="${w}" height="${alt}" rx="${8 * k}" style="stroke-width:${1.2 * k}"/><text x="${lx + 9 * k}" y="${ly + alt / 2}" style="font-size:${15 * k}px">${esc(testo)}</text></g>`;
}
/* la mappa compare solo con il cursore sopra il pulsante e sparisce appena esce */
function popupMappa(etichettaHtml, svg, legenda) {
  if (!svg) return `<span class="vola"><span class="grilletto">${etichettaHtml}</span></span>`;
  return `<span class="vola"><span class="grilletto">${etichettaHtml}</span><span class="popup">${svg}${legenda ? `<span class="legenda-mappa">${legenda}</span>` : ''}</span></span>`;
}
/* «position: fixed» si misura dalla finestra, a meno che un antenato abbia transform, filter o backdrop-filter
   (i riquadri di vetro): allora si misura da lui. Qui si trova quel riferimento, per compensarlo. */
function origineFissa(el) {
  for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
    const s = getComputedStyle(a);
    if (s.transform !== 'none' || s.filter !== 'none' || s.backdropFilter !== 'none' || s.perspective !== 'none'
      || /paint|layout|strict|content/.test(s.contain) || /transform|filter/.test(s.willChange)) {
      const r = a.getBoundingClientRect();
      return { x: r.left + a.clientLeft, y: r.top + a.clientTop };
    }
  }
  return { x: 0, y: 0 };
}
/* la mappa si apre dove c'è posto (sotto o sopra il pulsante) e, se non basta, si rimpicciolisce: resta sempre intera dentro la finestra */
function piazzaMappa(g) {
  const p = g.nextElementSibling;
  if (!p || !p.classList.contains('popup')) return;
  const M = 10, STACCO = 8, r = g.getBoundingClientRect();
  const alto = $('.barra').getBoundingClientRect().bottom + M, basso = innerHeight - M;
  let w = Math.min(470, innerWidth - 2 * M);
  p.style.position = 'fixed';
  p.style.width = w + 'px';
  let h = p.offsetHeight;
  const sotto = basso - r.bottom - STACCO, sopra = r.top - STACCO - alto;
  const giu = h <= sotto || sotto >= sopra;
  const svg = p.querySelector('.mappa-svg');
  let sopraTutto = false;
  if (h > (giu ? sotto : sopra) && svg) {
    // la mappa scala con la larghezza: si stringe finché ci sta in altezza (cornice e legenda restano uguali)
    const s = svg.getBoundingClientRect(), k = s.width / s.height;
    let nw = w - (h - (giu ? sotto : sopra)) * k;
    // accanto al pulsante verrebbe troppo piccola: si apre sopra tutto (il pulsante resta sotto il cursore, la mappa non prende il mouse)
    if (nw < 300) { sopraTutto = true; nw = w - Math.max(0, h - (basso - alto)) * k; }
    w = Math.max(220, nw);
    p.style.width = w + 'px';
    h = p.offsetHeight;
  }
  const x = Math.min(Math.max(r.left, M), innerWidth - w - M);
  const y = sopraTutto ? alto + Math.max(0, (basso - alto - h) / 2)
    : Math.max(alto, Math.min(giu ? r.bottom + STACCO : r.top - STACCO - h, basso - h));
  const o = origineFissa(p);
  p.style.left = (x - o.x) + 'px';
  p.style.top = (y - o.y) + 'px';
  p.style.transformOrigin = `${Math.round(r.left - x + 30)}px ${giu ? 'top' : 'bottom'}`;
}
// la mappa aperta (cursore sul pulsante): solo allora scorrere o ridimensionare la deve risistemare
let mappaAperta = null;
document.addEventListener('mouseover', e => { mappaAperta = e.target.closest('.vola > .grilletto'); if (mappaAperta) piazzaMappa(mappaAperta); });
const ripiazzaMappa = () => { if (mappaAperta && mappaAperta.isConnected && mappaAperta.matches(':hover')) piazzaMappa(mappaAperta); };
addEventListener('scroll', ripiazzaMappa, { passive: true });
addEventListener('resize', ripiazzaMappa);
/* città della palestra di un gruppo (dal nodeId della sua prima voce) */
function cittaGruppo(regione, gr) {
  const c = gr && gr.entries[0] && citta(regione, gr.entries[0].nodeId);
  return c ? { ...c, nome: L(gr.name) } : null;
}

/* ---------- viste ---------- */
const vista = $('#vista');
const FRECCIA = '<span class="freccia"><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></span>';
let restaQui = false;   // ridisegno dopo una modifica: niente animazione né ritorno in cima
/* il nome della gilda, ovunque compaia (anche dentro le guide): «willØwisp», la Ø rossa con alone bianco,
   il resto bianco con alone rosso. marchia() lo sistema nel testo già disegnato, senza toccare i dati delle guide. */
const MARCHIO = '<span class="marchio">will<span class="o">Ø</span>wisp</span>';
const RX_MARCHIO = /will[oøØ0]wisp/gi;
function marchia(el) {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: n => {
    RX_MARCHIO.lastIndex = 0;
    return RX_MARCHIO.test(n.data) && !n.parentElement.closest('.marchio, script, style, textarea, input') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
  } });
  const nodi = []; while (w.nextNode()) nodi.push(w.currentNode);
  nodi.forEach(n => { const t = document.createElement('template'); t.innerHTML = esc(n.data).replace(RX_MARCHIO, MARCHIO); n.replaceWith(t.content); });
}
/* dissolvenza morbida ma leggera: solo opacità (la fa la scheda grafica, niente copie della pagina vecchia).
   Non si sfuma la pagina intera: un contenitore semitrasparente spegne la sfocatura dei riquadri di vetro
   (backdrop-filter) e a fine dissolvenza il vetro «scatterebbe». Si sfumano i riquadri e il resto, ognuno per conto suo. */
const VETRO = '.voce, .nodo, details.info, .team-attuale, .lead, .avviso, .bottone, .navi-b, .cerca';
function dissolvi(el) {
  [...el.children].forEach(x => {
    if (!x.matches(VETRO) && x.querySelector(VETRO)) dissolvi(x);
    else x.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.25, .1, .25, 1)' });
  });
}
function mostra(html, briciole = [], casa = false) {
  const y = window.scrollY;
  vista.innerHTML = html;
  document.body.classList.toggle('a-casa', casa);
  $('#briciole').innerHTML = briciole.length
    ? briciole.map(([t, u]) => u ? `<a href="${u}">${esc(L(t))}</a>` : `<span>${esc(L(t))}</span>`).join('<span class="sep">›</span>')
    : '';
  marchia(vista); marchia($('#briciole'));
  if (restaQui) { window.scrollTo(0, y); vista.classList.add('fermo'); }
  else {
    vista.classList.remove('fermo');
    vista.querySelectorAll('.lista, .griglia').forEach(l => [...l.children].forEach((el, i) => el.style.setProperty('--i', i)));
    vista.focus({ preventScroll: true });
    // tornando indietro si riparte da dove si era (la posizione è salvata nella cronologia), altrimenti dall'alto
    const prima = history.state && history.state.y;
    window.scrollTo(0, prima || 0);
    dissolvi(vista);
  }
  const cerca = vista.querySelector('.cerca');
  if (cerca) cerca.addEventListener('input', () => filtra(cerca));
  vista.querySelectorAll('[data-copia]').forEach(b => b.addEventListener('click', () => copia(b)));
  pref.scrivi('ultima', location.hash);
}
/* posizione nella pagina: si salva nella cronologia quando si lascia la pagina (clic su un link) e mentre si scorre */
let attesaScroll, inCaricamento = false;
const salvaPosizione = () => { if (inCaricamento) return; try { history.replaceState({ ...(history.state || {}), y: Math.round(window.scrollY) }, ''); } catch { /* cronologia non disponibile */ } };
document.addEventListener('click', e => { if (e.target.closest('a[href^="#"], [data-prossima-regione]')) salvaPosizione(); }, true);
window.addEventListener('scroll', () => { clearTimeout(attesaScroll); attesaScroll = setTimeout(salvaPosizione, 120); }, { passive: true });
/* freccia per tornare indietro, in fondo alla pagina (sotto la prossima palestra / le scelte) */
const INDIETRO = '<button type="button" class="bottone indietro" data-indietro title="Indietro (Backspace)"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>Indietro</button>';
document.addEventListener('click', e => { if (e.target.closest('[data-indietro]')) history.back(); });
function filtra(input) {
  const q = slug(input.value);
  vista.querySelectorAll('[data-cerca]').forEach(el => { el.style.display = !q || el.dataset.cerca.includes(q) ? '' : 'none'; });
}
async function copia(b) {
  const testo = testoPaste(b.dataset.copia) || '';
  try { await navigator.clipboard.writeText(testo); } catch {
    const t = document.createElement('textarea'); t.value = testo; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove();
  }
  const vecchio = b.textContent; b.textContent = 'Copiato ✓'; setTimeout(() => { b.textContent = vecchio; }, 1400);
}

/* ---------- home in stile BattGuide: categoria → team attuale → regioni ---------- */
const TITOLI = {
  e4: ['Superquattro', 'Scegli la regione per vedere i passaggi'],
  gym: ['Gym Rerun', 'Le regioni nell\'ordine consigliato'],
  red: ['Red', 'Monte Argento · scegli la versione'],
  hooh: ['Ho-Oh', 'Torre Campana · rivincita settimanale'],
  raid: ['Raid', 'Boss leggendari ★6 per 4 giocatori']
};
const titoloCat = (cat, i) => ((CAT.titoli && CAT.titoli[cat]) || TITOLI[cat])[i] || TITOLI[cat][i];
const CAMPIONI = { kanto: 'gary', hoenn: 'wallace', unova: 'alder', sinnoh: 'cynthia', johto: 'lance' };
const listaTeam = cat => CAT[LISTA[cat]] || [];
function teamAttuale(cat) {
  const lista = listaTeam(cat);
  const id = pref.leggi('team.' + cat, '');
  return lista.find(t => t.id === id) || lista[0];
}
const elenco = nomi => { nomi = nomi.map(n => L(n)); return nomi.length > 1 ? nomi.slice(0, -1).join(', ') + ' e ' + nomi[nomi.length - 1] : nomi.join(''); };
const CC = 'catalogo.json';
function cardTeam(cat, t) {
  if (!t) return MOD ? `<div class="team-attuale">${piu(CC, [LISTA[cat]], 'Nuovo team', 'team-' + cat)}</div>` : '';
  const ti = listaTeam(cat).indexOf(t), p = [LISTA[cat], ti];
  const palline = (t.pokemon || []).map(x => `<span class="pallina" title="${esc(L(x))}">${imgSprite(x, '')}</span>`).join('');
  const cambia = listaTeam(cat).length > 1 || MOD ? `<a class="cambia" href="#/team/${cat}">⇄ Cambia</a>` : '';
  return `<div class="team-attuale"><div class="riga1">${spriteEd(t.icona, 'sprite', CC, [...p, 'icona'])}<div><div class="etichetta-p">Team attuale</div><div class="nome"${ed(CC, [...p, 'nome'], 'riga')}>${esc(t.nome)}</div>
    ${t.variante || MOD ? `<div class="etichetta-p" style="color:var(--tenue)"${ed(CC, [...p, 'variante'], 'riga')}>${esc(t.variante || (MOD ? '＋ variante' : ''))}</div>` : ''}</div>${cambia}</div>
    <div class="palline"${ed(CC, [...p, 'pokemon'], 'squadra')}>${palline || (MOD ? '<span class="ed-vuoto">＋ Pokémon del team</span>' : '')}</div></div>`;
}
function vistaHome(cat) {
  cat = CATEGORIE.some(c => c.id === cat) ? cat : pref.leggi('categoria', 'e4');
  pref.scrivi('categoria', cat);
  const schede = CATEGORIE.map(c => `<a class="scheda-cat${c.id === cat ? ' attiva' : ''}" href="#/c/${c.id}">${c.nome}</a>`).join('');
  let corpo = '';
  if (cat === 'e4' || cat === 'gym') {
    const t = teamAttuale(cat), ti = listaTeam(cat).indexOf(t);
    corpo += cardTeam(cat, t);
    // il Pokepaste del team scelto, da consultare prima di partire (colori come nelle sue guide)
    if (t) { colAttivo = t.guide && t.guide[0] ? coloriPer(t.guide[0].guida) : null; corpo += pannelloPaste(t.id, t.pokepaste, 'Pokepaste del team', '', {}, t); }
    corpo += `<h2>Regioni</h2><div class="lista opzioni">`;
    corpo += (t ? t.guide : []).map((g, i) => {
      const gruppi = g.gruppi || [];
      const ritratto = cat === 'e4' ? CAMPIONI[g.regione] : (gruppi[0] && gruppi[0].ritratto);
      return `<a class="voce regione${cat === 'gym' && i === 0 ? ' primaria' : ''}" href="${href('g', g.guida)}">${imgRitratto(ritratto, 'ritratto campione')}
        <span class="corpo"><span class="titolo"${ed(CC, [LISTA[cat], ti, 'guide', i, 'regione'], 'regione')}>${cat === 'gym' ? `<span style="color:var(--cristallo-chiaro)">${i + 1}.</span> ` : ''}${L(REGIONI[g.regione] || g.regione)}</span>
        <span class="det">${esc(elenco(gruppi.map(x => x.nome)))}</span></span>${az(CC, [LISTA[cat], ti, 'guide', i], 'su giu del', { guida: g.guida })}${FRECCIA}</a>`;
    }).join('') + '</div>';
    if (t) corpo += piu(CC, [LISTA[cat], ti, 'guide'], 'Regione', 'regione-' + cat);
  } else if (cat === 'red' || cat === 'hooh') {
    corpo += `<div class="lista opzioni">${listaTeam(cat).map((t, ti) => `<a class="voce grande" href="${href('g', t.guida)}">${cat === 'red' && !MOD ? imgRitratto('red') : spriteEd(t.icona, 'sprite', CC, [LISTA[cat], ti, 'icona'])}
      <span class="corpo"><span class="titolo"><span${ed(CC, [LISTA[cat], ti, 'nome'], 'riga')}>${esc(L(t.nome))}</span></span>
      <span class="sprites-team"${ed(CC, [LISTA[cat], ti, 'pokemon'], 'squadra')}>${(t.pokemon || []).map(p => imgSprite(p, '')).join('') || (MOD ? '<span class="ed-vuoto">＋ Pokémon</span>' : '')}</span></span>${az(CC, [LISTA[cat], ti], 'su giu del', { guida: t.guida })}${FRECCIA}</a>`).join('')}</div>`;
    corpo += piu(CC, [LISTA[cat]], cat === 'red' ? 'Nuova versione di Red' : 'Nuovo team Ho-Oh', 'team-' + cat);
  } else if (cat === 'raid') {
    corpo += `<div class="lista opzioni">${RAID.map((r, ri) => `<a class="voce grande" href="${href('raid', r.id)}">${spriteEd(r.icona || r.boss, 'sprite', CC, ['raid', ri, 'icona'])}
      <span class="corpo"><span class="titolo"><span${ed(CC, ['raid', ri, 'boss'], 'riga')}>${esc(r.boss)}</span> <span style="color:var(--cristallo-chiaro);font-size:.8em"${ed(CC, ['raid', ri, 'stelle'], 'numero')}>${'★'.repeat(r.stelle || 0)}</span></span>
      <span class="det"><span${ed(CC, ['raid', ri, 'luogo'], 'riga')}>${esc(L(r.luogo || (MOD ? '＋ luogo' : '')))}</span> · ${r.strategie.length} ${r.strategie.length === 1 ? 'strategia' : 'strategie'}</span></span>${az(CC, ['raid', ri], 'su giu del')}${FRECCIA}</a>`).join('')}</div>`;
    corpo += piu(CC, ['raid'], 'Nuovo raid', 'raid');
  }
  mostra(`<div class="schede">${schede}</div><div class="titolone"><h1 style="--n:${titoloCat(cat, 0).length}"${ed(CC, ['titoli', cat, 0], 'riga', { base: TITOLI[cat] })}>${esc(titoloCat(cat, 0))}</h1><p${ed(CC, ['titoli', cat, 1], 'riga', { base: TITOLI[cat] })}>${esc(titoloCat(cat, 1))}</p></div>${corpo}`, [], true);
}
/* scelta del team per la categoria: viene ricordato */
function vistaSceltaTeam(cat) {
  const lista = listaTeam(cat);
  const attuale = teamAttuale(cat);
  const voci = lista.map((t, ti) => `<a class="voce grande${attuale && t.id === attuale.id ? ' primaria' : ''}" href="#/usa/${cat}/${encodeURIComponent(t.id)}">${spriteEd(t.icona, 'sprite', CC, [LISTA[cat], ti, 'icona'])}
    <span class="corpo"><span class="titolo"${ed(CC, [LISTA[cat], ti, 'nome'], 'riga')}>${esc(t.nome)}</span>${t.variante ? `<span class="det">${esc(t.variante)}</span>` : ''}
    <span class="sprites-team">${(t.pokemon || []).map(p => imgSprite(p, '')).join('')}</span></span>${az(CC, [LISTA[cat], ti], 'su giu del', { team: true })}${FRECCIA}</a>`).join('');
  mostra(`<div class="titolone"><h1>Scegli il team</h1><p>${esc(titoloCat(cat, 0))}</p></div><div class="lista opzioni">${voci}</div>${piu(CC, [LISTA[cat]], 'Nuovo team', 'team-' + cat)}<div class="azioni">${INDIETRO}</div>`, [[titoloCat(cat, 0), '#/c/' + cat], ['Team']]);
}

function vistaRaid(id) {
  const ri = RAID.findIndex(x => x.id === id), r = RAID[ri];
  if (!r) return vistaErrore('Raid non trovato.');
  const voci = r.strategie.map((s, si) => `<a class="voce grande" href="${href('g', 'raid_' + s.id)}">${spriteEd(s.icona, 'sprite', CC, ['raid', ri, 'strategie', si, 'icona'])}
      <span class="corpo"><span class="titolo"${ed(CC, ['raid', ri, 'strategie', si, 'nome'], 'riga')}>${esc(s.nome)}</span><span class="det"${ed(CC, ['raid', ri, 'strategie', si, 'det'], 'riga')}>${esc(s.det || (MOD ? '＋ descrizione' : ''))}</span></span>${az(CC, ['raid', ri, 'strategie', si], 'su giu del', { raid: s.id })}${FRECCIA}</a>`).join('');
  mostra(`<div class="testa">${spriteEd(r.icona || r.boss, 'sprite', CC, ['raid', ri, 'icona'])}<div><h1 class="titolo-raid"><span${ed(CC, ['raid', ri, 'boss'], 'riga')}>${esc(r.boss)}</span> <span class="stelle-raid" style="color:var(--cristallo-chiaro);font-size:.7em">${'★'.repeat(r.stelle || 0)}</span></h1><div class="det"${ed(CC, ['raid', ri, 'luogo'], 'riga')}>${esc(L(r.luogo || ''))}</div></div></div>
    <h2>Strategie</h2><div class="lista opzioni">${voci}</div>${piu(CC, ['raid', ri, 'strategie'], 'Strategia', 'strategia')}<div class="azioni">${INDIETRO}</div>`, [['Raid', '#/c/raid'], [r.boss]]);
}

/* pannello con i Pokepaste ricreati dentro l'app.
   Con «team» il pannello è quello del team scelto: in evidenza, con il nome del team e i suoi Pokémon già nel titolo. */
function pannelloPaste(chiave, url, titolo = 'Pokepaste del team', extra = '', extraSet = {}, team = null) {
  const testo = testoPaste(chiave);
  const modifica = MOD ? `<button type="button" class="bottone ed-apri"${ed('paste.json', [chiave], 'paste')}>✎ Modifica il Pokepaste</button>` : '';
  const classe = team ? 'info paste-team' : 'info';
  const sommario = team
    ? `<summary><span class="pt-testo"><span class="pt-etichetta">${esc(titolo)}</span><b>${esc(team.nome)}</b></span><span class="sprites-team">${(team.pokemon || []).map(p => imgSprite(p, '')).join('')}</span><span class="pt-apri">Apri</span></summary>`
    : `<summary>${esc(titolo)}</summary>`;
  if (!testo) return MOD || extra ? `<details class="${classe}"${MOD ? ' open' : ''}>${sommario}<div class="contenuto">${extra}${modifica ? `<div class="paste-azioni">${modifica}</div>` : ''}</div></details>` : '';
  const set = leggiPaste(testo);
  const col = colAttivo;
  const schede = set.map(s => {
    const righe = s.righe.map(r => { const [a, ...b] = r.split(':'); return b.length ? `<div class="riga">${esc(a)}: <span>${esc(b.join(':').trim())}</span></div>` : `<div class="riga"><span>${esc(r)}</span></div>`; }).join('');
    const c = colore(col, s.specie);
    return `<div class="set"><div class="set-testa">${imgSprite(s.specie, '')}<div><b${c ? ` style="color:${c}"` : ''}>${esc(s.nome)}</b>
      <span class="str">${esc(NOMI_TIPO[tipoDi(s.specie)] || '')}${s.strumento ? ' · @ ' + esc(s.strumento) : ''}</span></div></div>${righe}
      ${s.mosse.length ? `<ul>${s.mosse.map(m => `<li>${colora(m, col, col && col.specie.has(s.specie) ? s.specie : null)}</li>`).join('')}</ul>` : ''}${extraSet[slug(s.specie)] || ''}</div>`;
  }).join('');
  return `<details class="${classe}"${MOD ? ' open' : ''}>${sommario}<div class="contenuto">
    <div class="paste">${schede}</div>${extra}
    <div class="paste-azioni"><button class="bottone" data-copia="${esc(chiave)}">Copia il testo</button>${modifica}
    ${url ? `<a class="chip" href="${esc(url)}" target="_blank" rel="noopener">originale su pokepast.es</a>` : ''}</div></div></details>`;
}

function briciolaGuida(id, g) {
  const c = contesto[id] || {};
  if (c.sez === 'e4') return [[titoloCat('e4', 0), '#/c/e4'], [c.team.nome, '#/c/e4'], [REGIONI[c.regione] || c.regione, href('g', id)]];
  if (c.sez === 'gym') return [[titoloCat('gym', 0), '#/c/gym'], [c.team.nome, href('g', c.team.guide[0].guida)], [REGIONI[c.regione] || c.regione, href('g', id)]];
  if (c.sez === 'red') return [[titoloCat('red', 0), '#/c/red'], [c.team.nome, href('g', id)]];
  if (c.sez === 'hooh') return [[titoloCat('hooh', 0), '#/c/hooh'], [c.team.nome, href('g', id)]];
  if (c.sez === 'raid') return [['Raid', '#/c/raid'], [c.raid.boss, href('raid', c.raid.id)], [c.strategia.nome, href('g', id)]];
  return [[g.title, href('g', id)]];
}
/* striscia delle regioni nell'ordine consigliato del team */
function strisciaRegioni(id) {
  const c = contesto[id] || {};
  if (c.sez !== 'gym') return '';
  return `<div class="regioni">${c.team.guide.map((g, i) => `${i ? '<span class="sep">›</span>' : ''}<a class="${g.guida === id ? 'attuale' : ''}" href="${href('g', g.guida)}">${L(REGIONI[g.regione] || g.regione)}</a>`).join('')}</div>`;
}
/* in modalità modifica le guide dei raid si cambiano dal modulo dei turni (sono generate da lì) */
const docModificabile = id => id.startsWith('raid_') ? null : docGuida(id);
/* firma in fondo a ogni guida: le guide di BattGuide e dei raid sono tradotte dal team; quella della gilda è sua */
const firmaGuida = c => `<p class="firma-guida">${c.team && c.team.gilda ? 'Guida' : 'Traduzione'} a cura del team ${MARCHIO}</p>`;

function vistaGuida(id, g, gruppo) {
  const c = contesto[id] || {};
  const D = docModificabile(id);
  colAttivo = coloriPer(id);
  const bric = briciolaGuida(id, g);
  let h = `<h1${c.sez === 'raid' ? ' class="titolo-raid"' : ''}${ed(D, ['title'], 'riga')}>${esc(L(g.title))}</h1>`;
  h += strisciaRegioni(id);
  // il Pokepaste del team subito sotto il titolo (nelle Gym Rerun sta solo nella pagina della categoria, prima di partire)
  if (c.team && c.sez !== 'raid' && c.sez !== 'gym') h += pannelloPaste(c.team.id, c.team.pokepaste, 'Pokepaste del team', '', {}, c.team);
  if (MOD && !D) h += `<button type="button" class="bottone ed-apri ed-grande" data-raid="${esc(id.slice(5))}">✎ Modifica questo raid (turni, giocatori, testi)</button>`;
  if (g.lead || (MOD && D)) h += `<div class="lead"${ed(D, ['lead'])}>${g.lead ? markup(g.lead) : '<span class="ed-vuoto">＋ testo introduttivo</span>'}</div>`;
  if (g.warning) h += [].concat(g.warning).map((w, i) => `<div class="avviso"${ed(D, Array.isArray(g.warning) ? ['warning', i] : ['warning'])}>${markup(w)}</div>`).join('');
  else if (MOD && D) h += `<div class="avviso"${ed(D, ['warning'])}><span class="ed-vuoto">＋ avviso</span></div>`;
  // raid: le sezioni una alla volta (si aprono a esclusione e scorrono dentro): la pagina non si allunga
  if (c.sez === 'raid') h += `<div class="raid-sezioni">${sezioniRaid(id, g).replace(/<details class="/g, '<details name="raid" class="')}</div>`;
  else {
    if (g.info) h += g.info.map((s, i) => sezioneInfo(s, D, i)).join('');
    if (MOD && D) h += piu(D, ['info'], 'Sezione informativa', 'info');
  }
  if (g.legend) h += `<details class="info"${MOD ? ' open' : ''}><summary>Legenda</summary><div class="contenuto">${g.legend.map((l, i) => `<p><b${ed(D, ['legend', i, 'term'])}>${markup(l.term)}</b> — <span${ed(D, ['legend', i, 'meaning'])}>${markup(l.meaning)}</span>${az(D, ['legend', i], 'del')}</p>`).join('')}${piu(D, ['legend'], 'Voce della legenda', 'legenda')}</div></details>`;

  if (g.groups && g.groups.length) {
    if (gruppo != null && g.groups[gruppo]) {
      const gr = g.groups[gruppo];
      bric.push([gr.name]);
      h = `<div class="testa">${ritrattoEd(gr.portrait, 'ritratto grande', D, ['groups', gruppo, 'portrait'])}<div><h1${ed(D, ['groups', gruppo, 'name'], 'riga')}>${esc(L(gr.name))}</h1><div class="det">${esc(L(g.title))}</div></div></div>`;
      h += `<h2>Con cosa inizia l'avversario?</h2>`;
      if (gr.entries.length > 8) h += `<input class="cerca" type="search" placeholder="Cerca un Pokémon…" autofocus>`;
      h += `<div class="griglia opzioni">${gr.entries.map((e, i) => voceIngresso(id, e, i, null, D, ['groups', gruppo, 'entries', i])).join('')}</div>`;
      h += piu(D, ['groups', gruppo, 'entries'], 'Lead dell\'avversario', 'ingresso');
    } else {
      if (c.sez === 'gym') {
        const giro = mappaSVG(c.regione, g.groups.map(gr => cittaGruppo(c.regione, gr)), 'giro');
        h += popupMappa('🗺 Percorso consigliato', giro, 'Le palestre nell\'ordine consigliato per questo team.');
      }
      h += `<h2${ed(D, ['groupPrompt'], 'riga')}>${esc(L(g.groupPrompt || 'Scegli'))}</h2><div class="lista opzioni">`;
      h += g.groups.map((gr, i) => {
        const diretto = gr.entries.length === 1;
        const url = diretto && !MOD ? href('g', id, gr.entries[0].nodeId) : href('g', id, '@' + i);
        const icone = gr.pokemon ? `<span class="sprites-team">${gr.pokemon.map(p => imgSprite(p, '')).join('')}</span>` : '';
        const det = i === 0 && c.sez === 'gym' && !MOD ? 'Inizia da qui' : (gr.det || (diretto ? '' : `${gr.entries.length} possibili lead`));
        return `<a class="voce${i === 0 && c.sez === 'gym' ? ' primaria' : ''}" href="${url}" data-cerca="${slug(gr.name)}"><span class="num">${i + 1}</span>${ritrattoEd(gr.portrait, 'ritratto grande', D, ['groups', i, 'portrait'])}
          <span class="corpo"><span class="titolo"${ed(D, ['groups', i, 'name'], 'riga')}>${esc(L(gr.name))}</span>${det || MOD ? `<span class="det"${ed(D, ['groups', i, 'det'], 'riga')}>${esc(det || '＋ descrizione')}</span>` : ''}${icone}</span>${az(D, ['groups', i], 'su giu del')}${FRECCIA}</a>`;
      }).join('') + '</div>';
      h += piu(D, ['groups'], c.sez === 'gym' ? 'Palestra' : c.sez === 'e4' ? 'Membro' : 'Gruppo', 'gruppo');
    }
  } else if (g.entryPoints) {
    h += `<h2${ed(D, ['homePrompt'], 'riga')}>${esc(L(g.homePrompt || 'Scegli'))}</h2>`;
    if (g.entryPoints.length > 8) h += `<input class="cerca" type="search" placeholder="Cerca un Pokémon…" autofocus>`;
    h += `<div class="griglia opzioni">${g.entryPoints.map((e, i) => voceIngresso(id, e, i, null, D, ['entryPoints', i])).join('')}</div>`;
    h += piu(D, ['entryPoints'], 'Punto di partenza', 'ingresso');
  }
  h += `<div class="azioni">${INDIETRO}</div>`;
  h += firmaGuida(c);
  mostra(h, bric);
}
function voceIngresso(id, e, i, base, D, p) {
  const url = href('g', id, base ? base + '~' + e.nodeId : e.nodeId);
  return `<a class="voce" href="${url}" data-cerca="${slug(e.label)}">${e.portrait ? ritrattoEd(e.portrait, 'ritratto', D, p && [...p, 'portrait']) : spriteEd(e.label, 'sprite', null)}
    <span class="corpo"><span class="titolo"${ed(D, p && [...p, 'label'])}>${piano(e.label)}</span></span>${p ? az(D, p, 'del') : ''}${i < 9 && !MOD ? `<span class="tasto">${i + 1}</span>` : ''}</a>`;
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
/* righe di testo delle sezioni: «## » = sottotitolo, un link = pulsante */
const righeInfo = righe => (righe || []).map(r => {
  if (r.startsWith('## ')) return `<p class="riga-titolo">${markup(r.slice(3))}</p>`;
  if (/^https?:\/\//.test(r)) return `<p><a class="chip" href="${esc(r)}" target="_blank" rel="noopener">${/youtu/.test(r) ? 'Video' : 'Documento originale'}</a></p>`;
  return `<p>${markup(r)}</p>`;
}).join('');
/* tabella delle mosse dei raid: per ogni turno, di ogni giocatore lo sprite del Pokémon e la mossa; in fondo i PS del boss.
   Le mosse sono scritte «Pokémon — Mossa»: markup traduce e colora la frase intera, qui si tiene solo la parte della mossa. */
function tabellaTurni(t) {
  const cella = (testo, team) => {
    if (!testo || testo === '—') return '<td class="tt-poke"></td><td class="tt-mossa tt-vuota">—</td>';
    const i = testo.indexOf(' — ');
    const sinistra = i < 0 ? testo : testo.slice(0, i);
    // il Pokémon è il nome del team con cui comincia la cella (o il primo nome, se il team non c'è)
    const poke = team.find(p => sinistra.startsWith(p)) || (sinistra.match(/^[A-Z][\w.'-]+(?: [A-Z][\w.'-]+)?/) || [''])[0];
    const nota = sinistra.slice(poke.length).trim();
    let mossa;
    if (i < 0) mossa = markup(testo.slice(poke.length).trim() || testo);
    else { const html = markup(testo), j = html.indexOf(' — '); mossa = j < 0 ? html : html.slice(j + 3); }
    const sprite = poke ? imgSprite(poke, 'tt-sprite', ` title="${esc(L(poke))}"`) : '';
    return `<td class="tt-poke">${sprite}</td><td class="tt-mossa">${mossa}${i >= 0 && nota ? `<small>${markup(nota)}</small>` : ''}</td>`;
  };
  return `<div class="scroll-x tt-scorri"><table class="tabella-mosse"><thead><tr><th>Turno</th>${t.pos.map(p => `<th colspan="2">${esc(p)}</th>`).join('')}<th>PS boss</th></tr></thead>
    <tbody>${t.righe.map((r, k) => `<tr><th scope="row">T${esc(String(r.n))}</th>${r.mosse.map((m, q) => cella(m, t.team[q] || [])).join('')}<td class="tt-ps">${k === 0 ? imgSprite(t.boss, 'tt-sprite', ` title="${esc(L(t.boss))}"`) : ''}${esc(r.hp)}</td></tr>`).join('')}</tbody></table></div>`;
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
  return `<details class="info"${MOD ? ' open' : ''}><summary><span${modificabile ? ed(D, ['info', i, 'titolo'], 'riga') : ''}>${esc(L(s.titolo))}</span>${modificabile ? az(D, ['info', i], 'su giu del') : ''}</summary><div class="contenuto">${corpo}</div></details>`;
}

/* ---------- raid: sezioni sempre nello stesso ordine e con gli stessi nomi, per tutte le strategie ----------
   Luogo e requisiti · Avversari e meccaniche · Crediti · Pokepaste P1–P4 (con le build di quella posizione) · Checklist */
const SEZIONI_RAID = [
  ['luogo', 'Luogo e requisiti', /luogo|requisit|arrivare/i],
  ['avversari', 'Avversari e meccaniche', /meccanic|avversari/i],
  ['crediti', 'Crediti', /credit/i],
  ['checklist', 'Checklist', /checklist|note/i]
];
/* parti larghe (tabella delle mosse): col mouse si scorrono di lato trascinandole (sul touch scorrono già da sole) */
const LARGHE = '.scroll-x';
let trascino = null;
document.addEventListener('mousedown', e => {
  const el = e.button === 0 && e.target.closest(LARGHE);
  if (!el || el.scrollWidth <= el.clientWidth + 2) return;
  trascino = { el, x: e.clientX, sl: el.scrollLeft, mosso: false };
});
document.addEventListener('mousemove', e => {
  if (!trascino) return;
  const d = e.clientX - trascino.x;
  if (Math.abs(d) > 4) { trascino.mosso = true; trascino.el.classList.add('trascina'); }
  if (trascino.mosso) { trascino.el.scrollLeft = trascino.sl - d; e.preventDefault(); }
});
document.addEventListener('mouseup', () => { if (trascino) { const t = trascino; t.el.classList.remove('trascina'); trascino = null; if (t.mosso) document.addEventListener('click', ev => { ev.stopPropagation(); ev.preventDefault(); }, { capture: true, once: true }); } });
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
  const pannello = (titolo, voci) => voci.length ? `<details class="info"${MOD ? ' open' : ''}><summary>${esc(L(titolo))}</summary><div class="contenuto">${voci.map(v => blocco(v, voci.length > 1)).join('')}</div></details>` : '';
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

/* indice del gruppo (palestra / membro del Superquattro) a cui appartiene l'ultimo ingresso del percorso */
function gruppoCorrente(g, percorso) {
  let ultimo = -1;
  percorso.forEach(nid => (g.groups || []).forEach((gr, gi) => { if (gr.entries.some(e => e.nodeId === nid)) ultimo = gi; }));
  return ultimo;
}

function vistaNodo(id, g, percorso) {
  const c = contesto[id] || {};
  const D0 = docModificabile(id);
  colAttivo = coloriPer(id);
  const nodi = g.nodes || {};
  const nodoId = percorso[percorso.length - 1];
  const n = nodoId === '!fine' ? { id: '!fine', title: 'Nessuna di queste situazioni: si prosegue', steps: [], branch: null } : nodi[nodoId];
  if (!n) return vistaErrore('Passaggio non trovato: ' + nodoId);
  // chi agisce in questo passaggio (tenendo conto di chi è entrato nei passaggi prima): decide i colori di mosse e Pokémon
  const singolo = ['e4', 'red', 'hooh'].includes(c.sez) && c.team && c.team.pokemon && c.team.pokemon.length ? [c.team.pokemon[0]] : [];
  contestoNodo = analizzaNodo(n, colAttivo, percorso.slice(0, -1).map(x => nodi[x]).filter(Boolean), singolo);
  const D = nodoId === '!fine' ? null : D0, P = ['nodes', nodoId];
  const bric = briciolaGuida(id, g);
  const gi = gruppoCorrente(g, percorso);
  const gr = gi >= 0 ? g.groups[gi] : null;
  const qui = c.sez === 'gym' && gr ? cittaGruppo(c.regione, gr) : null;

  const etichette = percorso.map((nid, i) => {
    if (i === 0) return etichettaIngresso(g, nid) || '';
    const prec = nodi[percorso[i - 1]];
    const o = prec && prec.branch && (prec.branch.options || []).find(o => o.nodeId === nid);
    if (nid === '!fine') return 'Prosegui';
    return o ? o.label : (etichettaIngresso(g, nid) || '');
  });
  let h = gr && gr.portrait
    ? `<div class="testa">${imgRitratto(gr.portrait, 'ritratto grande')}<div><h1>${esc(L(gr.name))}</h1><div class="det">${esc(L(g.title))}</div></div></div>`
    : `<h1${c.sez === 'raid' ? ' class="titolo-raid"' : ''}>${esc(L(g.title))}</h1>`;
  h += strisciaRegioni(id);
  if (MOD && !D0) h += `<button type="button" class="bottone ed-apri ed-grande" data-raid="${esc(id.slice(5))}">✎ Modifica questo raid (turni, giocatori, testi)</button>`;
  // nei raid niente pastiglie del percorso (ripeterebbero solo «Turno 2 →, Turno 3 →…»): ci sono le frecce fra i turni
  if (c.sez === 'raid') {
    const b0 = n.branch, avanti = b0 && (b0.options || []).find(o => /^(Turno\s+\d+|Raid completato)/i.test(o.label));
    const prima = percorso.length > 1 ? href('g', id, percorso.slice(0, -1).join('~')) : href('g', id);
    h += `<div class="turni-nav"><a class="tn-b" href="${prima}" data-tasto="ArrowLeft" title="Turno prima (←)">‹</a>
      <span class="tn-et">${esc(piano(n.title || ''))}</span>
      ${avanti ? `<a class="tn-b" href="${href('g', id, percorso.join('~') + '~' + avanti.nodeId)}" data-tasto="ArrowRight" title="${esc(piano(avanti.label))} (→)">›</a>` : '<span class="tn-b spento">›</span>'}</div>`;
  } else if (percorso.length > 1 && etichette.some(Boolean)) {
    h += `<div class="percorso">${etichette.map((t, i) => t ? `<a href="${href('g', id, percorso.slice(0, i + 1).join('~'))}">${piano(t)}</a>` : '').join('')}</div>`;
  }
  h += `<section class="nodo">`;
  if (n.title || (MOD && D)) h += `<p class="nodo-titolo"${ed(D, [...P, 'title'])}>${n.title ? markup(n.title) : '<span class="ed-vuoto">＋ titolo del passaggio</span>'}</p>`;
  const lead = n.leadHint && c.sez === 'gym' && !MOD ? leadCon(n.leadHint) : '';
  if (lead) h += lead;
  else if (n.leadHint) h += `<p class="nodo-titolo">Lead: <span${ed(D, [...P, 'leadHint'])}>${markup(n.leadHint)}</span></p>`;
  h += `<ol class="passi">${renderPassi(n.steps || [], c, qui, g, D, [...P, 'steps'])}</ol>`;
  h += piu(D, [...P, 'steps'], 'Passo', 'passo');
  if ((n.notesAfter && n.notesAfter.length) || (MOD && D)) h += `<div class="note-dopo">${(n.notesAfter || []).map((s, i) => `<div class="passo note"><span class="t"${ed(D, [...P, 'notesAfter', i, 'text'])}>${testoPasso(s)}</span>${az(D, [...P, 'notesAfter', i], 'su giu del')}</div>`).join('')}${piu(D, [...P, 'notesAfter'], 'Nota finale', 'nota')}</div>`;
  h += `</section>`;

  const base = percorso.join('~');
  const b = n.branch;
  if (b && b.kind === 'goto' && b.nodeId) {
    h += `<div class="opzioni"><a class="voce" href="${href('g', id, base + '~' + b.nodeId)}"><span class="corpo"><span class="titolo">Continua →</span></span>${az(D, [...P, 'branch'], 'dest del', { goto: true })}</a></div>`;
  } else if (b && b.options && b.options.length) {
    if (b.prompt || (MOD && D)) h += `<p class="domanda"${ed(D, [...P, 'branch', 'prompt'], 'riga')}>${b.prompt ? markup(b.prompt) : '＋ domanda (es. «Com\'è andata?»)'}</p>`;
    // «prosegui» solo se le scelte sono casi che possono anche non capitare:
    // - tutte situazioni («Se … :»), oppure
    // - nelle Gym Rerun, varianti («vs LANTURN:», «Con PIOVISCHIO:», «Nessun …:») quando il passaggio ha già la sua
    //   strategia: la strada normale è quella del passaggio, le scelte servono solo se capita quel caso.
    //   (Nelle altre guide «vs Gengar veloce / lento» copre tutti i casi: lì resta la regola dei «Se …».)
    // Se la guida dice chi entra dopo, o le scelte coprono tutti i casi senza una strategia comune, il pulsante non serve.
    const pulito = l => String(l).replace(/\{[#\w][#\w ]*:([^}]*)\}/g, '$1').trim();
    const situazione = l => /^(⚠|se\b|if\b|nel caso|in caso|quando|qualora)/i.test(pulito(l));
    const variante = l => situazione(l) || /^(vs|con|nessun[oa]?|senza)\b/i.test(pulito(l));
    const haStrategia = (n.steps || []).some(s => s.kind === 'action' || s.kind === 'fly');
    const facoltative = b.options.every(o => situazione(o.label)) || (c.sez === 'gym' && haStrategia && b.options.every(o => variante(o.label)));
    const prosegue = g.groups && !g.noNext && gi >= 0 && facoltative;
    // nelle Gym Rerun (come BattGuide): le varianti «vs …» sono schede con gli avversari, e al posto di «prosegui»
    // c'è direttamente la palestra successiva
    const schede = c.sez === 'gym' && !MOD ? b.options.map((o, i) => schedaVs(href('g', id, base + '~' + o.nodeId), o.label, i)) : [];
    if (schede.some(Boolean)) {
      h += `<div class="opzioni vs-griglia">${b.options.map((o, i) => schede[i] || opzione(href('g', id, base + '~' + o.nodeId), o.label, i, o.portrait)).join('')}</div>`;
    } else {
      h += `<div class="opzioni${b.options.length > 4 ? ' griglia' : ''}">${b.options.map((o, i) => opzione(href('g', id, base + '~' + o.nodeId), o.label, i, o.portrait, '', D, [...P, 'branch', 'options', i])).join('')}</div>`;
    }
    h += piu(D, [...P, 'branch', 'options'], 'Situazione / scelta', 'opzione');
    if (prosegue && c.sez === 'gym') h += fineLinea(id, g, c, gi, qui, base, (n.steps || []).some(s => s.kind === 'fly'));
    else if (prosegue) h += `<div class="opzioni">${opzione(href('g', id, base + '~!fine'), 'Nessuna di queste → prosegui', b.options.length, null, 'prosegui')}</div>`;
  } else {
    if (MOD && D) h += `<div class="ed-riga">${piu(D, [...P, 'branch', 'options'], 'Aggiungi una scelta dopo questo passaggio', 'opzione')}${piu(D, [...P, 'branch'], 'Collega a un passaggio esistente', 'collega')}</div>`;
    h += fineLinea(id, g, c, gi, qui, base, (n.steps || []).some(s => s.kind === 'fly'));
  }
  h += `<div class="azioni">${INDIETRO}`;
  if (n.restartNodeId) h += `<a class="bottone" href="${href('g', id, n.restartNodeId)}">↺ Ricomincia</a>`;
  h += `<a class="bottone inizio" href="${href('g', id)}"><svg viewBox="0 0 24 24"><path d="M4 5.5C6.5 4.3 9.3 4.3 12 6c2.7-1.7 5.5-1.7 8-.5V19c-2.5-1.2-5.3-1.2-8 .5-2.7-1.7-5.5-1.7-8-.5z"/><path d="M12 6v13.5"/></svg>Inizio ${c.sez === 'gym' ? 'regione' : 'guida'}</a></div>`;
  h += firmaGuida(c);
  mostra(h, bric);
}

/* fine di una linea: prossima palestra / prossimo membro / prossima regione */
function fineLinea(id, g, c, gi, qui, base, haVolo = false) {
  let h = '';
  const prossimo = !g.noNext && g.groups && gi >= 0 && gi < g.groups.length - 1 ? g.groups[gi + 1] : null;
  if (prossimo && c.sez === 'gym') {
    const dove = cittaGruppo(c.regione, prossimo);
    h += `<p class="domanda">Prossima palestra</p>`;
    // se il passaggio dice già «VOLA A …» (con la sua mappa), qui non lo si ripete
    if (qui && dove && qui.chiave === dove.chiave) h += popupMappa(`⟳ Stessa palestra: ${esc(L(prossimo.name))}`, '');
    else if (!haVolo) h += popupMappa(`✈ ${esc(L(prossimo.name))}`, mappaSVG(c.regione, [qui, dove], 'volo'), 'Passa col cursore per vedere dove volare.');
    h += `<div class="opzioni">${prossimo.entries.map(e => `<a class="voce primaria" href="${href('g', id, base + '~' + e.nodeId)}">${imgRitratto(prossimo.portrait, 'ritratto grande')}
      <span class="corpo"><span class="titolo">${esc(L(prossimo.name))}</span><span class="det">Continua la Gym Rerun</span></span>${FRECCIA}</a>`).join('')}</div>`;
  } else if (prossimo) {
    h += `<p class="domanda">Prossimo: ${esc(L(prossimo.name))}</p>`;
    if (prossimo.entries.length > 8) h += `<input class="cerca" type="search" placeholder="Cerca un Pokémon…">`;
    h += `<div class="opzioni griglia">${prossimo.entries.map((e, i) => voceIngresso(id, e, i, base)).join('')}</div>`;
  } else if (c.sez === 'gym') {
    const succ = c.team.guide[c.indice + 1];
    if (succ) {
      h += `<div class="opzioni"><a class="voce primaria grande" href="${href('g', succ.guida)}" data-prossima-regione="${esc(succ.guida)}">
        <span class="corpo"><span class="titolo">Prossima regione</span><span class="det">${L(REGIONI[succ.regione] || succ.regione)}</span></span>${FRECCIA}</a></div>`;
    } else {
      h += `<p class="fine">🏆 Gym Rerun completata!</p>`;
    }
  }
  return h;
}

/* Gym Rerun come BattGuide: «Lead con» coi loro sprite, le varianti «vs …» come schede con gli avversari */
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
function schedaVs(url, label, i) {
  const m = senzaColori(label).match(/^vs\.?\s+(.+?)\s*:?\s*$/i);
  if (!m) return null;
  const { alternative, resto } = pokemonDa(m[1]);
  if (!alternative.length) return null;
  const poke = alternative.map(c => `<span class="vs-coppia">${c.map(p => `<span class="vs-p">${imgSprite(p, 'vs-sprite')}<b>${esc(L(p))}</b></span>`).join('<span class="vs-e">+</span>')}</span>`).join('<span class="vs-o">o</span>');
  return `<a class="voce vs-carta" href="${url}"><span class="vs-et">VS</span><span class="vs-poke">${poke}</span>${resto ? `<span class="det">${esc(resto)}</span>` : ''}${i < 9 ? `<span class="tasto">${i + 1}</span>` : ''}</a>`;
}
function leadCon(leadHint) {
  const nomi = pokemonDa(senzaColori(leadHint).replace(/\s+(e|and)\s+|\s*,\s*/gi, ' + ')).alternative.flat();
  if (!nomi.length) return '';
  return `<div class="lead-con"><span class="lc-et">Lead con</span>${nomi.map(p => `<span class="lc-p">${imgSprite(p, 'lc-sprite')}<b${colore(colAttivo, p) ? ` style="color:${colore(colAttivo, p)}"` : ''}>${esc(L(p))}</b></span>`).join('')}</div>`;
}
function opzione(url, label, i, ritratto, cls = '', D, p) {
  return `<a class="voce ${cls}" href="${url}">${ritratto ? imgRitratto(ritratto) : ''}<span class="corpo"><span class="titolo"${ed(D, p && [...p, 'label'])}>${piano(label)}</span></span>${p ? az(D, p, 'su giu dest del') : ''}${i < 9 && !MOD ? `<span class="tasto">${i + 1}</span>` : ''}</a>`;
}
function etichettaIngresso(g, nid) {
  for (const gr of g.groups || []) {
    const e = gr.entries.find(e => e.nodeId === nid);
    if (e) return gr.entries.length === 1 ? gr.name : `${gr.name}: ${e.label}`;
  }
  const e = (g.entryPoints || []).find(e => e.nodeId === nid);
  return e ? e.label : null;
}

function testoPasso(s) {
  if (s.tooltip) return `<details class="tip"${MOD ? ' open' : ''}><summary>${markup((s.text || 'Nota').replace(/\s*\((hover to see|passa sopra per vedere)\)/i, ''))}</summary><div>${markup(s.tooltip)}</div></details>`;
  return markup(s.text || '');
}
function renderPassi(passi, c, qui, g, D, P) {
  let n = 0;
  return passi.map((s, i) => {
    const p = P && [...P, i], azioni = az(D, p, 'su giu tipo del');
    if (s.kind === 'conditional' && s.table) {
      const righe = s.table.rows.map(r => `<tr><td>${markup(r.move)}</td><td>${(r.targets || []).map(markup).join(', ')}</td></tr>`).join('');
      return `<li class="passo note"><span class="n">≡</span><span class="t" style="flex:1"${ed(D, p, 'tabella')}><table class="cond"><caption>${markup(s.table.title || '')}</caption>${righe}</table></span>${azioni}</li>`;
    }
    if (s.kind === 'fly') {
      const dest = citta(c.regione, s.flyTo);
      const gr = dest && (g.groups || []).find(x => { const t = cittaGruppo(c.regione, x); return t && t.chiave === dest.chiave; });
      if (dest) dest.nome = gr ? L(gr.name) : dest.chiave;
      return `<li class="passo action"><span class="n">✈</span><span class="t"${ed(D, p, 'passo')}>${popupMappa(markup(s.text), mappaSVG(c.regione, [qui, dest], 'volo'))}</span>${azioni}</li>`;
    }
    // il numero è il turno: solo le tue azioni lo prendono. «→ entra Mantine» è l'avversario (sotto il tuo turno, rientrato),
    // «+ Att. Speciale X» è il seguito del turno prima: così i turni non sembrano accavallati
    if (s.kind === 'action' && /^\s*(→|->|➔)\s*/.test(s.text || '')) {
      return `<li class="passo avversario"><span class="n">↳</span><span class="t"${ed(D, p, 'passo')}><span class="chi-avv">avversario</span> ${testoPasso({ ...s, text: s.text.replace(/^\s*(→|->|➔)\s*/, '') })}</span>${azioni}</li>`;
    }
    if (s.kind === 'action' && n > 0 && /^\s*\+\s*/.test(s.text || '')) {
      return `<li class="passo action seguito"><span class="n"></span><span class="t"${ed(D, p, 'passo')}>${testoPasso(s)}</span>${azioni}</li>`;
    }
    const segno = s.kind === 'action' || s.kind === 'mio' ? ++n : s.kind === 'warning' ? '!' : s.kind === 'setup' ? '•' : 'i';
    return `<li class="passo ${esc(s.kind)}"><span class="n">${segno}</span><span class="t"${ed(D, p, 'passo')}>${testoPasso(s)}</span>${azioni}</li>`;
  }).join('');
}

function vistaErrore(msg) {
  mostra(`<p class="vuoto">${esc(msg)}</p><div class="azioni">${INDIETRO}</div>`);
}

/* ---------- router ---------- */
async function instrada(fermo = false) {
  restaQui = fermo === true;
  inCaricamento = true;
  const parti = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  const [a, b, c] = parti;
  colAttivo = null;
  contestoNodo = null;
  ultimoCitato = null;
  campi.length = 0;
  try {
    if (!a) return vistaHome();
    if (a === 'c') return vistaHome(b);
    if (a === 'team') return vistaSceltaTeam(b);
    if (a === 'usa') { pref.scrivi('team.' + b, c); return location.replace('#/c/' + b); }
    if (a === 'raid') return b ? vistaRaid(b) : vistaHome('raid');
    if (a === 'e4') return vistaHome('e4');
    if (a === 'g' && b) {
      if (!restaQui) vista.innerHTML = '<p class="vuoto">Caricamento…</p>';
      const g = await caricaGuida(b);
      campi.length = 0;
      if (!c) return vistaGuida(b, g);
      if (c.startsWith('@')) return vistaGuida(b, g, +c.slice(1));
      return vistaNodo(b, g, c.split('~'));
    }
    vistaHome();
  } catch (e) {
    vistaErrore(e.message);
  } finally {
    restaQui = false;
    setTimeout(() => { inCaricamento = false; }, 60);
  }
}
window.addEventListener('hashchange', () => instrada());

/* la "prossima regione" porta direttamente alla prima palestra */
vista.addEventListener('click', async e => {
  const a = e.target.closest('[data-prossima-regione]');
  if (!a || MOD) return;
  e.preventDefault();
  const id = a.dataset.prossimaRegione;
  const g = await caricaGuida(id);
  const primo = g.groups && g.groups[0] && g.groups[0].entries[0];
  location.hash = primo ? href('g', id, primo.nodeId) : href('g', id);
});

/* ---------- tastiera ---------- */
document.addEventListener('keydown', e => {
  if (e.target.matches('input, textarea, select, [contenteditable]') || e.ctrlKey || e.altKey || e.metaKey) return;
  if (document.querySelector('.ed-pannello, .finestrella')) return;
  if (e.key >= '1' && e.key <= '9') {
    const scelte = [...vista.querySelectorAll('.opzioni > a.voce')].filter(el => el.style.display !== 'none');
    const el = scelte[+e.key - 1];
    if (el) { e.preventDefault(); el.click(); }
  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    const el = vista.querySelector(`[data-tasto="${e.key}"]`);
    if (el) { e.preventDefault(); el.click(); }
  } else if (e.key === 'Backspace') { e.preventDefault(); history.back(); }
  else if (e.key === 'Home') { salvaPosizione(); location.hash = '#/'; }
});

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
      if (p === 'TUTTI') pos.forEach(q => steps.push({ kind: 'action', text: `${q} · ${mosse[q] || '—'}` }));
      else {
        steps.push({ kind: 'mio', text: mosse[p] || '— (niente da fare / già KO)' });
        pos.filter(q => q !== p).forEach(q => steps.push({ kind: 'setup', text: `${q} · ${mosse[q] || '—'}` }));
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

/* ---------- avvio ---------- */
async function aggiornaDaGitHub(token) {
  try {
    if (await Dati.sincronizza(token)) { await preparaDati(); instrada(true); avviso('Guide aggiornate ✓'); }
  } catch { /* offline: si usa la copia salvata */ }
}
/* i pacchetti fino alla 1.1.0 hanno il launcher (finestra, cristallo, aggiornamenti) dentro tools\avvia.ps1, e quello
   non si aggiorna da solo: la pagina nuova arriva, la finestra no. Chi ce l'ha lo scopre qui e riscarica il pacchetto. */
let launcherNuovo = false;
if (ospite) setTimeout(() => {
  if (!launcherNuovo) avviso('La tua copia di willØwisp app è vecchia: scarica di nuovo il pacchetto da Discord ed estrailo al posto di quello vecchio, così si aggiorneranno da sole anche la finestra e il cristallo.', 15000);
}, 8000);
/* «Novità»: la prima volta che l'app parte con una versione nuova, l'elenco di cosa è cambiato (da novita.json).
   Una volta sola per versione, e solo a chi aveva già l'app (chi la installa adesso non ha niente di «nuovo» da vedere). */
async function novita(v) {
  const vista = pref.leggi('novita', '');
  if (vista === v) return;
  pref.scrivi('novita', v);
  if (!vista && !pref.leggi('ultima', '')) return;
  let voci;
  try { voci = (await (await fetch('novita.json', { cache: 'no-store' })).json())[v]; } catch { return; }
  if (!voci || !voci.length) return;
  const f = document.createElement('div');
  f.className = 'finestrella-sfondo novita-sfondo';
  f.innerHTML = `<div class="finestrella novita" role="dialog" aria-label="Novità"><div class="fs-testa"><span><span class="nv-et">Novità</span> versione ${esc(v)}</span></div>
    <div class="fs-corpo"><ul>${voci.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>
    <div class="fs-piede"><button type="button" class="bottone primario">Ho capito</button></div></div>`;
  const chiudi = () => { f.remove(); document.removeEventListener('keydown', tasto, true); };
  const tasto = e => { if (e.key === 'Escape' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); chiudi(); } };
  f.addEventListener('click', e => { if (e.target === f || e.target.closest('.fs-piede .bottone')) chiudi(); });
  document.addEventListener('keydown', tasto, true);
  document.body.appendChild(f);
  marchia(f);
}
/* versione nuova dell'app scaricata dal launcher: si ricarica subito, se non si sta modificando qualcosa */
if (ospite) ospite.addEventListener('message', e => {
  let m = {}; try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
  // chiusa nel cristallo la pagina resta viva: si fermano le animazioni, così non lavora per niente (nemmeno mentre si gioca)
  if (m.t === 'visibile') { document.documentElement.classList.toggle('in-pausa', !m.v); return; }
  if (m.t === 'launcher') { launcherNuovo = true; if (m.opacita) trasparenza(); return; }
  if (m.t !== 'app-aggiornata') return;
  if (MOD || document.querySelector('.finestrella-sfondo')) { avviso(`App aggiornata alla versione ${m.versione}: sarà attiva al prossimo avvio.`, 5000); return; }
  avviso(`App aggiornata alla versione ${m.versione} ✓`, 2000);
  setTimeout(() => ospite.postMessage(JSON.stringify({ t: 'ricarica-ora' })), 1400);
});
/* quello che serve a modifica.js */
WISP.app = {
  Dati, CONFIG, campi, contesto, LISTA, REGIONI, CATEGORIE, TITOLI, FAMIGLIE, NOMI_TIPO,
  get CAT() { return CAT; }, get MOD() { return MOD; }, set MOD(v) { MOD = v; },
  esc, slug, href, markup, imgSprite, imgRitratto, fileSprite, avviso, instrada, preparaDati, caricaGuida, docGuida, preparaCatalogo,
  ospite, aggiornaDaGitHub, coloriCache, espansi, citta,
  ridisegna() { coloriCache.clear(); preparaCatalogo(Dati.corrente('catalogo.json')); PASTE = Dati.corrente('paste.json') || {}; instrada(true); }
};
(async function avvio() {
  try { Object.assign(CONFIG, await (await fetch('config.json', { cache: 'no-store' })).json()); } catch { /* senza configurazione: niente GitHub */ }
  // la versione in fondo, nei crediti: chi ha problemi con gli aggiornamenti può dire quale ha
  try { const v = (await (await fetch('versione.json', { cache: 'no-store' })).json()).versione; $('#versione-app').textContent = 'v' + v; novita(v); } catch { /* niente */ }
  Dati.carica();
  Dati.inclusi['catalogo.json'] = { ...(WISP.catalogoBattGuide || {}), raid: WISP.catalogoRaid || [] };
  Dati.inclusi['paste.json'] = WISP.paste || {};
  try { await preparaDati(); } catch (e) { vistaErrore('Dati non disponibili: ' + e.message); return; }
  // all'avvio riapre l'ultima pagina usata
  const ultima = pref.leggi('ultima', '');
  if (!location.hash && ultima && ultima !== '#/') location.replace(ultima);
  else instrada();
  if (WISP.modifica) WISP.modifica.avvio();
  setTimeout(() => aggiornaDaGitHub(WISP.modifica && WISP.modifica.token()), 1200);
  setInterval(() => aggiornaDaGitHub(WISP.modifica && WISP.modifica.token()), 5 * 60 * 1000);
})();
