// Peças comuns das câmeras de outras marcas. Cada marca é um arquivo nesta pasta com uma classe que estende Marca:
//   conectar()            abre a conexão, preenche this.nome, this.modelo e this.acoes (só o que a câmera tem)
//   executar(acao, args)  mesma lista de ações das câmeras Blackmagic (transports.js), mais as de movimento:
//                         panTilt(x,y) e zoomVel(v) e focoVel(v) de -1 a 1 (0 para), presetIr(n), presetSalvar(n), posInicial(), focoManual(), focoUmaVez(), ajuste(n, valor)
//   emit(chave, valor)    mesmas chaves que o app já mostra (recording, iso, wb, shutter, fstop, timecode…), focoModo ('auto' ou 'manual')
//                         e ajustes: [{n, g: 'foco'|'lente'|'expo'|'cor', nome, ops: [nomes], v: índice} ou {…, min, max, v}], desenhados pelo app
const http = require('http'), crypto = require('crypto'), net = require('net');

const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const limita = (v, a, b) => Math.max(a, Math.min(b, v));
const maisPerto = (lista, v) => lista.reduce((m, x) => (Math.abs(x - v) < Math.abs(m - v) ? x : m), lista[0]);
// exposição (f-stop, obturador, ISO): a distância que importa é em stops
const maisPertoLog = (lista, v) => lista.reduce((m, x) => (Math.abs(Math.log(x / v)) < Math.abs(Math.log(m / v)) ? x : m), lista[0]);

