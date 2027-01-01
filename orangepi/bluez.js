// Bluetooth da placa (BlueZ, pelo D-Bus). Só repassa: procura, conecta, lê e grava quando o Mac manda.
const { EventEmitter } = require('events'), fs = require('fs'), dbus = require('dbus-next'), { Message, Variant } = dbus;
const SERVICO = '291d567a-6d75-11e6-8b77-86f30ca893d3', B = 'org.bluez', OM = 'org.freedesktop.DBus.ObjectManager', PROPS = 'org.freedesktop.DBus.Properties', AGENTE = '/vmslink/agente';
const espera = (ms) => new Promise((r) => setTimeout(r, ms)), solto = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, v instanceof Variant ? v.value : v]));
const FALHAS = [
  [/AuthenticationFailed|AuthenticationRejected/, 'a câmera não aceitou a conexão. Confira os 6 números e tente de novo. Se continuar, esqueça esta placa no menu de Bluetooth da câmera.'],
  [/AuthenticationCanceled|AuthenticationTimeout/, 'o código não foi digitado a tempo. Tente de novo.'],
  [/UnknownObject|DoesNotExist/, 'a câmera sumiu da lista. Procure de novo.'], [/NotReady/, 'o Bluetooth da placa está desligado.'],
  [/le-connection-abort|ConnectionAttemptFailed|br-connection|Timeout/i, 'a câmera não respondeu. Confira se ela está ligada, perto e sem outro aparelho conectado.'],
];
const traduz = (e) => { const t = `${e.type || ''} ${e.text || e.message || ''}`, f = FALHAS.find(([r]) => r.test(t)); return new Error(f ? f[1] : t.trim()); };

