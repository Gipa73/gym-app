# GymApp – PWA

App per la scheda di allenamento. Si installa sul telefono e funziona offline.

## Metterla online
Una PWA va servita in **HTTPS**: aprire `index.html` con doppio clic non basta.
Carica **tutto il contenuto di questa cartella** (non la cartella stessa) su uno di questi servizi:

- **Netlify Drop** – trascina la cartella su https://app.netlify.com/drop
- **GitHub Pages** – carica i file in un repository, poi Settings → Pages → Branch `main`
- **Vercel / Cloudflare Pages** – nuovo progetto statico, nessun comando di build

Per provarla sul computer: `python3 -m http.server 8000` dentro la cartella, poi apri http://localhost:8000

## Installarla
- **Android / Chrome**: pulsante "Installa" in alto, oppure menu ⋮ → "Installa app"
- **iPhone / Safari**: Condividi → "Aggiungi alla schermata Home" (il pulsante "Installa" mostra le istruzioni)

## Aggiornarla
Dopo aver modificato un file, aumenta `APP_VERSION` in `js/version.js` (es. da `1.8.2` a `1.8.3`)
e **aggiungi in cima ad `APP_CHANGELOG` le novità** della versione, con frasi brevi e semplici:
compaiono nell'avviso "Aggiornamento disponibile", nella schermata "Novità" dopo l'aggiornamento
e nel link "Novità" in fondo alla pagina.
Lì trovi anche anno e titolare del copyright mostrati nell'app.
L'app controlla da sola gli aggiornamenti (all'apertura e ogni ora): chi l'ha installata vede
l'avviso "Aggiornamento disponibile – versione X" e, dopo aver toccato **Aggiorna**, la conferma
"GymApp aggiornata alla versione X".

Se modifichi le classi Tailwind in `index.html` o `js/app.js`, devi rigenerare `css/app.css`
con Tailwind CLI v3 (`npx tailwindcss@3 -i input.css -o css/app.css --minify`).
In alternativa, per lavorare velocemente puoi rimettere temporaneamente il CDN di Tailwind.

## Formato della scheda
Una riga per esercizio; le intestazioni creano settimane e giorni:

```
Settimana 1
Giorno 1 (Petto)
Panca piana 4x8-10 rec 90s (scendere lenti)
Croci 3x12 rec 1'
Dip 3xmax rec 2 min
Pressa 4 serie da 10 recupero 1'30"
Trazioni 4x6 rec 2' https://youtu.be/XXXXXXXXXXX
```

Funzionano anche le tabelle nei PDF (Esercizio | Serie | Ripetizioni | Recupero) e i file CSV
(`Panca;4;10;90s;note`).

## Novità 1.9.1
- **Invita un amico**: QR grande con l'indirizzo dell'app da far inquadrare, invio su WhatsApp, condivisione
  e copia del link (solo l'indirizzo, nessun dato personale). Si apre dal pulsante in fondo alla pagina,
  dalla pagina Progressi e dal riepilogo di fine allenamento.

## Novità 1.9.0
- **Timer a intervalli** (pulsante "Timer" sopra gli esercizi, oppure "Avvia timer" sugli esercizi a tempo):
  Tabata 20/10, 40/20, 30/30, EMOM o personalizzato; fasi colorate, bip negli ultimi 3 secondi,
  vibrazione, pausa, schermo sempre acceso, preciso anche se il telefono rallenta l'app.
- **Condividi la scheda** (icona in alto): file da inviare, link e, per le schede brevi, codice QR.
  Si condividono solo gli esercizi: niente pesi, storico o dati personali. Nel link la scheda sta dopo il `#`
  (compressa), quindi non passa da nessun server. Chi la riceve la apre dal link/QR o caricando il file.
  Il QR compare solo sotto i ~650 caratteri, perché i codici più fitti non si leggono bene con la fotocamera.
- **Misure del corpo** (vita, fianchi, petto, braccio, coscia) con differenze e grafici nella pagina Progressi.
- **Foto dei progressi**: ridimensionate e salvate solo sul telefono, confronto prima/dopo, incluse nel backup
  se si sceglie "Includi foto e video".
- **Lettore PDF aggiornato a pdf.js 6.5.438** (versione senza la vulnerabilità CVE-2024-4367), caricato solo
  quando serve. Codici QR: libreria qrcode-generator (MIT).

## Sicurezza e privacy (1.8.1)
- **Nessun server**: tutti i dati (schede, pesi, peso corporeo, età, allergie, menù, integratori, foto e video)
  restano nel browser del telefono. Niente account, pubblicità, statistiche o tracciamento.
- **Content Security Policy**: la pagina esegue solo i file dell'app (nessuno script esterno o inserito nel
  codice), non può inviare dati ad altri siti e apre iframe solo verso youtube-nocookie.com.
  Nessun referrer verso i siti esterni. L'iframe di YouTube è in sandbox.
- **Dati ripuliti**: tutto ciò che viene letto dalla memoria (anche da PDF o backup importati) passa da
  `sanitizeData`: niente `<` `>` nelle stringhe, solo numeri validi, niente chiavi pericolose.
- **Backup**: password facoltativa (AES-GCM 256 con chiave PBKDF2-SHA-256, 250.000 iterazioni). Il ripristino
  accetta solo chiavi `gym_*`, solo foto/video contenuti nel file (nessun indirizzo esterno) e scarta i valori non validi.
- **pdf.js 6.5.438**: versione corrente, non affetta da CVE-2024-4367 (in più `isEvalSupported: false`).
- **Privacy** (link in fondo alla pagina) spiega dove stanno i dati; **Cancella tutti i miei dati** elimina
  memoria, foto e video, cache e service worker.
- Nota: GitHub Pages, come ogni hosting, registra dati tecnici delle visite (es. indirizzo IP).

