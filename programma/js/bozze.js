/* Guide preparate da Zefiro (o con tools/guida.mjs) e non ancora pubblicate.
   Stanno in bozze/<nome>.json, con l'elenco in bozze/elenco.json. Una bozza contiene le guide nuove e, per il catalogo, solo la cosa da
   aggiungere (team, regione, raid…): così si appoggia sul catalogo di adesso senza cancellare quello che altri hanno cambiato nel frattempo.
   applicaBozza è usata anche da tools/guida.mjs: il risultato dell'app e quello del controllo sono sempre uguali. */
'use strict';

function applicaBozza(cat, paste, b) {
  const c = b.catalogo, uguale = (x, y) => slug(x) === slug(y);
  if (c.raid) {
    cat.raid = cat.raid || [];
    let r = cat.raid.find(x => x.id === c.raid.id || uguale(x.boss, c.raid.boss));
    if (!r) cat.raid.push(r = { ...c.raid, strategie: [] });
    const i = r.strategie.findIndex(s => s.id === c.strategia.id);
    if (i < 0) r.strategie.push(c.strategia); else Object.assign(r.strategie[i], c.strategia);
  } else {
    const lista = cat[c.sezione] = cat[c.sezione] || [];
    let t = lista.find(x => x.id === c.team.id);
    if (!t) lista.push(t = {});
    Object.assign(t, c.team, c.team.usa || t.usa ? { usa: { ...t.usa, ...c.team.usa } } : {});
    for (const nuova of c.guide || (c.guida ? [c.guida] : [])) {   // una per regione: un documento può coprirne più di una
      t.guide = t.guide || [];
      const i = t.guide.findIndex(g => g.regione === nuova.regione);
      if (i < 0) t.guide.push(nuova); else t.guide[i] = nuova;
    }
  }
  Object.assign(paste, b.paste || {});
}

const Bozze = {
  viste() { try { return JSON.parse(pref.leggi('bozzeViste', '{}')); } catch { return {}; } },
  segna(b) { pref.scrivi('bozzeViste', JSON.stringify({ ...this.viste(), [b.nome]: b.quando })); },
  /* mette una bozza fra le modifiche da pubblicare (barra in basso: Annulla / Pubblica) e la apre */
  async prendi(nome) {
    const r = await fetch(`bozze/${encodeURIComponent(nome)}.json`, { cache: 'no-store' });
    if (!r.ok) throw new Error('Bozza non trovata: ' + nome);
    const b = await r.json(), pasteNuovi = {};
    Object.entries(b.documenti).forEach(([p, d]) => Dati.crea(p, d));
    await Dati.leggi('catalogo.json'); await Dati.leggi('paste.json');
    Dati.modifica('catalogo.json', cat => applicaBozza(cat, pasteNuovi, b));
    if (Object.keys(pasteNuovi).length) Dati.modifica('paste.json', p => Object.assign(p, pasteNuovi));
    this.segna(b);
    await preparaDati();
    if (location.hash === b.vai) instrada(); else location.hash = b.vai;
    return b;
  },
  /* per l'admin: all'avvio, se c'è una guida preparata e non ancora guardata, la propone */
  async controlla(finestra) {
    let elenco = [];
    try { const r = await fetch('bozze/elenco.json', { cache: 'no-store' }); if (r.ok) elenco = await r.json(); } catch { /* nessuna bozza */ }
    // prima si leggono le novità della versione, poi la proposta: mai due finestre insieme
    while (document.querySelector(".novita-sfondo")) await new Promise(ok => setTimeout(ok, 300));
    const viste = this.viste();
    for (const b of elenco.filter(x => viste[x.nome] !== x.quando)) {
      const scelta = await finestra({ titolo: 'Guida pronta da guardare', html: `<p><b>${esc(b.titolo)}</b><br>${esc(b.dove)}</p><p>${esc(b.riassunto || '')}</p><p class="ed-aiuto">Guardala nell'app: arriva alla gilda solo quando premi Pubblica.</p>`,
        bottoni: [{ t: 'Scarta', v: 'no' }, { t: 'Più tardi', v: null }, { t: 'Guarda', primario: true, v: 'si' }] });
      if (scelta === 'no') this.segna(b);
      if (scelta === 'si') { await this.prendi(b.nome); return true; }
    }
    return false;
  }
};
