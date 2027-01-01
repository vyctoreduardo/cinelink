// Primeira tela da placa, aberta no Mac: escolher a câmera e o Wi-Fi. Controlar a câmera é no VMSLink completo (placa-app.js). O ble-android.js entra sem mudança: aqui, quem faz o papel do "Android" é a placa.
(function () {
  const $ = (id) => document.getElementById(id), espera = {}; let ws = null, seq = 0, parou = false, salvas = [], negado = false;
  const SERVICO = '291d567a-6d75-11e6-8b77-86f30ca893d3'; // câmeras Blackmagic
  const CHAVE = 'vmslink-chave'; { const k = new URLSearchParams(location.hash.slice(1)).get('chave'); if (k) { localStorage.setItem(CHAVE, k); history.replaceState(null, '', location.pathname + location.search); } }
  const pede = (fn, ...a) => new Promise((ok, no) => { if (ws?.readyState !== 1) return no(new Error('a placa não está ligada ao Mac')); const id = ++seq; espera[id] = { ok, no }; ws.send(JSON.stringify({ id, fn, a })); });
  const ble = (fn) => (id, ...a) => pede(fn, ...a).then((v) => window.__bleCb(id, true, v), (e) => window.__bleCb(id, false, e.message));
  const erro = (el, e) => { el.textContent = e ? 'Não deu certo: ' + e.message : ''; el.hidden = !e; };
  window.AndroidBLE = { ...Object.fromEntries(['connect', 'hasSvc', 'hasChr', 'read', 'write', 'notify'].map((f) => [f, ble(f)])), known: () => JSON.stringify(salvas),
    scan: () => pede('scan').catch((e) => { document.getElementById('__bx')?.click(); setTimeout(() => erro($('cErro'), e), 50); }), stopScan: () => pede('stopScan').catch(() => {}), disconnect: (d) => pede('disconnect', d).catch(() => {}) };

  // ---- ligação com a placa ----
  function liga() {
    ws = new WebSocket(`ws://${location.host}/mac`);
    const pode = async (via) => { $('ptLig').className = 'pt on'; $('lig').textContent = via === 'cabo' ? 'Ligada ao Mac pelo USB' : 'Ligada ao Mac pela rede'; trava(false); info(); $('rd').hidden = via !== 'cabo'; if (via === 'cabo') rede(); await conhecidas(); };
    ws.onclose = () => { for (const k in espera) { espera[k].no(new Error('a placa se desligou do Mac')); delete espera[k]; } for (const d of ['cod', 'sen', 'idc']) $(d).close(); trava(true); $('ptLig').className = 'pt off'; $('lig').textContent = negado ? 'Este Mac não está liberado' : parou ? 'Aberta em outra janela' : 'Procurando a placa'; if (!parou) setTimeout(liga, 2000); };
    ws.onmessage = ({ data }) => {
      const m = JSON.parse(data);
      if (m.id) { const e = espera[m.id]; delete espera[m.id]; if (e) m.ok ? e.ok(m.v) : e.no(new Error(m.v)); return; }
      if (['scan', 'val', 'disc'].includes(m.ev)) window.__bleEvt(m.ev, ...m.a);
      if (m.ev === 'pode') pode(m.via);
      if (m.ev === 'chave') { if (!location.search) { parou = true; return location.replace('/app/'); } } // pela rede, abre direto o VMSLink completo; os ajustes ficam em /?placa
      if (m.ev === 'chave') ws.send(JSON.stringify({ chave: localStorage.getItem(CHAVE) || '' }));
      if (m.ev === 'negado') { parou = negado = true; erro($('gErro'), new Error('ligue a placa neste Mac pelo USB, abra http://10.55.0.1 e toque em Liberar pela rede.')); }
      if (m.ev === 'outra') parou = true;
      if (m.ev === 'codigo') { $('codP').textContent = (m.outro ? 'A conexão caiu e a câmera mostrou um código novo. ' : '') + `Digite os 6 números que aparecem na tela da ${nome(m.nome).replace(/^(?!Câmera )/, 'câmera ')}.`; $('codV').value = ''; if (!$('cod').open) $('cod').showModal(); }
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
      if (!$('wBusca').disabled) $('wSt').textContent = w.rede ? `${w.rede}${w.sinal ? `, sinal ${w.sinal > 66 ? 'forte' : w.sinal > 33 ? 'médio' : 'fraco'} (${w.sinal}%), ${w.banda}` : ''}, endereço ${w.ip || 'ainda não recebido'}` : w.entrando ? `Entrando em ${w.entrando}…` : w.tem ? 'Nenhuma rede' : 'Wi-Fi da placa não encontrado'; $('wSai').hidden = !w.rede; rede();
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
  $('abre').onclick = () => abreCom('');
  $('wBusca').onclick = redes; $('wSai').onclick = async () => { try { await pede('wifiDesliga'); await redes(); } catch (e) { erro($('wErro'), e); } };

  // ---- controle pela rede (só aparece pelo cabo) ----
  let pintado = ''; function pintaRede(r) {
    const igual = JSON.stringify(r); if (igual === pintado) return; pintado = igual;
    const end = (h) => `http://${h}/app/#chave=${r.chave}`; $('rdT').textContent = r.on ? 'Controle pela rede liberado' : 'Controlar sem o cabo USB';
    $('rdP').textContent = r.on ? 'Toque em Abrir pela rede com o USB ligado e salve a página nos favoritos. Só depois leve a placa para a câmera.' : 'Libere este Mac para comandar a placa pelo Wi-Fi ou pelo cabo de rede. Sem a liberação, ninguém na rede comanda.';
    $('rdMuda').textContent = r.on ? 'Bloquear' : 'Liberar pela rede'; $('rdMuda').className = r.on ? '' : 'pri'; $('rdAbre').hidden = !r.on || !r.ips.length;
    $('rdIp').textContent = !r.on ? '' : r.ips.length ? `Endereço da placa: ${r.nome}. Se não abrir, use ` : 'Falta conectar a placa ao Wi-Fi ou ao cabo de rede.';
    if (r.on) r.ips.forEach((ip, i) => { const a = document.createElement('a'); a.href = end(ip); a.target = '_blank'; a.textContent = ip; $('rdIp').append(i ? ' ou ' : '', a); });
    $('rdAbre').onclick = () => window.open(end(r.nome), '_blank'); $('rdMuda').onclick = async () => { try { pintaRede(await pede('redeMuda', !r.on)); } catch (e) { erro($('gErro'), e); } };
  }
  const rede = () => { if (!$('rd').hidden) pede('rede').then(pintaRede, () => {}); };

  // ---- câmeras: aqui a pessoa escolhe e dá o ID; controlar é no VMSLink completo ----
  const nome = (n) => { const l = String(n).match(/^([A-Z]\d{0,2}):/); return l ? 'Câmera ' + l[1] : String(n); };
  const abreCom = (id) => { sessionStorage.setItem('placa-cam', id); location.href = '/app/'; };
  async function conhecidas() {
    try { salvas = await pede('conhecidas'); erro($('cErro')); } catch (e) { salvas = []; erro($('cErro'), e); }
    const el = $('cLs'); el.innerHTML = ''; $('cDica').hidden = !!salvas.length; $('cSt').textContent = salvas.length ? 'Toque na câmera para controlar' : 'Nenhuma ainda';
    for (const d of salvas) {
      const l = document.createElement('div'), b = (t, f) => { const x = document.createElement('button'); x.textContent = t; x.onclick = f; return x; }, i = item('cam', d.cam ? `Câmera ${d.cam}` : d.name, d.cam ? d.name : 'Sem ID', () => abreCom(d.id)); l.className = 'cm';
      if (d.cam) { const s = document.createElement('i'); s.className = 'id'; s.textContent = d.cam; i.querySelector('svg').replaceWith(s); }
      l.append(i, b(d.cam ? 'Trocar ID' : 'Dar ID', async () => { if (await daId(d)) conhecidas(); }), b('Esquecer', async () => { if (await confirma('Esquecer esta câmera?', `Para usar ${d.name} de novo, vai ser preciso digitar um código novo.`, 'Esquecer')) { await pede('esquece', d.id).catch((e) => erro($('cErro'), e)); conhecidas(); } })); el.append(l);
    }
  }
  // Pergunta o ID. Já sugere o que ela tem ou a próxima letra livre
  async function daId(c, nova) {
    const usa = new Set(salvas.filter((x) => x.id !== c.id).map((x) => x.cam)), livre = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].find((x) => !usa.has(x)) || '', d = $('idc');
    $('idP').textContent = `${c.name}. Use a letra ou o número dela no evento, como A, B2 ou 3.`; $('idV').value = c.cam || livre; $('idS').textContent = nova ? 'Salvar e abrir' : 'Salvar'; $('idE').hidden = true;
    return new Promise((ok) => {
      d.onsubmit = async (e) => { e.preventDefault(); try { await pede('poeId', c.id, $('idV').value.trim()); d.returnValue = 'sim'; d.close(); } catch (x) { erro($('idE'), x); } };
      d.returnValue = ''; d.onclose = () => ok(d.returnValue === 'sim'); d.showModal(); $('idV').select();
    });
  }
  $('cBusca').onclick = async () => {
    erro($('cErro')); let dev; try { dev = await navigator.bluetooth.requestDevice({ filters: [{ services: [SERVICO] }] }); } catch { return; }
    trava(true); $('cSt').textContent = `Conectando a ${nome(dev.name)}…`;
    try { await pede('connect', dev.id, true); await conhecidas(); } catch (e) { await conhecidas(); erro($('cErro'), e); return; } finally { trava(ws?.readyState !== 1); }
    const c = salvas.find((x) => x.id === dev.id); if (c && await daId(c, true)) abreCom(c.id); else conhecidas();
  };

  const baixa = (n, t) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([t], { type: 'text/plain' })); a.download = n; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  $('dg').onclick = async () => { erro($('gErro')); try { baixa('diagnostico-vmslink.txt', await pede('diagnostico')); } catch (e) { erro($('gErro'), e); } };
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