## Novità 1.8.0: integratori
- Nella pagina **Alimentazione** c'è il pulsante **Integratori**: proteine del siero (whey), caseina, proteine
  vegetali, gainer, barrette, aminoacidi, creatina, pre-workout, caffeina, multivitaminico, vitamina D,
  omega-3, magnesio, sali minerali e "altro". Per ognuno: porzione, porzioni al giorno, se ogni giorno o solo nei
  giorni di allenamento, e i valori dell'etichetta (calorie, proteine, caffeina, vitamina D, magnesio).
- Calorie e proteine degli integratori vengono **tolte dagli obiettivi del cibo**: il menù ricalcola le porzioni
  (il cibo resta almeno il 70% delle calorie). Se cambi gli integratori dopo aver creato il menù, l'app propone
  di rifarlo per scegliere piatti adatti.
- **Cosa ridurre**: se con gli integratori si supera di molto l'obiettivo, l'app dice quante porzioni togliere.
- **Controlli di sicurezza** (limiti EFSA): caffeina oltre 400 mg al giorno o 200 mg a dose negli adulti
  (3 mg per kg sotto i 18 anni), vitamina D oltre 100 µg (4000 UI) al giorno, magnesio da integratori oltre
  250 mg, multivitaminici doppi, integratori con allergeni che hai indicato di evitare (es. whey e latte),
  integratori sconsigliati sotto i 18 anni. L'app non suggerisce dosi.
- Logica: `js/supplements.js`.

## Novità 1.7.0
- **Dove ti alleni**: nella creazione della scheda scegli *In palestra*, *Corpo libero* (a casa o al parco,
  senza attrezzi) o *A casa con manubri*. A corpo libero si progredisce con ripetizioni, lentezza e varianti
  più difficili (piegamenti inclinati → classici → piedi rialzati, rematore inverso, ponte glutei, ecc.).
- **Alimentazione** (icona 🍴 in alto): menù di 7 giorni con 3, 4 o 5 pasti.
  - *In automatico* oppure *Con quello che ho in casa* (scegli gli alimenti di frigo e dispensa: l'app
    preferisce i piatti che puoi fare subito e segna cosa manca).
  - Dieta onnivora, pescetariana, vegetariana o vegana; i 14 allergeni da etichetta, con distinzione tra
    intolleranza al lattosio e allergia al latte; alimenti da evitare scritti a mano.
  - Sostituzioni automatiche (es. pasta senza glutine, latte senza lattosio, bevanda di soia) anche nel nome del piatto.
  - Calorie (formula di Mifflin-St Jeor, correzioni prudenti e mai sotto il metabolismo di base; nessun deficit
    sotto i 18 anni) e proteine dai dati della scheda; porzioni adattate a ogni pasto.
  - Varietà settimanale in stile mediterraneo (pesce, legumi, carne bianca, poca carne rossa), pulsante
    *Cambia* per ogni piatto, *Nuovo menù*, **lista della spesa** con spunte e condivisione.
  - Si può creare insieme alla scheda ("Vuoi anche il menù della settimana?") o da solo.
  - Dati: `js/food-data.js` (alimenti e ricette), logica: `js/menu.js`.

## Funzioni (1.6.0)
- **Crea la mia scheda**: in prima pagina, per chi non ha una scheda. Chiede giorni a settimana, obiettivo
  (massa, dimagrire, tonificare, forza), corporatura (magro, normale, robusto), esperienza, età, peso
  e, facoltativi, altezza e sesso. Crea 4 settimane (adattamento, costruzione, intensificazione,
  scarico/consolidamento) e dà consigli su proteine, acqua e recupero. Le regole sono in `js/generator.js`.
  Ogni settimana l'app apre quella in corso; a fine mese propone il mese nuovo con esercizi variati.
- **Registro pesi**: in ogni esercizio si scrivono kg e ripetizioni; quando si spunta una serie vengono
  salvati. L'app mostra l'ultima volta, il record 🏆 e avvisa quando lo superi.
- **Storico esercizio**: record, massimale stimato (formula di Epley), volume e grafico.
- **Termina allenamento**: riepilogo con durata, serie, kg sollevati e nuovi record; azzera le serie per la volta dopo.
- **Progressi** (icona in alto): allenamenti del mese, settimane di fila, obiettivo settimanale,
  calendario, peso corporeo con grafico, record personali, ultimi allenamenti.
- **Backup**: "Salva backup" crea un file .json (con o senza foto e video) da tenere su Drive/WhatsApp;
  "Ripristina" lo ricarica, anche su un telefono nuovo.
- **Guida iniziale** al primo avvio, rivedibile dalla pagina Progressi.

## Foto e video degli esercizi
- Ogni esercizio riconosciuto mostra un'immagine di riferimento (posizione iniziale e finale) e i muscoli coinvolti.
  Le immagini sono incluse nell'app (`img/ex/`), quindi funzionano anche offline.
  Provengono da [Free Exercise DB](https://github.com/yuhonas/free-exercise-db), di pubblico dominio.
- Tocca la miniatura o l'icona 🎞 per aprire il riquadro: puoi aggiungere una **foto o un video dal telefono**,
  un **link YouTube**, oppure cercare l'esercizio su YouTube.
- I tuoi media restano salvati solo su quel telefono e valgono per lo stesso esercizio in tutte le schede.
- Per riconoscere un nome nuovo, aggiungi una regola in `js/exercise-library.js` (le immagini disponibili sono in `img/ex/`).

## Offrimi un caffè o una pizza
Il pulsante è in fondo alla schermata iniziale e al menu. Account e importi si cambiano in `js/version.js`
(`APP_SUPPORT`): caffè 2 €, pizza 10 € via PayPal, più PayPal a importo libero e Revolut.
