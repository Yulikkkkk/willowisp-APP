/* L'app dentro la sua finestra: cristallo, trascinamento, bordi, trasparenza */
'use strict';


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
