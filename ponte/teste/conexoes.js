// Quantas conexões a ponte abre na ATEM: tem que ser sempre uma, com qualquer número de aparelhos e de toques em conectar.
// Uso: node ponte/teste/conexoes.js (com a ponte desligada). A ATEM aqui é falsa e aceita várias conexões, para poder contar.
const assert = require('assert'), dgram = require('dgram'), fs = require('fs'), os = require('os'), path = require('path'), net = require('net');
const { spawn } = require('child_process'), { WebSocket } = require('ws'), espera = (ms) => new Promise((r) => setTimeout(r, ms));
function atemFalsa(ip) {
  const s = dgram.createSocket('udp4'), cl = new Map(); let pedidos = 0;
  const manda = (k, flags, corpo = Buffer.alloc(0)) => { const c = cl.get(k), h = Buffer.alloc(12); h.writeUInt16BE((flags << 11) | (12 + corpo.length), 0); h.writeUInt16BE(0x8001, 2); if (flags & 1) h.writeUInt16BE(++c.pid, 10); s.send(Buffer.concat([h, corpo]), k, '127.0.0.1'); };
  const cmd = (nome, corpo) => { const h = Buffer.alloc(8); h.writeUInt16BE(corpo.length + 8, 0); h.write(nome, 4, 'ascii'); return Buffer.concat([h, corpo]); };
  s.on('message', (m, r) => {
    const f = m[0] >> 3, k = r.port;
    if (f & 2) { pedidos++; cl.set(k, { pid: 0, em: Date.now() }); manda(k, 2, Buffer.from([2, 0, 0, 1, 0, 0, 0, 0])); return; }
    const c = cl.get(k); if (!c) return; c.em = Date.now();
    if (f & 16 && !c.pid) { const v = Buffer.alloc(4), p = Buffer.alloc(44); v.writeUInt16BE(2, 0); v.writeUInt16BE(30, 2); p.write('ATEM falsa'); p[40] = 13; manda(k, 1, Buffer.concat([cmd('_ver', v), cmd('_pin', p)])); manda(k, 1, cmd('InCm', Buffer.alloc(4))); }
    if (f & 1) { const h = Buffer.alloc(12); h.writeUInt16BE((16 << 11) | 12, 0); h.writeUInt16BE(0x8001, 2); h.writeUInt16BE(m.readUInt16BE(10), 4); s.send(h, k, '127.0.0.1'); }
  });
  const t = setInterval(() => { for (const [k, c] of cl) if (c.pid) manda(k, 1); }, 200);
  return new Promise((ok) => s.bind(9910, ip, () => ok({ vivas: () => [...cl.values()].filter((c) => Date.now() - c.em < 900).length, pedidos: () => pedidos, fechar: () => { clearInterval(t); s.close(); } })));
}
(async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'ponte-')), dir = path.join(raiz, 'ponte'), de = path.join(__dirname, '..'); fs.mkdirSync(dir);
  fs.copyFileSync(path.join(de, 'ponte.js'), path.join(dir, 'ponte.js')); for (const p of ['marcas', 'luts']) fs.cpSync(path.join(de, p), path.join(dir, p), { recursive: true }); fs.symlinkSync(path.join(de, 'node_modules'), path.join(dir, 'node_modules'), 'junction');
  const a = await atemFalsa('127.0.0.1'), b = await atemFalsa('127.0.0.2');
  const p = spawn(process.execPath, ['--preserve-symlinks', 'ponte.js', '127.0.0.1'], { cwd: dir, env: { ...process.env, VMSLINK_REDES: '127.0.0.1/29', PORT: '9933' }, stdio: 'ignore' });
  const abre = async () => { for (let i = 0; i < 50; i++) { try { return await new Promise((ok, no) => { const w = new WebSocket('ws://127.0.0.1:9933/atem'); w.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'tally') w.tally = m; if (m.type === 'achados') w.achados = m; }); w.on('open', () => ok(w)); w.on('error', no); }); } catch { await espera(200); } } throw new Error('a ponte não abriu'); };
  try {
    const ws = []; for (let i = 0; i < 4; i++) ws.push(await abre()); const toca = (n, ip) => { for (let i = 0; i < n; i++) ws[i % 4].send(JSON.stringify({ type: 'connect', ip })); };
    for (let i = 0; i < 50 && !ws[0].tally?.connected; i++) await espera(100); await espera(500);
    assert.equal(a.vivas(), 1, '4 aparelhos na ponte usam uma conexão');
    const antes = a.pedidos(); toca(5, '127.0.0.1'); await espera(2500);
    assert.equal(a.vivas(), 1, `5 toques em conectar: ${a.vivas()} conexões`); assert.equal(a.pedidos(), antes, 'já conectada: tocar de novo não abre outra conexão'); assert(ws[0].tally.connected);
    toca(5, '127.0.0.2'); await espera(3000);
    assert.equal(a.vivas(), 0, 'trocou de ATEM: larga a antiga'); assert.equal(b.vivas(), 1, `ATEM nova com ${b.vivas()} conexões`); assert.equal(b.pedidos(), 1); assert(ws[0].tally.connected && ws[0].tally.atemIp === '127.0.0.2');
    let batidas = 0; const porta = net.createServer((c) => { batidas++; c.destroy(); }); await new Promise((ok) => porta.listen(8080, '127.0.0.2', ok)); ws[0].send(JSON.stringify({ type: 'achar', forca: true })); for (let i = 0; i < 100 && (!ws[0].achados?.em || ws[0].achados.rodando); i++) await espera(100); porta.close();
    assert(ws[0].achados.lista.some((x) => x.marca === 'atem' && x.host === '127.0.0.2'), 'a ATEM em uso aparece na lista'); assert.equal(batidas, 0, 'a busca não bate na ATEM em uso');
    toca(1, '127.0.0.1'); toca(1, '127.0.0.2'); toca(1, '127.0.0.1'); await espera(3000);
    assert.equal(a.vivas(), 1, 'vale o último toque'); assert.equal(b.vivas(), 0); assert(ws[0].tally.connected && ws[0].tally.atemIp === '127.0.0.1');
    toca(1, ''); await espera(2000); assert.equal(a.vivas() + b.vivas(), 0, 'sem IP: desliga'); assert(!ws[0].tally.connected);
    console.log('✓ conexões na ATEM: uma só com 4 aparelhos, toques repetidos, troca de ATEM, busca e desligar');
  } catch (e) { console.error('✕', e.message); process.exitCode = 1; } finally { p.kill(); a.fechar(); b.fechar(); fs.rmSync(raiz, { recursive: true, force: true }); process.exit(); }
})();
