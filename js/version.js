/* Versione e copyright di GymApp.
   Per pubblicare un aggiornamento basta cambiare APP_VERSION:
   il service worker crea una cache nuova e sui telefoni compare "Nuova versione disponibile". */
self.APP_VERSION = '1.9.1';
self.APP_COPYRIGHT_YEAR = '2026';
self.APP_COPYRIGHT_OWNER = 'Papa Gianpaolo';

/* Novità di ogni versione (la più recente in alto), mostrate nell'avviso di aggiornamento e dopo l'aggiornamento.
   Quando pubblichi una nuova versione aggiungi qui una voce con frasi brevi e semplici. */
self.APP_CHANGELOG = [
    { v: '1.9.1', items: [
        'Invita un amico: un QR grande da far inquadrare e l\'invio del link su WhatsApp',
        'Lo trovi in fondo alla pagina, nei Progressi e alla fine di ogni allenamento'
    ] },
    { v: '1.9.0', items: [
        'Timer a intervalli per circuiti, Tabata e plank: tocca "Timer" o "Avvia timer" sugli esercizi a tempo',
        'Condividi la scheda con un amico: file, link o codice QR (solo gli esercizi, nessun dato personale)',
        'Misure del corpo (vita, fianchi, petto, braccio, coscia) con grafici nella pagina Progressi',
        'Foto dei progressi salvate solo sul telefono, con confronto prima e dopo',
        'Lettore dei PDF aggiornato all\'ultima versione, più sicuro e caricato solo quando serve'
    ] },
    { v: '1.8.2', items: [
        'Quando esce un aggiornamento vedi subito le novità, e dopo averlo installato trovi il riepilogo completo',
        'Link "Novità" in fondo alla pagina per rileggerle quando vuoi'
    ] },
    { v: '1.8.1', items: [
        'Più sicurezza: l\'app esegue solo il proprio codice e non può inviare i tuoi dati ad altri siti',
        'Backup protetto da password (facoltativa)',
        'Nuova pagina Privacy e pulsante "Cancella tutti i miei dati"',
        'Lettura dei PDF resa più sicura'
    ] },
    { v: '1.8.0', items: [
        'Integratori: proteine in polvere, creatina, vitamine, pre-workout e altri',
        'Il menù toglie calorie e proteine degli integratori e ricalcola le porzioni',
        'Consigli su cosa ridurre e avvisi su caffeina, vitamina D, magnesio e allergie'
    ] },
    { v: '1.7.0', items: [
        'Scheda anche a corpo libero o a casa con i manubri',
        'Menù della settimana: in automatico o con quello che hai in frigo, con dieta e allergie',
        'Lista della spesa con spunte e condivisione'
    ] },
    { v: '1.6.0', items: [
        'Crea la scheda in base a giorni, obiettivo, corporatura, età e peso',
        'Registro dei pesi, record personali e grafici',
        'Pagina Progressi con calendario e backup dei dati'
    ] }
];

/* Offrimi un caffè o una pizza: importi in euro e account */
self.APP_SUPPORT = {
    paypal: 'gipa73',            // https://paypal.me/gipa73
    revolut: 'gianpaolo_p73',    // https://revolut.me/gianpaolo_p73
    coffeeEUR: 2,
    pizzaEUR: 10
};
