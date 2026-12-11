// Teste de ponta a ponta com cartões e HDs simulados (pastas). Precisa do ffmpeg para gerar clips com timecode.
// Uso: npm test
const fs = require('fs');
const path = require('path');
const http = require('http');
const { execFileSync, spawn } = require('child_process');
const assert = require('assert');

const T = path.join(__dirname, 'tmp');
fs.rmSync(T, { recursive: true, force: true });
const VOL = path.join(T, 'Volumes');
const mk = (p) => fs.mkdirSync(p, { recursive: true });
['CARTAO_A', 'CARTAO_B', 'HD1', 'HD2', 'HD3'].forEach((v) => mk(path.join(VOL, v)));
const clip = (vol, name, tc, sec, fps = 24) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=1280x720:rate=${fps}`, '-t', String(sec), '-c:v', 'prores_ks', '-profile:v', '1', '-timecode', tc, path.join(VOL, vol, name)]);
clip('CARTAO_A', 'A001_12111530_C001.mov', '10:00:00:00', 2);
clip('CARTAO_A', 'A001_12111535_C002.mov', '10:05:00:00', 3);
clip('CARTAO_A', 'A001_12111540_C003.mov', '10:10:00:00', 1);
fs.writeFileSync(path.join(VOL, 'CARTAO_A', '.DS_Store'), 'x');
clip('CARTAO_B', 'B001_12111530_C001.mov', '10:00:00:00', 2);

// Registro: 2 RECs da câmera A por TC/prefixo (Bluetooth, sem clip), 1 da B pelo nome do clip, 1 REC sem arquivo.
const head = ['ID', 'Data ISO', 'Início', 'Projeto', 'Câmera ID', 'Prefixo do arquivo', 'Cena', 'Take', 'TC entrada', 'Clip', 'Bom take'];
const linhas = [head,
  ['r1', '2026-12-11', '15:30:02', 'Teste', 'A', 'A001', '1', '1', '10:00:00:01', '', 'Sim'],
  ['r2', '2026-12-11', '15:35:01', 'Teste', 'A', 'A001', '1', '2', '10:05:00:00', '', ''],
  ['r3', '2026-12-11', '15:30:00', 'Teste', 'B', 'B001', '1', '1', '', 'B001_12111530_C001', ''],
  ['r4', '2026-12-11', '16:00:00', 'Teste', 'A', 'A001', '2', '1', '11:00:00:00', '', ''],
];
const posted = [];
let sheetV45 = false;
const sheet = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (req.method === 'POST' && u.pathname === '/exec') {
    let b = ''; for await (const c of req) b += c;
    const d = JSON.parse(b);
    if (!d.row && !(sheetV45 && d.rows)) { res.writeHead(200); return res.end('<html>TypeError: Cannot read properties of undefined</html>'); }
    for (const row of d.rows || [d.row]) posted.push({ ...d, row });
    const hdr = d.columns.map((c) => c[1]); if (linhas[0].length < hdr.length || !linhas[0].includes('Conexão')) linhas[0] = [...new Set([...linhas[0], ...hdr])];
    for (const row of d.rows || [d.row]) linhas.push(linhas[0].map((h) => { const c = d.columns.find((x) => x[1] === h); return c ? String(row[c[0]] ?? '') : ''; }));
    res.writeHead(302, { Location: '/echo?gravado=1' }); return res.end();
  }
  if (u.searchParams.get('gravado')) return res.end('ok');
  if (u.pathname === '/exec') { res.writeHead(302, { Location: '/echo' + u.search }); return res.end(); }
  res.setHeader('Content-Type', 'application/json');
  if (u.searchParams.get('chave') !== 'abc123') return res.end('{"erro":"chave inválida"}');
  if (u.searchParams.get('abas')) return res.end(JSON.stringify({ abas: ['Teste'] }));
  if (u.searchParams.get('ler') !== 'Teste') return res.end('{"erro":"aba não encontrada"}');
  res.end(JSON.stringify({ linhas }));
}).listen(9933);

const PORT = 9944;
const srv = spawn(process.execPath, [path.join(__dirname, '..', 'descarga.js')], { env: { ...process.env, PORT, DESCARGA_VOLUMES: VOL, DESCARGA_DADOS: path.join(T, 'dados') }, stdio: 'inherit' });
fs.mkdirSync(path.join(T, 'dados'), { recursive: true });
const api = async (p, b) => { const r = await fetch(`http://localhost:${PORT}/api/${p}`, b === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const idle = async () => { for (;;) { const s = await api('estado'); if (s.progress.phase === 'parado' && !s.queue.length && !s.current) return s; await sleep(150); } };

