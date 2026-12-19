#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
VMSLink -> DaVinci Resolve: marcacoes feitas durante o REC viram marcadores nos clipes.

Como usar (uma vez):
  Mac:     copie este arquivo para
           ~/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility/
  Windows: %APPDATA%\\Blackmagic Design\\DaVinci Resolve\\Support\\Fusion\\Scripts\\Utility\\
  No Resolve: Workspace > Scripts > VMSLink-Marcacoes  (precisa do Python 3 instalado no computador)

O que ele faz:
  1. Pega as marcacoes: primeiro da ponte do VMSLink (http://localhost:9911, em tempo real),
     e tambem as que vieram junto com este arquivo quando ele foi baixado do app.
  2. Procura no Media Pool o clipe de cada camera (prefixo do arquivo, ex.: A001, e data no nome)
     cujo timecode contem o timecode da marcacao.
  3. Coloca o marcador no quadro exato do clipe (cor, nome e observacao). Rodar de novo nao duplica.
"""
import json, re, sys, urllib.request

PONTE = "http://localhost:9911"   # troque pelo IP do notebook da ponte, se o Resolve estiver em outro computador
MARCAS = json.loads(r"""__MARCAS__""")  # marcacoes que vieram junto com o download (o app preenche)

CORES = {"Blue", "Cyan", "Green", "Yellow", "Red", "Pink", "Purple", "Fuchsia", "Rose", "Lavender", "Sky", "Mint", "Lemon", "Sand", "Cocoa", "Cream"}


def get_resolve():
    try:
        return resolve  # noqa: F821  (existe quando roda pelo menu Workspace > Scripts)
    except NameError:
        pass
    try:
        return app.GetResolve()  # noqa: F821
    except NameError:
        pass
    try:
        import DaVinciResolveScript as dvr
        return dvr.scriptapp("Resolve")
    except Exception:
        return None


def da_ponte():
    try:
        with urllib.request.urlopen(PONTE + "/api/marcas", timeout=3) as r:
            d = json.loads(r.read().decode("utf-8"))
            return d.get("marcas", [])
    except Exception as e:
        print("Ponte do VMSLink fora do ar (%s). Usando so as marcacoes do arquivo." % e)
        return []


def tc_frames(tc, fps):
    m = re.match(r"^(\d+)[:;.](\d+)[:;.](\d+)[:;.](\d+)$", str(tc or "").strip())
    if not m:
        return None
    h, mi, s, f = (int(x) for x in m.groups())
    return ((h * 60 + mi) * 60 + s) * fps + f


def fps_base(v):
    try:
        return max(1, int(round(float(str(v).replace(",", ".").split()[0]))))
    except Exception:
        return 24


def clipes(pasta):
    for c in pasta.GetClipList() or []:
        yield c
    for p in pasta.GetSubFolderList() or []:
        yield from clipes(p)


def main():
    res = get_resolve()
    if not res:
        print("Nao achei o DaVinci Resolve. Rode este script pelo menu Workspace > Scripts.")
        return
    proj = res.GetProjectManager().GetCurrentProject()
    if not proj:
        print("Abra um projeto no Resolve primeiro.")
        return
    todas = {}
    for m in list(MARCAS) + da_ponte():
        if m.get("id"):
            todas[m["id"]] = m
    marcas = sorted(todas.values(), key=lambda m: m.get("at", 0))
    if not marcas:
        print("Nenhuma marcacao para colocar.")
        return
    lista = []
    for c in clipes(proj.GetMediaPool().GetRootFolder()):
        p = c.GetClipProperty() or {}
        if not p.get("Start TC"):
            continue
        fps = fps_base(p.get("FPS"))
        ini = tc_frames(p.get("Start TC"), fps)
        try:
            n = int(p.get("Frames") or 0)
        except Exception:
            n = 0
        fim = ini + n if n else tc_frames(p.get("End TC"), fps)
        if ini is None or fim is None:
            continue
        lista.append((c, p.get("File Name") or p.get("Clip Name") or "", fps, ini, fim))
    print("%d clipe(s) com timecode no Media Pool, %d marcacao(oes)." % (len(lista), len(marcas)))
    feitas = sem = 0
    for m in marcas:
        cam = str(m.get("camId") or "").upper()
        pre = str(m.get("prefix") or "").upper()
        dia = str(m.get("date") or "")  # 2026-12-19
        mmdd = dia[5:7] + dia[8:10] if len(dia) >= 10 else ""
        achou = False
        for c, nome, fps, ini, fim in lista:
            up = nome.upper()
            if pre and not up.startswith(pre) and not (cam and up.startswith(cam)):
                continue
            if not pre and cam and not up.startswith(cam):
                continue
            dm = re.search(r"_(\d{4})\d{4}_", nome)  # A001_12191507_C001 -> 1219
            if dm and mmdd and dm.group(1) != mmdd:
                continue
            f = tc_frames(m.get("tc"), fps)
            if f is None or not (ini <= f < fim):
                continue
            quadro = f - ini
            ja = c.GetMarkers() or {}
            if quadro not in ja and float(quadro) not in ja:
                cor = m.get("color") if m.get("color") in CORES else "Blue"
                nome_m = m.get("name") or "Marcacao"
                nota = (m.get("note") or "") + " | %s %s %s" % (m.get("cam", ""), m.get("tc", ""), m.get("time", ""))
                if c.AddMarker(quadro, cor, nome_m, nota.strip(" |"), 1):
                    feitas += 1
            achou = True
            print("  %s %s -> %s quadro %d" % (m.get("cam", ""), m.get("tc", ""), nome, quadro))
            break
        if not achou:
            sem += 1
            print("  sem clipe: %s %s (%s)" % (m.get("cam", ""), m.get("tc", ""), m.get("name", "")))
    print("Pronto: %d marcador(es) novos. %d marcacao(oes) sem clipe (importe os arquivos do dia no Media Pool)." % (feitas, sem))


main()
