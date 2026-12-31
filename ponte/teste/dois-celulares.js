// Dois celulares no modo "Câmeras direto" (página https do app Android + Bluetooth nativo simulado), cada um com uma câmera,
// ligados pelo Wi-Fi à ponte do notebook. Uso: node ponte/teste/dois-celulares.js (precisa do Playwright)
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process'); const { chromium } = require('playwright'); const { WebSocket } = require('ws');
const P = 9933, APP = path.join(__dirname, '..', '..'), espera = (ms) => new Promise((r) => setTimeout(r, ms));
const IP = Object.values(os.networkInterfaces()).flat().find((n) => n.family === 'IPv4' && !n.internal)?.address;
const ate = async (f, msg, ms = 10000) => { const t = Date.now(); for (;;) { if (await f()) return; if (Date.now() - t > ms) throw new Error(msg); await espera(100); } };
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

// faz o papel do BleBridge.java: uma câmera que responde ao que recebe, como a de verdade
function bleFalso(nome) {
  const b64 = (u) => btoa(String.fromCharCode(...u)), ok = (id, v = '') => setTimeout(() => window.__bleCb(id, true, v), 0);
  const chega = (u) => setTimeout(() => window.__bleEvt('val', nome, 'b864e140-76a0-416a-bf30-5876504537d9', b64(u)), 20);
  window.__enviados = [];
  window.AndroidBLE = {
    scan() { setTimeout(() => window.__bleEvt('scan', nome, nome, 'camera'), 50); }, stopScan() {}, known: () => '[]', disconnect() {},
    connect: (id) => ok(id), hasSvc: (id) => ok(id), hasChr: (id) => ok(id), read: (id) => ok(id, btoa('Blackmagic Pocket Cinema Camera 6K Pro')),
    notify(id, a, s, c) { ok(id); if (c.startsWith('b864')) chega([255, 8, 0, 0, 1, 14, 3, 2, 0x90, 1, 0, 0]); },
    write(id, a, s, c, v) { ok(id); if (!c.startsWith('5dd3')) return; const u = Uint8Array.from(atob(v), (x) => x.charCodeAt(0)); window.__enviados.push([...u]); chega(u); },
  };
}

