// Testa a tela da placa de ponta a ponta, com Bluetooth, câmera e Wi-Fi simulados. Precisa de dbus-daemon e Playwright.
// Uso: node teste/placa.js [pasta para as imagens]
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawn, execFileSync } = require('child_process'), { WebSocket } = require('ws'), { chromium } = require('playwright');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'placa-')), fotos = process.argv[2], filhos = [], espera = (ms) => new Promise((r) => setTimeout(r, ms)), nm = path.join(dir, 'nm.json');
const abre = (c, a, env) => { const p = spawn(c, a, { env: { ...process.env, ...env } }); p.tudo = ''; for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { p.tudo += d; }); filhos.push(p); return p; };
const ate = async (f, m) => { for (let i = 0; i < 60; i++) { if (await f()) return; await espera(100); } throw new Error('não aconteceu: ' + m); };
(async () => {
  fs.writeFileSync(path.join(dir, 'bus.conf'), `<!DOCTYPE busconfig PUBLIC "-//freedesktop//DTD D-Bus Bus Configuration 1.0//EN" "http://www.freedesktop.org/standards/dbus/1.0/busconfig.dtd"><busconfig><type>session</type><listen>unix:path=${dir}/bus</listen><policy context="default"><allow send_destination="*" eavesdrop="true"/><allow eavesdrop="true"/><allow own="*"/></policy></busconfig>`);
  fs.writeFileSync(nm, '{"on":"","salvas":[]}'); fs.mkdirSync(dir + '/bin'); fs.symlinkSync(path.join(__dirname, 'nmcli-falso.js'), dir + '/bin/nmcli');
  const env = { DBUS_SYSTEM_BUS_ADDRESS: `unix:path=${dir}/bus`, NMCLI_FALSO: nm, PATH: `${dir}/bin:${process.env.PATH}`, VMSLINK_IP: '127.0.0.1', PORT: '9955' };
  abre('dbus-daemon', ['--config-file=' + dir + '/bus.conf', '--nofork']); await ate(() => fs.existsSync(dir + '/bus'), 'D-Bus');
  const cam = abre(process.execPath, [path.join(__dirname, 'bluez-falso.js')], env); await ate(() => cam.tudo.includes('pronto'), 'BlueZ falso ' + cam.tudo);
  const placa = abre(process.execPath, [path.join(__dirname, '..', 'placa.js')], env); await ate(() => placa.tudo.includes('http://'), 'placa ' + placa.tudo);
  await espera(800); assert(!cam.tudo.includes('chamou'), 'sem o Mac, a placa não mexe no Bluetooth');

  // quem não é a tela do Mac fica de fora
  const cod = (h) => new Promise((ok) => http.get({ host: '127.0.0.1', port: 9955, path: '/', headers: h }, (r) => ok(r.statusCode)));
  assert.equal(await cod({ host: 'site-ruim.com' }), 403); assert.equal(await cod({ host: '127.0.0.1:9955' }), 200);
  const ws = new WebSocket('ws://127.0.0.1:9955/mac', { origin: 'http://site-ruim.com' }); assert.match((await new Promise((ok) => ws.on('error', ok))).message, /401/);

  const nav = await chromium.launch(), pg = await nav.newPage({ viewport: { width: 1180, height: 760 }, deviceScaleFactor: fotos ? 2 : 1, colorScheme: 'dark' }), erros = []; pg.on('pageerror', (e) => erros.push(e.message));
  const foto = async (n) => { if (fotos) { await espera(300); await pg.screenshot({ path: path.join(fotos, n + '.png') }); } }, tem = (t) => pg.getByText(t).first().waitFor({ timeout: 6000 });
  await pg.goto('http://127.0.0.1:9955/'); await tem('Ligada ao Mac');

  // Wi-Fi: senha errada não fica guardada; a certa conecta e nunca religa sozinha
  await pg.click('#wBusca'); await tem('Igreja: Produção'); assert.equal(await pg.locator('#wLs .it').count(), 2, 'rede repetida e rede sem nome não aparecem');
  const entra = async (s) => { await pg.locator('#wLs .it').first().click(); await pg.fill('#senV', s); await pg.click('#sen .pri'); };
  await entra('errada12'); await tem('a senha não foi aceita'); assert.equal(JSON.parse(fs.readFileSync(nm)).salvas.length, 0);
  await entra('camera123'); await tem('Igreja: Produção, endereço 192.168.10.77'); assert.equal(JSON.parse(fs.readFileSync(nm)).salvas[0].auto, 'no'); assert(!placa.tudo.includes('camera123'), 'senha não vai para o registro');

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
  assert.deepEqual(erros, []); await nav.close(); console.log('Tudo certo.');
})().catch((e) => { console.error(e); for (const f of filhos) console.error('---', f.tudo.slice(-1500)); process.exitCode = 1; }).finally(() => { for (const f of filhos) f.kill(); setTimeout(() => process.exit(), 300); });
