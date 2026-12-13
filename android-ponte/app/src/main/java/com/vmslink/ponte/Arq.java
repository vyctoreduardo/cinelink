package com.vmslink.ponte;

import android.content.Context;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;

// Arquivos de situação compartilhados entre a tela e o processo da ponte (sem carregar o Node na tela)
final class Arq {
    static void status(Context c, String s) { write(new File(c.getFilesDir(), "status.txt"), s); }
    static void write(File f, String s) { try (OutputStream o = new FileOutputStream(f)) { o.write(s.getBytes("UTF-8")); } catch (Exception e) { } }
    static String readFile(File f) {
        if (!f.exists()) return "";
        try (BufferedReader r = new BufferedReader(new InputStreamReader(new java.io.FileInputStream(f), "UTF-8"))) {
            StringBuilder b = new StringBuilder(); String l; while ((l = r.readLine()) != null) b.append(l).append('\n'); return b.toString().trim();
        } catch (Exception e) { return ""; }
    }
}
