// AJA ColorBox pela rede: API REST aberta da AJA (http://IP-DO-COLORBOX/api mostra a lista completa; exemplos em github.com/aja-video/colorbox-demos).
// Só manda os campos que mudam, para não mexer no resto da configuração da caixa.
const crypto = require('crypto'), { WebSocket } = require('ws'), { Marca, espera } = require('../marcas/base'), cube = require('./cube');
const nomes = (l) => (Array.isArray(l) ? l : []).map((x) => (x && (x.userName || x.fileName)) || '');

// Proc Amp: uso do bloco 2 (3x3 Matrix) da caixa. Faixas e neutros da API da AJA (schema ProcAmp). 1000 é o número do modo Proc Amp no lugar da posição da matriz.
const PA = { gain: [0, 1.5, 1], black: [-20, 20, 0], hue: [-179, 180, 0], sat: [0, 1.5, 1] }, PA_MODO = 1000;
const lePa = (m) => { if (!m?.procAmp) return null; const o = { ligado: !!m.enabled && !m.dynamic && m.libraryEntry === PA_MODO, outro: !!m.enabled && (!!m.dynamic || (m.libraryEntry > 0 && m.libraryEntry !== PA_MODO)) }; for (const k in PA) o[k] = Math.round((+(m.procAmp[k] ?? PA[k][2]) || 0) * 100) / 100; return o; };

