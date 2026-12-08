Versione 2.0.9. Caricare tutti i file nella root GitHub Pages. Nessuna migrazione SQL. QR per tipologia, OCR assistito via Tesseract e libreria QR via CDN: richiedono Internet. Test remoto e iPhone ancora necessari. Vinted non integrato.

OCR a quattro passaggi con ritagli centrali. Ricerca GTIN Open Products Facts su richiesta e link di ricerca web; copertura e CORS non verificati. Nessun dato esterno salvato senza conferma. Nessuna API diretta dei produttori.

2.0.9: ricerca aggiuntiva UPCitemdb trial (CORS e quota non verificati), importazione manuale del testo web, suggerimento marca da catalogo e parsing temperature. Nessuna estrazione automatica da siti web arbitrari.

2.0.9: icona dedicata, confronto letture OCR, colore prudente, importazione URL HTTPS con JSON-LD se CORS consentito. Nessuna modifica SQL.

2.0.9: prima eseguire products.sql una sola volta nel SQL Editor di Supabase. Non elimina le tabelle esistenti. Caricare su GitHub gli otto file web, non serve pubblicare products.sql. Il nuovo magazzino usa tabelle separate; i vecchi prodotti restano nella sezione Prodotti. Creare un prodotto e usare Deposita per la quantità iniziale. Foto tramite bucket esistente filament-photos. Vendite manuali, non sincronizzate con Etsy/Vinted. Temperature OCR restano informative.
