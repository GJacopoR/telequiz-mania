# Host online: scheda delle prove

Qui c'è scritto cosa è stato provato davvero, su quali dispositivi, e cosa no. **Una riga senza esito vale "non provato".** Gli indirizzi delle pagine non si scrivono qui né altrove nel repository.

Tre cose da sapere prima di giocare:

- **Serve sempre Internet**, sullo schermo che ospita e su tutti i telefoni. Vanno bene anche i dati mobili.
- **La partita vive nella scheda che ospita.** Se perde la rete ma resta aperta, la partita continua. Se si ricarica o si chiude, la partita si perde e si torna alla lobby con gli stessi giocatori; in un torneo restano i giochi finiti e quello interrotto ricomincia.
- **Dopo una ricarica l'audio e Telio tacciono** finché qualcuno non tocca lo schermo dell'host. Vale anche per la modalità PC.

**Stato al 25/12/2026:** il commit `b23640d` è pubblicato nell'ambiente di prova e, con l'OK esplicito del proprietario, in produzione. Le righe "Non provato" restano tali anche se la produzione è online.

## Dispositivi veri

| Dispositivo | Modello, sistema e browser | Ruolo | Prove svolte ed esito |
|---|---|---|---|
| Smartphone del proprietario | Da inserire | Ospite | Riferite positive il 24/12/2026. Da inserire quali: fino ad allora valgono come non provate |
| Smartphone del proprietario | Da inserire | Host | Riferite positive il 24/12/2026. Da inserire quali: fino ad allora valgono come non provate |
| Beta pubblicata, prova del proprietario | Da inserire | Da inserire | Riferita riuscita il 25/12/2026. Da inserire dispositivi e prove: fino ad allora le righe qui sotto valgono come non provate |
| Produzione, controllo finale del proprietario da telefono | Da inserire | Da inserire | Riferito riuscito il 25/12/2026, dopo la pubblicazione. Da inserire dispositivo e prove |
| iPhone | Nessuno disponibile | Ospite | Non provato |
| iPhone | Nessuno disponibile | **Host** | **Non verificato: nessun via libera** |

## Prove

In basso a sinistra l'ambiente di prova mostra i numeri da copiare: tempi delle risposte, ultimo rientro, ricariche automatiche.

| # | Prova | Ripetizioni | Superata se | Esito |
|---|---|---|---|---|
| 1 | iPhone bloccato 60 s, rete di casa, **modalità PC** | 5 | "In linea" entro 10 s, senza ricaricare | Non provato |
| 2 | iPhone ospite bloccato 60 s | 5 | In gioco entro 10 s con lo stesso posto; ammessa una ricarica automatica | Non provato |
| 3 | Android ospite bloccato 60 s | 5 | Come la 2 | Non provato |
| 4 | Dal QR alla stanza | 5 per telefono | Entro 5 s, senza installare nulla né dare permessi | Non provato |
| 5 | Quiz completo con due ospiti | 3 | Nessuna risposta persa, stessi punti ovunque | Non provato |
| 6 | Tempo tra tocco e conferma, letto in basso | 20 risposte | Metà entro 0,3 s, tutte entro 1 s | Non provato |
| 7 | TV senza rete per 10 s a metà domanda, con la pagina sempre aperta | 5 | Stessa partita e stessi punti, entro 10 s dal ritorno della rete | Non provato |
| 8 | TV ricaricata, oppure chiusa e riaperta, durante un Quiz | 3 | Lobby con gli stessi giocatori, senza riprendere la partita; se ne avvia una nuova | Non provato |
| 9 | Telefono da Wi-Fi a rete mobile | 3 | Rientra entro 10 s | Non provato |
| 10 | Internet spento per 30 s | 2 | Tutti rientrano entro 15 s dal ritorno | Non provato |
| 11 | Pausa di 30 minuti | 1 | La partita riprende | Non provato |
| 12 | Consumo sul pannello di Cloudflare: richieste, righe scritte e tempo di attività | Alla fine | Ognuno sotto il 10% del limite giornaliero | **Superata il 25/12/2026**, letta dal proprietario sul pannello: tutte le voci sotto il 10%. Valori non annotati |
| 13 | Android come host, 45 minuti di partita | 1 | Lo schermo resta acceso, Telio si sente, batteria giù al massimo del 15% | Non provato |
| 14 | Android come host, 10 s in un'altra app a metà domanda | 5 | Tutti di nuovo in gioco entro 5 s, con gli stessi punti | Non provato |
| 15 | iPhone come host, le prove 13 e 14 | 1 e 5 | Come la 13 e la 14 | Non provato |
| 16 | Ritorno alla versione precedente (rollback) nell'ambiente di prova | 1 | `/version.json` mostra la versione di prima, un Quiz arriva al podio | **Superata il 25/12/2026**, dal Mac con telefoni emulati: versione di prima online in circa 2 s, Quiz da 5 al podio. Le due versioni avevano lo stesso codice |
| 17 | Un ospite inquadra il QR due volte | 2 | Gioca l'ultima pagina aperta, l'altra dice "Il gioco è aperto altrove" | Non provato |
| 18 | Android come host: durante una partita si riapre il gioco in una seconda scheda, poi si torna alla prima | 2 | La seconda dice che il gioco è aperto in un'altra scheda. La partita continua nella prima | Non provato |

