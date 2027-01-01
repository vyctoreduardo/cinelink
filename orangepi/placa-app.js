// VMSLink completo aberto pela placa (/app/). Entra antes do ble-android.js, que aqui fala com o Bluetooth da placa em vez do Android.
// Não muda nada no app: só liga com a placa, pede o código da câmera e aponta a ponte para este Mac.
(function () {
  const SRC = document.currentScript.src, CHAVE = 'vmslink-chave', espera = {}, ligadas = new Set(); let ws = null, seq = 0, salvas = [], parou = false, pronta, abre, fila = Promise.resolve();
  const zera = () => { pronta = new Promise((ok) => { abre = ok; }); }; zera();
  { const k = new URLSearchParams(location.hash.slice(1)).get('chave'); if (k) { localStorage.setItem(CHAVE, k); history.replaceState(null, '', location.pathname); } }
  // A ponte costuma estar no Mac que abriu esta tela: já vai com o endereço dele. Se a pessoa digitar outra, vale a dela.
  if (window.__mac) { const b = localStorage.getItem('bridge'), nova = window.__mac + ':9911'; if (!b || b === localStorage.getItem('placa-ponte')) { localStorage.setItem('bridge', nova); localStorage.setItem('placa-ponte', nova); } }

  const ate = (ms) => Promise.race([pronta, new Promise((_, no) => setTimeout(() => no(new Error('a placa não respondeu')), ms))]);
  const pede = (fn, ...a) => new Promise((ok, no) => { if (ws?.readyState !== 1) return no(new Error('a placa está desligada ou fora da rede')); const id = ++seq; espera[id] = { ok, no }; ws.send(JSON.stringify({ id, fn, a })); });
  const ble = (f) => (id, ...a) => f(...a).then((v) => window.__bleCb(id, true, v), (e) => window.__bleCb(id, false, e.message));
  // uma câmera por vez, e espera a placa voltar: ela leva cerca de um minuto para ligar
  const conecta = (d) => (fila = fila.catch(() => {}).then(async () => { await ate(120000); await pede('connect', d).catch((e) => { if (/não reconhece mais/.test(e.message)) faixa(e.message[0].toUpperCase() + e.message.slice(1), 20000, 'Procurar câmera', () => { location.href = '/?placa'; }); throw e; }); ligadas.add(d); if (!salvas.some((s) => s.id === d)) salvas = await pede('conhecidas').catch(() => salvas); }));
  window.__logo = 'icon.svg'; // na placa o icon.svg é o laranja; sem isto, o app poria o preto do Android
  window.AndroidBLE = { ...Object.fromEntries(['hasSvc', 'hasChr', 'read', 'write', 'notify'].map((f) => [f, ble((...a) => pede(f, ...a))])), connect: ble(conecta), known: () => JSON.stringify(salvas),
    scan: () => pede('scan').catch((e) => { document.getElementById('__bx')?.click(); faixa('Não deu certo: ' + e.message, 8000); }), stopScan: () => pede('stopScan').catch(() => {}), disconnect: (d) => { ligadas.delete(d); pede('disconnect', d).catch(() => {}); } };

  // ---- câmeras da placa no app: as que ela já conhece entram com o ID delas, e a escolhida na primeira tela vem na frente ----
  const le = (k, v) => { try { return JSON.parse(localStorage.getItem(k)) || v; } catch { return v; } }, poe = (k, v) => localStorage.setItem(k, JSON.stringify(v));
  function semeia() {
    const ids = le('camIds', {}), outras = le('savedCams', []).filter((e) => e.kind !== 'Bluetooth'), q = sessionStorage.getItem('placa-cam');
    for (const s of salvas) if (s.cam && !s.name.startsWith(s.cam + ':')) ids[s.name] = { id: s.cam }; else if (s.cam) delete ids[s.name];
    poe('camIds', ids); poe('savedCams', [...salvas.map((s) => ({ kind: 'Bluetooth', id: s.id, name: s.name })).sort((a, b) => (b.id === q) - (a.id === q)), ...outras]);
  }
  // ID trocado dentro do app ("Organizar") volta para a placa
  setInterval(() => { const ids = le('camIds', {}); for (const s of salvas) { const v = ids[s.name]; if (v?.id && !v.auto && !v.doId && v.id !== s.cam) { s.cam = v.id; pede('poeId', s.id, v.id).catch(() => {}); } } }, 1500);
  let aberto = false; async function abreApp() {
    if (aberto) return; aberto = true;
    for (const f of ['app.js', 'ui.js']) await new Promise((ok) => { const s = document.createElement('script'); s.src = f + SRC.replace(/^[^?]*/, ''); s.onload = s.onerror = ok; document.body.append(s); });
    const $ = (id) => document.getElementById(id); $('ver').textContent = $('ver').textContent.replace('Android', 'Orange Pi');
    const b = cria('<button class="hbtn" style="width:auto!important;padding:0 14px!important" title="Câmeras, Wi-Fi e ajustes da placa">Placa</button>'); b.onclick = () => { location.href = '/?placa'; }; $('healthBtn').before(b);
    $('tallyBtn').onclick = () => window.open(`http://${localStorage.getItem('bridge')}/tally.html`, '_blank'); // o tally é da ponte
  }

  // ---- avisos da placa dentro do app ----
  let barra, some, estado; const cria = (h) => { const t = document.createElement('template'); t.innerHTML = h; return t.content.firstElementChild; };
  function faixa(t, ms, botao, fn) {
    clearTimeout(some); barra?.remove(); barra = null; if (!t) return;
    barra = cria('<div role="alert" style="position:fixed;left:50%;bottom:110px;transform:translateX(-50%);z-index:900;display:flex;gap:14px;align-items:center;max-width:min(92vw,560px);box-sizing:border-box;padding:14px 20px;border-radius:26px;background:var(--gloss,#222);color:var(--fg);box-shadow:var(--glossHi),0 20px 60px rgba(0,0,0,.5);font:600 14px/1.4 var(--ui)"><span></span></div>');
    barra.firstChild.textContent = t; if (botao) { const b = document.createElement('button'); b.className = 'pri'; b.style.flex = 'none'; b.textContent = botao; b.onclick = fn; barra.append(b); }
    document.body.append(barra); if (ms) some = setTimeout(() => faixa(estado), ms);
  }
  const fixa = (t, b, fn) => { estado = t; faixa(t, 0, b, fn); };
  let cod; function codigo(nome, outro) {
    cod?.remove(); const l = String(nome).match(/^([A-Z]\d{0,2}):/);
    cod = cria('<dialog aria-label="Código da câmera" style="border:0;padding:26px;width:min(92vw,400px);box-sizing:border-box;border-radius:32px;background:var(--gloss,#222);color:var(--fg);font-family:var(--ui)"><form method="dialog"><h2 style="margin:0">Código da câmera</h2><p></p><input id="placaCod" class="txt" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="off" aria-label="Código de 6 números" style="width:100%;box-sizing:border-box;text-align:center;font-size:28px;font-weight:800;letter-spacing:.25em"><div style="display:flex;gap:10px;margin-top:16px"><button type="button" style="flex:1">Cancelar</button><button class="pri" style="flex:1" value="ok">Confirmar</button></div></form></dialog>');
    cod.querySelector('p').textContent = (outro ? 'A conexão caiu e a câmera mostrou um código novo. ' : '') + `Digite os 6 números que aparecem na tela da ${l ? 'Câmera ' + l[1] : 'câmera ' + nome}.`;
    const d = cod; d.querySelector('button').onclick = () => d.close(''); d.onclose = () => { if (d.isConnected) pede('codigo', d.returnValue === 'ok' ? d.querySelector('input').value : '').catch(() => {}); d.remove(); };
    document.body.append(d); d.showModal();
  }

  // ---- ligação com a placa ----
  function liga() {
    ws = new WebSocket(`ws://${location.host}/mac`);
    ws.onclose = () => {
      for (const k in espera) { espera[k].no(new Error('a placa se desligou do Mac')); delete espera[k]; }
      zera(); cod?.remove(); for (const d of [...ligadas]) { ligadas.delete(d); window.__bleEvt('disc', d); }
      if (!parou) { fixa('Procurando a placa. Ela volta sozinha quando estiver ligada e na rede.'); setTimeout(liga, 2000); }
    };
    ws.onmessage = async ({ data }) => {
      const m = JSON.parse(data);
      if (m.id) { const e = espera[m.id]; delete espera[m.id]; if (e) m.ok ? e.ok(m.v) : e.no(new Error(m.v)); return; }
      if (m.ev === 'disc') ligadas.delete(m.a[0]);
      if (['scan', 'val', 'disc'].includes(m.ev)) window.__bleEvt(m.ev, ...m.a);
      if (m.ev === 'chave') ws.send(JSON.stringify({ chave: localStorage.getItem(CHAVE) || '' }));
      if (m.ev === 'pode') { fixa(''); try { salvas = await Promise.race([pede('conhecidas'), new Promise((_, no) => setTimeout(() => no(new Error('demorou a responder')), 8000))]); if (!aberto) { if (!salvas.length && sessionStorage.getItem('placa-cam') === null) return location.replace('/?placa'); semeia(); } } /* sem câmera nenhuma, começa pela tela que escolhe a câmera */ catch (e) { faixa('Bluetooth da placa: ' + e.message, 8000); } abre(); abreApp(); }
      if (m.ev === 'negado') { parou = true; abreApp(); fixa('Este Mac não está liberado. Ligue a placa nele pelo USB, abra http://10.55.0.1 e toque em Liberar pela rede.'); }
      if (m.ev === 'outra') { parou = true; fixa('A placa está sendo usada em outra janela.', 'Usar aqui', () => location.reload()); }
      if (m.ev === 'codigo') codigo(m.nome, m.outro);
      if (m.ev === 'codigoFim') { cod?.remove(); cod = null; }
    };
  }
  addEventListener('DOMContentLoaded', liga);
})();
