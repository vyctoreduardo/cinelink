// Zoom contínuo nos três caminhos (Bluetooth, ATEM e rede) e a parada ao soltar, ao sumir o aparelho e ao cair a conexão.
// Câmera, ATEM e rede simuladas. Uso: node ponte/teste/zoom.js [foto.png] (precisa do Playwright e das portas 9911 e 9910 livres)
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawn } = require('child_process');
const { chromium } = require('playwright'), { WebSocket } = require('ws'), { criar } = require('./atem-simulada');
const APP = path.join(__dirname, '..', '..'), espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (f, msg, ms = 6000) => { const t = Date.now(); for (;;) { if (await Promise.resolve().then(f).catch(() => false)) return; if (Date.now() - t > ms) throw new Error(msg); await espera(30); } };
const W = {}; for (const f of ['protocol.js', 'outputs.js', 'transports.js']) new Function('window', 'module', fs.readFileSync(path.join(APP, f), 'utf8'))(W, undefined); const T = W.CamTransports, P = W.BMProto; // como o navegador carrega

async function bluetooth() {
  const c = new T.BleCam(() => {}, { id: 'x', name: 'A:Teste' }), rec = []; let demora = 100, falha = 0;
  c.name = 'A'; const out = { writeValue: async (p) => { await espera(demora); if (falha-- > 0) throw new Error('GATT'); const [x] = P.parse(new Uint8Array(p)); rec.push([x.param, +x.values[0].toFixed(2)]); } };
  c.out = out; c.dev = { gatt: { disconnect() {} } };
  for (let i = 0; i < 20; i++) c.do('zoom', i / 20); await espera(demora * 4);
  assert.deepEqual(rec, [[8, 0], [8, 0.95]], 'posições velhas ficaram na fila: ' + JSON.stringify(rec)); rec.length = 0;
  c.do('zoomVel', 0.5); await espera(20); c.do('zoomVel', 0); await espera(demora * 3); assert.deepEqual(rec, [[9, 0.5], [9, 0]]); rec.length = 0;
  demora = 5; c.do('zoomVel', -1); await espera(30); falha = 2; c.do('zoomVel', 0); await ate(() => rec.at(-1)[1] === 0, 'a parada que falhou se perdeu'); assert.equal(c.zoomAnda, false); rec.length = 0;
  c.do('zoomVel', 1); await espera(30); c.out = null; c.do('zoomVel', 0); // o Bluetooth caiu com o dedo no botão
  const chr = async () => ({ ...out, startNotifications: async () => {}, addEventListener() {}, readValue: async () => new DataView(new ArrayBuffer(1)) });
  await c.connectGatt({ gatt: { connect: async () => ({ getPrimaryService: async () => ({ getCharacteristic: async (u) => (u === P.UUID.outgoing ? out : { ...(await chr()), writeValue: async () => {} }) }) }), getPrimaryService: async () => { throw new Error('sem'); } } });
  await ate(() => rec.at(-1)?.[0] === 9 && rec.at(-1)[1] === 0, 'não parou ao reconectar'); rec.length = 0;
  c.do('zoomVel', 1); await espera(30); await c.close(); assert.deepEqual(rec.at(-1), [9, 0], 'não parou ao desconectar a câmera');
  console.log('✓ Bluetooth: velocidade, fila curta, parada que insiste e parada ao reconectar');
}

