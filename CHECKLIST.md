# ✅ Checklist — Square → FrameAuth

Segui i blocchi in ordine. Spunta man mano. Fai il primo test in **sandbox**.

---

## 🔐 Blocco 0 — Sicurezza (prima cosa)
- [ ] L'API key di FrameAuth era visibile in uno screenshot → dopo i test,
      rigenerala (crea nuova key, elimina la vecchia) dalla pagina API.
- [ ] Non incollare mai chiavi/token dentro i file del progetto: vanno solo
      nelle Environment Variables di Vercel.

---

## 🔑 Blocco 1 — FrameAuth
- [ ] Vai su FrameAuth → Settings → **API** → `+ API Key`, dai un nome
      (es. "Square middleware").
- [ ] **Copia subito la chiave** (spesso si vede una volta sola) e mettila da parte.
- [ ] Verifica di avere il tag `Membresia` (ID già nel codice:
      `XV1gnXzVbrOQ6s1srQRgftJ2bJhcjA1O`).

## 🚀 Blocco 2 — Deploy su Vercel
- [ ] Crea un repository su **GitHub** (es. `square-framerauth`).
- [ ] Carica i file del progetto (trascina nella pagina "upload files").
- [ ] Su **vercel.com** → Add New → Project → importa il repo → **Deploy**.
- [ ] Annota l'URL che ti dà Vercel (es. `https://tuoprogetto.vercel.app`).
      Il webhook sarà: `.../api/square-webhook`

## ⚙️ Blocco 3 — Variabili d'ambiente su Vercel
Project → Settings → Environment Variables. Aggiungi (nomi identici):
- [ ] `SQUARE_SIGNATURE_KEY` → la ottieni nel Blocco 4
- [ ] `SQUARE_ACCESS_TOKEN` → Square → Credentials → Access Token
- [ ] `SQUARE_ENV` → `sandbox` per i test (poi `production`)
- [ ] `WEBHOOK_URL` → l'URL del tuo webhook (Blocco 2)
- [ ] `FRAMERAUTH_API_KEY` → la chiave del Blocco 1
- [ ] `FRAMERAUTH_BASE_URL` → `https://alicemercury.frameauth.io/v2`
- [ ] `MEMBERSIA_TAG_ID` → `XV1gnXzVbrOQ6s1srQRgftJ2bJhcjA1O`
- [ ] Dopo aver salvato le variabili → **Redeploy** (Deployments → ⋯ → Redeploy)

## 🔔 Blocco 4 — Webhook su Square
- [ ] Square Developer Dashboard → la tua app → **Webhooks → Subscriptions → Add**
- [ ] **Notification URL**: incolla `https://tuoprogetto.vercel.app/api/square-webhook`
- [ ] Seleziona gli eventi:
  - [ ] `invoice.payment_made`
  - [ ] `invoice.payment_failed`
  - [ ] `subscription.updated`
- [ ] Salva, copia la **Signature Key** → mettila in `SQUARE_SIGNATURE_KEY`
      su Vercel → **Redeploy**.

## 🎨 Blocco 5 — Gating su Framer (nessun codice)
Sulle pagine/sezioni della dashboard:
- [ ] Trasforma il blocco contenuto in **componente**.
- [ ] Incolla dentro il **Tag Interface component** (posizione: absolute, è invisibile).
      `https://framer.com/m/TagInterface-gnKL.js`
- [ ] Crea le variabili **'Tags'** e **'Required'**.
- [ ] Contenuto vero → override **`ShowIfWithTag`**, tag `Membresia`.
- [ ] Blocco "Abbonati per accedere" (+ bottone checkout Square)
      → override **`ShowIfWithoutTag`**, tag `Membresia`.
- [ ] (Nel componente Framer il tag si scrive per **nome**: `Membresia`,
      non per ID.)

## 🧪 Blocco 6 — Test in sandbox
- [ ] `SQUARE_ENV=sandbox` e chiavi sandbox su Vercel.
- [ ] Fai un pagamento di test con una carta sandbox Square.
- [ ] Controlla i **log** su Vercel (Deployments → Functions): cerca
      "Utente creato" e "Tag assegnato (accesso ON)".
- [ ] Verifica sul dashboard FrameAuth che l'utente esista e abbia il tag.
- [ ] Prova ad accedere via OTP con la stessa email → devi entrare nella dashboard.
- [ ] Prova una disdetta/rimborso → verifica che il tag venga tolto.

## 🟢 Blocco 7 — Vai live
- [ ] Passa `SQUARE_ENV=production` e le chiavi di produzione.
- [ ] Rigenera l'API key FrameAuth (vedi Blocco 0) e aggiornala su Vercel.
- [ ] Aggiorna il webhook Square all'app di produzione se diversa.
- [ ] Fai un pagamento reale di prova (poi rimborsalo) per conferma finale.

---

### ⚠️ Regole d'oro
- **Stessa email** ovunque: il pagamento Square e l'account FrameAuth si
  collegano tramite l'email. Se differiscono, l'utente non viene collegato.
- **Sandbox prima di produzione**: non testare con pagamenti/utenti reali.
- Se un test fallisce, copia l'errore dai **log di Vercel** e chiedi aiuto —
  di solito è una singola cosa da sistemare.
