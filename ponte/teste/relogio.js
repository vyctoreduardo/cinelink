// Relógio: PTZ (com a parada automática), menu por câmera, ajustes novos e telas inteiras no mostrador redondo.
// Usa a ponte, o app no navegador, uma PTZ Canon falsa e uma Blackmagic de mentira. Uso: node ponte/teste/relogio.js [pasta-para-fotos] (precisa do Playwright e da porta 9911 livre)
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), { spawn } = require('child_process');
const { chromium } = require('playwright'), { WebSocket, WebSocketServer } = require('ws'), sim = require('./marcas-simuladas');
const APP = path.join(__dirname, '..', '..'), FOTOS = process.argv[2], espera = (ms) => new Promise((r) => setTimeout(r, ms));
const ate = async (f, msg, ms = 6000) => { const t = Date.now(); for (;;) { if (await Promise.resolve().then(f).catch(() => false)) return; if (Date.now() - t > ms) throw new Error(msg); await espera(40); } };
(async () => {
  const raiz = fs.mkdtempSync(path.join(os.tmpdir(), 'relogio-')); fs.cpSync(APP, raiz, { recursive: true, filter: (f) => !/\.git$|android-ponte|nuvem|descarga|config\.json$/.test(path.relative(APP, f)) });
  const p = spawn(process.execPath, ['ponte.js'], { cwd: path.join(raiz, 'ponte'), env: { ...process.env, PORT: '9911', VMSLINK_REDES: '' }, stdio: 'ignore' });
  // repasse entre o relógio e a ponte: "mudo" é o Wi-Fi que some sem avisar
  let mudo = false; const rep = new WebSocketServer({ port: 9912 });
  rep.on('connection', (c) => { const b = new WebSocket('ws://127.0.0.1:9911/atem?relogio'), fila = []; b.on('open', () => fila.splice(0).forEach((x) => b.send(x))); c.on('message', (d) => { if (!mudo) b.readyState === 1 ? b.send(String(d)) : fila.push(String(d)); }); b.on('message', (d) => { if (!mudo) c.send(String(d)); }); b.on('close', () => c.close()); b.on('error', () => {}); c.on('close', () => b.close()); });
  const ptz = await sim.canonxc('CR-N300'), e = ptz.e, nav = await chromium.launch(), erros = [];
  const pan = () => e.i['c.1.pan'], tilt = () => e.i['c.1.tilt'], parada = () => pan() === 'stop' && tilt() === 'stop';
  try {
    await ate(async () => (await fetch('http://127.0.0.1:9911/ping')).ok, 'a ponte não abriu');
    const pc = await (await nav.newContext()).newPage(); pc.on('pageerror', (x) => erros.push('app: ' + x.message));
    await pc.addInitScript((host) => localStorage.setItem('savedCams', JSON.stringify([{ kind: 'Canon XC', marca: 'canonxc', host, name: 'PTZ' }])), `127.0.0.1:${ptz.porta}`); await pc.goto('http://localhost:9911/');
    // Blackmagic de mentira: outro aparelho compartilhando uma câmera sem caps
    const bm = new WebSocket('ws://127.0.0.1:9911/atem'), cmds = []; await new Promise((ok) => bm.on('open', ok)); bm.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'rcmd') cmds.push([m.action, ...m.args]); });
    const ctx = await nav.newContext({ viewport: { width: 240, height: 240 }, hasTouch: true, isMobile: true, deviceScaleFactor: FOTOS ? 2 : 1 }), g = await ctx.newPage(); g.on('pageerror', (x) => erros.push('relógio: ' + x.message));
    await g.addInitScript(() => { const W = window.WebSocket; window.WebSocket = function (u) { return new W(u.replace(':9911', ':9912')); }; }); await g.goto('http://localhost:9911/relogio.html');
    const foto = async (n) => FOTOS && (await espera(150), g.screenshot({ path: path.join(FOTOS, n + '.png') }));
    // nada pode sair do círculo do mostrador: confere os quatro cantos de cada botão (descontando o arredondado)
    const cabe = async (n) => { await foto(n); const f = await g.evaluate(() => [...document.querySelectorAll('.scr.on button, .scr.on .tit, #pPad')].filter((b) => b.offsetParent).filter((b) => { const q = b.getBoundingClientRect(), R = innerWidth / 2, cy = innerHeight / 2, k = Math.min(q.width, q.height) / 2 * 0.3; return [[q.left + k, q.top + k], [q.right - k, q.top + k], [q.left + k, q.bottom - k], [q.right - k, q.bottom - k]].some(([x, y]) => Math.hypot(x - R, y - cy) > R + 1) || b.scrollWidth > b.clientWidth + 1; }).map((b) => b.id || b.textContent)); assert.deepEqual(f, [], `cortado em ${n}`); };
    const toca = (s) => g.locator(s).first().click({ timeout: 3000 }), texto = (t) => g.locator('.scr.on button', { hasText: new RegExp('^' + t) }).first().click({ timeout: 3000 });
    const centro = async (s, dx = 0, dy = 0) => { const q = await g.locator(s).first().boundingBox(); return [q.x + q.width * (0.5 + dx), q.y + q.height * (0.5 + dy)]; }, aperta = async (s, dx, dy) => { await g.mouse.move(...await centro(s, dx, dy)); await g.mouse.down(); };
    await ate(() => g.isVisible('#ptzBtn'), 'a PTZ não chegou ao relógio', 15000); assert(await g.isHidden('#rec')); await cabe('inicio-ptz');

    await toca('#ptzBtn'); await cabe('ptz'); await aperta('#pPad', 0.45, 0); await ate(() => pan() === 'right', 'não foi para a direita'); assert.equal(tilt(), 'stop'); const v = +e.i['c.1.pan.speed.dir'];
    await espera(1500); assert.equal(pan(), 'right', 'parou com o dedo na tela'); await foto('ptz-movendo'); await g.mouse.move(...await centro('#pPad', 0, -0.45)); await ate(() => tilt() === 'up' && pan() === 'stop', 'não subiu'); await g.mouse.up(); await ate(parada, 'não parou ao soltar');
    await toca('#pVel'); await aperta('#pPad', 0.45, 0); await ate(() => +e.i['c.1.pan.speed.dir'] > v, 'velocidade não mudou'); await g.mouse.up(); await ate(parada, 'não parou'); console.log('✓ PTZ anda enquanto o dedo está na tela e para ao soltar');
    await aperta('#ptz [data-s="1"]'); await ate(() => e.zoom === 'tele', 'zoom não fechou'); await g.mouse.up(); await ate(() => e.zoom === 'stop', 'zoom não parou'); await aperta('#ptz [data-s="-1"]'); await ate(() => e.zoom === 'wide', 'zoom não abriu'); await g.mouse.up(); await ate(() => e.zoom === 'stop', 'zoom não parou');

    await aperta('#pPad', -0.45, 0); await ate(() => pan() === 'left', 'não foi'); let t = Date.now(); mudo = true; await ate(parada, 'Wi-Fi sumiu e a PTZ continuou'); console.log(`✓ Wi-Fi some com o dedo na tela: parou em ${Date.now() - t} ms`); assert(Date.now() - t < 1500); await g.mouse.up(); mudo = false; await espera(400); assert(parada());
    await aperta('#pPad', -0.45, 0); await ate(() => pan() === 'left', 'não foi'); await g.evaluate(() => window.dispatchEvent(new Event('blur'))); await ate(parada, 'saiu da página e não parou'); await g.mouse.up();
    await aperta('#pPad', -0.45, 0); await ate(() => pan() === 'left', 'não foi'); await g.evaluate(() => history.back()); await ate(parada, 'voltar não parou'); assert(await g.isVisible('#ptzBtn')); await g.mouse.up(); await toca('#ptzBtn');
    await aperta('#pPad', -0.45, 0); await ate(() => pan() === 'left', 'não foi'); await g.reload(); await ate(parada, 'recarregou e não parou'); await g.mouse.up(); await ate(() => g.isVisible('#ptzBtn'), 'não voltou'); console.log('✓ para também ao sair, voltar ou recarregar a página');

    await toca('#ptzBtn'); await toca('#pFoco'); await cabe('ptz-foco'); await texto('MANUAL'); await ate(() => e.i['c.1.focus'] === 'manual', 'foco manual'); await ate(() => g.locator('[data-af="focoManual"].sel').isVisible(), 'não mostrou o foco manual');
    await aperta('#pfEixo [data-s="1"]'); await ate(() => e.foco === 'far', 'foco longe'); await g.mouse.up(); await ate(() => e.foco === 'stop', 'foco não parou'); await toca('#pfUma'); await ate(() => e.foco === 'one_shot', 'uma vez'); await texto('AUTO'); await ate(() => e.i['c.1.focus'] === 'auto', 'foco auto'); await toca('#ptzf [data-volta]');
    await toca('#pPos'); await cabe('ptz-posicoes'); await texto('3'); await ate(() => e.i.p === '3', 'posição 3'); assert.deepEqual(e.presets, {}); await toca('#pGuarda'); await foto('ptz-guardar'); await texto('12'); await ate(() => e.presets[12], 'não guardou'); await texto('5'); await ate(() => e.i.p === '5', 'guardar ficou ligado'); assert.deepEqual(Object.keys(e.presets), ['12']);
    await toca('#pInicio'); await ate(() => pan() === '0' && tilt() === '0', 'posição inicial'); console.log('✓ foco, posições e posição inicial');

    // menu da PTZ: só o que ela tem, e os ajustes próprios da Canon
    for (let i = 0; i < 2; i++) await toca('.scr.on [data-volta]'); await toca('#menuBtn'); await cabe('menu-ptz'); let m = await g.locator('#grid button').allTextContents(); assert(m.includes('PTZ') && m.includes('CÂMERA') && !m.includes('ÁUDIO') && !m.includes('QUADROS'), m.join());
    await texto('COR'); await cabe('cor-ptz'); assert.deepEqual(await g.locator('#grid3 button:visible').allTextContents(), ['LIFT', 'GAIN']); assert(await g.isHidden('#corReset')); await toca('#back3');
    await texto('CÂMERA'); await cabe('canon-grupos'); await texto('Exposição'); await cabe('canon-exposicao'); await texto('Modo de exposição'); await cabe('canon-opcoes'); await texto('Manual'); await ate(() => e.i['c.1.shooting'] === 'manual', 'opção da Canon'); await ate(() => g.locator('#lsB .sel', { hasText: 'Manual' }).isVisible(), 'não marcou');
    await toca('#lista [data-volta]'); await toca('#lista [data-volta]'); await texto('Cor'); await texto('Nitidez'); await cabe('canon-numero'); await toca('#plus'); await ate(() => e.i['c.1.ac'] === '11', 'número da Canon'); await g.evaluate(() => history.back()); await ate(() => g.isVisible('#lista'), 'voltar do sistema'); assert.equal(await g.textContent('#lsT'), 'COR E IMAGEM'); console.log('✓ ajustes da Canon, e o voltar do relógio anda uma tela');

    // Blackmagic: tudo de antes mais o que faltava
    await g.evaluate(() => show('home')); bm.send(JSON.stringify({ type: 'share', cams: [{ id: 'x:1', name: 'A:Pocket', label: 'CAM A', kind: 'Bluetooth', model: 'Pocket Cinema Camera 6K Pro', outputs: ['LCD', 'HDMI'] }] })); for (const [k, v] of Object.entries({ iso: 800, wb: 5600, tint: 5, fps: '24', dr: 0, nd: 0, monit: { LCD: { zebra: true } } })) bm.send(JSON.stringify({ type: 'upd', id: 'x:1', k, v }));
    await ate(async () => /CAM/.test(await g.textContent('#cam')) && await g.evaluate(() => cams.size) === 2, 'segunda câmera'); while (await g.isHidden('#rec')) await toca('#cam'); await cabe('inicio-blackmagic');
    await toca('#menuBtn'); await cabe('menu-1'); m = await g.locator('#grid button').allTextContents(); assert.deepEqual(m, ['ISO', 'ÍRIS', 'WB', 'OBTUR.', 'FOCO', 'ZOOM', 'ÁUDIO', 'COR']); await toca('#menuPag'); await cabe('menu-2');
    const ult = () => JSON.stringify(cmds.at(-1)), pede = (x) => ate(() => ult() === JSON.stringify(x), `esperava ${JSON.stringify(x)}`).catch((er) => { throw new Error(`${er.message}, veio ${ult()}`); });
    await texto('ND'); await toca('#plus'); await pede(['nd', 2]); await toca('#back2'); await texto('TINT'); await toca('#plus'); await pede(['wb', 5600, 6]); await toca('#back2'); await texto('QUADROS'); await toca('#plus'); await pede(['fps', '25', 0]); await toca('#back2'); await texto('FONE'); await toca('#plus'); await pede(['headphones', 0.52]); await toca('#back2');
    await texto('AUTO'); await cabe('auto'); await texto('Íris'); await pede(['autoIris']); await texto('Estabilizador'); await pede(['ois', true]); await toca('#lista [data-volta]'); await texto('MONITOR'); await cabe('monitor'); await texto('Zebra'); await pede(['monitor', 'LCD', 'zebra', false]); await texto('Falsa cor'); await pede(['monitor', 'LCD', 'falseColor', true]); await toca('#lista [data-volta]');
    await texto('FAIXA'); await cabe('faixa'); await texto('Video'); await pede(['dynamicRange', 1]); await toca('#lista [data-volta]'); await texto('NITIDEZ'); await texto('Alta'); await pede(['sharpening', 3]); await toca('#lista [data-volta]'); await toca('#menuPag');
    await texto('ISO'); await cabe('roda'); await aperta('#plus'); await espera(1000); await g.mouse.up(); await espera(250); assert(cmds.at(-1)[0] === 'iso' && cmds.at(-1)[1] >= 1600, 'segurar o + não andou: ' + ult()); await toca('#back2'); await texto('COR'); await cabe('cor'); await texto('GAIN'); await cabe('roda-de-cor'); await toca('#cwBack'); await toca('#back3'); assert(await g.isVisible('#menu'));
    assert(!cmds.some((c) => c[0] === 'record'), 'mandou REC'); console.log('✓ Blackmagic: ND, tint, quadros, fone, automáticos, monitor, faixa e nitidez');
    assert.deepEqual(erros, []); console.log('✓ nada cortado no mostrador redondo e nenhum erro na página');
  } catch (x) { console.error('✕', x.stack.split('\n').slice(0, 4).join('\n'), erros); process.exitCode = 1; } finally { await nav.close(); ptz.fecha(); p.kill(); fs.rmSync(raiz, { recursive: true, force: true }); setTimeout(() => process.exit(), 50); }
})();
