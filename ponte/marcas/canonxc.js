// Canon XC: PTZ CR-N e CR-X, filmadoras XF605 e Cinema EOS com XC (C50, C80, C300 III, C400, C500 II…). HTTP, com usuário e senha da câmera se ela pedir.
// info.cgi devolve "chave==valor" (":=" quando mudou). Só entra no app o que a câmera listar.
// Regras do protocolo: a exposição só obedece com c.1.shooting e c.1.exp em manual e o modo de cada ajuste fora do automático; perto/longe só com o foco em manual.
const { Marca, limita, maisPerto, maisPertoLog } = require('./base');
const C = '/-wvhttp-01-/';
const NOMES = { fullauto: 'Tudo automático', auto: 'Automático', manual: 'Manual', scene: 'Cena', tv: 'Obturador (Tv)', av: 'Íris (Av)', off: 'Desligado', on: 'Ligado', on1: 'Ligado', faceonly: 'Só rosto', facecatch: 'Rosto e segue', ppl_only: 'Só pessoas', ppl_catch: 'Pessoas e segue', anml_only: 'Só animais', anml_catch: 'Animais e segue', low: 'Baixo', normal: 'Normal', high: 'Alto', portrait: 'Retrato', sports: 'Esporte', lowlight: 'Pouca luz', spotlight: 'Refletor', center: 'Padrão', backlight: 'Contraluz', assist: 'Segue a íris', fixed: 'Fixo', speed: 'Velocidade', angle: 'Ângulo', wb_a: 'Guardado A', wb_b: 'Guardado B', daylight: 'Luz do dia', tungsten: 'Tungstênio', kelvin: 'Kelvin', video: 'Vídeo', neutral: 'Neutro', dzoom: 'Digital', mag: 'Teleconversor', advanced: 'Avançado', start: 'No começo', stop: 'No fim', both: 'Começo e fim' };
// [grupo do app, nome, comando, lista ou [mín, máx] usados se a câmera informar o valor sem dizer as opções]
const AJUSTES = [
  ['foco', 'Detectar rosto', 'c.1.focus.detect', ['off', 'faceonly', 'facecatch']], ['foco', 'Detectar olhos', 'c.1.focus.detect.eye'], ['foco', 'Velocidade do foco automático', 'c.1.focus.auto.speed'], ['foco', 'Resposta do foco automático', 'c.1.focus.auto.resp'], ['foco', 'Seguir o assunto', 'c.1.focus.auto.track'],
  ['lente', 'Estabilizador', 'c.1.is', ['off', 'on1']], ['lente', 'Zoom digital', 'c.1.zoom.mode'], ['lente', 'Suavizar o zoom', 'c.1.zoom.accel'],
  ['expo', 'Modo de exposição', 'c.1.shooting', ['fullauto', 'manual']], ['expo', 'Exposição no manual', 'c.1.exp'], ['expo', 'Cena', 'c.1.scene'], ['expo', 'Íris', 'c.1.me.diaphragm.mode', ['auto', 'manual']], ['expo', 'Obturador', 'c.1.me.shutter.mode', ['auto', 'speed']], ['expo', 'Ganho', 'c.1.me.gain.mode', ['auto', 'manual']], ['expo', 'ISO', 'c.1.me.iso.mode', ['auto', 'manual']],
  ['expo', 'Compensação', 'c.1.ae.brightness'], ['expo', 'Medição de luz', 'c.1.ae.photometry'], ['expo', 'Limite do ganho automático', 'c.1.ae.gainlimit.max'], ['expo', 'Resposta do automático', 'c.1.ae.resp'], ['expo', 'Reduzir cintilação', 'c.1.ae.flickerreduct', ['off', 'auto']], ['expo', 'Filtro ND', 'c.1.nd.mode', ['assist', 'fixed']], ['expo', 'Branco', 'c.1.wb'],
  ['cor', 'Imagem', 'c.1.cp'], ['cor', 'Gama', 'c.1.gamma'], ['cor', 'Matriz de cor', 'c.1.colormatrix'], ['cor', 'Gama do preto', 'c.1.blackgamma', [-50, 50]], ['cor', 'Joelho', 'c.1.knee', ['off', 'on']], ['cor', 'Inclinação do joelho', 'c.1.knee.slope', [-35, 50]], ['cor', 'Saturação do joelho', 'c.1.knee.saturation', [-10, 10]], ['cor', 'Saturação das sombras', 'c.1.lowkeysaturation', ['off', 'on']], ['cor', 'Nível nas sombras', 'c.1.lowkeysaturation.level', [-50, 50]], ['cor', 'Nitidez', 'c.1.ac', [-10, 50]], ['cor', 'Redução de ruído', 'c.1.nr', [0, 12]], ['cor', 'Barras de cor', 'c.1.colorbar', ['off', 'on']],
];
const num = (v) => v !== undefined && v !== '' && Number.isFinite(+v);

