// 13 câmeras no app Android simulado: 8 sem fio marcadas de uma vez + 5 pela ATEM, numeração, ordem e troca de ligação.
// Uso: node ponte/teste/varias-cameras.js [pasta-para-fotos] (precisa do Playwright)
const assert = require('assert'), fs = require('fs'), path = require('path'); const { chromium } = require('playwright');
const APP = path.join(__dirname, '..', '..'), FOTOS = process.argv[2], espera = (ms) => new Promise((r) => setTimeout(r, ms));
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const ate = async (f, msg, ms = 15000) => { const t = Date.now(); for (;;) { if (await f()) return; if (Date.now() - t > ms) throw new Error(msg); await espera(80); } };
function bleFalso() { // Bluetooth do Android: H falha na 1ª tentativa; duas câmeras com a letra A; `desligadas` não conectam
  const nomes = ['A:1111', 'A:2222', 'B:3333', 'C:4444', 'D:5555', 'E:6666', 'F:7777', 'H:8888'], ok = (id, v = '') => setTimeout(() => window.__bleCb(id, true, v), 5);
  const n = {}; let agora = 0; window.__max = 0; window.__conexoes = []; window.__desligadas = JSON.parse(localStorage.getItem('t_desl') || '[]');
  window.AndroidBLE = {
    scan() { nomes.forEach((x) => setTimeout(() => window.__bleEvt('scan', x, x, 'cam'), 20)); }, stopScan() {}, known: () => localStorage.getItem('t_known') || '[]', disconnect(d) { setTimeout(() => window.__bleEvt('disc', d), 5); },
    connect(id, d) {
      agora++; window.__max = Math.max(window.__max, agora); window.__conexoes.push(d); n[d] = (n[d] || 0) + 1;
      setTimeout(() => { agora--; if (window.__desligadas.includes(d) || (d === 'H:8888' && n[d] === 1 && !localStorage.getItem('t_known'))) window.__bleCb(id, false, 'não conectou (133)'); else window.__bleCb(id, true, ''); }, 60);
    },
    hasSvc: (id) => ok(id), hasChr: (id) => ok(id), read: (id) => ok(id, btoa('Blackmagic Pocket Cinema Camera 6K Pro')), notify: (id) => ok(id), write: (id) => ok(id),
  };
}
(async () => {
  const nav = await chromium.launch(), ctx = await nav.newContext({ viewport: { width: 412, height: 900 }, deviceScaleFactor: FOTOS ? 2 : 1 });
  await ctx.route('https://vmslink.app/**', (r) => { const f = path.join(APP, new URL(r.request().url()).pathname); return fs.existsSync(f) && fs.statSync(f).isFile() ? r.fulfill({ body: fs.readFileSync(f), contentType: TIPOS[path.extname(f)] }) : r.fulfill({ status: 404 }); });
  await ctx.addInitScript(bleFalso); const pg = await ctx.newPage(); pg.setDefaultTimeout(6000); pg.on('dialog', (d) => d.accept()); const erros = []; pg.on('pageerror', (e) => erros.push(e.message));
  const foto = (n) => FOTOS && pg.screenshot({ path: path.join(FOTOS, n + '.png') });
  const lista = () => pg.$$eval('#orgList .orgR', (l) => l.map((r) => [r.querySelector('input').value, r.dataset.nome, r.querySelector('.nm small').textContent]));
  const ids = async () => (await lista()).map((x) => x[0]).join(' ');
  const espId = (txt, msg) => ate(async () => await ids() === txt, msg).catch(async (e) => { throw new Error(`${e.message}: ${await ids()}`); });
  try {
    await pg.goto('https://vmslink.app/index.html'); await pg.evaluate(() => document.getElementById('addBt').click());
    await pg.waitForFunction(() => document.querySelectorAll('.blePick .it').length === 8); for (const b of await pg.$$('.blePick .it')) await b.click();
    assert.equal(await pg.textContent('.blePick .go'), 'Conectar 8 câmeras'); await espera(300); await foto('1-marcar-varias'); await pg.click('.blePick .go');
    await ate(async () => (await lista()).filter((x) => x[2] === 'conectada').length === 8, 'as 8 câmeras sem fio não conectaram');
    assert.equal(await pg.evaluate(() => window.__max), 1, 'conectou mais de uma ao mesmo tempo');
    await espId('A A2 B C D E F H', 'nomes'); console.log('✓ 8 câmeras conectadas de uma vez, em fila; a que falhou tentou de novo; a segunda A virou A2');

    await pg.click('#orgAtem'); for (const n of [9, 10, 11, 12, 13]) await pg.click(`#orgCh button:nth-child(${n})`); await espera(250); await foto('2-canais-atem'); await pg.click('#orgAtemGo');
    await ate(async () => (await lista()).length === 13, 'as 5 da ATEM não entraram'); await espId('A A2 B C D E F H G I J K L', 'letras livres');
    await pg.click('[data-num=ligacao]'); await espId('A1 A2 A3 A4 A5 A6 A7 A8 B1 B2 B3 B4 B5', 'numeração por ligação'); await espera(300); await foto('3-treze-cameras');
    console.log('✓ 13 câmeras: A1 a A8 sem fio e B1 a B5 pela ATEM');

    // arrasta a B1 para o começo, com a lista rolada
    const h = pg.locator('#orgList .orgR').nth(2).locator('.alca'); await h.scrollIntoViewIfNeeded(); const p = await h.boundingBox(), a0 = await pg.locator('#orgList .orgR').first().boundingBox();
    await pg.mouse.move(p.x + 15, p.y + 20); await pg.mouse.down(); await pg.mouse.move(p.x + 15, p.y - 40, { steps: 4 }); await pg.mouse.move(p.x + 15, a0.y + 8, { steps: 8 }); await pg.mouse.up();
    await espId('A3 A1 A2 A4 A5 A6 A7 A8 B1 B2 B3 B4 B5', 'arrastar');
    await pg.locator('#orgList .orgR').first().locator('.alca').press('ArrowDown'); await espId('A1 A3 A2 A4 A5 A6 A7 A8 B1 B2 B3 B4 B5', 'setas');
    const nome = async (i, v) => { const x = pg.locator('#orgList .orgR').nth(i).locator('input'); await x.fill(v); await x.press('Enter'); };
    await nome(1, 'a2'); await espId('A1 A2 A3 A4 A5 A6 A7 A8 B1 B2 B3 B4 B5', 'troca de nomes'); await nome(12, 'c'); await espId('A1 A2 A3 A4 A5 A6 A7 A8 B1 B2 B3 B4 C', 'nome livre');
    console.log('✓ arrastar, setas e nome escrito à mão');

    // A8 (sem fio) passa para o canal 5 da ATEM e fica no mesmo lugar, com o mesmo nome; depois volta
    const sel = () => pg.locator('#orgList .orgR').nth(7).locator('select').first(); await sel().selectOption('5'); await ate(async () => (await lista())[7][1] === 'ATEM câm 5', 'não foi para a ATEM'); assert.equal((await lista())[7][0], 'A8');
    assert.equal((await lista()).length, 13); await sel().selectOption('bt'); await pg.click('.blePick .it:has-text("H:8888")'); await ate(async () => (await lista())[7][1] === 'H:8888', 'não voltou para sem fio'); assert.equal((await lista())[7][0], 'A8'); assert.equal((await lista()).length, 13);
    console.log('✓ troca entre sem fio e ATEM mantém nome e lugar');

    // reabre com 2 desligadas: volta tudo com nomes e ordem; "Conectar todas" traz as que faltaram
    await pg.evaluate(() => { localStorage.setItem('t_known', JSON.stringify(['A:1111', 'A:2222', 'B:3333', 'C:4444', 'D:5555', 'E:6666', 'F:7777', 'H:8888'].map((x) => ({ id: x, name: x })))); localStorage.setItem('t_desl', '["A:2222","D:5555"]'); });
    const antes = (await lista()).map((x) => x.slice(0, 2)); await pg.reload(); await pg.click('#camBar >> text=Organizar');
    await ate(async () => (await lista()).filter((x) => x[2] === 'sem conexão').length === 2 && (await lista()).filter((x) => x[2] === 'conectada').length === 6, 'não voltou sozinho');
    assert.deepEqual((await lista()).map((x) => x.slice(0, 2)), antes, 'nomes e ordem mudaram ao reabrir'); await espera(300); await foto('4-duas-desligadas');
    await pg.evaluate(() => { window.__desligadas = []; }); assert.equal(await pg.textContent('#orgAll'), 'Conectar todas (2)'); await pg.click('#orgAll');
    await ate(async () => (await lista()).filter((x) => x[2] === 'conectada').length === 8, 'Conectar todas não trouxe as que faltavam'); assert.deepEqual((await lista()).map((x) => x.slice(0, 2)), antes);
    await pg.click('#orgX'); await espera(400); await foto('5-barra');
    assert.deepEqual(await pg.$$eval('#camBar .chip', (l) => l.slice(0, 5).map((x) => x.childNodes[0].textContent.trim() || x.textContent.trim())), ['Organizar', 'Todas', 'CAM A1', 'CAM A2', 'CAM A3']);
    assert.deepEqual(erros, []); console.log('✓ reabrir mantém nomes e ordem; "Conectar todas" traz as que faltaram');
  } catch (e) { console.error('✕', e.message, erros); await foto('erro'); process.exitCode = 1; } finally { await nav.close(); }
})();
