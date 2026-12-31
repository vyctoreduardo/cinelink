// VMSLink Internet: servidor de passagem no Cloudflare. Junta os celulares (com as câmeras no Bluetooth) e o notebook,
// cada um na sua internet. Só repassa: quem fala com a câmera é o celular. Também serve a página do app (env.ASSETS).
// Segurança: o primeiro código usado vira o dono do servidor (fica só o hash); sem ele a ligação é recusada.
import { DurableObject } from 'cloudflare:workers';

const MAX_APARELHOS = 12, MAX_MSG = 65536, SUMIU_CAM = 25000, SUMIU = 90000;
export const CODIGO = /^[A-HJ-NP-Z2-9]{16,32}$/;
const txt = (v, n = 80) => String(v ?? '').slice(0, n), lista = (v) => (Array.isArray(v) ? v.slice(0, 60).map((x) => txt(x, 40)) : undefined);
const hash = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('vmslink:' + s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

export default {
  async fetch(req, env) {
    if (new URL(req.url).pathname !== '/sala') return env.ASSETS.fetch(req);
    if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('VMSLink Internet no ar', { status: 426 });
    // Perdeu o código em todos os aparelhos? Mude SALA no wrangler.jsonc e publique de novo: começa uma sala vazia.
    return env.SALAS.get(env.SALAS.idFromName('sala-' + (env.SALA || '1')), { locationHint: 'sam' }).fetch(req);
  },
};

export class Sala extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async fetch(req) {
    const protos = (req.headers.get('Sec-WebSocket-Protocol') || '').split(',').map((s) => s.trim());
    const codigo = (protos.find((p) => p.startsWith('c.')) || '').slice(2);
    const { 0: cliente, 1: ws } = new WebSocketPair();
    const resposta = () => new Response(null, { status: 101, webSocket: cliente, headers: { 'Sec-WebSocket-Protocol': 'vmslink' } });
    const recusa = (n, m) => { ws.accept(); ws.close(n, m); return resposta(); };
    if (!protos.includes('vmslink') || !CODIGO.test(codigo)) return recusa(4401, 'codigo');
    const h = await hash(codigo);
    const dono = await this.ctx.storage.get('dono');
    if (!dono) await this.ctx.storage.put('dono', h);
    else if (dono !== h) return recusa(4401, 'codigo');
    if (this.vivos().length >= MAX_APARELHOS) return recusa(4429, 'cheio');
    this.ctx.acceptWebSocket(ws);
    ws.serializeAttachment({ t: Date.now(), cams: [] });
    ws.send(this.camsPara(ws));
    this.outros(ws, { type: 'reenvia' }); // quem tem câmera manda o estado atual (aqui nada fica guardado)
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 10000);
    return resposta();
  }

  ficha(ws) { return ws.deserializeAttachment() || { t: 0, cams: [], fora: true }; }
  vivos() { return this.ctx.getWebSockets().filter((w) => w.readyState === 1 && !this.ficha(w).fora); }
  envia(ws, m) { try { ws.send(typeof m === 'string' ? m : JSON.stringify(m)); return true; } catch { return false; } }
  outros(ws, m) { const s = JSON.stringify(m); for (const w of this.vivos()) if (w !== ws) this.envia(w, s); }
  camsPara(ws) { return JSON.stringify({ type: 'remote', cams: this.vivos().filter((w) => w !== ws).flatMap((w) => this.ficha(w).cams) }); }
  avisaCams() { for (const w of this.vivos()) this.envia(w, this.camsPara(w)); }
  tira(ws, n, motivo) {
    const f = this.ficha(ws); if (f.fora) return false;
    ws.serializeAttachment({ ...f, fora: true }); try { ws.close(n, motivo); } catch {}
    return f.cams.length > 0;
  }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG) return;
    const f = this.ficha(ws); if (f.fora) return;
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m?.type === 'share' && Array.isArray(m.cams)) {
      let cams = m.cams.slice(0, 40).map((c) => ({ id: txt(c?.id), name: txt(c?.name), label: txt(c?.label), kind: txt(c?.kind), model: txt(c?.model), outputs: lista(c?.outputs) || [], ...(Array.isArray(c?.caps) ? { caps: lista(c.caps), marca: txt(c.marca) } : {}) }));
      // o mesmo celular religou sem ter avisado que caiu: a ligação velha sai
      const ids = new Set(cams.map((c) => c.id));
      for (const w of this.vivos()) if (w !== ws && this.ficha(w).cams.some((c) => ids.has(c.id))) this.tira(w, 4000, 'religou');
      if (JSON.stringify(cams).length > 12000) cams = cams.map((c) => ({ ...c, outputs: [] })); // limite de 16 KB por ligação
      ws.serializeAttachment({ ...f, cams });
      this.avisaCams();
    } else if (m?.type === 'upds' && Array.isArray(m.l)) {
      const meus = new Set(f.cams.map((c) => c.id)), l = m.l.filter((x) => Array.isArray(x) && meus.has(x[0]));
      if (l.length) this.outros(ws, { type: 'upds', l });
    } else if (m?.type === 'rcmd') {
      const id = txt(m.id), cmd = { type: 'rcmd', id, action: txt(m.action, 40), args: Array.isArray(m.args) ? m.args : [] };
      const dono = this.vivos().find((w) => this.ficha(w).cams.some((c) => c.id === id));
      if (!dono || !this.envia(dono, cmd)) this.envia(ws, { type: 'semCam', id });
    } else if (m?.type === 'trocaCodigo' && CODIGO.test(m.codigo || '')) {
      await this.ctx.storage.put('dono', await hash(m.codigo));
      for (const w of this.vivos()) if (w !== ws) this.tira(w, 4401, 'codigo');
      this.envia(ws, { type: 'codigoTrocado' }); this.avisaCams();
    }
  }

  webSocketClose(ws) { if (this.tira(ws, 1000, '')) this.avisaCams(); }
  webSocketError(ws) { this.webSocketClose(ws); }

  // Aparelho que perdeu o sinal não avisa que saiu: sem o "ping" dele, a sala solta as câmeras
  async alarm() {
    const agora = Date.now(); let mudou = false;
    for (const w of this.vivos()) {
      const f = this.ficha(w), visto = Math.max(f.t, +this.ctx.getWebSocketAutoResponseTimestamp(w) || 0);
      if (agora - visto > (f.cams.length ? SUMIU_CAM : SUMIU)) mudou = this.tira(w, 4408, 'sem sinal') || mudou;
    }
    if (mudou) this.avisaCams();
    if (this.vivos().length) await this.ctx.storage.setAlarm(agora + 10000);
  }
}
