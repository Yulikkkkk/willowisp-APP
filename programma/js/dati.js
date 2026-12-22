/* Archivio dei dati (guide, raid, pokepaste, catalogo), impostazioni, avvisi */
'use strict';

const WISP = window.WISP = window.WISP || {};

/* ---------- utilità ---------- */
const $ = sel => document.querySelector(sel);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = s => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '');
const rxEsc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const href = (...parti) => '#/' + parti.map(p => encodeURIComponent(p)).join('/');
// impronta FNV-1a a 32 bit di un testo (sulle unità UTF-16, come la calcola tools\scrivi-inclusi.ps1)
const impronta = s => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); };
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
    // bozze già portate nei dati inclusi (tools\scrivi-inclusi.ps1 -Assorbi): se sono ancora quelle, coprirebbero i dati
    // nuovi, quindi si tolgono. Si riconoscono dall'impronta del testo: una bozza cambiata dopo resta.
    const ass = WISP.bozzeAssorbite || {};
    const via = Object.keys(ass).filter(p => this.bozza[p] && impronta(JSON.stringify(this.bozza[p])) === ass[p]);
    if (via.length) { via.forEach(p => delete this.bozza[p]); this.salvaBozza(); }
  },
  remoto() { return !!(this.indice && this.indice.file && this.indice.file['catalogo.json']); },
  /* i dati inclusi nell'app sono più nuovi della copia scaricata (scritti quando GitHub non era raggiungibile):
     valgono finché su GitHub non arriva una versione pubblicata dopo (l'indice ne ricorda la data) */
  inclusiPrima() { return !!WISP.datiInclusi && !(this.indice && this.indice.data && this.indice.data > WISP.datiInclusi); },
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
    if (this.inclusiPrima()) {
      if (!this.inclusi[p] && this.script(p)) await caricaScript(this.script(p)).catch(() => null);
      if (this.inclusi[p]) return this.mem[p] = this.inclusi[p];
    }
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
    const ultimo = await r.json(), sha = ultimo.sha, etag = r.headers.get('ETag');
    const data = ultimo.commit && ultimo.commit.committer && ultimo.commit.committer.date;
    if (sha === ind.sha) { this.salvaIndice({ ...ind, etag }); return false; }
    const t = await fetch(`https://api.github.com/repos/${CONFIG.repo}/git/trees/${sha}?recursive=1`, { headers: h, cache: 'no-store' });
    if (!t.ok) return false;
    const file = {};
    ((await t.json()).tree || []).forEach(e => { if (e.type === 'blob' && /\.json$/.test(e.path)) file[e.path] = e.sha; });
    const da = Object.keys(file).filter(p => ind.file[p] !== file[p]);
    for (let i = 0; i < da.length; i += 6) await Promise.all(da.slice(i, i + 6).map(p => this.scarica(p, sha)));
    try { const c = await caches.open('wisp-remoto'); for (const p of Object.keys(ind.file)) if (!file[p]) await c.delete('/remoto/' + p); } catch { /* niente cache */ }
    this.mem = {};
    this.salvaIndice({ sha, etag, file, data });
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