(async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'zoom-')); let nav, p, atem, rede;
  try {
    await bluetooth();
    // câmera de rede: demora 90 ms para responder e anota pedidos ao mesmo tempo
    const r = { pos: 0.3, puts: [], juntos: 0, max: 0 };
    rede = http.createServer((q, s) => { let b = ''; q.on('data', (d) => { b += d; }); q.on('end', async () => {
      const zoom = q.url.endsWith('/lens/zoom'); let o = zoom ? { normalised: r.pos } : q.url.endsWith('/system/product') ? { deviceName: 'RedeTeste' } : q.url.endsWith('/video/iso') ? { iso: 800 } : null;
      if (zoom && q.method === 'PUT') { r.max = Math.max(r.max, ++r.juntos); await espera(90); r.juntos--; r.pos = JSON.parse(b).normalised; r.puts.push(r.pos); s.writeHead(204); return s.end(); }
      s.writeHead(o ? 200 : 404, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(o || {}));
    }); }); await new Promise((ok) => rede.listen(0, '127.0.0.1', ok));
    atem = await criar(); const zooms = () => atem.recebidos.filter((x) => x.cat === 0 && (x.par === 8 || x.par === 9)).map((x) => [x.cam, x.par, +x.vals[0].toFixed(2)]), ult = () => JSON.stringify(zooms().at(-1));
    fs.cpSync(APP, raiz, { recursive: true, filter: (f) => !/\.git$|android-ponte|nuvem|descarga|config\.json$/.test(path.relative(APP, f)) });
    p = spawn(process.execPath, ['ponte.js', '127.0.0.1'], { cwd: path.join(raiz, 'ponte'), env: { ...process.env, PORT: '9911', VMSLINK_REDES: '' }, stdio: 'ignore' });
    await ate(async () => (await fetch('http://127.0.0.1:9911/ping')).ok, 'a ponte não abriu');
    nav = await chromium.launch(); const erros = [];
    const abre = async (cams) => { const pg = await (await nav.newContext({ viewport: { width: 420, height: 900 } })).newPage(); pg.on('pageerror', (e) => erros.push(e.message)); await pg.addInitScript((c) => { if (!sessionStorage.ja) { sessionStorage.ja = 1; localStorage.setItem('savedCams', JSON.stringify(c)); } }, cams); await pg.goto('http://localhost:9911/'); await pg.evaluate(() => document.querySelector('[data-t="zoom"]').click()); return pg; };
    const aperta = async (pg, s) => { const b = pg.locator(`#ptzZoom [data-s="${s}"]`); await b.scrollIntoViewIfNeeded(); const q = await b.boundingBox(); await pg.mouse.move(q.x + q.width / 2, q.y + q.height / 2); await pg.mouse.down(); };

    let a = await abre([{ kind: 'ATEM', id: 'atem3', name: 'ATEM câm 3' }]); await ate(() => a.isVisible('#ptzZoom'), 'sem zoom contínuo'); await ate(async () => /conectada/.test(await a.textContent('#atemStatus')), 'ATEM não conectou'); await espera(300);
    assert.equal(await a.textContent('#ptzTit'), 'Zoom contínuo'); if (process.argv[2]) await a.screenshot({ path: process.argv[2] });
    await aperta(a, 1); await espera(1600); assert.deepEqual(zooms(), [[3, 9, 0.5]], 'segurar tem de ser um pedido só: ' + JSON.stringify(zooms())); await a.mouse.up(); await ate(() => ult() === '[3,9,0]', 'não parou ao soltar');
    await a.click('#zSetA'); assert.match(await a.textContent('#zAval'), /vazio/, 'marcou A sem saber a posição'); assert.equal(await a.textContent('#zRead'), '—');
    atem.recebidos.length = 0; await a.evaluate(() => { const z = document.getElementById('zoom'); for (let i = 1; i <= 50; i++) { z.value = i / 100; z.dispatchEvent(new Event('input')); } z.dispatchEvent(new Event('change')); }); await espera(400); assert.deepEqual(zooms(), [[3, 8, 0.5]], 'a barra mandou em degraus');
    console.log('✓ ATEM: segurar é um pedido só, soltar para, e a barra manda a posição uma vez');
    // dois toques rápidos: o segundo solta antes de o pedido sair
    atem.recebidos.length = 0; for (let i = 0; i < 4; i++) { await aperta(a, 1); await a.mouse.up(); } await espera(500); assert(!zooms().length || ult() === '[3,9,0]', 'toque rápido deixou o zoom andando: ' + ult());
    await aperta(a, -1); await ate(() => ult() === '[3,9,-0.5]', 'não abriu'); await a.evaluate(() => dispatchEvent(new Event('blur'))); await ate(() => ult() === '[3,9,0]', 'não parou ao sair da janela'); await a.mouse.up();
    await aperta(a, -1); await ate(() => ult() === '[3,9,-0.5]', 'não abriu'); await a.close(); await ate(() => ult() === '[3,9,0]', 'fechou a página e o zoom continuou', 2000);
    // aparelho que some sem avisar: a ligação fica aberta, mas não repete
    const w = new WebSocket('ws://127.0.0.1:9911/atem'); await new Promise((ok) => w.on('open', ok)); w.send(JSON.stringify({ type: 'ccmd', dest: 5, cat: 0, param: 9, dtype: 128, data: [1] })); await ate(() => ult() === '[5,9,1]', 'não andou'); let t = Date.now(); await ate(() => ult() === '[5,9,0]', 'sumiu e não parou', 2000); console.log(`✓ toque rápido, sair, fechar a página e sumir do Wi-Fi (parou em ${Date.now() - t} ms)`); w.close();

    // outro aparelho controla a câmera da ATEM deste, e a câmera de rede anda por posição, um pedido por vez
    a = await abre([{ kind: 'ATEM', id: 'atem4', name: 'ATEM câm 4' }]); await ate(async () => /conectada/.test(await a.textContent('#atemStatus')), 'ATEM não conectou');
    const b = await abre([]); await ate(() => b.isVisible('#ptzZoom'), 'câmera remota não chegou'); await espera(300);
    await aperta(b, 1); await ate(() => ult() === '[4,9,0.5]', 'remoto não andou'); await espera(1800); assert.equal(ult(), '[4,9,0.5]', 'parou com o dedo no botão'); await b.close(); await ate(() => ult() === '[4,9,0]', 'remoto sumiu e não parou', 2500); await a.close(); console.log('✓ outro aparelho: anda enquanto segura e para se ele sumir');

    const d = await abre([{ kind: 'Rede', host: `127.0.0.1:${rede.address().port}`, name: 'RedeTeste' }]); await ate(() => d.isVisible('#ptzRede'), 'câmera de rede não entrou'); await espera(300);
    await aperta(d, 1); await espera(1500); await d.mouse.up(); await espera(300); const n = r.puts.length, fim = r.pos; await espera(500);
    assert(n > 4 && r.puts.every((x, i) => !i || x > r.puts[i - 1]), 'posições fora de ordem: ' + r.puts); assert.equal(r.puts.length, n, 'continuou depois de soltar'); assert.equal(r.max, 1, 'pedidos ao mesmo tempo'); assert(fim > 0.4 && fim < 0.75, 'andou ' + fim);
    console.log(`✓ rede: ${n} posições em ordem, uma por vez, e para ao soltar`); assert.deepEqual(erros, []);
  } catch (e) { console.error('✕', e.message); process.exitCode = 1; } finally { await nav?.close(); p?.kill(); atem?.fechar(); rede?.closeAllConnections?.(); rede?.close(); fs.rmSync(raiz, { recursive: true, force: true }); }
  process.exit();
})();
