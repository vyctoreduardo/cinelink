#!/data/data/com.termux/files/usr/bin/bash
# VMSLink Ponte no celular Android (Termux).
# Instala na 1ª vez e, nas próximas, só atualiza pelo GitHub (main) e liga a ponte.
# Uso: curl -fsSL https://raw.githubusercontent.com/vyctoreduardo/cinelink/main/ponte/termux.sh | bash
set -e
DIR="$HOME/vmslink"
if ! command -v node >/dev/null || ! command -v git >/dev/null; then
  echo "Instalando Node e Git (só na primeira vez)…"
  pkg update -y && pkg install -y nodejs-lts git
fi
if [ -d "$DIR/.git" ]; then
  echo "Atualizando o VMSLink…"; git -C "$DIR" pull --ff-only || echo "Sem internet: usando a versão que já está aqui."
else
  git clone --depth 1 https://github.com/vyctoreduardo/cinelink.git "$DIR"
fi
cd "$DIR/ponte"
npm install --omit=dev --no-audit --no-fund >/dev/null 2>&1 || npm install --omit=dev
# atalho: depois basta digitar "ponte"
grep -q "alias ponte=" "$HOME/.bashrc" 2>/dev/null || echo "alias ponte='bash $DIR/ponte/termux.sh'" >> "$HOME/.bashrc"
command -v termux-wake-lock >/dev/null && termux-wake-lock || true   # não deixa o Android dormir a ponte
echo
echo "No Chrome DESTE celular abra:  http://localhost:9911   (Bluetooth funciona aqui)"
echo "Para parar a ponte: Ctrl+C"
exec node ponte.js "$@"
