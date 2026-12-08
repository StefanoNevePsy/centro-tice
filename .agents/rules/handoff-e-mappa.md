---
trigger: always_on
description: Ricorda all'agente di aggiornare sempre HANDOFF.md e docs/MAPPA-CODICE.md dopo modifiche al codice.
---

# Regola del repository Centro TICE: aggiorna sempre Handoff e Mappa del codice

Prima di fare commit o considerare chiuso qualsiasi lavoro che modifica file di applicazione, configurazione, build, custode, Worker o strumenti Mac in questo repository:

1. Aggiorna `HANDOFF.md` con una sintesi fedele di ciò che è stato aggiunto, modificato o risolto (citando solo file, simboli e stati reali verificati).
2. Aggiorna `docs/MAPPA-CODICE.md` se sono stati aggiunti nuovi file, nuove viste, nuovi ID DOM, nuove funzioni principali o cambiati flussi architetturali.
3. Esegui la verifica con `bash tools/test-tutti.sh` prima del commit finale.
4. Non committare né pushare su GitHub le app macOS locali (come `Centro TICE AI` o `IGeneration Studio`), ma conservale solo localmente sul Mac (`~/Documents/RMBG` e `~/Documents/IGeneration`).
