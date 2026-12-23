// RED (KOMODO, KOMODO-X, V-RAPTOR…): RCP2, mensagens JSON por WebSocket na porta 9998. Na câmera: ligar o controle externo (RCP2) na rede.
// A própria câmera diz quais ajustes tem, a lista de valores e a escala, então nada de valor é fixo aqui.
const { WebSocket } = require('ws');
const { Marca, limita, maisPerto, maisPertoLog, corNeutra } = require('./base');

const IDS = { // nomes possíveis de cada ajuste, na ordem de preferência
  iso: ['ISO'], wb: ['COLOR_TEMPERATURE', 'WHITE_BALANCE', 'KELVIN'], tint: ['TINT'], shutterAngle: ['EXPOSURE_ANGLE', 'SHUTTER_ANGLE'], shutterSpeed: ['EXPOSURE_INTEGRATION_TIME', 'SHUTTER_SPEED'],
  fstop: ['APERTURE'], nd: ['ND_FILTER', 'ND_VAL', 'ND'], fps: ['SENSOR_FRAME_RATE'], record: ['RECORD_STATE'], timecode: ['TIMECODE'],
  bateria: ['POWER_PERCENT', 'BATTERY_PERCENT', 'POWER_PERCENTAGE'], cartao: ['MEDIA_PERCENTAGE_REMAINING'], tempo: ['MEDIA_TIME_REMAINING'],
};
const numero = (s) => { const f = /1\s*\/\s*([\d.]+)/.exec(s); if (f) return +f[1]; const n = /-?\d+(?:\.\d+)?/.exec(String(s).replace(/,/g, '')); return n ? +n[0] : NaN; };

