// VMSLink — interface e conexão Bluetooth
(() => {
  const P = window.BMProto;
  const $ = (id) => document.getElementById(id);
  const fmt = (v, d = 2) => v.toFixed(d).replace('.', ',');
  const svgI = (d) => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICO = {
    sound: svgI('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
    mute: svgI('<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
    // ícones lineares de uma cor só (seguem a cor do texto) no lugar dos emojis
    sun: svgI('<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'),
    cloud: svgI('<path d="M7 18.5h10.5a4 4 0 0 0 .6-7.96A6 6 0 0 0 6.6 9.1 4.7 4.7 0 0 0 7 18.5z"/>'),
    bulb: svgI('<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>'),
    tube: svgI('<rect x="3" y="9.5" width="18" height="5" rx="2.5"/><path d="M6 6.5V5M12 6.5V4.5M18 6.5V5M6 17.5V19M12 17.5v2M18 17.5V19"/>'),
    sunset: svgI('<path d="M3 17h18M6.5 21h11"/><path d="M7 17a5 5 0 0 1 10 0"/><path d="M12 3.5v4M4.6 9.6l1.6 1.2M19.4 9.6l-1.6 1.2"/>'),
    auto: svgI('<circle cx="12" cy="12" r="9"/><path d="M8.6 16l3.4-8.5 3.4 8.5M9.8 13.2h4.4"/>'),
    star: svgI('<path d="M12 3.5l2.6 5.3 5.9.9-4.25 4.1 1 5.85L12 16.9l-5.25 2.75 1-5.85L3.5 9.7l5.9-.9z"/>'),
    alert: svgI('<path d="M12 4L2.8 19.5h18.4z"/><path d="M12 10v4.2M12 17.1v.1"/>'),
    cut: svgI('<circle cx="6" cy="6.5" r="2.6"/><circle cx="6" cy="17.5" r="2.6"/><path d="M8.2 8l11.3 9.5M8.2 16l11.3-9.5"/>'),
    pen: svgI('<path d="M4 20l1-4.2L15.6 5.2a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.2 19z"/><path d="M13.8 7l3.2 3.2"/>'),
    stop: svgI('<rect x="6.5" y="6.5" width="11" height="11" rx="2"/>'),
    play: svgI('<path d="M7.5 5v14l11-7z"/>'),
    sync: svgI('<path d="M20 11a8 8 0 0 0-14.3-4.3L4 8.5"/><path d="M4 4v4.5h4.5"/><path d="M4 13a8 8 0 0 0 14.3 4.3L20 15.5"/><path d="M20 20v-4.5h-4.5"/>'),
    down: svgI('<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>'),
    copy: svgI('<rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.5"/><path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5"/>'),
    plug: svgI('<path d="M9 3v5M15 3v5M6.5 8h11v3a5.5 5.5 0 0 1-11 0z"/><path d="M12 16.5V21"/>'),
    remote: svgI('<path d="M5 12.5a7 7 0 0 1 14 0"/><path d="M8.3 12.5a3.7 3.7 0 0 1 7.4 0"/><circle cx="12" cy="13" r="1.1" fill="currentColor" stroke="none"/><path d="M12 15v6"/>'),
    check: svgI('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    x: svgI('<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>'),
    info: svgI('<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.6v.1"/>'),
    nd: svgI('<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 0 0 0 17z" fill="currentColor" fill-opacity=".35" stroke="none"/><path d="M12 3.5v17"/>'),
  };
  window.VIco = ICO;
  // ---------- Rede de segurança: erros, memória cheia, bateria do aparelho ----------
  const appErrs = { n: 0, last: 0 };
  let storeFull = false, devBat = null;
  try {
    const si = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      try { si.call(this, k, v); if (storeFull && k === 'recLog') storeFull = false; }
      catch (e) { if (!storeFull) { storeFull = true; setTimeout(() => toast('Memória do navegador cheia: exporte o CSV do Registro REC.', true), 0); } }
    };
  } catch {}
  const onErr = (msg, src) => {
    if (src && !String(src).startsWith(location.origin) && !String(src).startsWith('file:')) return; // extensões do navegador
    if (/ResizeObserver|Script error/i.test(msg)) return;
    appErrs.n++; try { const el = $('log'); if (el) el.textContent = `${new Date().toLocaleTimeString()} ✕ erro interno: ${msg}\n` + el.textContent.slice(0, 8000); } catch {}
    if (Date.now() - appErrs.last > 15000) { appErrs.last = Date.now(); setTimeout(() => toast('Erro interno, o app continua funcionando. Detalhes no log.', true), 0); }
  };
  addEventListener('error', (e) => onErr(e.message || String(e.error), e.filename));
  addEventListener('unhandledrejection', (e) => { const m = String(e.reason?.message || e.reason || ''); if (/NotFoundError|User cancelled|NotAllowedError|AbortError/i.test(m)) return; onErr(m); });
  try { navigator.storage?.persist?.(); } catch {} // pede ao navegador para não apagar o registro de REC
  try { navigator.getBattery?.().then((b) => { devBat = b; }).catch(() => {}); } catch {}

  const T = window.CamTransports;
  const state = {
    cams: [], target: 'all', recording: false,
    focus: 0.5, shutterMode: 'angle', tools: 0,
    cc: { lift: [0, 0, 0, 0], gamma: [0, 0, 0, 0], gain: [1, 1, 1, 1], offset: [0, 0, 0, 0] },
    rack: JSON.parse(localStorage.getItem('rack') || '[null,null,null,null]'),
  };

  // ---------- Log ----------
  function log(dir, txt) {
    const el = $('log');
    el.textContent = `${new Date().toLocaleTimeString()} ${dir} ${txt}\n` + el.textContent.slice(0, 8000);
    if (dir === '!' || (dir === '✓' && /aceit/.test(txt))) toast(txt, dir === '!');
  }

  function toast(txt, bad) {
    let t = document.getElementById('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; document.body.appendChild(t); }
    t.textContent = txt; t.className = bad ? 'bad show' : 'show'; clearTimeout(toast.h); toast.h = setTimeout(() => t.className = bad ? 'bad' : '', 3500);
  }

  // ---------- Envio para a(s) câmera(s) selecionada(s) ----------
  function targets() { return state.target === 'all' ? state.cams : state.cams.filter((c) => c === state.target); }
  // Últimos ajustes por câmera: a câmera perde cor/imagem ao desligar; o app guarda o que foi mandado para reaplicar
  const MEM_KEYS = ['wb', 'iso', 'gainDb', 'shutterAngle', 'shutterSpeed', 'nd', 'fstop', 'lift', 'gamma', 'gain', 'offset', 'contrast', 'hueSat', 'lumaMix', 'sharpening', 'dynamicRange', 'displayLut', 'overlays33', 'brightness', 'zebraLevel', 'peakingLevel', 'focusAssistMode', 'tcSource', 'audio', 'headphones', 'speaker'];
  const COLOR_KEYS = ['lift', 'gamma', 'gain', 'offset', 'contrast', 'hueSat', 'lumaMix'];
  const camMem = JSON.parse(localStorage.getItem('camMem') || '{}');
  let memTimer = null;
  function remember1(c, action, args) {
    const m = camMem[c.name] || (camMem[c.name] = {});
    if (action === 'resetColor') COLOR_KEYS.forEach((k) => delete m[k]);
    else if (action === 'shutterAngle') { delete m.shutterSpeed; m[action] = args; }
    else if (action === 'shutterSpeed') { delete m.shutterAngle; m[action] = args; }
    else if (action === 'iso') { delete m.gainDb; m[action] = args; }
    else if (action === 'gainDb') { delete m.iso; m[action] = args; }
    else if (MEM_KEYS.includes(action)) m[action] = args; else return;
    m._t = Date.now();
    clearTimeout(memTimer); memTimer = setTimeout(() => localStorage.setItem('camMem', JSON.stringify(camMem)), 300);
  }
  async function restoreCam(c) {
    const m = camMem[c.name]; if (!m) { toast('Nenhum ajuste guardado para ' + c.name, true); return; }
    const keys = MEM_KEYS.filter((k) => m[k]);
    for (const k of keys) { await c.do(k, ...m[k]); await new Promise((r) => setTimeout(r, 60)); }
    log('✓', `${c.name}: ${keys.length} ajuste(s) reaplicado(s)`); toast(`${c.name}: ajustes reaplicados (${keys.length})`);
    c.needRestore = false; drawCardAlert();
  }
  // caps = o que a câmera de outra marca tem. Blackmagic não informa caps: tem tudo.
  const tem = (c, ...as) => !c.caps || as.some((a) => c.caps.includes(a));
  const podeRec = (c) => tem(c, 'record');
  function doOn(c, action, args) {
    if (action === 'record' && !podeRec(c)) return; // PTZ e outras sem REC pela rede
    if ((action === 'clock' || action === 'timezone') && c.state?.recording) { log('!', `${camLbl(c)}: está gravando, o horário não foi mexido`); return; } // mudaria o timecode no meio do clipe
    let r = c.kind === 'ATEM' || c.kind === 'Remoto' ? 'direct' : atemRouteOf(c);
    // zoom por um caminho só: pelos dois, a lente recebe cada pedido duas vezes, fora de hora. A parada vai por todos
    if (r === 'both' && (action === 'zoom' || (action === 'zoomVel' && args[0]))) r = action === 'zoomVel' && c.kind === 'Rede' && atemShadow(c) && atemOn() ? 'atem' : 'own';
    // andando por velocidade, só a câmera sabe onde a lente está: a posição guardada deixa de valer até ela informar
    if (action === 'zoomVel' && args[0] && !c.caps && (/^(ATEM|Bluetooth)$/.test(c.kind) || r === 'atem')) c.onUpdate('zoom', null);
    if (r !== 'atem') c.do(action, ...args);
    if (r === 'atem' || r === 'both') atemShadow(c)?.do(action, ...args);
  }
  const atemOn = () => typeof atem !== 'undefined' && atem.ws?.readyState === 1 && !!atem.data?.connected;
  // Movimento pedido por outro aparelho: para se ele sumir (pela internet, 1,5 s sem repetir) ou se a ponte cair
  function movRemoto(c, m, args) {
    if (!/^(panTilt|zoomVel|focoVel)$/.test(m.action)) return false;
    const mv = c.movRem ||= {}, antes = mv[m.action], s = args.join(); clearTimeout(antes?.t); delete mv[m.action];
    if (!args[0] && !args[1]) return false;
    mv[m.action] = { s, t: m.viva ? setTimeout(() => paraRemoto(c, m.action), 1500) : 0 };
    return !!m.viva && antes?.s === s;
  }
  function paraRemoto(c, ...as) { for (const a of as.length ? as : Object.keys(c.movRem || {})) if (c.movRem?.[a]) { clearTimeout(c.movRem[a].t); delete c.movRem[a]; doOn(c, a, [0, 0]); } }
  function act(action, ...args) {
    for (const c of targets()) remember1(c, action, args);
    for (const c of targets()) doOn(c, action, args);
  }
  // ---------- Compartilhar câmeras pela ponte (ex.: celular controla a câmera Bluetooth do notebook) ----------
  const clientId = Math.random().toString(36).slice(2, 8);
  const shareId = (c) => clientId + ':' + (c.id || c.host || c.name);
  T.remoteBus.send = (m) => (remotas.ponte.some((x) => x.id === m.id) || !net.tem(m.id) ? bridgeSend(m) : netCmd(m));
  T.marcaBus.send = (m) => bridgeSend(m); T.marcaBus.ready = () => typeof atem !== 'undefined' && atem.ws?.readyState === 1;
  function bridgeSend(m) { if (m.type === 'upd') net.leva(m.id, m.k, m.v); if (m.type === 'share') net.envia(m); return ponteSend(m); }
  window.VMSLuts.liga({ send: (m) => ponteSend(m), toast });
  function ponteSend(m) { if (typeof atem !== 'undefined' && atem.ws?.readyState === 1) { atem.ws.send(JSON.stringify(m)); return true; } return false; }
  function shareCams(manda = bridgeSend) {
    onRemoteList(remotas.ponte);
    manda({ type: 'share', cams: state.cams.filter((c) => c.kind !== 'Remoto' && c.kind !== 'Demo').map((c) => ({ id: shareId(c), name: c.name, label: camLbl(c), kind: c.kind, model: c.model || '', outputs: c.outputs || [], ...(c.caps ? { caps: c.caps, marca: c.marca } : {}) })) });
    if (state.cams.some((c) => c.kind !== 'Remoto' && c.kind !== 'Demo')) for (const c of state.cams) if (c.kind !== 'Remoto' && c.kind !== 'Demo') for (const [k, v] of Object.entries(c.state || {})) manda({ type: 'upd', id: shareId(c), k, v });
  }
  // câmeras de outros aparelhos: pela ponte (rede local) e pela internet. A mesma câmera nos dois caminhos usa a rede local
  const remotas = { ponte: [], net: [] }, entrando = new Set();
  function onRemoteList(list, origem = 'ponte') {
    remotas[origem] = list;
    list = [...remotas.ponte, ...remotas.net.filter((x) => !remotas.ponte.some((y) => y.id === x.id))];
    // a mesma câmera conectada aqui (ex.: outra aba ou conexão antiga na ponte) não entra de novo como Remoto
    const local = new Set(state.cams.filter((c) => c.kind !== 'Remoto').map((c) => String(c.name)));
    list = list.filter((x) => !local.has(String(x.name)));
    const mine = state.cams.filter((c) => c.kind === 'Remoto');
    for (const c of mine) if (!list.some((x) => x.id === c.rid)) { c.close(); }
    for (const c of mine) { const i = list.find((x) => x.id === c.rid); if (i?.label && i.label !== c.label) { c.label = i.label; drawCams(); } }
    for (const info of list) if (!mine.some((c) => c.rid === info.id) && !entrando.has(info.id)) { entrando.add(info.id); addCam(new T.RemoteCam(log, info), { silent: true }).finally(() => entrando.delete(info.id)); }
  }
  // ---------- Pela internet (servidor da pasta "nuvem") ----------
  const camNet = (id) => state.cams.find((x) => x.kind === 'Remoto' && x.rid === id);
  const soNet = (id) => !remotas.ponte.some((x) => x.id === id);
  let netEst = 'off', netFalha = 0;
  const net = new window.VMSInternet({
    status(e, t) { netEst = e; $('netDot').classList.toggle('on', e === 'ok'); $('netStatus').textContent = t; $('netOff').hidden = $('netNovo').hidden = e === 'off'; },
    cams: (l) => onRemoteList(l, 'net'),
    upd: (id, k, v) => { if (soNet(id)) camNet(id)?.onUpdate(k, v); },
    cmd: (m) => onRemoteCmd(m),
    caiu(id, sim) { const c = camNet(id); if (!c || !soNet(id)) return; c.reconnecting = sim; if (sim) connAlarm(c, 'ficou sem internet. A câmera não recebe comandos daqui'); else toast(`${camLbl(c)} voltou`); drawCams(); },
    semCam: (id) => netAviso(camNet(id), 'o comando não chegou'),
    reenvia: () => shareCams((m) => (m.type === 'upd' ? net.leva(m.id, m.k, m.v) : net.envia(m))),
    trocou(c) { localStorage.setItem('netCod', c); $('netCod').value = window.VMSInternet.bonito(c); toast('Código trocado. Mande o convite novo para os outros aparelhos.'); },
  });
  function netAviso(c, txt) {
    if (!c) return; log('!', `${camLbl(c)}: ${txt} (internet)`);
    if (Date.now() - netFalha > 2000) { netFalha = Date.now(); recBeep(); toast(`${camLbl(c)}: ${txt}. Confira a internet`, true); }
    setRec(state.cams.some((x) => x.state?.recording));
  }
  function netCmd(m) {
    const c = camNet(m.id), ok = net.comando(m);
    if (!ok) setTimeout(() => netAviso(c, 'o comando não foi enviado'), 0);
    // REC pela internet só vale quando a câmera confirma (quem confere no Bluetooth é o celular)
    else if (m.action === 'record' && c) setTimeout(() => { if (!c.closed && !c.recFail && !!c.state?.recording !== !!m.args[0]) netAviso(c, m.args[0] ? 'sem confirmação do REC' : 'sem confirmação de que parou'); }, 5000);
    return true;
  }
  function onRemoteCmd(m) {
    const c = state.cams.find((x) => x.kind !== 'Remoto' && shareId(x) === m.id); if (!c) return;
    const args = Array.isArray(m.args) ? m.args : [];
    if (movRemoto(c, m, args)) return;
    log('·', `${c.name}: ${m.action} pedido por outro aparelho`);
    if (m.action === 'camId') { const id = limpaId(args[0]); if (id && !c.state?.recording) { camIds[c.name] = { id }; salvaIds(); } else shareCams(); return; }
    if (m.action === 'horaNet') { // acerta no começo do segundo do aparelho que pediu, descontando o atraso da internet
      const ref = +args[0] + (net.rtt || 0) / 2, falta = 1000 - (ref % 1000);
      if (Number.isFinite(ref)) setTimeout(() => { if (c.closed) return; doOn(c, 'timezone', [args[1]]); doOn(c, 'clock', [Math.round(ref + falta)]); }, falta);
      return;
    }
    remember1(c, m.action, args); doOn(c, m.action, args);
    if (m.action === 'record' && args[0]) watchRec(c, Date.now());
  }
  // Câmera Bluetooth/Rede atribuída a um canal da ATEM: os comandos também podem ir pelo cabo (SDI/HDMI)
  const shadows = {};
  function atemRouteOf(c) { return (typeof atem !== 'undefined' && atem.route[c.name]) || 'own'; }
  function atemShadow(c) {
    const n = +atem.map[c.name]; if (!n) return null;
    let s = shadows[c.name];
    if (!s || s.dest !== n) { s?.close?.(); s = shadows[c.name] = new T.AtemCam(log, n); s.name = c.name + ' (ATEM ' + n + ')'; s.onClose = () => {}; s.open(); }
    return s;
  }
  const throttles = {};
  function actThrottled(key, action, getArgs, ms = 70) {
    const t = throttles[key] || (throttles[key] = { last: 0, timer: null });
    const go = () => { t.last = Date.now(); t.timer = null; act(action, ...getArgs()); };
    clearTimeout(t.timer);
    if (Date.now() - t.last > ms) go(); else t.timer = setTimeout(go, ms);
  }

  // ---------- Câmeras ----------
  // Câmeras salvas: voltam sozinhas quando a página recarrega
  const saved = JSON.parse(localStorage.getItem('savedCams') || '[]');
  const keyOf = (e) => e.kind + ':' + (e.host || e.id || e.name);
  function persist() { localStorage.setItem('savedCams', JSON.stringify(saved)); }
  function remember(cam) {
    if (cam.kind === 'Remoto') return;
    const e = { kind: cam.kind, host: cam.host, id: cam.id, name: cam.name, ...(cam.marca ? { marca: cam.marca } : {}) };
    const i = saved.findIndex((x) => keyOf(x) === keyOf(e)); if (i >= 0) { state.pending = state.pending.filter((p) => p !== saved[i]); saved[i] = e; } else saved.push(e); persist();
  }
  function forget(cam) { const k = keyOf({ kind: cam.kind, host: cam.host, id: cam.id, name: cam.name }); const i = saved.findIndex((x) => keyOf(x) === k); if (i >= 0) { saved.splice(i, 1); persist(); } }
  state.pending = [];
  async function restoreCams() {
    let btDevs = [];
    const canAuto = !!navigator.bluetooth?.getDevices;
    for (const e of saved) garanteId(e); // os nomes saem na ordem guardada, não na ordem em que cada câmera responde
    try { if (canAuto) btDevs = await navigator.bluetooth.getDevices(); btDevs.forEach((d) => { btVistos[d.id] = d; }); } catch (e) { log('!', 'getDevices: ' + e.message); }
    log('·', `reconexão automática Bluetooth: ${canAuto ? 'disponível (' + btDevs.length + ' aparelho(s) autorizados)' : 'o navegador não permite'}`);

    for (const e of saved.slice()) {
      if (e.marca && T.MARCAS[e.marca]?.ble) { const dev = btDevs.find((d) => d.id === e.id); if (dev) conectaBt(dev, e); else { state.pending.push(e); drawCams(); } }
      else if (e.marca) addCam(T.criarMarca(log, e.marca, { host: e.host }), { silent: true, entry: e });
      else if (e.kind === 'Rede') addCam(new T.RestCam(e.host, log), { silent: true, entry: e });
      else if (e.kind === 'Demo') addCam(new T.DemoCam(log, ++demoN), { silent: true });
      else if (e.kind === 'ATEM') addCam(new T.AtemCam(log, String(e.id).replace('atem', '')), { silent: true, entry: e });
      else if (e.kind === 'Bluetooth') {
        const dev = btDevs.find((d) => d.id === e.id);
        if (dev) conectaBt(dev, e);
        else { state.pending.push(e); drawCams(); if (!canAuto && !state.cams.length) $('btAuto').hidden = false; }
      }
    }
  }

  // ---------- Nome/número e ordem das câmeras ----------
  // camIds: nome do aparelho -> { id: 'A2', auto } (auto = o app escolheu porque faltava nome ou já havia outra igual)
  const camIds = JSON.parse(localStorage.getItem('camIds') || '{}'), camOrdem = JSON.parse(localStorage.getItem('camOrdem') || '[]');
  const limpaId = (v) => String(v ?? '').toUpperCase().replace(/^\s*C[AÂ]M(ERA)?\s*/, '').replace(/[^A-Z0-9]/g, '').slice(0, 4);
  const idDe = (c) => camLbl(c).replace(/^C[AÂ]M\s*/i, '');
  function salvaIds() { localStorage.setItem('camIds', JSON.stringify(camIds)); drawCams(); shareCams(); publishSoon(); }
  // todas as câmeras: as conectadas e as guardadas que ainda não voltaram, na ordem escolhida
  function listaCams() {
    const pos = (n) => { const i = camOrdem.indexOf(n); return i < 0 ? 1e6 : i; };
    const l = state.cams.map((c) => ({ c, cam: c, name: c.name, kind: c.kind }));
    for (const e of saved) if (!state.cams.some((c) => c.kind !== 'Remoto' && (keyOf(c) === keyOf(e) || c.name === e.name))) l.push({ c: e, cam: null, name: e.name, kind: e.kind });
    return l.sort((a, b) => pos(a.name) - pos(b.name));
  }
  const usados = (menos) => new Set(listaCams().filter((x) => x.name !== menos).map((x) => (camIds[x.name] || x.kind === 'Remoto' || nomeDela(x.c) ? idDe(x.c) : '')).filter(Boolean));
  const letraN = (i) => (i < 26 ? String.fromCharCode(65 + i) : String.fromCharCode(65 + (i % 26)) + (Math.floor(i / 26) + 1));
  function proximoId(base, tem) { // "A" ocupado -> A2, A3…; número ocupado -> o próximo número
    const l = (/^[A-Z]+/.exec(base) || [''])[0]; if (base && !tem.has(base)) return base;
    for (let n = l ? 2 : 1; ; n++) if (!tem.has(l + n)) return l + n;
  }
  function garanteId(c) {
    const tem = usados(c.name), meu = camIds[c.name]?.id || nomeDela(c).replace(/^C[AÂ]M\s*/i, '');
    if (meu && !tem.has(meu)) return;
    let id = meu ? proximoId(limpaId(meu), tem) : '';
    for (let i = 0; !id; i++) if (!tem.has(letraN(i))) id = letraN(i);
    camIds[c.name] = { id, auto: true }; localStorage.setItem('camIds', JSON.stringify(camIds));
  }
  // Câmera sem letra própria (PTZ, câmeras de rede) segue o número dela na ATEM: ID 29 vira "CAM 29".
  // Nome escrito à mão em "Organizar" e letra que vem da câmera (A:xxxx) ficam como estão.
  function nomesPeloId() {
    const antes = JSON.stringify(camIds), l = listaCams().filter((x) => !['ATEM', 'Remoto', 'Demo'].includes(x.kind) && !x.cam?.state?.recording), idA = (x) => +atem.map[x.name] || 0;
    const solta = l.filter((x) => camIds[x.name]?.doId && +camIds[x.name].id !== idA(x)); for (const x of solta) delete camIds[x.name];
    for (const x of l) { const m = camIds[x.name], id = String(idA(x) || ''); if (id && (!m || m.auto) && !nomeDela(x.c) && !usados(x.name).has(id)) camIds[x.name] = { id, doId: true }; }
    for (const x of solta) if (!camIds[x.name]) garanteId(x.c);
    if (JSON.stringify(camIds) !== antes) salvaIds();
  }
  function poeId(c, id) {
    if (c.kind === 'Remoto') { c.label = 'CAM ' + id; c.do('camId', id); } // quem guarda o nome é o aparelho que tem a câmera
    else camIds[c.name] = { id };
  }
  function trocaId(c, txt) {
    let id = limpaId(txt); const velho = idDe(c); if (!id || id === velho) return;
    const outra = listaCams().find((x) => x.name !== c.name && idDe(x.c) === id)?.c;
    if (outra && /^[A-Z]+$/.test(id)) id = proximoId(id, usados(c.name)); // só a letra: vira a próxima daquela letra
    else if (outra) { if (outra.state?.recording) { toast(`${camLbl(outra)} está gravando. Troque o nome depois do REC`, true); return; } poeId(outra, velho); toast(`${id} e ${velho} trocaram de lugar`); }
    poeId(c, id); salvaIds();
  }
  function renumera(modo) {
    const l = listaCams(); if (!l.length) return;
    if (l.some((x) => x.cam?.state?.recording)) { toast('Tem câmera gravando. Numere depois do REC', true); return; }
    if (l.some((x) => camIds[x.name] && !camIds[x.name].auto) && !confirm('Numerar de novo todas as câmeras, na ordem da lista?')) return;
    const n = {}, novo = l.map((x, i) => {
      if (modo === 'letras') return letraN(i);
      if (modo === 'numeros') return String(i + 1);
      const g = modo === 'ligacao' ? (x.kind === 'ATEM' ? 'B' : 'A') : (/^[A-Z]+/.exec(idDe(x.c)) || ['A'])[0];
      n[g] = (n[g] || 0) + 1; return g + n[g];
    });
    l.forEach((x, i) => poeId(x.c, novo[i])); salvaIds();
  }
  function entraNaOrdem(nome) { if (!camOrdem.includes(nome)) { camOrdem.push(nome); localStorage.setItem('camOrdem', JSON.stringify(camOrdem)); } }
  function ordena() { const p = (c) => { const i = camOrdem.indexOf(c.name); return i < 0 ? 1e6 : i; }; state.cams.sort((a, b) => p(a) - p(b)); state.pending.sort((a, b) => p(a) - p(b)); }
  function poeOrdem(nomes) { camOrdem.splice(0, camOrdem.length, ...nomes, ...camOrdem.filter((n) => !nomes.includes(n))); localStorage.setItem('camOrdem', JSON.stringify(camOrdem)); ordena(); drawCams(); shareCams(); publishSoon(); }
  // O nome Bluetooth muda quando a letra da câmera muda: leva junto o que estava guardado no nome antigo
  function nomeMudou(cam) {
    const e = cam.id && saved.find((x) => keyOf(x) === keyOf(cam)); if (!e || !e.name || e.name === cam.name) return;
    const de = e.name, para = cam.name, id = atem.map[de];
    for (const o of [camIds, slates, camMem, atem.map, atem.route, atem.seg]) if (o[de] !== undefined) { o[para] = o[de]; delete o[de]; }
    const i = camOrdem.indexOf(de); if (i >= 0) { const j = camOrdem.indexOf(para); if (j >= 0) camOrdem.splice(j, 1); camOrdem[camOrdem.indexOf(de)] = para; }
    for (const [k, o] of [['camIds', camIds], ['camOrdem', camOrdem], ['camMem', camMem], ['slates', slates], ['atemRoute', atem.route]]) localStorage.setItem(k, JSON.stringify(o));
    if (id) saveIds([de, para]);
  }
  // A mesma câmera trocou de ligação (sem fio <-> ATEM): nome, lugar na lista, claquete e canal passam para a nova
  function herda(de, cam) {
    const id = idDe(de), canal = cam.kind === 'ATEM' ? cam.dest : +atem.map[de.name] || 0, alvo = state.target === de;
    slates[cam.name] = { ...slateOf(de) }; saveSlates(); if (camMem[de.name]) { camMem[cam.name] = camMem[de.name]; localStorage.setItem('camMem', JSON.stringify(camMem)); }
    const i = camOrdem.indexOf(de.name), j = camOrdem.indexOf(cam.name); if (i >= 0) { camOrdem[i] = cam.name; if (j >= 0) camOrdem.splice(j, 1); localStorage.setItem('camOrdem', JSON.stringify(camOrdem)); }
    tiraCam(de); delete camIds[de.name]; camIds[cam.name] = { id }; localStorage.setItem('camIds', JSON.stringify(camIds));
    if (canal) setCamId(cam, canal);
    if (alvo) setTimeout(() => selectCam(cam), 0);
  }
  function tiraCam(c) { state.pending = state.pending.filter((p) => p !== c); forget(c); c.close?.(); drawCams(); }

  // ---------- Bluetooth: uma fila, para conectar várias sem uma atrapalhar a outra ----------
  const btVistos = {}, btEstado = {}; let btFila = Promise.resolve();
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));
  function conectaBt(dev, entry, opt = {}) {
    btVistos[dev.id] = dev; const nova = !entry && !saved.some((e) => e.id === dev.id);
    if (btEstado[dev.id]) return Promise.resolve(false);
    if (state.cams.some((c) => c.id === dev.id)) { toast(`${dev.name || 'Essa câmera'} já está conectada`); return Promise.resolve(false); }
    btEstado[dev.id] = 'na fila'; drawCams();
    const p = btFila.then(async () => {
      btEstado[dev.id] = 'conectando…'; drawCams();
      const e = entry || saved.find((x) => x.id === dev.id);
      try {
        for (let i = 0; i < 2; i++) { // o Bluetooth do Android costuma falhar na primeira e aceitar na segunda
          const cam = e?.marca ? T.criarMarca(log, e.marca, { device: dev, name: e.name }) : new T.BleCam(log, dev);
          if (await addCam(cam, { silent: true, entry: e, ...opt })) return true;
          cam.closed = true; // senão o objeto que falhou tentaria religar sozinho
          if (/pareamento|cancel/i.test(cam.falha?.message || '')) break;
          if (!i) await espera(800);
        }
        return false;
      } finally { delete btEstado[dev.id]; drawCams(); }
    });
    // câmera desligada não prende a fila; a nova tem tempo para o PIN
    btFila = Promise.race([p.catch(() => {}), espera(nova ? 60000 : 12000)]);
    return p;
  }
  async function conectaVarias(devs, entradas = []) {
    const r = await Promise.all(devs.map((d, i) => conectaBt(d, entradas[i])));
    const ok = r.filter(Boolean).length;
    if (devs.length > 1) toast(ok === devs.length ? `${ok} câmeras conectadas` : `${ok} de ${devs.length} conectadas. Confira se as outras estão ligadas e por perto`, ok < devs.length);
    else if (!ok && !state.cams.some((c) => c.id === devs[0].id)) toast('Não conectou. Confira se a câmera está ligada, por perto e livre de outro celular', true);
  }
  const btFiltro = () => ({ filters: [{ services: [P.UUID.service] }], optionalServices: [0x180a] });
  async function escolheBt() {
    let devs;
    try {
      const bt = navigator.bluetooth;
      devs = bt.escolheVarias ? await bt.escolheVarias(P.UUID.service, state.cams.map((c) => c.id).filter(Boolean)) : [await bt.requestDevice(btFiltro())];
    } catch (e) { if (e.name !== 'NotFoundError') toast('Bluetooth: ' + e.message, true); return; }
    if ($('addDlg').open) $('addDlg').close();
    if (state.cams.length + state.pending.length + devs.length > 1) abreOrg();
    conectaVarias(devs);
  }
  function religa(p) {
    const ble = p.kind === 'Bluetooth' || T.MARCAS[p.marca]?.ble;
    if (ble && btVistos[p.id]) { conectaVarias([btVistos[p.id]], [p]); return; }
    addCam(p.marca ? T.criarMarca(log, p.marca, p) : p.kind === 'Rede' ? new T.RestCam(p.host, log) : p.kind === 'ATEM' ? new T.AtemCam(log, String(p.id).replace('atem', '')) : new T.BleCam(log, null, p.name), { entry: p });
  }
  function conectarTodas() {
    const falta = listaCams().filter((x) => !x.cam && !btEstado[x.c.id]).map((x) => x.c), sabe = [], pede = [];
    for (const p of falta) { if (btVistos[p.id]) sabe.push(p); else if (p.kind === 'Bluetooth' || T.MARCAS[p.marca]?.ble) pede.push(p); else religa(p); }
    if (sabe.length) conectaVarias(sabe.map((p) => btVistos[p.id]), sabe);
    // sem a lista de aparelhos, o Chrome obriga uma janela por câmera: abre a da próxima
    if (pede.length) { if (pede.length > 1) toast(`O navegador pede uma câmera por vez. Faltam ${pede.length}`); religa(pede[0]); }
  }

  // ---------- Janela "Organizar câmeras" ----------
  const LISTA = svgI('<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4.5 6v.01M4.5 12v.01M4.5 18v.01"/>');
  const ALCA = svgI('<path d="M5 9h14M5 15h14"/>');
  let orgPega = null; const orgCanais = new Set();
  function abreOrg() { if ($('addDlg').open) $('addDlg').close(); $('orgAtemBox').hidden = true; $('orgAtem').setAttribute('aria-expanded', 'false'); $('orgList').dataset.sig = ''; if (!$('orgDlg').open) $('orgDlg').showModal(); drawOrg(); }
  const canaisAtem = () => { const i = atem.data?.inputs || {}; return Object.keys(i).length ? Object.entries(i) : Array.from({ length: 40 }, (_, n) => [String(n + 1), '']); };
  function drawOrg() {
    if (!$('orgDlg').open || orgPega) return;
    const l = listaCams(), box = $('orgList'), falta = l.filter((x) => !x.cam && !btEstado[x.c.id]).length, nA = l.filter((x) => x.kind === 'ATEM').length;
    $('orgSum').textContent = l.length ? `${l.length} ${l.length === 1 ? 'câmera' : 'câmeras'} · ${l.length - nA} sem fio ou rede · ${nA} pela ATEM` : 'Adicione as câmeras sem fio e as que estão no cabo da ATEM.';
    $('orgAll').hidden = !falta; $('orgAll').textContent = `Conectar todas (${falta})`; $('orgBt').disabled = !navigator.bluetooth;
    drawCanais();
    if (box.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) return; // não atrapalha quem está escrevendo
    const est = (x) => (btEstado[x.c.id] || (!x.cam ? 'sem conexão' : x.cam.reconnecting ? 'reconectando…' : x.kind === 'Remoto' ? 'em outro aparelho' : x.kind === 'ATEM' ? (T.atemBus.ready() ? 'pelo cabo' : 'esperando a ATEM') : 'conectada')) + (x.cam?.state?.recording ? ' · gravando' : '');
    const usa = l.filter((x) => x.kind === 'ATEM').map((x) => String(x.c.dest || String(x.c.id).replace('atem', '')));
    const sig = JSON.stringify([l.map((x) => [x.name, x.kind, idDe(x.c), idAtem(x.c), est(x)]), canaisAtem()]); if (box.dataset.sig === sig) return; box.dataset.sig = sig;
    const foco = box.contains(document.activeElement) ? document.activeElement.closest('.orgR')?.dataset.nome : null;
    box.innerHTML = '';
    for (const x of l) {
      const r = document.createElement('div'); r.className = 'orgR' + (x.cam && !x.cam.reconnecting && est(x) !== 'esperando a ATEM' ? ' on' : ''); r.dataset.nome = x.name;
      r.innerHTML = `<button class="alca" title="Arraste para mudar a ordem">${ALCA}</button><input maxlength="4" autocapitalize="characters" autocorrect="off" autocomplete="off" spellcheck="false"><div class="nm"><span></span><small></small></div><button class="tira">${ICO.x}</button>`;
      const [alca, inp, nm, tira] = r.children, rot = camLbl(x.c), rec = !!x.cam?.state?.recording;
      alca.setAttribute('aria-label', `Mover ${rot}. Use as setas para cima e para baixo`); tira.setAttribute('aria-label', 'Tirar ' + rot); inp.setAttribute('aria-label', 'Nome de ' + rot);
      inp.value = idDe(x.c); inp.disabled = rec; nm.children[0].textContent = x.name; nm.children[1].textContent = est(x);
      inp.onfocus = () => inp.select(); inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); };
      inp.onblur = () => { const v = inp.value; setTimeout(() => { trocaId(x.c, v); box.dataset.sig = ''; drawOrg(); }, 0); };
      tira.hidden = x.kind === 'Remoto'; tira.onclick = () => { if (confirm(`Tirar ${rot} da lista?`)) tiraCam(x.c); };
      alca.onpointerdown = (e) => orgArrasta(e, r); alca.onkeydown = (e) => { const d = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0; if (!d) return; e.preventDefault(); const v = d < 0 ? r.previousElementSibling : r.nextElementSibling; if (!v) return; if (d < 0) v.before(r); else v.after(r); poeOrdem([...box.children].map((y) => y.dataset.nome)); alca.focus(); };
      if (x.kind !== 'Remoto' && x.kind !== 'Demo') {
        const s = document.createElement('select'); s.className = 'sel'; s.setAttribute('aria-label', 'Ligação de ' + rot); s.disabled = rec;
        s.add(new Option(x.kind === 'ATEM' || x.kind === 'Bluetooth' ? 'Sem fio' : x.kind, 'bt')); if (x.kind === 'ATEM' && !navigator.bluetooth) s.options[0].disabled = true;
        const meu = x.kind === 'ATEM' ? String(x.c.dest || String(x.c.id).replace('atem', '')) : '', cs = canaisAtem(); if (meu && !cs.some(([n]) => n === meu)) cs.push([meu, '']);
        for (const [n, t] of cs) { const o = new Option(`ATEM ${n}${t ? ' · ' + t : ''}`, n); o.disabled = n !== meu && usa.includes(n); s.add(o); }
        s.value = meu || 'bt'; s.onchange = () => { const v = s.value; s.blur(); trocaLigacao(x.c, v).finally(() => { box.dataset.sig = ''; drawOrg(); }); }; tira.before(s);
        if (x.kind !== 'ATEM') {
          const li = document.createElement('label'), si = document.createElement('select'); li.className = 'idA'; si.className = 'sel'; li.append('Número na ATEM', si); poeOpcoesId(si, x.c); si.disabled = rec;
          si.onchange = () => { const v = si.value; si.blur(); setCamId(x.c, v); box.dataset.sig = ''; drawOrg(); }; r.append(li);
        }
        if (!x.cam && !btEstado[x.c.id]) { const b = document.createElement('button'); b.className = 'vai'; b.textContent = 'Conectar'; b.onclick = () => religa(x.c); r.append(b); }
      }
      box.append(r);
    }
    if (foco) [...box.children].find((r) => r.dataset.nome === foco)?.querySelector('.alca').focus();
  }
  async function trocaLigacao(c, v) {
    if (c.state?.recording) { toast(`${camLbl(c)} está gravando. Troque depois do REC`, true); return; }
    if (v !== 'bt') { await addCam(new T.AtemCam(log, v), { silent: true, herda: c }); return; }
    let dev; try { dev = await navigator.bluetooth.requestDevice(btFiltro()); } catch (e) { if (e.name !== 'NotFoundError') toast('Bluetooth: ' + e.message, true); return; }
    if (!await conectaBt(dev, null, { herda: c })) toast(`${camLbl(c)} continua pela ATEM`, true); // só troca depois de conectar
  }
  function orgArrasta(e, r) {
    if (e.button) return; e.preventDefault(); const h = e.currentTarget, box = $('orgList'); h.setPointerCapture(e.pointerId); orgPega = r; r.classList.add('pega');
    // move as vizinhas, nunca a linha arrastada: tirá-la da página soltaria o dedo
    h.onpointermove = (m) => {
      const b = box.getBoundingClientRect(); if (m.clientY < b.top + 40) box.scrollBy(0, -10); else if (m.clientY > b.bottom - 40) box.scrollBy(0, 10);
      for (let p; (p = r.previousElementSibling) && m.clientY < p.getBoundingClientRect().top + p.offsetHeight / 2;) r.after(p);
      for (let n; (n = r.nextElementSibling) && m.clientY > n.getBoundingClientRect().top + n.offsetHeight / 2;) r.before(n);
    };
    h.onlostpointercapture = () => { h.onpointermove = h.onlostpointercapture = null; r.classList.remove('pega'); orgPega = null; poeOrdem([...box.children].map((y) => y.dataset.nome)); };
  }
  function drawCanais() {
    const box = $('orgCh'), usa = new Set(listaCams().filter((x) => x.kind === 'ATEM').map((x) => String(x.c.dest || String(x.c.id).replace('atem', '')))), cs = canaisAtem();
    for (const n of [...orgCanais]) if (usa.has(n)) orgCanais.delete(n);
    const sig = JSON.stringify([cs, [...usa], [...orgCanais], T.atemBus.ready()]); if (box.dataset.sig === sig) return; box.dataset.sig = sig; box.innerHTML = '';
    for (const [n, t] of cs) { const b = document.createElement('button'); b.textContent = n; if (t) { const sm = document.createElement('small'); sm.textContent = t; b.append(sm); } b.disabled = usa.has(n); b.setAttribute('aria-pressed', orgCanais.has(n)); b.onclick = () => { if (!orgCanais.delete(n)) orgCanais.add(n); drawCanais(); }; box.append(b); }
    const q = orgCanais.size; $('orgAtemGo').disabled = !q; $('orgAtemGo').textContent = q ? `Adicionar ${q} ${q === 1 ? 'câmera' : 'câmeras'}` : 'Adicionar';
    $('orgAtemInfo').textContent = T.atemBus.ready() ? '' : 'Pode deixar montado agora. Os comandos começam a chegar quando a ponte e a ATEM estiverem conectadas (Setup).';
  }
  $('orgAll').onclick = conectarTodas; $('orgBt').onclick = escolheBt; $('orgX').onclick = () => $('orgDlg').close();
  $('orgAtem').onclick = () => { const h = $('orgAtemBox').hidden = !$('orgAtemBox').hidden; $('orgAtem').setAttribute('aria-expanded', String(!h)); };
  $('orgAtemGo').onclick = async () => { const ns = [...orgCanais].sort((a, b) => a - b); orgCanais.clear(); $('orgAtemBox').hidden = true; $('orgAtem').setAttribute('aria-expanded', 'false'); for (const n of ns) { const cam = new T.AtemCam(log, n); if (+atem.map[cam.name] !== +n) setCamId(cam, n); await addCam(cam, { silent: true }); } drawCams(); };
  document.querySelectorAll('[data-num]').forEach((b) => { b.onclick = () => renumera(b.dataset.num); });

  async function addCam(cam, opt = {}) {
    cam.onUpdate = (k, v) => {
      if (k === 'mon') { cam.mon = cam.mon || {}; (cam.mon[v.out] = cam.mon[v.out] || {})[v.key] = v.on; if (cam.kind !== 'Remoto' && cam.kind !== 'Demo') { (cam.state = cam.state || {}).monit = cam.mon; bridgeSend({ type: 'upd', id: shareId(cam), k: 'monit', v: cam.mon }); } if (cam === viewCam()) drawMonitor(); return; }
      if (k === 'slate') { Object.assign(slateOf(cam), Object.fromEntries(Object.entries(v).filter(([, x]) => x != null && x !== ''))); saveSlates(); if (cam === viewCam()) fillSlate(); return; }
      if (k === 'caps') { cam.caps = v; drawCaps(); shareCams(); return; }
      if (k === 'alarm') { cam.alarm = v || ''; drawCams(); return; }
      if (k === 'recFail') { cam.recFail = !!v; if (v) { if (!state.cams.some((x) => x.state?.recording)) setRec(false); recBeep(); navigator.vibrate?.([200, 80, 200]); notify(`${camLbl(cam)} NÃO está gravando!`); toast(`${camLbl(cam)} NÃO está gravando`, true); } drawCams(); return; }
      if (k === 'link') {
        const was = cam.reconnecting; cam.reconnecting = v === 'reconectando';
        if (cam.kind !== 'Remoto') bridgeSend({ type: 'upd', id: shareId(cam), k: 'link', v });
        if (cam.reconnecting && !was) connAlarm(cam, 'perdeu a conexão');
        if (!cam.reconnecting && was) { cam.reconAt = Date.now(); cam.needRestore = !!camMem[cam.name]; if (cam.needRestore && localStorage.getItem('autoRestore') === '1') restoreCam(cam); }
        drawCams(); return;
      }
      cam.state = cam.state || {};
      const wasRec = !!cam.state.recording;
      if (k === 'recording' && v) { cam.heldOff = false; clearTimeout(cam.offT); }
      if (k === 'recording' && !v && wasRec && cam.kind === 'Bluetooth' && !(cam.userStop && Date.now() - cam.userStop < 6000) && (cam.reconnecting || Date.now() - (cam.reconAt || 0) < 8000)) {
        cam.heldOff = true; clearTimeout(cam.offT);
        cam.offT = setTimeout(() => { if (cam.heldOff) { cam.heldOff = false; cam.reconAt = 0; cam.onUpdate('recording', false); } }, 8000);
        log('…', `${camLbl(cam)}: informou parada logo após reconectar; conferindo por 8 s`); return;
      }
      if (k === 'recording' && !!v !== wasRec) recTransition(cam, !!v);
      cam.state[k] = v;
      if (k === 'nd') { cam.ndAt = Date.now(); setTimeout(drawNdCams, 0); }
      if (cam.kind !== 'Remoto' && cam.kind !== 'Demo') bridgeSend({ type: 'upd', id: shareId(cam), k, v });
      // 10.1 (Bluetooth): o bit de cartão ativo não é confiável na 6K Pro 8.1, então não decide nada sozinho
      if (k === 'cards' && Array.isArray(v)) {
        cam.noCard = v.length === 0;
        const low = v.length && v.every((x) => x.free != null && x.free < 2e9);
        if (low && !cam.lowWarned) { cam.lowWarned = true; recBeep(); toast(`${camLbl(cam)}: CARTÃO QUASE CHEIO (menos de 2 GB)`, true); try { const u = new SpeechSynthesisUtterance(`Atenção. ${camSay(cam)}, cartão quase cheio.`); u.lang = 'pt-BR'; speechSynthesis.speak(u); } catch {} }
        if (!low) cam.lowWarned = false;
      }
      // cartão voltou: limpa o aviso (Bluetooth: a câmera manda um 10.1 novo com o slot; rede: a lista deixa de estar vazia)
      if (k === 'media' && v?.slots?.length) {
        const sig = JSON.stringify(v), prev = cam.mediaSig; cam.mediaSig = sig;
        if (prev !== undefined && prev !== sig) { cam.cardSeen = Date.now(); if ((cam.alarm || cam.recFail) && !cam.state.recording && Date.now() - (cam.alarmAt || 0) > 2000) cardBack(cam); }
        else if (prev === undefined) cam.cardSeen = Date.now();
      }
      if (k === 'cards' && Array.isArray(v) && v.length && (cam.noCard || cam.alarm || cam.recFail) && !cam.state.recording) cardBack(cam);
      if (k === 'recording' && cam.kind !== 'Bluetooth' && cam.kind !== 'ATEM') cam.recRep = { on: !!v, t: Date.now() };
      if (k === 'recording' && v && (cam.kind !== 'Bluetooth' || cam.recRep?.on)) { cam.recFail = false; cam.alarm = ''; cam.recPress = 0; cam.recSince = Date.now(); cam.tcSeen = null; }
      if (k === 'recording' && !v && wasRec && cam.kind !== 'Remoto' && cam.kind !== 'Demo' && !(cam.userStop && Date.now() - cam.userStop < 6000) && !cam.recPress)
        setTimeout(() => recAlarm(cam, 'PAROU DE GRAVAR', 'parou de gravar sozinha. Confira se o cartão está cheio', false), 0);
      if (k === 'timecode') { if (cam.tcV !== v) { cam.tcAnda = cam.tcV != null && Date.now() - cam.tcMud < 3000; cam.tcV = v; cam.tcMud = Date.now(); } }
      if (k === 'timecode' && cam.state.recording) { if (!cam.tcSeen || cam.tcSeen.v !== v) cam.tcSeen = { v, t: Date.now(), n: (cam.tcSeen?.n || 0) + 1 }; }
      if (cam === viewCam()) applyUpdate(k, v); drawCams(); publishSoon();
    };
    cam.onClose = () => { if (!cam.closed && (cam.kind === 'Bluetooth' || cam.ble)) connAlarm(cam, 'desconectou de vez. Toque para reconectar'); state.cams = state.cams.filter((c) => c !== cam); if (!cam.closed) { const e = saved.find((x) => keyOf(x) === keyOf(cam)); if (e && !state.pending.includes(e)) state.pending.push(e); cam.closed = true; } if (state.target === cam) state.target = 'all'; if (cam.kind !== 'Remoto') shareCams(); drawCams(); fillSlate(); publishSoon(); log('!', cam.name + ' desconectada'); };
    try {
      $('camName').textContent = 'conectando…';
      await cam.open();
      state.pending = state.pending.filter((p) => p !== opt.entry);
      nomeMudou(cam); if (opt.herda) herda(opt.herda, cam); if (cam.kind !== 'Remoto') garanteId(cam); entraNaOrdem(cam.name);
      state.cams.push(cam); ordena(); remember(cam); setTimeout(nomesPeloId, 0); if (cam.kind !== 'Demo' && typeof autoSync === 'function') autoSync(); if (cam.kind !== 'Remoto') setTimeout(shareCams, 300); cam.needRestore = !!camMem[cam.name] && cam.kind !== 'Demo'; if (cam.needRestore && localStorage.getItem('autoRestore') === '1') setTimeout(() => restoreCam(cam), 1500); drawCams(); fillSlate(); publishSoon(); log('✓', cam.name + ' conectada por ' + cam.kind);
      if ($('addDlg').open && !opt.fica) $('addDlg').close();
      return true;
    } catch (e) {
      log('!', (cam.name || '') + ' ' + e.message);
      if (opt.entry && !state.pending.includes(opt.entry)) state.pending.push(opt.entry);
      cam.falha = e; if (opt.erro) opt.erro(e); else if (!opt.silent && e.name !== 'NotFoundError') alert('Não foi possível conectar: ' + e.message);
      drawCams();
    }
  }
  function viewCam() { return state.target === 'all' ? state.cams[0] : state.target; }
  // Redesenho agrupado (no máximo 1 por quadro) e a barra de câmeras só é refeita quando algo nela muda,
  // assim o toque para escolher uma câmera não se perde enquanto chegam dados.
  function drawCams() { if (drawCams.p) return; drawCams.p = requestAnimationFrame(() => { drawCams.p = 0; drawCamsNow(); }); }
  function drawCamsNow() {
    const bar = $('camBar');
    const sig = JSON.stringify([state.target === 'all' ? 'all' : state.cams.indexOf(state.target), state.pending.map((p) => [p.name || p.host, camLbl(p), btEstado[p.id]]), state.cams.map((c) => [camLbl(c), c.kind, idAtem(c), !!c.state?.recording, !!c.reconnecting, !!c.recConfirming, typeof tallyOf === 'function' ? tallyOf(c) : ''])]);
    const rebuild = sig !== bar.dataset.sig;
    if (rebuild) { bar.dataset.sig = sig; bar.innerHTML = ''; drawNdCams(); if (typeof drawAtemMap === 'function') setTimeout(drawAtemMap, 0); }
    if (state.cams.length || !state.pending.some((p) => p.kind === 'Bluetooth')) $('btAuto').hidden = true; // some o aviso quando não há câmera BT esperando
    drawOrg(); window.VMSAchar.desenha();
    if (rebuild && state.cams.length + state.pending.length) {
      const chip = (t, f) => { const b = document.createElement('button'); b.className = 'chip'; b.innerHTML = t; b.onclick = f; bar.appendChild(b); };
      if (state.pending.length > 1) chip(`${ICO.sync}Conectar todas <small style="opacity:.7">${state.pending.length}</small>`, conectarTodas);
      chip(`${LISTA}Organizar`, abreOrg);
    }
    if (rebuild) for (const p of state.pending) {
      const b = document.createElement('button'); b.className = 'chip'; b.innerHTML = `↻ ${camLbl(p)} <small style="opacity:.6">${btEstado[p.id] || 'toque para reconectar'}</small><span class="x">✕</span>`;
      b.onclick = (ev) => {
        if (ev.target.classList.contains('x')) { state.pending = state.pending.filter((x) => x !== p); const i = saved.indexOf(p); if (i >= 0) { saved.splice(i, 1); persist(); } drawCams(); return; }
        religa(p);
      };
      bar.appendChild(b);
    }
    $('dot').classList.toggle('on', state.cams.length > 0);
    $('camName').innerHTML = state.cams.length ? `<span class="selPill">${state.target === 'all' && state.cams.length > 1 ? `Todas · ${state.cams.length} câmeras` : camLbl(viewCam())}</span>` : 'nenhuma câmera';
    if (!state.cams.length) return;
    const mk = (label, sel, onclick, cam) => {
      if (!rebuild) return null;
      const t = cam ? tallyOf(cam) : '';
      const b = document.createElement('button'); b.className = 'chip' + (sel ? ' sel' : '') + (cam?.state?.recording ? ' rec' : '') + (t ? ' t-' + t : '');
      b.innerHTML = label; b.onclick = onclick; bar.appendChild(b); return b;
    };
    if (state.cams.length > 1) mk(`Todas <small style="opacity:.7">${state.cams.length}</small>`, state.target === 'all', () => selectCam('all'));
    state.cams.forEach((c) => {
      const b = mk(`${c.recConfirming ? '… ' : c.state?.recording ? '● ' : ''}${c.reconnecting ? '↻ ' : ''}${camLbl(c)} <small style="opacity:.6">${idAtem(c) && idAtem(c) !== idDe(c) ? `ID ${idAtem(c)} · ` : ''}${c.kind}</small><span class="x">✕</span>`, state.target === c || state.cams.length === 1, (e) => {
        if (e.target.classList.contains('x')) { if (confirm('Desconectar ' + c.name + '?')) { forget(c); c.close(); } } else selectCam(c);
      }, c);
    });
    drawCaps(); drawTallyBanner(); drawCardAlert(); drawAtemMap(); drawMonitor(); if (fcard) { const vc = viewCam(); if (vc !== fcard.cam) { fcard.cam = vc; fcard.list = undefined; vc?.do('mediaList'); } drawFmt(); } autoExpoMode(); if (typeof drawAud === 'function') drawAud();
    const anyRec = state.cams.some((c) => c.state?.recording);
    setRec(state.target === 'all' ? anyRec : !!viewCam()?.state?.recording);
  }
  function selectCam(t) {
    ptzPara(); state.target = t; drawCaps(); drawCams(); drawMonitor(); fillSlate(); publishSoon();
    const c = viewCam();
    // o que esta câmera não informa fica com traço, em vez do valor da câmera anterior
    if (c?.caps) { const s = c.state || {}; if (!s.timecode) $('tc').textContent = '--:--:--:--'; if (s.wb == null) { $('sWb').textContent = '—'; $('wbRead').textContent = '—'; } if (s.tint == null) $('vWbT').textContent = '—'; }
    if (c?.state) for (const [k, v] of Object.entries(c.state)) applyUpdate(k, v);
  }

  // ---------- Só os controles que a câmera escolhida tem ----------
  const CAPS = [
    ['cIris', 'iris fstop'], ['aiBtn', 'autoIris'], [$('ois').closest('.toggle'), 'ois'], [$('focus').closest('.card'), 'focus'], [$('rackPts').closest('.card'), 'focus'], [$('zoom').closest('.card'), 'zoom'], [$('zLoop').closest('.card'), 'zoom'],
    ['cIso', 'iso gainDb'], ['cShut', 'shutterAngle shutterSpeed'], ['cWb', 'wb autoWB'], ['awbBtn', 'autoWB'], ['cNd', 'nd'], [$('ndCams').closest('.card'), 'nd'],
    ...['lift', 'gamma', 'gain', 'offset'].map((k) => [document.querySelector(`.wheel[data-wheel="${k}"]`), k]), [document.querySelector('#t-color > .hint'), 'lift gamma gain offset'], [document.querySelector('#t-color details'), 'lift gamma gain offset'],
    ...['lift', 'gamma', 'gain', 'offset'].flatMap((k) => { const r = document.querySelector(`#t-color [data-cc="${k}"]`); return [[r, k], [r.previousElementSibling, k]]; }),
    [$('ctr').closest('.knob'), 'contrast'], [$('piv').closest('.knob'), 'contrast'], [$('sat').closest('.knob'), 'hueSat'], [$('hue').closest('.knob'), 'hueSat'], [$('lmix').closest('.knob'), 'lumaMix'], [$('ctr').closest('.card'), 'contrast hueSat lumaMix resetColor'], ['ccReset', 'resetColor'],
    ['cFps', 'fps'], [$('offSpd').closest('.swgrid'), 'offSpeed'], ['cRecOpts', 'sharpening'], ['cFormat', 'formatCard'], [document.querySelector('[data-dr]').closest('.card'), 'dynamicRange'], [$('codecFam').closest('.card'), 'codec'],
    ...[...document.querySelectorAll('#t-mon > .card')].map((e) => [e, 'monitor']), ...[...document.querySelectorAll('#t-audio > *')].map((e) => [e, 'audio']),
  ].map(([e, a]) => [typeof e === 'string' ? $(e) : e, a.split(' ')]);
  function drawCaps() {
    const cams = targets(), algum = (...as) => !cams.length || cams.some((c) => tem(c, ...as)), soMarca = (...as) => cams.some((c) => c.caps && as.some((a) => c.caps.includes(a)));
    for (const [e, as] of CAPS) e.classList.toggle('semCtl', !algum(...as));
    const mov = soMarca('panTilt'), zv = cams.some((c) => tem(c, 'zoomVel')), fv = soMarca('focoVel');
    $('cPtz').hidden = !(mov || zv || fv); $('ptzTit').textContent = mov || fv ? 'Movimento' : 'Zoom contínuo'; $('ptzDica').textContent = mov || fv ? 'Segure para mover. Ao soltar, a câmera para.' : 'Segure para andar com o zoom. Ao soltar, a lente para.'; $('ptzRede').hidden = !cams.some((c) => c.kind === 'Rede' && atemRouteOf(c) === 'own'); $('ptzMov').hidden = !mov; $('ptzZoom').hidden = !zv; $('ptzFoco').hidden = !fv; $('ptzHome').hidden = !soMarca('posInicial'); $('ptzAf').hidden = !(soMarca('autoFocus') && $('focus').closest('.card').classList.contains('semCtl')); $('ptzGrade').style.gridTemplateColumns = mov ? '' : 'minmax(0,1fr)';
    const fm = soMarca('focoManual'); $('ptzAfModo').hidden = !fm; $('ptzAf1').hidden = !soMarca('focoUmaVez'); if (fm) { $('ptzAf').hidden = true; $('cPtz').hidden = false; } drawFocoModo(); drawAjustes();
    $('cPresets').hidden = !soMarca('presetIr'); $('ptzSalvar').hidden = !soMarca('presetSalvar');
    const aba = document.querySelector('main section.act'), ctl = ['t-lens', 't-zoom', 't-exp', 't-nd', 't-color', 't-mon', 't-rec', 't-audio'].includes(aba?.id), vazia = ctl && !aba.querySelector('.card:not(.semCtl):not([hidden]):not(.semCtl *)'), c = viewCam();
    $('semNota').hidden = !vazia; if (vazia) $('semNota').textContent = `${cams.length === 1 ? camLbl(c) + ' (' + c.kind + ')' : 'As câmeras escolhidas'} não ${cams.length === 1 ? 'tem' : 'têm'} esses controles pelo app. Use o menu da câmera.`;
  }
  // Movimento: manda velocidade enquanto o dedo está na tela e "parar" assim que solta, perde o foco ou sai do app
  const ptz = { t: 0, v: {}, prox: null };
  function ptzMandar(acao, x, y) {
    const a = [x, y ?? 0].map((v) => Math.round(v * 100) / 100), s = a.join(); clearTimeout(ptz.prox); if (ptz.v[acao] === s) return; if (acao === 'zoomVel' && a[0]) { stopLoop(); zoomRun.dedo = false; } const parar = !a[0] && !a[1], vai = () => { ptz.t = Date.now(); ptz.v[acao] = s; for (const c of targets()) if (c.caps ? c.caps.includes(acao) : acao === 'zoomVel') c.caps ? c.do(acao, ...a) : doOn(c, acao, a); };
    if (parar || Date.now() - ptz.t > 80) vai(); else ptz.prox = setTimeout(vai, 80);
  }
  function ptzPara() { clearTimeout(ptz.prox); for (const k of Object.keys(ptz.v)) if (!/^0,0$/.test(ptz.v[k])) ptzMandar(k, 0, 0); if (ptz.pino) { $('ptzPino').style.transform = ''; ptz.pino = null; } }
  const ptzVel = () => +$('ptzVel').value / 100;
  $('ptzVel').oninput = () => { $('vPtzVel').textContent = $('ptzVel').value + '%'; };
  $('ptzPad').onpointerdown = (e) => { $('ptzPad').setPointerCapture(e.pointerId); ptz.pino = e.pointerId; $('ptzPad').onpointermove(e); };
  $('ptzPad').onpointermove = (e) => {
    if (ptz.pino !== e.pointerId) return; const r = $('ptzPad').getBoundingClientRect(), m = r.width / 2; let x = (e.clientX - r.left - m) / m, y = (e.clientY - r.top - m) / m; const d = Math.hypot(x, y); if (d > 1) { x /= d; y /= d; }
    $('ptzPino').style.transform = `translate(${x * m * 0.66}px,${y * m * 0.66}px)`; const f = (v) => (Math.abs(v) < 0.12 ? 0 : v * ptzVel()); ptzMandar('panTilt', f(x), -f(y) || 0);
  };
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) $('ptzPad').addEventListener(ev, ptzPara);
  document.querySelectorAll('.ptzEixo button').forEach((b) => {
    b.onpointerdown = (e) => { b.setPointerCapture(e.pointerId); ptzMandar(b.dataset.v, +b.dataset.s * ptzVel()); }; for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, ptzPara);
    b.onkeydown = (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); e.stopPropagation(); ptzMandar(b.dataset.v, +b.dataset.s * ptzVel()); } }; b.onkeyup = (e) => { if (e.key === ' ' || e.key === 'Enter') { e.stopPropagation(); ptzPara(); } }; b.oncontextmenu = (e) => e.preventDefault();
  });
  addEventListener('blur', ptzPara); document.addEventListener('visibilitychange', () => { if (document.hidden) ptzPara(); });
  $('ptzHome').onclick = () => act('posInicial'); $('ptzAf').onclick = () => act('autoFocus'); $('ptzAf1').onclick = () => act('focoUmaVez');
  // Foco automático ou manual: o botão aceso é o que a câmera informou
  document.querySelectorAll('[data-af]').forEach((b) => { b.onclick = () => act(b.dataset.af); });
  function drawFocoModo() { const m = viewCam()?.state?.focoModo; document.querySelectorAll('[data-af]').forEach((b) => { const on = !!m && (b.dataset.af === 'focoManual') === (m === 'manual'); b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); }); }
  // Ajustes próprios da câmera (Canon XC): ela diz o que tem e as opções de cada um, o app só desenha. Valem para a câmera que está na tela.
  const ajMexe = {}; // barra que o dedo está mexendo: não volta para trás com a leitura da câmera
  function drawAjustes() {
    const c = viewCam(), todos = c?.caps?.includes('ajuste') && Array.isArray(c.state?.ajustes) ? c.state.ajustes : [];
    const manda = (n, v) => { if (viewCam() === c) doOn(c, 'ajuste', [n, v]); };
    document.querySelectorAll('.ajCam').forEach((card) => {
      const l = todos.filter((a) => a.g === card.dataset.g), corpo = card.lastElementChild, sig = JSON.stringify([c?.name, l.map(({ v, ...r }) => r)]); card.hidden = !l.length;
      if (corpo.dataset.sig !== sig) {
        corpo.dataset.sig = sig; corpo.textContent = '';
        for (const a of l) {
          const d = document.createElement('div'); d.className = 'aj'; d.dataset.n = a.n; corpo.append(d);
          if (!a.ops) {
            d.className = 'aj knob'; d.innerHTML = '<div class="kh"><span></span><b></b></div><div class="kr"><button class="stp">−</button><input type="range" step="1"><button class="stp">+</button></div>'; d.querySelector('span').textContent = a.nome;
            const r = d.querySelector('input'), [menos, mais] = d.querySelectorAll('button'); r.min = a.min; r.max = a.max; r.setAttribute('aria-label', a.nome); menos.setAttribute('aria-label', a.nome + ': menos'); mais.setAttribute('aria-label', a.nome + ': mais');
            const vai = () => { ajMexe[a.n] = Date.now(); d.querySelector('b').textContent = r.value; clearTimeout(r.t); r.t = setTimeout(() => manda(a.n, +r.value), 90); clearTimeout(r.t2); r.t2 = setTimeout(drawAjustes, 1700); }; r.oninput = vai; menos.onclick = () => { r.value = +r.value - 1; vai(); }; mais.onclick = () => { r.value = +r.value + 1; vai(); }; continue;
          }
          const t = document.createElement('small'); t.textContent = a.nome; d.append(t);
          if (a.ops.length > 3) { const s = document.createElement('select'); s.className = 'sel'; s.setAttribute('aria-label', a.nome); a.ops.forEach((o, i) => s.add(new Option(o, i))); s.onchange = () => { manda(a.n, +s.value); s.blur(); }; d.append(s); }
          else { const g = document.createElement('div'); g.className = 'grid'; g.style.setProperty('--n', a.ops.length); a.ops.forEach((o, i) => { const b = document.createElement('button'); b.textContent = o; b.onclick = () => manda(a.n, i); g.append(b); }); d.append(g); }
        }
      }
      for (const a of l) {
        const d = corpo.querySelector(`[data-n="${a.n}"]`), s = d.querySelector('select'), r = d.querySelector('input');
        if (s) { if (document.activeElement !== s) s.value = a.v < 0 ? '' : a.v; } else if (r) { if (a.v != null && Date.now() - (ajMexe[a.n] || 0) > 1500) { r.value = a.v; d.querySelector('b').textContent = a.v; } }
        else d.querySelectorAll('button').forEach((b, i) => { b.classList.toggle('sel', i === a.v); b.setAttribute('aria-pressed', i === a.v); });
      }
    });
  }
  let ptzGuardar = false;
  const ptzModo = (on) => { ptzGuardar = on; $('ptzSalvar').classList.toggle('sel', on); $('ptzSalvar').setAttribute('aria-pressed', on); $('ptzPreTxt').textContent = on ? 'Toque no número que vai guardar a posição de agora.' : ''; };
  $('ptzSalvar').onclick = () => ptzModo(!ptzGuardar);
  $('ptzPre').innerHTML = Array.from({ length: 12 }, (_, i) => `<button data-n="${i + 1}">${i + 1}</button>`).join('');
  $('ptzPre').onclick = (e) => { const n = +e.target.dataset?.n; if (!n) return; if (ptzGuardar) { act('presetSalvar', n); toast(`Posição ${n} guardada na câmera`); ptzModo(false); } else act('presetIr', n); };

  // ---------- Atualizações vindas da câmera ----------
  function applyUpdate(k, v) {
    switch (k) {
      case 'focus': if (v != null) setFocus(v, false); break;
      case 'iris': break;
      case 'focoModo': drawFocoModo(); break;
      case 'ajustes': drawAjustes(); break;
      case 'fstop': if (v) showF(v); break;
      case 'zoom': if (v === null) zoomCego(); else if (v !== undefined && !zoomRun.on && !zoomRun.dedo) showZoom(v); break;
      case 'wb': $('wbK').value = v; $('vWbK').textContent = v + 'K'; $('wbRead').textContent = v + 'K'; $('sWb').textContent = v + 'K'; break;
      case 'tint': $('wbT').value = v; $('vWbT').textContent = (v > 0 ? '+' : '') + v; break;
      case 'shutter': {
        const m = String(v).match(/^([\d.]+)°$/), n = String(v).match(/^1\/(\d+)$/);
        shutFollow(m ? 'angle' : n ? 'speed' : null);
        if (m) { shut.angle = +m[1]; if (state.shutterMode === 'angle') showShut(shut.angle); else $('sShut').textContent = v; }
        else if (n) { shut.speed = +n[1]; if (state.shutterMode === 'speed') showShut(shut.speed); else $('sShut').textContent = v; }
        else $('sShut').textContent = v;
        break;
      }
      case 'nd': showNd(v); break;
      case 'ndMode': if (v != null && +v !== nd.mode) { nd.mode = +v; nd.fromCam = true; drawNd(); } break;
      case 'iso': expo.iso = v; if (expo.mode === 'iso') showExpo(v); break;
      case 'gainDb': expo.gain = v; if (expo.mode === 'gain') showExpo(v); break;
      case 'recording': drawCams(); break;
      case 'fps': showFps(String(v)); break;
      case 'codec': if (Array.isArray(v)) markCodec(v[0], v[1]); break;
      case 'res': drawRes(); break;
      case 'sharp': markSel('sharpGrid', String(v)); break;
      case 'audSrc': aud.src[v.ch] = v.input; drawAud(); break;
      case 'audPh': aud.ph[v.ch] = !!v.on; drawAud(); break;
      case 'audInputs': drawAud(); break;
      case 'ovl': mon.ovl = v.slice(); showOvl(); break;
      case 'bright': $('bright').value = Math.round(v * 100); $('vBright').textContent = Math.round(v * 100) + '%'; break;
      case 'zebraLvl': $('zebraLvl').value = Math.round(v * 100); $('vZebra').textContent = Math.round(v * 100) + '%'; break;
      case 'peakLvl': $('peakLvl').value = Math.round(v * 100); $('vPeak').textContent = Math.round(v * 100) + '%'; break;
      case 'fa': mon.fa = v.slice(); markSel('faMode', String(v[0])); markSel('faColor', String(v[1])); break;
      case 'tcsrc': markSel('tcSrc', String(v)); break;
      case 'dlut': $('dlutSw').checked = !!v.on; state.dlutSel = v.sel; break;
      case 'media': drawMedia(v); break;
      case 'cards': drawFmt(v); break;
      case 'fsList': fcard.fsList = v; drawFmt(); break;
      case 'formatResult': fcard.busy = false; $('fmtMsg').textContent = (v.ok ? '✓ ' : '✕ ') + v.msg; $('fmtMsg').style.color = v.ok ? 'var(--acc)' : 'var(--rec)'; toast(v.msg, !v.ok); drawFmt(); break;
      case 'supported': drawRes(); break;
      case 'dr': document.querySelectorAll('[data-dr]').forEach((x) => x.classList.toggle('sel', +x.dataset.dr === +v)); break;
      case 'offSpeed': showOff(+v || 0); break;
      case 'timecode': $('tc').textContent = v; break;
      case 'lift': case 'gamma': case 'gain': case 'offset': state.cc[k] = v; refreshCC(k); break;
      // vindos da mesa de cor: os controles da aba Cor acompanham
      case 'contrast': $('piv').value = v[0]; $('ctr').value = v[1]; $('vPiv').textContent = fmt(v[0]); $('vCtr').textContent = fmt(v[1]); break;
      case 'hueSat': $('hue').value = v[0]; $('sat').value = v[1]; $('vHue').textContent = fmt(v[0]); $('vSat').textContent = fmt(v[1]); break;
      case 'lumaMix': $('lmix').value = v; $('vLmix').textContent = fmt(+v); break;
    }
  }

  // ---------- Abas ----------
  $('tabs').addEventListener('click', (e) => {
    const t = e.target.dataset.t; if (!t) return;
    document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('sel', b.dataset.t === t));
    document.querySelectorAll('main section').forEach((s) => s.classList.toggle('act', s.id === 't-' + t));
    drawCaps();
    e.target.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  });
  function markSel(gridId, val) { document.querySelectorAll('#' + gridId + ' button').forEach((b) => b.classList.toggle('sel', b.dataset.v === val)); }

  // ---------- Gravação ----------
  function setRec(on) { state.recording = on; $('rec').classList.toggle('on', on); $('rec').textContent = on ? '■ PARAR' : '● REC'; }
  $('rec').onclick = () => {
    const on = !state.recording;
    try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); actx.resume?.(); } catch {}
    if (on) {
      const sem = targets().filter((c) => c.noCard);
      if (sem.length) toast(`Atenção: ${sem.map((c) => c.name).join(', ')} informou que está sem cartão. Enviando REC mesmo assim.`, true);
      // Confere se a câmera realmente começou a gravar
      // Só vale a confirmação que vier da câmera DEPOIS deste toque (o app marca REC na hora, isso não conta)
      const t0 = Date.now();
      targets().forEach((c) => watchRec(c, t0));
    }
    else targets().forEach((c) => { c.recFail = false; c.recPress = 0; c.userStop = Date.now(); c.alarm = ''; });
    act('record', on); setRec(on); drawCardAlert();
  };
  // Bipe de alerta (3 bipes) quando a câmera não confirma a gravação
  let actx = null;
  // Silêncio: corta bipes e voz; tela e vibração continuam
  let muted = localStorage.getItem('mute') === '1';
  try { const sp = speechSynthesis.speak.bind(speechSynthesis); speechSynthesis.speak = (u) => { if (!muted) sp(u); }; } catch {}
  function setMute(on) {
    muted = !!on; localStorage.setItem('mute', muted ? '1' : '0');
    if (muted) try { speechSynthesis.cancel(); } catch {}
    $('muteBtn').innerHTML = muted ? ICO.mute : ICO.sound; $('muteBtn').classList.toggle('muted', muted); $('muteBar').hidden = !muted;
  }
  $('muteBtn').onclick = () => setMute(!muted); $('muteOff').onclick = () => setMute(false); setTimeout(() => setMute(muted), 0);
  // o navegador só libera o som depois de um toque
  const unlockA = () => { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state !== 'running') actx.resume(); } catch {} };
  addEventListener('keydown', unlockA, true); document.addEventListener('visibilitychange', () => { if (!document.hidden && actx) unlockA(); });
  addEventListener('pointerdown', () => { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state !== 'running') actx.resume(); } catch {} }, true);
  // Sobre
  $('aboutBtn').onclick = () => { $('aboutVer').textContent = $('ver').textContent; $('aboutDlg').showModal(); };
  $('aboutOk').onclick = () => $('aboutDlg').close();
  function recBeep() {
    if (muted) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      [0, 0.25, 0.5].forEach((t) => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = 880; g.gain.value = 0.25; o.connect(g); g.connect(actx.destination); o.start(actx.currentTime + t); o.stop(actx.currentTime + t + 0.15); });
    } catch {}
  }
  // Notificação do sistema: o Galaxy Watch espelha as notificações do celular
  function notify(txt) {
    try { if (window.Notification && Notification.permission === 'granted') navigator.serviceWorker?.ready.then((r) => r.showNotification('VMSLink', { body: txt, tag: 'cinelink-' + txt.slice(0, 20), renotify: true, requireInteraction: true, vibrate: [400, 100, 400] })).catch(() => new Notification('VMSLink', { body: txt })); } catch (e) {}
  }
  function connAlarm(c, what) {
    notify(`${camLbl(c)} ${what}`);
    recBeep(); navigator.vibrate?.([300, 100, 300]);
    const nm = camSay(c);
    try { const u = new SpeechSynthesisUtterance(`Atenção. ${nm} ${what}.`); u.lang = 'pt-BR'; setTimeout(() => speechSynthesis.speak(u), 800); } catch {}
    toast(`${camLbl(c)} ${what}`, true); log('!', `${camLbl(c)} ${what}`);
  }
  // Nome curto para falar e mostrar: "Câmera A" (letra da claquete ou ordem de conexão), nunca o ID inteiro
  const hhmmss0 = (s) => [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((x) => String(x).padStart(2, '0')).join(':');
  // Nome que é da própria câmera: "CAM C:xxxx" → "CAM C" (parte antes dos dois pontos) ou o campo Câmera da claquete
  function nomeDela(c) {
    const nm = String(c.name || '');
    if (nm.includes(':')) { const pre = nm.split(':')[0].trim().toUpperCase(); if (pre) return /^C[AÂ]M/.test(pre) ? pre : 'CAM ' + pre; }
    const id = (slateOf(c).camera || '').trim();
    return !id ? '' : /^c[aâ]m/i.test(id) ? id.toUpperCase() : 'CAM ' + id.toUpperCase();
  }
  function camLbl(c) {
    // câmera de outro aparelho usa o nome que ele dá; depois vem o nome escolhido em "Organizar"
    if (c.kind === 'Remoto' && c.label) return c.label;
    if (camIds[c.name]) return 'CAM ' + camIds[c.name].id;
    const dela = nomeDela(c); if (dela) return dela;
    // sem nenhum nome: ordem de conexão
    const i = state.cams.indexOf(c);
    return 'CAM ' + String.fromCharCode(65 + (i >= 0 ? i : 0));
  }
  // Para a voz: "CAM C" vira "Câmera C"
  const idAtem = (c) => (c.kind === 'ATEM' ? String(c.dest || String(c.id).replace('atem', '')) : String(atem.map[c.name] || ''));
  const camSay = (c) => camLbl(c).replace(/^c[aâ]m(era)?\s*/i, 'Câmera ');
  function watchRec(c, t0) {
    c.alarm = ''; c.alarmRepeat = false; c.recFail = false; if (!podeRec(c)) return; c.recPress = t0; if (c.kind === 'ATEM' || c.kind === 'Remoto') return;
    const ok = () => { const r = c.recRep; return r && r.on && r.t >= t0 - 50; };
    // a câmera pode demorar 1–2 s para confirmar pelo Bluetooth: primeiro só avisa "confirmando"
    setTimeout(() => { if (!c.closed && c.recPress === t0 && !ok()) { c.recConfirming = true; drawCams(); toast(`${camLbl(c)}: confirmando o REC…`); } }, 1200);
    setTimeout(() => {
        c.recConfirming = false;
        if (c.closed || !state.cams.includes(c) || c.recPress !== t0) return;
        if (ok()) { drawCams(); return; }
        c.recFail = true; c.recPress = 0;
        if (c.curAtt && c.curAtt.status === 'GRAVANDO') { c.curAtt.status = 'NÃO GRAVOU'; c.failAtt = c.curAtt; c.curAtt = null; saveAtt(); } else c.failAtt = addAtt(c, 'NÃO GRAVOU');
        c.failAt = Date.now();
        c.recStart = null; if (c.state) c.state.recording = false;
        bridgeSend({ type: 'upd', id: shareId(c), k: 'recFail', v: true }); bridgeSend({ type: 'upd', id: shareId(c), k: 'recording', v: false });
        if (!targets().some((x) => x.state?.recording)) setRec(false);
        drawCams(); recBeep();
        try { const u = new SpeechSynthesisUtterance(`Atenção. ${camSay(c)} não está gravando. Confira se o cartão está cheio ou travado.`); u.lang = 'pt-BR'; u.rate = 1.05; setTimeout(() => speechSynthesis.speak(u), 800); } catch {}
        toast(`${camLbl(c)} NÃO está gravando. Sem cartão, cartão cheio ou travado?`, true); navigator.vibrate?.([200, 80, 200]);
        log('!', `${camLbl(c)}: REC enviado mas a câmera não confirmou a gravação em 3,5 s`); notify(`${camLbl(c)} NÃO está gravando!`);
    }, 3500);
  }
  // Alarme durante a gravação: a câmera parou sozinha, o timecode congelou ou ela parou de responder
  function cardBack(c) {
    c.alarm = ''; c.recFail = false; c.alarmRepeat = false; c.noCard = false;
    bridgeSend({ type: 'upd', id: shareId(c), k: 'recFail', v: false }); bridgeSend({ type: 'upd', id: shareId(c), k: 'alarm', v: '' });
    toast(`${camLbl(c)}: cartão conectado`); log('✓', `${camLbl(c)}: cartão conectado, aviso apagado`);
    try { const u = new SpeechSynthesisUtterance(`${camSay(c)}, cartão conectado.`); u.lang = 'pt-BR'; speechSynthesis.speak(u); } catch {}
    drawCams();
  }
  function recAlarm(c, short, what, repeat) {
    if (c.alarm === short) return;
    c.alarm = short; c.recFail = true; c.alarmRepeat = !!repeat; c.alarmAt = Date.now();
    { const lastA = c.curAtt || [...atts].reverse().find((x) => x.cam === camLbl(c)); if (lastA && (lastA.status === 'GRAVANDO' || lastA.status === 'OK')) { lastA.status = short === 'PAROU DE GRAVAR' ? 'PAROU SOZINHA' : 'TRAVOU'; saveAtt(); } }
    if (!targets().some((x) => x.state?.recording)) setRec(false);
    drawCams(); recBeep(); navigator.vibrate?.([500, 150, 500, 150, 500]);
    const nm = camSay(c);
    try { const u = new SpeechSynthesisUtterance(`Atenção! ${nm} ${what}.`); u.lang = 'pt-BR'; setTimeout(() => speechSynthesis.speak(u), 700); } catch {}
    toast(`${camLbl(c)}: ${short}`, true); notify(`${camLbl(c)}: ${short}`); log('!', `${camLbl(c)}: ${short} (${what})`);
    bridgeSend({ type: 'upd', id: shareId(c), k: 'recFail', v: true }); bridgeSend({ type: 'upd', id: shareId(c), k: 'alarm', v: short });
  }
  setInterval(() => {
    const now = Date.now();
    for (const c of state.cams) {
      if (c.kind === 'Remoto' || c.kind === 'Demo' || c.kind === 'ATEM') continue;
      const rec = !!c.state?.recording;
      if (rec && c.kind === 'Rede' && (!c.lastPoll || now - c.lastPoll > 3000)) { c.lastPoll = now; c.do('recPoll'); }
      if (!rec || c.recPress || !c.recSince || now - c.recSince < 4000) continue;
      // 1) a câmera parou de mandar qualquer dado (Bluetooth manda bateria a cada segundo)
      if (c.lastRx && now - c.lastRx > 5000 && !c.reconnecting) recAlarm(c, 'CÂMERA NÃO RESPONDE', 'parou de responder durante a gravação. Confira se ainda está gravando', true);
      // 2) o timecode estava andando e congelou
      else if (c.tcSeen && c.tcSeen.n >= 3 && now - c.tcSeen.t > 2500) recAlarm(c, 'TIMECODE PAROU', 'está com o timecode parado. A gravação pode ter travado', true);
    }
    // repete o som enquanto o alarme não for visto
    for (const c of state.cams) if (c.alarm && c.alarmRepeat && now - (c.alarmBeep || 0) > 4000 && now - c.alarmAt > 3000) { c.alarmBeep = now; recBeep(); navigator.vibrate?.([300, 100, 300]); }
  }, 500);
  $('cardAlert').onclick = () => { for (const c of state.cams) if (c.alarm) { c.alarmRepeat = false; } toast('Alarme silenciado. Confira a câmera.'); };
  function drawRestore() {
    const rs = state.cams.filter((c) => c.needRestore);
    $('restoreBar').hidden = !rs.length;
    $('restoreBar').innerHTML = rs.map((c, i) => `<div class="row"><span style="flex:1">↺ <b>${camLbl(c)}</b> reconectou. A câmera pode ter voltado ao padrão.</span><button class="pri" data-rs="${i}">Reaplicar ajustes</button><button data-rsx="${i}">✕</button></div>`).join('');
    $('restoreBar').querySelectorAll('[data-rs]').forEach((b) => b.onclick = () => restoreCam(rs[+b.dataset.rs]));
    $('restoreBar').querySelectorAll('[data-rsx]').forEach((b) => b.onclick = () => { rs[+b.dataset.rsx].needRestore = false; drawRestore(); });
  }
  function drawCardAlert() {
    drawRestore();
    const bad = state.cams.filter((c) => c.noCard || c.recFail || c.reconnecting);
    $('cardAlert').hidden = !bad.length;
    // Cartão com "?" grande, piscando em vermelho
    const CARD = '<svg class="ic" viewBox="0 0 48 60" aria-hidden="true"><path d="M14 2h28a4 4 0 0 1 4 4v48a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V14z" fill="none" stroke="currentColor" stroke-width="4" stroke-linejoin="round"/><path d="M16 4v10M23 4v10M30 4v10M37 4v10" stroke="currentColor" stroke-width="3"/><text x="24" y="47" text-anchor="middle" font-size="26" font-weight="900" fill="currentColor" font-family="system-ui">?</text></svg>';
    const big = (t, sub) => `<div class="al">${CARD}<span class="q">?</span><div><b>${t}</b><small>${sub}</small></div></div>`;
    $('cardAlert').classList.toggle('big', bad.some((c) => !c.reconnecting));
    $('cardAlert').innerHTML = bad.map((c) => c.reconnecting ? `SEM CONEXÃO<br><small>${camLbl(c)} · tentando reconectar…</small>`
      : c.alarm ? big(c.alarm, `${camLbl(c)} · cartão cheio, travado ou sem cartão? · toque para silenciar`)
      : c.noCard ? big('SEM CARTÃO', c.name)
      : big('NÃO ESTÁ GRAVANDO', `${camLbl(c)} · cartão cheio, travado ou sem cartão?`)).join('');
  }

  // ---------- Lente ----------
  function setFocus(v, sendIt = true) {
    state.focus = v; $('focus').value = v; $('vFocus').textContent = Math.round(v * 100) + '%';
    const rp = document.getElementById('rackPos'); if (rp) rp.style.left = v * 100 + '%';
    if (sendIt) actThrottled('focus', 'focus', () => [v]);
  }
  $('focus').oninput = (e) => { if (typeof stopRackLoop === 'function') stopRackLoop(); setFocus(+e.target.value); };
  wireStep($('fcMinus'), $('focus'), -10); wireStep($('fcPlus'), $('focus'), 10); // − = mais perto, + = mais longe (1% por toque)
  $('afBtn').onclick = $('qAF').onclick = () => act('autoFocus');
  // Íris em f-stop (passos de 1/3)
  const STOPS = [1.0, 1.1, 1.2, 1.4, 1.6, 1.8, 2.0, 2.2, 2.5, 2.8, 3.2, 3.5, 4.0, 4.5, 5.0, 5.6, 6.3, 7.1, 8.0, 9.0, 10, 11, 13, 14, 16, 18, 20, 22];
  const fTxt = (f) => 'f/' + (f >= 10 ? Math.round(f) : f.toFixed(1));
  const nearestStop = (f) => STOPS.reduce((b, s, i) => (Math.abs(Math.log2(s / f)) < Math.abs(Math.log2(STOPS[b] / f)) ? i : b), 0);
  function showF(f) { $('fRead').textContent = fTxt(f); $('sIris').textContent = fTxt(f); $('fSlider').value = nearestStop(f); document.querySelectorAll('#fQuick button').forEach((b) => b.classList.toggle('sel', Math.abs(+b.dataset.f - f) < 0.05)); }
  function setF(i) { i = Math.max(0, Math.min(STOPS.length - 1, i)); const f = STOPS[i]; showF(f); actThrottled('fstop', 'fstop', () => [f]); }
  $('fSlider').oninput = (e) => setF(+e.target.value); // esquerda = abre, direita = fecha
  const curI = () => +$('fSlider').value;
  $('fMinus').onclick = () => setF(curI() - 1); // − abre
  $('fPlus').onclick = () => setF(curI() + 1); // + fecha
  [1.4, 2.0, 2.8, 4.0, 5.6, 8.0, 11, 16, 22].forEach((f) => { const b = document.createElement('button'); b.textContent = fTxt(f); b.dataset.f = f; b.onclick = () => setF(STOPS.indexOf(f)); $('fQuick').appendChild(b); });
  // ---------- Zoom com pontos A/B e loop com rampa ----------
  const zoomRun = { on: false, raf: 0, pos: 0 };
  const zab = JSON.parse(localStorage.getItem('zoomAB') || '{"a":null,"b":null}');
  const pct = (v) => Math.round(v * 100) + '%';
  // a lente andou e a câmera não disse onde parou: não mostra nem usa a posição antiga
  function zoomCego() { zoomRun.cego = true; $('zRead').textContent = $('vZoom').textContent = '—'; }
  const semPos = () => { if (zoomRun.cego) toast('A câmera não informou onde o zoom parou. Solte a barra de posição num ponto e tente de novo.', true); return zoomRun.cego; };
  function showZoom(v) {
    zoomRun.cego = false; zoomRun.pos = v; $('zoom').value = v; $('zRead').textContent = pct(v); $('vZoom').textContent = pct(v);
    $('zPos').style.left = (v * 100) + '%';
  }
  function sendZoom(v, ms = 70) { showZoom(v); actThrottled('zoom', 'zoom', () => [v], ms); }
  function drawAB() {
    for (const k of ['a', 'b']) {
      const K = k.toUpperCase(), v = zab[k];
      $('z' + K + 'val').textContent = v == null ? 'vazio' : pct(v);
      const m = $('zMark' + K); m.style.display = v == null ? 'none' : 'block'; if (v != null) m.style.left = (v * 100) + '%';
    }
  }
  // Perfil de velocidade trapezoidal: acelera durante "r" do tempo, velocidade constante, freia durante "r"
  function ramp(t, r) {
    if (r <= 0) return t;
    const vmax = 1 / (1 - r);
    if (t < r) return vmax * t * t / (2 * r);
    if (t > 1 - r) return 1 - vmax * (1 - t) * (1 - t) / (2 * r);
    return vmax * (r / 2 + t - r);
  }
  function moveZoom(from, to, done) {
    cancelAnimationFrame(zoomRun.raf);
    // duração 0: um pedido só, e a lente vai no ritmo dela, sem degraus. 4 s é a folga para ela chegar antes da pausa do loop
    if (!+$('zDur').value) { showZoom(to); act('zoom', to); if (done) zoomRun.hold = setTimeout(done, 4000); return; }
    const dur = +$('zDur').value * 1000 * Math.max(0.05, Math.abs(to - from) / Math.max(0.001, Math.abs((zab.b ?? 1) - (zab.a ?? 0)))), r = +$('zRamp').value / 100, t0 = performance.now();
    const step = (now) => {
      const x = Math.min(1, (now - t0) / dur);
      sendZoom(from + (to - from) * ramp(x, r), 40);
      if (x < 1) zoomRun.raf = requestAnimationFrame(step); else { act('zoom', to); done && done(); }
    };
    zoomRun.raf = requestAnimationFrame(step);
  }
  function stopLoop() { zoomRun.on = false; cancelAnimationFrame(zoomRun.raf); clearTimeout(zoomRun.hold); $('zLoop').classList.remove('on'); $('zLoop').innerHTML = ICO.play + ' Loop A ⇄ B'; }
  function loopTo(target) {
    if (!zoomRun.on) return;
    moveZoom(zoomRun.pos, zab[target], () => { zoomRun.hold = setTimeout(() => loopTo(target === 'a' ? 'b' : 'a'), +$('zHold').value * 1000); });
  }
  $('zLoop').onclick = () => {
    if (zoomRun.on) return stopLoop();
    if (zab.a == null || zab.b == null) return alert('Marque os pontos A e B primeiro.');
    if (+$('zDur').value && semPos()) return;
    zoomRun.on = true; $('zLoop').classList.add('on'); $('zLoop').innerHTML = ICO.stop + ' Parar loop';
    // vai até o ponto mais perto e começa o vai-e-volta
    loopTo(Math.abs(zoomRun.pos - zab.a) < 0.003 ? 'b' : 'a'); // se já está em A vai para B, senão volta para A
  };
  for (const k of ['a', 'b']) {
    const K = k.toUpperCase();
    $('zSet' + K).onclick = () => { if (semPos()) return; zab[k] = zoomRun.pos; localStorage.setItem('zoomAB', JSON.stringify(zab)); drawAB(); navigator.vibrate?.(30); };
    $('zGo' + K).onclick = () => { if (zab[k] == null || (+$('zDur').value && semPos())) return; stopLoop(); moveZoom(zoomRun.pos, zab[k]); };
  }
  // a barra manda a posição uma vez, ao soltar: várias posições seguidas faziam a lente arrancar e frear a cada uma
  $('zoom').oninput = (e) => { stopLoop(); zoomRun.dedo = true; $('zRead').textContent = pct(+e.target.value); };
  $('zoom').onchange = (e) => { zoomRun.dedo = false; stopLoop(); sendZoom(+e.target.value); };
  const zStep = (d) => { if (semPos()) return; stopLoop(); sendZoom(Math.max(0, Math.min(1, Math.round((zoomRun.pos + d) * 100) / 100))); };
  $('zMinus').onclick = () => zStep(-0.01); $('zPlus').onclick = () => zStep(0.01);
  $('zDur').oninput = () => { $('vZDur').textContent = +$('zDur').value ? fmt(+$('zDur').value, 1) + ' s' : 'da lente'; };
  $('zRamp').oninput = () => { $('vZRamp').textContent = $('zRamp').value + '%'; };
  $('zHold').oninput = () => { $('vZHold').textContent = fmt(+$('zHold').value, 1) + ' s'; };
  drawAB(); showZoom(0);
  $('aiBtn').onclick = $('qAI').onclick = () => act('autoIris');
  $('ois').onchange = (e) => act('ois', e.target.checked);
  $('rackDur').oninput = (e) => $('vRackDur').textContent = fmt(+e.target.value, 1) + ' s';

  // Rack focus: até 4 pontos, ida suave com rampa e loop entre os pontos marcados
  const rack = { raf: 0, on: false, hold: 0, idx: 0 };
  function drawRack() {
    const box = $('rackPts'); box.innerHTML = '';
    const bar = $('rackBar'); bar.querySelectorAll('.mk').forEach((m) => m.remove());
    'ABCD'.split('').forEach((n, i) => {
      const v = state.rack[i], col = document.createElement('div');
      const set = document.createElement('button'); set.className = 'abset'; set.textContent = 'Marcar ' + n;
      set.onclick = () => { state.rack[i] = state.focus; localStorage.setItem('rack', JSON.stringify(state.rack)); drawRack(); navigator.vibrate?.(30); };
      const go = document.createElement('button'); go.className = 'abgo'; go.innerHTML = `${n}<br><small>${v == null ? 'vazio' : Math.round(v * 100) + '%'}</small>`;
      go.disabled = v == null; go.onclick = () => { stopRackLoop(); rackTo(v); };
      col.append(set, go); box.appendChild(col);
      if (v != null) { const m = document.createElement('span'); m.className = 'mk'; m.textContent = n; m.style.left = v * 100 + '%'; bar.appendChild(m); }
    });
  }
  function rackTo(target, done) {
    cancelAnimationFrame(rack.raf);
    const dur = +$('rackDur').value * 1000, from = state.focus, r = +$('rackRamp').value / 100, t0 = performance.now();
    if (dur <= 0) { setFocus(target); done && done(); return; }
    const step = (now) => {
      const x = Math.min(1, (now - t0) / dur);
      setFocus(from + (target - from) * ramp(x, r));
      if (x < 1) rack.raf = requestAnimationFrame(step); else { act('focus', target); done && done(); }
    };
    rack.raf = requestAnimationFrame(step);
  }
  function stopRackLoop() { rack.on = false; cancelAnimationFrame(rack.raf); clearTimeout(rack.hold); $('rackLoop').classList.remove('on'); $('rackLoop').innerHTML = ICO.play + ' Loop entre os pontos'; }
  function rackNext() {
    if (!rack.on) return;
    const pts = state.rack.map((v, i) => ({ v, i })).filter((p) => p.v != null);
    rack.idx = (rack.idx + 1) % pts.length;
    rackTo(pts[rack.idx].v, () => { rack.hold = setTimeout(rackNext, +$('rackHold').value * 1000); });
  }
  $('rackLoop').onclick = () => {
    if (rack.on) return stopRackLoop();
    const pts = state.rack.filter((v) => v != null);
    if (pts.length < 2) return alert('Marque pelo menos dois pontos (A e B).');
    rack.on = true; rack.idx = -1; $('rackLoop').classList.add('on'); $('rackLoop').innerHTML = ICO.stop + ' Parar loop';
    rackNext();
  };
  $('rackDur').oninput = () => { $('vRackDur').textContent = fmt(+$('rackDur').value, 1) + ' s'; };
  $('rackRamp').oninput = () => { $('vRackRamp').textContent = $('rackRamp').value + '%'; };
  $('rackHold').oninput = () => { $('vRackHold').textContent = fmt(+$('rackHold').value, 1) + ' s'; };
  drawRack();

  // ---------- Exposição ----------
  const ISOS = [100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6400, 8000, 12800, 25600];
  // ISO (câmeras de cinema) ou Ganho em dB (Studio Camera, URSA Broadcast, Micro Studio)
  const GAINS = [-12, -10, -8, -6, -4, -2, 0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36];
  const expo = { mode: 'iso', manual: false, iso: null, gain: null };
  const isGainCam = (c) => c?.caps ? c.caps.includes('gainDb') && !c.caps.includes('iso') : /studio camera|ursa broadcast|micro studio/i.test(`${c?.model || ''} ${c?.name || ''}`);
  const gTxt = (g) => (g > 0 ? '+' : '') + g + ' dB';
  function expoList() { return expo.mode === 'gain' ? GAINS : ISOS; }
  function expoTxt(v) { return expo.mode === 'gain' ? gTxt(v) : String(v); }
  function drawExpo() {
    const list = expoList(), gain = expo.mode === 'gain';
    $('isoTitle').textContent = $('isoLbl').textContent = $('sIsoLbl').textContent = gain ? 'Ganho' : 'ISO';
    $('modeIso').classList.toggle('sel', !gain); $('modeGain').classList.toggle('sel', gain);
    $('isoSlider').max = list.length - 1;
    const quick = gain ? [-12, -6, 0, 6, 12, 18, 24, 30, 36] : [200, 400, 800, 1250, 1600, 3200, 6400, 12800];
    $('isoGrid').innerHTML = '';
    quick.forEach((v) => { const b = document.createElement('button'); b.textContent = expoTxt(v); b.dataset.v = String(v); b.onclick = () => setExpo(list.indexOf(v)); $('isoGrid').appendChild(b); });
    showExpo(gain ? expo.gain : expo.iso);
  }
  function showExpo(v) {
    const list = expoList();
    $('isoRead').textContent = v == null ? '—' : expoTxt(v); $('sIso').textContent = v == null ? '—' : expoTxt(v);
    if (v != null) $('isoSlider').value = list.reduce((b, x, i) => (Math.abs(x - v) < Math.abs(list[b] - v) ? i : b), 0);
    markSel('isoGrid', String(v));
  }
  function setExpo(i) {
    const list = expoList(); i = Math.max(0, Math.min(list.length - 1, i)); const v = list[i];
    if (expo.mode === 'gain') { expo.gain = v; actThrottled('gain', 'gainDb', () => [v]); } else { expo.iso = v; actThrottled('iso', 'iso', () => [v]); }
    showExpo(v);
  }
  $('isoSlider').oninput = (e) => setExpo(+e.target.value);
  $('isoMinus').onclick = () => setExpo(+$('isoSlider').value - 1);
  $('isoPlus').onclick = () => setExpo(+$('isoSlider').value + 1);
  $('modeIso').onclick = () => { expo.mode = 'iso'; expo.manual = true; drawExpo(); };
  $('modeGain').onclick = () => { expo.mode = 'gain'; expo.manual = true; drawExpo(); };
  function autoExpoMode() {
    const c = viewCam(); if (!c || expo.manual) return;
    const m = isGainCam(c) ? 'gain' : 'iso';
    $('isoAuto').textContent = c.model ? `(automático pelo modelo)` : '';
    if (m !== expo.mode) { expo.mode = m; drawExpo(); }
  }
  drawExpo();
  // Obturador em ângulo ou velocidade, com − / +, barra e atalhos
  const ANGLES = [11.2, 15, 22.5, 30, 45, 60, 72, 90, 120, 144, 150, 172.8, 180, 216, 270, 324, 360];
  const SPEEDS = [24, 25, 30, 40, 48, 50, 60, 75, 80, 96, 100, 120, 125, 150, 200, 250, 500, 1000, 2000];
  const shut = { angle: 180, speed: 50 };
  const shTxt = (v, angle) => (angle ? String(v) + '°' : '1/' + v);
  function shList() { return state.shutterMode === 'angle' ? ANGLES : SPEEDS; }
  function drawShutter() {
    const angle = state.shutterMode === 'angle', list = shList();
    $('modeAng').classList.toggle('sel', angle); $('modeSpd').classList.toggle('sel', !angle);
    $('shLbl').textContent = angle ? 'Ângulo' : 'Velocidade';
    $('shSlider').max = list.length - 1;
    const quick = angle ? [45, 90, 144, 172.8, 180, 270, 360] : [24, 25, 30, 48, 50, 60, 100, 120, 250];
    const g = $('shutGrid'); g.innerHTML = '';
    quick.forEach((v) => { const b = document.createElement('button'); b.textContent = shTxt(v, angle); b.dataset.v = String(v); b.onclick = () => setShut(list.indexOf(v)); g.appendChild(b); });
    showShut(angle ? shut.angle : shut.speed);
  }
  function showShut(v) {
    const angle = state.shutterMode === 'angle', list = shList();
    if (v == null) return;
    $('shRead').textContent = shTxt(v, angle); $('sShut').textContent = shTxt(v, angle);
    $('shSlider').value = list.reduce((b, x, i) => (Math.abs(x - v) < Math.abs(list[b] - v) ? i : b), 0);
    markSel('shutGrid', String(v));
  }
  function setShut(i) {
    const list = shList(); i = Math.max(0, Math.min(list.length - 1, i)); const v = list[i];
    if (state.shutterMode === 'angle') { shut.angle = v; actThrottled('shut', 'shutterAngle', () => [v]); } else { shut.speed = v; actThrottled('shut', 'shutterSpeed', () => [v]); }
    showShut(v);
  }
  $('shSlider').oninput = (e) => setShut(+e.target.value);
  $('shMinus').onclick = () => setShut(+$('shSlider').value - 1);
  $('shPlus').onclick = () => setShut(+$('shSlider').value + 1);
  // Modo do obturador: padrão em ângulo. Quando a câmera informa o modo que está usando (ela manda 1.11 = ângulo
  // ou 1.12 = velocidade; na rede o /video/shutter só traz o campo do modo dela), o app passa a mostrar igual à câmera.
  shut.seen = {}; shut.userAt = 0; shut.cam = null;
  function shutFollow(kind) {
    if (!kind) return; const now = Date.now(), other = kind === 'angle' ? 'speed' : 'angle';
    shut.seen[kind] = now;
    if (now - (shut.seen[other] || 0) < 600) return; // a câmera mandou os dois juntos: não dá para saber, fica como está
    shut.cam = kind; $('shSrc').textContent = 'A câmera está em ' + (kind === 'angle' ? 'ângulo' : 'velocidade');
    if (now - shut.userAt > 4000 && state.shutterMode !== kind) { state.shutterMode = kind; drawShutter(); }
  }
  $('modeAng').onclick = () => { shut.userAt = Date.now(); state.shutterMode = 'angle'; drawShutter(); };
  $('modeSpd').onclick = () => { shut.userAt = Date.now(); state.shutterMode = 'speed'; drawShutter(); };
  drawShutter();

  // ---------- Filtro ND (1.16, em stops) ----------
  // Pocket 6K Pro e URSA têm ND interno: sem filtro, 2, 4 e 6 stops. A câmera informa o valor ao conectar e sempre que muda
  // (inclusive pela roda/botão dela). O app confere se ela respondeu; no Bluetooth, se não responder, reenvia com o modo de exibição.
  const ND_STOPS = [0, 2, 4, 6];
  const nd = { v: null, mode: +(localStorage.getItem('ndMode') || 0), fromCam: false };
  const ndTxt = (st, mode = nd.mode) => {
    if (st == null) return '—'; if (!st) return 'Sem ND';
    const x = Math.round(st * 10) / 10;
    return mode === 1 ? 'ND ' + (0.3 * x).toFixed(1) : mode === 2 ? '1/' + Math.round(2 ** x) : x + ' stops';
  };
  function drawNd() {
    const g = $('ndGrid'); g.innerHTML = '';
    ND_STOPS.forEach((st) => {
      const b = document.createElement('button'); b.dataset.v = String(st);
      b.innerHTML = st ? `${ndTxt(st)}<br><small>${ndTxt(st, nd.mode === 0 ? 1 : 0)}</small>` : 'Sem ND<br><small>livre</small>';
      b.onclick = () => setNd(st); g.appendChild(b);
    });
    [0, 1, 2].forEach((i) => $('ndM' + i).classList.toggle('sel', nd.mode === i));
    showNd(nd.v);
  }
  function showNd(v) {
    if (v == null) { $('ndRead').textContent = '—'; return; }
    nd.v = +v; $('ndRead').textContent = ndTxt(nd.v); const h = $('hNd'); if (h) h.textContent = nd.v ? (nd.mode === 1 ? (0.3 * nd.v).toFixed(1) : nd.mode === 2 ? '1/' + Math.round(2 ** nd.v) : nd.v) : '0';
    document.querySelectorAll('#ndGrid button').forEach((b) => b.classList.toggle('sel', Math.abs(+b.dataset.v - nd.v) < 0.3));
  }
  function setNd(st) {
    st = Math.max(0, Math.min(6, st)); showNd(st); act('nd', st);
    const t0 = Date.now(), cams = targets().filter((c) => c.kind !== 'Demo');
    for (const c of cams) c.ndWait = st;
    setTimeout(() => {
      for (const c of cams) if (c.ndWait === st && !(c.ndAt > t0 && Math.abs((c.state?.nd ?? -1) - st) < 0.3)) {
        if (c.kind === 'Bluetooth' || c.kind === 'ATEM') { log('·', `${camLbl(c)}: ND sem resposta, reenviando com o modo de exibição`); doOn(c, 'nd', [st, nd.mode]); }
        setTimeout(() => { if (c.ndWait === st && !(c.ndAt > t0 && Math.abs((c.state?.nd ?? -1) - st) < 0.3)) log('!', `${camLbl(c)}: a câmera não confirmou o ND ${ndTxt(st)}. Ela tem filtro ND interno?`); drawNdCams(); }, 1500);
      }
      drawNdCams();
    }, 1500);
  }
  function drawNdCams() {
    const el = $('ndCams'); if (!el) return;
    el.innerHTML = state.cams.length ? state.cams.map((c) => {
      const v = c.state?.nd, ok = v != null;
      return `<div class="ndc ${ok ? 'ok' : ''}"><b>${camLbl(c)}</b><span>${ok ? ndTxt(v) : 'não informou'}</span><small>${ok ? 'lido da câmera às ' + new Date(c.ndAt || Date.now()).toTimeString().slice(0, 8) : 'sem ND interno ou ainda conectando'}</small></div>`;
    }).join('') : '<p class="hint" style="margin:0">Conecte uma câmera para ler o ND dela.</p>';
  }
  $('ndMinus').onclick = () => setNd((nd.v ?? 0) - 2);
  $('ndPlus').onclick = () => setNd((nd.v ?? 0) + 2);
  [0, 1, 2].forEach((i) => { $('ndM' + i).onclick = () => { nd.mode = i; localStorage.setItem('ndMode', String(i)); drawNd(); }; });
  drawNd(); drawNdCams();

  function sendWB() {
    const k = +$('wbK').value, t = +$('wbT').value;
    $('vWbK').textContent = k + 'K'; $('wbRead').textContent = k + 'K'; $('vWbT').textContent = (t > 0 ? '+' : '') + t; $('sWb').textContent = k + 'K';
    actThrottled('wb', 'wb', () => [k, t]);
  }
  $('wbK').oninput = $('wbT').oninput = sendWB;
  const stepIn = (id, d) => { const el = $(id); el.value = Math.max(+el.min, Math.min(+el.max, +el.value + d)); sendWB(); };
  $('wbMinus').onclick = () => stepIn('wbK', -50); $('wbPlus').onclick = () => stepIn('wbK', 50);
  $('tMinus').onclick = () => stepIn('wbT', -1); $('tPlus').onclick = () => stepIn('wbT', 1);
  [['sun', 'Sol', 5600], ['cloud', 'Nublado', 6500], ['bulb', 'Tungstênio', 3200], ['tube', 'Fluorescente', 4000], ['sunset', 'Entardecer', 4500]].forEach(([ic, n, k]) => {
    const b = document.createElement('button'); b.className = 'icb'; b.dataset.k = k; b.innerHTML = `${ICO[ic]}<span>${n}</span><small>${k}K</small>`;
    b.onclick = () => { $('wbK').value = k; $('wbT').value = 0; sendWB(); };
    $('wbPresets').appendChild(b);
  });
  { const a = $('awbBtn'); a.className = 'icb'; a.innerHTML = `${ICO.auto}<span>Auto WB</span><small>uma vez</small>`; $('wbPresets').appendChild(a); a.closest('.row')?.remove(); }
  $('awbBtn').onclick = $('qAWB').onclick = () => act('autoWB');

  // ---------- Cor ----------
  document.querySelectorAll('[data-cc]').forEach((box) => {
    const name = box.dataset.cc, min = +box.dataset.min, max = +box.dataset.max;
    ['R', 'G', 'B', 'Y'].forEach((ch, i) => {
      const lab = document.createElement('span'); lab.textContent = ch; lab.className = ch.toLowerCase();
      const r = document.createElement('input'); r.type = 'range'; r.min = min; r.max = max; r.step = 0.01; r.value = state.cc[name][i];
      r.style.accentColor = { R: '#ff6b6b', G: '#5fd38d', B: '#6ba6ff', Y: '#ddd' }[ch];
      const val = document.createElement('span'); val.className = 'val'; val.textContent = fmt(+r.value);
      r.oninput = () => { state.cc[name][i] = +r.value; val.textContent = fmt(+r.value); wheels[name]?.sync(); actThrottled(name, name, () => state.cc[name]); };
      r.ondblclick = () => { r.value = box.dataset.def; r.oninput(); };
      box.append(lab, r, val);
    });
  });
  // ---------- Rodas de cor (lift / gamma / gain / offset) ----------
  // Cada roda converte a posição do ponto (ângulo + distância) em deslocamentos R, G, B
  // somando zero (não muda o brilho). O brilho fica no controle "Y" abaixo da roda.
  const AX = { r: 103 * Math.PI / 180, g: 223 * Math.PI / 180, b: 343 * Math.PI / 180 }; // eixos como num vetorscópio
  const WHEEL = {
    lift: { def: 0, reach: 0.5, ymin: -1, ymax: 1 },
    gamma: { def: 0, reach: 1, ymin: -2, ymax: 2 },
    gain: { def: 1, reach: 1, ymin: 0, ymax: 4 },
    offset: { def: 0, reach: 1, ymin: -2, ymax: 2 },
  };
  const wheels = {};
  function rgbFromPos(x, y, reach) {
    const th = Math.atan2(y, x), m = Math.hypot(x, y) * reach;
    return [AX.r, AX.g, AX.b].map((a) => m * Math.cos(th - a));
  }
  function posFromRgb(d, reach) {
    const mean = (d[0] + d[1] + d[2]) / 3, c = d.map((v) => v - mean);
    let x = 0, y = 0; [AX.r, AX.g, AX.b].forEach((a, i) => { x += c[i] * Math.cos(a); y += c[i] * Math.sin(a); });
    return [x / 1.5 / reach, y / 1.5 / reach];
  }
  function paintWheelBg(cv) {
    const n = cv.width, ctx = cv.getContext('2d'), img = ctx.createImageData(n, n), R = n / 2;
    for (let py = 0; py < n; py++) for (let px = 0; px < n; px++) {
      const x = (px - R) / R, y = -(py - R) / R, r = Math.hypot(x, y), o = (py * n + px) * 4;
      if (r > 1) { img.data[o + 3] = 0; continue; }
      const th = Math.atan2(y, x), s = Math.min(1, r) * 0.55;
      img.data[o] = 255 * (0.42 + s * Math.cos(th - AX.r));
      img.data[o + 1] = 255 * (0.42 + s * Math.cos(th - AX.g));
      img.data[o + 2] = 255 * (0.42 + s * Math.cos(th - AX.b));
      img.data[o + 3] = r > 0.985 ? 255 * (1 - r) / 0.015 : 255;
    }
    return img;
  }
  let wheelBg = null;
  document.querySelectorAll('[data-wheel]').forEach((card) => {
    const name = card.dataset.wheel, W = WHEEL[name];
    const cv = document.createElement('canvas'); cv.width = cv.height = 240;
    const rgbv = document.createElement('div'); rgbv.className = 'rgbv';
    const lum = document.createElement('div'); lum.className = 'lum';
    lum.innerHTML = `<span>Y</span><input type="range" min="${W.ymin}" max="${W.ymax}" step="0.01" value="${W.def}"><span class="val" style="min-width:36px">${fmt(W.def)}</span>`;
    const rst = document.createElement('button'); rst.textContent = 'Zerar';
    card.append(cv, rgbv, lum, rst);
    const ySl = lum.querySelector('input'), yVal = lum.querySelector('.val');
    const w = { pos: [0, 0] };
    const draw = () => {
      const ctx = cv.getContext('2d'); wheelBg = wheelBg || paintWheelBg(cv);
      ctx.putImageData(wheelBg, 0, 0);
      const R = cv.width / 2;
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(R, 8); ctx.lineTo(R, cv.width - 8); ctx.moveTo(8, R); ctx.lineTo(cv.width - 8, R); ctx.stroke();
      ctx.beginPath(); ctx.arc(R, R, R * 0.5, 0, Math.PI * 2); ctx.stroke();
      const [x, y] = w.pos, px = R + x * (R - 10), py = R - y * (R - 10);
      ctx.beginPath(); ctx.moveTo(R, R); ctx.lineTo(px, py); ctx.strokeStyle = 'rgba(255,255,255,.6)'; ctx.stroke();
      ctx.beginPath(); ctx.arc(px, py, 9, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = '#111'; ctx.stroke();
      const v = state.cc[name]; rgbv.textContent = `R ${fmt(v[0])} G ${fmt(v[1])} B ${fmt(v[2])}`;
    };
    const commit = () => {
      const d = rgbFromPos(w.pos[0], w.pos[1], W.reach);
      state.cc[name] = [W.def + d[0], W.def + d[1], W.def + d[2], +ySl.value];
      refreshCC(name, true); draw();
      actThrottled(name, name, () => state.cc[name]);
    };
    let drag = null, lastTap = 0;
    cv.onpointerdown = (e) => {
      const now = Date.now();
      if (now - lastTap < 300) { w.pos = [0, 0]; commit(); lastTap = 0; return; }
      lastTap = now; cv.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY };
    };
    cv.onpointermove = (e) => {
      if (!drag) return;
      const size = cv.getBoundingClientRect().width / 2, k = e.shiftKey ? 0.15 : 0.5;
      let x = w.pos[0] + (e.clientX - drag.x) / size * k, y = w.pos[1] - (e.clientY - drag.y) / size * k;
      const r = Math.hypot(x, y); if (r > 1) { x /= r; y /= r; }
      w.pos = [x, y]; drag = { x: e.clientX, y: e.clientY }; commit();
    };
    cv.onpointerup = cv.onpointercancel = () => { drag = null; };
    ySl.oninput = () => { yVal.textContent = fmt(+ySl.value); commit(); };
    ySl.ondblclick = () => { ySl.value = W.def; ySl.oninput(); };
    rst.onclick = () => { w.pos = [0, 0]; ySl.value = W.def; yVal.textContent = fmt(W.def); commit(); };
    w.sync = () => {
      const v = state.cc[name];
      const p = posFromRgb([v[0] - W.def, v[1] - W.def, v[2] - W.def], W.reach);
      const r = Math.hypot(...p); w.pos = r > 1 ? [p[0] / r, p[1] / r] : p;
      ySl.value = v[3]; yVal.textContent = fmt(v[3]); draw();
    };
    wheels[name] = w; draw();
  });

  function refreshCC(name, fromWheel) {
    if (!fromWheel) wheels[name]?.sync();
    const inputs = document.querySelectorAll(`[data-cc="${name}"] input`);
    const vals = document.querySelectorAll(`[data-cc="${name}"] .val`);
    state.cc[name].forEach((v, i) => { if (inputs[i]) { inputs[i].value = v; vals[i].textContent = fmt(v); } });
  }
  const sendContrast = () => { $('vCtr').textContent = fmt(+$('ctr').value); $('vPiv').textContent = fmt(+$('piv').value); actThrottled('ctr', 'contrast', () => [+$('piv').value, +$('ctr').value]); };
  $('ctr').oninput = $('piv').oninput = sendContrast;
  const sendHS = () => { $('vSat').textContent = fmt(+$('sat').value); $('vHue').textContent = fmt(+$('hue').value); actThrottled('hs', 'hueSat', () => [+$('hue').value, +$('sat').value]); };
  $('sat').oninput = $('hue').oninput = sendHS;
  $('lmix').oninput = (e) => { $('vLmix').textContent = fmt(+e.target.value); actThrottled('lmix', 'lumaMix', () => [+e.target.value]); };
  $('ccReset').onclick = () => {
    act('resetColor');
    state.cc = { lift: [0, 0, 0, 0], gamma: [0, 0, 0, 0], gain: [1, 1, 1, 1], offset: [0, 0, 0, 0] };
    Object.keys(state.cc).forEach(refreshCC);
    $('ctr').value = 1; $('piv').value = .5; $('sat').value = 1; $('hue').value = 0; $('lmix').value = 1;
    ['vCtr', 'vSat', 'vLmix'].forEach((i) => $(i).textContent = '1,00'); $('vPiv').textContent = '0,50'; $('vHue').textContent = '0,00';
  };

  // ---------- Monitor ----------
  // Matriz de atalhos: funções × saídas da câmera
  const OUT = window.CamOutputs;
  function monOn(cam, out, key) { return !!cam?.mon?.[out]?.[key]; }
  function featureOk(cam, f) { return cam?.kind === 'Bluetooth' ? !!f.ble : cam?.kind === 'Rede' ? !!f.rest : true; }
  function setMon(out, key, on) {
    for (const c of targets()) if ((c.outputs || []).includes(out)) c.do('monitor', out, key, on);
  }
  function drawMonitor() {
    const cam = viewCam(), box = $('monMatrix'), ob = $('monOuts');
    if (!cam) { box.innerHTML = ''; ob.innerHTML = ''; $('monModel').textContent = 'Conecte uma câmera para ver as saídas dela.'; return; }
    const outs = cam.outputs || Object.keys(OUT.OUTPUTS);
    if (state.monOut !== 'all' && !outs.includes(state.monOut)) state.monOut = outs[0];
    $('monModel').textContent = `${cam.name}${cam.model ? ' · ' + cam.model : ''}` + (state.target === 'all' && state.cams.length > 1 ? ' (aplicando em todas as câmeras)' : '');
    ob.innerHTML = '';
    [...outs, 'all'].forEach((o) => {
      const b = document.createElement('button'); b.textContent = o === 'all' ? 'Todas' : OUT.OUTPUTS[o].label;
      b.classList.toggle('sel', state.monOut === o); b.onclick = () => { state.monOut = o; drawMonitor(); }; ob.appendChild(b);
    });
    const sel = state.monOut === 'all' ? outs : [state.monOut];
    box.innerHTML = '';
    OUT.FEATURES.forEach((f) => {
      const ok = featureOk(cam, f), on = sel.every((o) => monOn(cam, o, f.key));
      const l = document.createElement('label'); l.className = 'sw' + (ok ? '' : ' off');
      l.innerHTML = `<small></small><input type="checkbox"><i></i>`;
      l.querySelector('small').textContent = f.label + (!f.ble ? ' ⓡ' : '');
      const inp = l.querySelector('input'); inp.checked = on; inp.disabled = !ok;
      inp.onchange = () => sel.forEach((o) => setMon(o, f.key, inp.checked));
      box.appendChild(l);
    });
    const peakAll = outs.length && outs.every((o) => monOn(cam, o, 'focusAssist'));
    $('peakBtn').classList.toggle('sel', !!peakAll);
  }
  $('peakBtn').onclick = () => { const cam = viewCam(); if (!cam) return; const outs = cam.outputs || []; const allOn = outs.every((o) => monOn(cam, o, 'focusAssist')); outs.forEach((o) => setMon(o, 'focusAssist', !allOn)); };
  // ---- Ajustes de monitor (focus assist, zebra, frame guide, tela) ----
  const mon = { fa: [0, 0], ovl: [0, 100, 0, 0] };
  const sendFa = () => act('focusAssistMode', mon.fa[0], mon.fa[1]);
  $('faMode').onclick = (e) => { const v = e.target.closest('button')?.dataset.v; if (v == null) return; mon.fa[0] = +v; markSel('faMode', v); sendFa(); };
  $('faColor').onclick = (e) => { const v = e.target.closest('button')?.dataset.v; if (v == null) return; mon.fa[1] = +v; markSel('faColor', v); sendFa(); };
  const FG = [['Off', 0], ['2.4:1', 1], ['2.39:1', 2], ['2.35:1', 3], ['1.85:1', 4], ['16:9', 5], ['14:9', 6], ['4:3', 7], ['2:1', 8], ['4:5', 9], ['1:1', 10]];
  $('fgGrid').innerHTML = FG.map(([n, v]) => `<button data-v="${v}">${n}</button>`).join('');
  const sendOvl = () => actThrottled('ovl', 'overlays33', () => mon.ovl.slice(), 120);
  function showOvl() {
    const [st, op, sa, gr] = mon.ovl; markSel('fgGrid', String(st));
    $('fgOp').value = op; $('vFgOp').textContent = op + '%'; $('safePct').value = sa; $('vSafe').textContent = sa ? sa + '%' : 'Off';
    document.querySelectorAll('#gridSw input').forEach((c) => c.checked = !!(gr & +c.dataset.bit));
  }
  $('fgGrid').onclick = (e) => { const v = e.target.dataset.v; if (v == null) return; mon.ovl[0] = +v; showOvl(); sendOvl(); };
  $('fgOp').oninput = (e) => { mon.ovl[1] = +e.target.value; showOvl(); sendOvl(); };
  $('safePct').oninput = (e) => { mon.ovl[2] = +e.target.value; showOvl(); sendOvl(); };
  document.querySelectorAll('#gridSw input').forEach((c) => c.onchange = () => { mon.ovl[3] = [...document.querySelectorAll('#gridSw input:checked')].reduce((n, x) => n | +x.dataset.bit, 0); sendOvl(); });
  $('zebraLvl').oninput = (e) => { $('vZebra').textContent = e.target.value + '%'; actThrottled('zebra', 'zebraLevel', () => [e.target.value / 100]); };
  $('peakLvl').oninput = (e) => { $('vPeak').textContent = e.target.value + '%'; actThrottled('peak', 'peakingLevel', () => [e.target.value / 100]); };
  $('bright').oninput = (e) => { $('vBright').textContent = e.target.value + '%'; actThrottled('bright', 'brightness', () => [e.target.value / 100]); };
  $('tcSrc').onclick = (e) => { const v = e.target.dataset.v; if (v == null) return; markSel('tcSrc', v); act('tcSource', +v); };
  for (const id of ['fgOp', 'safePct', 'zebraLvl', 'peakLvl', 'bright']) { wireStep($(id + 'M'), $(id), -1); wireStep($(id + 'P'), $(id), 1); }
  showOvl();
  $('barsBtn').onclick = $('qBars').onclick = () => act('colorBars', 5);

  // ---------- Gravação (configurações) ----------
  document.querySelectorAll('[data-dr]').forEach((b) => b.onclick = () => {
    act('dynamicRange', +b.dataset.dr); state.lastDr = +b.dataset.dr;
    document.querySelectorAll('[data-dr]').forEach((x) => x.classList.toggle('sel', x === b));
  });
  const famVar = { 3: 2, 2: 0 }; // última qualidade usada em cada família (BRAW 3:1, ProRes HQ)
  function markCodec(c, v) {
    famVar[c] = v; state.lastCodec = [c, v]; showFam(c); if (typeof drawRes === 'function') drawRes();
    document.querySelectorAll('[data-codec]').forEach((x) => x.classList.toggle('sel', x.dataset.codec === c + ',' + v));
  }
  // Resoluções por família de codec (tabela por modelo; pela rede usa a lista que a própria câmera informa)
  const RES6K = { 3: [['6K', 6144, 3456], ['6K 2.4:1', 6144, 2560], ['5.7K 17:9', 5744, 3024], ['4K DCI', 4096, 2160], ['3.7K 6:5A', 3728, 3104], ['2.8K 17:9', 2880, 1512]],
    2: [['4K DCI', 4096, 2160], ['Ultra HD', 3840, 2160], ['HD', 1920, 1080]] };
  const RES4K = { 3: [['4K DCI', 4096, 2160], ['4K 2.4:1', 4096, 1720], ['Ultra HD', 3840, 2160], ['2.8K 4:3A', 2880, 2160], ['2.6K 16:9', 2688, 1512], ['HD', 1920, 1080]],
    2: [['4K DCI', 4096, 2160], ['Ultra HD', 3840, 2160], ['HD', 1920, 1080]] };
  const RES_NAME = { '6144x3456': '6K', '6144x2560': '6K 2.4:1', '5744x3024': '5.7K 17:9', '4096x2160': '4K DCI', '3840x2160': 'Ultra HD', '1920x1080': 'HD', '3728x3104': '3.7K 6:5A', '2880x1512': '2.8K 17:9', '2868x1512': '2.8K 17:9', '4096x1720': '4K 2.4:1', '2880x2160': '2.8K 4:3A', '2688x1512': '2.6K 16:9', '6048x4032': '6K 3:2', '6048x2520': '6K 2.4:1', '4832x2032': '4.8K 2.4:1' };
  function resList(fam) {
    const c = viewCam(), sup = c?.state?.supported;
    if (Array.isArray(sup) && sup.length) {
      const pre = fam === 3 ? 'braw' : 'prores', seen = new Set(), out = [];
      for (const x of sup) if (x.w && x.codecs.some((k) => String(k).toLowerCase().startsWith(pre)) && !seen.has(x.w + 'x' + x.h)) { seen.add(x.w + 'x' + x.h); out.push([RES_NAME[x.w + 'x' + x.h] || `${x.w}×${x.h}`, x.w, x.h]); }
      if (out.length) return out;
    }
    const m = (c?.model || c?.name || '') + '';
    return (/4k/i.test(m) && !/6k/i.test(m) ? RES4K : RES6K)[fam];
  }
  const curFam = () => +(document.querySelector('#codecFam .sel')?.dataset.fam || 3);
  function drawRes() {
    const fam = curFam(), cur = viewCam()?.state?.res;
    $('resGrid').innerHTML = '';
    for (const [n, w, h] of resList(fam)) {
      const b = document.createElement('button'); b.innerHTML = `<span>${n}</span><small>${w} × ${h}</small>`;
      b.classList.toggle('sel', !!cur && cur[0] === w && cur[1] === h);
      b.onclick = () => { act('resolution', w, h, fpsUi.fps); if (fam === 3) lastBrawRes = [w, h]; };
      $('resGrid').appendChild(b);
    }
  }
  let lastBrawRes = null;
  function sendCodec(c, v) {
    const prevFam = state.lastCodec?.[0], cur = viewCam()?.state?.res, list = resList(c);
    const fits = cur && list.some(([, w, h]) => w === cur[0] && h === cur[1]);
    markCodec(c, v); drawRes();
    const camFam = viewCam()?.state?.codec?.[0];
    const needSeq = (camFam != null ? camFam !== c : prevFam != null ? prevFam !== c : c === 2) || (cur && !fits);
    if (!needSeq) { act('codec', c, v); return; }
    // Troca de família: passa por 4K DCI (vale nos dois), troca o codec e vai para a resolução padrão da família
    const tgt = c === 2 ? (list.find(([n]) => n === 'Ultra HD') || list[0]) : (lastBrawRes ? ['', ...lastBrawRes] : list.find(([n]) => n === '4K DCI') || list[0]);
    toast(`Trocando para ${c === 2 ? 'ProRes' : 'Blackmagic RAW'} (${tgt[0] || 'resolução anterior'})… pode levar alguns segundos`);
    act('codecSwitch', c, v, tgt[1], tgt[2]);
  }
  document.querySelectorAll('[data-codec]').forEach((b) => b.onclick = () => { const [c, v] = b.dataset.codec.split(',').map(Number); sendCodec(c, v); });
  const sendAudio = () => { $('vAL').textContent = Math.round($('aL').value * 100) + '%'; $('vAR').textContent = Math.round($('aR').value * 100) + '%'; actThrottled('aud', 'audio', () => [+$('aL').value, +$('aR').value]); };
  $('aL').oninput = $('aR').oninput = sendAudio;
  wireStep($('aLm'), $('aL'), -1); wireStep($('aLp'), $('aL'), 1); wireStep($('aRm'), $('aR'), -1); wireStep($('aRp'), $('aR'), 1);
  const lvl = (id, vid, action) => { $(id).oninput = (e) => { $(vid).textContent = Math.round(e.target.value * 100) + '%'; actThrottled(action, action, () => [+e.target.value]); }; };
  lvl('aHp', 'vHp', 'headphones'); lvl('aSp', 'vSp', 'speaker');
  wireStep($('hpM'), $('aHp'), -1); wireStep($('hpP'), $('aHp'), 1); wireStep($('spM'), $('aSp'), -1); wireStep($('spP'), $('aSp'), 1);
  // ---- Fonte de áudio por canal ----
  const SRC = ['Camera - Left', 'Camera - Right', 'Camera - Mono', 'XLR1 - Mic', 'XLR1 - Line', 'XLR2 - Mic', 'XLR2 - Line',
    '3.5mm Left - Line', '3.5mm Right - Line', '3.5mm Mono - Line', '3.5mm Left - Mic', '3.5mm Right - Mic', '3.5mm Mono - Mic', 'None'];
  const SRC_PT = (x) => x === 'None' ? 'Desligado' : x.replace('Camera', 'Câmera');
  const aud = { src: JSON.parse(localStorage.getItem('audSrc') || '["Camera - Left","Camera - Right"]'), ph: [false, false] };
  const srcList = () => (Array.isArray(viewCam()?.state?.audInputs) && viewCam().state.audInputs.length ? viewCam().state.audInputs : SRC);
  const xlrMic = (x) => /^XLR\d\s*-\s*Mic/i.test(x);
  function drawAud() {
    const bt = viewCam()?.kind === 'Bluetooth';
    document.querySelectorAll('.ach').forEach((c) => c.classList.toggle('bt', bt));
    document.querySelectorAll('.ach').forEach((card) => {
      const i = +card.dataset.ch, cur = aud.src[i], list = srcList();
      card.querySelector('.srcName').textContent = SRC_PT(cur);
      const g = card.querySelector('.srcGrid');
      g.innerHTML = list.map((x) => `<button data-s="${x}" class="${x === cur ? 'sel' : ''}">${SRC_PT(x)}</button>`).join('');
      const ok = xlrMic(cur), sw = card.querySelector('.phSw'); sw.classList.toggle('dis', !ok);
      card.querySelector('.ph').checked = ok && aud.ph[i];
    });
  }
  function setSrc(i, x) {
    aud.src[i] = x; localStorage.setItem('audSrc', JSON.stringify(aud.src));
    if (!xlrMic(x)) aud.ph[i] = false;
    act('audioSource', i, x);
    drawAud();
  }
  document.querySelectorAll('.ach').forEach((card) => {
    const i = +card.dataset.ch;
    card.querySelector('.srcGrid').onclick = (e) => { const x = e.target.closest('button')?.dataset.s; if (x) setSrc(i, x); };
    card.querySelectorAll('.srcstep .stp').forEach((b) => b.onclick = () => { const l = srcList(), k = l.indexOf(aud.src[i]); setSrc(i, l[(k + +b.dataset.d + l.length) % l.length]); });
    card.querySelector('.ph').onchange = (e) => { aud.ph[i] = e.target.checked; act('phantomCh', i, e.target.checked); act('phantom', aud.ph[0] || aud.ph[1]); };
  });
  drawAud();

  // ---------- Taxa de quadros ----------
  const FPSL = ['23.98', '24', '25', '29.97', '30', '47.95', '48', '50', '59.94', '60'];
  const fpsUi = { fps: '24', off: 0 };
  $('fpsGrid').innerHTML = FPSL.map((f) => `<button data-v="${f}">${f}</button>`).join('');
  function showFps(f) {
    fpsUi.fps = f; $('fpsRead').textContent = f; const i = FPSL.indexOf(f); if (i >= 0) $('fpsSlider').value = i; markSel('fpsGrid', f);
  }
  function showOff(o) {
    fpsUi.off = o; $('offSpd').checked = !!o; $('offBox').hidden = !o;
    if (o) { $('vOff').textContent = o + ' fps'; $('offSlider').value = o; }
  }
  function sendFps() { actThrottled('fps', 'fps', () => [fpsUi.fps, fpsUi.off], 250); }
  const setFps = (f) => { showFps(f); sendFps(); };
  $('fpsGrid').onclick = (e) => { const v = e.target.dataset.v; if (v) setFps(v); };
  $('fpsSlider').oninput = (e) => setFps(FPSL[+e.target.value]);
  $('fpsMinus').onclick = () => { const i = FPSL.indexOf(fpsUi.fps); if (i > 0) setFps(FPSL[i - 1]); };
  $('fpsPlus').onclick = () => { const i = FPSL.indexOf(fpsUi.fps); if (i < FPSL.length - 1) setFps(FPSL[i + 1]); };
  $('offSpd').onchange = (e) => { showOff(e.target.checked ? +$('offSlider').value : 0); sendFps(); };
  $('offSlider').oninput = (e) => { showOff(+e.target.value); sendFps(); };
  wireStep($('offMinus'), $('offSlider'), -1); wireStep($('offPlus'), $('offSlider'), 1);
  $('fpsHint').textContent = 'Off-speed grava o sensor numa taxa diferente da do arquivo (ex.: 60 fps no sensor em arquivo 24p = câmera lenta). Por Bluetooth a câmera precisa ter informado o formato atual antes.';

  // ---------- Codec em blocos ----------
  function showFam(fam) {
    document.querySelectorAll('#codecFam button').forEach((b) => b.classList.toggle('sel', b.dataset.fam === String(fam)));
    document.querySelectorAll('#codecGrid [data-codec]').forEach((b) => {
      b.hidden = !b.dataset.codec.startsWith(fam + ',');
      b.textContent = b.textContent.replace(/^(BRAW|ProRes) /, '');
    });
  }
  $('codecFam').onclick = (e) => { const f = e.target.dataset.fam; if (f) sendCodec(+f, famVar[f]); };
  showFam(3); setTimeout(drawRes, 0);

  // ---------- Gaveta (toque na barra de status) ----------
  const sheet = { card: null, ph: null, btn: null };
  function openSheet(id, btn) {
    if (sheet.card) closeSheet(true);
    const card = $(id); if (!card) return;
    if (card.classList.contains('semCtl')) { toast('Esta câmera não tem esse controle pelo app.'); return; }
    sheet.ph = document.createComment('sheet'); card.before(sheet.ph);
    $('sheetBody').appendChild(card); sheet.card = card; sheet.btn = btn; btn.classList.add('open');
    $('sheetTab').dataset.go = btn.dataset.go;
    $('sheet').classList.remove('closing'); $('sheet').hidden = false; document.body.classList.add('sheetOpen');
  }
  function closeSheet(now) {
    if (!sheet.card) return;
    const done = () => { sheet.ph.replaceWith(sheet.card); sheet.card = null; sheet.btn?.classList.remove('open'); if (!now) { $('sheet').hidden = true; document.body.classList.remove('sheetOpen'); } $('sheet').classList.remove('closing'); };
    if (now) return done();
    $('sheet').classList.add('closing'); setTimeout(done, 190);
  }
  document.querySelectorAll('#hud [data-sheet]').forEach((b) => b.onclick = () => (sheet.btn === b ? closeSheet() : openSheet(b.dataset.sheet, b)));
  $('sheetOk').onclick = () => closeSheet();
  document.querySelector('#sheet .sheetBg').onclick = () => closeSheet();
  $('sheetTab').onclick = () => { const t = $('sheetTab').dataset.go; closeSheet(); goTab(t); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && sheet.card) closeSheet(); });

  // ---------- Sharpening, LUT, mídia ----------
  $('sharpGrid').onclick = (e) => { const v = e.target.dataset.v; if (v == null) return; act('sharpening', +v); markSel('sharpGrid', v); };
  $('dlutSw').onchange = (e) => act('displayLut', state.dlutSel ?? 1, e.target.checked);
  const MEDIA = { 0: 'CFast', 1: 'SD', 2: 'SSD', 3: 'USB' };
  function drawMedia(m) {
    const g = $('mediaGrid'); g.innerHTML = '';
    (m?.slots || []).forEach((k, i) => {
      const b = document.createElement('button'); b.disabled = false;
      const act1 = (i === 0 && m.flags & 32) || (i === 1 && m.flags & 64);
      b.innerHTML = `<span>${MEDIA[k] ?? 'Slot ' + (i + 1)}</span>`; b.classList.toggle('sel', !!act1); g.appendChild(b);
    });
    if (!g.children.length) g.innerHTML = '<p class="hint" style="margin:0;grid-column:1/-1">A câmera ainda não informou os cartões.</p>';
  }
  drawMedia(null);

  // ---------- Últimos ajustes ----------
  $('autoRestore').checked = localStorage.getItem('autoRestore') === '1';
  $('autoRestore').onchange = () => localStorage.setItem('autoRestore', $('autoRestore').checked ? '1' : '0');
  function drawMem() {
    const c = viewCam(), m = c && camMem[c.name];
    $('memInfo').textContent = !c ? 'Conecte uma câmera.' : m ? `${c.name}: ${MEM_KEYS.filter((k) => m[k]).length} ajuste(s) guardado(s), último às ${new Date(m._t).toLocaleTimeString('pt-BR')}.` : `${c.name}: nada guardado ainda.`;
  }
  $('memApply').onclick = () => { const c = viewCam(); if (state.target === 'all') state.cams.forEach(restoreCam); else if (c) restoreCam(c); };
  $('memClear').onclick = () => { const c = viewCam(); if (!c || !confirm('Esquecer os ajustes guardados de ' + c.name + '?')) return; delete camMem[c.name]; localStorage.setItem('camMem', JSON.stringify(camMem)); drawMem(); };
  setInterval(drawMem, 3000); drawMem();

  // ---------- Presets ----------
  let presets = JSON.parse(localStorage.getItem('presets') || '[]');
  const savePresets = () => localStorage.setItem('presets', JSON.stringify(presets));
  const DRN = ['Film', 'Video', 'Extended'];
  function presetDesc(p) {
    return [p.fps && p.fps + 'p' + (p.off ? ` (sensor ${p.off})` : ''), p.shutter, p.fstop && fTxt(p.fstop), p.iso != null ? 'ISO ' + p.iso : p.gainDb != null ? p.gainDb + ' dB' : '',
      p.wb && p.wb + 'K' + (p.tint ? ` ${p.tint > 0 ? '+' : ''}${p.tint}` : ''), p.codec && (p.codec[0] === 3 ? 'BRAW' : 'ProRes'), p.dr != null && DRN[p.dr]].filter(Boolean).join(' · ');
  }
  function drawPresets() {
    $('psList').innerHTML = presets.length ? '' : '<p class="hint">Nenhum preset ainda.</p>';
    presets.forEach((p, i) => {
      const d = document.createElement('div'); d.className = 'ps';
      d.innerHTML = `<b></b><button class="pri">Aplicar</button><button title="Apagar">✕</button>`;
      d.querySelector('b').innerHTML = `${p.name.replace(/</g, '&lt;')}<small>${presetDesc(p)}</small>`;
      const [ap, del] = d.querySelectorAll('button');
      ap.onclick = () => applyPreset(p);
      del.onclick = () => { if (confirm(`Apagar o preset "${p.name}"?`)) { presets.splice(i, 1); savePresets(); drawPresets(); } };
      $('psList').appendChild(d);
    });
  }
  $('psSave').onclick = () => {
    const c = viewCam(); if (!c) { alert('Conecte uma câmera primeiro.'); return; }
    const st = c.state || {}, name = $('psName').value.trim() || `Preset ${presets.length + 1}`;
    const p = { name, fps: st.fps, off: +st.offSpeed || 0, shutter: st.shutter, fstop: st.fstop, wb: st.wb, tint: st.tint, codec: state.lastCodec, dr: state.lastDr };
    if (expo.mode === 'gain' && st.gainDb != null) p.gainDb = st.gainDb; else if (st.iso != null) p.iso = st.iso;
    presets = presets.filter((x) => x.name !== name).concat(p); savePresets(); drawPresets(); $('psName').value = '';
    log('·', `Preset "${name}" salvo`);
  };
  function applyPreset(p) {
    if (!targets().length) { alert('Conecte uma câmera primeiro.'); return; }
    if (p.fps) act('fps', p.fps, p.off || 0);
    const m = String(p.shutter || '').match(/^([\d.]+)°$/), n = String(p.shutter || '').match(/^1\/(\d+)$/);
    if (m) act('shutterAngle', +m[1]); else if (n) act('shutterSpeed', +n[1]);
    if (p.fstop) act('fstop', p.fstop);
    if (p.iso != null) act('iso', p.iso); else if (p.gainDb != null) act('gainDb', p.gainDb);
    if (p.wb) act('wb', p.wb, p.tint || 0);
    if (p.codec) act('codec', ...p.codec);
    if (p.dr != null) act('dynamicRange', p.dr);
    log('·', `Preset "${p.name}" aplicado em ${state.target === 'all' ? 'todas as câmeras' : viewCam()?.name}`);
  }
  $('psExport').onclick = () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(presets, null, 2)], { type: 'application/json' }));
    a.download = 'cinelink-presets.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  $('psImport').onchange = async (e) => {
    try { const arr = JSON.parse(await e.target.files[0].text()); if (!Array.isArray(arr)) throw 0;
      for (const p of arr) if (p?.name) presets = presets.filter((x) => x.name !== p.name).concat(p);
      savePresets(); drawPresets(); } catch { alert('Arquivo de presets inválido.'); }
    e.target.value = '';
  };
  drawPresets();

  // ---------- ATEM (tally via VMSLink Ponte) ----------
  const atem = { ws: null, data: null, map: JSON.parse(localStorage.getItem('atemMap') || '{}'), route: JSON.parse(localStorage.getItem('atemRoute') || '{}'), seg: JSON.parse(localStorage.getItem('atemSeg') || '{}') };
  function tallyOf(cam) {
    const inp = +atem.map[cam.name]; if (!inp || !atem.data?.connected) return '';
    if (atem.data.program.includes(inp)) return 'pgm';
    if (atem.data.preview.includes(inp)) return 'pvw';
    return '';
  }
  function drawTallyBanner() {
    const c = state.target === 'all' ? null : viewCam() || (state.cams.length === 1 ? state.cams[0] : null);
    const t = c ? tallyOf(c) : '';
    $('tally').className = t; $('tally').textContent = t === 'pgm' ? 'NO AR' : t === 'pvw' ? 'PREVIEW' : '';
  }
  // ID da câmera = número dela na ATEM (tally e mesa de cor). Cada ID é de uma câmera só.
  function saveIds(names) {
    localStorage.setItem('atemMap', JSON.stringify(atem.map)); localStorage.setItem('atemSeg', JSON.stringify(atem.seg));
    const ids = {}; for (const n of names) if (!/^Demo \d+$/.test(n)) ids[n] = { id: +atem.map[n] || 0, seguir: !!atem.seg[n] };
    if (Object.keys(ids).length) bridgeSend({ type: 'ids', ids });
    drawAtemMap(); drawCams();
  }
  function setCamId(c, id) {
    const outro = id ? Object.keys(atem.map).find((n) => n !== c.name && +atem.map[n] === +id) : null;
    // o ID já era de outra câmera da lista: as duas trocam de número
    const velho = String(c.kind !== 'ATEM' && atem.map[c.name] || ''), troca = velho && outro && listaCams().some((x) => x.name === outro && x.kind !== 'ATEM') ? velho : '';
    if (outro) atem.map[outro] = troca;
    atem.map[c.name] = String(id || '');
    if (id && atem.seg[c.name] == null) atem.seg[c.name] = true;
    const lblOutro = outro ? camLbl(listaCams().find((x) => x.name === outro)?.c || { name: outro }) : '';
    saveIds([...(outro ? [outro] : []), c.name]); nomesPeloId();
    toast(!id ? `${camLbl(c)} ficou sem ID` : `ID ${id} agora é da ${camLbl(c)}` + (troca ? `. A outra ficou com o ID ${troca}` : outro ? ` (era da ${lblOutro})` : ''));
  }
  function onIds(d) {
    const br = d.ids || {}, faltam = {};
    for (const [n, v] of Object.entries(br)) {
      if (+v.id) for (const o of Object.keys(atem.map)) if (o !== n && +atem.map[o] === +v.id) atem.map[o] = '';
      atem.map[n] = v.id ? String(v.id) : ''; atem.seg[n] = !!v.seguir;
    }
    for (const n of Object.keys(atem.map)) if (+atem.map[n] && !br[n] && !/^Demo \d+$/.test(n)) faltam[n] = { id: +atem.map[n], seguir: !!atem.seg[n] };
    localStorage.setItem('atemMap', JSON.stringify(atem.map)); localStorage.setItem('atemSeg', JSON.stringify(atem.seg));
    if (Object.keys(faltam).length) bridgeSend({ type: 'ids', ids: faltam, novos: true });
    nomesPeloId(); drawAtemMap(); drawCams();
  }
  // Mesa de cor: aplica na câmera daquele ID o que alguém mexeu na mesa (ou no ATEM Software Control)
  const MESA_NOME = { focus: 'foco', fstop: 'íris', iris: 'íris', zoom: 'zoom', iso: 'ISO', gainDb: 'ganho', wb: 'WB', shutterAngle: 'obturador', shutterSpeed: 'obturador', sharpening: 'nitidez', nd: 'ND', lift: 'preto (lift)', gamma: 'gama', gain: 'branco (gain)', offset: 'offset', contrast: 'contraste', hueSat: 'saturação e matiz', lumaMix: 'mistura de luma' };
  const mesaFila = {};
  function onMesa(d) {
    if (!d.novo) return;
    const a = T.atemToAction(d); if (!a) return;
    for (const c of state.cams) {
      // Remoto: quem aplica é o aparelho que tem a câmera. ATEM: a câmera já recebe pelo cabo.
      if (c.kind === 'Remoto' || c.kind === 'ATEM' || +atem.map[c.name] !== +d.src || !atem.seg[c.name] || atemRouteOf(c) === 'atem') continue;
      const k = c.name + '|' + a[0], f = mesaFila[k] || (mesaFila[k] = { last: 0, timer: null });
      const go = () => {
        f.last = Date.now(); f.timer = null; if (!state.cams.includes(c)) return;
        remember1(c, a[0], a[1]); c.do(a[0], ...a[1]);
        if (COLOR_KEYS.includes(a[0])) c.onUpdate(a[0], a[0] === 'lumaMix' ? a[1][0] : a[1].slice());
        c.mesa = { nome: MESA_NOME[a[0]] || a[0], t: Date.now() }; drawMesa();
      };
      clearTimeout(f.timer); const falta = 70 - (Date.now() - f.last);
      if (falta <= 0) go(); else f.timer = setTimeout(go, falta);
    }
  }
  function drawMesa() {
    document.querySelectorAll('#atemMap [data-mesa]').forEach((el) => {
      const c = state.cams.find((x) => x.name === el.dataset.mesa), id = c && +atem.map[c.name];
      const s = c?.mesa ? Math.round((Date.now() - c.mesa.t) / 1000) : 0;
      el.textContent = !c ? '' : !id ? 'Escolha um ID para usar o tally e a mesa de cor.'
        : c.kind === 'ATEM' ? 'Recebe da ATEM pelo cabo.' : c.kind === 'Remoto' ? 'A mesa chega pelo aparelho que tem essa câmera.'
        : atemRouteOf(c) === 'atem' ? 'Os comandos vão pela ATEM: a câmera recebe a mesa pelo cabo.' : !atem.seg[c.name] ? 'Não segue a mesa de cor.'
        : c.mesa ? `Último ajuste da mesa: ${c.mesa.nome}, ${s < 2 ? 'agora' : s < 60 ? `há ${s} s` : `há ${Math.round(s / 60)} min`}.` : 'Seguindo a mesa: nenhum ajuste ainda.';
    });
  }
  setInterval(drawMesa, 5000);
  function poeOpcoesId(sel, c) {
    const inputs = atem.data?.inputs || {}, meu = idAtem(c), l = listaCams().filter((x) => x.c !== c), fixos = l.filter((x) => x.kind === 'ATEM').map((x) => idAtem(x.c));
    // sempre de 1 a 40 (a maior ATEM tem 40 entradas), mais o que a ATEM informar: dá para escolher o ID antes de ela conectar
    const ids = new Set([...Array.from({ length: 40 }, (_, i) => String(i + 1)), ...Object.keys(inputs), ...(meu ? [meu] : [])]);
    sel.add(new Option('Sem ID', ''));
    for (const id of ids) {
      const dono = l.find((x) => idAtem(x.c) === id);
      const o = new Option(`ID ${id}${inputs[id] ? ' · ' + inputs[id] : ''}${dono ? ` (em uso: ${camLbl(dono.c)})` : ''}`, id); o.disabled = fixos.includes(id); sel.add(o);
    }
    sel.value = meu; sel.disabled = c.kind === 'ATEM'; return meu;
  }
  function drawAtemMap() {
    const box = $('atemMap'), inputs = atem.data?.inputs || {};
    // só refaz quando algo muda, para não fechar a lista enquanto a pessoa escolhe
    const sig = JSON.stringify([state.cams.map((c) => [c.name, c.kind, camLbl(c)]), inputs, atem.map, atem.seg, atem.route]);
    if (box.dataset.sig === sig) return; box.dataset.sig = sig;
    if (!state.cams.length) { box.innerHTML = '<p class="hint">Conecte uma câmera para escolher o ID dela.</p>'; return; }
    box.innerHTML = '';
    state.cams.forEach((c) => {
      const cx = document.createElement('div'); cx.className = 'idCam'; box.appendChild(cx);
      const row = document.createElement('div'); row.className = 'row';
      const lab = document.createElement('span'); lab.className = 'idNome'; const b = document.createElement('b'), sm = document.createElement('small'); b.textContent = camLbl(c); sm.textContent = c.name === camLbl(c) ? c.kind : c.name; lab.append(b, sm);
      const sel = document.createElement('select'); sel.className = 'sel'; sel.setAttribute('aria-label', 'ID de ' + c.name);
      const meu = poeOpcoesId(sel, c);
      sel.onchange = () => setCamId(c, sel.value);
      row.append(lab, sel);
      if (c.kind !== 'ATEM' && c.kind !== 'Remoto') {
        const rt = document.createElement('select'); rt.className = 'sel'; rt.title = 'Por onde vão os comandos';
        rt.innerHTML = `<option value="own">Comandos: ${c.kind}</option><option value="atem">Comandos: ATEM</option><option value="both">Comandos: ${c.kind} + ATEM</option>`;
        rt.value = atem.route[c.name] || 'own';
        rt.onchange = () => { atem.route[c.name] = rt.value; localStorage.setItem('atemRoute', JSON.stringify(atem.route)); if (rt.value !== 'own' && !sel.value) toast('Escolha também o ID dessa câmera', true); drawAtemMap(); drawCams(); };
        cx.append(row, rt);
      } else cx.append(row);
      const r2 = document.createElement('div'); r2.className = 'row';
      if (c.kind !== 'ATEM') {
        const tg = document.createElement('span'); tg.className = 'toggle';
        const ck = document.createElement('input'); ck.type = 'checkbox'; ck.id = 'seg-' + state.cams.indexOf(c); ck.checked = !!atem.seg[c.name] && !!meu; ck.disabled = !meu;
        const cl = document.createElement('label'); cl.htmlFor = ck.id; cl.textContent = 'Seguir a mesa de cor';
        ck.onchange = () => { atem.seg[c.name] = ck.checked; saveIds([c.name]); };
        tg.append(ck, cl); r2.append(tg);
      }
      const inf = document.createElement('span'); inf.className = 'hint'; inf.dataset.mesa = c.name; r2.append(inf);
      cx.appendChild(r2);
    });
    drawMesa();
  }
  // Celulares servindo de tally nas câmeras: quem escolhe a câmera de cada um é o computador
  let tallyL = [];
  function drawTallys() {
    const box = $('tallyL'), inputs = atem.data?.inputs || {}, sig = JSON.stringify([tallyL, inputs]);
    if (box.dataset.sig === sig || box.contains(document.activeElement) && document.activeElement.matches('input')) return; box.dataset.sig = sig;
    box.replaceChildren(...tallyL.map((t) => {
      const manda = (o) => bridgeSend({ id: t.id, ...o }), r = document.createElement('div'); r.className = 'tlR';
      const dot = document.createElement('span'); dot.className = 'dot' + (t.on ? ' on' : '');
      const nm = document.createElement('input'); nm.className = 'txt'; nm.value = t.nome; nm.maxLength = 40; nm.setAttribute('aria-label', 'Nome do aparelho');
      nm.onchange = () => { if (nm.value.trim()) manda({ type: 'tallySet', nome: nm.value.trim() }); }; nm.onkeydown = (e) => { if (e.key === 'Enter') nm.blur(); }; nm.onblur = () => setTimeout(drawTallys, 0);
      const s = document.createElement('select'); s.className = 'sel'; s.setAttribute('aria-label', 'Câmera de ' + t.nome); s.add(new Option('Sem câmera', '0'));
      for (const id of new Set([...Array.from({ length: 40 }, (_, i) => i + 1), ...Object.keys(inputs).map(Number), ...(t.cam ? [t.cam] : [])])) s.add(new Option(`Câmera ${id}${inputs[id] ? ' · ' + inputs[id] : ''}`, id));
      s.value = t.cam; s.onchange = () => manda({ type: 'tallySet', cam: +s.value });
      const ac = document.createElement('div'), h = document.createElement('span'), b = document.createElement('button'); ac.className = 'ac'; h.className = 'hint'; h.textContent = t.on ? 'Ligado' : 'Desligado ou sem rede';
      b.textContent = t.on ? 'Identificar' : 'Remover'; b.onclick = () => manda({ type: t.on ? 'tallyPisca' : 'tallyDel' });
      ac.append(h, b); r.append(dot, nm, s, ac); return r;
    }));
  }
  let lastTally = {};
  function onAtem(d) {
    atem.data = d;
    $('atemDot').classList.toggle('on', !!d.connected);
    $('atemStatus').textContent = d.connected ? `${d.model || 'ATEM'} conectada (${d.atemIp}) · PGM ${d.program.join(', ') || '—'} · PVW ${d.preview.join(', ') || '—'}`
      : d.atemIp ? `ligado à ponte, procurando ATEM em ${d.atemIp}…` : 'ligado à ponte. Para usar a ATEM, informe o IP dela';
    if (d.atemIp && !$('atemIp').value) $('atemIp').value = d.atemIp;
    drawAtemAdd(); drawAtemMap(); drawTallys();
    // avisa quando uma câmera entra no ar
    for (const c of state.cams) { const t = tallyOf(c); if (t === 'pgm' && lastTally[c.name] !== 'pgm') { log('●', c.name + ' no ar'); navigator.vibrate?.(80); } lastTally[c.name] = t; }
    publishSoon();
    drawCams();
  }
  // A ponte só fala ws (sem certificado), também quando a página é https (app Android em "Câmeras direto").
  // wss só quando a pessoa escreve wss:// (ex.: ponte atrás de um servidor com certificado).
  function bridgeAddr(txt) {
    const m = /^(?:(\w+):\/\/)?([^/]*)/.exec(txt.trim()), seguro = /^(wss|https)$/i.test(m[1] || '');
    let host = m[2] || 'localhost:9911';
    if (!seguro && !/:\d+$/.test(host)) host += ':9911';
    return { salvo: (seguro ? 'wss://' : '') + host, url: `${seguro ? 'wss' : 'ws'}://${host}/atem` };
  }
  function connectBridge() {
    const { salvo, url } = bridgeAddr($('bridgeIn').value);
    localStorage.setItem('bridge', salvo);
    const velha = atem.ws; atem.ws = null; velha?.close();
    let ws;
    try { ws = new WebSocket(url); } catch (e) {
      log('!', 'ponte: ' + e.message);
      $('atemStatus').textContent = e.name === 'SecurityError' ? 'este navegador não deixa ligar à ponte a partir de uma página https. Use o app Android ou abra http://IP-DO-NOTEBOOK:9911' : 'endereço da ponte inválido';
      return;
    }
    atem.ws = ws;
    ws.onopen = () => { window.VMSAchar.entrou(); T.marcaBus.voltou(); shareCams(); bridgeSend({ type: 'ctxAsk' }); publishSoon(0); if (localStorage.getItem('gsKeyUser') === '1') setTimeout(() => bridgeSend({ type: 'ctx', sheetUrl: localStorage.getItem('sheetUrl') || '', gsKey: localStorage.getItem('gsKey') || '' }), 1500); };
    $('atemStatus').textContent = 'conectando à ponte…';
    ws.onmessage = (e) => { try { const d = JSON.parse(e.data); if (/^lut/.test(d.type)) { window.VMSLuts.receber(d); window.VMSAchar.desenha(); return; } if (d.type === 'achados') { window.VMSAchar.receber(d); return; } if (/^marca/.test(d.type)) { T.marcaBus.receber(d); return; } if (d.type === 'tally') onAtem(d); if (d.type === 'ccdp') { T.atemBus.deliver(d); onMesa(d); } if (d.type === 'ids') onIds(d); if (d.type === 'tallys') { tallyL = d.l; drawTallys(); } if (d.type === 'remote') onRemoteList(d.cams || []); if (d.type === 'rupd') { const c = state.cams.find((x) => x.kind === 'Remoto' && x.rid === d.id); if (c) c.onUpdate(d.k, d.v); } if (d.type === 'rcmd') onRemoteCmd(d); if (d.type === 'companion') onCompanion(d); if (d.type === 'ctx') applyCtx(d); if (d.type === 'aviso') onAviso(d); if (/^marks?$|^markUpd$|^markDel$/.test(d.type)) onMarkMsg(d); if (d.type === 'ccerr') log('!', 'ATEM: ' + d.msg); } catch {} };
    ws.onclose = () => { if (atem.ws !== ws) return; for (const c of state.cams) paraRemoto(c); T.marcaBus.caiu(); window.VMSLuts.caiu(); window.VMSAchar.caiu(); onRemoteList([]); tallyL = []; drawTallys(); atem.data = null; $('atemDot').classList.remove('on'); $('atemStatus').textContent = 'ponte desconectada (tentando de novo…)'; drawCams(); setTimeout(() => atem.ws === ws && connectBridge(), 4000); };
  }
  $('bridgeBtn').onclick = connectBridge;
  $('tallyBtn').onclick = () => { if (window.AndroidSys?.tally) window.AndroidSys.tally(); else window.open('tally.html', '_blank'); };
  // Ligação pela internet
  {
    const N = window.VMSInternet;
    // no app Android o convite é colado aqui: o link já traz o servidor e o código
    const cola = (e) => { const m = /^\s*(?:https?:\/\/)?([^\/\s]+)\/\S*#sala=([A-Za-z0-9-]+)/.exec(e.target.value); if (m) { $('netHost').value = m[1]; $('netCod').value = N.bonito(m[2]); toast('Convite lido. Toque em Ligar.'); } };
    $('netCod').addEventListener('input', cola); $('netHost').addEventListener('input', cola);
    const liga = () => {
      const h = N.servidor($('netHost').value), c = N.limpa($('netCod').value);
      if (!h) { $('netStatus').textContent = 'coloque o endereço do servidor'; return; }
      if (c.length < 16) { $('netStatus').textContent = 'código incompleto'; return; }
      localStorage.setItem('netHost', h); localStorage.setItem('netCod', c); localStorage.setItem('netOn', '1'); $('netCod').value = N.bonito(c); net.liga(h, c);
    };
    // convite: o código vai depois do #, que o navegador não manda para o servidor
    const conv = /[#&]sala=([A-Za-z0-9-]+)/.exec(location.hash);
    if (conv) { localStorage.setItem('netCod', N.limpa(conv[1])); localStorage.setItem('netHost', location.host); localStorage.setItem('netOn', '1'); history.replaceState(null, '', location.pathname + location.search); }
    $('netHost').value = localStorage.getItem('netHost') || (/\.workers\.dev$/.test(location.hostname) ? location.host : '');
    $('netCod').value = N.bonito(localStorage.getItem('netCod') || '');
    $('netGo').onclick = () => { if (!$('netCod').value.trim()) $('netCod').value = N.bonito(N.novoCodigo()); liga(); };
    $('netOff').onclick = () => { localStorage.removeItem('netOn'); net.desliga(); };
    $('netNovo').onclick = () => { if (confirm('Trocar o código? Os outros aparelhos saem e precisam do convite novo.') && !net.trocaCodigo(N.novoCodigo())) toast('Ligue pela internet primeiro', true); };
    $('netConv').onclick = async () => {
      const h = N.servidor($('netHost').value), c = N.limpa($('netCod').value); if (!h || c.length < 16) { toast('Ligue primeiro para criar o código', true); return; }
      const u = `${/^(localhost|127)/.test(h) ? 'http' : 'https'}://${h}/#sala=${c}`;
      try { await navigator.clipboard.writeText(u); toast('Convite copiado. Abra nos seus outros aparelhos; quem tiver o link controla as câmeras.'); } catch { prompt('Copie o convite:', u); }
    };
    if (localStorage.getItem('netOn') === '1') setTimeout(liga, 0);
  }
  function drawTheme() { const t = localStorage.getItem('theme') || 'auto'; document.querySelectorAll('#themeGrid [data-th]').forEach((b) => b.classList.toggle('sel', b.dataset.th === t)); }
  document.querySelectorAll('#themeGrid [data-th]').forEach((b) => b.onclick = () => {
    const t = b.dataset.th; localStorage.setItem('theme', t);
    if (t === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
    window.__glass?.(); drawTheme();
  });
  drawTheme();
  function drawNotif() {
    const ok = window.Notification && window.isSecureContext;
    $('notifInfo').textContent = !ok ? 'Este endereço é http: o Chrome só libera notificação em https ou com a ajuda do passo a passo abaixo.' : Notification.permission === 'granted' ? 'Notificações ligadas. O relógio vai vibrar com os alertas.' : 'Notificações desligadas.';
    $('relLink').textContent = location.port === '9911' ? `http://${location.host}/relogio.html` : 'http://IP-DO-NOTEBOOK:9911/relogio.html';
  }
  $('notifBtn').onclick = async () => { try { await Notification.requestPermission(); notify('Teste: notificações do VMSLink ligadas'); } catch (e) { toast('Não deu: ' + e.message, true); } drawNotif(); };
  drawNotif();
  $('atemBtn').onclick = () => { if (atem.ws?.readyState === 1) atem.ws.send(JSON.stringify({ type: 'connect', ip: $('atemIp').value.trim() })); else alert('Conecte primeiro à ponte.'); };
  $('bridgeIn').value = localStorage.getItem('bridge') || (location.port === '9911' ? location.host : '');
  if (location.port === '9911' || localStorage.getItem('bridge')) connectBridge();

  // ---------- Claquete por câmera ----------
  const SLATE_DEF = { project: '', camera: '', operator: '', director: '', reel: 1, scene: '1', take: 1, shot: 'None', location: 'Interior', time: 'Day', takeType: 'None', lens: '', filter: '', note: '', goodTake: false };
  const slates = JSON.parse(localStorage.getItem('slates') || '{}');
  function slateOf(cam) { return slates[cam.name] || (slates[cam.name] = { ...SLATE_DEF, ...(Object.values(slates)[0] ? { project: Object.values(slates)[0].project, director: Object.values(slates)[0].director } : {}) }); }
  function saveSlates() { localStorage.setItem('slates', JSON.stringify(slates)); publishSoon(); }
  function slateCam() { return state.target === 'all' ? (state.cams.length === 1 ? state.cams[0] : null) : state.target; }
  function fillSlate() {
    const cam = slateCam();
    $('slateCam').textContent = cam ? '· ' + cam.name : '';
    $('slateHint').textContent = cam ? 'Os dados vão para a claquete da câmera e para o registro de cada gravação.' : 'Escolha uma câmera na barra de cima para editar a claquete dela.';
    document.querySelectorAll('[data-f]').forEach((el) => {
      el.disabled = !cam; if (!cam) return;
      const v = slateOf(cam)[el.dataset.f];
      if (el.type === 'checkbox') el.checked = !!v; else el.value = v ?? '';
    });
  }
  let slateTimer = null;
  function pushSlate(cam) { clearTimeout(slateTimer); slateTimer = setTimeout(() => cam.do('slate', slateOf(cam)), 600); }
  document.querySelectorAll('[data-f]').forEach((el) => {
    el.addEventListener(el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'input', () => {
      const cam = slateCam(); if (!cam) return;
      const sl = slateOf(cam); sl[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.type === 'number' ? +el.value : el.value;
      saveSlates(); pushSlate(cam);
    });
  });
  document.querySelectorAll('[data-step]').forEach((b) => b.onclick = (e) => {
    e.preventDefault(); const cam = slateCam(); if (!cam) return;
    const sl = slateOf(cam); sl.take = Math.max(1, Math.min(99, (+sl.take || 1) + +b.dataset.step)); saveSlates(); fillSlate(); pushSlate(cam);
  });
  $('slateSend').onclick = () => { const cam = slateCam(); if (cam) cam.do('slate', slateOf(cam)); else state.cams.forEach((c) => c.do('slate', slateOf(c))); };
  $('slateAll').onclick = () => {
    const cam = slateCam(); if (!cam) return; const src = slateOf(cam);
    state.cams.forEach((c) => { if (c === cam) return; Object.assign(slateOf(c), { project: src.project, director: src.director, reel: src.reel, scene: src.scene }); c.do('slate', slateOf(c)); });
    saveSlates(); log('✓', 'projeto, diretor, rolo e cena copiados para todas as câmeras');
  };


  // ---------- Formatar cartão (só pela conexão Rede; Bluetooth/ATEM não têm esse comando) ----------
  var fcard = { dev: '', fs: 'ExFAT', list: undefined, busy: false, fsList: null };
  const gb = (b) => (b == null ? '' : (b / 1e9).toFixed(b < 1e10 ? 1 : 0) + ' GB');
  function drawFmt(list) {
    const cam = viewCam();
    if (list !== undefined) fcard.list = list;
    $('fmtCam').innerHTML = !cam ? 'Conecte uma câmera.' : `Câmera: <b>${cam.name}</b> (${cam.kind})` + (state.target === 'all' && state.cams.length > 1 ? '. Escolha a câmera no topo antes de formatar.' : '');
    const L = fcard.list;
    if (L === null) $('fmtDevs').innerHTML = '<p class="hint" style="grid-column:1/-1">O protocolo Bluetooth/ATEM da Blackmagic não tem comando de formatar. Conecte essa câmera também por <b>Rede</b> (firmware com REST API) ou formate pelo menu da câmera.</p>';
    else if (!L || !L.length) $('fmtDevs').innerHTML = '<p class="hint" style="grid-column:1/-1">Nenhum cartão informado. Toque em Atualizar cartões.</p>';
    else {
      if (!L.some((x) => x.dev === fcard.dev)) fcard.dev = '';
      $('fmtDevs').innerHTML = L.map((x) => `<button data-dev="${x.dev}" class="${x.dev === fcard.dev ? 'sel' : ''}">${x.vol || x.dev}<small>${x.dev}${x.total ? ' · ' + gb(x.free) + ' livres de ' + gb(x.total) : ''}</small></button>`).join('');
      $('fmtDevs').querySelectorAll('[data-dev]').forEach((b) => b.onclick = () => { fcard.dev = b.dataset.dev; drawFmt(); });
    }
    if (fcard.fsList) $('fmtFs').querySelectorAll('[data-fs]').forEach((b) => { b.hidden = !fcard.fsList.some((f) => f.toLowerCase() === b.dataset.fs.toLowerCase()); });
    $('fmtFs').querySelectorAll('[data-fs]').forEach((b) => b.classList.toggle('sel', b.dataset.fs === fcard.fs));
    if (!$('fmtVol').value) { const sl = cam ? slateOf(cam) : null; $('fmtVol').placeholder = sl?.camera ? String(sl.camera).toUpperCase() + String(sl.reel || 1).padStart(3, '0') : 'ex.: A001'; }
    $('fmtGo').disabled = !cam || !fcard.dev || fcard.busy || (state.target === 'all' && state.cams.length > 1);
    $('fmtGo').textContent = fcard.busy ? 'Formatando…' : 'Formatar…';
  }
  $('fmtFs').querySelectorAll('[data-fs]').forEach((b) => b.onclick = () => { fcard.fs = b.dataset.fs; drawFmt(); });
  $('fmtRefresh').onclick = () => { const c = viewCam(); fcard.list = undefined; $('fmtMsg').textContent = ''; if (c) c.do('mediaList'); drawFmt(); };
  $('fmtGo').onclick = () => {
    const cam = viewCam(); if (!cam || !fcard.dev) return;
    if (cam.state?.recording) { toast('A câmera está gravando. Pare a gravação antes de formatar.', true); return; }
    const vol = ($('fmtVol').value.trim() || $('fmtVol').placeholder.replace(/^ex\.: /, '')).replace(/[^\w\- ]/g, '').slice(0, 32) || 'CINELINK';
    const card = (fcard.list || []).find((x) => x.dev === fcard.dev) || {};
    fcard.pending = { cam, dev: fcard.dev, vol, fs: fcard.fs };
    $('fmtDlgTxt').innerHTML = `Câmera <b>${cam.name}</b><br>Cartão <b>${card.vol || fcard.dev}</b> (${fcard.dev})<br>Novo nome <b>${vol}</b> · ${fcard.fs}`;
    $('fmtConfirm').value = ''; $('fmtYes').disabled = true; $('fmtDlg').showModal(); $('fmtConfirm').focus();
  };
  $('fmtConfirm').oninput = () => { $('fmtYes').disabled = $('fmtConfirm').value.trim().toUpperCase() !== 'FORMATAR'; };
  $('fmtCancel').onclick = () => { fcard.pending = null; $('fmtDlg').close(); };
  $('fmtYes').onclick = () => {
    const p = fcard.pending; $('fmtDlg').close(); if (!p) return; fcard.pending = null;
    if (p.cam.state?.recording) { toast('A câmera começou a gravar. Formatação cancelada.', true); return; }
    fcard.busy = true; $('fmtMsg').style.color = ''; $('fmtMsg').textContent = `Formatando ${p.dev}…`; drawFmt();
    log('!', `${p.cam.name}: formatando ${p.dev} como "${p.vol}" (${p.fs})`);
    p.cam.do('formatCard', p.dev, p.vol, p.fs);
  };
  drawFmt();


  // ---------- Sincronizar relógio/timecode de todas as câmeras com a hora deste aparelho ----------
  // desl = diferença (ms) entre o horário que as câmeras seguem e o deste aparelho
  function acertaHora(cams, desl = 0) {
    const grav = cams.filter((c) => c.state?.recording), rede = cams.filter((c) => c.kind === 'Rede' && !c.state?.recording), vai = cams.filter((c) => !grav.includes(c) && !rede.includes(c) && !c.reconnecting);
    for (const c of rede) log('·', `${camLbl(c)}: pela Rede não há comando de relógio; use Bluetooth ou ATEM`);
    const nomes = (l) => l.map(camLbl).join(', '), pulou = grav.length ? `${nomes(grav)}: gravando, acerte quando parar` : rede.length ? `${nomes(rede)}: pela Rede não dá para acertar` : '';
    if (!vai.length) { toast(pulou || 'Nenhuma câmera ligada para acertar', true); return; }
    const tz = -new Date().getTimezoneOffset(), pelaNet = vai.filter((c) => c.kind === 'Remoto' && soNet(c.rid) && net.tem(c.rid)), aqui = vai.filter((c) => !pelaNet.includes(c));
    for (const c of pelaNet) c.do('horaNet', Date.now() + desl + (net.rtt || 0) / 2, tz);
    if (aqui.length) setTimeout(() => { const t = Math.round((Date.now() + desl) / 1000) * 1000; for (const c of aqui) { doOn(c, 'timezone', [tz]); doOn(c, 'clock', [t]); } }, 1000 - ((Date.now() + desl) % 1000)); // no começo do próximo segundo
    toast(`Horário enviado para ${nomes(vai)}${pulou ? '. ' + pulou : ''}`); log('✓', `horário enviado para ${nomes(vai)}: ${new Date(Date.now() + desl).toLocaleString('pt-BR')}`);
    setTimeout(() => { const f = tcFora().fora.filter((x) => vai.includes(x.c)); if (f.length) toast(`${nomes(f.map((x) => x.c))}: o timecode não mudou. Na câmera, escolha Time of Day no timecode`, true); }, 9000);
  }
  $('tcSync').onclick = () => {
    const cams = state.cams.filter((c) => c.kind !== 'Demo');
    if (!cams.length) { toast('Conecte as câmeras primeiro', true); return; }
    acertaHora(cams);
  };
  // Quem está fora de sincronia: a referência é o horário em que a maioria das câmeras está; no empate, o mais perto do relógio deste aparelho
  const { tcSeg, tcDif } = window.VMSInternet;
  function tcFora() {
    const agora = Date.now(), d = new Date(), relogio = d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000;
    const l = state.cams.map((c) => {
      if (c.reconnecting) return null;
      if (c.kind === 'Remoto' && soNet(c.rid)) { const t = net.tcDe(c.rid); return t?.anda ? { c, s: t.s } : null; }
      const s = tcSeg(c.state?.timecode, c.state?.fps); return c.tcAnda && s != null && agora - c.tcMud < 3000 ? { c, s: s + (agora - c.tcMud) / 1000 } : null;
    }).filter(Boolean);
    if (l.length < 2) return { fora: [], ref: [], desl: 0 };
    for (const x of l) { x.n = l.filter((y) => Math.abs(tcDif(x.s, y.s)) <= 1).length; x.r = Math.abs(tcDif(x.s, relogio)); }
    const ref = [...l].sort((a, b) => b.n - a.n || a.r - b.r)[0], dr = tcDif(ref.s, relogio);
    return { ref: l.filter((x) => Math.abs(tcDif(x.s, ref.s)) <= 1).map((x) => x.c), fora: l.map((x) => ({ c: x.c, d: tcDif(x.s, ref.s) })).filter((x) => Math.abs(x.d) > 1), desl: Math.abs(dr) > 1 ? Math.round(dr * 1000) : 0 };
  }
  const tcTempo = (d) => { const s = Math.abs(d); return s < 90 ? `${Math.max(1, Math.round(s))} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(1).replace('.', ',')} h`; };
  $('health').addEventListener('click', (e) => { if (e.target.closest('[data-org]')) { abreOrg(); return; } const b = e.target.closest('[data-hora]'); if (!b) return; const f = tcFora(), x = f.fora.find((y) => camLbl(y.c) === b.dataset.hora); if (x) acertaHora([x.c], f.desl); else toast('Já está em sincronia'); });

  // ---------- Registro de REC do dia: REC 1 ok, REC 2 ok, REC 3 travou ----------
  let attDay = new Date().toLocaleDateString('pt-BR');
  let atts = (() => { try { const s = JSON.parse(localStorage.getItem('recAtt') || '{}'); return s.day === attDay ? s.list : []; } catch { return []; } })();
  function saveAtt() { localStorage.setItem('recAtt', JSON.stringify({ day: attDay, list: atts.slice(-200) })); drawAtt(); }
  function addAtt(c, status) { const d = new Date().toLocaleDateString('pt-BR'); if (d !== attDay) { attDay = d; atts = []; } const a = { n: atts.length + 1, cam: camLbl(c), t: new Date().toTimeString().slice(0, 8), dur: '', status }; atts.push(a); saveAtt(); return a; }
  function drawAtt() {
    const ok = atts.filter((a) => a.status === 'OK').length, bad = atts.filter((a) => a.status !== 'OK' && a.status !== 'GRAVANDO').length;
    $('attSum').textContent = atts.length ? `· ${ok} ok${bad ? ' · ' + bad + ' com problema' : ''}` : '';
    const html = atts.length ? atts.slice().reverse().slice(0, 30).map((a) => `<div class="att ${a.status === 'OK' ? 'ok' : a.status === 'GRAVANDO' ? 'run' : 'bad'}"><b>REC ${a.n}</b><span>${a.cam} · ${a.t}${a.dur ? ' · ' + a.dur : ''}</span><span class="st">${a.status === 'OK' ? '✓ OK' : a.status === 'GRAVANDO' ? '● GRAVANDO' : '✕ ' + a.status}</span></div>`).join('') : '<p class="hint">Nenhum REC hoje ainda.</p>';
    if ($('attList').innerHTML !== html) $('attList').innerHTML = html;
  }
  drawAtt();

  // ---------- Registro de gravações ----------
  // Ordem pensada para leitura; o bloco "Cruzamento" (a partir de ID) é estável para unir com o app de descarga.
  const COLS = [
    ['camLabel', 'Câmera'], ['participant', 'Participante'], ['clip', 'Clip'], ['filePrefix', 'Prefixo do arquivo'], ['scene', 'Cena'], ['take', 'Take'], ['goodTake', 'Bom take'],
    ['tcIn', 'TC entrada'], ['tcOut', 'TC saída'], ['duration', 'Duração'], ['date', 'Data'], ['start', 'Início'], ['end', 'Fim'],
    ['reel', 'Rolo'], ['shot', 'Plano'], ['location', 'Int/Ext'], ['time', 'Dia/Noite'], ['takeType', 'Tipo de take'], ['lens', 'Lente'], ['filter', 'Filtro'],
    ['iso', 'ISO'], ['shutter', 'Obturador'], ['wb', 'WB'], ['iris', 'Íris'], ['fps', 'FPS'], ['codec', 'Codec'], ['res', 'Resolução'],
    ['onAir', 'No ar (ATEM)'], ['operator', 'Operador'], ['director', 'Diretor'], ['note', 'Observação'],
    ['id', 'ID'], ['dateIso', 'Data ISO'], ['startIso', 'Início ISO'], ['project', 'Projeto'], ['camera', 'Câmera ID'], ['camName', 'Câmera (Bluetooth)'], ['model', 'Modelo'], ['conn', 'Conexão'],
  ];
  // Nome da câmera = o "Câmera (ID)" da claquete (ex.: A); se vazio, o nome do aparelho.
  function derive(e) {
    e.camLabel = e.camApp || e.camera || e.camName || '';
    const id = String(e.camera || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    e.filePrefix = id ? id + String(e.reel ?? 1).padStart(3, '0') : '';
    return e;
  }
  const codecTxt = (c) => (Array.isArray(c) && document.querySelector(`[data-codec="${c[0]},${c[1]}"]`)?.textContent) || '';
  const resTxt = (r) => Array.isArray(r) && r[0] ? (RES_NAME[r[0] + 'x' + r[1]] ? `${RES_NAME[r[0] + 'x' + r[1]]} (${r[0]}x${r[1]})` : `${r[0]}x${r[1]}`) : '';
  const isoDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  // ---------- Projeto ativo (uma aba por projeto no Google Planilhas) ----------
  let projRecent = JSON.parse(localStorage.getItem('projRecent') || '[]');
  const activeProject = () => localStorage.getItem('activeProject') || '';
  function drawProj() {
    const p = activeProject();
    $('projName').value = p;
    const pe = activePart(), tab = sheetName(), esc = (x) => x.replace(/</g, '&lt;');
    $('projInfo').innerHTML = `Projeto: <b>${p ? esc(p) : '—'}</b> · Pessoa: <b>${pe ? esc(pe) : '—'}</b>. Cada REC entra na aba <b>${esc(tab)}</b> da planilha (criada sozinha), em ordem de câmera A, B…`;
    $('partName').value = pe;
    $('partList').innerHTML = partRecent.map((x) => `<option value="${x.replace(/"/g, '&quot;')}">`).join('');
    const agP = agenda.cur?.participantes || [];
    const chips = [...agP.map((x) => [x, true]), ...partRecent.filter((x) => !agP.includes(x)).map((x) => [x, false])];
    $('partRecent').innerHTML = chips.map(([x, fromAg], i) => `<button data-part="${i}" class="${x === pe ? 'sel' : ''}">${esc(x)}${x === agenda.now ? ' <small style="color:var(--acc)">● agora</small>' : ''}${fromAg ? '' : '<span class="px" title="Apagar">✕</span>'}</button>`).join('');
    $('partRecent').querySelectorAll('[data-part]').forEach((b) => b.onclick = (ev) => {
      const n = chips[+b.dataset.part][0];
      if (ev.target.classList.contains('px')) { partRecent = partRecent.filter((x) => x !== n); localStorage.setItem('partRecent', JSON.stringify(partRecent)); if (activePart() === n) setPart(''); else drawProj(); return; }
      setPart(n);
    });
    $('partClear').hidden = !pe;
    $('projList').innerHTML = projRecent.map((x) => `<option value="${x.replace(/"/g, '&quot;')}">`).join('');
    $('projRecent').innerHTML = projRecent.map((x, i) => `<button data-proj="${i}" class="${x === p ? 'sel' : ''}">${x.replace(/</g, '&lt;')}<span class="px" title="Apagar">✕</span></button>`).join('');
    $('projRecent').querySelectorAll('[data-proj]').forEach((b) => b.onclick = (ev) => {
      const name = projRecent[+b.dataset.proj];
      if (ev.target.classList.contains('px')) {
        projRecent = projRecent.filter((x) => x !== name); localStorage.setItem('projRecent', JSON.stringify(projRecent));
        if (activeProject() === name) setProject(''); else drawProj();
        toast(`"${name}" apagado da lista (a aba na planilha continua)`); return;
      }
      setProject(name);
    });
    $('projClear').hidden = !p;
  }
  let partRecent = JSON.parse(localStorage.getItem('partRecent') || '[]');
  function activePart() { return localStorage.getItem('activePart') || ''; }
  function sheetName() { return activePart() || activeProject() || 'REC'; }
  let ctxQuiet = false;
  // Aviso vindo de outro programa pela ponte (ex.: VMS Log: descarga terminou)
  function onAviso(d) {
    const tit = d.titulo || 'Aviso', txt = d.texto || '', who = d.origem ? d.origem + ': ' : '';
    toast(`${d.ok ? '✓' : '⚠'} ${who}${tit}${txt ? ' · ' + txt : ''}`, !d.ok); log(d.ok ? '✓' : '!', `${who}${tit} ${txt}`);
    navigator.vibrate?.(d.ok ? [150, 80, 150] : [400, 120, 400, 120, 400]);
    if (d.ok) { try { actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (!muted) [0, 0.18].forEach((t, i) => { const o = actx.createOscillator(), g = actx.createGain(); o.frequency.value = i ? 1175 : 880; g.gain.value = 0.2; o.connect(g); g.connect(actx.destination); o.start(actx.currentTime + t); o.stop(actx.currentTime + t + 0.14); }); } catch {} }
    else recBeep();
    try { const u = new SpeechSynthesisUtterance(d.voz || tit); u.lang = 'pt-BR'; setTimeout(() => speechSynthesis.speak(u), 500); } catch {}
    try { notify(`${who}${tit}`); } catch {}
  }
  function sendCtx() { if (!ctxQuiet) bridgeSend({ type: 'ctx', project: activeProject(), part: activePart(), sheetUrl: localStorage.getItem('sheetUrl') || '', gsKey: window.__gsKey?.() || '' }); }
  function applyCtx(d) {
    ctxQuiet = true;
    try {
      if (d.project != null && d.project !== activeProject()) setProject(d.project); if (d.part != null && d.part !== activePart()) setPart(d.part);
      // planilha e chave: o aparelho que configurou o script repassa para os outros
      if (d.sheetUrl && d.sheetUrl !== localStorage.getItem('sheetUrl')) { localStorage.setItem('sheetUrl', d.sheetUrl); const el = $('sheetUrl'); if (el) el.value = d.sheetUrl; log('✓', 'endereço da planilha recebido pela ponte'); }
      if (d.gsKey) window.__setGsKey?.(d.gsKey, 'ponte');
    } finally { ctxQuiet = false; }
  }
  function setPart(name) {
    name = String(name || '').replace(/[\[\]*?\/\\:]/g, ' ').replace(/\s+/g, ' ').trim();
    localStorage.setItem('activePart', name);
    if (name) { partRecent = [name, ...partRecent.filter((x) => x !== name)].slice(0, 30); localStorage.setItem('partRecent', JSON.stringify(partRecent)); }
    drawProj(); sendCtx(); toast(name ? `Gravando: ${name}` : 'Pessoa limpa');
  }

  // ---------- Agenda compartilhada com o app de descarga (descarga/agendas/ no GitHub) ----------
  const agenda = { list: [], cur: null, rows: [], now: '' };
  const AG_BASES = ['./descarga/agendas/', 'https://raw.githubusercontent.com/vyctoreduardo/cinelink/main/descarga/agendas/'];
  async function agFetch(name, asText) {
    for (const b of AG_BASES) { try { const r = await fetch(b + encodeURIComponent(name) + '?t=' + Date.now(), { cache: 'no-store' }); if (r.ok) return asText ? r.text() : r.json(); } catch {} }
    throw new Error('não encontrei ' + name);
  }
  function agParse(csv) {
    const lines = csv.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim());
    const split = (l) => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === ';' && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map((s) => s.trim()); };
    const head = split(lines.shift() || '');
    return lines.map((l) => { const v = split(l), o = {}; head.forEach((h, i) => { o[h] = v[i] || ''; }); return o; });
  }
  function agNow() {
    const d = new Date(), hoje = `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`, hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const rows = agenda.rows.filter((r) => r.Data === hoje && r.Participante);
    const r = rows.find((x) => x['Início'] && x.Fim && x['Início'] <= hm && hm < x.Fim) || rows[0];
    agenda.now = r?.Participante || '';
    $('agInfo').innerHTML = agenda.cur ? `${agenda.cur.participantes.length} pessoas · ${agenda.cur.de?.split('-').reverse().join('/') || ''} a ${agenda.cur.ate?.split('-').reverse().join('/') || ''}` + (r ? ` · Hoje: <b>${r.Participante}</b>${r.Local ? ' – ' + r.Local : ''}${r['Observação'] ? ' (' + r['Observação'] + ')' : ''}` : ' · hoje sem gravação na agenda') : (agenda.list.length ? 'Escolha a agenda da viagem para os nomes virem prontos.' : 'Nenhuma agenda publicada ainda (descarga/agendas no GitHub).');
  }
  async function agChoose(proj, auto) {
    agenda.cur = agenda.list.find((x) => x.projeto === proj) || null; agenda.rows = [];
    localStorage.setItem('agenda', agenda.cur ? proj : '');
    if (agenda.cur) {
      try { agenda.rows = agParse(await agFetch(agenda.cur.arquivo, true)); } catch (e) { log('!', 'agenda: ' + e.message); }
      if (activeProject() !== proj) setProject(proj);
      agNow();
      if (!auto && agenda.now && !activePart()) setPart(agenda.now);
    } else agNow();
    drawProj();
  }
  async function agLoad() {
    try { const ix = await agFetch('index.json'); agenda.list = (ix.agendas || []).filter((x) => x.projeto); } catch (e) { agenda.list = []; }
    $('agSel').innerHTML = '<option value="">— sem agenda —</option>' + agenda.list.map((x) => `<option>${x.projeto.replace(/</g, '&lt;')}</option>`).join('');
    const want = localStorage.getItem('agenda') || '';
    if (want && agenda.list.some((x) => x.projeto === want)) { $('agSel').value = want; await agChoose(want, true); } else agNow();
  }
  $('agSel').onchange = () => agChoose($('agSel').value);
  $('agReload').onclick = () => { agLoad().then(() => toast(agenda.list.length ? `${agenda.list.length} agenda(s) carregada(s)` : 'Nenhuma agenda encontrada', !agenda.list.length)); };
  setInterval(() => { if (agenda.cur) { const before = agenda.now; agNow(); if (before !== agenda.now) drawProj(); } }, 60000);
  agLoad();

  $('partSet').onclick = () => setPart($('partName').value);
  $('partClear').onclick = () => setPart('');
  $('partName').onkeydown = (ev) => { if (ev.key === 'Enter') setPart($('partName').value); };
  function setProject(name) {
    name = String(name || '').replace(/[\[\]*?\/\\:]/g, ' ').replace(/\s+/g, ' ').trim();
    localStorage.setItem('activeProject', name);
    if (name) { projRecent = [name, ...projRecent.filter((x) => x !== name)].slice(0, 12); localStorage.setItem('projRecent', JSON.stringify(projRecent)); }
    state.cams.forEach((c) => { slateOf(c).project = name; c.do('slate', slateOf(c)); });
    if (typeof saveSlates === 'function') saveSlates();
    if (typeof fillSlate === 'function') fillSlate();
    drawProj(); if (typeof sendCtx === 'function') sendCtx(); toast(name ? `Projeto "${name}" ativo` : 'Projeto limpo');
  }
  $('projSet').onclick = () => setProject($('projName').value);
  $('projClear').onclick = () => setProject('');
  $('projName').onkeydown = (ev) => { if (ev.key === 'Enter') setProject($('projName').value); };
  drawProj();
  const recLog = JSON.parse(localStorage.getItem('recLog') || '[]');
  const pad = (n) => String(n).padStart(2, '0');
  const hhmmss = (d) => `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  // Gravação em andamento guardada a cada 2 s: se o Bluetooth cair e voltar, ou a página recarregar,
  // o mesmo REC continua (mesmo início, mesmo contador e a mesma linha no registro)
  const recLive = (() => { try { return JSON.parse(localStorage.getItem('recLive') || '{}'); } catch { return {}; } })();
  const saveRecLive = () => localStorage.setItem('recLive', JSON.stringify(recLive));
  setInterval(() => {
    let ch = false;
    for (const c of state.cams) if (c.kind !== 'Remoto' && c.state?.recording && c.recStart) { recLive[c.name] = { t0: +c.recStart.t, tc: c.recStart.tc, onAir: c.recStart.onAir, att: c.curAtt?.n || 0, seen: Date.now() }; ch = true; }
    if (ch) saveRecLive();
  }, 2000);
  function resumeRec(cam) {
    const r = recLive[cam.name]; if (!r || Date.now() - r.seen > 90000) return false;
    cam.recStart = { t: new Date(r.t0), tc: r.tc, onAir: r.onAir };
    const a = atts.find((x) => x.n === r.att && x.cam === camLbl(cam));
    cam.curAtt = a || addAtt(cam, 'GRAVANDO'); if (a) { a.status = 'GRAVANDO'; saveAtt(); }
    cam.failAtt = null;
    bridgeSend({ type: 'upd', id: shareId(cam), k: 'recT0', v: r.t0 });
    toast(`${camLbl(cam)}: continua gravando (mesmo REC, desde ${hhmmss(cam.recStart.t)})`); log('✓', `${camLbl(cam)}: reconectou durante o REC; gravação retomada no mesmo registro`);
    return true;
  }
  function recTransition(cam, on) {
    if (cam.kind === 'Remoto') return; // quem registra é o aparelho que tem a câmera
    if (on && cam.failAtt && Date.now() - (cam.failAt || 0) < 30000 && cam.failAtt.status === 'NÃO GRAVOU') {
      cam.curAtt = cam.failAtt; cam.curAtt.status = 'GRAVANDO'; cam.failAtt = null; saveAtt();
      cam.recFail = false; cam.alarm = ''; bridgeSend({ type: 'upd', id: shareId(cam), k: 'recFail', v: false });
      try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(`${camSay(cam)} está gravando.`); u.lang = 'pt-BR'; speechSynthesis.speak(u); } catch {}
      toast(`${camLbl(cam)} confirmou: está GRAVANDO. Aviso anterior cancelado.`); log('✓', `${camLbl(cam)}: confirmação atrasada, REC ok`);
    } else if (on && resumeRec(cam)) { return; }
    else if (on) { cam.failAtt = null; cam.curAtt = addAtt(cam, 'GRAVANDO'); }
    else if (cam.curAtt) { const a0 = cam.curAtt; cam.curAtt = null; if (a0.status === 'GRAVANDO') a0.status = 'OK'; if (cam.recStart) a0.dur = hhmmss0(Math.round((Date.now() - cam.recStart.t) / 1000)); saveAtt(); }
    const st = cam.state || {};
    if (on) { cam.recStart = { t: new Date(), tc: st.timecode || '', onAir: typeof tallyOf === 'function' && tallyOf(cam) === 'pgm' }; if (cam.kind !== 'Remoto') bridgeSend({ type: 'upd', id: shareId(cam), k: 'recT0', v: Date.now() }); return; }
    const s0 = cam.recStart; if (!s0) return; cam.recStart = null; delete recLive[cam.name]; saveRecLive();
    const t1 = new Date(), sec = Math.round((t1 - s0.t) / 1000), sl = slateOf(cam);
    const e = {
      id: `${t1.getTime()}-${cam.name}`, date: s0.t.toLocaleDateString('pt-BR'), start: hhmmss(s0.t), end: hhmmss(t1),
      duration: `${pad(Math.floor(sec / 3600))}:${pad(Math.floor(sec / 60) % 60)}:${pad(sec % 60)}`, tcIn: s0.tc, tcOut: st.timecode || '',
      camName: cam.name, camApp: camIds[cam.name] && !camIds[cam.name].auto ? camIds[cam.name].id : '', model: cam.model || '', conn: cam.kind, ...sl, project: activeProject() || sl.project || '', participant: activePart(), shot: sl.shot === 'None' ? '' : sl.shot, takeType: sl.takeType === 'None' ? '' : sl.takeType, time: sl.time === 'Night' ? 'Noite' : 'Dia', goodTake: sl.goodTake ? 'Sim' : '', clip: st.clipName || '',
      dateIso: isoDate(s0.t), startIso: s0.t.toISOString(), fps: st.fps || '', codec: codecTxt(st.codec), res: resTxt(st.res),
      iso: st.iso ?? '', shutter: st.shutter ?? '', wb: st.wb ? st.wb + 'K' : '', iris: st.fstop ? 'f/' + (+st.fstop).toFixed(1) : '', onAir: s0.onAir ? 'Sim' : '',
    };
    derive(e); recLog.push(e); saveLog(); sendLive(e); drawLog();
    log('●', `${cam.name}: REC registrado (cena ${sl.scene} take ${sl.take})`);
    if ($('autoTake').checked) {
      sl.take = Math.min(99, (+sl.take || 1) + 1); sl.goodTake = false; saveSlates(); cam.do('slate', sl);
      if (cam === slateCam()) fillSlate();
    }
  }
  function saveLog() { localStorage.setItem('recLog', JSON.stringify(recLog)); }
  function drawLog() {
    $('logCount').textContent = recLog.length ? `· ${recLog.length}` : '';
    const show = ['date', 'start', 'duration', 'tcIn', 'camLabel', 'operator', 'scene', 'take', 'shot', 'goodTake', 'clip', 'iso', 'onAir', 'note'];
    const cols = COLS.filter(([k]) => show.includes(k));
    const esc = (x) => String(x ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    $('recTable').innerHTML = `<tr>${cols.map(([, h]) => `<th>${h}</th>`).join('')}</tr>` + recLog.slice().reverse().map((e) =>
      `<tr>${cols.map(([k]) => k === 'goodTake' ? `<td data-id="${esc(e.id)}" class="${e.goodTake ? 'good' : 'nogood'}">${e.goodTake ? '★ Sim' : '☆'}</td>` : `<td>${esc(e[k])}</td>`).join('')}</tr>`).join('');
    $('recTable').querySelectorAll('td[data-id]').forEach((td) => td.onclick = () => {
      const e = recLog.find((x) => x.id === td.dataset.id); if (!e) return;
      e.goodTake = e.goodTake ? '' : 'Sim'; saveLog(); sendLive(e); drawLog();
    });
  }
  function toCsv(rows) {
    rows.forEach(derive);
    const q = (v) => { const t = String(v ?? ''); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    return '﻿' + [COLS.map(([, h]) => q(h)).join(';'), ...rows.map((e) => COLS.map(([k]) => q(e[k])).join(';'))].join('\r\n');
  }
  $('expCsv').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([toCsv(recLog)], { type: 'text/csv;charset=utf-8' }));
    a.download = `registro-rec-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  };
  $('expCopy').onclick = async () => {
    recLog.forEach(derive);
    const tsv = [COLS.map(([, h]) => h).join('\t'), ...recLog.map((e) => COLS.map(([k]) => String(e[k] ?? '').replace(/\t|\n/g, ' ')).join('\t'))].join('\n');
    try { await navigator.clipboard.writeText(tsv); $('liveStatus').textContent = `${recLog.length} linha(s) copiada(s). Cole na planilha.`; } catch (e) { $('liveStatus').textContent = 'Não consegui copiar: ' + e.message; }
  };
  $('expClear').onclick = () => { if (confirm('Apagar o registro de gravações deste aparelho?')) { recLog.length = 0; saveLog(); drawLog(); sendLiveAll(); } };
  // Tempo real: ponte (arquivo CSV) e Google Planilhas (Apps Script)
  $('sheetUrl').value = localStorage.getItem('sheetUrl') || '';
  $('sheetUrl').onchange = () => { localStorage.setItem('sheetUrl', $('sheetUrl').value.trim()); sendCtx(); };
  // Envio à planilha com fila: sem internet, guarda e manda depois (a planilha não duplica: atualiza pelo ID)
  let outbox = JSON.parse(localStorage.getItem('gsOutbox') || '[]');
  const saveOut = () => { localStorage.setItem('gsOutbox', JSON.stringify(outbox.slice(-500))); const q = $('sheetQ'); if (q) q.textContent = outbox.length ? `${outbox.length} linha(s) esperando internet` : ''; };
  function postRows(sheet, rows) {
    const url = $('sheetUrl').value.trim(); if (!url) return Promise.resolve(false);
    if (!navigator.onLine) return Promise.reject(new Error('sem internet'));
    return fetch(url, { method: 'POST', mode: 'no-cors', credentials: 'omit', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(rows.length === 1 ? { sheet, columns: COLS, row: rows[0] } : { sheet, columns: COLS, rows }) }).then(() => true);
  }
  function queueRows(sheet, rows) { for (const r of rows) { outbox = outbox.filter((o) => o.row.id !== r.id); outbox.push({ sheet, row: r }); } saveOut(); }
  let flushing = false;
  async function flushOut() {
    if (flushing || !outbox.length || !$('sheetUrl').value.trim() || !navigator.onLine) return; flushing = true;
    try {
      const by = {}; for (const o of outbox) (by[o.sheet] = by[o.sheet] || []).push(o.row);
      for (const [sh, rows] of Object.entries(by)) {
        for (let i = 0; i < rows.length; i += 50) { const part = rows.slice(i, i + 50); await postRows(sh, part); const ids = new Set(part.map((r) => r.id)); outbox = outbox.filter((o) => !(o.sheet === sh && ids.has(o.row.id))); saveOut(); }
      }
      $('liveStatus').textContent = `Planilha sincronizada às ${hhmmss(new Date())}.`;
    } catch (err) { $('liveStatus').textContent = 'Sem conexão com a planilha agora; tento de novo sozinho.'; }
    flushing = false;
  }
  setInterval(flushOut, 30000); addEventListener('online', () => setTimeout(flushOut, 1500)); setTimeout(flushOut, 4000); setTimeout(saveOut, 0);
  // Reenvia todo o registro de hoje (útil se alguma linha não apareceu)
  const sheetOf = (e) => e.participant || e.project || 'REC';
  function resyncToday(quiet) {
    if (!$('sheetUrl').value.trim()) { if (!quiet) $('liveStatus').textContent = 'Cole primeiro o URL do app da Web.'; return 0; }
    const today = new Date().toLocaleDateString('pt-BR'), rows = recLog.filter((e) => e.date === today);
    for (const e of rows) derive(e);
    const by = {}; for (const e of rows) (by[sheetOf(e)] = by[sheetOf(e)] || []).push(e);
    for (const [sh, rs] of Object.entries(by)) queueRows(sh, rs);
    flushOut(); if (!quiet) $('liveStatus').textContent = rows.length ? `Reenviando ${rows.length} REC(s) de hoje para a planilha…` : 'Nenhum REC hoje neste aparelho.';
    return rows.length;
  }
  $('sheetSync').onclick = () => resyncToday(false);
  let lastAutoSync = 0;
  function autoSync() { if (Date.now() - lastAutoSync < 60000) return; lastAutoSync = Date.now(); setTimeout(() => resyncToday(true), 3000); }
  setTimeout(() => autoSync(), 5000);
  function sendLive(e) {
    derive(e);
    sendLiveAll();
    const sh = sheetOf(e);
    if (!$('sheetUrl').value.trim()) return;
    postRows(sh, [e])
      .then(() => { $('liveStatus').textContent = `Enviado ao Google Planilhas às ${hhmmss(new Date())}. Confira a aba ${sh} da planilha; se não aparecer, toque em Sincronizar planilha.`; })
      .catch((err) => { queueRows(sh, [e]); $('liveStatus').textContent = 'Sem internet: a linha ficou guardada e vai para a planilha quando a conexão voltar.'; });
  }
  function sendLiveAll() {
    if (typeof atem !== 'undefined' && atem.ws?.readyState === 1) atem.ws.send(JSON.stringify({ type: 'recLog', csv: toCsv(recLog), count: recLog.length }));
  }
  let gsKey = localStorage.getItem('gsKey');
  if (!gsKey) { gsKey = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join(''); localStorage.setItem('gsKey', gsKey); }
  // A chave tem de ser a MESMA que está no Apps Script. Cada endereço (github.io, localhost, IP da ponte, app Android)
  // tem a sua memória, então a chave pode ser colada aqui e é repassada pela ponte para os outros aparelhos.
  const gsTpl = $('gsCode').textContent;
  function drawKey() {
    $('gsCode').textContent = gsTpl.replace('__CHAVE__', gsKey); $('gsKey').textContent = gsKey; $('gsKeyIn').value = gsKey;
    $('gsKeyInfo').textContent = localStorage.getItem('gsKeyUser') === '1' ? 'Chave conferida com o script (colada ou recebida pela ponte).' : 'Se o script foi copiado de outro aparelho ou endereço, cole aqui a linha const CHAVE do Apps Script.';
  }
  function setKey(raw, from) {
    const m = /CHAVE\s*=\s*['"]([^'"]+)['"]/.exec(raw) || /^\s*['"]?([0-9a-zA-Z_-]{6,128})['"]?;?\s*$/.exec(raw);
    if (!m) { toast('Não reconheci a chave. Cole a linha const CHAVE = \'…\' do Apps Script.', true); return false; }
    const changed = m[1] !== gsKey; gsKey = m[1]; localStorage.setItem('gsKey', gsKey); localStorage.setItem('gsKeyUser', '1'); drawKey();
    if (changed && from !== 'ponte') { toast('Chave do script salva. Os outros aparelhos na ponte recebem a mesma.'); sendCtx(); }
    if (changed && from === 'ponte') log('✓', 'chave do script recebida pela ponte');
    return true;
  }
  window.__setGsKey = setKey; window.__gsKey = () => (localStorage.getItem('gsKeyUser') === '1' || localStorage.getItem('sheetUrl') ? gsKey : '');
  $('gsKeyUse').onclick = () => setKey($('gsKeyIn').value);
  $('gsKeyIn').onpaste = () => setTimeout(() => setKey($('gsKeyIn').value), 0);
  drawKey();
  $('gsKeyCopy').onclick = async () => { try { await navigator.clipboard.writeText(gsKey); toast('Chave copiada'); } catch (e) { toast('Copie a chave manualmente', true); } };
  $('gsCopy').addEventListener('click', () => { localStorage.setItem('gsKeyUser', '1'); drawKey(); sendCtx(); });
  $('gsCopy').onclick = async () => {
    try { await navigator.clipboard.writeText($('gsCode').textContent); toast('Código copiado. Cole no Apps Script.'); }
    catch (e) { const r = document.createRange(); r.selectNodeContents($('gsCode')); getSelection().removeAllRanges(); getSelection().addRange(r); toast('Código selecionado: copie com Ctrl+C / Copiar.'); }
  };
  $('sheetTest').onclick = () => {
    let u = $('sheetUrl').value.trim();
    const m0 = u.match(/https:\/\/script\.google(?:usercontent)?\.com\/\S+/); if (m0) u = m0[0];
    u = u.replace(/\/macros\/u\/\d+\/s\//, '/macros/s/').replace(/\/a\/macros\/[^/]+\/s\//, '/macros/s/').replace(/[?#].*$/, '');
    $('sheetUrl').value = u;
    if (/googleusercontent/.test(u)) { $('liveStatus').textContent = 'Esse é o endereço da página de resposta, não o do script. Copie o "URL do app da Web" no Apps Script (Implantar → Gerenciar implantações), que começa com https://script.google.com/macros/s/'; $('gsGuide').open = true; return; }
    localStorage.setItem('sheetUrl', u);
    if (!u) { $('liveStatus').textContent = 'Cole primeiro o URL do app da Web (passo 7).'; $('gsGuide').open = true; return; }
    if (!/^https:\/\/script\.google\.com\/macros\/s\//.test(u)) { $('liveStatus').textContent = 'Esse não é o URL do app da Web. Ele começa com https://script.google.com/macros/s/ (passo 7). Não use o link da planilha.'; $('gsGuide').open = true; return; }
    if (/\/dev\/?$/.test(u) || !/\/exec\/?$/.test(u)) { $('liveStatus').textContent = 'O URL precisa terminar em /exec (não /dev). Copie o "URL do app da Web" da implantação.'; return; }
    const e = { id: 'teste-' + Date.now(), project: activeProject(), participant: activePart(), date: new Date().toLocaleDateString('pt-BR'), start: hhmmss(new Date()), camName: 'TESTE VMSLink', note: 'linha de teste, pode apagar' };
    sendLive(e);
    $('liveStatus').textContent = 'Linha de teste enviada (sem usar a sua conta Google). Abra a planilha e veja a aba REC: deve ter a linha "TESTE VMSLink" na aba ' + sheetName() + '. Se não aparecer, troque o código do Apps Script pelo novo (Copiar código) e faça uma nova implantação.';
  };
  fillSlate(); drawLog();

  // ---------- Botões − / + nos controles deslizantes (segurar repete) ----------
  function bump(input, dir) {
    const st = +input.step || 0.01, v = Math.round((+input.value + dir * st) / st) * st;
    input.value = Math.max(+input.min, Math.min(+input.max, v)).toFixed(st < 1 ? 2 : 0);
    input.dispatchEvent(new Event('input'));
  }
  function wireStep(btn, input, dir) {
    let t1, t2;
    const stop = () => { clearTimeout(t1); clearInterval(t2); };
    btn.onpointerdown = (e) => { e.preventDefault(); bump(input, dir); t1 = setTimeout(() => { t2 = setInterval(() => bump(input, dir), 60); }, 350); };
    btn.onpointerup = btn.onpointerleave = btn.onpointercancel = stop;
    btn.onclick = (e) => e.preventDefault();
  }
  document.querySelectorAll('.stp[data-for]').forEach((b) => wireStep(b, $(b.dataset.for), +b.dataset.d));
  // Y das rodas e ajuste fino R/G/B/Y
  document.querySelectorAll('#t-color .wheel .lum input, #t-color .rgb input[type=range]').forEach((inp) => {
    const m = document.createElement('button'); m.className = 'stp sm'; m.textContent = '−';
    const p = document.createElement('button'); p.className = 'stp sm'; p.textContent = '+';
    const wrap = document.createElement('span'); wrap.className = 'kr'; wrap.style.flex = '1'; wrap.style.minWidth = '0';
    inp.replaceWith(wrap); wrap.append(m, inp, p); inp.style.minWidth = '30px';
    wireStep(m, inp, -1); wireStep(p, inp, 1);
  });

  // ---------- Barra de status no estilo da tela da câmera ----------
  function goTab(t) { const b = document.querySelector(`#tabs button[data-t="${t}"]`); if (b) b.click(); }
  document.querySelectorAll('#hud [data-go]:not([data-sheet])').forEach((b) => b.onclick = () => goTab(b.dataset.go));
  // Status detalhado da câmera selecionada
  function drawStatus(c) {
    const box = $('statusOne'); if (!c) { if (box._h !== '') { box._h = ''; box.innerHTML = ''; } return; }
    const st = c.state || {}, rec = !!st.recording, now = Date.now(), t = [];
    const add = (k, v, cls = '', wide = false) => t.push(`<div class="${cls}${wide ? ' wide' : ''}"><i data-k="${k}"></i><small>${k}</small><b>${v}</b></div>`);
    add('Câmera', `${camLbl(c)} · ${c.kind}${c.model ? ' · ' + c.model : ''}`, '', true);
    add('Gravação', !podeRec(c) ? 'só pela câmera ou pela mesa' : c.alarm ? '⚠ ' + c.alarm : rec ? '● GRAVANDO' : c.recFail ? '⚠ NÃO GRAVOU' : '■ PARADA', c.alarm || c.recFail ? 'bad' : rec ? 'bad' : '', true);
    // cartão: REST traz a lista com espaço livre; Bluetooth traz os slots
    let card = 'aguardando a câmera informar', ccls = '', rem = null;
    if (Array.isArray(st.cards)) {
      if (!st.cards.length) { card = 'SEM CARTÃO'; ccls = 'bad'; }
      else { const k = st.cards[0]; card = `✓ ${k.vol || k.dev}${k.free != null ? ' · ' + (k.free / 1e9).toFixed(k.free < 1e10 ? 1 : 0) + ' GB livres' : ''}`; ccls = 'ok'; if (k.free != null && k.free < 2e9) ccls = 'warn'; if (st.cards.length > 1) card += ` (+${st.cards.length - 1})`; if (k.rem != null) rem = +k.rem; }
    } else if (st.media?.slots?.length) {
      const m = st.media, act1 = m.slots.findIndex((_, i) => (i === 0 && m.flags & 32) || (i === 1 && m.flags & 64));
      card = '✓ ' + (act1 >= 0 ? `${MEDIA[m.slots[act1]] ?? 'Slot ' + (act1 + 1)} (slot ${act1 + 1})` : m.slots.map((k, i) => MEDIA[k] ?? 'Slot ' + (i + 1)).join(' / ')) + ' conectado'; ccls = 'ok';
    }
    if (c.alarm || c.noCard) { card = '⚠ confira o cartão'; ccls = 'bad'; }
    add('Cartão', card, ccls, true);
    add('Tempo restante no cartão', rem != null ? (rem >= 3600 ? Math.floor(rem / 3600) + ' h ' : '') + String(Math.floor(rem / 60) % 60).padStart(2, '0') + ' min' : c.kind === 'Bluetooth' || c.kind === 'ATEM' ? 'a câmera não informa pelo Bluetooth' : '—', rem != null && rem < 600 ? 'bad' : rem != null && rem < 1800 ? 'warn' : '', true);
    add('Codec', codecTxt(st.codec) || '—');
    add('Resolução', resTxt(st.res) || '—');
    add('FPS', st.fps ? st.fps + (st.offSpeed ? ` · off-speed ${st.offSpeed}` : '') : '—');
    const b = st.battery; add('Bateria', b ? (b.pct != null && b.pct <= 100 ? b.pct + '%' : '') + (b.mv ? ' · ' + (b.mv / 1000).toFixed(1) + ' V' : '') : '—', b && b.pct != null && b.pct <= 15 ? 'bad' : b && b.pct <= 30 ? 'warn' : '');
    const age = c.lastRx ? Math.round((now - c.lastRx) / 1000) : null;
    add('Conexão', c.reconnecting ? 'RECONECTANDO…' : age != null && age > 5 ? `sem dados há ${age} s` : 'OK', c.reconnecting || (age != null && age > 5) ? 'bad' : 'ok');
    const tl = typeof tallyOf === 'function' ? tallyOf(c) : '';
    add('Tally', tl === 'pgm' ? 'NO AR' : tl === 'pvw' ? 'PREVIEW' : '—', tl === 'pgm' ? 'bad' : tl === 'pvw' ? 'ok' : '');
    const cid = c.kind === 'ATEM' ? c.dest : +atem.map[c.name] || 0; add('ID', cid ? `${cid}${c.kind !== 'ATEM' && c.kind !== 'Remoto' && atem.seg[c.name] ? ' · segue a mesa' : ''}` : 'sem ID');
    const sl = st.slate || {}; add('Claquete', [sl.reel != null ? 'Rolo ' + sl.reel : '', sl.scene ? 'Cena ' + sl.scene : '', sl.take != null ? 'Take ' + sl.take : ''].filter(Boolean).join(' · ') || '—');
    add('Clipe', st.clipName || '—');
    const la = [...atts].reverse().find((a) => a.cam === camLbl(c));
    add('Último REC', la ? `REC ${la.n} · ${la.t} · ${la.status}${la.dur ? ' · ' + la.dur : ''}` : '—', la && /TRAV|NÃO|PAROU/.test(la.status) ? 'bad' : la ? 'ok' : '', true);
    const html = t.join(''); if (box._h !== html) { box._h = html; box.innerHTML = html; }
  }
  // cartão e tempo restante (rede): atualiza a cada 10 s
  setInterval(() => { for (const c of state.cams) if (c.kind === 'Rede' || c.kind === 'Demo') c.do('mediaList')?.catch?.(() => {}); }, 10000);
  // ---------- Verificação: tudo que dá para saber que está errado ----------
  let wake = null, wakeErr = '', hiddenAt = 0, lastHidden = null;
  async function keepAwake() {
    if (!('wakeLock' in navigator)) { wakeErr = 'sem suporte'; return; }
    if (wake || document.visibilityState !== 'visible' || !state.cams.length) return;
    try { wake = await navigator.wakeLock.request('screen'); wakeErr = ''; wake.addEventListener('release', () => { wake = null; }); } catch (e) { wakeErr = e.message || 'negado'; }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { hiddenAt = Date.now(); return; }
    if (hiddenAt && state.cams.some((c) => c.state?.recording)) { const d = Math.round((Date.now() - hiddenAt) / 1000); if (d >= 3) { lastHidden = { d, t: Date.now() }; toast(`O app ficou ${d} s em segundo plano durante o REC. Confira as câmeras.`, true); } }
    hiddenAt = 0; keepAwake();
  });
  setInterval(keepAwake, 5000);
  function checks() {
    const L = [], now = Date.now(), add = (lvl, txt, sub = '', say = null, bt = '') => L.push({ lvl, txt, sub, say, bt });
    const cams = state.cams;
    if (!cams.length) add('warn', 'Nenhuma câmera conectada', navigator.bluetooth ? 'Toque em + Câmera.' : 'Este navegador não tem Bluetooth; use Rede, ATEM ou o Chrome.');
    const anyRec = cams.some((c) => c.state?.recording);
    for (const n of new Set(cams.map(camLbl).filter((x, i, l) => l.indexOf(x) !== i))) add('warn', `Mais de uma câmera com o nome ${n}`, 'Dê um número para cada uma, como A1 e A2.', null, '<button data-org>Organizar</button>');
    for (const c of cams) {
      const n = camLbl(c), st = c.state || {};
      if (c.reconnecting) add('bad', `${n}: sem conexão`, 'Tentando reconectar. Os comandos não chegam.');
      else if (c.lastRx && now - c.lastRx > 5000 && c.kind !== 'Demo') add('bad', `${n}: não responde há ${Math.round((now - c.lastRx) / 1000)} s`, 'Câmera desligada, longe ou Bluetooth ocupado por outro aparelho?');
      if (c.alarm) add('bad', `${n}: ${c.alarm}`, 'Confira a câmera e o cartão.');
      else if (c.recFail) add('bad', `${n}: REC não confirmado`, 'Ela não confirmou que começou a gravar.');
      if (c.noCard) add('bad', `${n}: sem cartão`);
      if (anyRec && podeRec(c) && !st.recording && state.target === 'all' && !c.alarm && c.kind !== 'Remoto') add('bad', `${n}: NÃO está gravando`, 'Outras câmeras estão gravando.');
      const cd = Array.isArray(st.cards) ? st.cards[0] : null;
      if (cd?.rem != null && cd.rem < 600) add('bad', `${n}: cartão acaba em ${Math.floor(cd.rem / 60)} min`, 'Troque o cartão no próximo intervalo.', ['card10:' + c.name, `${camSay(c)}, cartão acaba em menos de 10 minutos.`]);
      else if (cd?.rem != null && cd.rem < 1800) add('warn', `${n}: cartão com ${Math.floor(cd.rem / 60)} min livres`, '', ['card30:' + c.name, `${camSay(c)}, cartão com menos de meia hora.`]);
      else if (cd?.free != null && cd.free < 2e9) add('warn', `${n}: cartão quase cheio`);
      const b = st.battery;
      if (b?.pct != null && b.pct <= 100) { if (b.pct <= 10) add('bad', `${n}: bateria ${b.pct}%`, 'Troque a bateria antes de gravar.', ['bat10:' + c.name, `${camSay(c)}, bateria acabando.`]); else if (b.pct <= 20) add('warn', `${n}: bateria ${b.pct}%`, '', ['bat20:' + c.name, `${camSay(c)}, bateria em ${b.pct} por cento.`]); }
      if (c.needRestore) add('warn', `${n}: reconectou`, 'A câmera pode ter voltado ao padrão. Toque em Reaplicar ajustes.');
      if (typeof tallyOf === 'function' && tallyOf(c) === 'pgm' && podeRec(c) && !st.recording && c.kind !== 'Remoto') add('warn', `${n}: no ar sem gravar`);
    }
    // timecodes desencontrados entre as câmeras
    const tcf = tcFora(), foraJa = new Set(tcf.fora.map((x) => x.c));
    for (const c of cams) if (!foraJa.has(c)) c.tcFora0 = 0;
    for (const { c, d } of tcf.fora) {
      c.tcFora0 = c.tcFora0 || now; if (now - c.tcFora0 < 5000) continue; // só avisa se durar
      const rec = c.state?.recording;
      add('warn', `${camLbl(c)} fora de sincronia: ${tcTempo(d)} ${d > 0 ? 'adiantada' : 'atrasada'}`, `Em relação a ${tcf.ref.map(camLbl).join(', ')}.${rec ? ' Está gravando: acerte quando parar.' : ''}`,
        anyRec ? null : ['tc:' + c.name + ':' + Math.floor((now - c.tcFora0) / 300000), `${camSay(c)} fora de sincronia.`], rec || c.kind === 'Rede' ? '' : `<button data-hora="${camLbl(c).replace(/[<>&"]/g, '')}">Acertar</button>`); // com som ligado no set, não fala gravando; parada, repete a cada 5 min
    }
    // câmeras com formato diferente entre si (atrapalha a montagem multicâmera)
    if (localStorage.getItem('chkMatch') !== '0') {
      const own = cams.filter((c) => c.state);
      const cmp = (lbl, get, lvl, sub) => {
        const v = own.map((c) => [c, get(c.state)]).filter(([, x]) => x != null && x !== '' && x !== '—');
        if (v.length < 2 || new Set(v.map(([, x]) => String(x))).size < 2) return;
        add(lvl, `${lbl} diferente entre as câmeras`, v.map(([c, x]) => `${camLbl(c)}: ${x}`).join(' · ') + (sub ? '. ' + sub : ''));
      };
      cmp('FPS', (s) => s.fps, 'warn', 'Na montagem, as câmeras vão ficar fora de sincronia.');
      cmp('Resolução', (s) => resTxt(s.res) || null, 'warn');
      cmp('Codec', (s) => codecTxt(s.codec) || null, 'warn');
      cmp('Obturador', (s) => s.shutter, 'info');
      cmp('WB', (s) => (s.wb ? s.wb + 'K' : null), 'info');
      cmp('ISO', (s) => s.iso, 'info');
    }
    // aparelho e navegador
    if (devBat && !devBat.charging && devBat.level <= 0.2) add(devBat.level <= 0.1 ? 'bad' : 'warn', `Bateria deste aparelho: ${Math.round(devBat.level * 100)}%`, 'Se ele desligar, os alarmes e a ponte param. Ligue na tomada.', devBat.level <= 0.1 ? ['devbat', 'A bateria deste aparelho está acabando.'] : null);
    if (storeFull) add('bad', 'Memória do navegador cheia', 'Os RECs novos podem não ser guardados. Exporte o CSV e limpe o registro antigo.', ['store', 'Memória do aparelho cheia.']);
    if (appErrs.n) add('info', `${appErrs.n} erro(s) interno(s) do app`, 'O app continua funcionando. Se algo parecer estranho, toque em Copiar log no Setup e mande para mim.');
    if (muted) add('warn', 'Som dos alarmes desligado', 'Toque no botão de som, no topo, para ligar.');
    if (!muted && (!actx || actx.state !== 'running')) add('warn', 'Som ainda não liberado', 'Toque uma vez em qualquer lugar da tela.');
    if (cams.length && !wake) add('warn', 'A tela pode apagar', wakeErr === 'sem suporte' ? 'Este navegador não mantém a tela acesa: desligue o bloqueio automático.' : 'Com a tela apagada, os alarmes atrasam. Mantenha o app aberto.');
    if (lastHidden && now - lastHidden.t < 300000) add('warn', `O app ficou ${lastHidden.d} s em segundo plano durante o REC`, 'Nesse tempo os alertas podem ter atrasado.');
    const wantBridge = location.port === '9911' || !!localStorage.getItem('atemIp') || cams.some((c) => c.kind === 'ATEM' || (c.kind === 'Remoto' && soNet(c.rid) === false) || (c.marca && !c.ble));
    if (netEst === 'indo' || netEst === 'erro') add('bad', 'Sem ligação pela internet', netEst === 'erro' ? 'Confira o código em Setup.' : 'Confira o sinal deste aparelho.', now - BOOT > 10000 ? ['net', 'A ligação pela internet caiu.'] : null);
    if (wantBridge && !(typeof atem !== 'undefined' && atem.ws?.readyState === 1)) add('bad', 'Ponte desconectada', 'ATEM, celular, relógio e Stream Deck param. Abra a ponte no notebook.', now - BOOT > 10000 ? ['ponte', 'A ponte desconectou.'] : null);
    if (typeof atem !== 'undefined' && atem.data && atem.data.atemIp && !atem.data.connected) add('warn', 'ATEM não conectada', 'Confira o IP da ATEM e o cabo de rede.');
    // planilha
    const url = $('sheetUrl')?.value.trim();
    if (url && !navigator.onLine) add('warn', 'Sem internet', 'Os RECs ficam guardados e vão para a planilha quando voltar.');
    if (typeof outbox !== 'undefined' && outbox.length) add('warn', `${outbox.length} linha(s) esperando para ir à planilha`);
    if (!url) add('info', 'Planilha não configurada', 'O registro de REC fica só neste aparelho.');
    if (!activeProject()) add('info', 'Projeto não escolhido', 'Escolha em Registro REC.');
    return L;
  }
  let lastHealthSig = '';
  const spoken = new Set(), BOOT = Date.now();
  function drawHealth() {
    const L = checks(), bad = L.filter((x) => x.lvl === 'bad').length, warn = L.filter((x) => x.lvl === 'warn').length;
    const hb = $('healthBtn'); hb.className = 'hbtn ' + (bad ? 'bad' : warn ? 'warn' : 'ok'); const hbH = bad ? `${ICO.x}${bad}` : warn ? `${ICO.alert}${warn}` : `${ICO.check}OK`; if (hb._h !== hbH) { hb._h = hbH; hb.innerHTML = hbH; }
    const ic = { bad: ICO.x, warn: ICO.alert, info: ICO.info, ok: ICO.check };
    const okLine = state.cams.length && !bad && !warn ? `<div class="it ok"><i>${ICO.check}</i><span>Tudo certo: ${state.cams.length} câmera(s) respondendo${state.cams.some((c) => c.state?.recording) ? ', gravando' : ''}.</span></div>` : '';
    const html = `<h3><span>Verificação</span><span>${bad ? bad + ' problema(s)' : warn ? warn + ' aviso(s)' : 'tudo ok'}</span></h3>` + okLine + L.map((x) => `<div class="it ${x.lvl}"><i>${ic[x.lvl]}</i><span>${x.txt}${x.sub ? `<small>${x.sub}</small>` : ''}</span>${x.bt || ''}</div>`).join('');
    if (html !== lastHealthSig) { lastHealthSig = html; $('health').innerHTML = html; }
    const lvl = bad ? 'bad' : warn ? 'warn' : 'ok';
    if (lvl !== drawHealth.lvl) { if (drawHealth.lvl) { hb.classList.remove('pop'); void hb.offsetWidth; hb.classList.add('pop'); } drawHealth.lvl = lvl; }
    // fala cada aviso importante uma vez (volta a falar se ele sumir e reaparecer)
    const keys = new Set();
    for (const x of L) if (x.say) {
      keys.add(x.say[0]);
      if (!spoken.has(x.say[0])) { spoken.add(x.say[0]); if (x.lvl === 'bad') recBeep(); try { const u = new SpeechSynthesisUtterance('Atenção. ' + x.say[1]); u.lang = 'pt-BR'; setTimeout(() => speechSynthesis.speak(u), 600); } catch {} toast(x.txt, x.lvl === 'bad'); }
    }
    for (const k of [...spoken]) if (!keys.has(k)) spoken.delete(k);
  }
  $('healthBtn').onclick = () => { goTab('main'); setTimeout(() => $('health').scrollIntoView({ behavior: 'smooth', block: 'center' }), 50); };
  setInterval(drawHealth, 1000); setTimeout(drawHealth, 300);
  function syncHud() {
    const c = viewCam(), st = c?.state || {};
    $('hFps').textContent = st.fps || '—';
    $('hShut').textContent = $('sShut').textContent;
    $('hIris').textContent = $('sIris').textContent;
    $('hTc').textContent = $('tc').textContent;
    // "Todas": cada câmera com o seu timecode, sem o TC único no meio
    const many = state.target === 'all' && state.cams.length > 1;
    document.querySelector('#hud .tcc').style.display = many ? 'none' : ''; $('tcOne').style.display = many ? 'none' : ''; $('tcAll').style.display = many ? '' : 'none';
    if (many) {
      const html = '<div class="row3 hd"><span>CÂMERA</span><span class="st">REC</span><span>TIMECODE</span></div>' + state.cams.map((x) => { const r = !!x.state?.recording; const cs = x.alarm || x.noCard ? ' · ⚠ cartão' : Array.isArray(x.state?.cards) ? (x.state.cards.length ? ' · ' + (x.state.cards[0].rem != null ? Math.floor(x.state.cards[0].rem / 60) + ' min' : 'ok') : ' · ⚠ sem cartão') : x.state?.media?.slots?.length ? ' · ' + (MEDIA[x.state.media.slots[0]] || 'ok') : ''; return `<div class="row3 ${r ? 'rec' : ''}"><small>${camLbl(x).toUpperCase()}${cs}</small><span class="st">${r ? '● REC ' + (x.recStart ? hms(Math.floor((Date.now() - x.recStart.t) / 1000)) : '') : x.alarm ? '⚠ ' + x.alarm : '■ parada'}</span><span>${x.state?.timecode || '--:--:--:--'}</span></div>`; }).join('');
      if ($('tcAll')._h !== html) { $('tcAll')._h = html; $('tcAll').innerHTML = html; }
    }
    for (const id of ['clipBox', 'statusOne', 'recWho']) $(id).style.display = many ? 'none' : '';
    if (!many && $('t-main').classList.contains('act')) drawStatus(c);
    $('hIso').textContent = $('sIso').textContent; $('hIsoLbl').textContent = $('sIsoLbl').textContent.toUpperCase();
    $('hWb').textContent = $('sWb').textContent;
    $('hTint').textContent = $('vWbT').textContent;
    const rec = state.recording; document.querySelector('#hud .tcc').classList.toggle('rec', !!rec);
    $('hTcLbl').textContent = rec ? '● GRAVANDO' : 'TIMECODE';
  }
  // só redesenha com a tela visível (economiza bateria; os alarmes rodam em outro relógio)
  setInterval(() => { if (!document.hidden) syncHud(); }, 150);
  // Hora do dia, duração do clipe e quem está gravando
  const hms = (sec) => [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60].map((x) => String(x).padStart(2, '0')).join(':');
  const mainSec = $('t-main');
  setInterval(() => {
    if (document.hidden || !mainSec.classList.contains('act')) return; // só a tela Status mostra isso
    const now = new Date(), fr = Math.round(parseFloat(viewCam()?.state?.fps || 24)) || 24;
    $('tod').textContent = [now.getHours(), now.getMinutes(), now.getSeconds(), Math.floor(now.getMilliseconds() / 1000 * fr)].map((x) => String(x).padStart(2, '0')).join(':');
    const c = viewCam(); $('clipDur').textContent = c?.recStart ? hms(Math.floor((Date.now() - c.recStart.t) / 1000)) : '--:--:--';
    const who = $('recWho'), html = state.cams.map((k) => `<span class="${k.state?.recording ? 'on' : ''}">${k.state?.recording ? '● REC' : '■'} ${camLbl(k)}</span>`).join('');
    if (who._h !== html) { who._h = html; who.innerHTML = html; }
  }, 40);
  // Destaque rápido quando um valor da barra muda
  const hudLast = {};
  setInterval(() => { if (document.hidden || document.documentElement.classList.contains('pro')) return; document.querySelectorAll('#hud b').forEach((b) => { if (b.id === 'hTc') return; const v = b.textContent; if (hudLast[b.id] !== undefined && hudLast[b.id] !== v) { b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); } hudLast[b.id] = v; }); }, 160);
  // Efeito de toque nos botões
  document.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height), s = document.createElement('span');
    s.className = 'ripple'; s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
    b.appendChild(s); setTimeout(() => s.remove(), 520);
  }, { passive: true });

  $('logCopy').onclick = async () => {
    const head = state.cams.map((c) => `# ${c.name} | modelo: ${c.model || '?'} | versão app: ${$('ver').textContent} | formato: ${c.diag?.fmt || '?'} | codec: ${c.diag?.codec || '?'} | fmt atual: ${c.inFmt || '?'} | codec atual: ${c.inCodec || '?'}`).join('\n');
    const t = head + '\n' + $('log').textContent; try { await navigator.clipboard.writeText(t); toast('Log copiado'); } catch { const r = document.createRange(); r.selectNodeContents($('log')); getSelection().removeAllRanges(); getSelection().addRange(r); toast('Selecionei o log, copie com Ctrl+C'); } };

  // ---------- Início ----------
  // ---------- Stream Deck: Bitfocus Companion pela ponte ----------
  // A ponte repassa {cam, acao, valor, modo}; aqui vira o mesmo comando dos botões do app.
  // cam: "todas", "selecionada", número na ordem da barra (1, 2…), nome da câmera ou letra da claquete (A, B…).
  function remoteTargets(sel) {
    const v = String(sel ?? 'todas').trim().toLowerCase();
    if (!v || v === 'todas' || v === 'all' || v === '0') return state.cams.slice();
    if (v === 'selecionada' || v === 'sel') return targets();
    const porNome = state.cams.filter((c) => (camIds[c.name] || c.kind === 'Remoto') && idDe(c).toLowerCase() === v.replace(/^c[aâ]m(era)?\s*/, '')); if (porNome.length) return porNome;
    if (/^\d+$/.test(v)) return state.cams[+v - 1] ? [state.cams[+v - 1]] : [];
    return state.cams.filter((c) => c.name.toLowerCase() === v || String(slateOf(c).camera || '').toLowerCase() === v);
  }
  const near = (list, v) => list.reduce((b, x, i) => (Math.abs(x - v) < Math.abs(list[b] - v) ? i : b), 0);
  const stepList = (list, cur, n, fallback) => list[Math.max(0, Math.min(list.length - 1, near(list, cur ?? fallback) + n))];
  const onOff = (v, cur) => (v === 'toggle' || v === 'alternar' || v == null || v === '' ? !cur : v === true || v === 1 || /^(1|on|true|sim|ligar|ligado)$/i.test(String(v)));
  function onCompanion(m) {
    const cams = remoteTargets(m.cam), a = String(m.acao || ''), step = m.modo === 'step' || m.modo === 'passo', num = Number(m.valor);
    const reply = (ok, msg) => { try { atem.ws?.send(JSON.stringify({ type: 'companionResult', id: m.id, ok, msg })); } catch {} if (!ok && msg) log('!', 'Companion: ' + msg); };
    const global = { projeto: 1, selecionar: 1 };
    if (!global[a] && !cams.length) return reply(false, state.cams.length ? `câmera "${m.cam}" não encontrada` : 'nenhuma câmera conectada');
    const run = (c, action, ...args) => { remember1(c, action, args); doOn(c, action, args); if (action === 'record' && args[0]) watchRec(c, Date.now()); };
    const each = (fn) => cams.forEach((c) => { try { fn(c, c.state || {}, slateOf(c)); } catch (e) { log('!', 'Companion: ' + e.message); } });
    const slateChanged = (c) => { saveSlates(); pushSlate(c); if (c === slateCam()) fillSlate(); };
    switch (a) {
      case 'record': each((c, st) => run(c, 'record', onOff(m.valor, !!st.recording))); break;
      case 'fstop': each((c, st) => run(c, 'fstop', step ? stepList(STOPS, st.fstop, num, 2.8) : num)); break;
      case 'autoIris': each((c) => run(c, 'autoIris')); break;
      case 'iso': each((c, st) => run(c, 'iso', step ? stepList(ISOS, st.iso, num, 800) : num)); break;
      case 'gain': each((c, st) => run(c, 'gainDb', step ? stepList(GAINS, st.gainDb, num, 0) : num)); break;
      case 'shutter': each((c, st) => {
        const cur = String(st.shutter || ''), isSpeed = m.tipo === 'velocidade' || (!m.tipo && /^1\//.test(cur));
        if (isSpeed) { const v = step ? stepList(SPEEDS, +(cur.match(/^1\/(\d+)/)?.[1] || 50), num, 50) : num; run(c, 'shutterSpeed', v); }
        else { const v = step ? stepList(ANGLES, +(cur.match(/^([\d.]+)°/)?.[1] || 180), num, 180) : num; run(c, 'shutterAngle', v); }
      }); break;
      case 'wb': each((c, st) => run(c, 'wb', Math.max(2500, Math.min(10000, step ? (+st.wb || 5600) + num : num)), +st.tint || 0)); break;
      case 'tint': each((c, st) => run(c, 'wb', +st.wb || 5600, Math.max(-50, Math.min(50, step ? (+st.tint || 0) + num : num)))); break;
      case 'autoWB': each((c) => run(c, 'autoWB')); break;
      case 'focus': each((c, st) => { const v = Math.max(0, Math.min(1, step ? (st.focus ?? state.focus) + num : num)); run(c, 'focus', v); }); break;
      case 'autoFocus': each((c) => run(c, 'autoFocus')); break;
      case 'zoom': if (step && cams.some((c) => c.state?.zoom === null)) return reply(false, 'a câmera não informou onde o zoom parou'); each((c, st) => { const v = Math.max(0, Math.min(1, step ? (st.zoom ?? 0) + num : num)); run(c, 'zoom', v); }); break;
      case 'colorBars': each((c, st) => { const on = onOff(m.valor, !!st.colorBars); st.colorBars = on; run(c, 'colorBars', on ? 30 : 0); }); break;
      case 'resetColor': each((c) => run(c, 'resetColor')); break;
      case 'preset': {
        const p = presets.find((x) => x.name.toLowerCase() === String(m.valor || '').trim().toLowerCase()) || presets[num - 1];
        if (!p) return reply(false, `preset "${m.valor}" não existe`);
        const keep = state.target; // applyPreset usa a câmera selecionada: aplica uma a uma nas pedidas
        cams.forEach((c) => { state.target = c; applyPreset(p); }); state.target = keep; drawCams(); break;
      }
      case 'scene': each((c, st, sl) => { sl.scene = String(m.valor ?? '').trim() || sl.scene; slateChanged(c); }); break;
      case 'take': each((c, st, sl) => { sl.take = Math.max(1, Math.min(99, step ? (+sl.take || 1) + num : num || 1)); slateChanged(c); }); break;
      case 'goodTake': each((c, st, sl) => { sl.goodTake = onOff(m.valor, !!sl.goodTake); slateChanged(c); }); break;
      case 'markLast': {
        let n = 0; for (const c of cams) { const e = [...recLog].reverse().find((x) => x.camName === c.name); if (e) { e.goodTake = onOff(m.valor, e.goodTake === 'Sim') ? 'Sim' : ''; sendLive(e); n++; } }
        if (!n) return reply(false, 'nenhum REC registrado ainda para essa câmera'); saveLog(); drawLog(); break;
      }
      case 'projeto': setProject(m.valor); break;
      case 'marcar': addMark(cams.filter((c) => c.state?.recording).length ? cams.filter((c) => c.state?.recording) : cams, { color: MK_COLORS.some((c) => c[0] === m.tipo) ? m.tipo : undefined, note: m.valor ? String(m.valor) : '' }); break;
      case 'selecionar': { const t = remoteTargets(m.cam); selectCam(String(m.cam).toLowerCase() === 'todas' || t.length !== 1 ? 'all' : t[0]); break; }
      default: return reply(false, `ação desconhecida: ${a}`);
    }
    if (a === 'record' && cams.length === state.cams.length) setRec(cams.some((c) => c.state?.recording));
    log('·', `Companion: ${a}${m.valor != null && m.valor !== '' ? ' ' + m.valor : ''} → ${cams.length > 1 ? cams.length + ' câmeras' : cams[0]?.name || 'app'}`);
    reply(true); publishSoon(0);
  }
  // Estado que o Companion mostra nos botões (f/, ISO, REC, tally, cena/take…)
  let pubTimer = null;
  function publishSoon(ms = 150) {
    if (pubTimer) return;
    pubTimer = setTimeout(() => { pubTimer = null; publishState(); }, ms);
  }
  function publishState() {
    if (typeof atem === 'undefined' || atem.ws?.readyState !== 1) return;
    const cams = state.cams.map((c, i) => {
      const st = c.state || {}, sl = slateOf(c);
      return {
        n: i + 1, name: c.name, label: camIds[c.name] || c.kind === 'Remoto' ? idDe(c) : sl.camera || '', kind: c.kind, model: c.model || '', rec: !!st.recording, link: c.reconnecting ? 'reconectando' : 'ok',
        fstop: st.fstop ?? null, iso: st.iso ?? null, gainDb: st.gainDb ?? null, shutter: st.shutter ?? '', wb: st.wb ?? null, tint: st.tint ?? null,
        fps: st.fps ?? '', tc: st.timecode || '', focus: st.focus ?? null, zoom: st.zoom ?? null, clip: st.clipName || '',
        scene: sl.scene ?? '', take: sl.take ?? '', good: !!sl.goodTake, tally: tallyOf(c), selected: state.target === c,
      };
    });
    atem.ws.send(JSON.stringify({ type: 'appState', own: state.cams.filter((c) => c.kind !== 'Remoto').length, project: activeProject(), selected: state.target === 'all' ? 'all' : state.cams.indexOf(state.target) + 1, cams, recs: recLog.length }));
  }
  setInterval(publishState, 2000);
  let demoN = 0;
  $('connect').onclick = () => { $('mixWarn').hidden = location.protocol !== 'https:'; $('addBt').disabled = !navigator.bluetooth; $('addDlg').showModal(); };
  $('dlgClose').onclick = () => $('addDlg').close();
  $('addBt').onclick = escolheBt;
  $('addNet').onclick = () => { const h = $('hostIn').value.trim(); if (!h) return; localStorage.setItem('lastHost', h); for (const x of h.split(/[\s,;]+/)) if (x) addCam(new T.RestCam(x, log)); };
  $('hostIn').value = localStorage.getItem('lastHost') || '';
  $('addDemo').onclick = () => addCam(new T.DemoCam(log, ++demoN));
  // ---------- Outras marcas ----------
  $('mkSel').innerHTML = `<optgroup label="Pela rede (Wi-Fi ou cabo)">${Object.entries(T.MARCAS).filter(([, m]) => !m.ble).map(([k, m]) => `<option value="${k}">${m.nome}</option>`).join('')}</optgroup><optgroup label="Por Bluetooth">${Object.entries(T.MARCAS).filter(([, m]) => m.ble).map(([k, m]) => `<option value="${k}">${m.nome}</option>`).join('')}</optgroup>`;
  const mkIps = JSON.parse(localStorage.getItem('marcaIps') || '{}');
  function drawMk() {
    const k = $('mkSel').value, m = T.MARCAS[k]; localStorage.setItem('marcaUlt', k); $('mkIpRow').hidden = !!m.ble; $('mkSenhaRow').hidden = !m.senha;
    $('mkIp').placeholder = `IP da câmera, ex.: ${m.ex || ''}`; $('mkIp').value = mkIps[k] || ''; $('mkDica').textContent = m.dica; $('mkErro').hidden = true; $('mkAdd').disabled = !!m.ble && !navigator.bluetooth;
  }
  if (T.MARCAS[localStorage.getItem('marcaUlt')]) $('mkSel').value = localStorage.getItem('marcaUlt');
  $('mkSel').onchange = drawMk; drawMk();
  $('mkAdd').onclick = async () => {
    const k = $('mkSel').value, m = T.MARCAS[k], host = $('mkIp').value.trim(), erro = (t) => { $('mkErro').textContent = t; $('mkErro').hidden = false; }; $('mkErro').hidden = true;
    if (!m.ble && !host) { erro('Digite o IP da câmera.'); $('mkIp').focus(); return; }
    const cam = T.criarMarca(log, k, { host, acesso: m.senha && $('mkUser').value ? { usuario: $('mkUser').value, senha: $('mkPass').value } : {} });
    if (!m.ble && state.cams.some((c) => c.marca === k && c.host === cam.host)) { erro('Essa câmera já está na lista.'); return; }
    if (!m.ble) { mkIps[k] = host; localStorage.setItem('marcaIps', JSON.stringify(mkIps)); }
    $('mkAdd').disabled = true; $('mkAdd').textContent = 'Conectando…';
    await addCam(cam, { erro: (e) => { if (e.name !== 'NotFoundError') erro('Não conectou: ' + e.message); } });
    $('mkAdd').disabled = false; $('mkAdd').textContent = 'Conectar'; $('mkPass').value = '';
  };
  // Aparelhos que a ponte achou na rede: um toque conecta. A janela fica aberta para conectar vários seguidos.
  window.VMSAchar.liga({
    send: (m) => ponteSend(m), marca: (k) => T.MARCAS[k]?.nome || k,
    usado: (x) => (x.grupo === 'cor' ? window.VMSLuts.temCaixa(x.host) : x.grupo === 'atem' ? !!atem.data?.connected && atem.data.atemIp === x.host : state.cams.some((c) => c.host === x.host && (x.marca === 'blackmagic' ? c.kind === 'Rede' : (x.marcas || [x.marca]).includes(c.marca)))),
    async conecta(x) {
      if (x.grupo === 'cor') return window.VMSLuts.adicionar(x.host);
      if (x.grupo === 'atem') { $('atemIp').value = x.host; ponteSend({ type: 'connect', ip: x.host }); return; }
      const pede = (msg) => { // falta usuário e senha: abre Outras marcas já com a marca e o IP
        mkIps[x.marca] = x.host; $('mkSel').value = x.marca; drawMk(); $('outrasMarcas').open = true; if (!$('addDlg').open) $('addDlg').showModal(); $('mkErro').textContent = msg; $('mkErro').hidden = false; $('mkUser').focus();
      };
      const cam = x.marca === 'blackmagic' ? new T.RestCam(x.host, log) : T.criarMarca(log, x.marca, { host: x.host });
      if (await addCam(cam, { fica: true, erro: (e) => (/senha/.test(e.message) && T.MARCAS[x.marca]?.senha ? pede(`${x.nome}: ${e.message}`) : toast(`${x.nome} não conectou: ${e.message}`, true)) })) toast(`${cam.name} conectada`);
    },
  });
  T.atemBus.ready = () => atem.ws?.readyState === 1 && !!atem.data?.connected;
  T.atemBus.send = (m) => { if (!T.atemBus.ready()) return false; atem.ws.send(JSON.stringify(m)); return true; };
  $('addAtem').onclick = () => {
    const n = +$('atemCamN').value;
    if (state.cams.some((c) => c.kind === 'ATEM' && c.dest === n)) { toast('Essa câmera da ATEM já está na lista'); return; }
    const cam = new T.AtemCam(log, n);
    if (+atem.map[cam.name] !== n) setCamId(cam, n);
    addCam(cam);
    if (!T.atemBus.ready()) toast('Câmera adicionada. Conecte a ponte e a ATEM na aba ATEM.', true);
  };
  function drawAtemAdd() {
    const d = atem.data, on = !!d?.connected, ins = on ? Object.entries(d.inputs || {}) : [];
    const keep = $('atemCamN').value;
    $('atemCamN').innerHTML = (ins.length ? ins : Array.from({ length: 40 }, (_, i) => [String(i + 1), ''])).map(([id, nm]) => `<option value="${id}">Canal ${id}${nm ? ' · ' + nm : ''}</option>`).join('');
    if (keep) $('atemCamN').value = keep;
    $('atemCamN').disabled = $('addAtem').disabled = !on;
    $('atemAddInfo').textContent = on ? `${d.model || 'ATEM'} conectada: escolha o canal da câmera.` : 'Conecte a ponte e a ATEM na aba ATEM para liberar.';
  }
  drawAtemAdd();
  if (!navigator.bluetooth) {
    $('nobt').hidden = false;
    // num navegador do Android (Chrome, Samsung Internet…): deixa claro que isto NÃO é o app e oferece o app de verdade
    if (window.AndroidBLE) $('nobt').textContent = 'O Bluetooth do app Android não carregou. Feche o VMSLink (voltar duas vezes) e abra de novo; se continuar, toque em Copiar log no Setup e me mande.';
    else if (/Android/i.test(navigator.userAgent)) $('nobt').innerHTML = '<b>Você está num navegador, não no app VMSLink para Android.</b> O navegador não tem Bluetooth das câmeras. <a href="https://github.com/vyctoreduardo/cinelink/releases/download/ponte-apk/VMSLink-Android.apk" style="color:inherit;font-weight:700">Baixe e instale o app</a> e abra pelo ícone novo (na versão aparece “· Android”).';
  }
  if (location.hash === '#demo' && !saved.some((e) => e.kind === 'Demo')) addCam(new T.DemoCam(log, ++demoN));
  restoreCams();
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.__inAndroidApp) navigator.serviceWorker.register('sw.js').then((r) => r.update()).catch(() => {});
  // recarrega uma vez quando uma versão nova do app assume

  // ---------- Instalar e modo do aparelho ----------
  let instEvt = null;
  // Android no Chrome (site ou atalho instalado pelo Chrome): oferece o app Android de verdade
  const APK_URL = 'https://github.com/vyctoreduardo/cinelink/releases/download/ponte-apk/VMSLink-Android.apk';
  const ANDROID_WEB = /Android/i.test(navigator.userAgent) && !window.__inAndroidApp && !window.AndroidBLE && !/; wv\)/.test(navigator.userAgent);
  $('apkBtn').onclick = () => { location.href = APK_URL; };
  if (ANDROID_WEB && !sessionStorage.getItem('apkBan')) {
    const b = document.createElement('div');
    b.style.cssText = 'position:fixed;left:10px;right:10px;bottom:calc(10px + env(safe-area-inset-bottom));z-index:9999;background:#111;color:#fff;border:2px solid #2f7dff;border-radius:14px;padding:12px 14px;font:14px/1.35 system-ui,sans-serif;display:flex;gap:10px;align-items:center;box-shadow:0 8px 30px #000a';
    b.innerHTML = '<div style="flex:1"><b>Esta é a versão do Chrome.</b><br>Instale o app Android do VMSLink: não precisa do navegador e usa o Bluetooth do celular.</div><a href="' + APK_URL + '" style="background:#2f7dff;color:#fff;padding:9px 12px;border-radius:10px;font-weight:700;text-decoration:none;white-space:nowrap">Baixar app</a><button aria-label="Fechar" style="background:none;border:0;color:#aaa;font-size:20px;padding:4px">✕</button>';
    b.querySelector('button').onclick = () => { sessionStorage.setItem('apkBan', '1'); b.remove(); };
    setTimeout(() => document.body.appendChild(b), 1500);
  }
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); instEvt = e; drawInst(); });
  addEventListener('appinstalled', () => { instEvt = null; toast('VMSLink instalado. Ele se atualiza sozinho pelo GitHub.'); drawInst(); });
  function drawInst() {
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
    const ios = /iPhone|iPad/.test(navigator.userAgent);
    $('apkBtn').hidden = !ANDROID_WEB;
    $('instBtn').hidden = ANDROID_WEB || standalone || !instEvt;
    $('instInfo').textContent = ANDROID_WEB ? (standalone ? 'Este ícone é a versão do Chrome. ' : 'Você está no Chrome. ') + 'O app Android VMSLink não depende do navegador: Bluetooth nativo, voz, vibração, fica ligado na gravação e funciona sem internet. Baixe, instale e depois pode remover este atalho do Chrome.'
      : standalone ? 'Instalado. Atualiza sozinho a cada abertura (nunca no meio de uma gravação).'
      : instEvt ? 'Instala como app, com ícone, em tela cheia. As atualizações chegam sozinhas, sem reinstalar.'
      : ios ? 'iPhone: Compartilhar → Adicionar à Tela de Início. No iPhone não há Bluetooth no navegador: use como controle remoto.'
      : location.protocol !== 'https:' ? 'Para instalar com Bluetooth, abra https://vyctoreduardo.github.io/cinelink/ no Chrome. Pela ponte (http) dá para usar, mas não instalar.'
      : 'No Chrome: menu ⋮ → Instalar app (ou Adicionar à tela inicial).';
    const dm = localStorage.getItem('devMode') || 'main';
    document.querySelectorAll('#devMode [data-dm]').forEach((b) => b.classList.toggle('sel', b.dataset.dm === dm));
    $('remRow').hidden = dm !== 'remote';
  }
  $('instBtn').onclick = async () => { if (!instEvt) return; instEvt.prompt(); try { await instEvt.userChoice; } catch {} instEvt = null; drawInst(); };
  $('devMode').onclick = (e) => { const b = e.target.closest('[data-dm]'); if (!b) return; localStorage.setItem('devMode', b.dataset.dm); drawInst(); };
  $('remHost').value = localStorage.getItem('remHost') || ''; $('remHost').oninput = () => localStorage.setItem('remHost', $('remHost').value.trim());
  $('remGo').onclick = () => {
    const h = $('remHost').value.trim().replace(/^https?:\/\//, '').replace(/\/.*$/, ''); if (!h) return;
    localStorage.setItem('remHost', h); location.href = 'http://' + (h.includes(':') ? h : h + ':9911') + '/';
  };
  $('termuxCopy').onclick = async () => { try { await navigator.clipboard.writeText($('termuxCmd').textContent); toast('Comando copiado. Cole no Termux.'); } catch { toast('Selecione e copie o comando.', true); } };
  // modo remoto salvo: oferece abrir o aparelho principal ao iniciar (sem câmera aqui)
  setTimeout(() => {
    const h = localStorage.getItem('remHost');
    if (localStorage.getItem('devMode') === 'remote' && h && !location.host.startsWith(h.split(':')[0]) && !state.cams.length) {
      const t = document.createElement('div'); t.className = 'card warn'; t.style.cursor = 'pointer';
      t.innerHTML = `${ICO.remote} Este aparelho está como <b>controle remoto</b>. Toque para abrir as câmeras de <b>${h}</b>.`;
      t.onclick = () => $('remGo').onclick(); document.getElementById('t-main').prepend(t);
    }
  }, 800);
  drawInst();
  // nunca recarrega sozinho com câmera conectada (perderia o Bluetooth no meio do REC): avisa e espera um toque
  if (navigator.serviceWorker?.controller) navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (window.__reloaded) return;
    if (!state.cams.length) { window.__reloaded = true; location.reload(); return; }
    toast('Versão nova do VMSLink baixada. Ela entra quando você recarregar (sem gravar).');
  });
  // ---------- Alertas e atalhos ----------
  const optBox = (id, key) => { const el = $(id); el.checked = localStorage.getItem(key) !== '0'; el.onchange = () => { localStorage.setItem(key, el.checked ? '1' : '0'); drawHealth(); }; return el; };
  optBox('chkMatch', 'chkMatch'); const exitGuard = optBox('exitGuard', 'exitGuard'), kbOn = optBox('kbOn', 'kbOn');
  // fechar a aba no meio do REC derruba o Bluetooth: pede confirmação
  addEventListener('beforeunload', (e) => {
    if (window.__reloaded || !exitGuard.checked || !state.cams.some((c) => c.kind !== 'Remoto')) return;
    e.preventDefault(); e.returnValue = '';
  });
  let spaceArm = 0;
  document.addEventListener('keydown', (e) => {
    if (!kbOn.checked || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const t = e.target; if (t.closest && t.closest('input,textarea,select,[contenteditable],dialog[open]')) return;
    if (document.querySelector('dialog[open]')) return;
    const k = e.key.toLowerCase();
    if (k === ' ') {
      e.preventDefault(); if (!state.cams.length) { toast('Nenhuma câmera conectada.'); return; }
      if (!state.recording) { $('rec').click(); return; }
      if (Date.now() - spaceArm < 2000) { spaceArm = 0; $('rec').click(); } else { spaceArm = Date.now(); toast('Aperte Espaço de novo para PARAR o REC.'); }
    } else if (/^[0-9]$/.test(k)) {
      const n = +k; if (n === 0) selectCam('all'); else if (state.cams[n - 1]) selectCam(state.cams[n - 1]); else return;
      toast(n === 0 ? 'Todas as câmeras' : camLbl(state.cams[n - 1]));
    } else if (k === 'm') $('muteBtn').click();
    else if (k === 's') goTab('main');
    else if (k === 'f') addMark();
    else if (k === 'b') {
      const cams = targets(); let n = 0;
      for (const c of cams) { const ev = [...recLog].reverse().find((x) => x.camName === c.name); if (ev) { ev.goodTake = ev.goodTake === 'Sim' ? '' : 'Sim'; sendLive(ev); n++; toast(`${camLbl(c)}: take ${ev.take || ''} ${ev.goodTake ? 'marcado como BOM ★' : 'desmarcado'}`); } }
      if (n) { saveLog(); drawLog(); } else toast('Nenhum REC registrado ainda para marcar.');
    }
  });
  // ---------- Marcações ao vivo para o DaVinci Resolve ----------
  // Cada toque em "Marcar" guarda o timecode da câmera naquele instante (estimado entre as atualizações do Bluetooth).
  // Exporta como script do Resolve (marcador no quadro certo de cada clipe), EDL de marcadores ou CSV.
  // Com a ponte ligada, cada marcação vai na hora para a ponte (o script do Resolve lê de lá em tempo real).
  const MK_COLORS = [['Blue', 'Azul', '#3d7bff'], ['Red', 'Vermelho', '#ff3b47'], ['Green', 'Verde', '#37c871'], ['Yellow', 'Amarelo', '#f5d33d'], ['Purple', 'Roxo', '#a26bff'], ['Cyan', 'Ciano', '#2ec9e6']];
  let marks = (() => { try { return JSON.parse(localStorage.getItem('recMarks') || '[]'); } catch { return []; } })();
  let mkColor = localStorage.getItem('mkColor') || 'Blue';
  const saveMarks = () => { marks = marks.slice(-1000); localStorage.setItem('recMarks', JSON.stringify(marks)); drawMarks(); };
  const tcParse = (tc, fps) => { const m = /^(\d+)[:;.](\d+)[:;.](\d+)[:;.](\d+)$/.exec(String(tc || '').trim()); return m ? ((+m[1] * 60 + +m[2]) * 60 + +m[3]) * fps + +m[4] : null; };
  const tcFmt = (f, fps) => [Math.floor(f / (3600 * fps)) % 24, Math.floor(f / (60 * fps)) % 60, Math.floor(f / fps) % 60, f % fps].map((x) => String(x).padStart(2, '0')).join(':');
  function tcNow(c) {
    const st = c.state || {}, fps = Math.round(parseFloat(st.fps || 24)) || 24, f = tcParse(st.timecode, fps);
    if (f == null) return { tc: st.timecode || '', fps };
    // a câmera manda o TC de tempos em tempos: soma o tempo desde a última mudança (até 2 s)
    const dt = st.recording && c.tcSeen?.v === st.timecode ? Math.min(2000, Date.now() - c.tcSeen.t) : 0;
    return { tc: tcFmt(f + Math.floor(dt / 1000 * fps), fps), fps };
  }
  const camIdOf = (c) => { const id = String(slateOf(c).camera || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); return id || (nomeDela(c) || camLbl(c)).replace(/^C[AÂ]M\s*/i, '').replace(/[^A-Z0-9]/gi, '').toUpperCase(); }; // o prefixo do arquivo segue a câmera, não o nome do app
  function addMark(cams, opt = {}) {
    if (!cams) { const rec = state.cams.filter((c) => c.state?.recording); cams = state.target === 'all' ? (rec.length ? rec : state.cams) : [state.target]; }
    cams = [...new Set(cams)].filter(Boolean);
    if (!cams.length) { toast('Conecte uma câmera para marcar.', true); return []; }
    const now = new Date(), n0 = new Set(marks.filter((m) => m.date === isoDate(now)).map((m) => m.at)).size, out = [];
    cams.forEach((c, i) => {
      const { tc, fps } = tcNow(c), sl = slateOf(c), id = camIdOf(c);
      const m = { id: `${now.getTime()}-${i}-${Math.random().toString(36).slice(2, 6)}`, at: now.getTime(), date: isoDate(now), time: hhmmss(now), cam: camLbl(c), camId: id, prefix: id ? id + String(sl.reel ?? 1).padStart(3, '0') : '', tc, fps, rec: c.curAtt?.n || 0, recording: !!c.state?.recording, color: opt.color || mkColor, name: opt.name || `Marcação ${n0 + 1}`, note: opt.note || '', project: activeProject(), part: activePart() };
      marks.push(m); out.push(m); bridgeSend({ type: 'mark', m });
    });
    saveMarks();
    navigator.vibrate?.(40); const b = $('mkBtn'); if (b) { b.classList.remove('pop'); void b.offsetWidth; b.classList.add('pop'); }
    if (!opt.quiet) toast(`⚑ ${out[0].name} · ${out.map((m) => `${m.cam} ${m.tc}`).join(' · ')}`);
    log('⚑', `marcação: ${out.map((m) => `${m.cam} ${m.tc}`).join(', ')}`);
    return out;
  }
  window.__addMark = () => addMark();
  function onMarkMsg(d) {
    if (d.type === 'mark' && d.m?.id && !marks.some((x) => x.id === d.m.id)) { marks.push(d.m); marks.sort((a, b) => a.at - b.at); saveMarks(); }
    else if (d.type === 'markUpd' && d.m?.id) { const i = marks.findIndex((x) => x.id === d.m.id); if (i >= 0) { marks[i] = { ...marks[i], ...d.m }; saveMarks(); } }
    else if (d.type === 'markDel') { const ids = new Set(d.ids || [d.id]); const n = marks.length; marks = marks.filter((x) => !ids.has(x.id)); if (marks.length !== n) saveMarks(); }
    else if (d.type === 'marks' && Array.isArray(d.list)) { let ch = false; for (const m of d.list) if (m?.id && !marks.some((x) => x.id === m.id)) { marks.push(m); ch = true; } if (ch) { marks.sort((a, b) => a.at - b.at); saveMarks(); } for (const m of marks) if (!d.list.some((x) => x.id === m.id)) bridgeSend({ type: 'mark', m }); }
  }
  const escH = (x) => String(x ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function drawMarks() {
    const list = $('mkList'); if (!list) return;
    const today = isoDate(new Date()), td = marks.filter((m) => m.date === today);
    $('mkCount').textContent = marks.length ? `· ${td.length} hoje${marks.length > td.length ? ` · ${marks.length} no total` : ''}` : '';
    const col = (k) => (MK_COLORS.find((c) => c[0] === k) || MK_COLORS[0])[2];
    const html = marks.length ? marks.slice().reverse().slice(0, 60).map((m) => `<div class="mk" data-id="${escH(m.id)}"><i style="background:${col(m.color)}"></i><b>${escH(m.cam)} · ${escH(m.tc || '--:--:--:--')}</b><button class="x" title="Apagar">✕</button><small>${escH(m.name)} · ${m.date === today ? '' : escH(m.date.split('-').reverse().join('/')) + ' '}${escH(m.time)}${m.rec ? ' · REC ' + m.rec : ''}${m.recording ? '' : ' · fora do REC'}</small><input class="txt" maxlength="120" placeholder="Observação (vai para o marcador)" value="${escH(m.note)}"></div>`).join('') : '<p class="hint">Nenhuma marcação ainda. Durante o REC, toque em <b>Marcar</b> na pílula do timecode, embaixo.</p>';
    if (list._h !== html) { list._h = html; list.innerHTML = html; }
    $('mkCols').innerHTML = MK_COLORS.map(([k, n, h]) => `<button data-c="${k}" title="${n}" aria-label="${n}" class="${k === mkColor ? 'sel' : ''}" style="background:${h}"></button>`).join('');
  }
  if ($('mkList')) {
    $('mkCols').onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; mkColor = b.dataset.c; localStorage.setItem('mkColor', mkColor); drawMarks(); };
    $('mkList').addEventListener('click', (e) => { const x = e.target.closest('.x'); if (!x) return; const id = x.closest('.mk').dataset.id; marks = marks.filter((m) => m.id !== id); saveMarks(); bridgeSend({ type: 'markDel', id }); });
    $('mkList').addEventListener('change', (e) => { const inp = e.target.closest('input'); if (!inp) return; const m = marks.find((x) => x.id === inp.closest('.mk').dataset.id); if (!m) return; m.note = inp.value.trim(); localStorage.setItem('recMarks', JSON.stringify(marks)); bridgeSend({ type: 'markUpd', m: { id: m.id, note: m.note } }); });
    const mkSel = () => { const d = $('mkDay').value; return d === 'all' ? marks : marks.filter((m) => m.date === (d || isoDate(new Date()))); };
    const save = (name, txt, type) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
    const stamp = () => ($('mkDay').value === 'all' ? 'todas' : $('mkDay').value || isoDate(new Date()));
    const needSome = () => { const l = mkSel(); if (!l.length) toast('Nenhuma marcação nesse dia.', true); return l; };
    $('mkPy').onclick = async () => {
      const l = needSome(); if (!l.length) return;
      try {
        const tpl = await (await fetch('davinci/VMSLink-Marcacoes.py', { cache: 'no-store' })).text();
        let py = tpl.replace('__MARCAS__', JSON.stringify(l).replace(/"""/g, '\\"\\"\\"'));
        const br = atem.ws?.readyState === 1 && atem.ws.url ? new URL(atem.ws.url).host : '';
        if (br && !/^localhost|^127\./.test(br)) py = py.replace('"http://localhost:9911"', `"http://${br}"`);
        save('VMSLink-Marcacoes.py', py, 'text/x-python');
        toast(`Script do DaVinci baixado com ${l.length} marcação(ões).`);
      } catch (e) { toast('Não consegui montar o script: ' + e.message, true); }
    };
    $('mkEdl').onclick = () => {
      const l = needSome(); if (!l.length) return;
      const fps = Math.round(l[0].fps || 24) || 24;
      const col = (k) => 'ResolveColor' + (k || 'Blue');
      const rows = l.map((m, i) => { const f = tcParse(m.tc, fps); if (f == null) return ''; const a = tcFmt(f, fps), b = tcFmt(f + 1, fps); return `${String(i + 1).padStart(3, '0')}  001      V     C        ${a} ${b} ${a} ${b}  \r\n |C:${col(m.color)} |M:${(m.cam + ' ' + m.name).replace(/\|/g, '/')} |D:1\r\n${m.note ? '* ' + m.note.replace(/[\r\n]/g, ' ') + '\r\n' : ''}`; }).filter(Boolean);
      save(`VMSLink-marcacoes-${stamp()}.edl`, `TITLE: VMSLink Marcacoes ${stamp()}\r\nFCM: NON-DROP FRAME\r\n\r\n` + rows.join('\r\n'), 'text/plain');
    };
    $('mkCsv').onclick = () => {
      const l = needSome(); if (!l.length) return;
      const q = (v) => { const t = String(v ?? ''); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
      const H = [['date', 'Data'], ['time', 'Hora'], ['cam', 'Câmera'], ['camId', 'Câmera ID'], ['prefix', 'Prefixo do arquivo'], ['tc', 'Timecode'], ['fps', 'FPS'], ['rec', 'REC'], ['name', 'Nome'], ['color', 'Cor'], ['note', 'Observação'], ['project', 'Projeto'], ['part', 'Participante'], ['id', 'ID']];
      save(`VMSLink-marcacoes-${stamp()}.csv`, '\ufeff' + [H.map((h) => h[1]).join(';'), ...l.map((m) => H.map(([k]) => q(m[k])).join(';'))].join('\r\n'), 'text/csv;charset=utf-8');
    };
    $('mkClear').onclick = () => { const l = mkSel(); if (!l.length || !confirm(`Apagar ${l.length} marcação(ões)?`)) return; const ids = new Set(l.map((m) => m.id)); marks = marks.filter((m) => !ids.has(m.id)); saveMarks(); bridgeSend({ type: 'markDel', ids: [...ids] }); };
    const drawDays = () => { const days = [...new Set(marks.map((m) => m.date))].sort().reverse(), cur = $('mkDay').value; $('mkDay').innerHTML = `<option value="">Hoje</option>` + days.filter((d) => d !== isoDate(new Date())).map((d) => `<option value="${d}">${d.split('-').reverse().join('/')}</option>`).join('') + '<option value="all">Todos os dias</option>'; $('mkDay').value = [...$('mkDay').options].some((o) => o.value === cur) ? cur : ''; };
    $('mkDay').onfocus = drawDays; drawDays();
    // Marcar: o timecode é pego NO TOQUE; depois escolhe o tipo (3 prontos + escrever). Sem escolher em 5 s, fica "Marcação".
    const MK_TYPES = [['Destaque', 'Green', ICO.star], ['Problema', 'Red', ICO.alert], ['Corte', 'Blue', ICO.cut]];
    const pop = document.createElement('div'); pop.id = 'mkPop'; pop.hidden = true;
    pop.innerHTML = MK_TYPES.map(([n, c, ic], i) => `<button data-i="${i}" style="--mc:${(MK_COLORS.find((x) => x[0] === c) || MK_COLORS[0])[2]}"><span>${ic}</span>${n}</button>`).join('') + '<button data-w style="--mc:#a26bff"><span>' + ICO.pen + '</span>Escrever</button><form id="mkForm" hidden><input id="mkTxt" class="txt" maxlength="80" placeholder="O que aconteceu?" autocomplete="off"><button class="pri">OK</button></form><small id="mkPopTc"></small>';
    $('dock').prepend(pop);
    let cur = null, popT = 0;
    const closePop = () => { pop.hidden = true; $('mkForm').hidden = true; cur = null; clearTimeout(popT); };
    const setCur = (patch) => { if (!cur) return; for (const m of marks) if (cur.includes(m.id)) { Object.assign(m, patch); bridgeSend({ type: 'markUpd', m: { id: m.id, ...patch } }); } saveMarks(); };
    const armClose = (ms) => { clearTimeout(popT); popT = setTimeout(closePop, ms); };
    pop.addEventListener('click', (e) => {
      e.stopPropagation(); const b = e.target.closest('button'); if (!b || b.closest('form')) return;
      if (b.dataset.w !== undefined) { clearTimeout(popT); $('mkForm').hidden = false; $('mkTxt').value = ''; $('mkTxt').focus(); return; }
      const [n, c] = MK_TYPES[+b.dataset.i]; setCur({ name: n, color: c }); navigator.vibrate?.(30); toast(`⚑ ${n} · ${$('mkPopTc').textContent}`); closePop();
    });
    $('mkForm').onsubmit = (e) => { e.preventDefault(); const t = $('mkTxt').value.trim(); if (t) { setCur({ name: t, color: 'Purple', note: t }); toast(`⚑ ${t} · ${$('mkPopTc').textContent}`); } closePop(); };
    $('mkTxt').addEventListener('blur', () => armClose(6000));
    document.addEventListener('pointerdown', (e) => { if (!pop.hidden && !e.target.closest('#mkPop,#mkBtn')) closePop(); });
    $('mkBtn').onclick = (e) => {
      e.stopPropagation(); const out = addMark(undefined, { quiet: true }); if (!out.length) return;
      cur = out.map((m) => m.id); $('mkPopTc').textContent = out.map((m) => `${m.cam} ${m.tc}`).join(' · ');
      pop.hidden = false; $('mkForm').hidden = true; armClose(5000);
    };
    drawMarks();
  }
  // ---------- Resumo do dia (por câmera) ----------
  const secOf = (d) => { const m = /^(\d+):(\d+):(\d+)$/.exec(d || ''); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0; };
  const hm = (s) => s >= 3600 ? `${Math.floor(s / 3600)} h ${String(Math.floor(s / 60) % 60).padStart(2, '0')} min` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')} s`;
  function daySummary() {
    const today = new Date().toLocaleDateString('pt-BR'), rows = recLog.filter((e) => e.date === today);
    const by = new Map();
    const nice = (k) => (/^[A-Za-z][^:]*:/.test(k) ? camLbl({ name: k }) : /^([A-Za-z]\d{0,2}|\d{1,2})$/.test(k) ? 'CAM ' + k.toUpperCase() : k);
    for (const e of rows) { const k = nice(e.camLabel || e.camName || '?'); const o = by.get(k) || { n: 0, s: 0, good: 0, fail: 0 }; o.n++; o.s += secOf(e.duration); if (e.goodTake === 'Sim') o.good++; by.set(k, o); }
    for (const a of atts) if (a.status !== 'OK' && a.status !== 'GRAVANDO') { const o = by.get(nice(a.cam)) || { n: 0, s: 0, good: 0, fail: 0 }; o.fail++; by.set(nice(a.cam), o); }
    return { rows, by: [...by.entries()].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR', { numeric: true })) };
  }
  let daySig = '';
  const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;
  function drawDaySum() {
    const { rows, by } = daySummary();
    const tot = by.reduce((a, [, o]) => ({ n: a.n + o.n, s: a.s + o.s, good: a.good + o.good, fail: a.fail + o.fail }), { n: 0, s: 0, good: 0, fail: 0 });
    const html = !by.length ? '' : `<div class="ds tot"><b>Hoje: ${pl(tot.n, 'take', 'takes')}</b><small>${hm(tot.s)} gravados${tot.good ? ` · ${pl(tot.good, 'bom', 'bons')} ★` : ''}${tot.fail ? ` · <span style="color:var(--rec)">${pl(tot.fail, 'falha', 'falhas')}</span>` : ''}</small></div>` +
      by.map(([k, o], i) => `<div class="ds" style="animation-delay:${(i + 1) * 45}ms"><b>${k.replace(/</g, '&lt;')}</b><small>${pl(o.n, 'take', 'takes')} · ${hm(o.s)}${o.good ? `<br>${pl(o.good, 'bom', 'bons')} ★` : ''}${o.fail ? `<br><span style="color:var(--rec)">${pl(o.fail, 'falha', 'falhas')}</span>` : ''}</small></div>`).join('') +
      `<button class="cp" id="daySumCopy">${ICO.copy} Copiar resumo do dia</button>`;
    if (html === daySig) return; daySig = html; $('daySum').innerHTML = html;
    if (!html) return;
    $('daySumCopy').onclick = async () => {
      const p = activeProject(), lines = [`*Resumo do dia ${new Date().toLocaleDateString('pt-BR')}*${p ? ' · ' + p : ''}`, `${pl(tot.n, 'take', 'takes')}, ${hm(tot.s)} gravados${tot.good ? `, ${pl(tot.good, 'bom', 'bons')}` : ''}${tot.fail ? `, ${pl(tot.fail, 'falha', 'falhas')}` : ''}`, ...by.map(([k, o]) => `• ${k}: ${pl(o.n, 'take', 'takes')}, ${hm(o.s)}${o.good ? `, ${pl(o.good, 'bom', 'bons')}` : ''}${o.fail ? `, ${pl(o.fail, 'falha', 'falhas')}` : ''}`)];
      const first = rows[0], last = rows[rows.length - 1]; if (first) lines.push(`Primeiro REC ${first.start}, último ${last.end}`);
      try { await navigator.clipboard.writeText(lines.join('\n')); toast('Resumo copiado. Cole no WhatsApp ou e-mail.'); } catch { toast('Não consegui copiar.', true); }
    };
  }
  setInterval(drawDaySum, 2000); setTimeout(drawDaySum, 500);
  const stickH = () => { const h = $('camBar') ? document.querySelector('header').offsetHeight : 0; document.documentElement.style.setProperty('--hdrH', h + 'px'); document.documentElement.style.setProperty('--camH', ($('camBar').offsetHeight || 0) + 'px'); };
  addEventListener('resize', stickH); new MutationObserver(stickH).observe($('camBar'), { childList: true }); setTimeout(stickH, 200); stickH();
  // app Android nativo ou navegador
  if (window.__inAndroidApp || window.AndroidBLE || /; wv\)/.test(navigator.userAgent)) document.querySelectorAll('img[src="icon.svg"]').forEach((i) => { i.src = window.__logo || 'icon-preto.svg'; }); // logo preto no app do celular, azul no navegador
  if (window.__inAndroidApp || window.AndroidBLE) { document.documentElement.classList.add('native'); $('ver').textContent += ' · Android'; const ic = $('instBtn')?.closest('.card'); if (ic) ic.hidden = true; }
  // procura versão nova a cada 30 min com o app aberto
  setInterval(() => navigator.serviceWorker?.getRegistration().then((r) => r && r.update()).catch(() => {}), 1800000);
})();