class Marca {
  constructor(host, opc = {}) {
    const m = /^([^:]+)(?::(\d+))?$/.exec(host); this.ip = m[1]; this.porta = +(m[2] || 0); this.host = host; this.opc = opc;
    this.nome = host; this.modelo = ''; this.acoes = []; this.faixas = {}; this.estado = {}; this.intervalo = 40;
    this.fila = new Map(); this.andando = false; this.ouvir = () => {}; this.log = () => {}; this.fechada = false; this.relogios = [];
  }
  // nome curto e único: modelo + fim do número de série (ou do IP). Sem ":" porque o app usa os dois pontos para a letra da câmera.
  batiza(marca, modelo, serie) {
    const fim = String(serie || '').replace(/\W/g, '').slice(-4) || (net.isIP(this.ip) ? this.ip.split('.').pop() : this.ip.replace(/\.local$/, ''));
    this.modelo = String(modelo || marca); this.nome = `${this.modelo.toLowerCase().includes(marca.toLowerCase()) ? '' : marca + ' '}${this.modelo} ${fim}`.replace(/:/g, ' ').trim();
  }
  emit(k, v) {
    this.vivo(); if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) return;
    const s = JSON.stringify(v); if (this.estado[k] !== undefined && JSON.stringify(this.estado[k]) === s && k !== 'recording') return;
    this.estado[k] = v; this.ouvir('upd', k, v);
  }
  vivo() { const t = Date.now(); if (t - (this.vivoEm || 0) > 900) { this.vivoEm = t; this.ouvir('upd', 'vivo', 1); } }
  cada(ms, fn) { // laço que nunca se sobrepõe; duas falhas seguidas contam como queda
    let falhas = 0, parado = false; const laco = async () => {
      while (!parado && !this.fechada) { try { await fn(); falhas = 0; } catch (e) { if (++falhas >= 3 && !parado) { parado = true; this.caiu(e.message); return; } } await espera(ms); }
    }; laco(); this.relogios.push(() => { parado = true; });
  }
  caiu(msg) { if (this.fechada || this.caida) return; this.caida = true; this.ouvir('caiu', msg); }
  // O último valor de cada ajuste vence (arrastar um botão não enche a câmera de comandos). REC entra na frente.
  // O app e a mesa falam em ângulo ou velocidade, ISO ou dB, f-stop ou 0 a 1: aqui vira o que esta câmera usa.
  traduz(a, x) {
    const tem = (k) => this.acoes.includes(k), fps = parseFloat(this.estado.fps) || 24, tr = {
      shutterAngle: ['shutterSpeed', () => [fps * 360 / x[0]]], shutterSpeed: ['shutterAngle', () => [limita(fps * 360 / x[0], 1, 360)]],
      gainDb: ['iso', () => [800 * 2 ** (x[0] / 6)]], iso: ['gainDb', () => [6 * Math.log2(x[0] / 800)]], // 0 dB = ISO 800
      iris: ['fstop', () => { const f = this.faixas.fstop?.length ? this.faixas.fstop : [2.8, 22], lo = Math.min(...f), hi = Math.max(...f); return [lo * (hi / lo) ** (1 - limita(x[0], 0, 1))]; }],
      fstop: ['iris', () => [limita(1 - Math.log(x[0] / 1.6) / Math.log(11 / 1.6), 0, 1)]],
    }[a];
    return !tem(a) && tr && tem(tr[0]) ? [tr[0], tr[1]()] : [a, x];
  }
  pedir(acao, args) {
    [acao, args] = this.traduz(acao, args); if (!this.acoes.includes(acao)) return false;
    const ch = this.chave(acao, args), item = [acao, args], nova = acao === 'record' ? new Map([[ch, item], ...[...this.fila].filter(([k]) => k !== ch)]) : this.fila.set(ch, item);
    this.fila = nova; this.anda(); return true;
  }
  chave(acao) { return acao; }
  async anda() {
    if (this.andando) return; this.andando = true;
    while (this.fila.size && !this.fechada) {
      const [ch, [a, args]] = this.fila.entries().next().value; this.fila.delete(ch);
      try { await this.executar(a, args); } catch (e) { this.log('!', e.frase || `${a}: ${e.message}`); }
      await espera(this.intervalo);
    }
    this.andando = false;
  }
  fechar() { this.fechada = true; for (const p of this.relogios) p(); this.desligar?.(); }

  // HTTP com senha Digest ou Basic (Canon). Só devolve o corpo quando a câmera responde 2xx.
  async http(metodo, caminho, corpo, extra = {}) {
    const porta = extra.porta || this.porta || 80, dados = corpo == null ? null : Buffer.isBuffer(corpo) ? corpo : Buffer.from(typeof corpo === 'string' ? corpo : JSON.stringify(corpo));
    const uma = (auth) => new Promise((ok, no) => {
      const req = http.request({ host: this.ip, port: porta, path: caminho, method: metodo, timeout: extra.timeout || 4000, agent: extra.agent, headers: { ...(dados ? { 'Content-Type': extra.tipo || 'application/json', 'Content-Length': dados.length } : {}), ...(auth ? { Authorization: auth } : {}) } }, (r) => {
        const p = []; let n = 0; r.on('data', (d) => { n += d.length; if (n > 4e6) req.destroy(new Error('resposta grande demais')); else p.push(d); });
        r.on('end', () => ok({ status: r.statusCode, headers: r.headers, texto: Buffer.concat(p).toString('utf8') })); r.on('error', no);
      });
      req.on('timeout', () => req.destroy(new Error('a câmera não respondeu'))); req.on('error', no); req.end(dados || undefined);
    });
    let r = await uma(this.desafio && this.autoriza(metodo, caminho));
    if (r.status === 401) {
      this.desafio = r.headers['www-authenticate'] || '';
      if (!this.opc.usuario) throw new Error('a câmera pede usuário e senha');
      r = await uma(this.autoriza(metodo, caminho)); if (r.status === 401) throw new Error('usuário ou senha recusados pela câmera');
    }
    if (r.status < 200 || r.status > 299) { const e = new Error(`resposta ${r.status}${r.texto ? ' ' + r.texto.replace(/<[^>]*>|\s+/g, ' ').trim().slice(0, 80) : ''}`); e.status = r.status; throw e; }
    return r;
  }
  async json(metodo, caminho, corpo, extra) { const r = await this.http(metodo, caminho, corpo, extra); return r.texto ? JSON.parse(r.texto) : null; }
  autoriza(metodo, uri) {
    const u = this.opc.usuario || '', s = this.opc.senha || '', d = this.desafio;
    if (!/^digest/i.test(d)) return 'Basic ' + Buffer.from(`${u}:${s}`).toString('base64');
    const c = (k) => (new RegExp(k + '="?([^",]+)"?', 'i').exec(d) || [])[1] || '', md5 = (x) => crypto.createHash('md5').update(x).digest('hex');
    const nonce = c('nonce'), realm = c('realm'), qop = /\bauth\b/.test(c('qop')) ? 'auth' : ''; this.nc = this.nonce === nonce ? this.nc + 1 : 1; this.nonce = nonce;
    const nc = this.nc.toString(16).padStart(8, '0'), cn = crypto.randomBytes(8).toString('hex'), a1 = md5(`${u}:${realm}:${s}`), a2 = md5(`${metodo}:${uri}`);
    const resp = md5(qop ? `${a1}:${nonce}:${nc}:${cn}:${qop}:${a2}` : `${a1}:${nonce}:${a2}`), op = c('opaque');
    return `Digest username="${u}", realm="${realm}", nonce="${nonce}", uri="${uri}", response="${resp}", algorithm=MD5${qop ? `, qop=${qop}, nc=${nc}, cnonce="${cn}"` : ''}${op ? `, opaque="${op}"` : ''}`;
  }
}

// Guarda a correção de cor inteira: a mesa manda um grupo por vez, mas várias marcas juntam tudo num comando só.
const corNeutra = () => ({ lift: [0, 0, 0, 0], gamma: [0, 0, 0, 0], gain: [1, 1, 1, 1], offset: [0, 0, 0, 0], sat: 1, hue: 0 });
module.exports = { Marca, espera, limita, maisPerto, maisPertoLog, corNeutra };
