// ID da câmera na ATEM: escolher, trocar e o nome que acompanha, com ATEM, mesa e duas Canon simuladas.
// Uso: node ponte/teste/id-camera.js [pasta-para-fotos] (precisa do Playwright e da porta 9911 livre)
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const { chromium } = require('playwright'), S = require('./marcas-simuladas'), { criar } = require('./atem-simulada');
const APP = path.join(__dirname, '..', '..'), FOTOS = process.argv[2], espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (f, msg, ms = 10000) => { const t = Date.now(); for (;;) { if (await f()) return; if (Date.now() - t > ms) throw new Error(msg); await espera(80); } };
(async () => {
  // cópia, para não mexer no config.json de verdade
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'idcam-')); fs.cpSync(APP, raiz, { recursive: true, filter: (f) => !/\.git$|android-ponte|nuvem|descarga|config\.json$/.test(path.relative(APP, f)) });
  const atem = await criar({ inicial: [[2, 1, 2, 2, [5600, 0]]] }), p = spawn(process.execPath, ['ponte.js', '127.0.0.1'], { cwd: path.join(raiz, 'ponte'), env: { ...process.env, PORT: '9911', VMSLINK_REDES: '' }, stdio: 'ignore' });
  const c1 = await S.canonxc('CR-N300'), c2 = await S.canonxc('CR-N500'), nav = await chromium.launch(), erros = [];
  try {
    const pg = await nav.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: FOTOS ? 2 : 1 }); pg.setDefaultTimeout(5000); pg.on('pageerror', (e) => erros.push(e.message));
    await pg.addInitScript((hs) => { if (!localStorage.getItem('savedCams')) localStorage.setItem('savedCams', JSON.stringify(hs.map((h, i) => ({ kind: 'Canon XC', marca: 'canonxc', host: h, name: 'Canon ' + (i + 1) })))); }, ['127.0.0.1:' + c1.porta, '127.0.0.1:' + c2.porta]);
    await ate(async () => { try { await pg.goto('http://localhost:9911/'); return true; } catch { return false; } }, 'a ponte não abriu');
    const linhas = () => pg.$$eval('#orgList .orgR', (l) => l.map((r) => [r.querySelector('input').value, r.querySelector('.idA select').value, r.querySelector('.nm small').textContent].join('|'))), nomes = async () => (await linhas()).join(' ');
    const esp = (t, m) => ate(async () => await nomes() === t, m).catch(async (e) => { throw new Error(`${e.message}: ${await nomes()}`); });
    const poe = (i, v) => pg.locator('#orgList .orgR').nth(i).locator('.idA select').selectOption(v);
    await pg.click('#camBar >> text=Organizar'); await esp('A||conectada B||conectada', 'começo');
    await poe(0, '29'); await esp('29|29|conectada B||conectada', 'a PTZ já conectada não virou CAM 29');
    await poe(1, '2'); await esp('29|29|conectada 2|2|conectada', 'segunda câmera'); if (FOTOS) await pg.screenshot({ path: path.join(FOTOS, 'organizar.png') });
    await poe(0, '30'); await esp('30|30|conectada 2|2|conectada', 'mudar de novo'); await poe(0, '29'); await esp('29|29|conectada 2|2|conectada', 'voltar');
    console.log('✓ ID escolhido com a câmera conectada vira o nome dela');

    const r = (c) => +c.e.i['c.1.wb.shift.rgain'], ini = r(c2);
    atem.mesa(29, 'gain', 1.2, 1, 1, 1); await ate(() => r(c1) > 0, 'a mesa no 29 não chegou na PTZ'); assert.equal(r(c2), ini, 'a mesa no 29 mexeu na outra câmera');
    await poe(0, '2'); await esp('2|2|conectada 29|29|conectada', 'as duas deviam trocar de ID e de nome');
    const antes = r(c1); atem.mesa(29, 'gain', 1.4, 1, 1, 1); await ate(() => r(c2) > ini, 'depois da troca a mesa não chegou na outra'); assert.equal(r(c1), antes);
    console.log('✓ a mesa controla a câmera do ID, e a troca de ID leva o controle junto');

    const inp = pg.locator('#orgList .orgR').nth(0).locator('input'); await inp.fill('c'); await inp.press('Enter'); await esp('C|2|conectada 29|29|conectada', 'nome à mão');
    await poe(0, '7'); await esp('C|7|conectada 29|29|conectada', 'o nome escrito à mão devia ficar');
    await poe(1, ''); await esp('C|7|conectada A||conectada', 'sem ID volta para a letra'); await poe(1, '29'); await esp('C|7|conectada 29|29|conectada', 'ID de novo');
    await pg.reload(); await pg.click('#camBar >> text=Organizar'); await esp('C|7|conectada 29|29|conectada', 'nomes e IDs mudaram ao reabrir'); await pg.click('#orgX');
    const barra = await pg.$$eval('#camBar .chip', (l) => l.map((x) => x.textContent)); assert(barra.some((x) => /CAM C ID 7 · Canon XC/.test(x)) && barra.some((x) => /CAM 29 Canon XC/.test(x)), barra.join(' / ')); if (FOTOS) await pg.screenshot({ path: path.join(FOTOS, 'barra.png') });
    assert.deepEqual(erros, []); console.log('✓ nome escrito à mão fica, e tudo volta igual ao reabrir');
  } catch (e) { console.error('✕', e.message, erros); process.exitCode = 1; } finally { await nav.close(); p.kill(); fs.rmSync(raiz, { recursive: true, force: true }); setTimeout(() => process.exit(), 50); }
})();
