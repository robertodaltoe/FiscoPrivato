# La mia situazione fiscale: progetto dell'app (bozza da approvare)

## Scopo
Seguire mese per mese entrate, uscite, imposte e contributi, raccogliere i documenti
e arrivare nel 2027 a compilare in autonomia la dichiarazione sui redditi 2026,
capendo cosa si sta facendo.

## Obiettivi
- Caricare buste paga e documenti, con i numeri sempre confermati da te.
- Vedere ogni mese: entrate, uscite, IRPEF e addizionali trattenute, contributi.
- Stimare il saldo di fine anno (credito o debito) e spiegare come si arriva al numero.
- Avere l'elenco dei documenti mancanti e un prospetto da confrontare con la precompilata.

## Cosa non fa
- Non invia la dichiarazione e non si collega ad Agenzia delle Entrate, INPS o NoiPA.
- Non dà consulenza e non calcola l'importo della futura pensione.
- Non usa account, server o servizi esterni per leggere i documenti.

Sarebbe un fallimento mostrare una cifra sbagliata con aria sicura. Per questo ogni
stima dice da quali dati viene, cosa manca e quale regola applica.

## Vincoli
- Dati solo sui tuoi dispositivi (scelta tua).
- Funziona su PC e telefono, anche senza connessione.
- Regole fiscali separate per anno d'imposta, ognuna con la sua fonte ufficiale
  (TUIR, leggi di bilancio, istruzioni dell'Agenzia delle Entrate).

## Strade considerate
1. **App web installabile con dati locali. Scelta.** Privata. Allineamento e backup manuali.
2. App con account e sincronizzazione. Comoda, ma mette dati sensibili in cloud.
3. Foglio Google con Drive. Rapido, ma non è un'app.

## Schermate
- **Mese:** riepilogo, saldo stimato, cosa manca.
- **Movimenti:** entrate e uscite, con l'indicazione "detraibile o deducibile".
- **Documenti:** caricamento di PDF e foto, divisi per anno e tipo.
- **Pensione:** contributi per mese e totale, fondo pensione, confronto con l'estratto INPS.
- **Dichiarazione:** elenco dei controlli, importi per rigo, confronto con la precompilata.
- **Guida:** spiegazioni brevi legate ai tuoi numeri.

## Dati e sicurezza
- Dati e documenti restano nella memoria del browser sul dispositivo.
- Backup in un unico file protetto da password, da conservare dove vuoi.
  Lo stesso file serve a passare i dati tra PC e telefono. L'importazione sostituisce
  i dati presenti, dopo una conferma.
- L'app avvisa quando il backup è vecchio. Senza backup, se cancelli i dati del
  browser o perdi il dispositivo, perdi tutto.
- Per installarla, i file dell'app (non i tuoi dati) vanno pubblicati su un indirizzo
  web sicuro, per esempio GitHub Pages.

## Lettura delle buste paga
L'app estrae il testo dai PDF e propone i campi: lordo, netto, imponibile, IRPEF,
addizionali, contributi, detrazioni. Tu li correggi e confermi. Per foto e scansioni
nella prima versione i numeri si inseriscono a mano.

## Fasi
1. Movimenti, documenti, riepilogo mensile, backup.
2. Lettura delle buste paga, calcolo IRPEF e contributi, stima del saldo.
3. Sezione dichiarazione e guida (prima dell'apertura della precompilata 2027).

## Come verifichiamo che i conti siano giusti
Prove con esempi calcolati a mano dalle fonti ufficiali e confronto con la tua
Certificazione Unica e le buste paga reali.

## Lasciato a chi costruisce
Librerie, grafica, struttura interna dei dati.

## Sincronizzazione tra dispositivi (25 dicembre 2026, approvata)

- Facoltativa. Sostituisce la scelta "solo locale" solo per chi la attiva.
- Copia cifrata con password (AES-GCM) in un repository GitHub privato dell'utente; l'app rifiuta quelli pubblici.
- Unione per singola voce: vince la modifica più recente, le eliminazioni si propagano. Profilo unito campo per campo.
- Chiave di accesso e password restano sul dispositivo, fuori da dati e backup.
- I documenti eliminati restano, cifrati, nella cronologia del repository: per cancellarli si elimina il repository.