**"Troppe stanze per oggi" su rete mobile:** il limite di 20 stanze al giorno vale per rete, non per telefono. Molti clienti dello stesso operatore possono uscire con lo stesso indirizzo, quindi le 20 stanze possono essere condivise con sconosciuti. Riguarda solo chi apre una stanza, non gli ospiti. Se compare, si passa al Wi-Fi.

## Provato solo in simulazione

I test automatici girano su un computer, con telefoni emulati e un relay locale. **Non valgono come esito delle righe qui sopra.** Simulano:

- il telefono bloccato: la linea tace per 60 s, ma la pagina non si ferma davvero;
- l'host in un'altra app: la pagina si ferma per 10 s, ma il sistema del telefono non la chiude e non spegne la rete;
- la linea che cade, la quota gratuita finita;
- l'host aperto in due schede, solo in Chrome.

## Provato sul servizio vero con telefoni emulati (25/12/2026)

Fatto dal Mac con il commit `b23640d`. I telefoni sono un Pixel 7 emulato in Chrome e un iPhone 13 emulato in WebKit: **non valgono come esito delle righe sui dispositivi veri, e non verificano iOS.**

| Controllo | Ambiente di prova | Produzione |
|---|---|---|
| Pagina in HTTPS, scritta "Beta", versione attesa | Sì | Sì |
| Aperta con `http://`, passa da sola a HTTPS | Sì | Sì |
| Riga dei numeri di prova in basso | Presente, come previsto | Assente su TV e telefoni |
| Ingresso dal link | 0,7-1,2 s | 0,9 s e 1,2 s |
| TV ricaricata in lobby | Stessi giocatori, entro 0,9 s | Stessi giocatori, in 0,9 s |
| Quiz da 5 con due ospiti, fino al podio | 2 partite su 2, stessi punti ovunque | 1 su 1, stessi punti ovunque |
| TV senza rete per qualche secondo alla domanda 3 | Stessa domanda, tutti rientrati in 1,7 s | Stessa domanda, tutti rientrati in 1,3 s |
| Tempo tra tocco e conferma | 0,04-0,05 s | Non misurato: i numeri ci sono solo in prova |

## Provato sul servizio vero con telefoni emulati (23/12/2026)

Fatto con il prototipo, dal Mac. Il prototipo è stato cancellato il 24/12/2026.

