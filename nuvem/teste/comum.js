const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const { WebSocket } = require('../../ponte/node_modules/ws');
const espera = (ms) => new Promise((r) => setTimeout(r, ms)), COD = 'ABCDEFGHJKLMNPQRSTUV', N = path.join(__dirname, '..');
// o mesmo motor do Cloudflare (workerd), rodando neste computador
async function sobe(porta) {
  const dados = fs.mkdtempSync(path.join(os.tmpdir(), 'nuvem-')); let saida = '';
  const p = spawn(process.execPath, [path.join(N, 'node_modules/wrangler/bin/wrangler.js'), 'dev', '--port', porta, '--inspector-port', porta + 1000, '--persist-to', dados], { cwd: N, detached: true, env: { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' } });
  p.stdout.on('data', (d) => saida += d); p.stderr.on('data', (d) => saida += d);
  const fim = () => { try { process.kill(-p.pid); } catch {} fs.rmSync(dados, { recursive: true, force: true }); };
  for (let i = 0; i < 80; i++) { if (await fetch(`http://127.0.0.1:${porta}/sala`).then((r) => r.status === 426, () => false)) return { host: `127.0.0.1:${porta}`, fim, saida: () => saida }; await espera(500); }
  fim(); throw new Error('o servidor não abriu\n' + saida);
}
async function liga(host, cod) {
  const w = new WebSocket(`ws://${host}/sala`, cod ? ['vmslink', 'c.' + cod] : ['vmslink']), o = { w, msgs: [], manda: (m) => w.send(JSON.stringify(m)), cams: () => o.msgs.filter((m) => m.type === 'remote').at(-1)?.cams || [] };
  w.on('message', (d) => { if (String(d) !== 'pong') o.msgs.push(JSON.parse(d)); }); w.on('close', (c) => o.fechou = c); w.on('error', () => {});
  await new Promise((r) => { w.on('open', () => { o.aberta = true; r(); }); w.on('error', r); }); return o;
}
module.exports = { sobe, liga, espera, COD };
