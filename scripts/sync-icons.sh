#!/usr/bin/env bash
set -euo pipefail

LIST_FILE="${1:-icons.txt}"     # pode passar "scripts/icons.txt" como você já fez
STROKE_WIDTH="${STROKE_WIDTH:-1.75}"
CLEAN="${CLEAN:-1}"             # 1 = limpa o destino antes de gerar

echo "[sync-icons] Lista: $LIST_FILE"
echo "[sync-icons] Stroke: $STROKE_WIDTH | CLEAN=$CLEAN"

# Destino padrão em projeto front-only:
# - 'public/icons' evita dor de cabeça com bundler/caminhos.
# - Se preferir 'src/assets/_icons', troque a env ICONS_DEST abaixo.
export ICONS_DEST="${ICONS_DEST:-public/icons}"

mkdir -p "$ICONS_DEST"

# Roda o extrator (vai tentar várias origens locais e, se faltar, usa CDN)
node ./scripts/extract-lucide-svgs.mjs "$LIST_FILE"

echo
echo "[sync-icons] Feito. Ícones atualizados em $ICONS_DEST"