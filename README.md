# Square → FramerAuth — Middleware

Questo piccolo progetto collega i pagamenti **Square** all'assegnazione dei tag su
**FramerAuth**. Quando un utente paga con Square, l'utente riceve il tag
`Membresia` e può accedere alla dashboard. Quando disdice o un pagamento fallisce,
il tag viene rimosso e l'accesso revocato.

Non devi capire il codice: segui i passi qui sotto.

---

## Come funziona (in breve)

1. L'utente paga con Square (pagina pubblica, senza login prima).
2. Square avvisa questo middleware ("pagamento avvenuto").
3. Il middleware controlla che l'avviso sia autentico. Se l'utente non esiste
   ancora su FramerAuth, lo **crea** con l'email del pagamento (e parte una mail
   di benvenuto con accesso diretto). Poi gli assegna il tag `Membresia`.
4. L'utente clicca il link nella mail → entra nella dashboard, già sbloccata.
5. Su disdetta o pagamento fallito, il tag viene tolto e l'accesso revocato.

> Nota: l'email del pagamento Square e quella dell'account devono coincidere —
> è la chiave che collega i due sistemi. FramerAuth riconosce lo stesso account
> a prescindere dal metodo di accesso (OTP, password, Google), purché l'email
> sia la stessa.

---

## Cosa ti serve prima di iniziare

- Un account **GitHub** (gratis)
- Un account **Vercel** (gratis) — puoi accedere con GitHub
- Le "chiavi" (vedi sotto). Le recuperi da Square e da FramerAuth.

---

## Passo 1 — Metti il progetto su GitHub

1. Crea un nuovo repository su GitHub (es. `square-framerauth`).
2. Carica questi file (puoi trascinarli nella pagina "upload files" di GitHub).

## Passo 2 — Collega Vercel

1. Vai su vercel.com → **Add New → Project**.
2. Importa il repository GitHub che hai appena creato.
3. Non toccare le impostazioni di build. Clicca **Deploy**.
4. A fine deploy, Vercel ti dà un URL tipo `https://tuoprogetto.vercel.app`.
   Il tuo webhook sarà: `https://tuoprogetto.vercel.app/api/square-webhook`

## Passo 3 — Inserisci le chiavi su Vercel

In Vercel: **Project → Settings → Environment Variables**. Aggiungi una variabile
per ciascuna riga del file `.env.example` (i nomi devono essere identici):

| Nome | Dove lo trovi |
|------|---------------|
| `SQUARE_SIGNATURE_KEY` | Square Dashboard → Webhooks → la tua subscription → Signature Key |
| `SQUARE_ACCESS_TOKEN` | Square Dashboard → Credentials → Access Token |
| `SQUARE_ENV` | scrivi `production` (o `sandbox` per i test) |
| `WEBHOOK_URL` | l'URL del webhook del Passo 2 |
| `FRAMERAUTH_API_KEY` | FramerAuth → Settings → API |
| `FRAMERAUTH_BASE_URL` | URL base dell'API FramerAuth (chiedi al supporto se non sei sicuro) |
| `MEMBERSIA_TAG_ID` | già impostato: `XV1gnXzVbrOQ6s1srQRgftJ2bJhcjA1O` |

Dopo aver aggiunto le variabili, fai un **Redeploy** (Deployments → ⋯ → Redeploy).

## Passo 4 — Configura il webhook su Square

1. Square Developer Dashboard → la tua app → **Webhooks → Subscriptions → Add**.
2. **Notification URL**: incolla `https://tuoprogetto.vercel.app/api/square-webhook`
3. **Events**: seleziona
   - `invoice.payment_made`
   - `invoice.payment_failed`
   - `subscription.updated`
4. Salva. Copia la **Signature Key** e mettila nella variabile
   `SQUARE_SIGNATURE_KEY` su Vercel (Passo 3), poi Redeploy.

## Passo 5 — Prova

- Usa **Sandbox** di Square per un pagamento di test (metti `SQUARE_ENV=sandbox`
  e le chiavi sandbox), oppure fai un pagamento reale e poi rimborsalo.
- Controlla i **log** su Vercel (Deployments → Functions) per vedere i messaggi
  "Tag assegnato (accesso ON)".
- Verifica sul dashboard FramerAuth che il tag compaia sull'utente.

---

## Punti importanti

- **L'email deve coincidere.** L'utente deve pagare con Square usando la stessa
  email dell'account FramerAuth. Nel flusso del sito, precompila l'email nel
  checkout Square. Se le email non coincidono, il middleware non trova l'utente.
- **Prima registrazione, poi pagamento.** L'utente deve avere un account
  FramerAuth *prima* di pagare, altrimenti non c'è nessuno a cui dare il tag.
- **`FRAMERAUTH_BASE_URL`**: se non sei sicuro dell'URL base esatto dell'API,
  chiedilo al supporto FramerAuth. Gli endpoint usati sono `/users`,
  `/tags/assign`, `/tags/unassign`.
