// Tela da placa, aberta no Mac. A lógica da câmera roda aqui (transports.js, a mesma do VMSLink);
// a placa só empresta o Bluetooth e o Wi-Fi. O ble-android.js entra sem mudança: aqui, quem faz o papel do "Android" é a placa.
(function () {
  const $ = (id) => document.getElementById(id), espera = {}; let ws = null, seq = 0, parou = false, salvas = [], cam = null, ocupada = false, ultima = sessionStorage.getItem('camera'), negado = false;
  const reg = []; // conversa com a câmera, para o diagnóstico
  const CHAVE = 'vmslink-chave'; { const k = new URLSearchParams(location.hash.slice(1)).get('chave'); if (k) { localStorage.setItem(CHAVE, k); history.replaceState(null, '', location.pathname + location.search); } }
  const pede = (fn, ...a) => new Promise((ok, no) => { if (ws?.readyState !== 1) return no(new Error('a placa não está ligada ao Mac')); const id = ++seq; espera[id] = { ok, no }; ws.send(JSON.stringify({ id, fn, a })); });
  const ble = (fn) => (id, ...a) => pede(fn, ...a).then((v) => window.__bleCb(id, true, v), (e) => window.__bleCb(id, false, e.message));
  const erro = (el, e) => { el.textContent = e ? 'Não deu certo: ' + e.message : ''; el.hidden = !e; };
  window.AndroidBLE = { ...Object.fromEntries(['connect', 'hasSvc', 'hasChr', 'read', 'write', 'notify'].map((f) => [f, ble(f)])), known: () => JSON.stringify(salvas),
    scan: () => pede('scan').catch((e) => { document.getElementById('__bx')?.click(); setTimeout(() => erro($('cErro'), e), 50); }), stopScan: () => pede('stopScan').catch(() => {}), disconnect: (d) => pede('disconnect', d).catch(() => {}) };

  // ---- ligação com a placa ----
  function liga() {
    ws = new WebSocket(`ws://${location.host}/mac`);
    const pode = async (via) => { $('ptLig').className = 'pt on'; $('lig').textContent = via === 'cabo' ? 'Ligada ao Mac pelo USB' : 'Ligada ao Mac pela rede'; trava(false); info(); $('rd').hidden = via !== 'cabo'; if (via === 'cabo') rede(); await conhecidas(); if (ultima) conecta((await navigator.bluetooth.getDevices()).find((d) => d.id === ultima)); };
    ws.onclose = () => { for (const k in espera) { espera[k].no(new Error('a placa se desligou do Mac')); delete espera[k]; } for (const d of ['cod', 'sen']) $(d).close(); if (cam) solta(false); trava(true); $('ptLig').className = 'pt off'; $('lig').textContent = negado ? 'Este Mac não está liberado' : parou ? 'Aberta em outra janela' : 'Procurando a placa'; if (!parou) setTimeout(liga, 2000); };
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.id) { const e = espera[m.id]; delete espera[m.id]; if (e) m.ok ? e.ok(m.v) : e.no(new Error(m.v)); return; }
      if (['scan', 'val', 'disc'].includes(m.ev)) window.__bleEvt(m.ev, ...m.a);
      if (m.ev === 'pode') pode(m.via);
      if (m.ev === 'chave') { if (!location.search) { parou = true; return location.replace('/app/'); } } // pela rede, abre direto o VMSLink completo; os ajustes ficam em /?placa
      if (m.ev === 'chave') ws.send(JSON.stringify({ chave: localStorage.getItem(CHAVE) || '' }));
      if (m.ev === 'negado') { parou = negado = true; erro($('gErro'), new Error('ligue a placa neste Mac pelo USB, abra http://10.55.0.1 e toque em Liberar pela rede.')); }
      if (m.ev === 'outra') parou = true;
      if (m.ev === 'codigo') { $('codP').textContent = `Digite os 6 números que aparecem na tela da ${nome(m.nome).replace(/^(?!Câmera )/, 'câmera ')}.`; $('codV').value = ''; if (!$('cod').open) $('cod').showModal(); }
      if (m.ev === 'codigoFim') $('cod').close();
    };
  }
  const trava = (v) => { for (const b of document.querySelectorAll('main button')) b.disabled = v; };
  for (const d of document.querySelectorAll('dialog')) d.querySelector('[data-x]').onclick = () => d.close();
  $('cod').addEventListener('submit', () => { $('cod').returnValue = $('codV').value; });
  $('cod').addEventListener('close', () => { pede('codigo', $('cod').returnValue).catch(() => {}); $('cod').returnValue = ''; });
  const confirma = (t, p, s) => new Promise((ok) => { $('cfmT').textContent = t; $('cfmP').textContent = p; $('cfmS').textContent = s; const d = $('cfm'); d.returnValue = ''; d.onsubmit = () => { d.returnValue = 'sim'; }; d.onclose = () => ok(d.returnValue === 'sim'); $('cfmS').value = 'sim'; d.showModal(); });

  // ---- placa e Wi-Fi ----
  // A placa leva uns 20 segundos para voltar ao Wi-Fi depois de ligar: a tela acompanha sem ninguém tocar em nada
  let prox; async function info() {
    clearTimeout(prox); let w = null;
    try {
      const i = await pede('info'); w = i.wifi; $('info').textContent = `Orange Pi, versão ${i.versao}` + (i.temp ? `, ${i.temp} °C` : '');
      if (!$('wBusca').disabled) $('wSt').textContent = w.rede ? `${w.rede}, endereço ${w.ip || 'ainda não recebido'}` : w.entrando ? `Entrando em ${w.entrando}…` : w.tem ? 'Nenhuma rede' : 'Wi-Fi da placa não encontrado'; $('wSai').hidden = !w.rede; rede();
    } catch (e) { /* a ligação caiu: a tela já avisa */ }
    clearTimeout(prox); if (ws?.readyState === 1) prox = setTimeout(info, w?.ip ? 15000 : 3000);
  }
  const SV = { wifi: '<path d="M5 12.5a10 10 0 0114 0M8.5 16a5 5 0 017 0M12 19.5h.01"/>', cam: '<path d="M15 10l5-3v10l-5-3"/><rect x="3" y="6" width="12" height="12" rx="3"/>' };
  function item(icone, titulo, sub, fn) {
    const b = document.createElement('button'); b.className = 'it'; b.innerHTML = `<svg width="22" height="22" viewBox="0 0 24 24">${SV[icone]}</svg><span><b></b><small></small></span>`;
    b.querySelector('b').textContent = titulo; b.querySelector('small').textContent = sub; b.onclick = fn; return b;
  }
  async function redes() {
    const b = $('wBusca'); b.disabled = true; b.textContent = 'Procurando…'; erro($('wErro'));
    try {
      const l = await pede('wifiLista'), el = $('wLs'); el.innerHTML = l.length ? '' : '<div class="vaz">Nenhuma rede por perto.</div>';
      for (const r of l) { const f = r.sinal > 66 ? 'Sinal forte' : r.sinal > 33 ? 'Sinal médio' : 'Sinal fraco', i = item('wifi', r.ssid, r.uso ? 'Conectada' : r.corp ? 'Rede com usuário e senha: ainda não funciona aqui' : [f, r.salva ? 'já usada' : r.senha ? 'com senha' : 'aberta'].join(', '), () => entra(r)); i.classList.toggle('on', r.uso); i.disabled = r.corp || r.uso; el.append(i); }
    } catch (e) { erro($('wErro'), e); } b.disabled = false; b.textContent = 'Procurar redes'; info();
  }
  async function entra(r, pedirSenha = r.senha && !r.salva) {
    let senha = '';
    if (pedirSenha) { const d = $('sen'); $('senT').textContent = r.ssid; $('senV').value = ''; d.returnValue = ''; senha = await new Promise((ok) => { d.onsubmit = () => { d.returnValue = 'sim'; }; d.onclose = () => ok(d.returnValue === 'sim' ? $('senV').value : ''); d.querySelector('.pri').value = 'sim'; d.showModal(); }); $('senV').value = ''; if (!senha) return; }
    erro($('wErro')); $('wSt').textContent = `Entrando em ${r.ssid}…`; for (const b of $('wLs').children) b.disabled = true; $('wBusca').disabled = true;
    try { await pede('wifiConecta', r.ssid, senha); await redes(); } catch (e) { await redes(); erro($('wErro'), e); if (r.salva && !senha && r.senha) entra(r, true); }
  }
  $('abre').onclick = () => { location.href = '/app/'; };
  $('wBusca').onclick = redes; $('wSai').onclick = async () => { try { await pede('wifiDesliga'); await redes(); } catch (e) { erro($('wErro'), e); } };

  // ---- controle pela rede (só aparece pelo cabo) ----
  let pintado = ''; function pintaRede(r) {
    const igual = JSON.stringify(r); if (igual === pintado) return; pintado = igual;
    const end = (h) => `http://${h}/app/#chave=${r.chave}`; $('rdT').textContent = r.on ? 'Controle pela rede liberado' : 'Controlar sem o cabo USB';
    $('rdP').textContent = r.on ? 'Abra uma vez neste Mac e salve nos favoritos. Depois pode tirar o USB e deixar a placa na câmera, ligada numa fonte.' : 'Libere este Mac para comandar a placa pelo Wi-Fi ou pelo cabo de rede. Sem a liberação, ninguém na rede comanda.';
    $('rdMuda').textContent = r.on ? 'Bloquear' : 'Liberar pela rede'; $('rdMuda').className = r.on ? '' : 'pri'; $('rdAbre').hidden = !r.on || !r.ips.length;
    $('rdIp').textContent = !r.on ? '' : r.ips.length ? `Endereço da placa: ${r.nome}. Se não abrir, use ` : 'Falta conectar a placa ao Wi-Fi ou ao cabo de rede.';
    if (r.on) r.ips.forEach((ip, i) => { const a = document.createElement('a'); a.href = end(ip); a.target = '_blank'; a.textContent = ip; $('rdIp').append(i ? ' ou ' : '', a); });
    $('rdAbre').onclick = () => window.open(end(r.nome), '_blank'); $('rdMuda').onclick = async () => { try { pintaRede(await pede('redeMuda', !r.on)); } catch (e) { erro($('gErro'), e); } };
  }
  const rede = () => { if (!$('rd').hidden) pede('rede').then(pintaRede, () => {}); };

  // ---- câmera ----
  async function conhecidas() {
    try { salvas = await pede('conhecidas'); erro($('cErro')); } catch (e) { salvas = []; erro($('cErro'), e); }
    const el = $('cLs'); el.innerHTML = '';
    for (const d of salvas) {
      const l = document.createElement('div'); l.style.cssText = 'display:flex;gap:8px;align-items:center'; const x = document.createElement('button'); x.textContent = 'Esquecer';
      x.onclick = async () => { if (await confirma('Esquecer esta câmera?', `Para usar ${nome(d.name)} de novo, vai ser preciso digitar um código novo.`, 'Esquecer')) { await pede('esquece', d.id).catch((e) => erro($('cErro'), e)); conhecidas(); } };
      l.append(item('cam', nome(d.name), 'Já usada nesta placa. Toque para conectar.', async () => conecta((await navigator.bluetooth.getDevices()).find((y) => y.id === d.id))), x); el.append(l);
    }
  }
  const nome = (n) => { const l = String(n).match(/^([A-Z]\d{0,2}):/); return l ? 'Câmera ' + l[1] : String(n); };
  const AJ = {
    iso: { t: 'ISO', v: [100, 125, 160, 200, 250, 320, 400, 500, 640, 800, 1000, 1250, 1600, 2000, 2500, 3200, 4000, 5000, 6400, 8000, 10000, 12800, 16000, 20000, 25600], m: (x) => x, faz: (x) => cam.do('iso', x) },
    gainDb: { t: 'Ganho', v: Array.from({ length: 25 }, (_, i) => i * 2 - 12), m: (x) => (x > 0 ? '+' : '') + x + ' dB', faz: (x) => cam.do('gainDb', x), se: 0 },
    wb: { t: 'Balanço', v: Array.from({ length: 151 }, (_, i) => 2500 + i * 50), m: (x) => x + ' K', faz: (x) => cam.do('wb', x, est.tint || 0) },
  }; let est = {}, modo = null; // ISO ou ganho em dB: segue o que a câmera informa, até a pessoa escolher
  const emDb = () => (modo ? modo === 'gainDb' : est.gainDb != null && (est.iso == null || /broadcast|studio/i.test(cam?.model || '')));
  for (const [k, a] of Object.entries(AJ)) {
    const d = document.createElement('div'), b = (s, p) => { const x = document.createElement('button'); x.setAttribute('aria-label', `${p} ${a.t}`); x.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24"><path d="${s}"/></svg>`; return x; }, me = b('M5 12h14', 'Diminuir'), ma = b('M12 5v14M5 12h14', 'Aumentar');
    d.innerHTML = `<span>${a.t}<b id="v-${k}">--</b></span>`; d.dataset.k = k; d.prepend(me); d.append(ma); $('aj').append(d);
    const vai = (s) => { const de = est[k] ?? a.se; if (de == null) return; const n = est[k] == null ? de : s > 0 ? a.v.find((x) => x > de) : a.v.findLast((x) => x < de); if (n != null) { est[k] = n; pinta(); a.faz(n); } }; me.onclick = () => vai(-1); ma.onclick = () => vai(1);
  }
  $('troca').onclick = () => { modo = emDb() ? 'iso' : 'gainDb'; pinta(); };
  function pinta() {
    const db = emDb(); for (const d of $('aj').children) d.hidden = d.dataset.k === (db ? 'iso' : 'gainDb'); $('troca').textContent = db ? 'A câmera usa ISO? Trocar' : 'A câmera usa ganho em dB? Trocar';
    for (const k in AJ) $('v-' + k).textContent = est[k] == null ? '--' : AJ[k].m(est[k]);
    $('tcv').textContent = est.timecode || '--:--:--:--'; $('tc').classList.toggle('rec', !!est.recording); $('tcSt').textContent = est.link === 'reconectando' ? 'Reconectando…' : est.recording ? 'Gravando' : 'Parada';
    $('rec').textContent = est.recording ? 'Parar' : 'Gravar'; $('bat').textContent = est.battery?.pct ? `Bateria ${est.battery.pct}%` : '';
  }
  function solta(esquecer = true) { if (esquecer) { ultima = null; sessionStorage.removeItem('camera'); } const c = cam; cam = null; est = {}; modo = null; if (c && !c.closed) c.close(); $('cam').hidden = $('cSai').hidden = true; $('cVaz').hidden = $('cBusca').hidden = false; $('cSt').textContent = 'Nenhuma conectada'; pinta(); if (ws?.readyState === 1) conhecidas(); }
  async function conecta(dev) {
    if (ocupada || cam) return; ocupada = true; erro($('cErro')); $('cBusca').disabled = true; for (const b of $('cLs').querySelectorAll('button')) b.disabled = true; let c, ruim = '';
    try {
      dev ||= await navigator.bluetooth.requestDevice({ filters: [{ services: [BMProto.UUID.service] }] }); $('cSt').textContent = `Conectando a ${nome(dev.name)}…`;
      c = new CamTransports.BleCam((t, m) => { reg.push(new Date().toTimeString().slice(0, 8) + ' ' + t + ' ' + m); if (reg.length > 400) reg.splice(100, 1); if (t === '!') ruim = m; }, dev); est = {};
      c.onUpdate = (k, v) => { est[k] = v; if (cam === c) pinta(); }; c.onClose = () => { if (cam === c) { solta(); setTimeout(() => erro($('cErro'), new Error('a câmera se desconectou')), 300); } };
      await c.open(); cam = c; ultima = dev.id; sessionStorage.setItem('camera', ultima); $('cam').hidden = $('cSai').hidden = false; $('cVaz').hidden = $('cBusca').hidden = true; $('cSt').textContent = nome(c.name) + (c.model ? `, ${c.model}` : ''); pinta(); if (/^notificações/.test(ruim)) erro($('cErro'), new Error('a câmera conectou, mas não manda o estado dela. Desconecte e tente de novo.'));
    } catch (e) { if (c) c.closed = true; $('cSt').textContent = 'Nenhuma conectada'; await conhecidas(); if (e.name !== 'NotFoundError') erro($('cErro'), e); }
    ocupada = false; $('cBusca').disabled = false;
  }
  $('cBusca').onclick = () => conecta(); $('cSai').onclick = () => solta(); $('af').onclick = () => cam?.do('autoFocus'); $('rec').onclick = () => cam?.do('record', !est.recording);

  const baixa = (n, t) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain' })); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  $('dg').onclick = async () => { erro($('gErro')); try { baixa('diagnostico-vmslink.txt', `${await pede('diagnostico')}\n\n=== câmera (${cam?.model || 'nenhuma'})\n${reg.join('\n')}\n`); } catch (e) { erro($('gErro'), e); } };
  $('atu').onclick = () => $('arq').click();
  $('arq').onchange = async () => {
    const f = $('arq').files[0]; $('arq').value = ''; if (!f) return; erro($('gErro'));
    if (!await confirma('Atualizar a placa?', 'A câmera é solta por alguns segundos. O Wi-Fi e as câmeras já usadas continuam salvos.', 'Atualizar')) return;
    try { $('atu').textContent = 'Atualizando…'; await pede('atualiza', await f.text()); setTimeout(() => location.reload(), 6000); } catch (e) { $('atu').textContent = 'Atualizar a placa'; erro($('gErro'), e); }
  };
  $('rei').onclick = async () => { if (await confirma('Reiniciar a placa?', 'A câmera é solta e a tela volta sozinha em cerca de um minuto.', 'Reiniciar')) pede('reinicia').catch(() => {}); };
  $('apa').onclick = async () => { if (await confirma('Desligar a placa?', 'Espere uns 10 segundos antes de tirar o cabo. Para ligar de novo, tire e ponha o cabo.', 'Desligar')) pede('apaga').catch(() => {}); };
  trava(true); const s = document.createElement('script'); s.src = 'ble-android.js'; s.onload = liga; document.head.append(s);
})();