class Red extends Marca {
  conectar() {
    this.porId = {}; this.listas = {}; this.escala = {}; this.tipos = {}; this.cor = corNeutra(); this.cdl = null;
    for (const [k, v] of Object.entries(IDS)) this.porId[v[0]] = k;
    return new Promise((ok, no) => {
      const ws = this.ws = new WebSocket(`ws://${this.ip}:${this.porta || 9998}`, { handshakeTimeout: 5000 }); let pronto = false;
      const fim = () => { if (pronto || this.fechada) return; pronto = true; clearTimeout(prazo); this.monta(); ok(); };
      const prazo = setTimeout(() => { if (!pronto) { pronto = true; ws.terminate(); no(new Error('a RED não respondeu ao RCP2. Confira se o controle externo está ligado na câmera')); } }, 8000);
      ws.on('open', () => this.envia({ type: 'rcp_config', strings_decoded: 1, json_minified: 1, include_cacheable_flags: 0, encoding_type: 'utf-8', client: { name: 'VMSLink', version: '1.0' } }));
      ws.on('pong', () => { this.viva = Date.now(); this.vivo(); });
      ws.on('message', (d) => {
        this.viva = Date.now(); this.vivo(); let m; try { m = JSON.parse(d); } catch { return; }
        if (m.type === 'rcp_config') { this.envia({ type: 'rcp_get_types' }); this.envia({ type: 'rcp_get_parameters' }); setTimeout(() => { if (!this.tem) { this.assina(Object.values(IDS).map((x) => x[0])); setTimeout(fim, 700); } }, 1500); }
        else if (m.type === 'rcp_cur_parameters') { this.tem = true; this.assina((m.parameters || []).map((p) => (typeof p === 'string' ? p : p?.id)).filter(Boolean)); setTimeout(fim, 700); }
        else this.recebe(m);
      });
      ws.on('error', (e) => { if (!pronto) { pronto = true; clearTimeout(prazo); no(e); } });
      ws.on('close', () => this.caiu('conexão com a RED fechada'));
      const t = setInterval(() => { if (ws.readyState === 1) ws.ping(); if (this.viva && Date.now() - this.viva > 10000) ws.terminate(); }, 3000); this.relogios.push(() => clearInterval(t));
    });
  }
  desligar() { this.ws?.close(); }
  envia(m) { if (this.ws?.readyState !== 1) throw new Error('RED desconectada'); this.ws.send(JSON.stringify(m)); }
  assina(lista) {
    this.porId = {}; this.idDe = {};
    for (const [k, nomes] of Object.entries(IDS)) { const id = nomes.find((n) => lista.includes(n)); if (id) { this.porId[id] = k; this.idDe[k] = id; } }
    const extras = lista.filter((id) => /CDL/.test(id) || /^(CAMERA_NAME|CAMERA_TYPE|CAMERA_INFO|CAM_INFO|SERIAL_NUMBER|CLIP_NAME)$/.test(id));
    for (const id of [...Object.keys(this.porId), ...extras]) { this.envia({ type: 'rcp_get', id }); if (this.porId[id] && !/^(record|timecode|bateria|cartao|tempo)$/.test(this.porId[id])) this.envia({ type: 'rcp_get_list', id }); }
  }
  monta() {
    const vistos = new Set(this.vistos), l = [];
    for (const k of ['iso', 'wb', 'tint', 'shutterAngle', 'shutterSpeed', 'fstop', 'nd', 'fps', 'record']) if (vistos.has(k)) l.push(k);
    if (this.cdl) l.push('lift', 'gamma', 'gain', 'offset', 'hueSat', 'resetColor');
    this.acoes = l; this.batiza('RED', this.info?.modelo || 'câmera', this.info?.serie);
    for (const [k, v] of Object.entries(this.listas)) this.faixas[k] = v.map((x) => x.real).filter(Number.isFinite);
  }
  recebe(m) {
    if (m.type === 'rcp_session') return this.envia(m); // tem que voltar igual, senão a câmera desconecta
    if (m.type === 'rcp_cur_types') { for (const v of Object.values(m)) if (v && typeof v === 'object') Object.assign(this.tipos, v); return; }
    if (m.type === 'rcp_cur_cam_info') { this.info = { modelo: m.camera_type?.str || m.name, serie: m.serial_number }; return; }
    if (m.type === 'rcp_cur_cdl') { this.cdl ||= { id: m.id, mult: 10 ** Math.round(Math.log10(Math.abs(m.slope?.g) || 1)) }; return; }
    const k = this.porId[m.id]; (this.vistos ||= []); if (k) this.vistos.push(k);
    if (m.edit_info?.divider) this.escala[m.id] = m.edit_info;
    if (m.type === 'rcp_cur_int_edit_info' || m.type === 'rcp_cur_uint_edit_info') { this.escala[m.id] = m; return; }
    if (m.type === 'rcp_cur_list' && k) { const div = this.escala[m.id]?.divider || 1; this.listas[k] = (m.list?.data || []).filter((x) => !x.disabled).map((x) => ({ cru: x.num ?? x.str, real: x.str != null ? numero(x.str) : x.num / div })); this.faixas[k] = this.listas[k].map((x) => x.real).filter(Number.isFinite); return; }
    if (m.type === 'rcp_cur_str') { const s = m.display?.str || m.cur?.val || ''; if (k === 'timecode') { const t = /\d\d[:;.]\d\d[:;.]\d\d[:;.]\d\d/.exec(s); if (t) this.emit('timecode', t[0].replace(/[;.]/g, ':')); return; } if (k) return this.valor(k, numero(s)); if (m.id === 'CAMERA_NAME') this.info ||= { modelo: s }; if (m.id === 'CLIP_NAME') this.emit('clipName', s); return; }
    if (/^rcp_cur_u?int$/.test(m.type) && k) {
      const cru = m.cur?.val, div = this.escala[m.id]?.divider || 1;
      if (k === 'record') return this.emit('recording', this.gravando(cru));
      const it = this.listas[k]?.find((x) => x.cru === cru), txt = m.display?.str;
      this.valor(k, it ? it.real : txt ? numero(txt) : cru / div);
    }
  }
  tipo(re, padrao) { const e = Object.entries(this.tipos).find(([n]) => re.test(n)); return e ? +e[1] : padrao; }
  gravando(v) { return v === this.tipo(/^RECORD_STATE_RECORDING$/, 1); }
  valor(k, v) {
    if (!Number.isFinite(v)) return;
    if (k === 'shutterAngle') { this.ang = v; this.emit('shutter', Math.round(v * 100) / 100 + '°'); }
    else if (k === 'shutterSpeed') { if (!this.idDe?.shutterAngle) this.emit('shutter', '1/' + Math.round(v)); }
    else if (k === 'fps') this.emit('fps', String(Math.round(v * 1000) / 1000));
    else if (k === 'bateria') this.emit('battery', { pct: Math.round(v) });
    else if (k === 'cartao') this.emit('cards', [{ dev: `cartão ${Math.round(v)}% livre`, vol: '' }]);
    else if (k !== 'tempo') this.emit(k, v);
  }
  async executar(a, [v, w, ...r]) {
    if (a === 'record') return this.envia({ type: 'rcp_set', id: this.idDe.record, value: v ? this.tipo(/^SET_RECORD_STATE_START$/, 1) : this.tipo(/^SET_RECORD_STATE_STOP$/, 0) });
    if (['lift', 'gamma', 'gain', 'offset'].includes(a)) { this.cor[a] = [v, w, ...r]; return this.mandaCor(); }
    if (a === 'hueSat') { this.cor.sat = w; return this.mandaCor(); }
    if (a === 'resetColor') { this.cor = corNeutra(); return this.mandaCor(); }
    if (a === 'wb') { this.ajusta('wb', v); if (w != null && this.idDe.tint) this.ajusta('tint', w); return; }
    this.ajusta(a, +v);
  }
  ajusta(k, v) {
    const id = this.idDe[k], l = this.listas[k]?.filter((x) => Number.isFinite(x.real)), e = this.escala[id]; let value;
    if (l?.length) { const reais = l.map((x) => x.real), alvo = v > 0 && reais.every((x) => x > 0) ? maisPertoLog(reais, v) : maisPerto(reais, v); value = l.find((x) => x.real === alvo).cru; }
    else { value = Math.round(v * (e?.divider || 1)); if (e?.max > e?.min) value = limita(value, e.min, e.max); }
    this.envia({ type: 'rcp_set', id, value });
  }
  // Mesa Blackmagic (lift/gamma/gain/offset) → CDL da RED (slope/offset/power). A câmera informa a escala dos números.
  mandaCor() {
    const c = this.cor, m = this.cdl.mult, rgb = (f) => ({ r: f(0), g: f(1), b: f(2) }), q = (x) => (m > 1 ? Math.round(x * m) : Math.round(x * 1e4) / 1e4);
    this.envia({
      type: 'rcp_set', id: this.cdl.id, saturation: q(limita(c.sat, 0, 4)),
      slope: rgb((i) => q(limita(c.gain[i] * c.gain[3], 0, 4))), offset: rgb((i) => q(limita(c.lift[i] + c.lift[3] + c.offset[i] + c.offset[3], -1, 1))), power: rgb((i) => q(limita(2 ** -(c.gamma[i] + c.gamma[3]), 0.1, 4))),
    });
  }
}
module.exports = Red;
