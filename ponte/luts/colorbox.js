// AJA ColorBox pela rede: API REST aberta da AJA (http://IP-DO-COLORBOX/api mostra a lista completa; exemplos em github.com/aja-video/colorbox-demos).
// Só manda os campos que mudam, para não mexer no resto da configuração da caixa.
const crypto = require('crypto'), { Marca, espera } = require('../marcas/base'), cube = require('./cube');
const nomes = (l) => (Array.isArray(l) ? l : []).map((x) => (x && (x.userName || x.fileName)) || '');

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
    return { versao: this.versao, modo: c?.transformMode || '', bypass: !!r?.pipelineBypassUser, bypassBotao: !!r?.pipelineBypassButton, ligada: !!l.enabled && (!!l.dynamic || l.libraryEntry > 0), entrada: l.dynamic ? 0 : l.libraryEntry || 0, posicoes: this.posicoes, presets: this.presets };
  }
  bypass(on) { return this.pede('PUT', '/routing', { pipelineBypassUser: !!on }); }
  async escolher(n) {
    this.modoLut((await this.pede('GET', '/system/config'))?.transformMode); const l = nomes(await this.pede('GET', '/3dLutLibrary'));
    if (!Number.isInteger(n) || n < 0 || n > l.length || (n && !l[n - 1])) throw new Error('essa posição está vazia no ColorBox');
    await this.pede('PUT', '/pipelineStages', { lut3d_1: { enabled: n > 0, dynamic: false, libraryEntry: n } });
    const f = (await this.pede('GET', '/pipelineStages'))?.lut3d_1; if (!!f?.enabled !== n > 0 || (n && f.libraryEntry !== n)) throw new Error('o ColorBox não confirmou a troca da LUT');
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
  paraModoLut() { return this.pede('PUT', '/system/config', { transformMode: 'LUT' }); }
  async preset(n) {
    if (!nomes(await this.pede('GET', '/systemPresetLibrary'))[n - 1]) throw new Error('esse preset está vazio');
    await this.pede('PUT', '/libraryControl', { library: 'systemPreset', entry: n, action: 'RecallEntry' }); await espera(500);
    const e = (await this.pede('GET', '/libraryControl'))?.errorMsg; if (e) throw new Error('o ColorBox recusou o preset: ' + String(e).slice(0, 120));
  }
}
module.exports = ColorBox;
