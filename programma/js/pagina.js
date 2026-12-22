/* La pagina: disegna una schermata (testata + contenuto), ricorda la posizione, torna indietro, cerca, copia */
'use strict';

const vista = $('#vista');
/* l'app segue la misura della finestra: quando è grande si ingrandisce tutto insieme (--z, usato in base.css), così non resta piccola in mezzo al vuoto.
   Sotto le misure normali non si rimpicciolisce: ci pensano gli stili, che stringono i pezzi ma lasciano i testi leggibili */
let Z = 1;
function misuraFinestra() {
  Z = Math.round(Math.min(1.6, Math.max(1, Math.min(innerWidth / 600, innerHeight / 760))) * 100) / 100;
  document.documentElement.style.setProperty('--z', Z);
}
misuraFinestra(); addEventListener('resize', misuraFinestra);
let restaQui = false;   // ridisegno dopo una modifica: niente ritorno in cima
/* il nome della gilda, ovunque compaia (anche dentro le guide): marchia() lo sistema nel testo già disegnato, senza toccare i dati */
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

/* disegna una schermata. testata: Pezzi.testata(…) · corpo: html · sezione: e4 | gym | red | hooh | raid (si accende nella barra in basso)
   casa: true nella prima schermata di una sezione (niente freccia per tornare indietro) */
function mostra({ testata = '', corpo = '', sezione = '', casa = false }) {
  const y = window.scrollY, aperti = restaQui ? [...vista.querySelectorAll('details')].map(d => d.open) : [];   // un aggiornamento in arrivo non chiude i pannelli che si stanno leggendo
  vista.innerHTML = testata + `<div class="pagina${testata ? '' : ' senza-testata'}">${corpo}</div>`;
  document.body.classList.toggle('a-casa', casa);
  document.querySelectorAll('#giu a').forEach(a => { const qui = a.dataset.sez === sezione; a.classList.toggle('qui', qui); a.toggleAttribute('aria-current', qui); });
  scritteFisse(); marchia(vista); inquadraFacce(vista); creditiApp();
  if (restaQui) {
    vista.querySelectorAll('details').forEach((d, i) => { if (aperti[i]) d.open = true; });
    window.scrollTo(0, y);
  }
  else {
    vista.focus({ preventScroll: true });
    // tornando indietro si riparte da dove si era (la posizione è salvata nella cronologia), altrimenti dall'alto
    window.scrollTo(0, (history.state && history.state.y) || 0);
    if (vista.animate) vista.animate([{ opacity: .25 }, { opacity: 1 }], { duration: 130, easing: 'ease-out' });
  }
  segnaScorsa();
  const cerca = vista.querySelector('.cerca');
  if (cerca) cerca.addEventListener('input', () => filtra(cerca));
  vista.querySelectorAll('[data-copia]').forEach(b => b.addEventListener('click', () => copia(b)));
  pref.scrivi('ultima', location.hash);
}
/* le parole fuori dalle pagine (barra in basso, Indietro, tasti): in index.html hanno data-testo="chiave" */
function scritteFisse() {
  document.querySelectorAll('[data-testo]').forEach(e => {
    const k = e.dataset.testo, t = scritta(k), nav = e.closest('a, button');
    e.innerHTML = nav ? scrittaMano(k) : scrittaEd(k);
    if (nav && nav.classList.contains('torna')) nav.setAttribute('aria-label', t);
  });
}
function vistaErrore(msg) {
  mostra({ corpo: `<p class="vuoto">${esc(msg)}</p><div class="azioni">${INDIETRO()}</div>` });
}
/* posizione nella pagina: si salva nella cronologia quando si lascia la pagina (clic su un link) e mentre si scorre */
let attesaScroll, inCaricamento = false;
const salvaPosizione = () => { if (inCaricamento) return; try { history.replaceState({ ...(history.state || {}), y: Math.round(window.scrollY) }, ''); } catch { /* cronologia non disponibile */ } };
/* l'intestazione è trasparente sopra la scena e diventa piena appena si scorre */
const segnaScorsa = () => document.body.classList.toggle('scorsa', window.scrollY > 24);
document.addEventListener('click', e => { if (e.target.closest('a[href^="#"], [data-prossima-regione]')) salvaPosizione(); }, true);
window.addEventListener('scroll', () => { segnaScorsa(); clearTimeout(attesaScroll); attesaScroll = setTimeout(salvaPosizione, 120); }, { passive: true });
/* tornare indietro: un solo comando, sempre nello stesso posto (in alto a sinistra). INDIETRO è per le pagine d'errore, dove è l'unica cosa da fare */
const INDIETRO = () => Pezzi.pulsante({ testo: scrittaMano('indietro'), attr: ' data-indietro title="Indietro (Backspace)"' });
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
  const vecchio = b.innerHTML; b.textContent = scritta('copiato'); setTimeout(() => { b.innerHTML = vecchio; }, 1400);
}
/* parti larghe (tabella delle mosse): col mouse si scorrono di lato trascinandole (sul touch scorrono già da sole) */
let trascino = null;
document.addEventListener('mousedown', e => {
  const el = e.button === 0 && e.target.closest('.scroll-x');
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
