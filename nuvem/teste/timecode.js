// Timecode pela internet: o notebook conta sozinho, avisa quem está fora e acerta por toque (nunca gravando).
// Uso: node nuvem/teste/timecode.js (precisa do Playwright)
const assert = require('assert'), { chromium } = require('playwright'), { sobe, espera, COD } = require('./comum');
const ate = async (f, msg, ms = 10000) => { const t = Date.now(); for (;;) { if (await f()) return; if (Date.now() - t > ms) throw new Error(msg); await espera(100); } };
// câmera com relógio próprio, em Time of Day: manda o timecode 4x por segundo e obedece ao comando de relógio
function camera([nome, desvio]) {
  if (!nome) return;
  const b64 = (u) => btoa(String.fromCharCode(...u)), ok = (id, v = '') => setTimeout(() => window.__bleCb(id, true, v), 0), bcd = (n) => (Math.floor(n / 10) << 4) | (n % 10), dec = (b) => (b >> 4) * 10 + (b & 15);
  const chega = (u) => setTimeout(() => window.__bleEvt('val', nome, 'b864e140-76a0-416a-bf30-5876504537d9', b64(u)), 10);
  window.__desvio = desvio; window.__relogios = 0; window.__enviados = [];
  window.__hora = () => { const d = new Date(Date.now() + window.__desvio); return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000; };
  window.AndroidBLE = {
    scan() { setTimeout(() => window.__bleEvt('scan', nome, nome, 'camera'), 50); }, stopScan() {}, known: () => '[]', disconnect() {},
    connect: (id) => ok(id), hasSvc: (id) => ok(id), hasChr: (id) => ok(id), read: (id) => ok(id, btoa('Blackmagic Pocket Cinema Camera 6K Pro')),
    notify(id, a, s, c) {
      ok(id); if (c.startsWith('b864')) setInterval(() => chega([255, 8, 0, 0, 9, 0, 2, 2, 0x20, 0x30, 80, 0]), 1000);
      if (c.startsWith('6d8f')) setInterval(() => { const h = window.__hora(), s0 = Math.floor(h); window.__bleEvt('val', nome, '6d8f2110-86f1-41bf-9afb-451d87e976c8', b64([bcd(Math.floor((h - s0) * 24)), bcd(s0 % 60), bcd(Math.floor(s0 / 60) % 60), bcd(Math.floor(s0 / 3600))])); }, 250);
    },
    write(id, a, s, c, v) {
      ok(id); if (!c.startsWith('5dd3')) return; const u = Uint8Array.from(atob(v), (x) => x.charCodeAt(0)); window.__enviados.push([...u]); chega(u);
      if (u[4] === 7 && u[5] === 0) { window.__relogios++; const d = new Date(); d.setUTCHours(dec(u[11]), dec(u[10]), dec(u[9]), 0); window.__desvio = d - Date.now(); }
    },
  };
}
(async () => {
  const s = await sobe(9943), nav = await chromium.launch(), erros = [];
  const abre = async (cam, larg = 412) => {
    const ctx = await nav.newContext({ viewport: { width: larg, height: 900 }, timezoneId: 'America/Sao_Paulo', deviceScaleFactor: 2 }), pg = await ctx.newPage(); pg.setDefaultTimeout(8000);
    pg.on('dialog', (d) => d.accept()); pg.on('pageerror', (e) => erros.push(e.message)); pg.quadros = [];
    pg.on('websocket', (w) => w.on('framereceived', (f) => { if (f.payload !== 'pong') pg.quadros.push(String(f.payload)); }));
    await ctx.addInitScript(camera, cam); await pg.goto(`http://${s.host}/#sala=${COD}`);
    if (cam[0]) { await pg.evaluate(() => document.getElementById('addBt').click()); await pg.click('.blePick .it'); await pg.click('.blePick .go'); }
    return pg;
  };
  const saude = (pg) => pg.textContent('#health'), seg = (t) => { const [h, m, x, q] = t.split(':').map(Number); return h * 3600 + m * 60 + x + q / 24; };
  const tcNb = (nb, l) => nb.evaluate((n) => [...document.querySelectorAll('#tcAll .row3')].find((x) => x.textContent.includes('CAM ' + n))?.lastChild.textContent, l);
  const erro = async (nb, pg, l) => { const [t, h] = await Promise.all([tcNb(nb, l), pg.evaluate(() => window.__hora())]); return Math.abs(seg(t) - h); };
  const clica = (pg, sel) => pg.evaluate((x) => document.querySelector(x).click(), sel);
  try {
    const nb = await abre(['', 0], 1200), a = await abre(['A:CAM', 0]), b = await abre(['B:CAM', 5000]), c = await abre(['C:CAM', 0]);
    await ate(async () => (await tcNb(nb, 'C')) && !/--/.test(await tcNb(nb, 'C')), 'os timecodes não chegaram');
    await espera(3000); nb.quadros.length = 0; const t0 = await tcNb(nb, 'A'); await espera(8000);
    assert.notEqual(await tcNb(nb, 'A'), t0); const tcs = nb.quadros.filter((q) => /"tc"/.test(q)).length; assert(tcs <= 2, `${tcs} mensagens de timecode em 8 s`);
    for (const [pg, l] of [[a, 'A'], [b, 'B'], [c, 'C']]) { const e = await erro(nb, pg, l); assert(e < 0.6, `CAM ${l} com erro de ${e} s`); }
    console.log(`✓ o notebook conta o timecode sozinho (${nb.quadros.length} mensagem(ns) ao todo em 8 s, com 3 câmeras)`);
    await ate(async () => /CAM B fora de sincronia: 5 s adiantada/.test(await saude(nb)), 'não avisou: ' + await saude(nb)); assert(!/CAM [AC] fora/.test(await saude(nb))); assert(/CAM A, CAM C|CAM C, CAM A/.test(await saude(nb)));
    console.log('✓ diz qual câmera está fora, quanto e para que lado'); await nb.evaluate(() => document.getElementById('health').scrollIntoView({ block: 'center' })); await nb.screenshot({ path: '/tmp/tc-nb.png' });
    await clica(nb, '#rec'); await ate(async () => /Está gravando: acerte quando parar/.test(await saude(nb)), 'não disse que está gravando'); assert.equal(await nb.locator('#health [data-hora]').count(), 0);
    await clica(nb, '#tcSync'); await clica(b, '#tcSync'); await espera(2500); for (const pg of [a, b, c]) assert.equal(await pg.evaluate(() => window.__relogios), 0); console.log('✓ gravando, nenhum botão mexe no horário');
    await nb.evaluate(() => { document.getElementById('rec').click(); }); await espera(600); if (await nb.evaluate(() => /REC/.test(document.querySelector('#tcAll .rec')?.textContent || ''))) await nb.evaluate(() => document.getElementById('rec').click());
    await ate(() => nb.locator('#health [data-hora="CAM B"]').count(), 'o botão Acertar não voltou'); await clica(nb, '#health [data-hora="CAM B"]');
    await ate(() => b.evaluate(() => window.__relogios === 1), 'o acerto não chegou'); const d = await b.evaluate(() => window.__desvio); assert(Math.abs(d) < 500, `ficou ${d} ms fora`);
    assert.deepEqual([await a.evaluate(() => window.__relogios), await c.evaluate(() => window.__relogios)], [0, 0]); await ate(async () => !/fora de sincronia/.test(await saude(nb)), 'o aviso não sumiu'); await espera(500); assert(await erro(nb, b, 'B') < 0.6);
    console.log(`✓ o toque acerta só a câmera fora (sobrou ${Math.abs(Math.round(d))} ms, neste computador) e o aviso some`);
    assert.deepEqual(erros, []);
  } catch (e) { console.error('✕', e.stack, erros); process.exitCode = 1; } finally { s.fim(); await nav.close(); process.exit(); }
})();
