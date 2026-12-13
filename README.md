# GymAI – PWA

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
Dopo aver modificato un file, aumenta `APP_VERSION` in `js/version.js` (es. da `1.3.0` a `1.3.1`).
Lì trovi anche anno e titolare del copyright mostrati nell'app.
L'app controlla da sola gli aggiornamenti (all'apertura e ogni ora): chi l'ha installata vede
l'avviso "Aggiornamento disponibile – versione X" e, dopo aver toccato **Aggiorna**, la conferma
"GymAI aggiornata alla versione X".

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
