#!/bin/sh
# Cria dist-preview a partir de dist: caminhos relativos, pasta expo (o prefixo _ é reservado) e metadados.
set -e
SRC="$1"; OUT="$2"
rm -rf "$OUT"; cp -r "$SRC" "$OUT"
rm -f "$OUT/metadata.json"
mv "$OUT/_expo" "$OUT/expo"
JS=$(ls "$OUT"/expo/static/js/web/*.js)
sed -i 's|"/assets/assets/|"./assets/assets/|g' "$JS"
sed -i 's|src="/_expo/|src="./expo/|; s|href="/favicon.ico"|href="./favicon.ico"|; s|<html lang="en">|<html lang="pt">|' "$OUT/index.html"
sed -i 's|<title>NOTHING</title>|<title>NOTHING, pré-visualização</title>\n    <meta name="claude:search" content="Pré-visualização web da app NOTHING, um centro pessoal minimalista com música, streaming, treino, leitura, Bíblia, mapas, notícias, motivação, chat e assistente. Interface monocromática com letras em pontos e um acento vermelho, modo claro e escuro, cartões inteligentes na página inicial e pesquisa global." />|' "$OUT/index.html"
