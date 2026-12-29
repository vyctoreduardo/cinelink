// Ligação pela internet: cada aparelho na sua rede, juntos por um código, pelo servidor da pasta "nuvem" (Cloudflare).
// Leva só as câmeras: lista, estado e comandos. A ponte da rede local continua à parte.
(function (root) {
  const ALFA = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const novoCodigo = () => Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => ALFA[b % 32]).join('');
  const limpa = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const bonito = (s) => (limpa(s).match(/.{1,4}/g) || []).join('-');
  const servidor = (s) => String(s || '').trim().replace(/^\w+:\/\//, '').replace(/[/#?].*$/, '');
  const SOME = 60000; // câmera de celular sem internet fica na tela, em alerta, por 1 min

  // timecode "HH:MM:SS:QQ" em segundos e de volta
  const quadros = (fps) => Math.round(parseFloat(fps || 24)) || 24;
  const ritmo = (fps) => (/\./.test(fps || '') && +parseFloat(fps) % 1 ? 1000 / 1001 : 1); // 23.98, 29.97 e 59.94 andam um pouco mais devagar
  const tcSeg = (tc, fps) => { const m = /(\d+)[:;.](\d+)[:;.](\d+)[:;.](\d+)/.exec(String(tc || '')); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] + +m[4] / quadros(fps) : null; };
  const tcTxt = (s, fps) => { const n = quadros(fps), f = Math.floor((((s % 86400) + 86400) % 86400) * n + 0.001); return [Math.floor(f / n / 3600) % 24, Math.floor(f / n / 60) % 60, Math.floor(f / n) % 60, f % n].map((x) => String(x).padStart(2, '0')).join(':'); };
  const tcDif = (a, b) => ((((a - b + 43200) % 86400) + 86400) % 86400) - 43200; // diferença certa também na virada da meia-noite

  class Internet {
    // h: { status(estado, texto), cams(lista), upd(id, k, v), cmd(m), caiu(id, sim), semCam(id), reenvia() }
    constructor(h) { this.h = h; this.fila = new Map(); this.tc = new Map(); this.ja = new Map(); this.fps = new Map(); this.lista = new Map(); this.rtt = null; setInterval(() => this.tique(), 1000); setInterval(() => this.anda(), 150); }
    get ligada() { return this.ws?.readyState === 1; }
    tem(id) { return this.lista.has(id); }

    liga(host, codigo) {
      this.host = servidor(host); this.codigo = limpa(codigo); this.querer = true; this.abre();
    }
    desliga() { this.querer = false; clearTimeout(this.volta); this.solta(); this.lista.clear(); this.h.cams([]); this.h.status('off', 'desligada'); }
    solta() { const w = this.ws; this.ws = null; this.rtt = null; this.pingT = 0; clearTimeout(this.flushT); this.flushT = 0; this.fila.clear(); this.tc.clear(); this.ja.clear(); try { w?.close(); } catch {} }

    abre() {
      clearTimeout(this.volta); this.solta();
      if (!this.querer) return;
      let ws; const seguro = !/^(localhost|127\.0\.0\.1)(:|$)/.test(this.host);
      try { ws = new WebSocket(`${seguro ? 'wss' : 'ws'}://${this.host}/sala`, ['vmslink', 'c.' + this.codigo]); } catch { this.querer = false; return this.h.status('erro', 'endereço ou código inválido'); }
      this.ws = ws; this.t0 = Date.now(); this.h.status('indo', 'ligando…');
      ws.onopen = () => { if (this.ws !== ws) return; this.pinga(); };
      ws.onmessage = (e) => { if (this.ws === ws) this.chega(e.data); };
      ws.onclose = (e) => { if (this.ws === ws) this.caiu(e.code); };
    }
    caiu(code) {
      this.solta();
      for (const c of this.lista.values()) c.sumiu = c.sumiu || Date.now();
      if (code === 4401) { this.querer = false; return this.h.status('erro', 'código não aceito por este servidor'); }
      this.h.status('indo', code === 4429 ? 'aparelhos demais ligados. Tentando de novo…' : 'sem ligação. Tentando de novo…');
      this.volta = setTimeout(() => this.abre(), code === 4429 ? 10000 : 1500);
    }

    chega(raw) {
      if (raw === 'pong') { this.rtt = Date.now() - this.pingT; this.pingT = 0; this.h.status('ok', `ligada · ida e volta ${this.rtt} ms`); return; }
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (m.type === 'remote') { this.h.status('ok', this.rtt == null ? 'ligada' : `ligada · ida e volta ${this.rtt} ms`); this.recebeLista(m.cams || []); if (this.mostrei !== this.ws) { this.mostrei = this.ws; this.h.reenvia(); } }
      if (m.type === 'reenvia') { this.ja.clear(); for (const a of this.tc.values()) a.env = null; this.h.reenvia(); }
      if (m.type === 'upds') for (const [id, k, v] of m.l) {
        const c = this.lista.get(id); if (!c) continue;
        if (k === 'tc') { c.tc = { s: tcSeg(v.tc, c.state.fps), t: Date.now() - (+v.idade || 0) - (this.rtt || 0) / 2, anda: !!v.anda }; if (!v.anda) { c.state.timecode = v.tc; this.h.upd(id, 'timecode', v.tc); } continue; }
        c.state[k] = v; this.h.upd(id, k, v);
      }
      if (m.type === 'rcmd') this.h.cmd(m);
      if (m.type === 'semCam') this.h.semCam(m.id);
      if (m.type === 'codigoTrocado') { this.codigo = this.codigoNovo; this.h.trocou(this.codigo); }
    }
    recebeLista(cams) {
      const nomes = new Set(cams.map((c) => c.name)), ids = new Set(cams.map((c) => c.id));
      for (const [id, c] of this.lista) if (!ids.has(id)) { if (nomes.has(c.name)) this.lista.delete(id); else c.sumiu = c.sumiu || Date.now(); }
      for (const c of cams) { const v = this.lista.get(c.id); this.lista.set(c.id, { ...c, state: v?.state || {}, tc: v?.tc, avisou: v?.avisou }); }
      this.publica();
    }
    publica() { this.h.cams([...this.lista.values()]); for (const [id, c] of this.lista) if (c.avisou && !c.sumiu) { c.avisou = false; this.h.caiu(id, false); } }

    // estado das câmeras deste aparelho: junta o que muda no mesmo instante e não repete o que já foi
    leva(id, k, v) {
      if (k === 'fps') this.fps.set(id, v);
      if (k === 'timecode') return this.levaTc(id, v);
      if (!this.ligada) return;
      const sig = k === 'battery' && v ? [v.pct, v.flags, Math.floor(Date.now() / 60000)] : k === 'cards' && Array.isArray(v) ? v.map((x) => ({ ...x, rem: x.rem == null ? null : Math.floor(x.rem / 30), free: x.free == null ? null : Math.floor(x.free / 5e8) })) : v;
      const ch = id + '|' + k, j = JSON.stringify(sig) ?? ''; if (this.ja.get(ch) === j) return; this.ja.set(ch, j);
      this.fila.set(ch, [id, k, v]); this.agenda();
    }
    // Timecode: quem recebe conta sozinho. Daqui só sai mensagem quando ele começa, para, pula ou a cada minuto, para conferir
    levaTc(id, v) {
      const agora = Date.now(), fps = this.fps.get(id), s = tcSeg(v, fps); if (s == null) return;
      let a = this.tc.get(id); if (!a) this.tc.set(id, a = { v: null, t: 0, anda: false, env: null });
      if (a.v !== v) { a.anda = a.v != null && agora - a.t < 3000; a.v = v; a.t = agora; }
      const e = a.env, esperado = e && e.s + (e.anda ? (a.t - e.t) / 1000 * ritmo(fps) : 0);
      if (!e || e.anda !== a.anda || Math.abs(tcDif(s, esperado)) > 0.3 || agora - e.t > 60000) this.mandaTc(id, a, s);
    }
    mandaTc(id, a, s) { if (!this.ligada) return; a.env = { s, t: a.t, anda: a.anda }; this.fila.set(id + '|tc', [id, 'tc', { tc: a.v, anda: a.anda, t: a.t }]); this.agenda(); }
    // hora do timecode de uma câmera da internet, agora
    tcDe(id) { const c = this.lista.get(id); return c?.tc && c.tc.s != null && !c.sumiu ? { anda: c.tc.anda, s: c.tc.s + (c.tc.anda ? (Date.now() - c.tc.t) / 1000 * ritmo(c.state.fps) : 0) } : null; }
    anda() {
      const oculto = typeof document !== 'undefined' && document.hidden && this.ultAnda && Date.now() - this.ultAnda < 1000; if (oculto) return;
      this.ultAnda = Date.now();
      for (const [id, c] of this.lista) if (c.tc?.anda && !c.sumiu) { const v = tcTxt(this.tcDe(id).s, c.state.fps); if (v !== c.state.timecode) { c.state.timecode = v; this.h.upd(id, 'timecode', v); } }
    }
    agenda() { if (!this.flushT) this.flushT = setTimeout(() => { this.flushT = 0; this.descarrega(); }, Math.max(0, 100 - (Date.now() - (this.ult || 0)))); }
    descarrega() {
      if (!this.ligada || !this.fila.size) return;
      if (this.ws.bufferedAmount > 8192) { this.ult = Date.now(); return this.agenda(); } // internet lenta: espera e manda só o último valor
      this.ult = Date.now(); this.envia({ type: 'upds', l: [...this.fila.values()].map(([id, k, v]) => [id, k, k === 'tc' ? { tc: v.tc, anda: v.anda, idade: Math.round(this.ult - v.t + (this.rtt || 0) / 2) } : v]) }); this.fila.clear();
    }
    envia(m) { if (!this.ligada) return false; this.ws.send(JSON.stringify(m)); return true; }
    // comando não entra em fila: se a internet travou, é recusado na hora em vez de chegar atrasado à câmera
    comando(m) { return !this.lista.get(m.id)?.sumiu && !(this.ws?.bufferedAmount > 2048) && !(this.pingT && Date.now() - this.pingT > 4000) && this.envia(m) && (this.pinga(), true); }
    trocaCodigo(c) { this.codigoNovo = c; return this.envia({ type: 'trocaCodigo', codigo: c }); }

    pinga() { if (this.ligada && !this.pingT) { this.pingT = this.ultPing = Date.now(); this.ws.send('ping'); } }
    tique() {
      const agora = Date.now();
      if (this.ws) {
        if (!this.ligada) { if (agora - this.t0 > 10000) this.caiu(0); }
        else if (this.pingT && agora - this.pingT > 8000) this.caiu(0);
        else if (agora - this.ultPing > 10000) this.pinga();
      }
      for (const [id, a] of this.tc) if (a.anda && agora - a.t > 3000) { a.anda = false; this.mandaTc(id, a, tcSeg(a.v, this.fps.get(id))); } // o timecode parou
      let mudou = false;
      for (const [id, c] of this.lista) if (c.sumiu) {
        if (agora - c.sumiu > SOME) { this.lista.delete(id); mudou = true; } else if (!c.avisou && agora - c.sumiu > 4000) { c.avisou = true; this.h.caiu(id, true); }
      }
      if (mudou) this.publica();
    }
  }
  Object.assign(Internet, { tcSeg, tcDif, novoCodigo, limpa, bonito, servidor });
  root.VMSInternet = Internet;
})(typeof window !== 'undefined' ? window : globalThis);
