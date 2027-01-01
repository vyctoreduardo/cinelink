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
    nd: `<svg viewBox="0 0 24 24" ${P}><circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor" fill-opacity=".3" stroke="none"/><path d="M12 3.5v17"/></svg>`,
    color: `<svg viewBox="0 0 24 24" ${P}><circle cx="12" cy="12" r="9"/><circle cx="12" cy="7.5" r="1.4"/><circle cx="7.8" cy="13.5" r="1.4"/><circle cx="16.2" cy="13.5" r="1.4"/><path d="M12 12v0"/></svg>`,
    luts: `<svg viewBox="0 0 24 24" ${P}><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5M12 12v9"/></svg>`,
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
  const groups = [['Câmera', ['main', 'lens', 'zoom', 'exp', 'nd', 'color', 'luts', 'rec', 'mon', 'audio']], ['Produção', ['slate', 'reclog', 'presets']], ['Sistema', ['atem']]];
  const primary = ['main', 'lens', 'exp'];
  const short = { main: 'Status', lens: 'Íris', exp: 'Exposição', color: 'Cor', rec: 'Gravação' };
  const go = (t) => document.querySelector(`#tabs button[data-t="${t}"]`)?.click();


  const SI = {
    'Câmera': '<rect x="2.5" y="6" width="13" height="12" rx="2"/><path d="M15.5 10.5l6-3.5v10l-6-3.5"/>',
    'Gravação': '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5" fill="#000"/>',
    'Cartão': '<path d="M7 3h8l4 4v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"/><path d="M10 3v4M13 3v4M16 4.5V7"/>',
    'Tempo restante no cartão': '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M10 2h4"/>',
    'Codec': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
    'Resolução': '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/>',
    'FPS': '<path d="M4 15a8 8 0 1 1 16 0"/><path d="M12 15l4-5"/>',
    'Bateria': '<rect x="2.5" y="7" width="17" height="10" rx="2"/><path d="M22 11v2M6 10v4M9.5 10v4"/>',
    'Conexão': '<path d="M7 7l10 10-5 5V2l5 5L7 17"/>',
    'ID': '<path d="M9 4 7 20M17 4l-2 16M4 9h16M4 15h16"/>',
    'Tally': '<circle cx="12" cy="12" r="3"/><path d="M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7"/>',
    'Claquete': '<rect x="3" y="9" width="18" height="11" rx="1.5"/><path d="M3 9l1.5-4.5h16.5L21 9M8 4.5L6.5 9M13 4.5L11.5 9M18 4.5L16.5 9"/>',
    'Clipe': '<path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8z"/><path d="M14 3v5h5M10 12l4 2.5-4 2.5z"/>',
    'Último REC': '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  };
  const svgUrl = (inner) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='#000' stroke-width='1.9' stroke-linecap='round' stroke-linejoin='round'>${inner}</svg>`)}")`;
  const css = Object.entries(SI).map(([k, v]) => `.stGrid i[data-k="${k}"]{--m:${svgUrl(v)}}`).join('\n');
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  // fileira de ações redondas embaixo do cartão principal (como na referência)
  const qa = document.createElement('div'); qa.className = 'qa';
  const QA = [
    ['add', 'Câmera', '<path d="M12 5v14M5 12h14"/>', () => $('connect').click()],
    ['sync', 'Sincronizar', '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>', () => $('tcSync').click()],
    ['slate', 'Claquete', '<rect x="3" y="9" width="18" height="11" rx="1.5"/><path d="M3 9l1.5-4.5h16.5L21 9M8 4.5L6.5 9M13 4.5L11.5 9M18 4.5L16.5 9"/>', () => go('slate')],
    ['log', 'Registro', '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor" stroke="none"/>'],
  ];
  QA[3][3] = () => go('reclog');
  qa.innerHTML = QA.map(([id, l, p]) => `<div><button class="qb qb-${id}" aria-label="${l}"><svg viewBox="0 0 24 24" ${P}>${p}</svg></button><small>${l}</small></div>`).join('');
  qa.querySelectorAll('button').forEach((b, i) => b.onclick = QA[i][3]);
  const tg = document.querySelector('#t-main .tcgrid'); tg?.after(qa);
  const hc = document.createElement('span'); hc.className = 'heroCam'; tg?.append(hc);

  // chip "usuário" no topo: logo + nome numa pílula
  const logo = document.querySelector('header .hLogo'), h1 = document.querySelector('header h1');
  if (logo && h1) { const u = document.createElement('div'); u.className = 'uPill'; logo.before(u); u.append(logo, h1); }
  // títulos de seção com atalho amarelo (como "View all")
  const sec = (el, title, link, t) => { if (!el) return; const d = document.createElement('div'); d.className = 'secHd'; d.innerHTML = `<b>${title}</b><button>${link}</button>`; d.querySelector('button').onclick = () => go(t); el.before(d); };
  sec($('statusOne'), 'Câmera', 'Ajustes', 'exp');
  const rh = document.querySelector('#t-main #daySum')?.closest('.card')?.querySelector('h2');
  if (rh) { const b = document.createElement('button'); b.className = 'seeAll'; b.textContent = 'Ver tudo'; b.onclick = () => go('reclog'); rh.append(b); }

  // menu lateral
  const side = $('side');
  const ver = $('ver')?.textContent || '';
  side.innerHTML = `<div class="sHead"><img src="${document.querySelector('.hLogo').getAttribute('src')}" alt=""><div><b>VMS<span>Link</span></b><small>${ver}</small></div></div>` +
    groups.map(([g, ts]) => `<h3>${g}</h3>` + ts.map((t) => `<button class="si" data-t="${t}">${I[t]}<span>${name(t)}</span></button>`).join('')).join('');
  const open = (on) => { document.body.classList.toggle('sideOpen', on); $('menuBtn')?.setAttribute('aria-expanded', on); };
  side.addEventListener('click', (e) => { const b = e.target.closest('[data-t]'); if (!b) return; go(b.dataset.t); open(false); });
  $('sideBg').onclick = () => open(false);
  $('menuBtn').innerHTML = I.menu;
  $('menuBtn').onclick = () => open(!document.body.classList.contains('sideOpen'));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') open(false); });

  // barra de baixo: 3 ícones, REC no meio, 2 ícones e o menu
  const bnav = $('bnav');
  // o botão do menu fica na ESQUERDA, do mesmo lado de onde o menu lateral abre
  const left = ['main'], right = ['lens', 'exp'];
  const ib = (t) => `<button data-t="${t}" aria-label="${name(t)}" title="${name(t)}">${I[t]}</button>`;
  bnav.innerHTML = `<button data-menu aria-label="Todas as seções" title="Todas as seções">${I.menu}</button>` + left.map(ib).join('') + '<i id="recSlot" hidden></i>' + right.map(ib).join('');
  bnav.replaceChild($('rec'), $('recSlot'));
  bnav.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.id === 'rec') return; if (b.dataset.menu !== undefined) open(true); else go(b.dataset.t); });

  // marca a aba atual em todos os menus
  let curTab = 'main';
  const mark = (t) => {
    curTab = t; lockRec(); document.body.classList.toggle('onMain', t === 'main');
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
    const cn = document.querySelector('#camBar .chip.sel')?.childNodes[0]?.textContent.replace(/[●…↻]/g, '').trim() || ''; if (hc.textContent !== cn) hc.textContent = cn;
    const on = !!document.querySelector('#hud .tcc.rec'); rb.classList.toggle('on', on);
    if (document.body.classList.contains('recOn') !== on) document.body.classList.toggle('recOn', on);
    lockRec();
    const hint = Date.now() < hintUntil; rb.classList.toggle('hint', hint);
    const l = hint ? 'SEGURE PARA PARAR' : on ? '● GRAVANDO' : 'TIMECODE'; if (dLbl.textContent !== l) dLbl.textContent = l;
    // trilho azul até o ponto dos sliders visíveis
    document.querySelectorAll('section.act input[type=range],#sheet input[type=range]').forEach((r) => { const p = ((r.value - r.min) / ((r.max - r.min) || 1)) * 100 + '%'; if (r._p !== p) { r._p = p; r.style.setProperty('--p', p); } });
  }, 120);
  // REC protegido: gravando e fora do Status, um toque não corta. Precisa SEGURAR (0,9 s) para parar.
  const rec = $('rec'); let hintUntil = 0, holdT = 0, holdOk = false;
  function lockRec() { const r = $('rec'); const l = r.classList.contains('on') && curTab !== 'main'; if (r.classList.contains('lock') !== l) r.classList.toggle('lock', l); }
  rec.addEventListener('click', (e) => {
    if (holdOk) { holdOk = false; return; }
    if (!e.isTrusted || !rec.classList.contains('lock')) return; // teclado / Stream Deck / segurar seguem direto
    e.stopImmediatePropagation(); e.preventDefault();
    hintUntil = Date.now() + 2200; navigator.vibrate?.([30, 60, 30]);
  }, true);
  const holdEnd = () => { clearTimeout(holdT); rec.classList.remove('holding'); };
  rec.addEventListener('pointerdown', () => {
    if (!rec.classList.contains('lock')) return;
    rec.classList.add('holding');
    holdT = setTimeout(() => { rec.classList.remove('holding'); holdOk = true; navigator.vibrate?.(80); rec.click(); setTimeout(() => { holdOk = false; }, 400); }, 900);
  });
  ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => rec.addEventListener(ev, holdEnd));
  rec.addEventListener('contextmenu', (e) => { if (rec.classList.contains('lock')) e.preventDefault(); });

  // arrastar da borda esquerda para a direita abre o menu lateral; arrastar para a esquerda fecha
  let sw = null;
  addEventListener('touchstart', (e) => {
    if (innerWidth >= 1000 || e.touches.length !== 1 || document.querySelector('dialog[open]')) return;
    const t = e.touches[0], isOpen = document.body.classList.contains('sideOpen');
    if (!isOpen && t.clientX > 32) return;
    sw = { x: t.clientX, y: t.clientY, open: isOpen, w: side.offsetWidth || 300, drag: false, dx: 0, t: Date.now() };
  }, { passive: true });
  addEventListener('touchmove', (e) => {
    if (!sw) return; const t = e.touches[0], dx = t.clientX - sw.x, dy = t.clientY - sw.y;
    if (!sw.drag) { if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { sw = null; return; } if (Math.abs(dx) < 10) return; sw.drag = true; side.style.transition = 'none'; $('sideBg').style.transition = 'none'; document.body.classList.add('sideDrag'); }
    sw.dx = dx; const x = Math.max(-sw.w, Math.min(0, (sw.open ? 0 : -sw.w) + dx));
    side.style.transform = `translateX(${x}px)`; $('sideBg').style.opacity = String(1 + x / sw.w);
  }, { passive: true });
  addEventListener('touchend', () => {
    if (!sw) return; const s0 = sw; sw = null; if (!s0.drag) return;
    side.style.transition = ''; side.style.transform = ''; $('sideBg').style.transition = ''; $('sideBg').style.opacity = ''; document.body.classList.remove('sideDrag');
    const fast = Math.abs(s0.dx) / Math.max(1, Date.now() - s0.t) > 0.5;
    open(s0.open ? !(s0.dx < -s0.w * 0.3 || (fast && s0.dx < 0)) : (s0.dx > s0.w * 0.3 || (fast && s0.dx > 0)));
  });
  addEventListener('touchcancel', () => { if (!sw) return; sw = null; side.style.transition = side.style.transform = ''; $('sideBg').style.transition = $('sideBg').style.opacity = ''; document.body.classList.remove('sideDrag'); });

  // tocar na pílula do timecode volta para o Status (onde fica o REC)
  rb.addEventListener('click', (e) => { if (!e.target.closest('#mkBtn')) go('main'); }); rb.style.cursor = 'pointer';

  const dh = () => document.documentElement.style.setProperty('--dockH', dock.offsetHeight + 'px');
  addEventListener('resize', dh); dh(); setTimeout(dh, 300);
})();