// Eventos: visto(mac, nome, éCâmera) · valor(mac, característica, Buffer) · caiu(mac) · codigo(mac, nome) · codigoFim()
class Bluez extends EventEmitter {
  constructor() { super(); this.objs = new Map(); this.ouvindo = new Set(); this.codigo = null; this.procurando = false; this.minhas = new Set(); }
  async chama(path, iface, member, signature = '', body = [], destination = B) {
    try { return (await this.bus.call(new Message({ destination, path, interface: iface, member, signature, body }))).body[0]; } catch (e) { throw traduz(e); }
  }
  async abre() {
    if (this.bus) return;
    const bus = dbus.systemBus(); await new Promise((ok, no) => { bus.once('connect', ok); bus.once('error', no); });
    this.bus = bus; bus.on('error', (e) => { console.error('[BT] D-Bus:', e.message); process.exit(1); }); // o systemd abre de novo
    bus.on('message', (m) => this.sinal(m)); bus.addMethodHandler((m) => this.agente(m));
    await this.chama('/org/freedesktop/DBus', 'org.freedesktop.DBus', 'AddMatch', 's', [`type='signal',sender='${B}'`], 'org.freedesktop.DBus');
  }
  // Lê tudo de novo a cada procura ou conexão: assim um adaptador USB ligado depois também entra.
  async carrega() {
    await this.abre();
    let l; try { l = await this.chama('/', OM, 'GetManagedObjects'); } catch (e) { throw new Error('o Bluetooth da placa não está respondendo (' + e.message + ')'); }
    this.objs = new Map(Object.entries(l).map(([p, i]) => [p, Object.fromEntries(Object.entries(i).map(([n, v]) => [n, solto(v)]))]));
    const ads = [...this.objs].filter(([, i]) => i[`${B}.Adapter1`]).map(([p]) => p);
    if (!ads.length) throw new Error('a placa não encontrou o Bluetooth dela. Desligue e ligue a placa; se continuar, salve o diagnóstico.');
    const usb = (p) => { try { return /\/usb\d/.test(fs.realpathSync('/sys/class/bluetooth/' + p.split('/').pop())); } catch { return false; } };
    this.ad = ads.find(usb) || ads[0];
    if (!this.objs.get(this.ad)[`${B}.Adapter1`].Powered) await this.chama(this.ad, PROPS, 'Set', 'ssv', [`${B}.Adapter1`, 'Powered', new Variant('b', true)]);
    try { await this.chama('/org/bluez', `${B}.AgentManager1`, 'RegisterAgent', 'os', [AGENTE, 'KeyboardOnly']); } catch (e) { if (!/AlreadyExists/.test(e.message)) throw e; }
    await this.chama('/org/bluez', `${B}.AgentManager1`, 'RequestDefaultAgent', 'o', [AGENTE]);
  }
  aparelho(mac) { for (const [p, i] of this.objs) { const d = i[`${B}.Device1`]; if (d && d.Address === mac && p.startsWith(this.ad + '/')) return [p, d]; } return []; }
  carac(mac, uuid) { const [p] = this.aparelho(mac); if (p) for (const [q, i] of this.objs) if (q.startsWith(p + '/') && i[`${B}.GattCharacteristic1`]?.UUID === uuid) return q; throw new Error('a câmera não tem este recurso'); }
  temServico(mac, uuid) { const [p] = this.aparelho(mac); for (const [q, i] of this.objs) if (p && q.startsWith(p + '/') && i[`${B}.GattService1`]?.UUID === uuid) return true; throw new Error('este aparelho não é uma câmera Blackmagic'); }
  // Duas câmeras do mesmo modelo saem de fábrica com o mesmo nome: o final do endereço separa uma da outra
  nome(d) { const n = d.Name || d.Address; return [...this.objs.values()].some((i) => { const o = i[`${B}.Device1`]; return o && o.Name === d.Name && o.Address !== d.Address; }) ? `${n} ${d.Address.slice(-5).replace(':', '')}` : n; }
  mostra(p) {
    const d = this.objs.get(p)?.[`${B}.Device1`]; if (!this.procurando || !d || !p.startsWith(this.ad + '/') || (d.RSSI == null && !d.Connected && !d.Paired)) return; // sem sinal: lembrança antiga. Câmera já usada aparece sempre
    const cam = d.Paired || (d.UUIDs || []).includes(SERVICO); if (cam || d.Name) this.emit('visto', d.Address, this.nome(d), !!cam);
  }
  sinal(m) {
    if (m.type !== dbus.MessageType.SIGNAL) return; const [a, b] = m.body || [];
    if (m.interface === OM && m.member === 'InterfacesAdded') { this.objs.set(a, { ...this.objs.get(a), ...Object.fromEntries(Object.entries(b).map(([n, v]) => [n, solto(v)])) }); this.mostra(a); }
    if (m.interface === OM && m.member === 'InterfacesRemoved') { const o = this.objs.get(a); if (o) { for (const n of b) delete o[n]; if (!Object.keys(o).length) this.objs.delete(a); } }
    if (m.interface !== PROPS || m.member !== 'PropertiesChanged' || !this.objs.has(m.path)) return;
    const o = this.objs.get(m.path), novo = solto(b); o[a] = { ...o[a], ...novo }; for (const k of m.body[2] || []) delete o[a][k];
    if (a === `${B}.GattCharacteristic1` && novo.Value && this.ouvindo.has(m.path)) { const d = this.objs.get(m.path.split('/').slice(0, 5).join('/'))?.[`${B}.Device1`]; if (d) this.emit('valor', d.Address, o[a].UUID, Buffer.from(novo.Value)); }
    if (a !== `${B}.Device1`) return;
    if (novo.Connected === false && this.minhas.delete(o[a].Address)) { for (const q of this.ouvindo) if (q.startsWith(m.path + '/')) this.ouvindo.delete(q); this.emit('caiu', o[a].Address); }
    this.mostra(m.path);
  }
  // A câmera mostra 6 números na tela; quem digita é a pessoa, no Mac.
  agente(m) {
    if (m.path !== AGENTE || m.interface !== `${B}.Agent1`) return false;
    const ok = (s = '', b = []) => this.bus.send(Message.newMethodReturn(m, s, b)), nao = () => this.bus.send(Message.newError(m, `${B}.Error.Rejected`, 'recusado'));
    const mac = this.objs.get(m.body[0])?.[`${B}.Device1`]?.Address;
    if (m.member === 'RequestPasskey' || m.member === 'RequestPinCode') {
      if (!mac || mac !== this.pareando) { nao(); return true; } // só a câmera que o Mac mandou conectar
      this.codigo = (v) => { this.codigo = null; this.emit('codigoFim'); if (!/^\d{1,6}$/.test(v || '')) nao(); else if (m.member === 'RequestPasskey') ok('u', [+v]); else ok('s', [v]); };
      this.emit('codigo', mac, this.objs.get(m.body[0])[`${B}.Device1`].Name || mac);
    } else if (m.member === 'Cancel' || m.member === 'Release') { this.codigo = null; this.emit('codigoFim'); ok(); }
    else nao();
    return true;
  }
  async procura() {
    await this.carrega();
    await this.chama(this.ad, `${B}.Adapter1`, 'SetDiscoveryFilter', 'a{sv}', [{ Transport: new Variant('s', 'le') }]);
    this.procurando = true; try { await this.chama(this.ad, `${B}.Adapter1`, 'StartDiscovery'); } catch (e) { if (!/InProgress/.test(e.message)) { this.procurando = false; throw e; } }
    for (const p of this.objs.keys()) this.mostra(p);
  }
  async para() { if (!this.procurando) return; this.procurando = false; await this.chama(this.ad, `${B}.Adapter1`, 'StopDiscovery').catch(() => {}); }
  async conecta(mac) {
    await this.para(); await this.carrega(); const [p, d] = this.aparelho(mac); if (!p) throw new Error('a câmera sumiu da lista. Procure de novo.');
    if (this.pareando) throw new Error('já existe uma conexão em andamento');
    this.minhas.add(mac); this.pareando = mac;
    const t = setTimeout(() => this.chama(p, `${B}.Device1`, d.Paired ? 'Disconnect' : 'CancelPairing').catch(() => {}), 90000);
    try {
      if (!d.Paired) await this.chama(p, `${B}.Device1`, 'Pair');
      if (!this.objs.get(p)?.[`${B}.Device1`]?.Connected) await this.chama(p, `${B}.Device1`, 'Connect');
      for (let i = 0; i < 100 && !this.objs.get(p)?.[`${B}.Device1`]?.ServicesResolved; i++) { if (!this.minhas.has(mac)) throw new Error('a câmera desligou a conexão. Tente de novo.'); await espera(200); }
      if (!this.objs.get(p)?.[`${B}.Device1`]?.ServicesResolved) throw new Error('a câmera conectou, mas não respondeu. Tente de novo.');
    } catch (e) { this.minhas.delete(mac); this.chama(p, `${B}.Device1`, 'Disconnect').catch(() => {}); throw e; } finally { clearTimeout(t); this.pareando = null; }
  }
  async solta(mac) { const [p] = this.aparelho(mac); if (p) await this.chama(p, `${B}.Device1`, 'Disconnect').catch(() => {}); }
  async esquece(mac) { await this.carrega(); const [p] = this.aparelho(mac); if (p) await this.chama(this.ad, `${B}.Adapter1`, 'RemoveDevice', 'o', [p]); }
  async conhecidas() { await this.carrega(); return [...this.objs.values()].map((i) => i[`${B}.Device1`]).filter((d) => d?.Paired).map((d) => ({ id: d.Address, name: this.nome(d) })); }
  async le(mac, c) { return Buffer.from(await this.chama(this.carac(mac, c), `${B}.GattCharacteristic1`, 'ReadValue', 'a{sv}', [{}])); }
  async grava(mac, c, buf, resposta) { await this.chama(this.carac(mac, c), `${B}.GattCharacteristic1`, 'WriteValue', 'aya{sv}', [buf, { type: new Variant('s', resposta ? 'request' : 'command') }]); }
  async ouve(mac, c) { const p = this.carac(mac, c); this.ouvindo.add(p); try { await this.chama(p, `${B}.GattCharacteristic1`, 'StartNotify'); } catch (e) { this.ouvindo.delete(p); throw e; } }
  // O Mac saiu: a placa não segura nada sozinha.
  async larga() {
    if (!this.bus) return; this.codigo?.(''); await this.para();
    if (this.pareando) { const [p] = this.aparelho(this.pareando); if (p) await this.chama(p, `${B}.Device1`, 'CancelPairing').catch(() => {}); }
    for (const mac of [...this.minhas]) await this.solta(mac);
  }
}
module.exports = { Bluez, SERVICO };
