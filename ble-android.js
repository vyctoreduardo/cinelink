// VMSLink dentro do app Android: troca o Bluetooth do navegador (Web Bluetooth) pelo Bluetooth nativo do Android,
// e a voz/vibração pelas do sistema. Fora do app (navegador comum) este arquivo não faz nada.
(function () {
  const N = window.AndroidBLE, S = window.AndroidSys;
  if (S) {
    // voz pelo Android (o WebView não tem voz)
    window.SpeechSynthesisUtterance = function (t) { this.text = String(t || ''); this.lang = 'pt-BR'; };
    const tts = { speak: (u) => S.speak(String(u && u.text != null ? u.text : u)), cancel: () => S.stopSpeak(), speaking: false, pending: false, getVoices: () => [] };
    try { Object.defineProperty(window, 'speechSynthesis', { value: tts, configurable: true }); } catch (e) { window.speechSynthesis = tts; }
    try { navigator.vibrate = (p) => { S.vibrate(String([].concat(p))); return true; }; } catch (e) {}
    // downloads (CSV do registro, presets…): o WebView não baixa blob:, então salva direto em Downloads/VMSLink
    if (S.save) {
      const click0 = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        const h = this.href || '';
        if (!this.hasAttribute('download') || !/^(blob|data):/.test(h)) return click0.call(this);
        const name = this.getAttribute('download') || 'vmslink-arquivo';
        fetch(h).then((r) => r.blob()).then((b) => new Promise((ok) => { const fr = new FileReader(); fr.onload = () => ok([b.type, String(fr.result).split(',')[1] || '']); fr.readAsDataURL(b); }))
          .then(([type, b64]) => S.save(name, type, b64)).catch(() => {});
      };
    }
  }
  if (!N) return;

  const cb = {}; let seq = 0;
  const call = (fn, ...a) => new Promise((res, rej) => { const id = ++seq; cb[id] = { res, rej }; N[fn](id, ...a); });
  window.__bleCb = (id, ok, val) => { const c = cb[id]; if (!c) return; delete cb[id]; if (ok) c.res(val); else { const e = new Error(val || 'erro no Bluetooth'); e.name = /cancel/i.test(val || '') ? 'NotFoundError' : 'NetworkError'; c.rej(e); } };
  const full = (u) => (typeof u === 'number' ? '0000' + u.toString(16).padStart(4, '0') + '-0000-1000-8000-00805f9b34fb' : String(u).toLowerCase());
  const toB64 = (v) => { const u = v instanceof ArrayBuffer ? new Uint8Array(v) : new Uint8Array(v.buffer, v.byteOffset || 0, v.byteLength); let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
  const toDv = (b) => { const s = atob(b || ''), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new DataView(u.buffer); };
  const devs = {};

  class Chr extends EventTarget {
    constructor(dev, svc, uuid) { super(); this.service = { uuid: svc, device: dev }; this.uuid = uuid; this.value = null; this._d = dev; this._s = svc; this._q = []; this._ls = false; }
    // a câmera manda o estado atual (REC, ISO, formato…) logo ao ligar as notificações, antes do app pôr o "ouvido":
    // guarda esses pacotes e entrega assim que o ouvinte chega (senão um REC já em andamento não aparecia)
    addEventListener(t, f, o) {
      super.addEventListener(t, f, o);
      if (t === 'characteristicvaluechanged' && !this._ls) { this._ls = true; const q = this._q.splice(0); setTimeout(() => q.forEach((b) => this._emit(b)), 0); }
    }
    _emit(b) { this.value = toDv(b); this.dispatchEvent(new Event('characteristicvaluechanged')); }
    _rx(b) { if (this._ls) this._emit(b); else if (this._q.length < 200) this._q.push(b); }
    writeValue(v) { return call('write', this._d.id, this._s, this.uuid, toB64(v), true); }
    writeValueWithResponse(v) { return call('write', this._d.id, this._s, this.uuid, toB64(v), true); }
    writeValueWithoutResponse(v) { return call('write', this._d.id, this._s, this.uuid, toB64(v), false); }
    async readValue() { this.value = toDv(await call('read', this._d.id, this._s, this.uuid)); return this.value; }
    async startNotifications() { this._d._chr[this.uuid] = this; await call('notify', this._d.id, this._s, this.uuid); return this; }
    async stopNotifications() { return this; }
  }
  class Svc {
    constructor(dev, uuid) { this.device = dev; this.uuid = uuid; }
    async getCharacteristic(u) { u = full(u); await call('hasChr', this.device.id, this.uuid, u); return this.device._chr[u] || new Chr(this.device, this.uuid, u); }
  }
  class Dev extends EventTarget {
    constructor(id, name) {
      super(); this.id = id; this.name = name; this._chr = {};
      const dev = this;
      this.gatt = {
        device: dev, connected: false,
        async connect() { await call('connect', id); this.connected = true; return this; },
        disconnect() { N.disconnect(id); },
        async getPrimaryService(u) { u = full(u); await call('hasSvc', id, u); return new Svc(dev, u); },
      };
    }
  }
  const dev = (id, name) => devs[id] || (devs[id] = new Dev(id, name || ''));
  window.__bleEvt = (type, id, a, b) => {
    if (type === 'scan') return picker.add(id, a, b);
    const d = devs[id]; if (!d) return;
    if (type === 'disc') { d.gatt.connected = false; d.dispatchEvent(new Event('gattserverdisconnected')); }
    if (type === 'val') { const c = d._chr[a]; if (c) c._rx(b); }
  };

  // Lista de câmeras encontradas (no lugar da janela do navegador)
  const picker = {
    el: null, list: null, res: null, rej: null, seen: {},
    open(svc, varias, ligadas = []) {
      return new Promise((res, rej) => {
        this.res = res; this.rej = rej; this.seen = {}; this.varias = varias; this.ligadas = ligadas; this.marc = new Map();
        // <dialog> modal: fica por cima da janela "+ Câmera", que também é modal
        const el = this.el = document.createElement('dialog');
        el.className = 'blePick';
        el.innerHTML = '<style>'
          + '.blePick{border:0;padding:0;background:transparent;max-width:none}.blePick::backdrop{background:rgba(0,0,0,.6);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)}'
          + '.blePick .bx{width:min(90vw,420px);box-sizing:border-box;padding:22px 18px 18px;border-radius:30px;background:var(--gloss,linear-gradient(180deg,#26262a,#161618));color:var(--fg,#f4f4f1);font-family:var(--ui,system-ui,sans-serif);box-shadow:var(--glossHi,inset 0 1px 0 rgba(255,255,255,.07)),0 24px 60px rgba(0,0,0,.55)}'
          + '.blePick h3{margin:0;font-size:21px;font-weight:800;letter-spacing:-.01em}'
          + '.blePick p{margin:6px 0 14px;font-size:13px;line-height:1.4;color:var(--mut,#8e8e95)}'
          + '.blePick .sp{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--acc,#e5f45b);margin-right:7px;animation:blePk 1.2s ease-in-out infinite}@keyframes blePk{50%{opacity:.25;transform:scale(.7)}}'
          + '.blePick .ls{display:grid;gap:8px;max-height:48vh;overflow:auto}'
          + '.blePick .it{display:flex;align-items:center;gap:12px;width:100%;padding:12px 14px;border:0;border-radius:20px;background:var(--blkHi,#252529);color:inherit;font:inherit;font-size:16px;font-weight:700;text-align:left}'
          + '.blePick .it:active{background:var(--blkOn,#303035)}'
          + '.blePick .ic{flex:none;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;background:var(--acc,#e5f45b);color:#000}'
          + '.blePick .it small{display:block;font-weight:500;font-size:12px;color:var(--mut,#8e8e95)}'
          + '.blePick .it>span:nth-child(2){flex:1;min-width:0}.blePick .ck{flex:none;width:26px;height:26px;border-radius:50%;box-shadow:inset 0 0 0 2px var(--mut,#8e8e95);display:grid;place-items:center;color:transparent}.blePick .it[aria-pressed=true] .ck{background:var(--acc,#e5f45b);box-shadow:none;color:#000}.blePick .it:disabled{opacity:.5}'
          + '.blePick .go{margin-top:14px;width:100%;padding:15px;border:0;border-radius:999px;background:var(--acc,#e5f45b);color:#000;font:inherit;font-size:15px;font-weight:800}.blePick .go+.cx{margin-top:8px}'
          + '.blePick .em{padding:18px 6px;text-align:center;font-size:13px;color:var(--mut,#8e8e95)}'
          + '.blePick button:focus{outline:none}.blePick .cx{margin-top:14px;width:100%;padding:14px;border:0;border-radius:999px;background:var(--blkHi,#252529);color:inherit;font:inherit;font-size:15px;font-weight:700}'
          + '.blePick .ot{margin-top:10px;width:100%;padding:10px;border:0;background:none;color:var(--mut,#8e8e95);font:inherit;font-size:13px;text-decoration:underline}.blePick .ol{display:grid;gap:8px;margin-top:6px}.blePick .ol .ic{background:var(--blkOn,#303035);color:inherit}'
          + '</style><div class="bx"><h3>Câmeras por perto</h3><p><span class="sp"></span>Procurando câmeras Blackmagic… Ligue o Bluetooth na câmera (Setup → Bluetooth).' + (varias ? ' Marque todas as que você quer conectar.' : '') + '</p>'
          + '<div class="ls"><div id="__bl" style="display:grid;gap:8px"><div class="em" id="__be">Nenhuma câmera encontrada ainda. Se a câmera estiver ligada e com o Bluetooth ativo, ela aparece em alguns segundos.</div></div>'
          + '<button class="ot" id="__bt" hidden>Não achou? Mostrar outros aparelhos (0)</button><div class="ol" id="__bo" hidden></div></div><button class="go" id="__bg" hidden></button><button class="cx" id="__bx">Cancelar</button></div>';
        document.body.appendChild(el); el.showModal(); el.oncancel = (e) => { e.preventDefault(); this.close(null); }; this.list = el.querySelector('#__bl');
        el.querySelector('#__bx').onclick = () => this.close(null); el.querySelector('#__bg').onclick = () => this.close([...this.marc.values()]);
        this.other = el.querySelector('#__bo'); this.otBtn = el.querySelector('#__bt'); this.nOther = 0;
        this.otBtn.onclick = () => { this.other.hidden = !this.other.hidden; this.otBtn.hidden = true; };
        N.scan(svc);
      });
    },
    add(id, name, kind) {
      if (!this.list) return;
      const isCam = kind !== 'outro', prev = this.seen[id];
      if (prev && (prev.cam || !isCam)) return; // já está; só sobe de "outro" para câmera
      if (prev) { prev.el.remove(); this.nOther--; }
      const b = document.createElement('button'); b.className = 'it';
      const nm = String(name || id), L = (nm.match(/^([A-Z]\d{0,2}):/) || [])[1];
      b.innerHTML = '<span class="ic"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 10l5-3v10l-5-3"/><rect x="3" y="6" width="12" height="12" rx="3"/></svg></span><span></span>';
      const tx = b.lastChild; tx.textContent = L ? 'Câmera ' + L : nm;
      if (L || nm !== String(id)) { const sm = document.createElement('small'); sm.textContent = L ? nm : id; tx.appendChild(sm); }
      if (!this.varias) b.onclick = () => this.close(dev(id, name));
      else if (this.ligadas.includes(id)) { b.disabled = true; const sm = document.createElement('small'); sm.textContent = 'já conectada'; tx.appendChild(sm); }
      else {
        const ck = document.createElement('span'); ck.className = 'ck'; ck.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'; b.appendChild(ck); b.setAttribute('aria-pressed', 'false');
        b.onclick = () => { if (this.marc.has(id)) this.marc.delete(id); else this.marc.set(id, dev(id, name)); b.setAttribute('aria-pressed', this.marc.has(id)); const n = this.marc.size, g = this.el.querySelector('#__bg'); g.hidden = !n; g.textContent = n === 1 ? 'Conectar 1 câmera' : `Conectar ${n} câmeras`; };
      }
      this.seen[id] = { cam: isCam, el: b };
      if (!isCam) { if (!this.other) return; this.other.appendChild(b); this.nOther++; this.otBtn.textContent = `Não achou? Mostrar outros aparelhos (${this.nOther})`; if (this.other.hidden) this.otBtn.hidden = false; return; }
      this.list.querySelector('#__be')?.remove();
      this.list.appendChild(b);
    },
    close(d) {
      N.stopScan(); try { this.el?.close(); } catch (e) {} this.el?.remove(); this.el = this.list = null;
      if (d) this.res(d); else { const e = new Error('Nenhuma câmera escolhida'); e.name = 'NotFoundError'; this.rej(e); }
    },
  };

  const bt = {
    async requestDevice(opt) {
      const svc = (opt?.filters || []).flatMap((f) => f.services || [])[0];
      return picker.open(svc ? full(svc) : '');
    },
    // só no app Android: marcar várias câmeras de uma vez (o navegador só deixa escolher uma por janela)
    escolheVarias: (svc, ligadas) => picker.open(full(svc), true, ligadas),
    async getDevices() { try { return JSON.parse(N.known()).map((d) => dev(d.id, d.name)); } catch (e) { return []; } },
    async getAvailability() { return true; },
  };
  try { Object.defineProperty(navigator, 'bluetooth', { value: bt, configurable: true }); } catch (e) { navigator.bluetooth = bt; }
  window.__inAndroidApp = true;
})();
