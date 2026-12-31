// Gerente das caixas de LUT: ColorBox (rede), conversor da Blackmagic (USB) e a pasta de LUTs guardadas na ponte.
// App → ponte:  lut {rid, op, id?, ...}      Ponte → app:  lutOk {rid, ok, msg?, cheio?} · luts {usb, caixas, arquivos}
const fs = require('fs'), path = require('path'), { hostOk } = require('../marcas'), cube = require('./cube'), ColorBox = require('./colorbox'), { Conversor, procura } = require('./conversor');

module.exports = function gerente({ cfg, dir, salvar, clientes }) {
  const caixas = new Map(); let ultimo = '', temUsb = true; if (!Array.isArray(cfg.colorbox)) cfg.colorbox = [];
  const arquivos = () => { try { return fs.readdirSync(dir).filter((f) => /\.cube$/i.test(f)).map((f) => f.slice(0, -5)).sort((a, b) => a.localeCompare(b)); } catch { return []; } };
  const ficha = (c) => ({ id: c.id, tipo: c.tipo, nome: c.nome, host: c.host || '', link: c.link, erro: c.erro || '', ocupado: c.ocupado || '', ...c.estado });
  const foto = () => JSON.stringify({ type: 'luts', usb: temUsb, caixas: [...caixas.values()].map(ficha), arquivos: arquivos() });
  function avisa() { const s = foto(); if (s === ultimo) return; ultimo = s; for (const w of clientes()) if (w.readyState === 1) w.send(s); }
  // uma coisa por vez em cada caixa: a leitura de rotina nunca entra no meio de uma gravação
  const naFila = (c, fn) => { const p = c.fila.then(fn); c.fila = p.catch(() => {}); return p; };
  async function le(c, tudo) { try { if (c.tipo === 'colorbox' && c.link !== 'ok') { const cx = new ColorBox(c.host, c.acesso); await cx.conectar(); c.cx = cx; c.nome = cx.nome; tudo = true; } c.estado = await c.cx.estadoAtual(tudo); c.link = 'ok'; c.erro = ''; } catch (e) { c.link = 'erro'; c.erro = e.message; throw e; } finally { avisa(); } }
  const nova = (id, tipo, x) => { const c = { id, tipo, nome: '', link: 'conectando', estado: {}, fila: Promise.resolve(), ...x }; caixas.set(id, c); return c; };
  for (const x of cfg.colorbox) if (x && hostOk(String(x.host))) nova('colorbox/' + x.host, 'colorbox', { host: x.host, nome: x.nome || 'ColorBox', acesso: { usuario: x.usuario, senha: x.senha } });

  async function verUsb() {
    let l; try { l = await procura(); } catch { l = []; } temUsb = l !== null; const vistos = new Set((l || []).map((x) => x.id));
    for (const c of [...caixas.values()]) if (c.tipo === 'conversor' && !vistos.has(c.id) && !c.ocupado) caixas.delete(c.id);
    for (const x of l || []) { const v = caixas.get(x.id); if (v && v.link !== 'ok' && v.cx) v.cx.d = x.d; } // cabo tirado e posto de volta
    for (const x of l || []) if (!caixas.has(x.id)) { const cx = new Conversor(x.d), c = nova(x.id, 'conversor', { cx, nome: x.semLut || cx.nome }); if (x.semLut) { c.link = 'ok'; c.estado = { semLut: true }; } }
  }
  let rodando = false; async function ronda() {
    if (rodando || ![...clientes()].some((w) => w.readyState === 1)) return; rodando = true;
    try { await verUsb(); await Promise.all([...caixas.values()].filter((c) => !c.ocupado && (c.tipo === 'colorbox' || c.link !== 'ok')).map((c) => naFila(c, () => le(c)).catch(() => {}))); avisa(); } finally { rodando = false; }
  }
  setInterval(() => ronda().catch(() => {}), 3000).unref();

  const nomeArq = (n) => { const s = String(n || '').normalize('NFC').replace(/\.cube$/i, '').replace(/[/\\:*?"<>|\x00-\x1f]/g, ' ').replace(/^[.\s]+/, '').trim().slice(0, 80); if (!s) throw new Error('nome de LUT inválido'); return s; };
  const abre = (n) => { const s = nomeArq(n); if (!arquivos().includes(s)) throw new Error('essa LUT não está mais guardada na ponte'); return [s, cube.le(fs.readFileSync(path.join(dir, s + '.cube'), 'utf8'))]; };

  const OPS = {
    guardar(m) { const n = nomeArq(m.nome), l = cube.le(m.texto); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, n + '.cube'), m.texto); return l.n === cube.LADO ? `${n} guardada` : `${n} guardada (${l.n} pontos; vai para as caixas em 33)`; },
    apagar(m) { const n = nomeArq(m.nome); fs.rmSync(path.join(dir, n + '.cube')); return `${n} apagada da ponte`; },
    async adicionar(m) {
      const host = String(m.host || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''); if (!hostOk(host)) throw new Error('digite o IP do ColorBox na rede local, por exemplo 192.168.0.30');
      const id = 'colorbox/' + host, acesso = m.usuario ? { usuario: String(m.usuario), senha: String(m.senha || '') } : caixas.get(id)?.acesso || {}, cx = new ColorBox(host, acesso); await cx.conectar();
      const c = nova(id, 'colorbox', { host, acesso, cx, nome: cx.nome }); cfg.colorbox = [...cfg.colorbox.filter((x) => x.host !== host), { host, nome: cx.nome, ...acesso }]; salvar(); await naFila(c, () => le(c, true)); return `${cx.nome} conectado`;
    },
    remover(m, c) { if (c.tipo !== 'colorbox') throw new Error('para tirar o conversor, desconecte o cabo USB'); caixas.delete(c.id); cfg.colorbox = cfg.colorbox.filter((x) => x.host !== c.host); salvar(); return `${c.nome} removido`; },
    async aplicar(m, c) { const [n, l] = abre(m.nome); let pc = -1; await c.cx.enviar(n, l, c.tipo === 'colorbox' ? Math.trunc(+m.entrada) || 0 : (f) => { const p = Math.floor(f * 10) * 10; if (p !== pc) { pc = p; c.ocupado = `Gravando LUT ${p}%`; avisa(); } }); console.log(`[LUT] ${n} → ${c.nome}`); return `${n} no ${c.nome}`; },
    async escolher(m, c) { await c.cx.escolher(Math.trunc(+m.entrada)); }, async bypass(m, c) { await c.cx.bypass(m.on); }, async preset(m, c) { await c.cx.preset(Math.trunc(+m.entrada)); }, async modoLut(m, c) { await c.cx.paraModoLut(); },
    async saida(m, c) { await c.cx.ligarSaida(String(m.saida), !!m.on); },
  };
  const SO = { escolher: 'colorbox', bypass: 'colorbox', preset: 'colorbox', modoLut: 'colorbox', saida: 'conversor' }, COM_CAIXA = new Set([...Object.keys(SO), 'aplicar', 'remover']);
  async function msg(ws, m) {
    const diz = (x) => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'lutOk', rid: m.rid, ...x })); };
    try {
      const op = String(m.op); if (!Object.hasOwn(OPS, op)) throw new Error('atualize a ponte'); let txt;
      if (!COM_CAIXA.has(op) || op === 'remover') { const c = caixas.get(m.id); if (op === 'remover' && !c) throw new Error('essa caixa não está mais na lista'); txt = await OPS[op](m, c); } else {
        const c = caixas.get(m.id); if (!c || c.link !== 'ok') throw new Error('essa caixa está desconectada'); if (c.estado.semLut || (SO[op] && SO[op] !== c.tipo)) throw new Error('esse aparelho não tem essa função');
        txt = await naFila(c, async () => { c.ocupado = op === 'aplicar' ? 'Gravando LUT' : 'Aplicando'; avisa(); try { return await OPS[op](m, c); } finally { c.ocupado = ''; await le(c, true).catch(() => {}); } });
      }
      avisa(); diz({ ok: true, msg: txt || '' });
    } catch (e) { avisa(); diz({ ok: false, msg: e.message, ...(e.cheio ? { cheio: true } : {}) }); }
  }
  return { msg, entrou(ws) { ws.send(foto()); ronda().catch(() => {}); } };
};
