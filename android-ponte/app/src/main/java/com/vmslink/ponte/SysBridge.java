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
    @JavascriptInterface public void stopSpeak() { if (ready) tts.stop(); }
    @JavascriptInterface public void vibrate(String pattern) {
        try {
            String[] p = pattern.split(","); long[] t = new long[p.length + 1]; t[0] = 0;
            for (int i = 0; i < p.length; i++) t[i + 1] = Long.parseLong(p[i].trim());
            Vibrator v = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null) v.vibrate(t.length == 2 ? VibrationEffect.createOneShot(Math.max(1, t[1]), VibrationEffect.DEFAULT_AMPLITUDE) : VibrationEffect.createWaveform(t, -1));
        } catch (Exception e) { }
    }
    void close() { try { tts.shutdown(); } catch (Exception e) { } }
}
