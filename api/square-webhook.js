// api/square-webhook.js
//
// Middleware che collega Square a FramerAuth.
// Riceve i webhook di Square, verifica che siano autentici, e assegna o
// rimuove il tag "Membresia" all'utente FramerAuth in base al pagamento.
//
// Eventi gestiti:
//   invoice.payment_made             -> pagamento riuscito -> ASSEGNA tag (ON)
//   invoice.scheduled_charge_failed  -> rinnovo fallito     -> RIMUOVE tag (OFF)
//   subscription.updated             -> canceled/paused     -> RIMUOVE tag (OFF)
//                                       (disdetta a fine ciclo resta ACTIVE: tag mantenuto)
//
// Tutte le "chiavi" segrete vengono lette dalle variabili d'ambiente,
// che imposterai su Vercel (non vanno mai scritte qui dentro).

import crypto from "crypto";

// ---- Configurazione (da variabili d'ambiente su Vercel) --------------------
const SQUARE_SIGNATURE_KEY = process.env.SQUARE_SIGNATURE_KEY;   // dalla dashboard webhook di Square
const SQUARE_ACCESS_TOKEN  = process.env.SQUARE_ACCESS_TOKEN;    // token API di Square
const SQUARE_ENV           = process.env.SQUARE_ENV || "production"; // "production" o "sandbox"
const WEBHOOK_URL          = process.env.WEBHOOK_URL;            // l'URL pubblico di QUESTA funzione (per la verifica firma)

const FRAMERAUTH_API_KEY   = process.env.FRAMERAUTH_API_KEY;     // dalla pagina /settings/api di FramerAuth
const FRAMERAUTH_BASE_URL  = process.env.FRAMERAUTH_BASE_URL;    // es. https://app.frameauth.com/api  (chiedi al supporto l'URL base esatto)
const MEMBERSIA_TAG_ID     = process.env.MEMBERSIA_TAG_ID || "XV1gnXzVbrOQ6s1srQRgftJ2bJhcjA1O";

const SQUARE_API_BASE = SQUARE_ENV === "sandbox"
  ? "https://connect.squareupsandbox.com"
  : "https://connect.squareup.com";

// ---- Handler principale ----------------------------------------------------
export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // Il corpo grezzo (raw) serve per verificare la firma. Vedi config sotto.
  const rawBody = await getRawBody(req);

  // 1) Verifica che il webhook arrivi davvero da Square e non sia falsificato.
  if (!verifySquareSignature(req, rawBody)) {
    console.error("Firma Square non valida — richiesta rifiutata.");
    return res.status(401).json({ error: "Invalid signature" });
  }

  let event;
  try {
    event = JSON.parse(rawBody);
  } catch (e) {
    return res.status(400).json({ error: "Invalid JSON" });
  }

  const type = event?.type;
  console.log("Evento Square ricevuto:", type);

  try {
    if (type === "invoice.payment_made") {
      // Pagamento riuscito (primo pagamento o rinnovo) -> accesso ON
      const { email, name } = await extractEmailFromInvoiceEvent(event);
      if (email) await grantAccess(email, name);
    } else if (type === "invoice.scheduled_charge_failed") {
      // Pagamento fallito -> accesso OFF
      const { email } = await extractEmailFromInvoiceEvent(event);
      if (email) await revokeAccess(email);
    } else if (type === "subscription.updated") {
      // Cambio stato abbonamento. Tolgo l'accesso SOLO quando l'abbonamento
      // è davvero finito (canceled/deactivated) o in pausa. Una disdetta
      // "programmata a fine ciclo" arriva ancora come ACTIVE: in quel caso
      // NON tolgo il tag — l'utente accede fino alla fine del periodo pagato,
      // e Square manderà un nuovo evento (stato CANCELED) a fine ciclo.
      const sub = event?.data?.object?.subscription;
      const status = (sub?.status || "").toUpperCase(); // robusto a maiusc/minusc
      console.log("subscription.updated — stato ricevuto:", sub?.status);

      const statiDaRevocare = ["CANCELED", "CANCELLED", "DEACTIVATED", "PAUSED"];
      if (statiDaRevocare.includes(status)) {
        const email = await getEmailFromCustomerId(sub?.customer_id);
        if (email) await revokeAccess(email);
      } else {
        console.log("Stato non di revoca, tag mantenuto (es. disdetta a fine ciclo).");
      }
    } else {
      console.log("Evento ignorato (non rilevante):", type);
    }
  } catch (err) {
    console.error("Errore nella gestione dell'evento:", err);
    // Rispondi 200 comunque, per evitare che Square continui a ritentare
    // all'infinito su un errore che non si risolve da solo. I log restano
    // per il debug.
    return res.status(200).json({ received: true, handled: false });
  }

  return res.status(200).json({ received: true });
}

// ---- Verifica firma Square -------------------------------------------------
// Square firma ogni webhook con HMAC-SHA256 usando: (URL + corpo) e la tua
// signature key. Ricalcoliamo la firma e la confrontiamo con quella inviata.
function verifySquareSignature(req, rawBody) {
  const sentSignature = req.headers["x-square-hmacsha256-signature"];
  if (!sentSignature || !SQUARE_SIGNATURE_KEY || !WEBHOOK_URL) return false;

  const hmac = crypto.createHmac("sha256", SQUARE_SIGNATURE_KEY);
  hmac.update(WEBHOOK_URL + rawBody);
  const expected = hmac.digest("base64");

  // Confronto a tempo costante per evitare timing attacks
  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected),
      Buffer.from(sentSignature)
    );
  } catch {
    return false;
  }
}

