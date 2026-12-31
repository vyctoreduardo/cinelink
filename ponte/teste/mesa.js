// Testa o caminho da mesa de cor até a ponte, com a ATEM simulada. Uso: node ponte/teste/mesa.js (com a ponte desligada)
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const { spawn } = require('child_process'); const { WebSocket } = require('ws'); const { criar } = require('./atem-simulada');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  // roda uma cópia da ponte, para não mexer no config.json de verdade
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'ponte-')), dir = path.join(raiz, 'ponte'); fs.mkdirSync(dir);
  fs.copyFileSync(path.join(__dirname, '..', 'ponte.js'), path.join(dir, 'ponte.js')); fs.cpSync(path.join(__dirname, '..', 'marcas'), path.join(dir, 'marcas'), { recursive: true }); fs.cpSync(path.join(__dirname, '..', 'luts'), path.join(dir, 'luts'), { recursive: true }); fs.symlinkSync(path.join(__dirname, '..', 'node_modules'), path.join(dir, 'node_modules'), 'junction');
  const atem = await criar({ inicial: [[2, 8, 2, 128, [1, 1, 1, 1]], [2, 1, 2, 2, [5600, 0]]] });
  const liga = () => spawn(process.execPath, ['--preserve-symlinks', 'ponte.js', '127.0.0.1'], { cwd: dir, env: { ...process.env, VMSLINK_REDES: '', PORT: '9931' }, stdio: 'ignore' });
  let p = liga();
  const abre = async () => { for (let i = 0; i < 50; i++) { try { return await new Promise((ok, no) => { const w = new WebSocket('ws://127.0.0.1:9931/atem'); w.msgs = []; w.on('message', (d) => w.msgs.push(JSON.parse(d))); w.on('open', () => ok(w)); w.on('error', no); }); } catch { await espera(200); } } throw new Error('a ponte não abriu'); };
  try {
    let w = await abre(); const cc = () => w.msgs.filter((m) => m.type === 'ccdp'), novos = () => cc().filter((m) => m.novo);
    for (let i = 0; i < 50 && !w.msgs.some((m) => m.type === 'tally' && m.connected); i++) await espera(100);
    assert(w.msgs.some((m) => m.type === 'tally' && m.connected), 'ATEM conectada');
    await espera(300); assert.equal(novos().length, 0, 'o estado inicial não mexe na câmera');
    atem.mesa(2, 'gain', 1.2, 1, 1, 1); await espera(200);
    assert.equal(novos().length, 1); assert.deepEqual([novos()[0].src, novos()[0].cat, novos()[0].param], [2, 8, 2]); assert(Math.abs(novos()[0].data[0] - 1.2) < 0.001);
    atem.repetir(); await espera(200); assert.equal(novos().length, 1, 'repetição não conta como ajuste');
    w.send(JSON.stringify({ type: 'ccmd', dest: 2, cat: 8, param: 0, dtype: 128, data: [0.1, 0, 0, 0] })); await espera(300);
    assert.equal(atem.recebidos.length, 1); assert.equal(novos().length, 1, 'eco do app não volta');
    w.send(JSON.stringify({ type: 'ids', ids: { 'CAM A': { id: 2, seguir: true } } })); w.send(JSON.stringify({ type: 'ids', ids: { 'CAM B': { id: 2, seguir: true } } })); await espera(200);
    const ids = w.msgs.filter((m) => m.type === 'ids').pop().ids; assert.equal(ids['CAM A'].id, 0, 'cada ID é de uma câmera só'); assert.equal(ids['CAM B'].id, 2);
    w.close(); const fim = new Promise((r) => p.on('exit', r)); p.kill(); await fim; p = liga(); w = await abre(); await espera(300);
    assert.equal(w.msgs.find((m) => m.type === 'ids').ids['CAM B'].id, 2, 'o ID fica guardado ao reiniciar a ponte'); w.close();
    console.log('✓ mesa de cor: estado inicial, ajuste, repetição, eco e IDs');
  } catch (e) { console.error('✕', e.message); process.exitCode = 1; } finally { p.kill(); atem.fechar(); fs.rmSync(raiz, { recursive: true, force: true }); }
})();
