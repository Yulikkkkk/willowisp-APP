/* Indirizzi (#/g/<guida>/<passaggio>), tastiera, aggiornamenti da GitHub, avvio dell'app */
'use strict';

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
    if (!a) return await vistaSezione();
    if (a === 'c') return await vistaSezione(b);
    if (a === 'team') return vistaSceltaTeam(b);
    if (a === 'usa') { pref.scrivi('team.' + b, c); return location.replace(casaTeam(b)); }
    if (a === 't') {   // un allenatore della sezione Trainers: subito la guida del team scelto
      const id = TRAINERS.includes(b) && guidaDiSezione(b);
      return id ? vistaGuida(id, await caricaGuida(id)) : vistaTrainers();
    }
    if (a === 'raid') return b ? await vistaRaid(b) : await vistaSezione('raid');
    if (a === 'e4') return await vistaSezione('e4');
    if (a === 'g' && b) {
      const g = await caricaGuida(b);
      campi.length = 0;
      if (!c) return vistaGuida(b, g);
      if (c.startsWith('@')) return vistaGuida(b, g, +c.slice(1));
      return vistaNodo(b, g, c.split('~'));
    }
    await vistaSezione();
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

/* sei qui: un tocco su un turno numerato (vedi segnaQui in passi.js) */
vista.addEventListener('click', e => {
  const p = e.target.closest('.nodo > .passi > .numerato');
  if (!p || MOD || e.target.closest('a, button, summary, .vola') || String(getSelection())) return;
  const i = segnaQui().indexOf(p);
  if (i < 0) return;
  seiQui.set(location.hash, seiQui.get(location.hash) === i ? -1 : i);
  segnaQui();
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
  // chiusa nel cristallo la pagina resta viva ma non ha niente che si muove: non lavora mentre si gioca
  if (m.t === 'visibile') return;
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
  ospite, aggiornaDaGitHub, coloriCache, espansi, citta, SCRITTE, inglesePaste, inglese,
  ridisegna() { coloriCache.clear(); preparaCatalogo(Dati.corrente('catalogo.json')); PASTE = Dati.corrente('paste.json') || {}; instrada(true); }
};
(async function avvio() {
  try { Object.assign(CONFIG, await (await fetch('config.json', { cache: 'no-store' })).json()); } catch { /* senza configurazione: niente GitHub */ }
  // la versione in fondo, nei crediti: chi ha problemi con gli aggiornamenti può dire quale ha
  try { const v = (await (await fetch('versione.json', { cache: 'no-store' })).json()).versione; $('#versione-app').textContent = 'v' + v; novita(v); } catch { /* niente */ }
  Dati.carica();
  // il catalogo incluso può avere già i suoi raid (scritto da tools\scrivi-inclusi.ps1): altrimenti quelli di dati/raid.js
  Dati.inclusi['catalogo.json'] = { raid: WISP.catalogoRaid || [], ...(WISP.catalogoBattGuide || {}) };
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
