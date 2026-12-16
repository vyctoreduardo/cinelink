// VMSLink · navegação: menu lateral, barra de baixo (ícones + REC) e detalhes da interface.
// Só usa o que já existe: as abas continuam sendo os botões de #tabs (app.js), aqui eles são acionados.
(() => {
  const $ = (id) => document.getElementById(id);
  const P = 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
  const I = {
    main: `<svg viewBox="0 0 24 24" ${P}><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M8 13h3M8 16h6"/><circle cx="16.5" cy="14.5" r="1.6" fill="currentColor" stroke="none"/></svg>`,
    lens: `<svg viewBox="0 0 24 24" ${P}><circle cx="12" cy="12" r="9"/><path d="M12 3l3.5 6.5M21 12l-6.5 1M16.5 19.5L12 14M7.5 19.5L9.5 13M3 12l6-1.5M7.5 4.5L11 10"/></svg>`,
    zoom: `<svg viewBox="0 0 24 24" ${P}><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><circle cx="12" cy="12" r="3"/></svg>`,
    exp: `<svg viewBox="0 0 24 24" ${P}><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/></svg>`,
    color: `<svg viewBox="0 0 24 24" ${P}><circle cx="12" cy="12" r="9"/><circle cx="12" cy="7.5" r="1.4"/><circle cx="7.8" cy="13.5" r="1.4"/><circle cx="16.2" cy="13.5" r="1.4"/><path d="M12 12v0"/></svg>`,
    rec: `<svg viewBox="0 0 24 24" ${P}><rect x="2.5" y="6" width="13" height="12" rx="2"/><path d="M15.5 10.5l6-3.5v10l-6-3.5"/></svg>`,
    mon: `<svg viewBox="0 0 24 24" ${P}><rect x="3" y="4" width="18" height="12" rx="1.5"/><path d="M9 20h6M12 16v4"/></svg>`,
    audio: `<svg viewBox="0 0 24 24" ${P}><path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"/></svg>`,
    atem: `<svg viewBox="0 0 24 24" ${P}><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>`,
    presets: `<svg viewBox="0 0 24 24" ${P}><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/></svg>`,
    slate: `<svg viewBox="0 0 24 24" ${P}><rect x="3" y="9" width="18" height="11" rx="1.5"/><path d="M3 9l1.5-4.5 16.5 0L21 9M8 4.5L6.5 9M13 4.5L11.5 9M18 4.5L16.5 9"/></svg>`,
    reclog: `<svg viewBox="0 0 24 24" ${P}><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.3" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1.3" fill="currentColor" stroke="none"/><circle cx="4.5" cy="18" r="1.3" fill="currentColor" stroke="none"/></svg>`,
    menu: `<svg viewBox="0 0 24 24" ${P}><path d="M4 7h16M4 12h16M4 17h16"/></svg>`,
  };
  const name = (t) => document.querySelector(`#tabs button[data-t="${t}"]`)?.textContent.trim() || t;
  const groups = [['Câmera', ['main', 'lens', 'zoom', 'exp', 'color', 'rec', 'mon', 'audio']], ['Produção', ['slate', 'reclog', 'presets']], ['Sistema', ['atem']]];
  const primary = ['main', 'lens', 'exp', 'color', 'rec'];
  const short = { main: 'Status', lens: 'Íris', exp: 'Exposição', color: 'Cor', rec: 'Gravação' };
  const go = (t) => document.querySelector(`#tabs button[data-t="${t}"]`)?.click();

  // menu lateral
  const side = $('side');
  const ver = $('ver')?.textContent || '';
  side.innerHTML = `<div class="sHead"><img src="icon.svg" alt=""><div><b>VMS<span>Link</span></b><small>${ver}</small></div></div>` +
    groups.map(([g, ts]) => `<h3>${g}</h3>` + ts.map((t) => `<button class="si" data-t="${t}">${I[t]}<span>${name(t)}</span></button>`).join('')).join('');
  const open = (on) => { document.body.classList.toggle('sideOpen', on); $('menuBtn')?.setAttribute('aria-expanded', on); };
  side.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (!b) return; go(b.dataset.t); open(false); });
  $('sideBg').onclick = () => open(false);
  $('menuBtn').innerHTML = I.menu;
  $('menuBtn').onclick = () => open(!document.body.classList.contains('sideOpen'));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });

  // barra de baixo: 3 ícones, REC no meio, 2 ícones e o menu
  const bnav = $('bnav');
  const left = ['main', 'lens', 'exp'], right = ['color', 'rec'];
  const ib = (t) => `<button data-t="${t}" aria-label="${name(t)}" title="${name(t)}">${I[t]}</button>`;
  bnav.innerHTML = left.map(ib).join('') + '<i id="recSlot" hidden></i>' + right.map(ib).join('') + `<button data-menu aria-label="Todas as seções" title="Todas as seções">${I.menu}</button>`;
  bnav.replaceChild($('rec'), $('recSlot'));
  bnav.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.id === 'rec') return; if (b.dataset.menu !== undefined) open(true); else go(b.dataset.t); });

  // marca a aba atual em todos os menus
  const mark = (t) => {
    document.querySelectorAll('#side .si,#bnav button[data-t]').forEach((b) => b.classList.toggle('sel', b.dataset.t === t));
    const more = bnav.querySelector('[data-menu]'); more.classList.toggle('sel', !primary.includes(t));
    window.scrollTo({ top: 0 });
  };
  $('tabs').addEventListener('click', (e) => { const t = e.target.dataset?.t; if (t) mark(t); });
  mark(document.querySelector('#tabs button.sel')?.dataset.t || 'main');

  // timecode na barra de baixo (copiado do topo) e altura da barra
  const dock = $('dock'), dTc = $('dTc'), dLbl = $('dTcLbl'), rb = dock.querySelector('.dtcRow');
  setInterval(() => {
    if (document.hidden) return;
    const tc = $('hTc')?.textContent; if (dTc.textContent !== tc) dTc.textContent = tc;
    const on = !!document.querySelector('#hud .tcc.rec'); rb.classList.toggle('on', on);
    const l = on ? '● GRAVANDO' : 'TIMECODE'; if (dLbl.textContent !== l) dLbl.textContent = l;
    // trilho azul até o ponto dos sliders visíveis
    document.querySelectorAll('section.act input[type=range],#sheet input[type=range]').forEach((r) => { const p = ((r.value - r.min) / ((r.max - r.min) || 1)) * 100 + '%'; if (r._p !== p) { r._p = p; r.style.setProperty('--p', p); } });
  }, 120);
  const dh = () => document.documentElement.style.setProperty('--dockH', dock.offsetHeight + 'px');
  addEventListener('resize', dh); dh(); setTimeout(dh, 300);
})();
