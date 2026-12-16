package com.vmslink.ponte;

import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayDeque;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

// Bluetooth LE nativo do Android exposto ao VMSLink (ble-android.js faz o papel do Web Bluetooth).
// O Android só aceita uma operação GATT por vez em cada aparelho: tudo passa por uma fila.
@SuppressLint("MissingPermission")
public class BleBridge {
    static final UUID CCCD = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    private final Context ctx; private final WebView web; private final Handler ui = new Handler(Looper.getMainLooper());
    private final BluetoothAdapter adapter; private final SharedPreferences prefs;
    private final Map<String, Conn> conns = new HashMap<>();
    private ScanCallback scanCb;

    BleBridge(Context c, WebView w) {
        ctx = c; web = w; prefs = c.getSharedPreferences("ble", Context.MODE_PRIVATE);
        adapter = ((BluetoothManager) c.getSystemService(Context.BLUETOOTH_SERVICE)).getAdapter();
    }

    private void js(String s) { ui.post(() -> web.evaluateJavascript(s, null)); }
    private void done(int id, boolean ok, String v) { js("window.__bleCb&&__bleCb(" + id + "," + ok + "," + JSONObject.quote(v == null ? "" : v) + ")"); }
    private void evt(String type, String dev, String a, String b) { js("window.__bleEvt&&__bleEvt(" + JSONObject.quote(type) + "," + JSONObject.quote(dev) + "," + JSONObject.quote(a == null ? "" : a) + "," + JSONObject.quote(b == null ? "" : b) + ")"); }

    // ---------- procurar ----------
    @JavascriptInterface public void scan(String svc) {
        if (adapter == null || !adapter.isEnabled()) { evtToast("Ligue o Bluetooth do celular."); return; }
        stopScan();
        final ParcelUuid want = svc == null || svc.isEmpty() ? null : new ParcelUuid(UUID.fromString(svc));
        // procura sem filtro do Android (alguns celulares/câmeras não casam o filtro e a câmera sumia da lista);
        // a separação câmera × outros aparelhos é feita aqui: serviço da Blackmagic ou nome de câmera
        final java.util.Map<String, Boolean> sent = new java.util.HashMap<>();
        scanCb = new ScanCallback() {
            @Override public void onScanResult(int t, ScanResult r) {
                BluetoothDevice d = r.getDevice(); String n = r.getScanRecord() != null && r.getScanRecord().getDeviceName() != null ? r.getScanRecord().getDeviceName() : d.getName();
                boolean cam = want == null || isCamName(n);
                if (!cam && r.getScanRecord() != null && r.getScanRecord().getServiceUuids() != null && r.getScanRecord().getServiceUuids().contains(want)) cam = true;
                Boolean was = sent.get(d.getAddress()); if (was != null && (was || !cam)) return; // já mandado
                sent.put(d.getAddress(), cam);
                evt("scan", d.getAddress(), n == null ? d.getAddress() : n, cam ? "cam" : "outro");
            }
        };
        ScanSettings st = new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build();
        try { adapter.getBluetoothLeScanner().startScan(null, st, scanCb); } catch (Exception e) { evtToast("Bluetooth: " + e.getMessage()); }
        // aparelhos já pareados com o celular (uma câmera pareada às vezes não aparece na busca)
        try {
            String known = prefs.getString("known", "[]");
            for (BluetoothDevice d : adapter.getBondedDevices()) {
                if (d.getType() == BluetoothDevice.DEVICE_TYPE_CLASSIC) continue;
                boolean cam = known.contains(d.getAddress()) || isCamName(d.getName());
                if (!cam && want != null && d.getUuids() != null) for (ParcelUuid u : d.getUuids()) if (want.equals(u)) cam = true;
                evt("scan", d.getAddress(), d.getName() == null ? d.getAddress() : d.getName(), cam ? "cam" : "outro");
            }
        } catch (Exception e) { }
    }
    // nomes que as câmeras Blackmagic usam no Bluetooth ("A:4F2C", "CAM A", "Pocket Cinema Camera 6K", "URSA…")
    static boolean isCamName(String n) {
        if (n == null) return false;
        return n.matches("^[A-Za-z]:.*") || n.matches("(?i).*(blackmagic|pocket|ursa|cinema camera|bmpcc|studio camera|pyxis|cam [a-z]\\b).*");
    }
    @JavascriptInterface public void stopScan() { if (scanCb != null) { try { adapter.getBluetoothLeScanner().stopScan(scanCb); } catch (Exception e) { } scanCb = null; } }
    private void evtToast(String m) { js("window.toast&&toast(" + JSONObject.quote(m) + ",true)"); }

