package com.vmslink.ponte;

import android.content.Context;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.speech.tts.TextToSpeech;
import android.webkit.JavascriptInterface;

import java.util.Locale;

// Voz e vibração do Android para o VMSLink (alarmes de REC, cartão, conexão)
public class SysBridge {
    private final Context ctx; private TextToSpeech tts; private boolean ready = false;
    SysBridge(Context c) {
        ctx = c;
        tts = new TextToSpeech(c, (st) -> { if (st == TextToSpeech.SUCCESS) { tts.setLanguage(new Locale("pt", "BR")); ready = true; } });
    }
    @JavascriptInterface public void speak(String t) { if (ready) tts.speak(t, TextToSpeech.QUEUE_ADD, null, "vms" + System.nanoTime()); }
    @JavascriptInterface public void tally() { ctx.startActivity(new android.content.Intent(ctx, TallyActivity.class).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)); }
    @JavascriptInterface public void stopSpeak() { if (ready) tts.stop(); }
    @JavascriptInterface public void vibrate(String pattern) {
        try {
            String[] p = pattern.split(","); long[] t = new long[p.length + 1]; t[0] = 0;
            for (int i = 0; i < p.length; i++) t[i + 1] = Long.parseLong(p[i].trim());
            Vibrator v = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null) v.vibrate(t.length == 2 ? VibrationEffect.createOneShot(Math.max(1, t[1]), VibrationEffect.DEFAULT_AMPLITUDE) : VibrationEffect.createWaveform(t, -1));
        } catch (Exception e) { }
    }
    // salva um arquivo gerado pelo app (CSV do registro de REC, presets…) na pasta Downloads/VMSLink do celular
    @JavascriptInterface public String save(String name, String mime, String b64) {
        try {
            byte[] data = android.util.Base64.decode(b64, android.util.Base64.DEFAULT);
            name = name.replaceAll("[\\\\/:*?\"<>|]", "_");
            if (android.os.Build.VERSION.SDK_INT >= 29) {
                android.content.ContentValues v = new android.content.ContentValues();
                v.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, name);
                v.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                v.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/VMSLink");
                android.net.Uri u = ctx.getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                try (java.io.OutputStream o = ctx.getContentResolver().openOutputStream(u)) { o.write(data); }
                toast("Salvo em Downloads/VMSLink: " + name);
                return "Downloads/VMSLink/" + name;
            }
            java.io.File d = new java.io.File(ctx.getExternalFilesDir(null), "VMSLink"); d.mkdirs();
            java.io.File f = new java.io.File(d, name);
            try (java.io.OutputStream o = new java.io.FileOutputStream(f)) { o.write(data); }
            toast("Salvo em " + f.getAbsolutePath());
            return f.getAbsolutePath();
        } catch (Exception e) { toast("Não consegui salvar: " + e.getMessage()); return ""; }
    }
    private void toast(String t) { new android.os.Handler(android.os.Looper.getMainLooper()).post(() -> android.widget.Toast.makeText(ctx, t, android.widget.Toast.LENGTH_LONG).show()); }
    void close() { try { tts.shutdown(); } catch (Exception e) { } }
}
