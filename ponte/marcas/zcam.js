// Z CAM E2, E2-M4, E2-S6/F6/F8, IPMAN: API HTTP aberta da Z CAM. Cada ajuste é perguntado à câmera: só aparece no app o que ela responder.
const { Marca, limita, maisPerto, maisPertoLog } = require('./base');
const n = (s) => { const f = /1\/(\d+(?:\.\d+)?)/.exec(s); return f ? +f[1] : parseFloat(String(s).replace(/^[^\d-]+/, '')); };

class ZCam extends Marca {
  q(c) { return this.json('GET', c); }
  async conectar() {
    const i = await this.q('/info'); await this.q('/ctrl/session').catch((e) => { throw e.status === 409 ? new Error('outro aparelho já está controlando esta Z CAM') : e; });
    this.batiza('Z CAM', i.model || i.product || 'E2', i.sn || i.serial || i.mac); this.k = {}; this.intervalo = 60;
    for (const k of ['iso', 'iris', 'wb', 'mwb', 'tint', 'sht_operation', 'shutter_angle', 'shutter_time', 'eND', 'brightness', 'contrast', 'saturation', 'hue', 'sharpness', 'black_level', 'mwb_r_offset', 'mwb_b_offset', 'project_fps', 'lens_zoom_pos', 'lens_focus_pos']) {
      try { const r = await this.q('/ctrl/get?k=' + k); if (r && r.code === 0) this.k[k] = r; } catch {}
    }
    const t = (k) => this.k[k] && !this.k[k].ro, a = ['record', 'autoFocus', 'zoomVel', 'focoVel'];
    if (t('iso')) a.push('iso'); if (t('iris')) a.push('fstop'); if (t('mwb')) a.push('wb'); if (t('wb')) a.push('autoWB');
    if (t('shutter_angle')) a.push('shutterAngle'); if (t('shutter_time')) a.push('shutterSpeed'); if (t('eND')) a.push('nd');
    if (t('contrast')) a.push('contrast'); if (t('saturation')) a.push('hueSat'); if (t('sharpness')) a.push('sharpening'); if (t('black_level') || t('brightness')) a.push('lift'); if (t('mwb_r_offset')) a.push('gain');
    if (await this.q('/ctrl/pt?action=query').then((r) => r?.code === 0).catch(() => false)) a.push('panTilt', 'posInicial', 'presetIr', 'presetSalvar');
    this.acoes = a; for (const [k, z] of [['iso', 'iso'], ['fstop', 'iris'], ['shutterAngle', 'shutter_angle'], ['shutterSpeed', 'shutter_time']]) if (this.k[z]?.opts) this.faixas[k] = this.ops(z).map((x) => x.v);
    for (const k of Object.keys(this.k)) this.mostra(k, this.k[k].value);
    this.cada(700, async () => { await this.rec(); await this.tc(); }); let i2 = 0; const giro = ['iso', 'iris', 'mwb', 'tint', 'shutter_angle', 'shutter_time', 'sht_operation', 'eND', 'project_fps'].filter((k) => this.k[k]);
    this.cada(500, async () => { if (!giro.length) return; const k = giro[i2++ % giro.length], r = await this.q('/ctrl/get?k=' + k); if (r?.code === 0) { this.k[k] = r; this.mostra(k, r.value); } });
    this.cada(10000, async () => { const s = await this.q('/ctrl/rec?action=remain').catch(() => null); if (s?.code === 0 && Number.isFinite(+s.msg)) this.emit('cards', [{ dev: 'cartão', vol: '', rem: +s.msg * 60 }]); await this.q('/ctrl/session'); });
  }
  desligar() { this.q('/ctrl/session?action=quit').catch(() => {}); }
  ops(k) { return (this.k[k].opts || []).map((o) => ({ o, v: n(o) })).filter((x) => x.v > 0); }
  async rec() { const r = await this.q('/ctrl/mode?action=query'); this.emit('recording', /^rec\w*_ing$|^rec_paused$/.test(r?.msg || '')); }
  async tc() { const r = await this.q('/ctrl/tc?action=query').catch(() => null), t = /\d\d:\d\d:\d\d[:;.]\d\d/.exec(r?.msg || ''); if (t) this.emit('timecode', t[0].replace(/[;.]/g, ':')); }
  mostra(k, v) {
    const x = n(v); if (k === 'sht_operation') { this.modo = String(v); return; }
    if (k === 'iso') { if (x > 0) this.emit('iso', x); } else if (k === 'iris') { if (x > 0) this.emit('fstop', x); } else if (k === 'mwb') this.emit('wb', x); else if (k === 'tint') this.emit('tint', x);
    else if (k === 'shutter_angle') { if (x > 0 && !/speed|time/i.test(this.modo || '')) this.emit('shutter', x + '°'); } else if (k === 'shutter_time') { if (x > 0 && (/speed|time/i.test(this.modo || '') || !this.k.shutter_angle)) this.emit('shutter', '1/' + x); }
    else if (k === 'project_fps') this.emit('fps', String(v));
  }
  async set(k, v) { const r = await this.q(`/ctrl/set?${k}=${encodeURIComponent(v)}`); if (r?.code !== 0) throw new Error(`a Z CAM recusou ${k}=${v}`); this.mostra(k, v); }
  lista(k, v) { const l = this.ops(k); if (!l.length) return this.set(k, v); const p = maisPertoLog(l.map((x) => x.v), v); return this.set(k, l.find((x) => x.v === p).o); }
  faixa(k, f, neutro) { const r = this.k[k]; if (!r || r.min == null) return; const m = neutro ?? (r.min + r.max) / 2, v = f >= 0 ? m + f * (r.max - m) : m + f * (m - r.min), st = r.step || 1; return this.set(k, limita(Math.round(v / st) * st, r.min, r.max)); }
  async executar(a, x) {
    const vel = (v) => limita(Math.abs(v), 0.05, 1).toFixed(2), man = async () => { const m = (this.k.wb?.opts || []).find((o) => /manual/i.test(o)); if (m && this.k.wb.value !== m) { await this.set('wb', m); this.k.wb.value = m; } };
    switch (a) {
      case 'record': { const r = await this.q('/ctrl/rec?action=' + (x[0] ? 'start' : 'stop')); if (r?.code !== 0) throw new Error('a Z CAM recusou o REC: ' + (r?.desc || r?.msg || '')); return this.rec(); }
      case 'autoFocus': return this.q('/ctrl/af');
      case 'iso': return this.lista('iso', x[0]); case 'fstop': return this.lista('iris', x[0]);
      case 'shutterAngle': case 'shutterSpeed': {
        const alvo = (this.k.sht_operation?.opts || []).find((o) => (a === 'shutterAngle' ? /angle/i : /speed|time/i).test(o)); if (alvo && this.modo !== alvo) await this.set('sht_operation', alvo);
        return this.lista(a === 'shutterAngle' ? 'shutter_angle' : 'shutter_time', x[0]);
      }
      case 'wb': await man(); { const r = this.k.mwb, st = r.step || 100; await this.set('mwb', limita(Math.round(x[0] / st) * st, r.min ?? 2300, r.max ?? 7500)); } if (x[1] != null && this.k.tint?.min != null) await this.set('tint', limita(Math.round(x[1]), this.k.tint.min, this.k.tint.max)); return;
      case 'autoWB': { const o = (this.k.wb.opts || []).find((y) => /auto/i.test(y)); if (o) { await this.set('wb', o); this.k.wb.value = o; } return; }
      case 'nd': { const l = this.k.eND.opts || []; if (!l.length) return; const st = l.map((o) => (/^\D*$/.test(o) ? 0 : n(o))), p = maisPerto(st, x[0]); await this.set('eND', l[st.indexOf(p)]); return this.emit('nd', p); }
      case 'contrast': return this.faixa('contrast', limita(x[1] - 1, -1, 1)); case 'hueSat': await this.faixa('saturation', limita(x[1] - 1, -1, 1)); return this.faixa('hue', limita(x[0], -1, 1));
      case 'sharpening': { const r = this.k.sharpness, o = r.opts; return o ? this.set('sharpness', o[Math.round(x[0] / 3 * (o.length - 1))]) : this.faixa('sharpness', x[0] / 1.5 - 1); }
      case 'lift': return this.faixa(this.k.black_level ? 'black_level' : 'brightness', limita(x[3] * 2, -1, 1));
      case 'gain': await this.faixa('mwb_r_offset', limita(x[0] / (x[1] || 1) - 1, -1, 1), 0); return this.faixa('mwb_b_offset', limita(x[2] / (x[1] || 1) - 1, -1, 1), 0);
      case 'zoomVel': return this.q(x[0] ? `/ctrl/lens?action=zoom${x[0] > 0 ? 'in' : 'out'}&fspeed=${vel(x[0])}` : '/ctrl/lens?action=zoomstop');
      case 'focoVel': return this.q(x[0] ? `/ctrl/lens?action=focus${x[0] > 0 ? 'far' : 'near'}&fspeed=${vel(x[0])}` : '/ctrl/lens?action=focusstop');
      case 'panTilt': return this.q(x[0] || x[1] ? `/ctrl/pt?action=pt&pan_speed=${x[0].toFixed(2)}&tilt_speed=${x[1].toFixed(2)}` : '/ctrl/pt?action=stop');
      case 'posInicial': return this.q('/ctrl/pt?action=home'); case 'presetIr': return this.q('/ctrl/preset?action=recall&index=' + x[0]); case 'presetSalvar': return this.q('/ctrl/preset?action=set&index=' + x[0]);
    }
  }
}
module.exports = ZCam;
