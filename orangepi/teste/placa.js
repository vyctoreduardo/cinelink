// Testa a tela da placa de ponta a ponta, com Bluetooth, câmera e Wi-Fi simulados. Precisa de dbus-daemon e Playwright.
// Uso: node teste/placa.js [pasta para as imagens]
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawn, execFileSync } = require('child_process'), { WebSocket } = require('ws'), { chromium } = require('playwright');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'placa-')), fotos = process.argv[2], filhos = [], espera = (ms) => new Promise((r) => setTimeout(r, ms)), nm = path.join(dir, 'nm.json');
const abre = (c, a, env) => { const p = spawn(c, a, { env: { ...process.env, ...env } }); p.tudo = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { p.tudo += d; }); filhos.push(p); return p; };
const ate = async (f, m) => { for (let i = 0; i < 60; i++) { if (await f()) return; await espera(100); } throw new Error('não aconteceu: ' + m); };
(async () => {
  fs.writeFileSync(path.join(dir, 'bus.conf'), `<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN" "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd"><busconfig><type>session</type><listen>unix:path=${dir}/bus</listen><policy context="default"><allow send_destination="*" eavesdrop="true"/><allow eavesdrop="true"/><allow own="*"/></policy></busconfig>`);
  fs.writeFileSync(nm, '{"on":"","salvas":[]}'); fs.mkdirSync(dir + '/bin'); fs.symlinkSync(path.join(__dirname, 'nmcli-falso.js'), dir + '/bin/nmcli');
  const pasta = dir + '/vmslink'; execFileSync(process.execPath, [path.join(__dirname, '..', 'pacote.js'), '--pasta', pasta]); fs.cpSync(path.join(__dirname, '..', 'node_modules'), pasta + '/node_modules', { recursive: true });
  const env = { VMSLINK_DADOS: dir + '/dados', DBUS_SYSTEM_BUS_ADDRESS: `unix:path=${dir}/bus`, NMCLI_FALSO: nm, PATH: `${dir}/bin:${process.env.PATH}`, VMSLINK_IP: '127.0.0.1', PORT: '9955', VMSLINK_SEGUNDO: '20' };
  abre('dbus-daemon', ['--config-file=' + dir + '/bus.conf', '--nofork']); await ate(() => fs.existsSync(dir + '/bus'), 'D-Bus');
  const cam = abre(process.execPath, [path.join(__dirname, 'bluez-falso.js')], env); await ate(() => cam.tudo.includes('pronto'), 'BlueZ falso ' + cam.tudo);
  let placa; const liga = async () => { placa = abre(process.execPath, [pasta + '/placa.js'], env); await ate(() => placa.tudo.includes('http://'), 'placa ' + placa.tudo); }; await liga();
  await espera(800); assert(!cam.tudo.includes('chamou'), 'sem o Mac, a placa não mexe no Bluetooth');

  // quem não é a tela do Mac fica de fora
  const cod = (h) => new Promise((ok) => http.get({ host: '127.0.0.1', port: 9955, path: '/', headers: h }, (r) => ok(r.statusCode)));
  assert.equal(await cod({ host: 'site-ruim.com' }), 403); assert.equal(await cod({ host: '127.0.0.1:9955' }), 200);
  const ws = new WebSocket('ws://127.0.0.1:9955/mac', { origin: 'http://site-ruim.com' }); assert.match((await new Promise((ok) => ws.on('error', ok))).message, /401/);

  const nav = await chromium.launch(), rc = await nav.newContext(), pg = await nav.newPage({ viewport: { width: 1180, height: 760 }, deviceScaleFactor: fotos ? 2 : 1, colorScheme: 'dark' }), erros = []; pg.on('pageerror', (e) => erros.push(e.message));
  const foto = async (n) => { if (fotos) { await espera(300); await pg.screenshot({ path: path.join(fotos, n + '.png') }); } }, tem = (t) => pg.getByText(t).first().waitFor({ timeout: 6000 });
  await pg.goto('http://127.0.0.1:9955/'); await tem('Ligada ao Mac');

  // Wi-Fi: senha errada não fica guardada; a certa conecta e nunca religa sozinha
  await pg.click('#wBusca'); await tem('Igreja: Produção'); assert.equal(await pg.locator('#wLs .it').count(), 2, 'rede repetida e rede sem nome não aparecem');
  const entra = async (s) => { await pg.locator('#wLs .it').first().click(); await pg.fill('#senV', s); await pg.click('#sen .pri'); };
  await entra('errada12'); await tem('a senha não foi aceita'); assert.equal(JSON.parse(fs.readFileSync(nm)).salvas.length, 0);
  await entra('camera123'); await tem('Igreja: Produção, endereço 192.168.10.77'); assert.equal(JSON.parse(fs.readFileSync(nm)).salvas[0].auto, 'yes'); assert(!placa.tudo.includes('camera123'), 'senha não vai para o registro');

  // a placa volta ao Wi-Fi uns segundos depois de ligar: a tela mostra sem ninguém tocar em nada
  const nj = () => JSON.parse(fs.readFileSync(nm)); fs.writeFileSync(nm, JSON.stringify({ ...nj(), on: '', entrando: 'Igreja: Produção' })); await pg.reload(); await tem('Entrando em Igreja: Produção…');
  fs.writeFileSync(nm, JSON.stringify({ ...nj(), on: 'Igreja: Produção', entrando: '' })); await tem('Igreja: Produção, endereço 192.168.10.77');

  // câmera: código errado, depois o certo
  const acha = async (n) => { await pg.click('#cBusca'); await pg.locator('.blePick .it', { hasText: 'Câmera A' }).click(); await pg.locator('#cod[open]').waitFor(); if (n === '123456') await foto('2-codigo'); await pg.fill('#codV', n); await pg.click('#cod .pri'); };
  await acha('000000'); await tem('a câmera não aceitou a conexão'); await foto('0-erro'); await acha('123456'); await tem('Câmera A, Pocket Cinema Camera 6K Pro');
  await ate(async () => (await pg.textContent('#v-iso')) === '800' && /^10:20:/.test(await pg.textContent('#tcv')), 'estado da câmera'); await foto('1-conectada');
  await pg.getByLabel('Aumentar ISO').click(); await ate(() => cam.tudo.includes('câmera recebeu 1.14 1000'), 'ISO');
  await pg.getByLabel('Diminuir Balanço').click(); await ate(() => cam.tudo.includes('câmera recebeu 1.2 5550,10'), 'balanço');
  await pg.click('#rec'); await ate(() => cam.tudo.includes('câmera recebeu 10.1 2'), 'REC'); await tem('Gravando'); await foto('3-gravando');

  // câmera caiu: a tela religa; fechou a tela: a placa solta tudo
  cam.kill('SIGUSR2'); await tem('Reconectando…'); await ate(async () => (await pg.textContent('#tcSt')) === 'Gravando', 'religar');
  const antes = cam.tudo.length; await pg.close(); await ate(() => cam.tudo.slice(antes).includes('Device1.Disconnect'), 'soltar a câmera'); await espera(500);
  const quieta = cam.tudo.length; await espera(1500); assert.equal(cam.tudo.length, quieta, 'sem a tela, nada mais acontece');

  // câmera já usada conecta sem código; a segunda janela assume o comando
  const p2 = await nav.newPage({ viewport: { width: 420, height: 800 } }); p2.on('pageerror', (e) => erros.push(e.message)); await p2.goto('http://127.0.0.1:9955/'); await p2.getByText('Já usada nesta placa').click(); await p2.getByText('Câmera A, Pocket').waitFor();
  assert(await p2.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'cabe na tela estreita');
  const p3 = await nav.newPage(); await p3.goto('http://127.0.0.1:9955/'); await p2.getByText('Aberta em outra janela').waitFor(); await p3.getByText('Já usada nesta placa').waitFor(); assert(await p3.locator('#cam').isHidden());
  await p3.getByText('Esquecer', { exact: true }).click(); await p3.click('#cfmS'); await ate(() => cam.tudo.includes('Adapter1.RemoveDevice'), 'esquecer'); await ate(async () => (await p3.locator('#cLs .it').count()) === 0, 'sumir da lista');

  // pela rede (aqui, 127.0.0.2): fechada até liberar pelo cabo; sem a chave certa não comanda nem tira quem está no comando
  assert.equal(await new Promise((ok) => http.get({ host: '127.0.0.2', port: 9955, path: '/' }, (r) => ok(r.statusCode))), 403, 'rede fechada de fábrica');
  await p3.click('#rdMuda'); await p3.getByText('Controle pela rede liberado').waitFor(); const chave = JSON.parse(fs.readFileSync(dir + '/dados/rede.json')).chave; assert.equal(chave.length, 48);
  if (fotos) { await p3.setViewportSize({ width: 1180, height: 900 }); await p3.screenshot({ path: path.join(fotos, '4-rede.png') }); }
  const pr = await rc.newPage(); pr.on('pageerror', (e) => erros.push(e.message)); await pr.goto('http://127.0.0.2:9955/?placa'); await pr.getByText('Este Mac não está liberado').waitFor(); assert(await p3.getByText('Ligada ao Mac pelo USB').isVisible(), 'quem não tem a chave não derruba a tela');
  await pr.goto('about:blank'); await pr.goto('http://127.0.0.2:9955/?placa#chave=' + chave); await pr.getByText('Ligada ao Mac pela rede').waitFor(); assert.equal(new URL(pr.url()).hash, '', 'a chave sai do endereço'); assert(await pr.locator('#rd').isHidden());
  const cru = new WebSocket('ws://127.0.0.2:9955/mac', { origin: 'http://127.0.0.2:9955' }); const m1 = new Promise((ok) => cru.on('message', (d) => { const m = JSON.parse(d); if (m.ev === 'chave') cru.send('{"id":1,"fn":"info","a":[]}'); else ok(m); })); assert.equal((await m1).ev, 'negado');

  // URSA em dB pela rede: a tela segue o ganho que a câmera informa; caiu a ligação, a câmera volta sem código
  cam.kill('SIGUSR1'); await espera(100); await pr.click('#cBusca'); await pr.locator('.blePick .it', { hasText: 'Câmera A' }).click(); await pr.fill('#codV', '123456'); await pr.click('#cod .pri'); await pr.getByText('URSA Broadcast G2').waitFor();
  await ate(async () => (await pr.textContent('#v-gainDb')) === '0 dB', 'ganho'); assert(await pr.locator('#v-iso').isHidden()); await pr.getByLabel('Aumentar Ganho').click(); await ate(() => cam.tudo.includes('câmera recebeu 1.13 2'), 'ganho na câmera'); if (fotos) await pr.screenshot({ path: path.join(fotos, '5-ganho.png') });
  await pr.click('#troca'); assert(await pr.locator('#v-iso').isVisible());

  // VMSLink completo pela rede: o endereço antigo abre nele, com todos os controles, a ponte deste Mac e a câmera pela placa
  const ponte = new (require('ws').WebSocketServer)({ host: '127.0.0.1', port: 9911 }); let naPonte = ''; ponte.on('connection', (w, q) => { naPonte += q.url; w.on('message', (d) => { naPonte += d; }); w.send('{"type":"tally","connected":false,"atemIp":"","program":[],"preview":[],"inputs":{}}'); });
  const ctx = pr.context(), pa = await ctx.newPage(); await pa.setViewportSize({ width: 1280, height: 800 }); pa.on('pageerror', (e) => erros.push('app: ' + e.message)); pa.on('response', (r) => { if (r.status() >= 400 && !r.url().includes('/agendas/')) /* a agenda vem do GitHub */ erros.push('faltou ' + r.url()); });
  await pa.goto('http://127.0.0.2:9955/'); await pa.waitForURL('**/app/'); await pr.getByText('Aberta em outra janela').waitFor(); assert.match(await pa.textContent('#ver'), /Orange Pi/); await ate(() => naPonte.includes('/atem'), 'ponte deste Mac');
  await pa.evaluate(() => { document.querySelector('#connect').click(); document.querySelector('#addBt').click(); }); await pa.locator('.blePick .it', { hasText: 'Câmera A' }).click(); await pa.click('#__bg');
  await ate(async () => (await pa.textContent('#camBar')).includes('A'), 'câmera no app'); await ate(async () => /dB/.test(await pa.textContent('#hIso')), 'ganho no app'); await ate(() => /"cams"/.test(naPonte), 'câmera aparece na ponte');
  await pa.evaluate(() => document.querySelector('#cIso button')?.click()); if (fotos) { await espera(600); await pa.screenshot({ path: path.join(fotos, '6-app.png') }); await pa.evaluate(() => document.querySelector('[data-t=exp],[data-tab=exp]')?.click()); await espera(500); await pa.screenshot({ path: path.join(fotos, '7-app-exp.png') }); }
  placa.kill(); await pa.getByText('Procurando a placa').waitFor(); const n1 = cam.tudo.length; await liga(); await pa.getByText('Procurando a placa').waitFor({ state: 'detached' }); await ate(() => cam.tudo.slice(n1).includes('StartNotify'), 'app religa a câmera'); await espera(1500);
  await pr.goto('http://127.0.0.2:9955/?placa'); await pa.getByText('sendo usada em outra janela').waitFor(); await pa.close(); ponte.close(); for (const w of ponte.clients) w.terminate();
  await pr.getByText('Câmera A, URSA').waitFor();

  // atualização: pacote ruim é recusado; o bom troca a versão, e a tela volta sozinha à câmera
  const pac = JSON.parse(fs.readFileSync(execFileSync(process.execPath, [path.join(__dirname, '..', 'pacote.js'), dir + '/p.json']).toString().trim())), manda = async (o) => { fs.writeFileSync(dir + '/p.json', JSON.stringify(o)); await pr.setInputFiles('#arq', dir + '/p.json'); await pr.click('#cfmS'); };
  await manda({ ...pac, arquivos: { ...pac.arquivos, 'placa.js': Buffer.from('isto não é (').toString('base64') } }); await pr.getByText('não passou na conferência').waitFor();
  await manda({ ...pac, arquivos: { ...pac.arquivos, '../fora.js': '' } }); await pr.getByText('nome inválido').waitFor(); assert(!fs.existsSync(dir + '/fora.js'));
  const pj = Buffer.from(pac.arquivos['package.json'], 'base64').toString().replace(pac.versao, '9.9.9'); await manda({ ...pac, versao: '9.9.9', arquivos: { ...pac.arquivos, 'package.json': Buffer.from(pj).toString('base64') } });
  await ate(() => placa.exitCode === 0, 'fechar para trocar'); assert(fs.existsSync(pasta + '/.em-prova')); await liga(); await pr.getByText('versão 9.9.9').waitFor({ timeout: 15000 }); await pr.getByText('Câmera A, URSA').waitFor({ timeout: 15000 });

  // sem ninguém na tela e fora do Wi-Fi, a placa volta para a rede salva; se a pessoa saiu do Wi-Fi, não volta
  await pr.close(); const nmj = () => JSON.parse(fs.readFileSync(nm)); fs.writeFileSync(nm, JSON.stringify({ ...nmj(), on: '' })); await ate(() => nmj().on === 'Igreja: Produção', 'voltar ao Wi-Fi sozinha');
  const ps = await nav.newPage(); await ps.goto('http://127.0.0.1:9955/'); await ps.click('#wSai'); await ps.getByText('Nenhuma rede', { exact: true }).waitFor(); await ps.close(); await espera(2500); assert.equal(nmj().on, '', 'quem saiu do Wi-Fi fica fora');

  // bloquear pelo cabo derruba a rede na hora
  const p4 = await nav.newPage(); await p4.goto('http://127.0.0.1:9955/'); await p4.click('#rdMuda'); await p4.getByText('Controlar sem o cabo USB').waitFor(); assert.equal(await new Promise((ok) => http.get({ host: '127.0.0.2', port: 9955, path: '/' }, (r) => ok(r.statusCode))), 403);
  assert.deepEqual(erros, []); await nav.close(); console.log('Tudo certo.');
})().catch((e) => { console.error(e); for (const f of filhos) console.error('---', f.tudo.slice(-1500)); process.exitCode = 1; }).finally(() => { for (const f of filhos) f.kill(); setTimeout(() => process.exit(), 300); });