    @JavascriptInterface public String known() {
        try { return prefs.getString("known", "[]"); } catch (Exception e) { return "[]"; }
    }
    private void remember(BluetoothDevice d) {
        try {
            JSONArray a = new JSONArray(prefs.getString("known", "[]")), b = new JSONArray();
            for (int i = 0; i < a.length(); i++) if (!a.getJSONObject(i).getString("id").equals(d.getAddress())) b.put(a.getJSONObject(i));
            b.put(new JSONObject().put("id", d.getAddress()).put("name", d.getName() == null ? "" : d.getName()));
            prefs.edit().putString("known", b.toString()).apply();
        } catch (Exception e) { }
    }

    // ---------- conexão ----------
    class Conn extends BluetoothGattCallback {
        final String id; BluetoothGatt gatt; Integer connectId = null; final ArrayDeque<Runnable> q = new ArrayDeque<>(); boolean busy = false; int curOp = 0;
        Conn(String id) { this.id = id; }
        void run(Runnable r) { synchronized (this) { q.add(r); } next(); }
        void next() { Runnable r; synchronized (this) { if (busy || q.isEmpty()) return; busy = true; r = q.poll(); } ui.post(r); }
        void finish() { synchronized (this) { busy = false; } next(); }
        BluetoothGattCharacteristic chr(String s, String c) { if (gatt == null) return null; BluetoothGattService sv = gatt.getService(UUID.fromString(s)); return sv == null ? null : sv.getCharacteristic(UUID.fromString(c)); }

