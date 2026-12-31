// Aparelhos na rede: a ponte procura (ponte/marcas/achar.js) e aqui aparece a lista para tocar e conectar, sem digitar IP.
// Cada <div data-achar="grupos"> do index.html mostra os grupos que pedir: cor, camera, ptz e atem (a mesa de corte).
(() => {
  const TIT = { cor: 'Cor', camera: 'Câmeras', ptz: 'PTZ', atem: 'ATEM' }, ico = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICO = {
    cor: ico('<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/>'), camera: ico('<rect x="2.5" y="6" width="13" height="12" rx="2"/><path d="M15.5 10.5l6-3.5v10l-6-3.5"/>'),
    ptz: ico('<path d="M5 20h14M8 20v-3h8v3"/><circle cx="12" cy="10" r="6"/><circle cx="12" cy="10" r="2.2"/>'), atem: ico('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 15h2M11 15h2M15 15h2M7 10h2M11 10h2M15 10h2"/>'),
  };
  const el = (tag, props = {}, ...f) => { const e = Object.assign(document.createElement(tag), props); e.append(...f.filter((x) => x != null)); return e; };
  let o = null, est = null, ligada = false, velha = false, t = 0; const indo = new Set();

  function linha(x) {
    const usa = o.usado(x), vai = indo.has(x.id), d = el('div', { className: 'achLin' }), i = el('span', { className: 'achIco', innerHTML: ICO[x.grupo] });
    d.append(i, el('div', {}, el('b', { textContent: x.nome }), el('small', { textContent: x.fora ? `${x.host} · em outra faixa de IP: acerte o IP dela para conectar` : x.host + (x.senha ? ' · pede senha' : '') })));
    if (usa) { d.append(el('small', { className: 'achOk', textContent: 'Conectado' })); return d; } if (x.fora) return d; const bs = el('span', { className: 'achBt' }); d.append(bs);
    for (const m of x.marcas || [x.marca]) { const b = el('button', { textContent: vai ? 'Conectando…' : x.marcas ? o.marca(m) : 'Conectar', disabled: vai }); b.setAttribute('aria-label', `Conectar ${x.nome}${x.marcas ? ' como ' + o.marca(m) : ''} em ${x.host}`); b.onclick = async () => { indo.add(x.id); desenha(); try { await o.conecta({ ...x, marca: m }); } finally { indo.delete(x.id); desenha(); } }; bs.append(b); if (vai) break; }
    return d;
  }
  function desenha() {
    if (!o) return;
    for (const c of document.querySelectorAll('[data-achar]')) {
      const gs = c.dataset.achar.split(' '), l = (est?.lista || []).filter((x) => gs.includes(x.grupo)), anda = !!est?.rodando;
      const b = el('button', { textContent: anda ? 'Procurando…' : est?.em ? 'Procurar de novo' : 'Procurar na rede', disabled: anda || !est }); b.onclick = () => pede();
      const aviso = !ligada ? 'Ligue a ponte na aba Setup e depois toque em Procurar na rede: os aparelhos aparecem aqui.' : velha ? 'Esta ponte ainda não sabe procurar. Atualize a ponte e abra de novo.' : l.length ? '' : anda ? 'Procurando na rede da ponte…' : !est ? 'Falando com a ponte…' : !est.em ? 'Toque em Procurar na rede para ver os aparelhos. A busca pergunta à rede toda, então prefira fazer antes do ao vivo.' : c.dataset.vazio;
      const sig = JSON.stringify([aviso, anda, !!est, !!est?.em, l.map((x) => [x, o.usado(x), indo.has(x.id)])]); if (c.dataset.sig === sig) continue; c.dataset.sig = sig;
      const foco = c.contains(document.activeElement) ? document.activeElement.getAttribute('aria-label') : null;
      c.replaceChildren(el('div', { className: 'achCab' }, el('b', { textContent: 'Achados na rede' }), b), ...(aviso ? [el('p', { className: 'hint', textContent: aviso })] : []),
        ...gs.filter((g) => l.some((x) => x.grupo === g)).map((g) => el('div', { className: 'achGr' }, gs.length > 1 ? el('h4', { textContent: TIT[g] }) : null, ...l.filter((x) => x.grupo === g).map(linha))));
      if (foco) [...c.querySelectorAll('button')].find((x) => x.getAttribute('aria-label') === foco)?.focus();
    }
  }
  function pede() { if (ligada) o.send({ type: 'achar', forca: true }); }
  window.VMSAchar = {
    liga(x) { o = x; desenha(); }, desenha,
    entrou() { ligada = true; velha = false; clearTimeout(t); t = setTimeout(() => { if (ligada && !est) { velha = true; desenha(); } }, 4000); desenha(); }, // ponte antiga não manda a lista
    receber(d) { est = d; velha = false; desenha(); },
    caiu() { ligada = false; est = null; clearTimeout(t); desenha(); },
  };
})();