// ---- FramerAuth: trova utente per email ------------------------------------
async function findUserByEmail(email) {
  const url = `${FRAMERAUTH_BASE_URL}/users?search=${encodeURIComponent(email)}`;
  const resp = await fetch(url, {
    headers: { "X-API-KEY": FRAMERAUTH_API_KEY },
  });
  if (!resp.ok) {
    console.error("FramerAuth /users errore:", resp.status, await resp.text());
    return null;
  }
  const json = await resp.json();
  const users = json?.data || [];
  // Match esatto sull'email (il search potrebbe restituire più risultati)
  const user = users.find(
    (u) => (u.email || "").toLowerCase() === email.toLowerCase()
  );
  if (!user) {
    console.error("Nessun utente FramerAuth trovato per:", email);
  }
  return user || null;
}

// ---- FramerAuth: crea un nuovo utente --------------------------------------
// Chiamato quando chi paga non ha ancora un account. Crea l'utente con la
// stessa email del pagamento Square. send_invite:true fa partire una mail con
// un bottone che logga l'utente direttamente (ottima esperienza post-acquisto).
// test_mode:false è FONDAMENTALE: senza, l'utente sarebbe escluso dai dati di
// produzione (utente "fantasma" che ha pagato ma non risulta).
async function createUser(email, name) {
  const resp = await fetch(`${FRAMERAUTH_BASE_URL}/users`, {
    method: "POST",
    headers: {
      "X-API-KEY": FRAMERAUTH_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      email: email,
      name: name || email.split("@")[0], // fallback: parte prima della @
      banned: false,
      approval_status: "approved",
      test_mode: false,     // IMPORTANTE: utente reale, non di test
      send_invite: true,    // manda la mail di benvenuto con auto-login
    }),
  });

  if (!resp.ok) {
    console.error("createUser errore:", resp.status, await resp.text());
    return null;
  }
  const json = await resp.json();
  console.log("Utente creato su FramerAuth:", email);
  // La risposta può avvolgere l'utente in un oggetto data; gestiamo entrambi i casi
  return json?.data || json;
}

// ---- FramerAuth: assegna il tag (accesso ON) -------------------------------
// Se l'utente non esiste ancora (checkout prima del login), lo crea al volo,
// poi gli assegna il tag Membresia.
async function grantAccess(email, name) {
  let user = await findUserByEmail(email);
  if (!user) {
    console.log("Utente non trovato, lo creo:", email);
    user = await createUser(email, name);
  }
  if (!user) {
    console.error("Impossibile trovare o creare l'utente:", email);
    return;
  }

  const resp = await fetch(`${FRAMERAUTH_BASE_URL}/tags/assign`, {
    method: "POST",
    headers: {
      "X-API-KEY": FRAMERAUTH_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      user_id: user.id,
      tag_id: MEMBERSIA_TAG_ID,
    }),
  });

  if (!resp.ok) {
    console.error("assign tag errore:", resp.status, await resp.text());
  } else {
    console.log("Tag assegnato (accesso ON) a:", email);
  }
}

// ---- FramerAuth: rimuovi il tag (accesso OFF) ------------------------------
async function revokeAccess(email) {
  const user = await findUserByEmail(email);
  if (!user) return;

  const resp = await fetch(`${FRAMERAUTH_BASE_URL}/tags/unassign`, {
    method: "POST",
    headers: {
      "X-API-KEY": FRAMERAUTH_API_KEY,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      user_id: user.id,
      tag_id: MEMBERSIA_TAG_ID,
    }),
  });

  if (!resp.ok) {
    console.error("unassign tag errore:", resp.status, await resp.text());
  } else {
    console.log("Tag rimosso (accesso OFF) a:", email);
  }
}

// ---- Square: ricava email e nome dall'evento invoice -----------------------
// L'evento invoice contiene un customer_id; recuperiamo email e nome dal
// customer. Restituisce sempre un oggetto { email, name } (valori null se
// non trovati).
async function extractEmailFromInvoiceEvent(event) {
  const invoice = event?.data?.object?.invoice;
  const recipient = invoice?.primary_recipient;

  // A volte email e nome sono già presenti nel recipient dell'invoice
  const directEmail = recipient?.email_address;
  const directName = joinName(recipient?.given_name, recipient?.family_name);

  if (directEmail) {
    return { email: directEmail, name: directName };
  }

  const customerId = recipient?.customer_id;
  return await getCustomerInfo(customerId);
}

// ---- Square: email + nome a partire dal customer_id ------------------------
async function getCustomerInfo(customerId) {
  if (!customerId) return { email: null, name: null };
  const resp = await fetch(`${SQUARE_API_BASE}/v2/customers/${customerId}`, {
    headers: {
      "Authorization": `Bearer ${SQUARE_ACCESS_TOKEN}`,
      "Square-Version": "2025-09-24",
    },
  });
  if (!resp.ok) {
    console.error("Square get customer errore:", resp.status, await resp.text());
    return { email: null, name: null };
  }
  const json = await resp.json();
  const c = json?.customer;
  return {
    email: c?.email_address || null,
    name: joinName(c?.given_name, c?.family_name),
  };
}

// Compat: alcune parti chiamano ancora solo l'email dal customer_id
async function getEmailFromCustomerId(customerId) {
  const { email } = await getCustomerInfo(customerId);
  return email;
}

// Unisce nome e cognome in un'unica stringa, gestendo i valori mancanti
function joinName(given, family) {
  const parts = [given, family].filter(Boolean);
  return parts.length ? parts.join(" ") : null;
}

// ---- Utility: leggi il corpo grezzo della richiesta ------------------------
function getRawBody(req) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

// Disabilita il parsing automatico del body: ci serve il raw per la firma.
export const config = {
  api: {
    bodyParser: false,
  },
};
