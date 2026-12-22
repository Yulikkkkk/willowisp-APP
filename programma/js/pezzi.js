/* PEZZI DI GRAFICA: i modelli pronti da cui è fatta tutta l'app. Per una schermata nuova si usano questi, non si disegna niente da capo.
   Le immagini delle pietre stanno in grafiche/, le classi in stile/pietre.css (si scrive da solo) e in stile/pezzi.css.
   La pagina officina/catalogo.html li mostra tutti con il loro nome. */
'use strict';

/* con la penna il tocco su un testo lo cambia: per aprire la pagina c'è questa freccia (o il resto della pietra) */
const VAI = () => MOD ? '<span class="ed-vai" title="Apri questa pagina">➜</span>' : '';

const Pezzi = {
  giro: 0,
  /* classi della pietra d'ossidiana: tre lastre diverse a rotazione, così due righe vicine non sono mai uguali */
  ossidiana() { return `pietra ossidiana-${this.giro++ % 3 + 1}`; },
  piccola(scelta) { return `pietra piccola ${scelta ? 'scelta piccola-azzurro-1' : `piccola-ossidiana-${this.giro++ % 3 + 1}`}`; },

  /* TESTATA: il sigillo col fuoco fatuo, il titolo grande e la figura a destra.
     titolo, sotto: html · figura: html di un'immagine con classe «eroe» · lato: pulsantini accanto al sottotitolo
     lotta: durante un combattimento è bassa, così mosse e scelte si vedono senza scorrere */
  testata({ titolo, sotto = '', figura = '', lato = '', bassa = false, lotta = false }) {
    const scritta = titolo.replace(/<[^>]*>/g, ''), lungo = scritta.length > 15, parola = Math.max(6, ...scritta.split(/[\s-]+/).map(p => p.length));
    return `<header class="testata${figura ? ' con-figura' : ''}${bassa ? ' bassa' : ''}${lotta ? ' lotta' : ''}"><div class="testata-in">${figura}<h1${lungo ? ' class="lungo"' : ''} style="--l:${parola};--t:${scritta.length}">${titolo.replace(' · ', '<br>')}</h1>${sotto || lato ? `<div class="testata-riga">${sotto ? `<p>${sotto}</p>` : ''}${lato}</div>` : ''}</div></header>`;
  },
  /* LINGUETTE: una scelta sempre in vista (regioni, team, posizioni di un raid). voci: [{ testo, url, scelta, dato }] */
  linguette(voci, classe = '') {
    return voci.length > 1 ? `<nav class="linguette ${classe}">${voci.map(v => `<a class="${this.piccola(v.scelta)}" href="${v.url}"${v.scelta ? ' aria-current="true"' : ''}${v.attr || ''}>${v.testo}</a>`).join('')}</nav>` : '';
  },
  /* TAPPE: le facce degli allenatori di una regione, per saltare a uno con un tocco. voci: [{ ritratto, nome, url, scelta }] */
  tappe(voci) {
    return voci.length > 1 ? `<nav class="tappe">${voci.map(v => `<a class="${this.piccola(v.scelta)}" href="${v.url}" title="${esc(v.nome)}" aria-label="${esc(v.nome)}"${v.scelta ? ' aria-current="true"' : ''}>${imgRitratto(v.ritratto, 'faccia', ' data-faccia')}</a>`).join('')}</nav>` : '';
  },
  /* RIGA: una voce da toccare. figura: html (ritratto o sprite) · titolo, sotto: html · lato: html a destra (sprite) · dentro: html in più sotto */
  riga({ url, figura = '', titolo, sotto = '', lato = '', dentro = '', scelta = false, classe = '', attr = '', fine = '' }) {
    return `<a class="voce riga ${scelta ? 'pietra azzurro-1 scelta' : this.ossidiana()} ${classe}" href="${url}"${attr}>${figura}<span class="corpo"><span class="titolo">${titolo}</span>${sotto ? `<span class="det">${sotto}</span>` : ''}${dentro}</span>${lato ? `<span class="lato">${lato}</span>` : ''}${fine}${VAI()}</a>`;
  },
  /* CARTA: voce piccola in griglia, uno sprite e un nome */
  carta({ url, figura = '', titolo, attr = '', fine = '', classe = '' }) {
    return `<a class="voce carta ${this.ossidiana()} ${classe}${/[^\s<>]{10,}/.test(titolo.replace(/<[^>]*>/g, " ")) ? " lungo" : ""}" href="${url}"${attr}>${figura}<span class="corpo"><span class="titolo">${titolo}</span></span>${fine}${VAI()}</a>`;
  },
  /* MOSSA: la lastra nel colore del Pokémon che la usa. sopra: chi · nome: la mossa · dopo: «×2», «su Rotom», «+2 Att. Sp.» */
  mossa({ pokemon, sopra = '', nome, dopo = '', pietra = '', classe = '', attr = '' }) {
    const lungo = nome.length > 14 ? ' lunghissima' : nome.length > 9 ? ' lunga' : '';
    return `<span class="lastra pietra ${pietra || pietraDi(pokemon)} ${classe}"${attr}><span class="corpo"><small>${esc(L(sopra))}</small><b class="nome${lungo}">${esc(L(nome))}</b>${dopo ? `<i>${esc(dopo)}</i>` : ''}</span>${pokemon ? imgSprite(pokemon, 'pk') : ''}</span>`;
  },
  /* PULSANTINO */
  pulsante({ url, testo, attr = '' }) { return url ? `<a class="${this.piccola()}" href="${url}"${attr}>${testo}</a>` : `<button type="button" class="${this.piccola()}"${attr}>${testo}</button>`; },
  /* PANNELLO a scomparsa: titolo su una pietra piccola, contenuto libero */
  pannello({ titolo, contenuto, aperto = false, classe = '', attr = '' }) {
    return `<details class="info ${classe}"${aperto ? ' open' : ''}${attr}><summary class="${this.piccola()}">${titolo}</summary><div class="contenuto">${contenuto}</div></details>`;
  }
};

/* le facce nelle tappe: il ritratto è alto 80 px con aria sopra la testa; qui si misura dove comincia e lo si alza, una volta per immagine */
const altezzeFacce = new Map();
function inquadraFacce(el) {
  el.querySelectorAll('img[data-faccia]').forEach(m => {
    const metti = y => { m.style.top = (4 - y) + 'px'; m.style.clipPath = `inset(0 0 ${Math.max(0, 80 - y - 45)}px)`; m.style.visibility = ''; };
    if (altezzeFacce.has(m.src)) return metti(altezzeFacce.get(m.src));
    const misura = () => {
      let y = 8;
      try {
        const c = document.createElement('canvas'); c.width = c.height = 80;
        const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(m, 0, 0, 80, 80);
        const d = x.getImageData(0, 0, 80, 80).data;
        for (y = 0; y < 70; y++) { let piena = false; for (let i = y * 320 + 3; i < y * 320 + 320; i += 4) if (d[i] > 40) { piena = true; break; } if (piena) break; }
      } catch { /* immagine non leggibile: si usa la misura media */ }
      altezzeFacce.set(m.src, y); metti(y);
    };
    if (m.complete && m.naturalWidth) misura(); else m.addEventListener('load', misura, { once: true });
  });
}
