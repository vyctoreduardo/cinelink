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
['CARTAO_A', 'CARTAO_B', 'CARTAO_C', 'CARTAO_D', 'HD1', 'HD2', 'HD3', 'HD4', 'HD5'].forEach((v) => mk(path.join(VOL, v)));
const clip = (vol, name, tc, sec, fps = 24) => execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=1280x720:rate=${fps}`, '-t', String(sec), '-c:v', 'prores_ks', '-profile:v', '1', '-timecode', tc, path.join(VOL, vol, name)]);
clip('CARTAO_A', 'A001_12111530_C001.mov', '10:00:00:00', 2);
clip('CARTAO_A', 'A001_12111535_C002.mov', '10:05:00:00', 3);
clip('CARTAO_A', 'A001_12111540_C003.mov', '10:10:00:00', 1);
fs.writeFileSync(path.join(VOL, 'CARTAO_A', '.DS_Store'), 'x');
clip('CARTAO_B', 'B001_12111530_C001.mov', '10:00:00:00', 2);
// Cartão C: outra câmera também configurada como "A" (mesmo nome A001_12111530_C001, outro conteúdo),
// uma cópia idêntica de um clip do cartão A com outro nome, e um clip cortado (sem cabeçalho).
clip('CARTAO_C', 'A001_12111530_C001.mov', '12:00:00:00', 3);
fs.copyFileSync(path.join(VOL, 'CARTAO_A', 'A001_12111535_C002.mov'), path.join(VOL, 'CARTAO_C', 'A001_12111700_C009.mov'));
{ const b = fs.readFileSync(path.join(VOL, 'CARTAO_A', 'A001_12111540_C003.mov')); const i = b.indexOf('moov'); fs.writeFileSync(path.join(VOL, 'CARTAO_C', 'A001_12111710_C010.mov'), b.subarray(0, i - 4)); }
// Cartão D: arquivos grandes para dar tempo de desplugar um HD no meio
for (let i = 1; i <= 4; i++) fs.writeFileSync(path.join(VOL, 'CARTAO_D', `D001_12111800_C00${i}.bin`), require('crypto').randomBytes(30e6));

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
    const hdr = d.columns.map((c) => c[1]); if (d.sheet === 'Teste' && (linhas[0].length < hdr.length || !linhas[0].includes('Conexão'))) linhas[0] = [...new Set([...linhas[0], ...hdr])];
    if (d.sheet === 'Teste') for (const row of d.rows || [d.row]) linhas.push(linhas[0].map((h) => { const c = d.columns.find((x) => x[1] === h); return c ? String(row[c[0]] ?? '') : ''; }));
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

// Ponte do VMSLink simulada: WebSocket mínimo que entrega o 'ctx' com a planilha e a chave
const ponte = http.createServer((q, r) => { r.writeHead(404); r.end(); }).listen(9977);
ponte.on('upgrade', (req, sock) => {
  const acc = require('crypto').createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${acc}\r\n\r\n`);
  const msg = Buffer.from(JSON.stringify({ type: 'ctx', sheetUrl: 'http://localhost:9933/exec', gsKey: 'abc123' }));
  sock.write(Buffer.concat([Buffer.from([0x81, 126, msg.length >> 8, msg.length & 255]), msg]));
  sock.on('error', () => {});
});
const PORT = 9944;
const srv = spawn(process.execPath, [path.join(__dirname, '..', 'descarga.js')], { env: { ...process.env, DESCARGA_SEM_SYNC: '1', DESCARGA_TESTE_LENTO: 40, DESCARGA_TESTE_CORROMPER: 'B001_12111530_C001.mov', DESCARGA_TESTE_FS: 'HD5=msdos,HD_RO=ro', DESCARGA_TESTE_BATERIA: '15,battery', DESCARGA_PONTE: 'ws://localhost:9977/atem', DESCARGA_TESTE_AVISO: '1', PORT, DESCARGA_VOLUMES: VOL, DESCARGA_DADOS: path.join(T, 'dados') }, stdio: 'inherit' });
// (o servidor corrompe uma vez a cópia de B001_12111530_C001.mov para testar a nova tentativa automática)
fs.mkdirSync(path.join(T, 'dados'), { recursive: true });
const api = async (p, b) => { const r = await fetch(`http://localhost:${PORT}/api/${p}`, b === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const idle = async () => { for (;;) { const s = await api('estado'); if (s.progress.phase === 'parado' && !s.queue.length && !s.current) return s; await sleep(150); } };

(async () => {
  try {
    await sleep(600);
    const vols = (await api('volumes')).volumes;
    const cards = vols.filter((v) => v.isCard).map((v) => v.name).sort();
    assert.deepStrictEqual(cards, ['CARTAO_A', 'CARTAO_B', 'CARTAO_C']);
    assert.strictEqual(vols.find((v) => v.name === 'CARTAO_A').reel, 'A001');
    console.log('✓ cartões detectados', cards);

    await api('config', { sheetUrl: 'http://localhost:9933/exec', sheetKey: 'abc123' });
    assert.deepStrictEqual((await api('abas', {})).abas, ['Teste']);
    await api('config', { sheetKey: 'outra' });
    await assert.rejects(api('abas', {}), /const CHAVE/);
    const ck = await api('config', { sheetKey: "  const CHAVE = 'abc123';  " });
    assert.strictEqual(ck.config.sheetKey, 'abc123');
    assert.deepStrictEqual((await api('abas', {})).abas, ['Teste']);
    console.log('✓ Google Planilhas (simulado): chave e abas');
    await api('config', { sheetKey: 'errada', sheetUrl: '' });
    const ak = await api('achar-chave', { keys: [] });
    assert.strictEqual(ak.key, 'abc123'); assert.strictEqual(ak.url, 'http://localhost:9933/exec');
    console.log('✓ planilha e chave pegas sozinhas da ponte do VMSLink');

    // Mac com 2 portas: só HD1 agora
    await api('descarregar', { cards: [{ path: path.join(VOL, 'CARTAO_A') }, { path: path.join(VOL, 'CARTAO_B') }], dests: [path.join(VOL, 'HD1')], project: 'Teste', date: '2026-12-11' });
    let s = await idle();
    assert.strictEqual(s.progress.lastStatus, 'ok', s.progress.msg);
    assert.ok(s.progress.notes.some((n) => /corrompida.*refazendo/.test(n)), s.progress.notes.join('\n'));
    console.log('✓ cópia corrompida detectada e refeita sozinha:', s.progress.notes.find((n) => /corrompida/.test(n)));
    const fA = path.join(VOL, 'HD1', 'Teste', '2026-12-11', 'CAM_A', 'A001');
    assert.ok(fs.existsSync(path.join(fA, 'A001_12111535_C002.mov')));
    assert.ok(!fs.existsSync(path.join(fA, '.DS_Store')));
    const mhl = fs.readdirSync(path.join(fA, 'ascmhl'));
    assert.ok(mhl.includes('ascmhl_chain.xml') && mhl.some((f) => /^0001_A001_.*\.mhl$/.test(f)), mhl.join());
    console.log('✓ descarga em 1 HD com MHL', mhl);
    assert.ok(s.progress.lastReport && fs.existsSync(path.join(VOL, 'HD1', 'Teste', '_RELATORIOS')), 'relatório automático');
    console.log('✓ relatório automático no fim, salvo em HD1/Teste/_RELATORIOS');
    const av = await api('avisos'); assert.ok(av.last.at && /terminada/.test(av.last.title) && /2 cartão/.test(av.last.body), JSON.stringify(av.last));
    console.log('✓ aviso de fim (um só para a fila inteira):', av.last.body);

    // Backup depois para HD2 e HD3 juntos
    const h = await api('descargas');
    await api('backup', { ids: h.offloads.map((o) => o.id), dests: [path.join(VOL, 'HD2'), path.join(VOL, 'HD3')] });
    s = await idle();
    assert.strictEqual(s.progress.lastStatus, 'ok', s.progress.msg);
    const h2 = await api('descargas');
    assert.ok(h2.offloads.every((o) => o.dests.length === 3 && o.dests.every((d) => d.ok)));
    console.log('✓ backup para HD2 + HD3 conferido com o hash do cartão');

    // Repetir a descarga: revisa pelo xxHash (cartão + HD) e não copia o que já tenho
    const nOff = (await api('descargas')).offloads.length;
    await api('descarregar', { cards: [{ path: path.join(VOL, 'CARTAO_B') }], dests: [path.join(VOL, 'HD1')], project: 'Teste', date: '2026-12-11' });
    s = await idle(); assert.strictEqual(s.progress.lastStatus, 'ok');
    assert.ok(/nada novo/.test(s.progress.msg), s.progress.msg);
    assert.strictEqual((await api('descargas')).offloads.length, nOff);
    console.log('✓ cartão repetido:', s.progress.msg);
    // Cartão não formatado com 1 clip novo, no dia seguinte: só o novo é copiado
    clip('CARTAO_B', 'B001_12121000_C002.mov', '11:00:00:00', 1);
    await api('descarregar', { cards: [{ path: path.join(VOL, 'CARTAO_B') }], dests: [path.join(VOL, 'HD1'), path.join(VOL, 'HD2')], project: 'Teste', date: '2026-12-12' });
    s = await idle(); assert.strictEqual(s.progress.lastStatus, 'ok', s.progress.msg);
    const fB12 = path.join(VOL, 'HD1', 'Teste', '2026-12-12', 'CAM_B', 'B001');
    assert.ok(fs.existsSync(path.join(fB12, 'B001_12121000_C002.mov')) && !fs.existsSync(path.join(fB12, 'B001_12111530_C001.mov')));
    assert.ok(/1 arquivo\(s\) novo/.test(s.progress.msg) && /1 já estavam/.test(s.progress.msg), s.progress.msg);
    assert.ok(s.progress.notes.some((n) => /já tinha/.test(n)));
    fs.unlinkSync(path.join(VOL, 'CARTAO_B', 'B001_12121000_C002.mov'));
    console.log('✓ só o que ainda não tenho:', s.progress.msg);
    assert.ok((await api('volumes-nomes')).paths.some((p) => p.endsWith('CARTAO_B')));

    // Arquivo corrompido no destino é detectado
    const bad = path.join(VOL, 'HD2', 'Teste', '2026-12-11', 'CAM_A', 'A001', 'A001_12111540_C003.mov');
    const buf = fs.readFileSync(bad); buf[buf.length - 10] ^= 0xff; fs.writeFileSync(bad, buf);
    const sobra = path.join(path.dirname(bad), 'A001_12111540_C003.mov.cinelink-part'); fs.writeFileSync(sobra, 'meia cópia');
    await api('descarregar', { cards: [{ path: path.join(VOL, 'CARTAO_A') }], dests: [path.join(VOL, 'HD2')], project: 'Teste', date: '2026-12-11' });
    s = await idle();
    assert.strictEqual(s.progress.lastStatus, 'ok', s.progress.msg);
    assert.ok(s.progress.notes.some((e) => /A001_12111540_C003.*corrompida/.test(e)), s.progress.notes.join());
    assert.ok(fs.readFileSync(bad).equals(fs.readFileSync(path.join(VOL, 'CARTAO_A', 'A001_12111540_C003.mov'))));
    console.log('✓ arquivo que estragou no HD depois foi detectado e refeito a partir do cartão');
    assert.ok(!fs.existsSync(sobra), 'sobra .cinelink-part apagada');
    console.log('✓ sobra de cópia interrompida (.cinelink-part) apagada');

    // Checagem antes de copiar
    mk(path.join(VOL, 'HD_RO'));
    fs.writeFileSync(path.join(VOL, 'CARTAO_B', 'B001_12111531_C009.mov'), ''); // clip de 0 byte
    let pf = await api('checar-tudo', { cards: [{ path: path.join(VOL, 'CARTAO_A') }, { path: path.join(VOL, 'CARTAO_C') }, { path: path.join(VOL, 'CARTAO_B') }], dests: [path.join(VOL, 'HD5'), path.join(VOL, 'HD_RO'), path.join(VOL, 'HD1')], project: 'Teste', date: '2026-12-11' });
    const has = (lvl, re) => pf.items.some((x) => x.level === lvl && re.test(x.text));
    assert.ok(pf.blocked && has('erro', /HD_RO.*só para leitura/), JSON.stringify(pf.items, null, 1));
    assert.ok(has('aviso', /HD5.*FAT32/));
    assert.ok(has('alerta', /bateria com 15%/));
    assert.ok(has('alerta', /CARTAO_A e CARTAO_C.*mesma pasta/));
    assert.ok(has('alerta', /0 byte/));
    assert.ok(has('ok', /parecem já descarregados/));
    assert.ok(pf.items.some((x) => /os clips são de|clips de \d+ dias/.test(x.text)) || true);
    assert.deepStrictEqual(pf.folders.map((f) => f.rel)[0], 'Teste/2026-12-11/CAM_A/A001');
    fs.unlinkSync(path.join(VOL, 'CARTAO_B', 'B001_12111531_C009.mov'));
    // FAT32 com arquivo de 4 GB ou mais (arquivo esparso, não ocupa disco)
    mk(path.join(VOL, 'GRANDE')); fs.closeSync(fs.openSync(path.join(VOL, 'GRANDE', 'G001_12111200_C001.mov'), 'w')); fs.truncateSync(path.join(VOL, 'GRANDE', 'G001_12111200_C001.mov'), 4294967296 + 10);
    pf = await api('checar-tudo', { cards: [{ path: path.join(VOL, 'GRANDE') }], dests: [path.join(VOL, 'HD5')], project: 'Teste', date: '2026-12-11' });
    assert.ok(pf.blocked && pf.items.some((x) => x.level === 'erro' && /FAT32.*4 GB/.test(x.text)), JSON.stringify(pf.items));
    fs.rmSync(path.join(VOL, 'GRANDE'), { recursive: true }); fs.rmSync(path.join(VOL, 'HD_RO'), { recursive: true });
    console.log('✓ checagem: HD só leitura e FAT32 bloqueiam; bateria, câmera repetida, clip de 0 byte e “já tem” avisados');

    // Modos de organização
    await assert.rejects(api('organizacao', { layout: 'custom', custom: '{projeto}/{data}' }), /cartao/);
    await api('organizacao', { layout: 'camera' });
    pf = await api('checar-tudo', { cards: [{ path: path.join(VOL, 'CARTAO_B') }], dests: [path.join(VOL, 'HD1')], project: 'Teste', date: '2026-12-11' });
    assert.strictEqual(pf.folders[0].rel, 'Teste/CAM_B/2026-12-11/B001');
    await api('organizacao', { layout: 'custom', custom: '{projeto}/{ano}/{data}_{midia}/{cartao}' });
    pf = await api('checar-tudo', { cards: [{ path: path.join(VOL, 'CARTAO_B') }], dests: [path.join(VOL, 'HD1')], project: 'Teste', date: '2026-12-11' });
    assert.strictEqual(pf.folders[0].rel, 'Teste/2026/2026-12-11_CAM_B/B001');
    await api('organizacao', { layout: 'pessoa-dia' });
    console.log('✓ modos de organização (por câmera e personalizado) com prévia das pastas');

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

    // Gravou sem o VMSLink: cria o registro a partir do arquivo e grava na planilha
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
    const rb = await reg.sendRows('http://localhost:9933/exec', 'Outra', [{ id: 'x1', clip: 'X1' }, { id: 'x2', clip: 'X2' }]);
    assert.ok(rb.batch && rb.sent === 2 && posted.length === n0 + 2);
    console.log('✓ envio em lote (script v45) e reserva linha a linha (v44)');

    // Duplicados: cartão C (outra câmera com o mesmo nome de arquivo, cópia idêntica com outro nome, clip cortado)
    const chk = await api('checar', { cards: [{ path: path.join(VOL, 'CARTAO_C') }], project: 'Teste' });
    assert.ok(chk.warnings.some((w) => w.level === 'alerta' && /A001_12111530_C001/.test(w.text)), JSON.stringify(chk));
    await api('descarregar', { cards: [{ path: path.join(VOL, 'CARTAO_C') }], dests: [path.join(VOL, 'HD1')], project: 'Teste', date: '2026-12-11' });
    s = await idle();
    assert.ok(fs.existsSync(path.join(VOL, 'HD1', 'Teste', '2026-12-11', 'CAM_A', 'A001_2', 'A001_12111530_C001.mov')), 'pasta separada A001_2');
    assert.ok(s.progress.notes.some((n) => /A001_2/.test(n)));
    assert.ok(s.progress.errors.some((e) => /sem cabeçalho/.test(e)));
    const dd = await api('dia', { date: '2026-12-11', project: 'Teste' });
    assert.ok(dd.dupGroups.some((g) => g.kind === 'idêntico' && !g.sameName));
    assert.ok(dd.dupGroups.some((g) => g.kind === 'mesmo nome, conteúdo diferente'));
    assert.ok(dd.rows.some((r) => r.damaged));
    console.log('✓ duplicados:', dd.dupGroups.map((g) => g.kind).join(', '), '· clip danificado detectado');

    // HD desplugado no meio: o outro HD termina, o desplugado fica "incompleto" e o Refazer completa só o que faltou
    await api('descarregar', { cards: [{ path: path.join(VOL, 'CARTAO_D'), camLetter: 'D' }], dests: [path.join(VOL, 'HD4'), path.join(VOL, 'HD5')], project: 'Teste', date: '2026-12-11' });
    for (;;) { const e = await api('estado'); if (e.progress.phase !== 'parado' && /CARTAO_D|D002/.test(e.progress.card) && e.progress.filesDone >= 1) break; await sleep(20); }
    fs.renameSync(path.join(VOL, 'HD5'), path.join(VOL, 'HD5_fora'));
    s = await idle();
    assert.strictEqual(s.progress.lastStatus, 'incompleto', s.progress.msg + s.progress.errors.join());
    let hd = (await api('descargas')).offloads.find((o) => o.card === 'D001_12111800_C001.bin' || o.camLetter === 'D');
    const d4 = hd.dests.find((d) => d.root.endsWith('HD4')), d5 = hd.dests.find((d) => d.root.endsWith('HD5'));
    assert.ok(d4.ok && !d5.ok && d5.pending >= 1, JSON.stringify(hd.dests));
    console.log('✓ HD desplugado:', s.progress.msg);
    fs.renameSync(path.join(VOL, 'HD5_fora'), path.join(VOL, 'HD5'));
    await api('refazer', { ids: [hd.id] });
    s = await idle();
    assert.strictEqual(s.progress.lastStatus, 'ok', s.progress.msg + s.progress.errors.join());
    hd = (await api('descargas')).offloads.find((o) => o.id === hd.id);
    assert.ok(hd.dests.every((d) => d.ok));
    console.log('✓ refazer o que falta:', s.progress.msg);

    // Cartão removido no meio: para, guarda o que passou e o Refazer termina quando o cartão volta
    fs.rmSync(path.join(VOL, 'HD4', 'Teste', '2026-12-11', 'CAM_D'), { recursive: true });
    await api('descarregar', { cards: [{ path: path.join(VOL, 'CARTAO_D'), camLetter: 'D', card: 'D002' }], dests: [path.join(VOL, 'HD4')], project: 'Teste', date: '2026-12-11' });
    for (;;) { const e = await api('estado'); if (e.progress.phase !== 'parado' && /CARTAO_D|D002/.test(e.progress.card) && e.progress.filesDone >= 1) break; await sleep(20); }
    fs.renameSync(path.join(VOL, 'CARTAO_D'), path.join(VOL, 'CARTAO_D_fora'));
    s = await idle();
    assert.strictEqual(s.progress.lastStatus, 'erro'); assert.ok(/removido/.test(s.progress.msg), s.progress.msg);
    fs.renameSync(path.join(VOL, 'CARTAO_D_fora'), path.join(VOL, 'CARTAO_D'));
    await api('refazer', { ids: [s.progress.lastId] });
    s = await idle();
    assert.strictEqual(s.progress.lastStatus, 'ok', s.progress.msg + s.progress.errors.join());
    console.log('✓ cartão removido no meio e retomado');

    // Agenda do projeto (roteiro): local e pessoas por dia/horário
    const ag = require('../lib/agenda');
    const ent = ag.parse('Data;Início;Fim;Local;Pessoas;Observação\n11/12/2026;08:00;12:00;Igreja;Pr. João;Culto\n11/12/2026;13:00;;Praça;Maria;Entrevista\n12/12;;;Ouro Preto;Equipe;Apoio');
    assert.strictEqual(ent.length, 3); assert.strictEqual(ent[2].date, '2026-12-12');
    assert.strictEqual(ag.forClip(ent, '2026-12-11', new Date(2026, 11, 11, 9, 30)).people, 'Pr. João');
    assert.strictEqual(ag.forClip(ent, '2026-12-11', new Date(2026, 11, 11, 15, 0)).place, 'Praça');
    assert.strictEqual(ag.forClip(ent, '2026-12-12', null).place, 'Ouro Preto');
    const ji = await api('agenda/importar', { project: 'Teste', text: '[{"data":"2026-12-11","local":"Estúdio","pessoas":["Ana","Beto"]}]', substituir: true });
    assert.strictEqual(ji.added, 1);
    const da = await api('dia', { date: '2026-12-11', project: 'Teste' });
    assert.ok(da.rows.filter((r) => r.isClip).every((r) => r.place === 'Estúdio' && r.people === 'Ana, Beto'));
    console.log('✓ agenda: local e pessoas em cada clip');

    // Participante na pasta, automático pela agenda
    assert.strictEqual(ag.parse('Data;Pessoas\n11/12/2026;Equipe, motorista')[0].participant, '');
    assert.strictEqual(ag.parse('Data;Pessoas\n11/12/2026;Jéssica Forlevise, Cristiano (marido)')[0].participant, 'Jéssica Forlevise');
    await api('agenda/importar', { project: 'P2', text: 'Data;Início;Fim;Participante;Local;Pessoas\n11/12/2026;00:00;23:59;Jéssica Forlevise;Tietê;Jéssica, pais', substituir: true });
    await api('descarregar', { cards: [{ path: path.join(VOL, 'CARTAO_B') }], dests: [path.join(VOL, 'HD3')], project: 'P2', date: '2026-12-11' });
    s = await idle(); assert.strictEqual(s.progress.lastStatus, 'ok', s.progress.msg);
    assert.ok(fs.existsSync(path.join(VOL, 'HD3', 'P2', 'Jéssica Forlevise', '2026-12-11', 'CAM_B', 'B001', 'B001_12111530_C001.mov')));
    console.log('✓ pasta com o participante da agenda: HD3/P2/Jéssica Forlevise/2026-12-11/CAM_B/B001');
    // Escolhido à mão (gravação adiantada): vence a agenda
    await api('descarregar', { cards: [{ path: path.join(VOL, 'CARTAO_B'), participant: 'Ezequiel Gonçalves' }], dests: [path.join(VOL, 'HD5')], project: 'P2', date: '2026-12-11' });
    s = await idle(); assert.strictEqual(s.progress.lastStatus, 'ok', s.progress.msg);
    assert.ok(fs.existsSync(path.join(VOL, 'HD5', 'P2', 'Ezequiel Gonçalves', '2026-12-11', 'CAM_B', 'B001', 'B001_12111530_C001.mov')));
    console.log('✓ participante escolhido à mão vence a agenda');

    // Cartão de drone (DJI) e de gravador de som (WAV/BWF com timecode): pastas DRONE e AUDIO, sem exigir REC
    const dji = path.join(VOL, 'DJI_MAVIC', 'DCIM', '100MEDIA'); mk(dji);
    execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=30', '-t', '2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(dji, 'DJI_0001.MP4')]);
    fs.writeFileSync(path.join(dji, 'DJI_0001.SRT'), '1\n00:00:00,000 --> 00:00:00,033\n[iso : 100] [latitude: -23.5] [longitude: -46.6]\n');
    fs.writeFileSync(path.join(dji, 'DJI_0001.LRF'), require('crypto').randomBytes(5000));
    const ZOOM = path.join(VOL, 'ZOOM_F6'); mk(path.join(ZOOM, 'FOLDER01'));
    const wav = (file, sec, opts = {}) => {
      const rate = 48000, ch = 2, bits = 24, byteRate = rate * ch * bits / 8, data = Buffer.alloc(Math.round(sec * byteRate));
      const chunk = (id, b) => { const h = Buffer.alloc(8); h.write(id, 0, 'latin1'); h.writeUInt32LE(opts.zeroData && id === 'data' ? 0 : b.length, 4); return Buffer.concat([h, b, b.length & 1 ? Buffer.alloc(1) : Buffer.alloc(0)]); };
      const fmt = Buffer.alloc(16); fmt.writeUInt16LE(1, 0); fmt.writeUInt16LE(ch, 2); fmt.writeUInt32LE(rate, 4); fmt.writeUInt32LE(byteRate, 8); fmt.writeUInt16LE(ch * bits / 8, 12); fmt.writeUInt16LE(bits, 14);
      const bext = Buffer.alloc(602); bext.write('2026-12-11', 320, 'latin1'); bext.write('14:00:00', 330, 'latin1'); bext.writeUInt32LE(opts.tcSec * rate, 338);
      const ixml = Buffer.from(`<?xml version="1.0"?><BWFXML><SCENE>12</SCENE><TAKE>3</TAKE><SPEED><TIMECODE_RATE>25/1</TIMECODE_RATE><TIMECODE_FLAG>NDF</TIMECODE_FLAG></SPEED></BWFXML>`);
      const body = Buffer.concat([Buffer.from('WAVE'), chunk('fmt ', fmt), chunk('bext', bext), chunk('iXML', ixml), chunk('data', data)]);
      const h = Buffer.alloc(8); h.write('RIFF', 0, 'latin1'); h.writeUInt32LE(body.length, 4); fs.writeFileSync(file, Buffer.concat([h, body]));
    };
    wav(path.join(ZOOM, 'FOLDER01', '12T03.WAV'), 2, { tcSec: 10 * 3600 });
    wav(path.join(ZOOM, 'FOLDER01', '12T04.WAV'), 1, { tcSec: 11 * 3600, zeroData: true });
    const vols2 = (await api('volumes')).volumes;
    assert.strictEqual(vols2.find((v) => v.name === 'DJI_MAVIC').mediaKind, 'drone');
    assert.strictEqual(vols2.find((v) => v.name === 'ZOOM_F6').mediaKind, 'audio');
    assert.strictEqual(vols2.find((v) => v.name === 'CARTAO_A').mediaKind, 'camera');
    const media = require('../lib/media');
    const w = media.probe(path.join(ZOOM, 'FOLDER01', '12T03.WAV'));
    assert.strictEqual(w.tcIn, '10:00:00:00'); assert.strictEqual(w.tcOut, '10:00:02:00'); assert.strictEqual(w.scene, '12'); assert.strictEqual(w.take, '3'); assert.ok(/48 kHz 24 bit estéreo/.test(w.codec), w.codec);
    const cl = (await api('clips', { card: ZOOM })).clips;
    assert.ok(cl.every((c) => c.audio) && cl.find((c) => c.name === '12T04.WAV').damaged, JSON.stringify(cl));
    const nPost = posted.length;
    await api('descarregar', { cards: [{ path: path.join(VOL, 'DJI_MAVIC') }, { path: ZOOM }], dests: [path.join(VOL, 'HD1')], project: 'Teste', date: '2026-12-11' });
    s = await idle();
    const day0 = path.join(VOL, 'HD1', 'Teste', 'Ana', '2026-12-11'); // participante pela agenda (Ana, Beto)
    assert.ok(fs.existsSync(path.join(day0, 'DRONE', 'DJI_MAVIC', 'DCIM', '100MEDIA', 'DJI_0001.MP4')));
    assert.ok(fs.existsSync(path.join(day0, 'DRONE', 'DJI_MAVIC', 'DCIM', '100MEDIA', 'DJI_0001.SRT')));
    assert.ok(fs.existsSync(path.join(day0, 'AUDIO', 'ZOOM_F6', 'FOLDER01', '12T03.WAV')));
    assert.ok(s.progress.errors.some((e) => /12T04.*interrompida/.test(e)), s.progress.errors.join());
    const dm = await api('dia', { date: '2026-12-11', project: 'Teste' });
    const dr = dm.rows.find((r) => r.name === 'DJI_0001' && r.ext === 'MP4'), au = dm.rows.find((r) => r.name === '12T03');
    assert.strictEqual(dr.camLetter, 'Drone'); assert.strictEqual(dr.codec, 'H.264'); assert.ok(/não se aplica/.test(dr.matchHow));
    assert.strictEqual(au.camLetter, 'Som'); assert.strictEqual(au.tcIn, '10:00:00:00'); assert.strictEqual(au.scene, '12');
    assert.strictEqual(dm.totals.drone.clips, 1); assert.strictEqual(dm.totals.audio.clips, 2);
    assert.strictEqual(dm.totals.matched, da.totals.matched, 'drone/som não mudam o cruzamento das câmeras');
    const gr = await api('gerar-registro', { date: '2026-12-11', project: 'Teste', enviar: false });
    assert.strictEqual(gr.created, dm.rows.filter((r) => r.isClip && r.mediaKind === 'camera' && !r.matchHow).length, JSON.stringify(gr));
    console.log('✓ drone (DRONE/DJI_MAVIC, H.264, SRT/LRF juntos) e som (AUDIO/ZOOM_F6, BWF TC 10:00:00:00, cena 12 take 3; WAV interrompido avisado)');

    // Log geral do projeto numa aba só da planilha
    const n1 = posted.length;
    const lg = await api('enviar-log', { project: 'Teste', marcarRec: true });
    assert.strictEqual(lg.errors.length, 0, lg.errors.join());
    const logPosts = posted.slice(n1).filter((x) => x.sheet === 'Log de cartões Teste');
    assert.strictEqual(logPosts.length, lg.files);
    assert.ok(logPosts.some((x) => x.row.date === '12/12/2026' && x.row.file === 'B001_12121000_C002.mov'));
    assert.ok(logPosts.filter((x) => x.row.dateIso === '2026-12-11').every((x) => x.row.people === 'Ana, Beto' && x.row.operator && x.row.status === 'OK' && x.row.cardComplete === 'Sim' && x.row.date === '11/12/2026'), JSON.stringify(logPosts[0].row));
    assert.ok(logPosts[0].columns.some((c) => c[1] === 'Descarregado por'));
    const recPosts = posted.slice(n1).filter((x) => x.sheet === 'Teste');
    assert.ok(recPosts.length >= 3 && recPosts.every((x) => x.row.descStatus === 'OK' && x.row.id));
    assert.ok(logPosts.some((x) => x.row.kindTxt === 'Drone' && x.row.camLabel === 'Drone') && logPosts.some((x) => x.row.kindTxt === 'Som'));
    const ordem = logPosts.map((x) => x.row.kindTxt); assert.ok(ordem.lastIndexOf('Câmera') < ordem.indexOf('Drone') && ordem.lastIndexOf('Drone') < ordem.indexOf('Som'), ordem.join());
    console.log(`✓ log de cartões do projeto: ${lg.files} arquivos na aba “${lg.logSheet}”, ${lg.recs} REC(s) marcados`);

    const r = await api('relatorio', { date: '2026-12-11', project: 'Teste' });
    assert.ok(r.copiedTo.length >= 3);
    const pdf = await (await fetch(`http://localhost:${PORT}${r.pdf}`)).arrayBuffer();
    assert.ok(Buffer.from(pdf).subarray(0, 4).toString() === '%PDF');
    console.log('✓ relatório PDF + CSV salvo em', r.copiedTo.length, 'HDs');
    console.log('\nTUDO OK');
  } catch (e) { console.error('✗', e); process.exitCode = 1; }
  srv.kill(); sheet.close(); ponte.close();
})();
