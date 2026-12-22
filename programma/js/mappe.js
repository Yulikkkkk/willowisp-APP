/* Mappe delle regioni: percorso consigliato e voli */
'use strict';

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
function popupMappa(etichettaHtml, svg, legenda, classe = '') {
  if (!svg) return `<span class="vola"><span class="grilletto">${etichettaHtml}</span></span>`;
  return `<span class="vola"><span class="grilletto ${classe}">${etichettaHtml}</span><span class="popup">${svg}${legenda ? `<span class="legenda-mappa">${legenda}</span>` : ''}</span></span>`;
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
  let w = Math.min(p.classList.contains('popup-team') ? 430 : 470, innerWidth - 2 * M);
  p.style.position = 'fixed';
  // le misure scritte nello stile vengono ingrandite insieme alla pagina (Z): qui si ragiona in punti dello schermo e si divide quando si scrive
  p.style.width = w / Z + 'px';
  let h = p.getBoundingClientRect().height;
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
    p.style.width = w / Z + 'px';
    h = p.getBoundingClientRect().height;
  }
  const x = Math.min(Math.max(r.left, M), innerWidth - w - M);
  const y = sopraTutto ? alto + Math.max(0, (basso - alto - h) / 2)
    : Math.max(alto, Math.min(giu ? r.bottom + STACCO : r.top - STACCO - h, basso - h));
  const o = origineFissa(p);
  p.style.left = (x - o.x) / Z + 'px';
  p.style.top = (y - o.y) / Z + 'px';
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
