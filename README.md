# FiscoPrivato

App installabile per seguire entrate, spese detraibili, documenti e contributi, mese per mese.
Legge i cedolini NoiPA nel browser con pdf.js (Apache 2.0, in `app/vendor`).
I dati restano nel browser del dispositivo: in questo repository c'è soltanto il codice. Se attivi la sincronizzazione, una copia cifrata va in un tuo repository GitHub privato, mai in questo.
Non caricare qui buste paga, documenti o file di backup.

Prova sul Mac: nella cartella `app` avvia `python3 -m http.server 8000`, apri
http://localhost:8000 in Safari e scegli File > Aggiungi al Dock.

Prove: `npm test` (calcoli, backup, sincronizzazione), `node test/e2e.cjs` e `node test/e2e-sync.cjs` (browser).
Progetto: `docs/progetto.md`.
