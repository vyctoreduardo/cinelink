// O atraso da internet não pode entrar no timecode. Uso: node nuvem/teste/atraso.js
const assert = require('assert'), espera = (ms) => new Promise((r) => setTimeout(r, ms));
// servidor de mentira a 150 ms de um aparelho e 80 ms do outro
const todos = []; const ATRASO = { cel: 150, nb: 80 }; let quem;
globalThis.WebSocket = class { constructor() { this.eu = quem; this.readyState = 0; this.bufferedAmount = 0; todos.push(this); setTimeout(() => { this.readyState = 1; this.onopen(); this.vem({ type: 'remote', cams: this.eu === 'nb' ? [{ id: 'x', name: 'X' }] : [] }, 0); }, 20); }
  vem(m, ms) { setTimeout(() => this.onmessage({ data: typeof m === 'string' ? m : JSON.stringify(m) }), ms); }
  send(d) { const ms = ATRASO[this.eu]; if (d === 'ping') return this.vem('pong', 2 * ms); for (const o of todos) if (o !== this) o.vem(d, ms + ATRASO[o.eu]); } close() {} };
require('../../internet.js');
const h = () => ({ status() {}, cams() {}, upd() {}, cmd() {}, caiu() {}, semCam() {}, reenvia() {} }), N = globalThis.VMSInternet;
(async () => {
  quem = 'cel'; const cel = new N(h()); cel.liga('a', 'A'.repeat(20)); quem = 'nb'; const nb = new N(h()); nb.liga('a', 'A'.repeat(20)); await espera(600);
  const agora = () => { const s = (Date.now() / 1000) % 86400; return s; }, txt = (s) => { const f = Math.floor(s * 24); return [f / 86400, f / 1440 % 60, f / 24 % 60, f % 24].map((x) => String(Math.floor(x)).padStart(2, '0')).join(':'); };
  cel.leva('x', 'fps', '24'); const t = setInterval(() => cel.leva('x', 'timecode', txt(agora())), 200); await espera(2500);
  const e = N.tcDif(nb.tcDe('x').s, agora()); assert(Math.abs(e) < 0.12, `erro de ${e} s`); console.log(`✓ com 460 ms de ida e volta entre os dois, o timecode erra só ${Math.round(Math.abs(e) * 1000)} ms`);
  clearInterval(t); await espera(4500); assert.equal(nb.tcDe('x').anda, false); console.log('✓ timecode que para na câmera para também no notebook');
  assert(Math.abs(N.tcDif(5, 86398) - 7) < 1e-9); console.log('✓ a virada da meia-noite não vira alarme falso'); process.exit();
})().catch((e) => { console.error('✕', e.message); process.exit(1); });
