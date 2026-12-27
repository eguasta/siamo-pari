# Siamo Pari

Dividi le spese con gli amici, senza account e senza cloud: i dati stanno sui telefoni di chi partecipa.

**Versione 0.1.0**: prima prova.

## Cosa fa

- Accesso con nome e numero di telefono (nessun SMS: il numero serve a riconoscersi, non è verificato)
- Gruppi, persone, spese in euro divise in parti uguali tra chi vuoi
- Saldi e pagamenti proposti per tornare in pari
- Condivisione con un link da mandare in chat; chi lo apre vede le novità e le unisce alle sue
- Copia di sicurezza su file; funziona senza connessione

## Come funziona

App web statica (HTML, CSS e JavaScript, nessuna dipendenza).

- **Dati**: ogni gruppo è un insieme di record (nome, persone, spese, pagamenti) salvato nel browser.
- **Identità**: la persona è il suo numero in formato internazionale. Se due telefoni aggiungono lo stesso numero, è la stessa persona.
- **Unione**: ogni record ha una revisione e vince la più alta. L'ordine degli aggiornamenti non conta.
  Se due persone modificano la *stessa* spesa senza essersi aggiornate, resta una sola delle due versioni.
- **Link**: contiene tutto il gruppo, compresso, dopo il `#`. Quella parte non viene mai inviata al server del sito.

## Limiti da conoscere

- Gli aggiornamenti non arrivano da soli: bisogna mandare il link.
- Il link **non è cifrato**: chi lo riceve legge nomi, numeri e spese. Mandalo solo al gruppo.
- Chi ha il link può modificare il gruppo; "modificato da" si basa sulla fiducia.
- Su iPhone il link si apre in Safari, che ha dati separati dall'app nella schermata Home: lì usa *Incolla un aggiornamento ricevuto*.
- Se si cancellano i dati del browser si perde tutto ciò che non è in una copia o sul telefono di un amico.

## File

- `js/core.js`: conti, unione, link (nessuna dipendenza dallo schermo)
- `js/store.js`: salvataggio nel dispositivo e copie
- `js/app.js`: schermate
- `tests/`: prove automatiche in Chrome, su Windows: `powershell -ExecutionPolicy Bypass -File tests\runall.ps1`

Ideata da [eguasta](https://github.com/eguasta). Codice scritto con l'aiuto di Claude (Anthropic). Licenza MIT.