| Controllo | Esito |
|---|---|
| Ingresso dal QR letto dallo schermo, Quiz da 5 con due ospiti | 2 partite su 2, stessi punti ovunque |
| Tempo tra tocco e conferma | Metà entro 0,08-0,11 s, tutte entro 0,11 s |
| TV ricaricata a metà domanda | 2 su 2, tutti in gioco in 0,6-0,7 s. Ora la regola è un'altra: si torna alla lobby |
| Messaggio troppo grande | Ospite oltre 2.048 caratteri e host oltre 131.072: connessione chiusa |
| Raffica | Ospite: 20 messaggi su 60, poi chiuso. Host: chiuso su 200. Gli altri restano |
| Un dispositivo scollegato lo viene a sapere | Sì: in 0,07 s se ha già parlato, dopo 10 s se non ha mai inviato nulla |
| 20 stanze dalla stessa rete, fine del limite gratuito | Provati solo sul Mac, mai sul servizio vero |

## Piano della prova in famiglia

**Quando:** dopo la pubblicazione nell'ambiente di prova, che richiede un OK esplicito. **Durata:** circa un'ora e un quarto. **Chi:** da 3 a 6 giocatori, meglio se di età diverse.

**Prima di cominciare**

- [ ] I controlli dopo la pubblicazione, nel [README](README.md), sono tutti a posto
- [ ] L'host è un PC o la TV. Un telefono fa da host solo nella parte facoltativa
- [ ] La modalità PC è pronta sullo stesso PC, con `npm run build` e `npm start`: è la riserva
- [ ] Almeno un telefono usa i dati mobili. Se c'è un iPhone, entra come ospite
- [ ] Una persona annota modello, sistema, orari e problemi

| Minuti | Cosa si fa | Va bene se |
|---|---|---|
| 0-10 | Tutti entrano dal QR, senza aiuto | Ognuno è in stanza entro 5 s dal QR |
| 10-25 | Quiz da 10, tutti contro tutti, con Telio | Nessuna risposta persa, stessi punti su TV e telefoni |
| | Alla domanda 3 un telefono resta bloccato 60 s | Rientra entro 10 s con lo stesso posto |
| | Alla domanda 6 la TV resta senza rete per 10 s, con la pagina aperta | Stessa partita e stessi punti entro 10 s dal ritorno della rete |
| 25-35 | La Catena di Parole da 5 | Le parole arrivano a tutti insieme |
| | Alla parola 3 si ricarica la TV | **Si torna alla lobby con gli stessi giocatori: è previsto.** L'avviso «Se la pagina si ricarica, la partita si perde» era chiaro |
| 35-45 | Il Filo Comune, a squadre | Indizi e punti uguali per tutti |
| 45-65 | Torneo da 3 giochi, in automatico | Arriva al podio finale senza interventi |
| | A metà un telefono passa da Wi-Fi a dati mobili | Rientra entro 10 s |
| 65-75 | Facoltativo: un Android fa da host per un Quiz da 5, e passa 10 s in un'altra app | Tutti di nuovo in gioco entro 5 s |
| Alla fine | Consumo sul pannello di Cloudflare | Ogni voce sotto il 10% del limite giornaliero |

**Ci si ferma e si passa alla modalità PC** se una partita si perde senza che la pagina sia stata chiusa o ricaricata, se due telefoni restano fuori per più di un minuto, o se compare una richiesta di carta o pagamento.

**Dopo la prova**

- **Si propone la produzione** se tutte le righe non facoltative vanno bene e la prova 16 (rollback) è superata. Serve comunque un nuovo OK esplicito.
- **Una correzione, poi si ripete la parte fallita**, se un rientro è lento o un testo non si capisce.
- **Si resta alla modalità PC** se la partita si perde quando la TV resta aperta e perde solo la rete, se si perdono risposte o se il consumo supera il 10%.
- **Il telefono come host** si consiglia solo su Android, e solo dopo le prove 13 e 14. Su iPhone resta non verificato finché non si fa la 15.
