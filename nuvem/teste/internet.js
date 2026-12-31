// O app de verdade em três navegadores: dois celulares (Bluetooth simulado) e o notebook, só pelo servidor da internet.
// Uso: node nuvem/teste/internet.js (precisa do Playwright)
const assert = require('assert'), fs = require('fs'), path = require('path'), { chromium } = require('playwright'), { sobe, espera } = require('./comum');
const ate = async (f, msg, ms = 10000) => { const t = Date.now(); for (;;) { if (await f()) return; if (Date.now() - t > ms) throw new Error(msg); await espera(100); } };
function bleFalso(nome) {
  if (!nome) return;
  const b64 = (u) => btoa(String.fromCharCode(...u)), ok = (id, v = '') => setTimeout(() => window.__bleCb(id, true, v), 0);
  const chega = (u) => setTimeout(() => window.__bleEvt('val', nome, 'b864e140-76a0-416a-bf30-5876504537d9', b64(u)), 20);
  window.__enviados = [];
  window.AndroidBLE = {
    scan() { setTimeout(() => window.__bleEvt('scan', nome, nome, 'camera'), 50); }, stopScan() {}, known: () => '[]', disconnect() {},
    connect: (id) => ok(id), hasSvc: (id) => ok(id), hasChr: (id) => ok(id), read: (id) => ok(id, btoa('Blackmagic Pocket Cinema Camera 6K Pro')),
    notify(id, a, s, c) { ok(id); if (c.startsWith('b864')) chega([255, 8, 0, 0, 1, 14, 3, 2, 0x90, 1, 0, 0]); },
    write(id, a, s, c, v) { ok(id); if (!c.startsWith('5dd3')) return; const u = Uint8Array.from(atob(v), (x) => x.charCodeAt(0)); window.__enviados.push([...u]); if (!window.__muda) chega(u); },
  };
}
(async () => {
  const s = await sobe(9942), nav = await chromium.launch({ channel: 'chromium', args: ['--allow-running-insecure-content', '--disable-features=LocalNetworkAccessChecks,LocalNetworkAccessChecksWebSockets'] }), erros = [];
  const abre = async (nome, url, larg = 412) => {
    const ctx = await nav.newContext({ viewport: { width: larg, height: 900 }, permissions: ['clipboard-read', 'clipboard-write'] }), pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
    pg.on('dialog', (d) => d.accept()); pg.on('pageerror', (e) => erros.push(e.message));
    await ctx.route('https://vmslink.app/**', (r) => { const f = path.join(__dirname, '../publico', new URL(r.request().url()).pathname); return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml' }[path.extname(f)] }) : r.fulfill({ status: 404 }); });
    await ctx.addInitScript(bleFalso, nome); await pg.goto(url); pg.ctx = ctx;
    if (nome) { await pg.evaluate(() => document.getElementById('addBt').click()); await pg.click('.blePick .it'); await pg.click('.blePick .go'); }
    return pg;
  };
  const clica = (pg, id) => pg.evaluate((i) => document.getElementById(i).click(), id), est = (pg) => pg.textContent('#netStatus');
  const chips = (pg) => pg.evaluate(() => [...document.querySelectorAll('#camBar > *')].map((x) => x.textContent).filter((t) => /CAM [AB]/.test(t)).length);
  const iso = (pg) => pg.evaluate(() => window.__enviados.filter((u) => u[4] === 1 && u[5] === 14).map((u) => u[8] | u[9] << 8));
  const rec = (pg) => pg.evaluate(() => window.__enviados.filter((u) => u[4] === 10 && u[5] === 1).map((u) => u[8]));
  try {
    const nb = await abre('', `http://${s.host}/`, 1200);
    await nb.evaluate((h) => { document.getElementById('netHost').value = h; }, s.host); await clica(nb, 'netGo');
    await ate(async () => /ida e volta/.test(await est(nb)), 'o notebook não ligou'); await clica(nb, 'netConv'); await espera(200);
    const convite = await nb.evaluate(() => navigator.clipboard.readText()); assert(/#sala=[A-Z2-9]{20}$/.test(convite), convite);
    console.log('✓ o notebook cria o código e o convite');
    const a = await abre('A:CAM', convite), b = await abre('B:CAM', 'https://vmslink.app/index.html'); // B é o app Android: página própria, o convite é colado
    await b.evaluate((c) => { const e = document.getElementById('netCod'); e.value = c; e.dispatchEvent(new Event('input')); }, convite); assert.equal(await b.inputValue('#netHost'), s.host); await clica(b, 'netGo');
    assert(!/sala=/.test(a.url()), 'o código ficou no endereço');
    await ate(async () => await chips(nb) === 2, 'as duas câmeras não apareceram: ' + await est(b) + (await b.textContent('#log')).slice(0, 300)); console.log('✓ os dois celulares entram pelo convite e as câmeras aparecem');
    // escolhe a câmera A e muda só ela pela tela
    await nb.evaluate(() => [...document.querySelectorAll('#camBar > *')].find((x) => /CAM A/.test(x.textContent)).click()); await espera(200);
    await nb.evaluate(() => { const x = [...document.querySelectorAll('button')].find((e) => e.textContent.trim() === '800'); if (!x) throw new Error('sem botão ISO 800'); x.click(); });
    await ate(async () => (await iso(a)).includes(800), 'o ISO não chegou'); assert.equal((await iso(b)).includes(800), false); console.log('✓ o ajuste vai só para a câmera escolhida');
    await nb.evaluate(() => [...document.querySelectorAll('#camBar > *')].find((x) => /todas/i.test(x.textContent)).click());
    const t0 = Date.now(); await clica(nb, 'rec'); await ate(async () => (await rec(a)).includes(2) && (await rec(b)).includes(2), 'o REC não chegou às duas');
    await ate(() => nb.evaluate(() => /REC/.test(document.getElementById('recWho').textContent) && !/■/.test(document.getElementById('recWho').textContent)), 'o notebook não viu a gravação'); console.log(`✓ REC grava nas duas e volta confirmado (${Date.now() - t0} ms, neste computador)`);
    // o celular A fica sem internet gravando
    await a.ctx.setOffline(true); await a.evaluate(() => 0); await espera(200);
    const cdp = await a.ctx.newCDPSession(a); await cdp.send('Network.enable'); await a.evaluate(() => { const W = window.WebSocket; window.WebSocket = function () { throw new Error('sem rede'); }; window.WebSocket.volta = W; });
    await a.evaluate(() => { document.getElementById('netOff').click(); });
    await ate(() => nb.evaluate(() => /ficou sem internet/.test(document.getElementById('log').textContent)), 'o notebook não avisou', 15000);
    assert.equal(await chips(nb), 2, 'a câmera sumiu calada'); assert(!(await rec(a)).includes(0), 'a câmera parou de gravar'); console.log('✓ celular sem internet: o notebook avisa e a câmera segue gravando');
    await a.evaluate(() => { window.WebSocket = window.WebSocket.volta; }); await a.ctx.setOffline(false); await clica(a, 'netGo');
    await ate(() => nb.evaluate(() => !document.querySelector('#camBar').textContent.includes('reconect')), 'não voltou'); await espera(500); assert.equal(await chips(nb), 2); console.log('✓ volta sozinha, sem repetir');
    // servidor cai e volta: tudo religa
    await clica(nb, 'netOff'); await ate(async () => await chips(nb) === 0, 'desligar não tirou as câmeras'); await clica(nb, 'netGo'); await ate(async () => await chips(nb) === 2, 'religar não trouxe as câmeras'); console.log('✓ desligar e religar no notebook');
    assert.deepEqual(erros, []);
    await nb.evaluate(() => { document.querySelectorAll('section').forEach((x) => x.classList.toggle('act', x.id === 't-atem')); document.getElementById('netGo').scrollIntoView({ block: 'center' }); }); await espera(400); await nb.screenshot({ path: '/tmp/net-nb.png' });
    await a.evaluate(() => { document.querySelectorAll('section').forEach((x) => x.classList.toggle('act', x.id === 't-atem')); document.getElementById('netGo').scrollIntoView({ block: 'center' }); }); await espera(400); await a.screenshot({ path: '/tmp/net-cel.png' });
  } catch (e) { console.error('✕', e.stack, erros); process.exitCode = 1; } finally { s.fim(); await nav.close(); process.exit(); }
})();
