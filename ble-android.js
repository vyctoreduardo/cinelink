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
    constructor(dev, svc, uuid) { super(); this.service = { uuid: svc, device: dev }; this.uuid = uuid; this.value = null; this._d = dev; this._s = svc; }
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
    if (type === 'scan') return picker.add(id, a);
    const d = devs[id]; if (!d) return;
    if (type === 'disc') { d.gatt.connected = false; d.dispatchEvent(new Event('gattserverdisconnected')); }
    if (type === 'val') { const c = d._chr[a]; if (c) { c.value = toDv(b); c.dispatchEvent(new Event('characteristicvaluechanged')); } }
  };

  // Lista de câmeras encontradas (no lugar da janela do navegador)
  const picker = {
    el: null, list: null, res: null, rej: null, seen: {},
    open(svc) {
      return new Promise((res, rej) => {
        this.res = res; this.rej = rej; this.seen = {};
        // <dialog> modal: fica por cima da janela "+ Câmera", que também é modal
        const el = this.el = document.createElement('dialog');
        el.style.cssText = 'border:0;padding:0;background:transparent';
        el.innerHTML = '<div style="background:#101826;color:#fff;border-radius:16px;padding:18px;width:min(88vw,420px);font-family:system-ui"><b style="font-size:18px">Câmeras por perto</b><p style="color:#9ab;margin:6px 0 12px;font-size:13px">Procurando… Ligue o Bluetooth na câmera (Setup → Bluetooth).</p><div id="__bl" style="display:grid;gap:8px;max-height:50vh;overflow:auto"></div><button id="__bx" style="margin-top:14px;width:100%;padding:12px;border:0;border-radius:10px;background:#333;color:#fff;font-size:15px">Cancelar</button></div>';
        document.body.appendChild(el); el.showModal(); el.oncancel = (e) => { e.preventDefault(); this.close(null); }; this.list = el.querySelector('#__bl');
        el.querySelector('#__bx').onclick = () => this.close(null);
        N.scan(svc);
      });
    },
    add(id, name) {
      if (!this.list || this.seen[id]) return; this.seen[id] = 1;
      const b = document.createElement('button');
      b.style.cssText = 'padding:14px;border:0;border-radius:10px;background:#2f7dff;color:#fff;font-size:16px;font-weight:700;text-align:left';
      b.textContent = name || id; b.onclick = () => this.close(dev(id, name));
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
    async getDevices() { try { return JSON.parse(N.known()).map((d) => dev(d.id, d.name)); } catch (e) { return []; } },
    async getAvailability() { return true; },
  };
  try { Object.defineProperty(navigator, 'bluetooth', { value: bt, configurable: true }); } catch (e) { navigator.bluetooth = bt; }
  window.__inAndroidApp = true;
})();
