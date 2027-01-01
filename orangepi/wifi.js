// Wi-Fi da placa, pelo NetworkManager. A placa fica presa na câmera, longe da pessoa:
// ela volta sozinha para o Wi-Fi que a tela escolheu, sem desistir. Fora ele, não entra em rede nenhuma.
const { execFile } = require('child_process');
const nm = (a, t = 45000) => new Promise((ok, no) => execFile('nmcli', a, { timeout: t, env: { ...process.env, LC_ALL: 'C' } }, (e, o, err) => (e ? no(new Error(String(err || o || (e.code === 'ENOENT' ? 'nmcli não instalado' : 'tempo esgotado')).trim())) : ok(o))));
const campos = (t, n) => t.split('\n').filter(Boolean).map((l) => { const c = ['']; for (let i = 0; i < l.length; i++) if (l[i] === '\\') c[c.length - 1] += l[++i] ?? ''; else if (l[i] === ':' && c.length < n) c.push(''); else c[c.length - 1] += l[i]; return c; });
const FALHAS = [
  [/Secrets were required|psk.*invalid|property is invalid/i, 'a senha não foi aceita. Confira e tente de novo.'], [/No network with SSID/i, 'a placa não está mais vendo essa rede.'],
  [/No Wi-Fi device/i, 'a placa não encontrou o Wi-Fi dela. Desligue e ligue a placa; se continuar, salve o diagnóstico.'], [/IP configuration could not|Timeout|tempo esgotado/i, 'a rede não respondeu a tempo. Chegue mais perto do roteador e tente de novo.'],
];
const traduz = (e) => { const f = FALHAS.find(([r]) => r.test(e.message)); return new Error(f ? f[1] : e.message.replace(/^Error: /, '')); };
const MS = +process.env.VMSLINK_SEGUNDO || 1000, aparelho = async () => campos(await nm(['-t', '-f', 'DEVICE,TYPE,STATE,CONNECTION', 'device', 'status']), 4).find((c) => c[1] === 'wifi');
const salvas = async () => campos(await nm(['-t', '-f', 'UUID,TYPE,NAME', 'connection', 'show']), 3).filter((c) => c[1] === '802-11-wireless').map(([uuid, , nome]) => ({ uuid, nome }));

// A pessoa tira a placa da tomada sem avisar: o que ela escolheu vai para o cartão na hora, sem esperar o Linux
const guarda = () => new Promise((ok) => execFile('sync', { timeout: 20000 }, () => ok()));
let saiu = false, ocupado = 0; const vez = async (f) => { ocupado++; try { return await f(); } finally { ocupado--; } };

module.exports = {
  guarda,
  // Rede de segurança: o NetworkManager para de tentar quando acha que a senha está errada (acontece com sinal fraco).
  // Fora do Wi-Fi e com uma rede salva por perto, tenta de novo, cada vez com mais intervalo. Com a tela aberta, não mexe.
  mantem(temTela) {
    let falta = 30; const volta = async () => {
      let ok = true;
      try {
        if (!saiu && !ocupado && !temTela()) {
          const w = await aparelho(); if (w && w[2] === 'disconnected' && (await salvas()).length) { ok = false; for (const r of await this.lista()) if (r.salva && !ocupado && !temTela()) { await nm(['--wait', '40', 'connection', 'up', 'uuid', (await salvas()).find((x) => x.nome === r.ssid).uuid]); ok = true; console.log('[Wi-Fi] voltou para a rede salva'); break; } }
        }
      } catch (e) { console.error('[Wi-Fi] ainda não voltou:', e.message); }
      falta = ok ? 30 : Math.min(falta * 1.5, 180); setTimeout(volta, falta * MS).unref();
    }; setTimeout(volta, falta * MS).unref();
  },
  async estado() {
    const w = await aparelho();
    if (!w) return { tem: false }; if (w[2] !== 'connected') return { tem: true, rede: '', entrando: /^connecting/.test(w[2]) ? w[3] : '' };
    const ip = campos(await nm(['-t', '-f', 'IP4.ADDRESS', 'device', 'show', w[0]]), 2)[0]?.[1] || '';
    const s = campos(await nm(['-t', '-f', 'IN-USE,SIGNAL,FREQ', 'device', 'wifi', 'list', '--rescan', 'no']).catch(() => ''), 3).find((c) => c[0] === '*');
    return { tem: true, rede: w[3], ip: ip.split('/')[0], ...(s ? { sinal: +s[1], banda: parseInt(s[2]) > 4000 ? '5 GHz' : '2,4 GHz' } : {}) };
  },
  async lista() {
    try {
      const [l, s] = [campos(await nm(['-t', '-f', 'IN-USE,SIGNAL,SECURITY,SSID', 'device', 'wifi', 'list', '--rescan', 'yes']), 4), await salvas()], m = new Map();
      for (const [uso, sinal, seg, ssid] of l) { if (!ssid) continue; const a = m.get(ssid); if (!a || uso === '*' || (!a.uso && +sinal > a.sinal)) m.set(ssid, { ssid, sinal: +sinal, uso: uso === '*', senha: !!seg && seg !== '--', corp: /802\.1X/.test(seg), salva: s.some((x) => x.nome === ssid) }); }
      return [...m.values()].sort((a, b) => b.uso - a.uso || b.sinal - a.sinal);
    } catch (e) { throw traduz(e); }
  },
  conecta: (ssid, senha) => vez(async () => {
    ssid = String(ssid || ''); if (!ssid) throw new Error('escolha uma rede'); const antes = (await salvas()).filter((x) => x.nome === ssid);
    try {
      if (senha) for (const x of antes) await nm(['connection', 'delete', 'uuid', x.uuid]);
      if (antes.length && !senha) await nm(['--wait', '40', 'connection', 'up', 'uuid', antes[0].uuid]);
      else await nm(['--wait', '40', 'device', 'wifi', 'connect', ssid, ...(senha ? ['password', String(senha)] : [])]);
    } catch (e) { if (senha || !antes.length) for (const x of await salvas().catch(() => [])) if (x.nome === ssid) await nm(['connection', 'delete', 'uuid', x.uuid]).catch(() => {}); throw traduz(e); } // senha errada não fica guardada
    for (const x of await salvas()) if (x.nome === ssid) await nm(['connection', 'modify', 'uuid', x.uuid, 'connection.autoconnect', 'yes', 'connection.autoconnect-retries', '0']);
    saiu = false; await guarda(); return module.exports.estado();
  }),
  async desliga() { saiu = true; const w = await aparelho(); if (w) await nm(['device', 'disconnect', w[0]]); },
  async esquece(ssid) { for (const x of await salvas()) if (x.nome === ssid) await nm(['connection', 'delete', 'uuid', x.uuid]); await guarda(); },
};
