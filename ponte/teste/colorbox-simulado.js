// ColorBox de mentira, com os mesmos caminhos e nomes da API publicada pela AJA (openapi.yaml do colorbox-demos).
const http = require('http'), { WebSocketServer } = require('ws');
module.exports = function colorbox({ porta = 0, senha = '', portaVivo = 0 } = {}) {
  const e = { modo: 'ORION', routing: { mode: 'Input', previewTap: 'OUTPUT', pipelineBypassButton: false, pipelineBypassUser: false }, stages: { lut1d_1: { enabled: true, dynamic: false, libraryEntry: 2 }, lut3d_1: { enabled: false, dynamic: false, libraryEntry: 0 }, m3x3_2: { enabled: false, dynamic: false, libraryEntry: 0, procAmp: { gain: 1, black: 0, hue: 0, sat: 1, unitsBlack: 'IRE' } } }, puts: [], luts: Array.from({ length: 16 }, () => ({})), presets: Array.from({ length: 10 }, () => ({})), controle: {}, enviados: [], vivos: [] };
  // LUT dinâmica: só entra se o estágio já estiver ligado como dinâmico
  const wss = portaVivo ? new WebSocketServer({ port: portaVivo, host: '127.0.0.1' }) : null; wss?.on('connection', (w) => w.on('message', (d) => { if (e.stages.lut3d_1.dynamic && e.stages.lut3d_1.enabled) e.vivos.push(d); }));
  e.luts[0] = { userName: '', fileName: 'Rec709.cube' }; e.presets[1] = { userName: 'Palco', fileName: 'p2' };
  const srv = http.createServer((q, r) => {
    const p = []; q.on('data', (d) => p.push(d)); q.on('end', () => {
      const b = Buffer.concat(p), sai = (o) => { r.writeHead(200, { 'Content-Type': 'application/json' }); r.end(JSON.stringify(o)); }, nada = (c) => { r.writeHead(c, c === 401 ? { 'WWW-Authenticate': 'Basic realm="ColorBox"' } : {}); r.end(); };
      if (senha && q.headers.authorization !== 'Basic ' + Buffer.from('admin:' + senha).toString('base64')) return nada(401);
      const put = q.method === 'PUT', j = put ? JSON.parse(b) : null;
      switch (q.url) {
        case '/v2/status': return sai({ systemAppSwVersion: '3.0.0', hardwareName: 'ColorBox' });
        case '/v2/system/config': if (put) e.modo = j.transformMode || e.modo; return sai({ hostName: 'ColorBox-Palco', transformMode: e.modo });
        case '/v2/routing': if (put) Object.assign(e.routing, j); return sai(e.routing);
        case '/v2/pipelineStages': if (put) { e.puts.push(j); for (const [k, v] of Object.entries(j)) { const { procAmp, ...x } = v; Object.assign(e.stages[k], x); if (procAmp) Object.assign(e.stages[k].procAmp, procAmp); } } return sai(e.stages);
        case '/v2/3dLutLibrary': return sai(e.luts); case '/v2/systemPresetLibrary': return sai(e.presets);
        case '/v2/libraryControl': if (put) e.controle = { ...j, errorMsg: '' }; return sai(e.controle);
        case '/v2/upload': { const s = b.toString('latin1'), c = (k) => new RegExp(`name="${k}"\\r\\n\\r\\n([^\\r]*)`).exec(s)?.[1], f = /filename="([^"]+)"\r\n[^]*?\r\n\r\n([^]*?)\r\n--/.exec(s); if (!f || c('kind') !== 'lut_3d') return nada(400); e.luts[+c('entry') - 1] = { userName: '', fileName: f[1] }; e.enviados.push({ entrada: +c('entry'), nome: f[1], texto: f[2] }); r.writeHead(200, { 'Content-Type': 'text/plain' }); return r.end('ok'); }
      } nada(404);
    });
  });
  return new Promise((ok) => srv.listen(porta, '127.0.0.1', () => ok({ e, porta: srv.address().port, fechar: () => { wss?.clients.forEach((w) => w.terminate()); wss?.close(); srv.closeAllConnections(); srv.close(); } })));
};
if (require.main === module) module.exports({ porta: +process.argv[2] || 9950 }).then((c) => console.log(`ColorBox simulado em 127.0.0.1:${c.porta}`));