(async () => {
  try {
    await sleep(600);
    const vols = (await api('volumes')).volumes;
    const cards = vols.filter((v) => v.isCard).map((v) => v.name).sort();
    assert.deepStrictEqual(cards, ['CARTAO_A', 'CARTAO_B']);
    assert.strictEqual(vols.find((v) => v.name === 'CARTAO_A').reel, 'A001');
    console.log('✓ cartões detectados', cards);

    await api('config', { sheetUrl: 'http://localhost:9933/exec', sheetKey: 'abc123' });
    assert.deepStrictEqual((await api('abas', {})).abas, ['Teste']);
    console.log('✓ Google Planilhas (simulado): chave e abas');

    // Mac com 2 portas: só HD1 agora
    await api('descarregar', { cards: [{ path: path.join(VOL, 'CARTAO_A') }, { path: path.join(VOL, 'CARTAO_B') }], dests: [path.join(VOL, 'HD1')], project: 'Teste', date: '2026-12-11' });
    let s = await idle();
    assert.strictEqual(s.progress.lastStatus, 'ok', s.progress.msg);
    const fA = path.join(VOL, 'HD1', 'Teste', '2026-12-11', 'CAM_A', 'A001');
    assert.ok(fs.existsSync(path.join(fA, 'A001_12111535_C002.mov')));
    assert.ok(!fs.existsSync(path.join(fA, '.DS_Store')));
    const mhl = fs.readdirSync(path.join(fA, 'ascmhl'));
    assert.ok(mhl.includes('ascmhl_chain.xml') && mhl.some((f) => /^0001_A001_.*\.mhl$/.test(f)), mhl.join());
    console.log('✓ descarga em 1 HD com MHL', mhl);

    // Backup depois para HD2 e HD3 juntos
    const h = await api('descargas');
    await api('backup', { ids: h.offloads.map((o) => o.id), dests: [path.join(VOL, 'HD2'), path.join(VOL, 'HD3')] });
    s = await idle();
    assert.strictEqual(s.progress.lastStatus, 'ok', s.progress.msg);
    const h2 = await api('descargas');
    assert.ok(h2.offloads.every((o) => o.dests.length === 3 && o.dests.every((d) => d.ok)));
    console.log('✓ backup para HD2 + HD3 conferido com o hash do cartão');

    // Repetir a descarga: arquivos já existem → só confere, não sobrescreve
    await api('descarregar', { cards: [{ path: path.join(VOL, 'CARTAO_B') }], dests: [path.join(VOL, 'HD1')], project: 'Teste', date: '2026-12-11' });
    s = await idle(); assert.strictEqual(s.progress.lastStatus, 'ok');
    assert.ok(fs.readdirSync(path.join(VOL, 'HD1', 'Teste', '2026-12-11', 'CAM_B', 'B001', 'ascmhl')).some((f) => f.startsWith('0002_')));
    console.log('✓ descarga repetida só confere (MHL geração 0002)');

    // Arquivo corrompido no destino é detectado
    const bad = path.join(VOL, 'HD2', 'Teste', '2026-12-11', 'CAM_A', 'A001', 'A001_12111540_C003.mov');
    const buf = fs.readFileSync(bad); buf[buf.length - 10] ^= 0xff; fs.writeFileSync(bad, buf);
    await api('descarregar', { cards: [{ path: path.join(VOL, 'CARTAO_A') }], dests: [path.join(VOL, 'HD2')], project: 'Teste', date: '2026-12-11' });
    s = await idle();
    assert.strictEqual(s.progress.lastStatus, 'com erros');
    assert.ok(s.progress.errors.some((e) => /hash diferente/.test(e)), s.progress.errors.join());
    console.log('✓ arquivo corrompido detectado:', s.progress.errors[0]);
    buf[buf.length - 10] ^= 0xff; fs.writeFileSync(bad, buf);
    await api('descarregar', { cards: [{ path: path.join(VOL, 'CARTAO_A') }], dests: [path.join(VOL, 'HD2')], project: 'Teste', date: '2026-12-11' });
    s = await idle(); assert.strictEqual(s.progress.lastStatus, 'ok');

    // Logger: cruzamento
    const d = await api('dia', { date: '2026-12-11', project: 'Teste' });
    const by = Object.fromEntries(d.rows.filter((r) => r.isClip).map((r) => [r.name, r]));
    assert.strictEqual(by.A001_12111530_C001.matchHow, 'timecode'); assert.strictEqual(by.A001_12111530_C001.take, '1'); assert.strictEqual(by.A001_12111530_C001.good, 'Sim');
    assert.strictEqual(by.A001_12111535_C002.take, '2');
    assert.strictEqual(by.B001_12111530_C001.matchHow, 'nome do clip');
    assert.ok(!by.A001_12111540_C003.matchHow);
    assert.strictEqual(by.A001_12111535_C002.tcIn, '10:05:00:00'); assert.strictEqual(by.A001_12111535_C002.tcOut, '10:05:03:00');
    assert.strictEqual(by.A001_12111535_C002.codec, 'ProRes 422 LT');
    assert.deepStrictEqual(d.orphanRecs.map((x) => x.id), ['r4']);
    assert.strictEqual(d.totals.verified, d.totals.files);
    console.log('✓ logger cruzou', d.totals, d.warnings);

    // Gravou sem o CineLink: cria o registro a partir do arquivo e grava na planilha
    const g = await api('gerar-registro', { date: '2026-12-11', project: 'Teste' });
    assert.strictEqual(g.created, 1); assert.strictEqual(g.sent, 1, g.errors.join());
    const row = posted[0].row;
    assert.strictEqual(posted[0].sheet, 'Teste'); assert.strictEqual(row.clip, 'A001_12111540_C003'); assert.strictEqual(row.prefix, 'A001'); assert.strictEqual(row.tcIn, '10:10:00:00'); assert.strictEqual(row.conn, 'Arquivo');
    assert.ok(posted[0].columns.some((c) => c[1] === 'Prefixo do arquivo'));
    const mt = fs.statSync(path.join(VOL, 'CARTAO_A', 'A001_12111540_C003.mov')).mtime;
    assert.strictEqual(Date.parse(row.startIso), Math.floor(mt.getTime() / 1000) * 1000 - 1000 + (mt.getTime() % 1000));
    const d2 = await api('dia', { date: '2026-12-11', project: 'Teste' });
    assert.strictEqual(d2.rows.find((r) => r.name === 'A001_12111540_C003').matchHow, 'gerado do arquivo');
    assert.strictEqual(d2.totals.matched, 4);
    assert.strictEqual((await api('gerar-registro', { date: '2026-12-11', project: 'Teste' })).created, 0);
    console.log('✓ registro gerado dos arquivos e gravado na planilha:', row.clip, row.start, '→', row.end);

    // Script v45: envio em lote numa chamada só
    sheetV45 = true; const n0 = posted.length;
    const reg = require('../lib/registro');
    const rb = await reg.sendRows('http://localhost:9933/exec', 'Teste', [{ id: 'x1', clip: 'X1' }, { id: 'x2', clip: 'X2' }]);
    assert.ok(rb.batch && rb.sent === 2 && posted.length === n0 + 2);
    console.log('✓ envio em lote (script v45) e reserva linha a linha (v44)');

    const r = await api('relatorio', { date: '2026-12-11', project: 'Teste' });
    assert.strictEqual(r.copiedTo.length, 3);
    const pdf = await (await fetch(`http://localhost:${PORT}${r.pdf}`)).arrayBuffer();
    assert.ok(Buffer.from(pdf).subarray(0, 4).toString() === '%PDF');
    console.log('✓ relatório PDF + CSV salvo em', r.copiedTo.length, 'HDs');
    console.log('\nTUDO OK');
  } catch (e) { console.error('✗', e); process.exitCode = 1; }
  srv.kill(); sheet.close();
})();
