// Celular como tally: cores, escolha da câmera pelo computador e volta sozinha, com a ponte e uma ATEM falsa.
// Uso: node ponte/teste/tally.js [pasta-para-fotos] (precisa do Playwright e da porta 9911 livre)
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const { chromium } = require('playwright'), { WebSocketServer } = require('ws');
const APP = path.join(__dirname, '..', '..'), FOTOS = process.argv[2], espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (f, msg, ms = 8000) => { const t = Date.now(); for (;;) { if (await f().catch(() => false)) return; if (Date.now() - t > ms) throw new Error(msg); await espera(60); } };
(async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'tally-')); fs.cpSync(APP, raiz, { recursive: true, filter: (f) => !/\.git$|android-ponte|nuvem|descarga|config\.json$/.test(path.relative(APP, f)) });
  let p; const liga = () => { p = spawn(process.execPath, ['ponte.js'], { cwd: path.join(raiz, 'ponte'), env: { ...process.env, PORT: '9911', VMSLINK_REDES: '' }, stdio: 'ignore' }); }; liga();
  // No meio do caminho, um repasse que coloca o corte da ATEM na mensagem de tally e que pode "sumir" como o Wi-Fi
  let corte = { connected: true, program: [1], preview: [2], inputs: { 1: 'Geral', 2: 'Palco', 3: 'Grua' } }, mudo = false; const abertos = new Set(), { WebSocket } = require('ws');
  const rep = new WebSocketServer({ port: 9912 });
  rep.on('connection', (c) => { const b = new WebSocket('ws://127.0.0.1:9911/atem'), fila = []; abertos.add(c); b.on('open', () => fila.splice(0).forEach((x) => b.send(x))); c.on('message', (d) => { if (!mudo) b.readyState === 1 ? b.send(String(d)) : fila.push(String(d)); });
    b.on('message', (d) => { if (mudo) return; const m = JSON.parse(d); c.send(m.type === 'tally' ? JSON.stringify({ ...m, ...corte }) : String(d)); }); b.on('close', () => c.close()); b.on('error', () => c.close()); c.on('close', () => { abertos.delete(c); b.close(); }); });
  const corta = (o) => { corte = { ...corte, ...o }; for (const c of abertos) c.send(JSON.stringify({ type: 'tally', ...corte })); };
  const nav = await chromium.launch(), erros = [];
  try {
    await ate(async () => (await fetch('http://127.0.0.1:9911/ping')).ok, 'a ponte não abriu');
    const novo = async (o) => { const c = await nav.newContext({ deviceScaleFactor: FOTOS ? 2 : 1, ...o }), g = await c.newPage(); g.on('pageerror', (e) => erros.push(e.message)); return g; };
    const pc = await novo({ viewport: { width: 1280, height: 900 } }); await pc.addInitScript(() => localStorage.setItem('bridge', 'localhost:9912')); await pc.goto('http://localhost:9911/');
    const abre = async (nome, vw) => { const g = await novo({ viewport: vw }); await g.goto(`http://localhost:9911/tally.html?ponte=localhost:9912&app=1&fora=1&nome=${nome}`); return g; };
    const a = await abre('Flip', { width: 474, height: 524 }), txt = (g, t) => ate(async () => await g.textContent('#txt') === t, `esperava ${t}, veio ${''}`).catch(async () => { throw new Error(`esperava ${t}, veio ${await g.textContent('#txt')}`); });
    const foto = async (g, n) => FOTOS && (await espera(300), g.screenshot({ path: path.join(FOTOS, n + '.png') }));
    await txt(a, 'SEM CÂMERA'); await foto(a, 'sem-camera');
    const sel = pc.locator('.tlR select'); await ate(async () => await sel.count() === 1, 'o aparelho não apareceu no computador');
    const escolhe = (v) => pc.evaluate((x) => { const s = document.querySelector('.tlR select'); s.value = x; s.onchange(); }, v);
    await escolhe('1'); await txt(a, 'NO AR'); await foto(a, 'no-ar'); await escolhe('2'); await txt(a, 'PREVIEW'); await foto(a, 'preview'); await escolhe('3'); await txt(a, 'FORA DO AR'); await foto(a, 'fora');
    corta({ program: [3] }); await txt(a, 'NO AR'); console.log('✓ a câmera é escolhida no computador e a cor segue o corte');
    await pc.evaluate(() => document.querySelector('.tlR button').onclick()); await ate(() => a.isVisible('#quem'), 'identificar'); assert.equal(await a.textContent('#quem'), 'Flip'); await foto(a, 'identificar'); await ate(() => a.isHidden('#quem'), 'identificar não saiu');
    await pc.evaluate(() => document.querySelector('#tabs [data-t="atem"]').click()); const cartao = pc.locator('.card', { has: pc.locator('#tallyL') }); await cartao.scrollIntoViewIfNeeded({ timeout: 5000 });
    if (FOTOS) { await espera(500); await cartao.screenshot({ path: path.join(FOTOS, 'computador.png'), timeout: 5000 }); await pc.setViewportSize({ width: 360, height: 780 }); await espera(300); await cartao.screenshot({ path: path.join(FOTOS, 'cartao-celular.png'), timeout: 5000 }); }
    corta({ connected: false }); await txt(a, 'SEM ATEM'); corta({ connected: true }); await txt(a, 'NO AR');
    mudo = true; await txt(a, 'SEM PONTE'); await foto(a, 'sem-ponte'); mudo = false; await txt(a, 'NO AR'); console.log('✓ Wi-Fi que some sem avisar vira aviso amarelo, e a luz volta sozinha');
    p.kill(); await txt(a, 'SEM PONTE'); liga(); await txt(a, 'NO AR'); await a.reload(); await txt(a, 'NO AR'); await ate(async () => await sel.count() === 1, 'o computador perdeu o aparelho'); console.log('✓ ponte ou celular reiniciados: volta na mesma câmera sem ninguém tocar');
    // nada cortado em cada tela: Flip5/6, Flip7, celular em pé e deitado
    for (const [n, w, h] of [['flip6', 339, 352], ['flip7', 474, 524], ['pe', 360, 780], ['deitado', 780, 360]]) for (const c of ['3', '12']) for (const s of ['pgm', 'pvw', 'off', 'sem']) {
      await escolhe(c); corta({ connected: s !== 'sem', program: s === 'pgm' ? [+c] : [], preview: s === 'pvw' ? [+c] : [] }); await a.setViewportSize({ width: w, height: h });
      await ate(async () => (await a.getAttribute('#luz', 'class')) === s && (await a.textContent('#num')) === c, `estado ${s}`);
      const fora = await a.evaluate(() => ['num', 'txt', 'sub'].filter((i) => { const e = document.getElementById(i); if (!e.textContent) return false; const g = document.createRange(); g.selectNodeContents(e); const r = g.getBoundingClientRect(); return r.right > innerWidth || r.bottom > innerHeight || r.left < 0; }));
      assert.deepEqual(fora, [], `cortado em ${n} câmera ${c} ${s}`); if (c === '12' && s === 'pgm') await foto(a, n);
    }
    console.log('✓ cabe em Flip 5/6, Flip 7 e celular comum');
    await a.close(); await ate(async () => /Remover/.test(await pc.textContent('.tlR button')), 'devia aparecer desligado'); await pc.evaluate(() => document.querySelector('.tlR button').onclick()); await ate(async () => await sel.count() === 0, 'não removeu');
    assert.deepEqual(erros, []); console.log('✓ aparelho desligado aparece no computador e pode ser removido');
  } catch (e) { console.error('✕', e.message, erros); process.exitCode = 1; } finally { await nav.close(); p.kill(); fs.rmSync(raiz, { recursive: true, force: true }); setTimeout(() => process.exit(), 50); }
})();
