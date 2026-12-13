package com.vmslink.ponte;

import android.content.Context;
import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

// Arquivos de situação compartilhados entre a tela e o processo da ponte (sem carregar o Node na tela)
final class Arq {
    static final String REPO_ZIP = "https://codeload.github.com/vyctoreduardo/cinelink/zip/refs/heads/main";
    static final String[] SKIP = { "wear/", "android-ponte/", "descarga/", "companion/", ".github/" };
    static String readAsset(Context ctx, String n) {
        try (BufferedReader r = new BufferedReader(new InputStreamReader(ctx.getAssets().open(n)))) { return r.readLine().trim(); } catch (Exception e) { return "?"; }
    }
    static void copy(java.io.InputStream in, OutputStream out) throws java.io.IOException { byte[] b = new byte[65536]; int k; while ((k = in.read(b)) > 0) out.write(b, 0, k); }
    // 1) primeira vez (ou APK novo): copia a versão que veio dentro do APK, com as dependências
    // 2) toda vez que liga: baixa o main do GitHub e atualiza os arquivos (sem internet, segue com o que tem)
    static synchronized void prepare(Context ctx, File base) throws Exception {
        String stamp = readAsset(ctx, "bundle.txt");
        File st = new File(ctx.getFilesDir(), "bundle.txt");
        if (!base.exists() || !stamp.equals(readFile(st))) {
            status(ctx, "instalando…");
            try (InputStream in = ctx.getAssets().open("bundle.zip")) { unzip(in, base, false); }
            write(st, stamp);
        }
        File upd = new File(ctx.getFilesDir(), "atualizado.txt");
        if (upd.exists() && System.currentTimeMillis() - upd.lastModified() < 120000 && !readFile(upd).startsWith("sem")) return; // acabou de atualizar
        status(ctx, "procurando atualização no GitHub…");
        try {
            HttpURLConnection c = (HttpURLConnection) new URL(REPO_ZIP).openConnection();
            c.setConnectTimeout(8000); c.setReadTimeout(20000);
            if (c.getResponseCode() == 200) {
                File tmp = new File(ctx.getCacheDir(), "main.zip");
                try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(tmp)) { copy(in, out); }
                try (InputStream in = new java.io.FileInputStream(tmp)) { unzip(in, base, true); }
                write(new File(ctx.getFilesDir(), "atualizado.txt"), new java.text.SimpleDateFormat("dd/MM HH:mm").format(new java.util.Date()));
            }
        } catch (Exception e) { write(new File(ctx.getFilesDir(), "atualizado.txt"), "sem internet: usando a versão guardada"); }
    }

    static void unzip(InputStream in, File base, boolean stripTop) throws Exception {
        try (ZipInputStream z = new ZipInputStream(in)) {
            ZipEntry e;
            while ((e = z.getNextEntry()) != null) {
                String n = e.getName();
                if (stripTop) { int i = n.indexOf('/'); if (i < 0) continue; n = n.substring(i + 1); }
                if (n.isEmpty() || n.contains("..")) continue;
                boolean skip = false; for (String s : SKIP) if (n.startsWith(s)) skip = true;
                if (skip) continue;
                File f = new File(base, n);
                if (e.isDirectory()) { f.mkdirs(); continue; }
                f.getParentFile().mkdirs();
                try (OutputStream out = new FileOutputStream(f)) { copy(z, out); }
            }
        }
    }

    static void status(Context c, String s) { write(new File(c.getFilesDir(), "status.txt"), s); }
    static void write(File f, String s) { try (OutputStream o = new FileOutputStream(f)) { o.write(s.getBytes("UTF-8")); } catch (Exception e) { } }
    static String readFile(File f) {
        if (!f.exists()) return "";
        try (BufferedReader r = new BufferedReader(new InputStreamReader(new java.io.FileInputStream(f), "UTF-8"))) {
            StringBuilder b = new StringBuilder(); String l; while ((l = r.readLine()) != null) b.append(l).append('\n'); return b.toString().trim();
        } catch (Exception e) { return ""; }
    }
}
