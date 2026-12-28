#!/bin/sh
# Tutti i test del Centro TICE, uno dopo l'altro: si ferma al primo che fallisce.
# Li usano la verifica automatica e la pubblicazione (che non parte se uno fallisce).
set -e
cd "$(dirname "$0")/.."
node tools/componi-custode.js --verifica
for t in custode appsscript tice-gioco tice-azioni tice-intensive tice-materiali-merge immagini-ai gemini-batch pulisci-immagini tice-collega tice-giochi-liberi topo-scena tice-veloce tice-note tice-sync accesso-desktop tice-import tice-modalita tice-stampa orario tice-turni tice-ta tice-td tice-lu tice-eco tice-comportamenti tice-data scc; do
  echo "== $t"
  node "tools/test-$t.js"
done
for f in js/numbers-reader.js js/tice-*.js js/state.js js/patients.js js/dataviz.js js/gemini.js js/topo-scena.js js/game-modes.js js/immagini-ai.js js/gemini-spesa.js js/gemini-batch.js js/gemini-ui.js js/pulisci-immagini.js js/varianti-ai.js js/nvidia.js js/pollinations.js js/editor.js js/app.js tice-config.js sw.js electron/*.js; do node --check "$f"; done
echo "Tutti i test superati"
