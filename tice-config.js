// Configurazione dell'edizione Centro TICE.
// Si compila una volta dopo aver pubblicato il custode (docs/configurazione.md).
// Nessuno dei due valori è segreto. Lasciati vuoti, l'app funziona solo sul
// dispositivo, come l'app personale.
window.TICE_CONFIG = Object.assign({
  // Indirizzo principale del custode (Cloudflare Worker veloce + Drive API v3)
  custodeUrl: 'https://centro-tice-custode.centrotice.workers.dev',
  // Rete di sicurezza automatica: se il Worker Cloudflare fallisce, ripiega subito su Apps Script
  custodeFallbackUrl: 'https://script.google.com/macros/s/AKfycbwDP70o6VK6VkPJX6hfhhFFGSpTK-hrav0Mu-XwkZ701CEerg1eH9mUVpUTnPAKrWnH4g/exec',
  // Client ID OAuth di tipo "Applicazione web" (Google Cloud): termina con .apps.googleusercontent.com
  googleClientId: '838795760240-hhjuro8tq34mdekktjobo3399k2sufll.apps.googleusercontent.com',
  // App desktop (Mac, Windows): client OAuth di tipo "App desktop". Per le app
  // installate Google considera anche il "client secret" non segreto.
  googleDesktopClientId: '',
  googleDesktopClientSecret: '',
  // Corsia veloce (Firestore, facoltativa): configurazione web del progetto Firebase. Non è segreta: a
  // proteggere i dati sono le regole (firestore.rules) e la cifratura. Con i valori vuoti la corsia non esiste.
  firebase: {
    apiKey: 'AIzaSyDs9FUwPq6u7WrY_qU760CdB5cZbsy8m1Q',
    authDomain: 'black-nucleus-510308-f9.firebaseapp.com',
    projectId: 'black-nucleus-510308-f9',
    storageBucket: 'black-nucleus-510308-f9.firebasestorage.app',
    messagingSenderId: '829054606350',
    appId: '1:829054606350:web:6e8d50ae34f52058dd305f',
  },
  // Solo per sviluppo con tools/custode-mock.js --dev: accesso senza Google
  dev: false,
  // Chiave API Google per download diretto dei materiali da Drive (se vuota usa firebase.apiKey)
  driveApiKey: 'AIzaSyDjTDbJAogJVwteaSAiT0ceN2I8r3YHA8k',
}, window.TICE_CONFIG || {});
