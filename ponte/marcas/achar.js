// Procura na rede local os aparelhos que o VMSLink controla, para ninguém precisar digitar IP.
// App → ponte:  achar {forca?}      Ponte → app:  achados {rodando, em, lista: [{id, grupo, marca, marcas?, host, nome, senha?, fora?}]}
// Candidatos: todos os endereços da rede desta ponte, mais quem responde a mDNS, SSDP e à busca da Sony, mais a tabela ARP do computador.
// Cada candidato só recebe perguntas de leitura. Nada aqui pareia, abre sessão de controle nem muda ajuste.
const net = require('net'), os = require('os'), fs = require('fs'), http = require('http'), dgram = require('dgram'), { execFile } = require('child_process'), { WebSocket } = require('ws');
const espera = (ms) => new Promise((r) => setTimeout(r, ms)), num = (ip) => ip.split('.').reduce((a, x) => a * 256 + +x, 0), ipDe = (n) => [24, 16, 8, 0].map((s) => (n / 2 ** s) & 255).join('.');
const limpo = (s) => String(s || '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 60), VERSAO = Buffer.from([0x81, 0x09, 0x00, 0x02, 0xff]);
const PRESA = process.env.VMSLINK_REDES !== undefined; // testes: a busca só enxerga as faixas dadas (vazio = nenhuma)
const PRAZO = 900, JUNTOS = 160;

// faixas em volta desta ponte: até 1022 endereços inteira; maior que isso, só os 254 mais próximos. 169.254 é grande demais: ali vale quem se anuncia.
function redes(extras = []) {
  if (PRESA) return process.env.VMSLINK_REDES.split(',').filter(Boolean).map((r) => { const [ip, b] = r.split('/'); return { ip, ini: num(ip), fim: num(ip) + 2 ** (32 - b) - 1 }; }); // testes
  const l = [], poe = (ip, bits) => { if (!net.isIPv4(ip) || !/^(10|192\.168|172\.(1[6-9]|2\d|3[01])|169\.254)\./.test(ip) || bits > 30 || l.some((r) => r.ip === ip)) return; const b = ip.startsWith('169.254.') ? 16 : bits < 22 ? 24 : bits, t = 2 ** (32 - b), ini = Math.floor(num(ip) / t) * t; l.push({ ip, ini, fim: ini + t - 1, soAnuncio: b === 16 }); };
  try { for (const n of Object.values(os.networkInterfaces()).flat()) if (n && n.family === 'IPv4' && !n.internal) poe(n.address, 32 - Math.round(Math.log2(2 ** 32 - num(n.netmask)))); } catch {} // o Android pode negar a lista
  for (const ip of extras) poe(ip, 24); return l;
}
// endereço usado para sair da rede (não manda nada): serve quando o sistema não mostra as placas de rede
const meuIp = () => new Promise((ok) => { const s = dgram.createSocket('udp4'), fim = (v) => { try { s.close(); } catch {} ok(v); }; s.on('error', () => fim('')); try { s.connect(9, '192.0.2.1', () => { try { fim(s.address().address); } catch { fim(''); } }); } catch { fim(''); } });
const arp = () => new Promise((ok) => { const le = (t) => ok([...new Set(String(t).split('\n').filter((l) => !/incomplete|00[:-]00[:-]00[:-]00[:-]00[:-]00/.test(l)).flatMap((l) => l.match(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g)?.slice(0, 1) || []))]); try { return le(fs.readFileSync('/proc/net/arp', 'utf8')); } catch {} try { execFile('arp', process.platform === 'win32' ? ['-a'] : ['-an'], { timeout: 3000 }, (e, t) => le(t || '')); } catch { ok([]); } });

const abre = (ip, porta) => new Promise((ok) => { const s = net.connect({ host: ip, port: porta }), fim = (v) => { clearTimeout(t); s.destroy(); ok(v); }, t = setTimeout(() => fim(false), PRAZO); s.on('connect', () => fim(true)); s.on('error', () => fim(false)); });
const pega = (ip, porta, caminho) => new Promise((ok) => {
  const q = http.get({ host: ip, port: porta, path: caminho, agent: false }, (r) => { const p = []; let n = 0; const fim = () => { clearTimeout(t); const texto = Buffer.concat(p).toString('utf8'); let json = null; try { json = JSON.parse(texto); } catch {} ok({ status: r.statusCode, ok: r.statusCode === 200, headers: r.headers, texto, json: json && typeof json === 'object' ? json : null }); }; r.on('data', (d) => { p.push(d); if ((n += d.length) > 2e5) { r.destroy(); fim(); } }); r.on('end', fim); r.on('error', () => ok(null)); });
  const t = setTimeout(() => q.destroy(new Error('prazo')), 2500); q.on('error', () => { clearTimeout(t); ok(null); });
});

// Quem é este aparelho? Uma pergunta por vez, porque o servidor de várias câmeras é fraco.
async function pelaWeb(ip, porta, pista) {
  const host = porta === 80 ? ip : `${ip}:${porta}`, achou = (grupo, marca, nome, x = {}) => ({ grupo, marca, host, nome: limpo(nome), ...x });
  const base = await pega(ip, porta, '/vmslink-procura'); if (!base) return null; pista(`${base.headers['www-authenticate'] || ''} ${base.headers.server || ''}`);
  // 401 só diz alguma coisa quando o aparelho não pede senha para tudo
  const senha = (r) => r?.status === 401 && base.status !== 401; let r;
  r = await pega(ip, porta, '/control/api/v1/video/iso'); if (r?.ok && r.json && 'iso' in r.json) { const p = (await pega(ip, porta, '/control/api/v1/system/product'))?.json; return achou('camera', 'blackmagic', p?.deviceName || p?.productName || 'Blackmagic'); }
  r = await pega(ip, porta, '/ccapi/'); if ((r?.ok && r.json && Object.keys(r.json).some((k) => /^ver\d+$/.test(k))) || /CameraControlApi/i.test(r?.headers['www-authenticate'] || '')) return achou('camera', 'canon', 'Canon EOS', r.status === 401 ? { senha: true } : {});
  if (porta !== 80) return null;
  r = await pega(ip, porta, '/v2/system/config'); if (r?.ok && r.json && 'transformMode' in r.json) return achou('cor', 'colorbox', r.json.hostName || 'ColorBox');
  const inicio = await pega(ip, porta, '/'), titulo = /<title[^>]*>([^<]*)/i.exec(inicio?.texto || '')?.[1] || ''; pista(titulo);
  if (/color\s?box/i.test(`${titulo} ${base.headers['www-authenticate'] || ''}`)) return achou('cor', 'colorbox', 'ColorBox', { senha: true });
  r = await pega(ip, porta, '/-wvhttp-01-/info.cgi'); if (r && (r.headers['livescope-status'] !== undefined || (r.ok && /^s\.hardware\s*:?=/m.test(r.texto)) || senha(r))) { const m = /^s\.hardware\s*:?=\s*(.+)$/m.exec(r.texto)?.[1] || '', ptz = /^c\.1\.pan\s*:?=/m.test(r.texto) || /CR-/i.test(m); return achou(ptz ? 'ptz' : 'camera', 'canonxc', m ? 'Canon ' + m.replace(/^canon\s*/i, '') : 'Canon XC', r.status === 401 ? { senha: true } : {}); }
  r = await pega(ip, porta, '/cgi-bin/aw_cam?cmd=QID&res=1'); { const m = /^OID:([\w-]+)/i.exec(r?.texto?.trim() || '')?.[1]; if (r?.ok && m) return achou(/^AW-/i.test(m) ? 'ptz' : 'camera', 'panasonic', 'Panasonic ' + m); }
  r = await pega(ip, porta, '/info'); if (r?.ok && r.json?.model && (r.json.sw || r.json.sn)) return achou('camera', 'zcam', 'Z CAM ' + r.json.model);
  r = await pega(ip, porta, '/cam.cgi?mode=getstate'); if (r?.ok && /<camrply>/.test(r.texto)) return achou('camera', 'lumix', 'Lumix');
  return null;
}
const red = (ip) => new Promise((ok) => { // RCP2: só vale se responder no protocolo da RED
  const w = new WebSocket(`ws://${ip}:9998`, { handshakeTimeout: 2000 }), fim = (v) => { clearTimeout(t); w.terminate(); ok(v); }, t = setTimeout(() => fim(null), 3500);
  w.on('open', () => w.send(JSON.stringify({ type: 'rcp_config', strings_decoded: 1, json_minified: 1, include_cacheable_flags: 0, encoding_type: 'utf-8', client: { name: 'VMSLink', version: '1.0' } })));
  w.on('message', (d) => { if (/"type"\s*:\s*"rcp_/.test(String(d))) fim({ grupo: 'camera', marca: 'red', host: ip, nome: 'RED' }); }); w.on('error', () => fim(null)); w.on('close', () => fim(null));
});
const viscaTcp = (ip) => new Promise((ok) => { const s = net.connect({ host: ip, port: 5678 }), fim = (v) => { clearTimeout(t); s.destroy(); ok(v); }, t = setTimeout(() => fim(null), 1800); s.on('connect', () => s.write(VERSAO)); s.on('data', (d) => { if (d[0] === 0x90 && d[d.length - 1] === 0xff) fim({ grupo: 'ptz', marca: 'visca', host: ip, nome: 'PTZ' }); }); s.on('error', () => fim(null)); });

const smartview = (ip) => new Promise((ok) => { let t = ''; const s = net.connect({ host: ip, port: 9992 }), fim = (v) => { clearTimeout(p); s.destroy(); ok(v); }, p = setTimeout(() => fim(null), 2500); s.setEncoding('utf8'); s.on('data', (d) => { t += d; const b = /SMARTVIEW DEVICE:\r?\n([^]*?)\r?\n\r?\n/.exec(t)?.[1]; if (b) fim({ grupo: 'cor', marca: 'smartview', host: ip, nome: limpo(/^Name:(.*)$/m.exec(b)?.[1]) || limpo(/^Model:(.*)$/m.exec(b)?.[1]) || 'SmartView' }); else if (t.length > 1e5) fim(null); }); s.on('error', () => fim(null)); s.on('close', () => fim(null)); });

// Perguntas para a rede toda. As respostas vêm direto para a porta que perguntou, então não atrapalha o Bonjour do computador.
function anuncios(rs, ouve) {
  const socks = [], abreUdp = (ip, porta, rx, manda) => { const s = dgram.createSocket({ type: 'udp4', reuseAddr: false }); let ja = false; s.on('message', rx); s.on('error', () => { if (!ja && porta) { ja = true; abreUdp(ip, 0, rx, manda); } }); s.bind(porta, ip, () => { ja = true; manda(s); setTimeout(() => { try { manda(s); } catch {} }, 700); }); socks.push(s); };
  const nada = () => {}, pergunta = (nome) => Buffer.concat([Buffer.from([0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0]), ...nome.split('.').map((x) => Buffer.concat([Buffer.from([x.length]), Buffer.from(x)])), Buffer.from([0, 0, 12, 0x80, 1])]);
  const servicos = ['_services._dns-sd._udp.local', '_blackmagic._tcp.local', '_switcher_ctrl._udp.local', '_http._tcp.local'].map(pergunta);
  const busca = Buffer.from('M-SEARCH * HTTP/1.1\r\nHOST: 239.255.255.250:1900\r\nMAN: "ssdp:discover"\r\nMX: 1\r\nST: ssdp:all\r\n\r\n');
  for (const r of rs) {
    abreUdp(r.ip, 0, (b, de) => { if (b.length > 12 && b.readUInt16BE(6)) ouve.mdns(de.address, b); }, (s) => { try { s.setMulticastInterface(r.ip); } catch {} for (const q of servicos) s.send(q, 5353, '224.0.0.251', nada); });
    abreUdp(r.ip, 0, (b, de) => ouve.ssdp(de.address, b.toString('latin1')), (s) => { try { s.setMulticastInterface(r.ip); } catch {} s.send(busca, 1900, '239.255.255.250', nada); });
  }
  if (rs.length) abreUdp('0.0.0.0', 52380, (b, de) => { const c = {}; for (const p of b.toString('latin1').split(/[\x02\x03\xff]/)) { const m = /^(\w+):(.*)$/.exec(p); if (m) c[m[1]] = m[2]; } if (c.MAC && c.IPADR) ouve.sony(c.IPADR.split('.').map(Number).join('.'), c); }, (s) => { s.setBroadcast(true); const q = Buffer.from('\x02ENQ:network\xff\x03', 'latin1'); for (const a of new Set([...(PRESA ? [] : ['255.255.255.255']), ...rs.map((r) => ipDe(r.fim))])) s.send(q, 52380, a, nada); });
  return () => { for (const s of socks) try { s.close(); } catch {} };
}
// textos do mDNS vêm com o tamanho na frente (nome do aparelho, "name=…")
function textos(b) { const l = []; for (let i = 12; i < b.length; i++) { const n = b[i]; if (n < 4 || n > 63 || i + n >= b.length) continue; const s = b.subarray(i + 1, i + 1 + n).toString('utf8'); if (!/[\x00-\x1f\x7f\ufffd]/.test(s)) { l.push(s); i += n; } } return l; }

module.exports = function gerente({ clientes, hostOk, conectadas = () => [], atem = () => null }) {
  let lista = [], rodando = false, em = 0, avisoT = 0; const foto = () => JSON.stringify({ type: 'achados', rodando, em, lista });
  const avisa = (ja) => { if (avisoT && !ja) return; clearTimeout(avisoT); const manda = () => { avisoT = 0; const s = foto(); for (const w of clientes()) if (w.readyState === 1) w.send(s); }; if (ja) manda(); else avisoT = setTimeout(manda, 200); };
  const ordem = ['cor', 'camera', 'ptz', 'atem'], poe = (novos, x) => { const id = `${x.marca}/${x.host}`, y = { id, ...x }; novos.set(id, y); const k = lista.findIndex((z) => z.id === id); if (k >= 0) lista[k] = y; else lista.push(y); lista.sort((a, b) => ordem.indexOf(a.grupo) - ordem.indexOf(b.grupo) || num(a.host.split(':')[0]) - num(b.host.split(':')[0])); avisa(); };

  async function roda(extras) {
    const rs = redes([...extras, await meuIp()]), meus = new Set([...rs.map((r) => r.ip), '127.0.0.1']), novos = new Map(), pistas = new Map(), vistos = new Set(), web = new Map(), extrasIp = new Set(), donos = new Set(), dentro = (ip) => rs.some((r) => num(ip) >= r.ini && num(ip) <= r.fim);
    const pista = (ip, t) => pistas.set(ip, `${pistas.get(ip) || ''} ${t}`.slice(-4000)), achou = (x) => { if (x && hostOk(x.host)) poe(novos, x); };
    // câmera já em uso pela ponte entra na lista sem ser incomodada
    for (const c of conectadas()) { const ip = c.host.split(':')[0]; if (net.isIPv4(ip)) { donos.add(ip); achou({ grupo: /^(visca)$/.test(c.marca) || c.ptz ? 'ptz' : 'camera', marca: c.marca, host: c.host, nome: c.nome }); } }
    { const a = atem(); if (a && net.isIPv4(a.host)) { donos.add(a.host); achou({ grupo: 'atem', marca: 'atem', host: a.host, nome: limpo(a.nome) || 'ATEM' }); } } // a ATEM em uso também não recebe perguntas
    const bom = (ip) => net.isIPv4(ip) && (!PRESA || dentro(ip)) && hostOk(ip) && !meus.has(ip) && !donos.has(ip) && !/\.255$/.test(ip) && !rs.some((r) => num(ip) === r.ini || num(ip) === r.fim), cand = (ip) => { if (bom(ip)) extrasIp.add(ip); };
    const para = anuncios(rs, {
      mdns(ip, b) { cand(ip); const t = textos(b); pista(ip, t.join(' ')); if (bom(ip) && (t.includes('_switcher_ctrl') || t.includes('class=AtemSwitcher'))) achou({ grupo: 'atem', marca: 'atem', host: ip, nome: limpo(t.find((x) => /^name=/.test(x))?.slice(5) || t.find((x) => /ATEM/i.test(x) && !/=/.test(x)) || 'ATEM') }); },
      ssdp(ip, t) { cand(ip); pista(ip, t.replace(/^(DATE|CACHE-CONTROL|EXT|HTTP).*$/gim, '')); const u = /^LOCATION:\s*http:\/\/([\d.]+)(?::(\d+))?(\/\S*)/im.exec(t); if (u && u[1] === ip) web.set(ip, [+u[2] || 80, u[3]]); },
      sony(ip, c) { if (dentro(ip) ? bom(ip) : hostOk(ip) && !donos.has(ip)) { cand(ip); achou({ grupo: 'ptz', marca: 'visca', host: ip, nome: limpo(c.NAME && !/^(ipcard|cam1?)$/i.test(c.NAME) ? c.NAME : c.MODEL && !/^ipcard$/i.test(c.MODEL) ? 'PTZ ' + c.MODEL : 'PTZ Sony'), ...(dentro(ip) ? {} : { fora: true }) }); } },
    });
    // VISCA por UDP: uma pergunta de versão para cada endereço. Qualquer resposta VISCA, até "comando recusado", já mostra que é PTZ.
    const viscas = [[1259, VERSAO], [52381, Buffer.concat([Buffer.from([1, 0x10, 0, VERSAO.length, 0, 0, 0, 0]), VERSAO])]].map(([porta, msg]) => { const s = dgram.createSocket('udp4'); s.on('error', () => {}); s.on('message', (b, de) => { const v = porta === 1259 ? b : b.subarray(8), ok = porta === 1259 ? b[0] === 0x90 && b[b.length - 1] === 0xff : b.length >= 9 && (b[0] === 1 || b[0] === 2); if (ok && bom(de.address) && !novos.has('visca/' + de.address)) achou({ grupo: 'ptz', marca: 'visca', host: de.address, nome: v[1] === 0x50 && v[2] === 0 && v[3] === 1 ? 'PTZ Sony' : 'PTZ' }); }); return { s, manda: (ip) => s.send(msg, porta, ip, () => {}) }; });
    try {
      const ficha = async (ip, porta) => {
        if (!await abre(ip, porta)) return;
        if (porta === 80 || porta === 8080) return achou(await pelaWeb(ip, porta, (t) => pista(ip, t))); if (porta === 9998) return achou(await red(ip)); if (porta === 9992) return achou(await smartview(ip)); if (porta === 5678) return achou(novos.has('visca/' + ip) ? null : await viscaTcp(ip));
        // 15740 é o controle pelo computador da Sony, da Nikon e da Canon. Perguntar qual é abriria um pareamento, então só uso o que a câmera anuncia.
        await espera(1800); if (web.has(ip)) { const d = await pega(ip, ...web.get(ip)); pista(ip, (d?.texto || '').replace(/<[^>]+>/g, ' ')); } const t = pistas.get(ip) || '', nome = /<(?:friendlyName|modelName)>([^<]+)/.exec(t)?.[1];
        if (/canon/i.test(t) || novos.has(`canon/${ip}:8080`)) return; const m = /sony|\bIL(CE|ME)-/i.test(t) ? ['sony'] : /nikon/i.test(t) ? ['nikon'] : ['sony', 'nikon']; achou({ grupo: 'camera', marca: m[0], ...(m.length > 1 ? { marcas: m } : {}), host: ip, nome: limpo(nome) || (m.length > 1 ? 'Sony ou Nikon' : m[0] === 'sony' ? 'Sony' : 'Nikon') });
      };
      const PORTAS = [80, 8080, 9998, 9992, 15740, 5678], corre = async (ips) => {
        const l = ips.filter((ip) => !vistos.has(ip) && bom(ip)); for (const ip of l) vistos.add(ip); const fila = PORTAS.flatMap((p) => l.map((ip) => [ip, p])); let i = 0;
        const udp = (async () => { for (let k = 0; k < l.length; k++) { for (const v of viscas) v.manda(l[k]); if (k % 16 === 15) await espera(15); } await espera(1200); })();
        await Promise.all([udp, ...Array.from({ length: Math.min(JUNTOS, fila.length) }, async () => { while (i < fila.length) { const [ip, p] = fila[i++]; await ficha(ip, p).catch(() => {}); } })]);
      };
      const daRede = []; for (const r of rs) if (!r.soAnuncio) for (let n = r.ini + 1; n < r.fim; n++) daRede.push(ipDe(n));
      const conhecidos = PRESA ? [] : await arp(); await Promise.all([corre([...new Set([...conhecidos, ...daRede])]), espera(2500)]); await corre([...extrasIp]);
    } finally { para(); for (const v of viscas) try { v.s.close(); } catch {} }
    // PTZ que já fala o protocolo da própria marca não aparece duas vezes
    for (const x of [...novos.values()]) if (x.marca === 'visca' && ['canonxc', 'panasonic'].some((m) => novos.has(`${m}/${x.host}`))) novos.delete(x.id);
    lista = lista.filter((x) => novos.has(x.id)); console.log(`[REDE] ${lista.length} aparelho(s) achado(s)${lista.length ? ': ' + lista.map((x) => `${x.nome} (${x.host})`).join(', ') : ''}`);
  }
  async function procura() {
    if (rodando) return; rodando = true; avisa(true);
    try { await roda([...clientes()].map((w) => String(w._socket?.localAddress || '').replace(/^::ffff:/, ''))); } catch (e) { console.error('[REDE]', e.message); } finally { rodando = false; em = Date.now(); avisa(true); }
  }
  // Só procura quando alguém toca no botão (forca). App antigo ainda pede sozinho ao abrir + Câmera: esse pedido não conta.
  return { msg(ws, m) { if (m.forca) procura(); }, entrou(ws) { ws.send(foto()); } };
};