(async () => {
  assert(IP, 'este computador não tem IP de rede');
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'ponte-'));
  for (const f of ['index.html', 'fonts', 'icon.svg', ...fs.readdirSync(APP).filter((x) => x.endsWith('.js'))]) fs.cpSync(path.join(APP, f), path.join(raiz, f), { recursive: true });
  const dir = path.join(raiz, 'ponte'); fs.mkdirSync(dir); fs.copyFileSync(path.join(APP, 'ponte/ponte.js'), path.join(dir, 'ponte.js')); fs.cpSync(path.join(APP, 'ponte/marcas'), path.join(dir, 'marcas'), { recursive: true }); fs.cpSync(path.join(APP, 'ponte/luts'), path.join(dir, 'luts'), { recursive: true });
  fs.symlinkSync(path.join(APP, 'ponte/node_modules'), path.join(dir, 'node_modules'), 'junction');
  let ponte; const liga = () => { ponte = spawn(process.execPath, ['--preserve-symlinks', 'ponte.js'], { cwd: dir, env: { ...process.env, VMSLINK_REDES: '', PORT: P }, stdio: 'ignore' }); };
  liga();
  // As mesmas regras do WebView do app: MIXED_CONTENT_ALWAYS_ALLOW e rede local liberada
  const nav = await chromium.launch({ channel: 'chromium', args: ['--no-proxy-server', '--allow-running-insecure-content', '--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets'] });
  const celular = async (nome, endereco) => {
    const ctx = await nav.newContext({ viewport: { width: 412, height: 900 } }), pg = await ctx.newPage(); pg.setDefaultTimeout(8000); pg.on('dialog', (d) => d.accept());
    await ctx.route('https://vmslink.app/**', (r) => { const f = path.join(raiz, new URL(r.request().url()).pathname); return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: TIPOS[path.extname(f)] }) : r.fulfill({ status: 404 }); });
    await ctx.addInitScript(bleFalso, nome); await pg.goto('https://vmslink.app/index.html');
    await pg.evaluate((h) => { document.getElementById('bridgeIn').value = h; document.getElementById('bridgeBtn').click(); }, endereco);
    await pg.evaluate(() => document.getElementById('addBt').click()); await pg.click('.blePick .it'); await pg.click('.blePick .go');
    return pg;
  };
  const vigia = async () => { const w = new WebSocket(`ws://${IP}:${P}/atem`); w.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'remote') w.cams = m.cams; }); await new Promise((ok, no) => { w.on('open', ok); w.on('error', no); }); return w; };
  const rec = (pg) => pg.evaluate(() => window.__enviados.filter((u) => u[4] === 10 && u[5] === 1).map((u) => u[8]));
  const iso = (pg) => pg.evaluate(() => window.__enviados.filter((u) => u[4] === 1 && u[5] === 14).map((u) => u[8] | u[9] << 8));
  try {
    await ate(() => fetch(`http://${IP}:${P}/ping`).then(() => true, () => false), 'a ponte não abriu');
    const a = await celular('A:CAM', `${IP}:${P}`), b = await celular('B:CAM', `http://${IP}:${P}/`);
    const nb = await (await nav.newContext()).newPage(); await nb.goto(`http://${IP}:${P}/`); await nb.evaluate((h) => { document.getElementById('bridgeIn').value = h; document.getElementById('bridgeBtn').click(); }, `${IP}:${P}`); // na porta 9911 liga sozinho
    const chips = () => nb.evaluate(() => [...document.querySelectorAll('#camBar > *')].map((x) => x.textContent).filter((t) => /CAM [AB]\d?/.test(t)).length);
    let v = await vigia();
    await ate(() => v.cams?.length === 2, 'as duas câmeras não chegaram à ponte');
    await ate(async () => await chips() === 2, 'as duas câmeras não apareceram no notebook');
    console.log('✓ as duas câmeras aparecem no notebook');
    const [ca, cb] = ['A:CAM', 'B:CAM'].map((n) => v.cams.find((c) => c.name === n));
    v.send(JSON.stringify({ type: 'rcmd', id: ca.id, action: 'iso', args: [800] })); v.send(JSON.stringify({ type: 'rcmd', id: cb.id, action: 'iso', args: [1600] }));
    await ate(async () => (await iso(a)).includes(800) && (await iso(b)).includes(1600), 'o ISO não chegou à câmera certa');
    assert.deepEqual([await iso(a), await iso(b)], [[800], [1600]], 'cada câmera só recebe o próprio ajuste');
    console.log('✓ cada ajuste vai só para a câmera escolhida');
    await nb.evaluate(() => document.getElementById('rec').click());
    await ate(async () => (await rec(a)).includes(2) && (await rec(b)).includes(2), 'o REC do notebook não chegou às duas');
    console.log('✓ REC em "Todas" no notebook grava nas duas');
    // o número dado no notebook vale também no celular que tem a câmera
    await nb.evaluate(() => document.getElementById('rec').click()); await ate(async () => (await rec(a)).includes(0) && (await rec(b)).includes(0), 'o REC não parou'); await espera(500); // gravando, o nome fica travado
    await nb.evaluate(() => [...document.querySelectorAll('#camBar .chip')].find((x) => /Organizar/.test(x.textContent)).click());
    await nb.fill('.orgR[data-nome="A:CAM"] input', 'A7'); await nb.press('.orgR[data-nome="A:CAM"] input', 'Enter');
    await ate(async () => /CAM A7/.test(await a.textContent('#camBar')) && v.cams.find((c) => c.name === 'A:CAM').label === 'CAM A7' && /CAM A7/.test(await nb.textContent('#camBar')), 'o nome novo não chegou ao celular');
    await nb.click('#orgX'); console.log('✓ o nome dado no notebook vale no celular');
    // Wi-Fi de um celular some sem avisar e ele volta por outra ligação: a câmera não pode aparecer duas vezes
    const velho = new WebSocket(`ws://${IP}:${P}/atem`), novo = new WebSocket(`ws://${IP}:${P}/atem`); await espera(300);
    const cam = { type: 'share', cams: [{ id: 'z:1', name: 'C:CAM', kind: 'Bluetooth' }] }; velho.send(JSON.stringify(cam)); await espera(200); novo.send(JSON.stringify(cam)); await espera(400);
    assert.equal(v.cams.filter((c) => c.id === 'z:1').length, 1, 'câmera repetida depois de o celular religar'); velho.close(); await espera(300);
    assert.equal(v.cams.filter((c) => c.id === 'z:1').length, 1, 'a ligação velha derrubou a câmera nova'); novo.close();
    console.log('✓ celular que religa não repete a câmera');
    const fim = new Promise((r) => ponte.on('exit', r)); ponte.kill(); await fim; await espera(1000); liga();
    await ate(async () => { try { v = await vigia(); return true; } catch { return false; } }, 'a ponte não voltou');
    await ate(() => v.cams?.length === 2, 'os celulares não religaram sozinhos', 20000); await ate(async () => await chips() === 2, 'o notebook não religou', 20000);
    console.log('✓ a ponte reinicia e tudo religa sozinho');
  } catch (e) { console.error('✕', e.message); process.exitCode = 1; } finally { ponte.kill(); await nav.close(); fs.rmSync(raiz, { recursive: true, force: true }); process.exit(); }
})();