class CanonXC extends Marca {
  async ler() { const r = await this.http('GET', C + 'info.cgi'); const o = {}; for (const l of r.texto.split(/\r?\n/)) { const m = /^([\w.]+)\s*(?::|=)?=\s*(.*)$/.exec(l.trim()); if (m) o[m[1]] = m[2].trim(); } return o; }
  async cmd(p, onde = 'control.cgi') {
    const r = await this.http('GET', C + onde + '?' + Object.entries(p).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')), s = r.headers['livescope-status'];
    if (s && s !== '0') throw new Error('a Canon recusou (código ' + s + ')');
  }
  async poe(k, v) { await this.cmd({ [k]: v }); this.i[k] = String(v); } // manda e guarda como valor atual
  tem(k) { return this.i[k] !== undefined; }
  async conectar() {
    this.intervalo = 40; this.i = await this.ler(); if (!Object.keys(this.i).length) throw new Error('a câmera respondeu, mas não pelo protocolo XC');
    this.batiza('Canon', this.i['s.hardware'] || this.i['c.1.type'] || 'XC', this.i['s.serial'] || ''); const h = (k) => this.tem(k), a = [];
    if (h('c.1.pan') || h('c.1.tilt')) a.push('panTilt', 'posInicial'); if (h('c.1.me.iso')) a.push('iso'); if (h('c.1.me.gain')) a.push('gainDb'); if (h('c.1.me.diaphragm')) a.push('fstop'); if (h('c.1.me.diaphragm.mode')) a.push('autoIris'); if (h('c.1.me.shutter')) a.push('shutterSpeed'); if (h('c.1.me.angle')) a.push('shutterAngle');
    if (h('c.1.wb.kelvin')) a.push('wb'); if (h('c.1.wb')) a.push('autoWB'); if (h('c.1.zoom')) a.push('zoomVel'); if (this.zf()) a.push('zoom'); if (h('c.1.blacklevel')) a.push('lift'); if (h('c.1.wb.shift.rgain')) a.push('gain'); if (h('p') || h('p.count')) a.push('presetIr', 'presetSalvar'); if (h('f.rec.status')) a.push('record');
    if (h('c.1.nd.filter') && !h('c.1.nd.mode')) a.push('nd'); // com nd.mode (CR-N100, N300, N350, N400) o filtro é só leitura: muda pelo ajuste "Filtro ND"
    if (h('c.1.focus')) a.push('autoFocus', 'focoManual', 'focoVel', 'focoUmaVez');
    this.tabela = AJUSTES.map((t, n) => this.opcoes(t, n)).filter(Boolean); if (this.tabela.length) a.push('ajuste');
    this.acoes = a; for (const [k, c] of [['iso', 'c.1.me.iso'], ['fstop', 'c.1.me.diaphragm'], ['shutterSpeed', 'c.1.me.shutter'], ['shutterAngle', 'c.1.me.angle'], ['wb', 'c.1.wb.kelvin']]) { const l = this.lista(c); if (l) this.faixas[k] = l.map((x) => x / this.esc(c)); }
    this.mostra(); this.cada(1000, async () => { const m = this.mandados, n = await this.ler(); if (m !== this.mandados || this.andando) return this.vivo(); Object.assign(this.i, n); this.mostra(); }); // leitura feita no meio de um comando já nasce velha
  }
  // ---- ajustes que o app desenha sozinho: lista de opções ou faixa ----
  opcoes([g, nome, k, padrao], n) {
    if (!this.tem(k)) return null; const l = this.i[k + '.list'], lo = this.i[k + '.min'], hi = this.i[k + '.max'], ehLista = padrao && typeof padrao[0] === 'string';
    if (l || ehLista) { const ops = l ? l.split(',').map((x) => x.trim()).filter(Boolean) : padrao; return ops.length > 1 ? { n, g, nome, k, ops } : null; }
    const f = num(lo) && num(hi) ? [+lo, +hi] : padrao; return f && f[1] > f[0] && num(this.i[k]) ? { n, g, nome, k, f } : null;
  }
  rotulo(k, o) { return k === 'c.1.ae.brightness' && num(o) ? (+o > 0 ? '+' : '') + String(+o / 4).replace('.', ',') : NOMES[o] || String(o).replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase()).replace(/\b(hlg|pq|bt|hdr|clog)\B|\b(hlg|pq|hdr)\b/gi, (x) => x.toUpperCase()); }
  ajustes() { return this.tabela.map(({ n, g, nome, k, ops, f }) => (ops ? { n, g, nome, ops: ops.map((o) => this.rotulo(k, o)), v: ops.indexOf(this.i[k]) } : { n, g, nome, min: f[0], max: f[1], v: num(this.i[k]) ? +this.i[k] : null })); }
  async ajustar(n, x) {
    const t = this.tabela.find((y) => y.n === n); if (!t) return; const v = t.ops ? t.ops[x] : limita(Math.round(x), t.f[0], t.f[1]); if (v === undefined || !Number.isFinite(x)) return;
    try {
      if (t.k === 'c.1.exp') await this.modo('c.1.shooting', 'manual'); if (t.k === 'c.1.scene') await this.modo('c.1.shooting', 'scene'); if (t.k.startsWith('c.1.me.')) await this.manual();
      await this.poe(t.k, v);
    } catch (e) { delete this.estado.ajustes; e.frase = `a câmera não aceitou mudar "${t.nome}" agora`; throw e; }
  }
  pedir(a, x) { const r = super.pedir(a, x); if (r) this.mandados = (this.mandados || 0) + 1; return r; }
  chave(a, x) { return a === 'ajuste' ? 'ajuste' + x[0] : a; } // dois ajustes diferentes seguidos não se apagam na fila
  lista(c) { const l = (this.i[c + '.list'] || '').split(',').filter((x) => x.trim() !== '').map(Number).filter((x) => x > 0 || (x === 0 && /gain$/.test(c))); return l.length ? l : null; }
  // a escala muda por ajuste: diafragma vem ×100, ângulo ×100 e ganho ×10 quando a câmera usa números inteiros grandes
  esc(c) { const m = Math.max(Math.abs(+this.i[c]) || 0, ...(this.lista(c) || [0])); return /diaphragm$/.test(c) ? (m > 64 ? 100 : 1) : /angle$/.test(c) ? (m > 720 ? 100 : 1) : /gain$/.test(c) ? (m > 54 || !this.lista(c) ? 10 : 1) : 1; }
  mostra() {
    const o = this.i, v = (c) => (num(o[c]) ? +o[c] / this.esc(c) : null), e = (k, x) => x != null && x > -100 && this.emit(k, x);
    if (v('c.1.me.iso') > 0) e('iso', v('c.1.me.iso')); e('gainDb', v('c.1.me.gain')); if (v('c.1.me.diaphragm') > 0) e('fstop', v('c.1.me.diaphragm')); if (v('c.1.wb.kelvin') > 0) e('wb', v('c.1.wb.kelvin'));
    if (v('c.1.me.angle') > 0 && !/speed/i.test(o['c.1.me.shutter.mode'] || '')) this.emit('shutter', v('c.1.me.angle') + '°'); else if (v('c.1.me.shutter') > 0) this.emit('shutter', '1/' + v('c.1.me.shutter'));
    if (num(o['c.1.nd.filter'])) this.emit('nd', this.stops(+o['c.1.nd.filter'])); if (v('c.1.zoom') != null && this.zf()) { const [t, w] = this.zf(); this.emit('zoom', limita((w - v('c.1.zoom')) / (w - t), 0, 1)); }
    if (/^(auto|manual)$/.test(o['c.1.focus'])) this.emit('focoModo', o['c.1.focus']); if (o['f.rec.status'] !== undefined) this.emit('recording', o['f.rec.status'] === 'rec'); this.emit('ajustes', this.ajustes());
  }
  stops(f) { return f >= 100 ? Math.round(Math.log2(f / 100)) : f > 1 ? Math.round(Math.log2(f)) : 0; } // 400 = ND 1/4 = 2 stops
  zf() { const a = +this.i['c.1.zoom.min'], b = +this.i['c.1.zoom.max']; return b > a ? [a, b] : null; } // o número é o campo de visão: menor = mais tele
  async modo(k, v) { if (this.tem(k) && this.i[k] !== v) await this.poe(k, v); }
  async manual() { await this.modo('c.1.shooting', 'manual'); await this.modo('c.1.exp', 'manual'); }
  async exp(c, v) { await this.manual(); await this.modo(c === 'c.1.me.angle' ? 'c.1.me.shutter.mode' : c + '.mode', /shutter$/.test(c) ? 'speed' : /angle$/.test(c) ? 'angle' : 'manual'); const l = this.lista(c), n = v * this.esc(c); await this.poe(c, l ? (n > 0 && l[0] > 0 ? maisPertoLog(l, n) : maisPerto(l, n)) : Math.round(n)); }
  async tally(pgm, pvw) { if (!this.tem('f.tally')) return; await this.cmd(pgm || pvw ? { 'f.tally.mode': pgm ? 'program' : 'preview', 'f.tally': 'on' } : { 'f.tally': 'off' }); }
  async executar(a, x) { await this.faz(a, x); if (!/^(panTilt|zoomVel|focoVel|zoom)$/.test(a)) this.mostra(); }
  async faz(a, x) {
    const vel = (v) => Math.round(10 + Math.abs(v) * 9990), pct = (v) => Math.round(limita(v, -1, 1) * 50);
    switch (a) {
      case 'record': await this.cmd({ 'f.rec': x[0] ? 'on' : 'off' }); return; // o app só mostra REC quando a câmera confirmar em f.rec.status
      case 'iso': return this.exp('c.1.me.iso', x[0]); case 'gainDb': return this.exp('c.1.me.gain', x[0]); case 'fstop': return this.exp('c.1.me.diaphragm', x[0]); case 'shutterSpeed': return this.exp('c.1.me.shutter', x[0]); case 'shutterAngle': return this.exp('c.1.me.angle', x[0]);
      case 'autoIris': await this.manual(); return this.poe('c.1.me.diaphragm.mode', 'auto');
      case 'wb': { const l = this.lista('c.1.wb.kelvin'); await this.modo('c.1.wb', 'kelvin'); return this.poe('c.1.wb.kelvin', l ? maisPertoLog(l, x[0]) : Math.round(x[0] / 100) * 100); } case 'autoWB': return this.poe('c.1.wb', 'auto');
      case 'nd': { const l = this.lista('c.1.nd.filter') || [400, 1600, 6400]; return this.poe('c.1.nd.filter', maisPerto([0, ...l], x[0] < 1 ? 0 : maisPertoLog(l, 100 * 2 ** x[0]))); }
      case 'zoom': { const z = this.zf(); return this.cmd({ 'c.1.zoom': Math.round(z[1] - x[0] * (z[1] - z[0])) }); }
      case 'zoomVel': {
        if (!x[0]) return this.cmd({ 'c.1.zoom': 'stop' }); const vai = (m) => this.cmd({ 'c.1.zoom.speed.dir': Math.max(1, Math.round(Math.abs(x[0]) * m)), 'c.1.zoom': x[0] > 0 ? 'tele' : 'wide' });
        this.zMax = this.zMax || +this.i['c.1.zoom.speed.dir.max'] || 127; try { return await vai(this.zMax); } catch (e) { if (this.zMax <= 15) throw e; this.zMax = 15; return vai(15); } // câmeras mais velhas só têm 15 velocidades
      }
      case 'autoFocus': return this.poe('c.1.focus', 'auto'); case 'focoManual': return this.poe('c.1.focus', 'manual');
      case 'focoVel': { if (!x[0]) return this.cmd({ 'c.1.focus.action': 'stop' }); await this.modo('c.1.focus', 'manual'); const v = Math.min(2, Math.floor(Math.abs(x[0]) * 3)); if (this.tem('c.1.focus.speed')) await this.modo('c.1.focus.speed', String(v)); await this.cmd({ 'c.1.focus.action': x[0] > 0 ? 'far' : 'near' }); return this.mostra(); }
      case 'focoUmaVez': await this.modo('c.1.focus', 'manual'); return this.cmd({ 'c.1.focus.action': 'one_shot' });
      case 'lift': { const p = { 'c.1.blacklevel': pct(x[3] * 2) }; for (const [c, i] of [['red', 0], ['green', 1], ['blue', 2]]) if (this.tem('c.1.blacklevel.' + c)) p['c.1.blacklevel.' + c] = pct(x[i] * 2); return this.cmd(p); }
      case 'gain': return this.cmd({ 'c.1.wb.shift.rgain': pct(x[0] / (x[1] || 1) - 1), 'c.1.wb.shift.bgain': pct(x[2] / (x[1] || 1) - 1) });
      case 'panTilt': return this.cmd({ 'c.1.pan.speed.dir': vel(x[0]), 'c.1.pan': !x[0] ? 'stop' : x[0] > 0 ? 'right' : 'left', 'c.1.tilt.speed.dir': vel(x[1]), 'c.1.tilt': !x[1] ? 'stop' : x[1] > 0 ? 'up' : 'down' });
      case 'posInicial': return this.cmd({ 'c.1.pan': 0, 'c.1.tilt': 0 }); case 'presetIr': return this.cmd({ p: x[0] });
      case 'presetSalvar': return this.cmd({ p: x[0], name: this.i[`p.${x[0]}.name.utf8`] || 'VMSLink ' + x[0], all: 'enabled' }, 'preset/set');
      case 'ajuste': return this.ajustar(x[0], x[1]);
    }
  }
}
module.exports = CanonXC;