class ColorBox extends Marca {
  async pede(metodo, caminho, corpo, extra) {
    try { const r = await this.http(metodo, '/v2' + caminho, corpo, extra); if (!r.texto) return null; try { return JSON.parse(r.texto); } catch { return r.texto; } } // PUT e upload podem responder texto puro
    catch (e) { throw new Error(/ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|ENOTFOUND|ETIMEDOUT|EHOSTDOWN/.test(e.code + e.message) ? 'não achei nenhum ColorBox nesse IP' : e.message.replace(/a câmera pede/, 'o ColorBox pede').replace(/pela câmera/, 'pelo ColorBox').replace(/a câmera não/, 'o ColorBox não')); }
  }
  async conectar() {
    const s = await this.pede('GET', '/status'), c = await this.pede('GET', '/system/config'); if (!c || typeof c !== 'object' || !('transformMode' in c)) throw new Error('esse aparelho respondeu, mas não parece um ColorBox');
    this.nome = String(c.hostName || (s && s.hardwareName) || 'ColorBox').slice(0, 60); this.versao = String((s && s.systemAppSwVersion) || ''); this.listasEm = 0;
  }
  async estadoAtual(tudo) {
    const [r, p, c] = [await this.pede('GET', '/routing'), await this.pede('GET', '/pipelineStages'), await this.pede('GET', '/system/config')];
    if (tudo || Date.now() - this.listasEm > 15000) { this.posicoes = nomes(await this.pede('GET', '/3dLutLibrary')); this.presets = nomes(await this.pede('GET', '/systemPresetLibrary')); this.listasEm = Date.now(); }
    const l = p?.lut3d_1 || {};
    return { versao: this.versao, modo: c?.transformMode || '', bypass: !!r?.pipelineBypassUser, bypassBotao: !!r?.pipelineBypassButton, dinamica: !!l.enabled && !!l.dynamic, aoVivo: !!l.dynamic, ligada: !!l.enabled && (!!l.dynamic || l.libraryEntry > 0), entrada: l.dynamic ? 0 : l.libraryEntry || 0, posicoes: this.posicoes, presets: this.presets, procAmp: lePa(p?.m3x3_2) };
  }
  bypass(on) { return this.pede('PUT', '/routing', { pipelineBypassUser: !!on }); }
  // Só o interruptor da LUT que já está na caixa. A posição continua marcada nela, então ligar de novo volta a mesma LUT.
  async ativar(on) {
    if (on) {
      this.modoLut((await this.pede('GET', '/system/config'))?.transformMode); const r = await this.pede('GET', '/routing'), l = (await this.pede('GET', '/pipelineStages'))?.lut3d_1;
      if (r?.pipelineBypassButton) throw new Error('o bypass está ligado no botão da própria caixa. Desligue lá primeiro.');
      if (!l?.dynamic && !nomes(await this.pede('GET', '/3dLutLibrary'))[l?.libraryEntry - 1]) throw new Error('nenhuma LUT escolhida no ColorBox. Escolha uma na lista.');
      if (r?.pipelineBypassUser) await this.bypass(false);
    }
    await this.pede('PUT', '/pipelineStages', { lut3d_1: { enabled: !!on } });
    if (!!(await this.pede('GET', '/pipelineStages'))?.lut3d_1?.enabled !== !!on) throw new Error('o ColorBox não confirmou a mudança');
  }
  async procAmpLigar(on) {
    this.modoLut((await this.pede('GET', '/system/config'))?.transformMode); if (!lePa((await this.pede('GET', '/pipelineStages'))?.m3x3_2)) throw new Error('esse ColorBox não mostrou o Proc Amp');
    await this.pede('PUT', '/pipelineStages', { m3x3_2: on ? { enabled: true, dynamic: false, libraryEntry: PA_MODO } : { enabled: false } });
    const m = (await this.pede('GET', '/pipelineStages'))?.m3x3_2; if (on ? !lePa(m)?.ligado : m?.enabled) throw new Error('o ColorBox não confirmou a mudança do Proc Amp');
  }
  // Muda só o que foi pedido: os outros valores vão iguais aos que estão na caixa agora.
  async procAmp(x) {
    const novo = {}; for (const k in PA) if (x[k] !== undefined) { const v = x[k]; if (typeof v !== 'number' || !(v >= PA[k][0] && v <= PA[k][1])) throw new Error('valor fora da faixa do Proc Amp'); novo[k] = v; } if (!Object.keys(novo).length) throw new Error('nenhum valor para mudar');
    const m = (await this.pede('GET', '/pipelineStages'))?.m3x3_2, a = m?.procAmp; if (!lePa(m)?.ligado) throw new Error('o Proc Amp está desligado na caixa');
    await this.pede('PUT', '/pipelineStages', { m3x3_2: { procAmp: { gain: a.gain, black: a.black, hue: a.hue, sat: a.sat, ...novo } } });
    const d = lePa((await this.pede('GET', '/pipelineStages'))?.m3x3_2); if (!d || Object.keys(novo).some((k) => Math.abs(d[k] - novo[k]) > 0.011)) throw new Error('o ColorBox não confirmou o ajuste'); return d;
  }
  async escolher(n) {
    if (n === 0) return this.ativar(false);
    this.modoLut((await this.pede('GET', '/system/config'))?.transformMode); const l = nomes(await this.pede('GET', '/3dLutLibrary'));
    if (!Number.isInteger(n) || n < 1 || n > l.length || !l[n - 1]) throw new Error('essa posição está vazia no ColorBox');
    await this.pede('PUT', '/pipelineStages', { lut3d_1: { enabled: true, dynamic: false, libraryEntry: n } });
    const f = (await this.pede('GET', '/pipelineStages'))?.lut3d_1; if (!f?.enabled || f.libraryEntry !== n) throw new Error('o ColorBox não confirmou a troca da LUT');
  }
  modoLut(m) { if (m !== 'LUT') throw new Error(`o ColorBox está no modo ${m}. Passe para o modo LUT primeiro.`); }
  // Guarda na primeira posição livre. Se já existe uma com o mesmo nome, troca essa. Cheio: a pessoa escolhe qual trocar.
  async enviar(nome, lut, entrada) {
    this.modoLut((await this.pede('GET', '/system/config'))?.transformMode); const arq = nome.normalize('NFD').replace(/[^\w .-]/g, '').slice(0, 60).trim() + '.cube', l = await this.pede('GET', '/3dLutLibrary'); if (!Array.isArray(l) || !l.length) throw new Error('o ColorBox não mostrou as posições de LUT');
    let n = entrada; if (!n) { n = l.findIndex((x) => x?.fileName === arq) + 1 || l.findIndex((x) => !x?.fileName) + 1; if (!n) throw Object.assign(new Error('as posições do ColorBox estão cheias. Escolha qual trocar.'), { cheio: true }); }
    if (!Number.isInteger(n) || n < 1 || n > l.length) throw new Error('posição inválida');
    const b = '----vmslink' + crypto.randomBytes(12).toString('hex'), campo = (k, v) => `--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`;
    const corpo = Buffer.from(campo('kind', 'lut_3d') + campo('entry', n) + `--${b}\r\nContent-Disposition: form-data; name="file"; filename="${arq}"\r\nContent-Type: application/octet-stream\r\n\r\n${cube.escreve(cube.para33(lut))}\r\n--${b}--\r\n`);
    await this.pede('POST', '/upload', corpo, { tipo: `multipart/form-data; boundary=${b}`, timeout: 30000 });
    for (let i = 0; ; i++) { if ((await this.pede('GET', '/3dLutLibrary'))?.[n - 1]?.fileName === arq) break; if (i > 9) throw new Error('o ColorBox recebeu o arquivo, mas a LUT não apareceu na lista dele'); await espera(500); }
    await this.escolher(n); return n;
  }
  // Cor ao vivo: LUT dinâmica pelo WebSocket da porta 5000. Entra na hora e não grava na memória da caixa, que tem número limitado de gravações.
  async abreVivo() {
    this.fechaVivo(); this.modoLut((await this.pede('GET', '/system/config'))?.transformMode);
    const ws = new WebSocket(`ws://${this.ip}:${process.env.VMSLINK_COLORBOX_WS || 5000}`, { handshakeTimeout: 4000, perMessageDeflate: false });
    await new Promise((ok, no) => { ws.once('open', ok); ws.once('error', () => no(new Error('o ColorBox não abriu a conexão da cor ao vivo (porta 5000)'))); }); ws.on('error', () => {});
    try {
      await this.pede('PUT', '/pipelineStages', { lut3d_1: { enabled: true, dynamic: true } }); await espera(500); // a AJA pede essa pausa antes da primeira LUT
      const l = (await this.pede('GET', '/pipelineStages'))?.lut3d_1; if (!l?.dynamic || !l.enabled) throw new Error('o ColorBox não confirmou o modo de LUT dinâmica');
    } catch (e) { ws.terminate(); throw e; }
    this.ws = ws;
  }
  async mandaVivo(lut) {
    if (this.ws?.readyState !== WebSocket.OPEN) await this.abreVivo(); const ws = this.ws;
    await new Promise((ok, no) => { const t = setTimeout(() => { ws.terminate(); no(new Error('o ColorBox parou de receber a cor')); }, 4000); ws.send(cube.dinamica(cube.para33(lut)), (e) => { clearTimeout(t); e ? no(new Error('a conexão com o ColorBox caiu')) : ok(); }); });
  }
  fechaVivo() { this.ws?.terminate(); this.ws = null; }
  paraModoLut() { return this.pede('PUT', '/system/config', { transformMode: 'LUT' }); }
  async preset(n) {
    if (!nomes(await this.pede('GET', '/systemPresetLibrary'))[n - 1]) throw new Error('esse preset está vazio');
    await this.pede('PUT', '/libraryControl', { library: 'systemPreset', entry: n, action: 'RecallEntry' }); await espera(500);
    const e = (await this.pede('GET', '/libraryControl'))?.errorMsg; if (e) throw new Error('o ColorBox recusou o preset: ' + String(e).slice(0, 120));
  }
}
module.exports = ColorBox;
