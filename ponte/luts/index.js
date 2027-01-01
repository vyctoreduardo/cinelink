// Gerente das caixas de LUT: ColorBox e SmartView (rede), conversor da Blackmagic (USB) e a pasta de LUTs guardadas na ponte.
// App → ponte:  lut {rid, op, id?, ...}      Ponte → app:  lutOk {rid, ok, msg?, cheio?, noAr?} · luts {usb, caixas, arquivos}
const fs = require('fs'), crypto = require('crypto'), path = require('path'), { hostOk } = require('../marcas'), cube = require('./cube'), ColorBox = require('./colorbox'), SmartView = require('./smartview'), { Conversor, procura, nomeCurto } = require('./conversor'), pa = require('./procamp'), davinci = require('./davinci');
const ASSENTA = 800, ASSENTA_PA = 1200, FIM_PA = ' +PA', NOME_VIVO = 'DaVinci ao vivo', REDE = { colorbox: ColorBox, smartview: SmartView };

module.exports = function gerente({ cfg, dir, salvar, clientes }) {
  const caixas = new Map(); let ultimo = '', temUsb = true; for (const t of Object.keys(REDE)) if (!Array.isArray(cfg[t])) cfg[t] = [];
  const arquivos = () => { try { return fs.readdirSync(dir).filter((f) => /\.cube$/i.test(f)).map((f) => f.slice(0, -5)).sort((a, b) => a.localeCompare(b)); } catch { return []; } };
  // Manual ou automático, por aparelho. Automático: cor do DaVinci e Proc Amp vão sozinhos. Manual: esperam o botão Enviar. De fábrica, só o ColorBox é automático.
  const auto = (c) => cfg.lutAuto?.[c.id] ?? c.tipo === 'colorbox';
  const ficha = (c) => ({ id: c.id, tipo: c.tipo, nome: c.nome, host: c.host || '', link: c.link, erro: c.erro || '', ocupado: c.ocupado || '', noAr: !!c.noAr, ...(c.tipo === 'smartview' ? {} : { auto: auto(c) }), ...c.estado, vivo: !!c.vivo, vivoMs: c.vivo?.ms || 0, vivoErro: c.vivo?.erro || '', vivoNova: !!c.vivo && !!cor && c.vivo.feita !== cor, ...(c.tipo === 'conversor' && !c.estado.semLut ? { pa: fichaPa(c) } : {}) });
  const foto = () => JSON.stringify({ type: 'luts', usb: temUsb, davinci: { ligado: dv.ligado, clip: cor?.clip || '', aviso: dvAviso, temCor: !!cor }, caixas: [...caixas.values()].map(ficha), arquivos: arquivos() });
  function avisa() { const s = foto(); if (s === ultimo) return; ultimo = s; for (const w of clientes()) if (w.readyState === 1) w.send(s); }
  // Cor do DaVinci ao vivo. Cada caixa ligada guarda em c.vivo o que falta mandar; se chegam várias enquanto uma vai, só a última vale.
  let cor = null, dvAviso = '';
  const dv = davinci({
    lut({ texto, clip, inicio }) {
      let l; try { l = cube.le(texto); } catch (e) { dvAviso = `A LUT do DaVinci não abriu: ${e.message}`; return avisa(); }
      cor = { l, texto, clip, inicio, em: Date.now() }; dvAviso = ''; for (const c of caixas.values()) if (c.vivo) toca(c); avisa();
    },
    aviso(t) { dvAviso = t; avisa(); },
    fim(motivo) { console.log(`[LUT] cor ao vivo parou: ${motivo}`); for (const c of caixas.values()) if (c.vivo) paraVivo(c); dvAviso = `Cor ao vivo parada: ${motivo}`; avisa(); },
  });
  function paraVivo(c) { if (!c.vivo) return; clearTimeout(c.vivo.relogio); c.vivo = null; c.cx?.fechaVivo?.(); if (![...caixas.values()].some((x) => x.vivo)) dv.desliga(); }
  // No automático, o ColorBox recebe tudo na hora. O conversor regrava a LUT inteira na memória dele, então espera a cor parar de mudar.
  async function toca(c) {
    const v = c.vivo; if (!v || !auto(c) || v.indo || !cor || v.feita === cor) return; if (c.tipo === 'colorbox') return mandaCor(c);
    clearTimeout(v.relogio); const falta = cor.em + ASSENTA - Date.now(); if (falta > 0) { v.relogio = setTimeout(() => toca(c), falta); return; }
    v.indo = true; let falhou = false; // se falhar não insiste sozinho: espera outra cor ou o botão Enviar
    try { await naFila(c, async () => { if (c.vivo !== v || !auto(c) || v.feita === cor) return; c.ocupado = 'Gravando cor'; avisa(); try { await OPS.vivoEnviar(null, c); } finally { c.ocupado = ''; } }); } catch { falhou = true; }
    v.indo = false; avisa(); if (c.vivo === v && !falhou) toca(c);
  }
  async function mandaCor(c) { // ColorBox
    const v = c.vivo; if (v.indo) return;
    v.indo = true; const x = cor; let falhou = false;
    try {
      await (c.cx.ws ? c.cx.mandaVivo(x.l) : naFila(c, () => c.vivo === v && c.cx.mandaVivo(x.l))), c.estado = { ...c.estado, dinamica: true, ligada: true };
      v.feita = x; v.erro = ''; v.ms = Math.max(1, Math.round(Date.now() - Math.max(x.inicio, v.desde)));
    } catch (e) { falhou = true; v.erro = e.message; }
    v.indo = false; if (c.vivo !== v) { if (!c.vivo) c.cx?.fechaVivo?.(); return avisa(); } avisa();
    if (falhou) v.relogio = setTimeout(() => toca(c), 2000); else toca(c); // no manual, toca não faz nada
  }
  // Proc Amp no conversor: ele guarda uma LUT só e não devolve os dados dela, então a original fica na ponte e cada ajuste parte dela.
  //   cfg.lutPa[id] = { base, arq, enviada, valores }: nome da original, cópia dela, nome gravado no aparelho e ajustes que estão nele.
  //   c.pa = ajuste pedido que ainda não foi gravado · c.base = última LUT mandada por aqui, inteira
  const ORIG = path.join(dir, '.originais'), paCfg = (c) => cfg.lutPa?.[c.id], origem = (r) => path.join(ORIG, path.basename(String(r.arq)));
  function original(c) { // de onde sai a original da LUT que está no conversor agora, ou null se não dá para saber
    const lut = c.estado.lut, r = paCfg(c); if (!lut) return null; if (r && r.enviada === lut && fs.existsSync(origem(r))) return { nome: r.base, texto: () => fs.readFileSync(origem(r), 'utf8'), valores: r.valores };
    if (c.base && nomeCurto(c.base.nome) === lut) return { nome: c.base.nome, texto: () => c.base.texto, valores: pa.NEUTRO };
    const a = arquivos().find((x) => nomeCurto(x) === lut); return a ? { nome: a, texto: () => fs.readFileSync(path.join(dir, a + '.cube'), 'utf8'), valores: pa.NEUTRO } : null;
  }
  const fichaPa = (c) => { const o = c.pa?.o || original(c); return { base: o?.nome || '', tem: !!o, valores: c.pa?.valores || o?.valores || pa.NEUTRO, falta: !!c.pa && !c.pa.erro, erro: c.pa?.erro || c.paAviso || '' }; };
  function guardaPa(c, r) { // sem registro: o conversor recebeu outra LUT e a cópia antiga não serve mais
    const velho = paCfg(c), l = { ...cfg.lutPa }; if (!velho && !r) return; if (r) l[c.id] = r; else delete l[c.id]; cfg.lutPa = l; salvar(); if (velho && !Object.values(l).some((x) => x.arq === velho.arq)) fs.rmSync(origem(velho), { force: true });
  }
  function trocouLut(c, nome, texto) { c.pa = null; c.paAviso = ''; c.base = { nome, texto }; guardaPa(c, null); }
  // Cada envio regrava a memória do conversor: no automático espera a pessoa parar, e nunca manda o que já está nele.
  function marcaPa(c) { clearTimeout(c.paRelogio); c.paRelogio = setTimeout(() => naFila(c, () => auto(c) && gravaPa(c)).catch(() => {}), ASSENTA_PA); }
  async function gravaPa(c) {
    const p = c.pa; if (!p || caixas.get(c.id) !== c) return; const v = p.valores, o = p.o; if (!p.refaz && pa.igual(v, o.valores)) { c.pa = null; return avisa(); }
    c.ocupado = 'Gravando ajuste'; avisa();
    try {
      if (!p.refaz) { const e = await c.cx.estadoAtual(); if (e.lut !== c.estado.lut) { c.estado = e; if (c.pa === p) c.pa = null; c.paAviso = 'A LUT deste conversor foi trocada por outro programa. Nada foi enviado.'; return; } }
      const texto = o.texto(), lut = pa.aplica(cube.le(texto), v), nome = nomeCurto(o.nome, pa.neutro(v) ? '' : FIM_PA), arq = crypto.createHash('sha1').update(texto).digest('hex').slice(0, 20) + '.cube';
      fs.mkdirSync(ORIG, { recursive: true }); if (!fs.existsSync(path.join(ORIG, arq))) fs.writeFileSync(path.join(ORIG, arq), texto);
      await c.cx.enviar(nome, lut); guardaPa(c, { base: o.nome, arq, enviada: nome, valores: v }); c.estado = { ...c.estado, lut: nome }; console.log(`[LUT] Proc Amp em ${o.nome} → ${c.nome}`);
      if (c.pa === p) { if (pa.igual(p.valores, v)) c.pa = null; else { p.o = original(c); p.refaz = false; p.erro = ''; } } // mexeu durante a gravação: espera outro Enviar, ou o relógio no automático
    } catch (e) { if (c.pa === p) { p.erro = e.message; p.refaz = true; } } finally { c.ocupado = ''; avisa(); }
  }
  // uma coisa por vez em cada caixa: a leitura de rotina nunca entra no meio de uma gravação
  const naFila = (c, fn) => { const p = c.fila.then(fn); c.fila = p.catch(() => {}); return p; };
  async function le(c, tudo) { try { if (REDE[c.tipo] && c.link !== 'ok') { c.cx?.fechaVivo?.(); const cx = new REDE[c.tipo](c.host, c.acesso); await cx.conectar(); c.cx = cx; c.nome = cx.nome; tudo = true; } c.estado = await c.cx.estadoAtual(tudo); if (c.tipo !== 'colorbox') c.nome = c.apelido || c.cx.nome; c.link = 'ok'; c.erro = ''; if (c.vivo && c.cx.ws && !c.vivo.indo && !c.estado.dinamica) { paraVivo(c); dvAviso = `Cor ao vivo parada no ${c.nome}: a LUT foi trocada na própria caixa.`; } else if (c.vivo?.feita && c.tipo === 'colorbox' && !c.cx.ws && !c.vivo.indo) { c.vivo.feita = null; toca(c); /* caixa voltou depois de cair */ } } catch (e) { c.cx?.fechaVivo?.(); c.link = 'erro'; c.erro = e.message; throw e; } finally { avisa(); } }
  const nova = (id, tipo, x) => { const c = { id, tipo, nome: '', link: 'conectando', estado: {}, fila: Promise.resolve(), ...x }; caixas.set(id, c); return c; };
  for (const x of cfg.colorbox) if (x && hostOk(String(x.host))) nova('colorbox/' + x.host, 'colorbox', { host: x.host, nome: x.nome || 'ColorBox', noAr: x.noAr !== false, acesso: { usuario: x.usuario, senha: x.senha } });
  for (const x of cfg.smartview) if (x && hostOk(String(x.host))) nova('smartview/' + x.host, 'smartview', { host: x.host, nome: x.nome || 'SmartView', apelido: cfg.lutNomes?.['smartview/' + x.host] || '' });

  async function verUsb() {
    let l; try { l = await procura(); } catch { l = []; } temUsb = l !== null; const vistos = new Set((l || []).map((x) => x.id));
    for (const c of [...caixas.values()]) if (c.tipo === 'conversor' && !vistos.has(c.id) && !c.ocupado) { paraVivo(c); caixas.delete(c.id); }
    for (const x of l || []) { const v = caixas.get(x.id); if (v && v.link !== 'ok' && v.cx) v.cx.d = x.d; } // cabo tirado e posto de volta
    for (const x of l || []) if (!caixas.has(x.id)) { const cx = new Conversor(x.d), c = nova(x.id, 'conversor', { cx, nome: x.semLut || cx.nome, apelido: cfg.lutNomes?.[x.id] || '' }); if (x.semLut) { c.link = 'ok'; c.estado = { semLut: true }; } }
  }
  let rodando = false; async function ronda() {
    if (rodando || ![...clientes()].some((w) => w.readyState === 1)) return; rodando = true;
    try { await verUsb(); await Promise.all([...caixas.values()].filter((c) => !c.ocupado && (REDE[c.tipo] || c.link !== 'ok')).map((c) => naFila(c, () => le(c)).catch(() => {}))); avisa(); } finally { rodando = false; }
  }
  setInterval(() => ronda().catch(() => {}), 3000).unref();

  const nomeArq = (n) => { const s = String(n || '').normalize('NFC').replace(/\.cube$/i, '').replace(/[/\\:*?"<>|\x00-\x1f]/g, ' ').replace(/^[.\s]+/, '').trim().slice(0, 80); if (!s) throw new Error('nome de LUT inválido'); return s; };
  const abre = (n) => { const s = nomeArq(n); if (!arquivos().includes(s)) throw new Error('essa LUT não está mais guardada na ponte'); const t = fs.readFileSync(path.join(dir, s + '.cube'), 'utf8'); return [s, cube.le(t), t]; };

  const OPS = {
    guardar(m) { const n = nomeArq(m.nome), l = cube.le(m.texto); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, n + '.cube'), m.texto); return l.n === cube.LADO ? `${n} guardada` : `${n} guardada (${l.n} pontos; vai para as caixas em 33)`; },
    apagar(m) { const n = nomeArq(m.nome); fs.rmSync(path.join(dir, n + '.cube')); return `${n} apagada da ponte`; },
    async adicionar(m) {
      const host = String(m.host || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, ''); if (!hostOk(host)) throw new Error('digite o IP do aparelho na rede local, por exemplo 192.168.0.30');
      const id = 'colorbox/' + host, acesso = m.usuario ? { usuario: String(m.usuario), senha: String(m.senha || '') } : caixas.get(id)?.acesso || {}, cx = new ColorBox(host, acesso), sv = new SmartView(host), idSv = 'smartview/' + host;
      // O mesmo campo serve para os dois: pergunta aos dois e fica com quem responder.
      const [eCb, eSv] = await new Promise((ok) => { const r = []; [cx, sv].forEach((x, i) => x.conectar().then(() => { r[i] = null; r[1 - i] ??= new Error(); ok(r); }, (e) => { r[i] = e; if (r[1 - i]) ok(r); })); });
      if (!eSv) {
        caixas.get(idSv)?.cx?.fechaVivo?.(); const c = nova(idSv, 'smartview', { host, cx: sv, nome: sv.nome, link: 'ok', apelido: cfg.lutNomes?.[idSv] || '' }); cfg.smartview = [...cfg.smartview.filter((x) => x.host !== host), { host, nome: sv.nome }]; salvar(); await naFila(c, () => le(c, true)); return `${c.nome} conectado`;
      }
      sv.fechaVivo(); if (eCb) throw /não achei nenhum/.test(eCb.message) ? new Error('não achei nenhum ColorBox nem SmartView nesse IP') : eCb;
      const noAr = caixas.get(id)?.noAr ?? true; if (caixas.has(id)) paraVivo(caixas.get(id)); const c = nova(id, 'colorbox', { host, acesso, cx, noAr, nome: cx.nome }); cfg.colorbox = [...cfg.colorbox.filter((x) => x.host !== host), { host, nome: cx.nome, noAr, ...acesso }]; salvar(); await naFila(c, () => le(c, true)); return `${cx.nome} conectado`;
    },
    remover(m, c) { if (!REDE[c.tipo]) throw new Error('para tirar o conversor, desconecte o cabo USB'); paraVivo(c); c.cx?.fechaVivo?.(); caixas.delete(c.id); cfg[c.tipo] = cfg[c.tipo].filter((x) => x.host !== c.host); salvar(); return `${c.nome} removido`; },
    async aplicar(m, c) { const [n, l, texto] = abre(m.nome); let pc = -1; if (c.tipo === 'conversor') c.pa = null; await c.cx.enviar(n, l, c.tipo === 'colorbox' ? Math.trunc(+m.entrada) || 0 : (f) => { const p = Math.floor(f * 10) * 10; if (p !== pc) { pc = p; c.ocupado = `Gravando LUT ${p}%`; avisa(); } }); if (c.tipo === 'conversor') trocouLut(c, n, texto); console.log(`[LUT] ${n} → ${c.nome}`); return `${n} no ${c.nome}`; },
    async escolher(m, c) { await c.cx.escolher(Math.trunc(+m.entrada)); }, async bypass(m, c) { await c.cx.bypass(m.on); }, async preset(m, c) { await c.cx.preset(Math.trunc(+m.entrada)); }, async modoLut(m, c) { await c.cx.paraModoLut(); },
    async identificar(m, c) { await c.cx.identificar(); return `Borda branca no ${c.nome} por 15 segundos`; },
    noAr(m, c) { c.noAr = !!m.on; cfg.colorbox = cfg.colorbox.map((x) => (x.host === c.host ? { ...x, noAr: c.noAr } : x)); salvar(); },
    async saida(m, c) { await c.cx.ligarSaida(String(m.saida), !!m.on); },
  };
  // Um botão só, para a LUT que já está na caixa. No conversor, desligar guarda quais saídas tinham LUT, para ligar de volta igual.
  OPS.ativar = async (m, c) => {
    const on = !!m.on; if (c.tipo === 'colorbox') await c.cx.ativar(on); else {
      const antes = await c.cx.ativar(on, cfg.lutSaidas?.[c.id] || { sdi: true, hdmi: true });
      if (!on && (antes.sdi || antes.hdmi)) { cfg.lutSaidas = { ...cfg.lutSaidas, [c.id]: antes }; salvar(); }
    }
    return `LUT ${on ? 'ativada' : 'desativada'} no ${c.nome}`;
  };
  // O nome vai para dentro do conversor ou do monitor e aparece em qualquer computador. Se ele não aceitar, fica só no app.
  OPS.renomear = async (m, c) => {
    const nome = String(m.nome || '').normalize('NFC').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 32).trim(); if (!nome) throw new Error('digite um nome');
    let erro = ''; try { await c.cx.renomear(nome); } catch (e) { erro = e.message; } c.apelido = erro ? nome : '';
    if (cfg.lutNomes?.[c.id] || (erro && c.cx.serie)) { const l = { ...cfg.lutNomes }; if (erro) l[c.id] = nome; else delete l[c.id]; cfg.lutNomes = l; salvar(); }
    return !erro ? `${nome}: nome gravado ${c.tipo === 'smartview' ? 'no monitor' : 'no conversor'}` : `${nome}: nome salvo só ${c.cx.serie ? 'no app' : 'até tirar o cabo'}, porque o aparelho não aceitou (${erro})`;
  };
  OPS.procAmpLigar = async (m, c) => { await c.cx.procAmpLigar(!!m.on); return `Proc Amp ${m.on ? 'ligado' : 'desligado'} no ${c.nome}`; };
  // Ajuste fino, várias vezes por segundo enquanto a pessoa arrasta: sem "ocupado" e sem reler a caixa inteira.
  OPS.procAmp = (m, c) => naFila(c, async () => { const procAmp = await c.cx.procAmp(m.valores || {}); c.estado = { ...c.estado, procAmp }; });
  OPS.procAmpLut = (m, c) => {
    if (c.vivo) throw new Error('desligue a Cor do DaVinci neste conversor para usar o Proc Amp'); const o = c.pa?.o || original(c); if (!o) throw new Error('o app não tem a LUT original deste conversor. Mande a LUT por aqui primeiro.');
    c.pa = { refaz: false, ...c.pa, o, valores: { ...(c.pa?.valores || o.valores), ...pa.valida(m.valores) }, erro: '' }; c.paAviso = ''; if (!c.pa.refaz && pa.igual(c.pa.valores, c.pa.o.valores)) c.pa = null; if (c.pa && auto(c)) marcaPa(c);
  };
  OPS.procAmpEnviar = async (m, c) => { if (!c.pa) return ''; await gravaPa(c); if (c.pa?.erro || c.paAviso) throw new Error(c.pa?.erro || c.paAviso); return `Ajuste gravado no ${c.nome}`; };
  OPS.vivoEnviar = async (m, c) => {
    const v = c.vivo, x = cor; if (!v) throw new Error('ligue a cor do DaVinci neste aparelho primeiro'); if (!x) throw new Error('ainda não chegou nenhuma cor do DaVinci');
    if (c.tipo === 'colorbox') { await mandaCor(c); if (v.erro) throw new Error(v.erro); return `Cor do DaVinci no ${c.nome}`; }
    let pc = -1; try { await c.cx.enviar(NOME_VIVO, x.l, (f) => { const p = Math.floor(f * 10) * 10; if (p !== pc) { pc = p; c.ocupado = `Gravando LUT ${p}%`; avisa(); } }); } catch (e) { v.erro = e.message; throw e; }
    trocouLut(c, NOME_VIVO, x.texto); v.feita = x; v.erro = ''; return `Cor do DaVinci gravada no ${c.nome}`;
  };
  OPS.auto = (m, c) => {
    cfg.lutAuto = { ...cfg.lutAuto, [c.id]: !!m.on }; salvar(); if (m.on) { toca(c); if (c.pa) marcaPa(c); } else { clearTimeout(c.vivo?.relogio); clearTimeout(c.paRelogio); }
    return `${c.nome}: envio ${m.on ? 'automático' : 'manual'}`;
  };
  // Para usar o Proc Amp sem LUT, ou quando a original não está na ponte: começa de uma LUT que não muda nada.
  OPS.procAmpZero = async (m, c) => { const l = pa.lisa(), n = 'Sem LUT'; await c.cx.enviar(n, l); trocouLut(c, n, cube.escreve(l)); return `Proc Amp pronto no ${c.nome}, sem LUT`; };
  OPS.guardarCor = (m) => { if (!cor) throw new Error('ainda não chegou nenhuma cor do DaVinci'); return OPS.guardar({ nome: m.nome, texto: cor.texto }); };
  // Liga ou desliga a cor ao vivo numa caixa. A caixa só é tocada quando a primeira LUT do DaVinci chega.
  OPS.vivo = async (m, c) => {
    if (!m.on) { paraVivo(c); return c.tipo === 'conversor' ? `O ${c.nome} fica com a LUT que está nele.` : `Cor ao vivo desligada. O ${c.nome} fica com a última cor.`; } if (c.vivo) return '';
    if (c.tipo === 'colorbox') c.cx.modoLut(c.estado.modo); if (!dv.ligado) { cor = null; dvAviso = ''; await dv.liga(); } c.pa = null; c.vivo = { desde: Date.now() }; toca(c); return !auto(c) ? 'Ajuste no DaVinci e toque em Enviar' : `Cor ao vivo ligada no ${c.nome}`;
  };
  const SO = { escolher: 'colorbox smartview', aplicar: 'colorbox conversor', ativar: 'colorbox conversor', vivo: 'colorbox conversor', identificar: 'smartview', noAr: 'colorbox', bypass: 'colorbox', preset: 'colorbox', modoLut: 'colorbox', procAmp: 'colorbox', procAmpLigar: 'colorbox', procAmpLut: 'conversor', procAmpZero: 'conversor', procAmpEnviar: 'conversor', vivoEnviar: 'colorbox conversor', auto: 'colorbox conversor', saida: 'conversor', renomear: 'conversor smartview' }, COM_CAIXA = new Set([...Object.keys(SO), 'remover']), TROCA_COR = new Set(['aplicar', 'procAmpZero', 'ativar', 'escolher', 'preset', 'modoLut']), MUDA_AR = new Set([...TROCA_COR, 'bypass', 'vivo', 'vivoEnviar', 'auto', 'procAmp', 'procAmpLigar']); // MUDA_AR: com a trava No ar, só com a confirmação da pessoa
  async function msg(ws, m) {
    const diz = (x) => { if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'lutOk', rid: m.rid, ...x })); };
    try {
      const op = String(m.op); if (!Object.hasOwn(OPS, op)) throw new Error('atualize a ponte'); let txt;
      if (!COM_CAIXA.has(op) || op === 'remover') { const c = caixas.get(m.id); if (op === 'remover' && !c) throw new Error('essa caixa não está mais na lista'); txt = await OPS[op](m, c); } else {
        const c = caixas.get(m.id); if (!c || c.link !== 'ok') throw new Error('essa caixa está desconectada'); if (c.estado.semLut || (SO[op] && !SO[op].split(' ').includes(c.tipo))) throw new Error('esse aparelho não tem essa função');
        if (c.noAr && m.confirmado !== true && MUDA_AR.has(op) && !((op === 'vivo' || op === 'auto') && !m.on)) return diz({ ok: false, noAr: true, msg: `o ${c.nome} está com a trava No ar. Atualize o app para confirmar a troca.` });
        if (['vivo', 'auto', 'procAmp', 'procAmpLut'].includes(op) || (op === 'vivoEnviar' && c.tipo === 'colorbox')) { txt = await OPS[op](m, c); avisa(); return diz({ ok: true, msg: txt }); } if (TROCA_COR.has(op)) paraVivo(c); // escolha da pessoa vale mais que a cor ao vivo
        txt = await naFila(c, async () => { c.ocupado = ['aplicar', 'procAmpZero', 'procAmpEnviar', 'vivoEnviar'].includes(op) ? 'Gravando LUT' : 'Aplicando'; avisa(); try { return await OPS[op](m, c); } finally { c.ocupado = ''; await le(c, true).catch(() => {}); } });
      }
      avisa(); diz({ ok: true, msg: txt || '' });
    } catch (e) { avisa(); diz({ ok: false, msg: e.message, ...(e.cheio ? { cheio: true } : {}) }); }
  }
  return { msg, entrou(ws) { ws.send(foto()); ronda().catch(() => {}); } };
};
