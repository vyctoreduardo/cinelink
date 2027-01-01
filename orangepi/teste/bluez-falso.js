// BlueZ de mentira com uma Pocket: aparece na procura, pede o código 123456, aceita comandos e responde o estado.
const dbus = require('dbus-next'), { Message, Variant } = dbus, P = require('../../protocol.js');
const B = 'org.bluez', AD = '/org/bluez/hci0', CAM = AD + '/dev_AA_BB_CC_00_11_22', MOUSE = AD + '/dev_11_22_33_44_55_66', S = CAM + '/service0010', DI = CAM + '/service0030', V = (s, v) => new Variant(s, v);
const U = P.UUID, C = { [S + '/char0011']: U.outgoing, [S + '/char0013']: U.incoming, [S + '/char0016']: U.timecode, [S + '/char0019']: U.status, [S + '/char001b']: U.deviceName, [DI + '/char0031']: '00002a24-0000-1000-8000-00805f9b34fb' };
const objs = { '/org/bluez': { [B + '.AgentManager1']: {} }, [AD]: { [B + '.Adapter1']: { Address: V('s', '00:00:00:00:00:01'), Powered: V('b', false) } } };
const bus = dbus.systemBus(), sinal = (path, iface, member, sig, body) => bus.send(Message.newSignal(path, iface, member, sig, body));
const muda = (p, i, o) => { Object.assign(objs[p][i], o); sinal(p, 'org.freedesktop.DBus.Properties', 'PropertiesChanged', 'sa{sv}as', [i, o, []]); };
const poe = (p, i) => { objs[p] = i; sinal('/', 'org.freedesktop.DBus.ObjectManager', 'InterfacesAdded', 'oa{sa{sv}}', [p, i]); };
const D = B + '.Device1', G = B + '.GattCharacteristic1'; let agente, URSA = false, est = { iso: 800, db: 0, wb: 5600, tint: 10, rec: false }, ouve = new Set(), quadro = 0;
const manda = (u8) => { const p = S + '/char0013'; if (ouve.has(p)) muda(p, G, { Value: V('ay', Buffer.from(u8)) }); };
const conecta = () => { for (const [p, u] of [[S, U.service], [DI, '0000180a-0000-1000-8000-00805f9b34fb']]) poe(p, { [B + '.GattService1']: { UUID: V('s', u) } }); for (const [p, u] of Object.entries(C)) poe(p, { [G]: { UUID: V('s', u) } }); muda(CAM, D, { Connected: V('b', true) }); setTimeout(() => muda(CAM, D, { ServicesResolved: V('b', true) }), 100); };
const cai = () => { ouve.clear(); for (const p of Object.keys(objs)) if (p.startsWith(CAM + '/')) { const n = Object.keys(objs[p]); delete objs[p]; sinal('/', 'org.freedesktop.DBus.ObjectManager', 'InterfacesRemoved', 'oas', [p, n]); } if (objs[CAM][D].Connected?.value) muda(CAM, D, { Connected: V('b', false), ServicesResolved: V('b', false) }); };
const rec = () => P.packet(10, 1, 1, [est.rec ? 2 : 0, 0, 0, 1]);
const falha = (k) => { const f = process.env.FALHAS_BT; let l; try { l = JSON.parse(require('fs').readFileSync(f)); } catch { return ''; } if (l[0]?.[0] !== k) return ''; const [, v] = l.shift(); require('fs').writeFileSync(f, JSON.stringify(l)); return v; }; // falhas pedidas pelo teste, na ordem
async function faz(m) {
  const [a, b, c] = m.body, k = m.interface.split('.').pop() + '.' + m.member; console.log('chamou', k);
  if (k === 'ObjectManager.GetManagedObjects') return ['a{oa{sa{sv}}}', [objs]];
  if (k === 'Properties.Set') { muda(m.path, a, { [b]: c }); return; }
  if (k === 'AgentManager1.RegisterAgent') { if (agente?.[0] === m.sender) throw ['AlreadyExists', 'já']; agente = [m.sender, a]; }
  if (k === 'Adapter1.StartDiscovery') { if (!objs[CAM]) poe(CAM, { [D]: { Address: V('s', 'AA:BB:CC:00:11:22'), Name: V('s', URSA ? 'URSA Broadcast G2' : 'A:TESTE01'), UUIDs: V('as', [U.service]), RSSI: V('n', -50), Paired: V('b', false), Connected: V('b', false) } }); else muda(CAM, D, { RSSI: V('n', -48) }); poe(MOUSE, { [D]: { Address: V('s', '11:22:33:44:55:66'), Name: V('s', 'Mouse'), UUIDs: V('as', []), RSSI: V('n', -70), Paired: V('b', false), Connected: V('b', false) } }); }
  if (k === 'Adapter1.RemoveDevice') { cai(); delete objs[a]; sinal('/', 'org.freedesktop.DBus.ObjectManager', 'InterfacesRemoved', 'oas', [a, [D]]); }
  if (k === 'Device1.Pair') {
    const fa = falha('Pair'); if (fa === 'aborta') throw ['Failed', 'Software caused connection abort'];
    if (fa === 'cai') { bus.call(new Message({ destination: agente[0], path: agente[1], interface: B + '.Agent1', member: 'RequestPasskey', signature: 'o', body: [m.path] })).catch(() => {}); await new Promise((r) => setTimeout(r, 400)); await bus.call(new Message({ destination: agente[0], path: agente[1], interface: B + '.Agent1', member: 'Cancel' })); throw ['AuthenticationCanceled', 'Authentication Canceled']; }
    let r; try { r = await bus.call(new Message({ destination: agente[0], path: agente[1], interface: B + '.Agent1', member: 'RequestPasskey', signature: 'o', body: [m.path] })); } catch { throw ['AuthenticationCanceled', 'Authentication Canceled']; }
    if (r.body[0] !== 123456) throw ['AuthenticationFailed', 'Authentication Failed']; muda(CAM, D, { Paired: V('b', true) }); conecta();
  }
  if (k === 'Device1.Connect') { if (falha('Connect') === 'chave') { muda(CAM, D, { Connected: V('b', true) }); setTimeout(cai, 150); } else conecta(); } if (k === 'Device1.Disconnect') cai();
  if (k === 'GattCharacteristic1.StartNotify') { ouve.add(m.path); if (m.path.endsWith('0013')) setTimeout(() => { manda(URSA ? P.packet(1, 13, 1, est.db) : P.packet(1, 14, 3, est.iso)); manda(P.packet(1, 2, 2, [est.wb, est.tint])); manda(rec()); manda(P.packet(9, 0, 2, [7400, 82, 0])); }, 30); }
  if (k === 'GattCharacteristic1.ReadValue') return ['ay', [Buffer.from(URSA ? 'URSA Broadcast G2 4.6K' : 'Pocket Cinema Camera 6K Pro')]];
  if (k === 'GattCharacteristic1.WriteValue' && m.path.endsWith('0011')) for (const x of P.parse(new Uint8Array(a))) { const n = x.category + '.' + x.param; console.log('câmera recebeu', n, x.values.join(',')); if (n === '1.13' && URSA) { est.db = x.values[0]; manda(P.packet(1, 13, 1, est.db)); } if (n === '1.14' && !URSA) { est.iso = x.values[0]; manda(P.packet(1, 14, 3, est.iso)); } if (n === '1.2') { [est.wb, est.tint] = x.values; manda(P.packet(1, 2, 2, x.values)); } if (n === '10.1') { est.rec = x.values[0] === 2; manda(rec()); } }
}
bus.addMethodHandler((m) => { if (m.interface?.startsWith('org.freedesktop.DBus.Peer')) return false; faz(m).then((r) => bus.send(Message.newMethodReturn(m, r?.[0] || '', r?.[1] || [])), (e) => bus.send(Message.newError(m, `${B}.Error.${e[0] || 'Failed'}`, String(e[1] || e.message)))); return true; });
setInterval(() => { const p = S + '/char0016'; if (ouve.has(p)) { const b = Buffer.alloc(4), h = (n) => parseInt(String(n).padStart(2, '0'), 16); b.writeUInt32LE((h(10) << 24 | h(20) << 16 | h(Math.floor(quadro / 24) % 60) << 8 | h(quadro % 24)) >>> 0); quadro += 6; muda(p, G, { Value: V('ay', b) }); } }, 250);
process.on('SIGUSR1', () => { URSA = true; }); process.on('SIGUSR2', cai); // câmera desligou
bus.requestName(B, 0).then(() => console.log('pronto'));