        @Override public void onConnectionStateChange(BluetoothGatt g, int status, int state) {
            if (state == BluetoothProfile.STATE_CONNECTED) { ui.post(() -> g.discoverServices()); }
            else if (state == BluetoothProfile.STATE_DISCONNECTED) {
                g.close(); gatt = null; synchronized (this) { q.clear(); busy = false; }
                if (connectId != null) { done(connectId, false, "não conectou (" + status + ")"); connectId = null; } else evt("disc", id, null, null);
            }
        }
        @Override public void onServicesDiscovered(BluetoothGatt g, int status) {
            if (connectId != null) { done(connectId, status == BluetoothGatt.GATT_SUCCESS, status == 0 ? "" : "serviços: " + status); connectId = null; remember(g.getDevice()); }
        }
        @Override public void onCharacteristicWrite(BluetoothGatt g, BluetoothGattCharacteristic c, int status) { done(curOp, status == 0, status == 0 ? "" : "escrita: " + status); finish(); }
        @SuppressWarnings("deprecation")
        @Override public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic c, int status) { if (Build.VERSION.SDK_INT < 33) read(c.getValue(), status); }
        @Override public void onCharacteristicRead(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] v, int status) { read(v, status); }
        void read(byte[] v, int status) { done(curOp, status == 0, status == 0 ? Base64.encodeToString(v == null ? new byte[0] : v, Base64.NO_WRAP) : "leitura: " + status); finish(); }
        @Override public void onDescriptorWrite(BluetoothGatt g, BluetoothGattDescriptor d, int status) { done(curOp, status == 0, status == 0 ? "" : "notificação: " + status); finish(); }
        @SuppressWarnings("deprecation")
        @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) { if (Build.VERSION.SDK_INT < 33) evt("val", id, c.getUuid().toString(), Base64.encodeToString(c.getValue(), Base64.NO_WRAP)); }
        @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] v) { evt("val", id, c.getUuid().toString(), Base64.encodeToString(v, Base64.NO_WRAP)); }
    }

    @JavascriptInterface public void connect(int id, String addr) {
        try {
            BluetoothDevice d = adapter.getRemoteDevice(addr);
            Conn c = conns.get(addr); if (c == null) { c = new Conn(addr); conns.put(addr, c); }
            final Conn cc = c; cc.connectId = id;
            // as câmeras pedem pareamento (código na tela da câmera): o Android mostra a janela do código
            if (d.getBondState() == BluetoothDevice.BOND_NONE) {
                BroadcastReceiver br = new BroadcastReceiver() {
                    @Override public void onReceive(Context x, Intent i) {
                        BluetoothDevice bd = i.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                        if (bd == null || !addr.equals(bd.getAddress())) return;
                        int s = i.getIntExtra(BluetoothDevice.EXTRA_BOND_STATE, -1);
                        if (s == BluetoothDevice.BOND_BONDED) { try { ctx.unregisterReceiver(this); } catch (Exception e) { } ui.post(() -> cc.gatt = d.connectGatt(ctx, false, cc, BluetoothDevice.TRANSPORT_LE)); }
                        else if (s == BluetoothDevice.BOND_NONE) { try { ctx.unregisterReceiver(this); } catch (Exception e) { } if (cc.connectId != null) { done(cc.connectId, false, "pareamento cancelado ou código errado"); cc.connectId = null; } }
                    }
                };
                IntentFilter f = new IntentFilter(BluetoothDevice.ACTION_BOND_STATE_CHANGED);
                if (Build.VERSION.SDK_INT >= 33) ctx.registerReceiver(br, f, Context.RECEIVER_EXPORTED); else ctx.registerReceiver(br, f);
                if (!d.createBond()) { try { ctx.unregisterReceiver(br); } catch (Exception e) { } cc.gatt = d.connectGatt(ctx, false, cc, BluetoothDevice.TRANSPORT_LE); }
            } else {
                cc.gatt = d.connectGatt(ctx, false, cc, BluetoothDevice.TRANSPORT_LE);
            }
        } catch (Exception e) { done(id, false, "Bluetooth: " + e.getMessage()); }
    }
    @JavascriptInterface public void disconnect(String addr) { Conn c = conns.get(addr); if (c != null && c.gatt != null) c.gatt.disconnect(); }

    @JavascriptInterface public void hasSvc(int id, String addr, String svc) {
        Conn c = conns.get(addr); boolean ok = c != null && c.gatt != null && c.gatt.getService(UUID.fromString(svc)) != null;
        done(id, ok, ok ? "" : "serviço não encontrado");
    }
    @JavascriptInterface public void hasChr(int id, String addr, String svc, String chr) {
        Conn c = conns.get(addr); boolean ok = c != null && c.chr(svc, chr) != null;
        done(id, ok, ok ? "" : "característica não encontrada");
    }

    @SuppressWarnings("deprecation")
    @JavascriptInterface public void write(int id, String addr, String svc, String chr, String b64, boolean withResp) {
        Conn c = conns.get(addr); if (c == null) { done(id, false, "desconectada"); return; }
        byte[] v = Base64.decode(b64, Base64.DEFAULT);
        c.run(() -> {
            BluetoothGattCharacteristic ch = c.chr(svc, chr);
            if (ch == null || c.gatt == null) { done(id, false, "desconectada"); c.finish(); return; }
            c.curOp = id; int type = withResp ? BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT : BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE;
            boolean ok;
            if (Build.VERSION.SDK_INT >= 33) ok = c.gatt.writeCharacteristic(ch, v, type) == 0;
            else { ch.setWriteType(type); ch.setValue(v); ok = c.gatt.writeCharacteristic(ch); }
            if (!ok) { done(id, false, "não consegui escrever"); c.finish(); }
        });
    }
    @JavascriptInterface public void read(int id, String addr, String svc, String chr) {
        Conn c = conns.get(addr); if (c == null) { done(id, false, "desconectada"); return; }
        c.run(() -> {
            BluetoothGattCharacteristic ch = c.chr(svc, chr);
            if (ch == null || c.gatt == null || !c.gatt.readCharacteristic(ch)) { done(id, false, "não consegui ler"); c.finish(); return; }
            c.curOp = id;
        });
    }
    @SuppressWarnings("deprecation")
    @JavascriptInterface public void notify(int id, String addr, String svc, String chr) {
        Conn c = conns.get(addr); if (c == null) { done(id, false, "desconectada"); return; }
        c.run(() -> {
            BluetoothGattCharacteristic ch = c.chr(svc, chr);
            if (ch == null || c.gatt == null) { done(id, false, "desconectada"); c.finish(); return; }
            c.gatt.setCharacteristicNotification(ch, true);
            BluetoothGattDescriptor d = ch.getDescriptor(CCCD);
            if (d == null) { done(id, true, ""); c.finish(); return; }
            byte[] val = (ch.getProperties() & BluetoothGattCharacteristic.PROPERTY_INDICATE) != 0 ? BluetoothGattDescriptor.ENABLE_INDICATION_VALUE : BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE;
            c.curOp = id; boolean ok;
            if (Build.VERSION.SDK_INT >= 33) ok = c.gatt.writeDescriptor(d, val) == 0;
            else { d.setValue(val); ok = c.gatt.writeDescriptor(d); }
            if (!ok) { done(id, false, "não consegui ligar as notificações"); c.finish(); }
        });
    }

    void closeAll() { stopScan(); for (Conn c : conns.values()) if (c.gatt != null) { c.gatt.disconnect(); c.gatt.close(); } conns.clear(); }
}
