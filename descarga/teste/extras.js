// Teste das funções da versão 3.0 (fluxos, controle, DaVinci, fiscal, proxies…). Precisa do ffmpeg; com lua5.1 também roda o script do DaVinci num DaVinci de mentira.
process.env.TZ = 'America/Sao_Paulo';
const fs = require('fs'), path = require('path'), http = require('http'), assert = require('assert'), os = require('os');
const { execFileSync, spawn } = require('child_process');
const T = path.join(__dirname, 'tmp-extras'); fs.rmSync(T, { recursive: true, force: true });
const VOL = path.join(T, 'Volumes'), mk = (p) => { fs.mkdirSync(p, { recursive: true }); return p; };
['CARTAO_A', 'CARTAO_B', 'SOM', 'HD1', 'HD2'].forEach((v) => mk(path.join(VOL, v))); const NUVEM = mk(path.join(T, 'Nuvem'));
const D = '2026-12-20', at = (h) => new Date(`${D}T${h}-03:00`).getTime(), hd = (n) => path.join(VOL, n);
// Clip como a Pocket 6K Pro grava: timecode = hora do dia e hora do arquivo = INÍCIO do REC.
const clip = (vol, name, hms, sec, { v = 'testsrc=size=640x360:rate=30', a = 'sine=f=440:r=48000' } = {}) => {
  const f = path.join(hd(vol), name);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', v, '-f', 'lavfi', '-i', a, '-t', String(sec), '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_s16le', '-ac', '2', '-timecode', hms + ':00', '-metadata', `creation_time=${new Date(at(hms)).toISOString()}`, f]);
  fs.utimesSync(f, new Date(at(hms)), new Date(at(hms))); return f;
};
clip('CARTAO_A', 'A001_12201400_C001.mov', '14:00:00', 20); clip('CARTAO_A', 'A001_12201410_C002.mov', '14:10:00', 100);
clip('CARTAO_B', 'B001_12201400_C001.mov', '14:00:05', 20, { a: "sine=f=300:r=48000,volume='if(between(t,5,10),0,1)':eval=frame" });
{ const f = path.join(hd('SOM'), 'T01.WAV'); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=200:r=48000', '-t', '24', '-write_bext', '1', '-metadata', `time_reference=${(14 * 3600 + 1) * 48000}`, f]); fs.utimesSync(f, new Date(at('14:00:25')), new Date(at('14:00:25'))); }

const tod = (h) => { const [a, b, c] = h.split(':').map(Number); return a * 3600 + b * 60 + c; };
const cortes = [['14:00:02', 1], ['14:00:08', 2], ['14:00:12', 1], ['14:00:21', 2]].map(([h, pgm]) => ({ at: at(h) + 400, pgm, tcSec: tod(h), fps: 30 })); // relógio da ponte 0,4 s adiantado: o timecode corrige
const marcas = [{ id: 'm1', at: at('14:00:10'), date: D, cam: 'CAM A', camId: 'A', prefix: 'A001', tc: '14:00:10:00', fps: 30, name: 'Refrão', color: 'Green' }, { id: 'm2', at: at('14:00:13'), date: D, camId: 'A', prefix: 'A001', tc: '14:00:13:00', fps: 30, color: 'Green' }, { id: 'm3', at: at('14:00:20'), date: D, camId: 'B', prefix: 'B001', tc: '14:00:20:00', fps: 30, color: 'Red' }];
const ponte = http.createServer((q, r) => { const u = new URL(q.url, 'http://x'); r.setHeader('Content-Type', 'application/json'); if (u.pathname === '/api/cortes') return r.end(JSON.stringify({ ok: true, entradas: { 1: 'Câmera 1', 2: 'Câmera 2' }, cortes })); if (u.pathname === '/api/marcas') return r.end(JSON.stringify({ ok: true, marcas })); r.writeHead(404); r.end('{}'); }).listen(9978);
let lua = ''; try { lua = execFileSync('which', ['lua5.1'], { encoding: 'utf8' }).trim(); } catch {}
const FUS = path.join(T, 'fuscript'), SAIDA = path.join(T, 'saida.txt'); fs.writeFileSync(FUS, `#!/bin/sh\nexport SAIDA_FALSA="${SAIDA}"\nexport FIM_EXCLUSIVO=$(cat "${T}/exc" 2>/dev/null)\nexec ${lua || 'false'} "${path.join(__dirname, 'resolve-falso.lua')}" "$3"\n`, { mode: 0o755 });
mk(path.join(T, 'dados'));
const PORT = 9945, srv = spawn(process.execPath, [path.join(__dirname, '..', 'descarga.js')], { env: { ...process.env, PORT, DESCARGA_SEM_SYNC: '1', DESCARGA_TESTE_AVISO: '1', DESCARGA_VOLUMES: VOL, DESCARGA_DADOS: path.join(T, 'dados'), DESCARGA_PONTE: 'ws://localhost:1/atem', DESCARGA_PONTE_HTTP: 'http://localhost:9978', DESCARGA_NUVEM: NUVEM, ...(lua ? { DESCARGA_FUSCRIPT: FUS, DESCARGA_SCRIPTS: path.join(T, 'Scripts') } : {}) }, stdio: 'inherit' });
const api = async (p, b) => { const r = await fetch(`http://localhost:${PORT}/api/${p}`, b === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); const j = await r.json(); if (!r.ok) throw new Error(j.error); return j; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), idle = async () => { for (;;) { const s = await api('estado'); if (s.progress.phase === 'parado' && !s.queue.length && !s.current) return s; await sleep(100); } };
const P = { project: 'Show', date: D }, ok = (m) => console.log('✓', m);
const run = async (route, b) => { await api(route, { ...P, ...b }); return (await idle()).progress; };

(async () => {
  try {
    for (let i = 0; i < 40; i++) { try { await api('info'); break; } catch { await sleep(100); } }
    let f = (await api('pode-formatar')).cards; assert.ok(f.every((c) => c.level === 'nao'), JSON.stringify(f)); ok('pode formatar: antes de copiar, tudo em vermelho');
    await sleep(500); assert.strictEqual((await api('descargas')).offloads.length, 0); ok('nada roda sozinho: cartões ligados e nenhuma cópia sem clique');
    // só HD1 → amarelo
    await api('descarregar', { cards: [{ path: hd('SOM'), participant: 'Ana' }], dests: [hd('HD1')], ...P }); await idle();
    f = (await api('pode-formatar')).cards; assert.strictEqual(f.find((c) => c.name === 'SOM').level, 'quase');
    // Dia pronto com cascata
    const passos = { cascata: true, relatorio: true, davinci: true, fechamento: true, fiscal: true };
    await api('dia-pronto', { cards: [{ path: hd('CARTAO_A'), participant: 'Ana' }, { path: hd('CARTAO_B'), participant: 'Ana' }, { path: hd('SOM'), participant: 'Ana' }], dests: [hd('HD1'), hd('HD2')], steps: passos, ...P });
    let s = (await idle()).progress; console.log('  ', s.msg, JSON.stringify(s.result?.steps));
    assert.strictEqual(s.result.tipo, 'fluxo'); assert.ok(s.result.steps.filter((x) => /Cartão/.test(x.nome)).every((x) => x.estado === 'ok'));
    assert.ok(s.result.steps.every((x) => x.estado !== 'erro'), JSON.stringify(s.result.steps));
    const h = await api('descargas'); assert.ok(h.offloads.every((o) => o.dests.length === 2 && o.dests.every((d) => d.ok)), JSON.stringify(h.offloads.map((o) => o.dests))); ok('dia pronto: cascata HD1 → HD2, inclusive o cartão que já estava só no HD1');
    f = (await api('pode-formatar')).cards; assert.ok(f.every((c) => c.level === 'pode'), JSON.stringify(f)); ok('pode formatar: ' + f[0].text);
    const novo = path.join(hd('CARTAO_A'), 'A001_12201500_C003.mov'); fs.writeFileSync(novo, 'novo'); assert.strictEqual((await api('pode-formatar')).cards.find((c) => c.name === 'CARTAO_A').level, 'nao'); fs.rmSync(novo); ok('clip novo no cartão volta para vermelho');

    const day = await api('dia', P), A1 = day.rows.find((r) => r.name === 'A001_12201400_C001'), A2 = day.rows.find((r) => r.name === 'A001_12201410_C002'), B1 = day.rows.find((r) => r.name.startsWith('B001')), W = day.rows.find((r) => r.ext === 'WAV');
    assert.strictEqual(new Date(A2.startAt).getTime(), at('14:10:00')); assert.strictEqual(A2.tcIn, '14:10:00:00'); ok('hora de início: arquivo com a hora do começo do REC (6K Pro) não desconta a duração');
    assert.ok(/sem som de 00:05 a 00:10/.test(B1.fiscal), B1.fiscal); assert.strictEqual(A1.fiscal, 'sem problemas'); ok('fiscal: ' + B1.fiscal);

    if (lua) {
      let o = fs.readFileSync(SAIDA, 'utf8'); assert.ok(/PROJ timelineFrameRate=30/.test(o)); assert.ok(/TL Ana 2026-12-20 bruto fps=30\n {2}A001_12201400_C001.mov 0 600 - t- m-\n {2}A001_12201410_C002.mov 0 3000/.test(o), o); assert.ok(/SOM 4/.test(o)); assert.ok(/MARCA 300 Green Refrão/.test(o));
      const sy = o.slice(o.indexOf('sincronizado')); assert.ok(/B001_12201400_C001.mov 0 600 108150 t2/.test(sy), sy); assert.ok(/T01.WAV 0 720 108030 t3 m2/.test(sy), sy); ok('DaVinci (de mentira): projeto, pastas, marcações, bruto e sincronizado pelo timecode');
      fs.writeFileSync(path.join(T, 'exc'), '1');
      s = await run('davinci-corte', { mapa: { 1: 'A', 2: 'B' } }); assert.strictEqual(s.lastStatus, 'ok', s.msg); o = fs.readFileSync(SAIDA, 'utf8'); console.log('  ', s.result.detalhe);
      const items = o.slice(o.indexOf('TL Corte')).trim().split('\n').slice(1).map((l) => l.trim()); assert.deepStrictEqual(items, ['A001_12201400_C001.mov 60 180 108000 t1 m-', 'B001_12201400_C001.mov 90 120 108180 t1 m-', 'A001_12201400_C001.mov 360 240 108300 t1 m-', 'B001_12201400_C001.mov 480 120 108570 t1 m-']); ok('corte da ATEM refeito quadro a quadro com os originais (e o fim do trecho é corrigido se a versão do DaVinci contar diferente)');
    }
    s = await run('davinci-destaques', { antes: 2, depois: 3, cores: ['Green'], mp4: true }); assert.strictEqual(s.lastStatus, 'ok', s.msg); const mp4 = s.result.mp4; assert.ok(fs.existsSync(mp4)); const du = +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', mp4], { encoding: 'utf8' }); assert.ok(Math.abs(du - 8) < .3, du); ok(`destaques: 2 marcações que se encostam viram 1 trecho de 8 s; MP4 com ${du} s`);
    const xml = fs.readdirSync(path.join(hd('HD1'), 'Show', '_DAVINCI')).filter((x) => x.endsWith('.fcpxml')); assert.ok(xml.length >= 3); try { execFileSync('which', ['xmllint']); for (const x of xml) execFileSync('xmllint', ['--noout', '--nonet', path.join(hd('HD1'), 'Show', '_DAVINCI', x)]); } catch (e) { if (e.stderr?.length) throw e; } ok('FCPXML bem formado: ' + xml.join(', '));

    // notas
    await api('nota', { key: A1.key, stars: 5, tag: 'melhor', text: 'voz limpa' }); await api('nota', { key: A2.key, tag: 'nao-usar' }); const d2 = await api('dia', P); assert.strictEqual(d2.rows.find((r) => r.key === A1.key).stars, 5);
    s = await run('davinci-dia', {}); if (lua) { const o = fs.readFileSync(SAIDA, 'utf8'); assert.ok(/melhores/.test(o)); assert.ok(!/bruto[^]*C002.mov 0 3000[^]*TL/.test(o)); } ok('notas: “melhor” ganha timeline própria e “não usar” fica fora');
    // proxies
    s = await run('proxies', {}); assert.strictEqual(s.result.made, 3, s.msg); const px = path.join(A1.files[0].root, path.relative(A1.files[0].root, path.dirname(A1.files[0].file)), 'Proxy', 'A001_12201400_C001.mov'); assert.ok(fs.existsSync(px)); assert.strictEqual(require('../lib/media').probe(px).tcIn, '14:00:00:00'); s = await run('proxies', {}); assert.strictEqual(s.result.made, 0); ok('proxies na pasta Proxy, com o mesmo timecode, sem refazer os prontos');
    // busca e catálogo
    let q = await api('buscar', { q: 'voz limpa' }); assert.strictEqual(q.total, 1); assert.strictEqual(q.items[0].copies.length, 2); await api('catalogar', { path: hd('HD2') }); await idle();
    fs.renameSync(hd('HD2'), path.join(T, 'HD2-fora')); q = await api('buscar', { q: 'ana 14:10 c002'.replace('14:10 ', '') }); assert.strictEqual(q.total, 1); assert.deepStrictEqual(q.items[0].copies.map((c) => [c.disk, c.here]).sort(), [['HD1', true], ['HD2', false]]); ok('busca acha o clip e mostra que o HD2 está desligado');
    f = (await api('pode-formatar')).cards.find((c) => c.name === 'CARTAO_A'); assert.strictEqual(f.level, 'pode'); assert.ok(/HD2 não está ligado/.test(f.note)); fs.renameSync(path.join(T, 'HD2-fora'), hd('HD2'));
    // reconferir
    s = await run('reconferir', { path: path.join(hd('HD2'), 'Show') }); assert.strictEqual(s.lastStatus, 'ok', s.msg);
    const vB = B1.files.find((x) => x.root === hd('HD2')).file; { const fd = fs.openSync(vB, 'r+'); fs.writeSync(fd, 'XXXX', 5000); fs.closeSync(fd); } fs.rmSync(W.files.find((x) => x.root === hd('HD2')).file);
    s = await run('reconferir', { path: hd('HD2') }); assert.strictEqual(s.result.changed.length, 1); assert.strictEqual(s.result.missing.length, 1); ok('reconferir: ' + s.msg);
    f = (await api('pode-formatar')).cards; assert.strictEqual(f.find((c) => c.name === 'CARTAO_B').level, 'quase');
    await api('refazer', { ids: (await api('descargas')).offloads.filter((x) => x.status !== 'ok').map((x) => x.id) }); await idle(); assert.ok((await api('pode-formatar')).cards.every((c) => c.level === 'pode')); ok('refazer conserta o que a reconferência achou');
    // relatório, nuvem, fechamento
    const png = path.join(T, 'l.png'); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=red:s=300x100', '-frames:v', '1', png]); await api('logo', { data: 'data:image/png;base64,' + fs.readFileSync(png).toString('base64') });
    const r = await api('relatorio', { ...P, miniaturas: true, web: true }), web = await (await fetch(`http://localhost:${PORT}${r.web}`)).text(); assert.ok((web.match(/background-image:url\(data:image\/jpeg/g) || []).length === 3 && /voz limpa/.test(web) && /<img src="data:image\/png/.test(web)); ok(`relatório web num arquivo só (${Math.round(web.length / 1024)} KB) com logo e miniaturas`);
    s = await run('nuvem', { pasta: NUVEM, proxies: true, destaques: true }); assert.ok(fs.existsSync(path.join(NUVEM, 'VMS Log', 'Show', D, 'Proxies', 'CAM_A', 'A001_12201400_C001.mov')), s.msg); assert.ok(fs.readdirSync(path.join(NUVEM, 'VMS Log', 'Show', D)).some((x) => x.endsWith('.mp4'))); ok('nuvem: relatório, proxies e destaques na pasta sincronizada');
    await api('agenda/importar', { project: 'Show', text: 'Data;Participante;Local\n20/12/2026;Ana;Teatro\n20/12/2026;Bruno;Teatro', substituir: true }); const c = await api('fechamento', P); assert.ok(c.items.some((i) => i.level === 'erro' && /Bruno está na agenda/.test(i.text)), c.text); await api('fechamento-enviar', P); assert.ok(/Bruno/.test((await api('avisos')).last.body)); ok('fechamento: ' + c.text.replace(/\n/g, ' '));
    // pausar (arquivo grande) e fluxos
    fs.writeFileSync(path.join(hd('CARTAO_A'), 'grande.bin'), Buffer.alloc(6e8)); await sleep(150); await api('descarregar', { cards: [{ path: hd('CARTAO_A') }], dests: [hd('HD1')], ...P });
    for (let i = 0; i < 400; i++) { const e = await api('estado'); if (e.progress.phase === 'copiando' && e.progress.done > 0) break; await sleep(10); } await api('pausar', { pausar: true }); await sleep(400); const a = (await api('estado')).progress.done; await sleep(500); const b = await api('estado'); assert.ok(b.paused && b.progress.done === a && b.progress.phase !== 'parado', JSON.stringify([a, b.progress.done, b.progress.phase, b.progress.msg])); await api('pausar', { pausar: false }); s = (await idle()).progress; assert.strictEqual(s.lastStatus, 'ok', s.msg); ok('pausar segura a cópia e continuar termina conferido'); fs.rmSync(path.join(hd('CARTAO_A'), 'grande.bin'));
    let fl = await api('fluxos', { nome: 'Noite', steps: { cascata: true } }); assert.ok(fl.fluxos.some((y) => y.nome === 'Noite') && fl.fluxos.some((y) => y.nome === 'Dia pronto')); fl = await api('fluxos', { nome: 'Noite', apagar: true }); assert.ok(!fl.fluxos.some((y) => y.nome === 'Noite')); ok('fluxos salvos e apagados');
    await assert.rejects(api('mostrar', { path: '/etc/passwd' }), /não permitido/); ok('caminho fora dos discos é recusado');
    if (process.env.MANTER) { console.log('servidor aberto em', PORT); return; }
    console.log('\nTUDO OK');
  } catch (e) { console.error('✗', e); process.exitCode = 1; }
  srv.kill(); ponte.close();
})();
