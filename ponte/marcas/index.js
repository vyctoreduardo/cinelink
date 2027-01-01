// Gerente das câmeras de outras marcas: abre, compartilha entre os aparelhos ligados à ponte, reconecta e acende o tally.
// App → ponte:  marcaAbrir {rid, marca, host, usuario?, senha?} · marcaCmd {id, action, args} · marcaFechar {id}
// Ponte → app:  marcaAberta {rid, id, nome, modelo, acoes, faixas} · marcaErro {rid, msg} · marcaUpd {id, k, v} · marcaLog {id, ic, msg}
const net = require('net');
const MARCAS = { red: './red', zcam: './zcam', canon: './canon', canonxc: './canonxc', sony: './sony', nikon: './nikon', lumix: './lumix', visca: './visca', panasonic: './panasonic' };
const interno = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|127\.)/;
// só endereços da rede local: a ponte não vira caminho para a internet
function hostOk(h) { const m = /^([a-z0-9.-]+)(?::(\d{1,5}))?$/i.exec(h); if (!m || (m[2] && !(+m[2] > 0 && +m[2] < 65536))) return false; return net.isIPv4(m[1]) ? interno.test(m[1]) : /^(localhost|[a-z0-9-]+\.local)$/i.test(m[1]); }

module.exports = function gerente({ cfg, salvar }) {
  const cams = new Map(), senhas = cfg.marcas && typeof cfg.marcas === 'object' ? cfg.marcas : {}; let tally = { pgm: [], pvw: [], ids: {} };
  const manda = (ws, m) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); }, todos = (c, m) => { const s = JSON.stringify({ id: c.id, ...m }); for (const w of c.quem) if (w.readyState === 1) w.send(s); };
  const ficha = (c) => ({ id: c.id, marca: c.marca, nome: c.d.nome, modelo: c.d.modelo, acoes: c.d.acoes, faixas: c.d.faixas, aprox: !!c.d.aprox });
  function cria(c) {
    const d = new (require(MARCAS[c.marca]))(c.host, senhas[c.id] || {}); if (c.nome) d.nome = c.nome;
    d.ouvir = (t, k, v) => { if (c.d !== d) return; if (t === 'upd') todos(c, { type: 'marcaUpd', k, v }); else if (t === 'caiu') caiu(c, k); }; d.log = (ic, msg) => todos(c, { type: 'marcaLog', ic, msg }); c.d = d; c.tl = '';
    return d.conectar().then(() => { if (c.nome) d.nome = c.nome; else c.nome = d.nome; }, (e) => { d.fechar(); throw e; });
  }
  // c.mov = movimentos em andamento e quem pediu. Caiu no meio do movimento: ao voltar, a PTZ recebe o "parar" que pode ter se perdido
  const para = (c, qual) => { for (const [a, w] of c.mov || []) if (qual(w)) { c.mov.delete(a); c.d.pedir(a, [0, 0]); } };
  async function caiu(c, msg) {
    if (c.fim || c.voltando) return; c.voltando = true; console.log(`[${c.marca}] ${c.nome} caiu: ${msg}`); todos(c, { type: 'marcaUpd', k: 'link', v: 'reconectando' }); c.d.fechar();
    for (let i = 0; !c.fim; i++) { await new Promise((r) => setTimeout(r, Math.min(1500 * (i + 1), 10000))); if (c.fim) break; try { await cria(c); if (c.fim) { c.d.fechar(); break; } todos(c, { type: 'marcaAberta', ...ficha(c) }); for (const [k, v] of Object.entries(c.d.estado)) todos(c, { type: 'marcaUpd', k, v }); todos(c, { type: 'marcaUpd', k: 'link', v: 'ok' }); para(c, () => true); break; } catch {} }
    c.voltando = false; luz();
  }
  async function abrir(ws, m) {
    const marca = String(m.marca || ''), host = String(m.host || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''), erro = (msg) => manda(ws, { type: 'marcaErro', rid: m.rid, msg });
    if (!Object.hasOwn(MARCAS, marca)) return erro('marca desconhecida: atualize a ponte'); if (!hostOk(host)) return erro('digite o IP da câmera na rede local, por exemplo 192.168.0.20');
    const id = `${marca}/${host}`; let c = cams.get(id);
    if (m.usuario) { const nova = { usuario: String(m.usuario), senha: String(m.senha || '') }; if (JSON.stringify(senhas[id]) !== JSON.stringify(nova)) { senhas[id] = nova; cfg.marcas = senhas; salvar(); } }
    if (!c) { c = { id, marca, host, quem: new Set() }; cams.set(id, c); console.log(`[${marca}] conectando em ${host}…`); c.pronta = cria(c).then(() => { console.log(`[${marca}] ${c.nome} conectada`); setTimeout(luz, 200); }); c.pronta.catch(() => { if (cams.get(id) === c) cams.delete(id); c.fim = true; }); }
    clearTimeout(c.sai);
    try { await c.pronta; } catch (e) { return erro(/ECONNREFUSED/.test(e.message) ? 'a câmera recusou a conexão. O controle pela rede está ligado nela?' : /EHOSTUNREACH|ENETUNREACH|ENOTFOUND|ETIMEDOUT/.test(e.message) ? 'não achei nenhuma câmera nesse IP' : e.message); }
    if (ws.readyState !== 1) return larga(c); c.quem.add(ws); clearTimeout(c.sai); manda(ws, { type: 'marcaAberta', rid: m.rid, ...ficha(c) });
    for (const [k, v] of Object.entries(c.d.estado)) manda(ws, { type: 'marcaUpd', id, k, v });
  }
  // recarregar a página não derruba a câmera: ela só é solta depois de 8 s sem ninguém usando
  function larga(c) { clearTimeout(c.sai); if (c.quem.size) return; c.sai = setTimeout(() => { if (c.quem.size) return; c.fim = true; cams.delete(c.id); c.d.fechar(); console.log(`[${c.marca}] ${c.nome} desconectada`); }, 8000); }
  function luz(forca) {
    for (const c of cams.values()) { if (!c.d?.tally || !c.d.acoes.length || c.voltando) continue; const n = +tally.ids[c.nome]?.id || 0, p = !!n && tally.pgm.includes(n), v = !!n && tally.pvw.includes(n), s = `${p}${v}`; if ((s === c.tl || (!n && !c.tl)) && !(forca && p)) continue; c.tl = s; Promise.resolve().then(() => c.d.tally(p, v)).catch(() => {}); }
  }
  setInterval(() => luz(true), 10000).unref(); // algumas Sony apagam o tally sozinhas depois de 15 s
  return {
    msg(ws, m) {
      if (m.type === 'marcaAbrir') abrir(ws, m); const c = cams.get(m.id); if (!c || !c.quem.has(ws)) return;
      if (m.type === 'marcaCmd') { const args = Array.isArray(m.args) ? m.args.slice(0, 8) : []; if (!args.every((x) => x == null || typeof x === 'boolean' || (typeof x === 'number' && Number.isFinite(x)))) return; if (/^(panTilt|zoomVel|focoVel)$/.test(m.action)) { c.mov ||= new Map(); if (args[0] || args[1]) c.mov.set(m.action, ws); else if (!c.voltando) c.mov.delete(m.action); }
        if (c.voltando) return manda(ws, { type: 'marcaLog', id: c.id, ic: '!', msg: 'câmera reconectando: comando não enviado' }); if (!c.d.pedir(String(m.action), args)) manda(ws, { type: 'marcaLog', id: c.id, ic: '·', msg: `"${m.action}" não existe nesta câmera pela rede` }); }
      if (m.type === 'marcaFechar') { c.quem.delete(ws); larga(c); }
    },
    saiu(ws) { for (const c of cams.values()) if (c.quem.delete(ws)) { if (!c.quem.size) for (const a of ['panTilt', 'zoomVel', 'focoVel']) c.d.pedir(a, [0, 0]); else para(c, (w) => w === ws); larga(c); } }, // quem movia saiu: a PTZ para
    tally(pgm, pvw, ids) { tally = { pgm, pvw, ids }; luz(); },
    conectadas: () => [...cams.values()].filter((c) => c.d?.acoes.length).map((c) => ({ marca: c.marca, host: c.host, nome: c.nome, ptz: c.d.acoes.includes('panTilt') })),
  };
};
module.exports.hostOk = hostOk;
