package com.vmslink.relogio;

import static org.junit.Assert.*;

import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.view.View;
import android.view.ViewGroup;
import android.widget.EditText;
import android.widget.TextView;

import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.shadows.ShadowLooper;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.concurrent.TimeUnit;
import java.util.function.BooleanSupplier;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34, qualifiers = "w240dp-h240dp-round-watch-xhdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class MainActivityTest {
    private ServerSocket srv;

    @After public void fim() throws Exception { if (srv != null) srv.close(); }

    private String ponte(String resposta) throws Exception {
        srv = new ServerSocket(0, 5, InetAddress.getByName("127.0.0.1"));
        new Thread(() -> {
            while (true) try (Socket c = srv.accept()) {
                BufferedReader r = new BufferedReader(new InputStreamReader(c.getInputStream()));
                for (String l = r.readLine(); l != null && !l.isEmpty(); ) l = r.readLine();
                c.getOutputStream().write(("HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n" + resposta).getBytes("UTF-8"));
            } catch (Exception e) { return; }
        }).start();
        String host = "127.0.0.1:" + srv.getLocalPort();
        guardar(host);
        return host;
    }
    private static void guardar(String host) {
        RuntimeEnvironment.getApplication().getSharedPreferences("vmslink", Context.MODE_PRIVATE).edit().putString("host", host).commit();
    }
    private static MainActivity abrir() { return Robolectric.buildActivity(MainActivity.class).setup().get(); }
    private static void esperar(BooleanSupplier ok) throws Exception {
        for (int i = 0; i < 100 && !ok.getAsBoolean(); i++) { Thread.sleep(50); ShadowLooper.idleMainLooper(1100, TimeUnit.MILLISECONDS); }
        assertTrue("não chegou ao estado esperado", ok.getAsBoolean());
    }
    private static String textos(View v) {
        if (v instanceof TextView) return ((TextView) v).getText() + "\n";
        StringBuilder s = new StringBuilder();
        if (v instanceof ViewGroup) for (int i = 0; i < ((ViewGroup) v).getChildCount(); i++) s.append(textos(((ViewGroup) v).getChildAt(i)));
        return s.toString();
    }
    private static String tela(MainActivity a) { return textos(a.findViewById(android.R.id.content)); }
    private static void foto(MainActivity a, String nome) throws Exception {
        View v = a.findViewById(android.R.id.content);
        v.measure(View.MeasureSpec.makeMeasureSpec(480, View.MeasureSpec.EXACTLY), View.MeasureSpec.makeMeasureSpec(480, View.MeasureSpec.EXACTLY));
        v.layout(0, 0, 480, 480);
        Bitmap b = Bitmap.createBitmap(480, 480, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(b);
        android.graphics.Path p = new android.graphics.Path();
        p.addCircle(240, 240, 240, android.graphics.Path.Direction.CW);
        c.clipPath(p);
        v.draw(c);
        File d = new File("build/fotos");
        d.mkdirs();
        try (FileOutputStream o = new FileOutputStream(new File(d, nome + ".png"))) { b.compress(Bitmap.CompressFormat.PNG, 100, o); }
    }

    @Test public void limpaEndereco() {
        assertEquals("192.168.0.10:9911", MainActivity.limpar(" http://192.168.0.10/relogio.html "));
        assertEquals("192.168.0.10:8080", MainActivity.limpar("192.168.0.10:8080/x"));
        assertEquals("", MainActivity.limpar("  "));
    }

    @Test public void semEnderecoPedeIp() throws Exception {
        MainActivity a = abrir();
        assertTrue(tela(a).contains("IP do aparelho com a ponte"));
        foto(a, "1-endereco");
    }

    @Test public void ponteRespondeAbreNoSamsungInternet() throws Exception {
        String host = ponte("VMSLink Ponte OK. Agora abra");
        MainActivity a = abrir();
        assertTrue(tela(a).contains("Abrindo"));
        foto(a, "2-abrindo");
        esperar(a::isFinishing);
        Intent i = Shadows.shadowOf(a).getNextStartedActivity();
        assertEquals(Intent.ACTION_VIEW, i.getAction());
        assertEquals("com.sec.android.app.sbrowser", i.getPackage());
        assertEquals("http://" + host + "/relogio.html", i.getDataString());
    }

    @Test public void outroAparelhoNoEnderecoMostraErro() throws Exception {
        String host = ponte("<html>roteador</html>");
        MainActivity a = abrir();
        esperar(() -> tela(a).contains("Não achei a ponte"));
        assertFalse(a.isFinishing());
        assertEquals(host, ((EditText) a.findViewById(android.R.id.edit)).getText().toString());
        assertNull(Shadows.shadowOf(a).getNextStartedActivity());
    }

    @Test public void ponteDesligadaMostraErroComIpPreenchido() throws Exception {
        guardar("127.0.0.1:9911");
        MainActivity a = abrir();
        esperar(() -> tela(a).contains("Não achei a ponte"));
        assertEquals("127.0.0.1", ((EditText) a.findViewById(android.R.id.edit)).getText().toString());
        foto(a, "3-erro");
    }

    @Test public void semNavegadorAvisaEmVezDeFechar() throws Exception {
        ponte("VMSLink Ponte OK");
        Shadows.shadowOf(RuntimeEnvironment.getApplication()).checkActivities(true);
        MainActivity a = abrir();
        esperar(() -> tela(a).contains("Samsung Internet"));
        assertFalse(a.isFinishing());
    }

    @Test public void trocarIpCancelaAbertura() throws Exception {
        ponte("VMSLink Ponte OK");
        MainActivity a = abrir();
        ViewGroup l = (ViewGroup) ((ViewGroup) ((ViewGroup) a.findViewById(android.R.id.content)).getChildAt(0)).getChildAt(0);
        l.getChildAt(l.getChildCount() - 1).performClick();
        Thread.sleep(500);
        ShadowLooper.idleMainLooper(2, TimeUnit.SECONDS);
        assertFalse(a.isFinishing());
        assertTrue(tela(a).contains("IP do aparelho com a ponte"));
    }
}
