# 📒 Bol Khata: a ledger you talk to

Bol Khata is a voice-first credit (*udhaar*) ledger for small Indian shopkeepers: kirana stores, tea stalls, vegetable carts and milk sellers. Instead of writing in a paper notebook during the rush, the shopkeeper presses one big button and says:

> **"Ramesh ne 250 ka saaman udhaar liya"**

The app reads the entry back ("Ramesh, 250 rupaye udhaar. Sahi hai?"), saves it when the shopkeeper says "haan", and keeps every customer's balance. It works in **Hindi, Kannada and English, including mixed sentences**, and in Latin, Devanagari or Kannada script.

---

## ▶️ Run it (one command)

```bash
docker compose up --build
```

Open **http://localhost:3000**

- **No API keys are needed.** Speech recognition and speech output use the browser's built-in engine, and sentences are understood by our own offline parser (`public/js/parser.js`).
- **No `.env` file is needed.** `.env.example` lists one *optional* key for an AI fallback. Without it, the app shows "AI fallback: key not set" and everything else works.
- Demo data (7 customers, 2 weeks of history) is loaded on first start. You can reset it from the **Customers** tab.

Without Docker: `node server.js` (Node 18+, no `npm install` needed, because the app has zero dependencies).

### About the microphone
- Use **Chrome or Edge** (desktop or Android). Their Web Speech API supports `hi-IN`, `kn-IN` and `en-IN`.
- Browsers only allow the mic on **`localhost` or `https`**. If you open the app on another machine's IP over plain http, the app shows a banner. Then use the **text box** or the **example chips**, which go through exactly the same flow, so every feature can still be tested.

---

## 🗣️ What you can say

| Intent | Hindi / Hinglish | Kannada | English |
|---|---|---|---|
| Add credit | Ramesh ne 250 ka saaman udhaar liya · सुरेश ने ढाई सौ उधार लिया | ರಮೇಶ್ 250 ರೂಪಾಯಿ ಸಾಲ ತೆಗೆದುಕೊಂಡರು | Suresh took two fifty on credit |
| Record payment | Ramesh ne 100 wapas diye | ಸುರೇಶ್ 100 ರೂಪಾಯಿ ವಾಪಸ್ ಕೊಟ್ಟರು | Suresh paid back 100 |
| Check balance | Fatima ka kitna baaki hai? | ಫಾತಿಮಾ ಬಾಕಿ ಎಷ್ಟು? | How much does Fatima owe? |
| Weekly summary | Is hafte ka hisaab batao | ಈ ವಾರದ ಲೆಕ್ಕ ಹೇಳಿ | Tell me this week's summary |
| Send reminders | Sabko reminder bhejo | ಎಲ್ಲರಿಗೂ ರಿಮೈಂಡರ್ ಕಳಿಸು | Send reminders to everyone |
| Undo | Galti ho gayi | ತಪ್ಪಾಯಿತು | Undo |

Follow-up answers: **haan / हाँ / ಹೌದು / yes**, **nahi / नहीं / ಇಲ್ಲ / no**, a customer's name, or an amount.

## 🛟 When things go wrong

| Situation | What Bol Khata does |
|---|---|
| Noise / nothing heard | Says "Aawaaz saaf nahi aayi, phir se boliye" and vibrates once |
| Not sure what it heard (low recogniser confidence) | Never saves silently: reads the entry back and waits for "haan" |
| Misheard words | Checks up to 3 recogniser alternatives and uses the first that makes sense |
| Amount missing | "Kitne rupaye?", then listens only for the amount |
| Name missing | "Kiske naam pe?" |
| New customer | "Vikram naya grahak hai. Jodun?" |
| Two similar names | "Ramesh Kumar ya Ramesh Doodhwala?", answered by voice ("doodhwala", "doosra") or a big button |
| Amount above ₹5,000 | "8,000 rupaye? Pakka?" If the answer is no, it asks for the amount again |
| Number spoken in words | "dhai sau" = 250, "saade teen sau" = 350, "two fifty" = 250, "ಇನ್ನೂರ ಐವತ್ತು" = 250, "ek hazaar paanch sau" = 1500 |
| Accents / spelling variants | Phonetic + fuzzy name matching across scripts ("Sures", "सुरेश" and "ಸುರೇಶ್" all match Suresh) |
| No internet | The entry is kept on the phone with a "not saved yet" badge, then synced automatically (saved only once, never twice) |
| Customer chatter picked up | Makes no speech, just a soft tone and an on-screen hint |
| Wrong entry saved | "Galti ho gayi" removes the last entry and says what was removed |

---

## 🧱 How it works

```
 Mic ──► Web Speech API (hi-IN / kn-IN / en-IN, 3 alternatives)
           │
           ▼
 parser.js  ── transliterate Devanagari/Kannada → Latin
           ── phonetic normalise ("udhaar" = "udhar" = "उधार")
           ── numbers (digits + Hindi/Kannada/English words)
           ── intent keywords  ── fuzzy customer match
           │
           ▼
 app.js     dialogue state machine: ask name → amount → big-amount check → confirm
           │
           ▼
 server.js  JSON API + file storage (data/khata.json)
           │
           ▼
 speechSynthesis reply in the shopkeeper's language
```

| File | What it does |
|---|---|
| `public/js/parser.js` | Offline language understanding: transliteration, phonetic matching, number words, intents, name resolution |
| `public/js/app.js` | Voice loop, conversation state machine, offline queue, UI |
| `public/js/i18n.js` | Every prompt and reply in Hindi, Kannada and English |
| `server.js` | Zero-dependency Node HTTP server and ledger API |
| `seed.js` | Demo customers and history |
| `test/` | 25 tests for the parser and the API (`npm test`) |

### API
`GET /api/state` · `GET /api/summary?days=7` · `GET /api/reminders?olderThanDays=7` · `GET /api/customers/:id` · `POST /api/customers` · `POST /api/transactions` · `POST /api/undo` · `POST /api/settings` · `POST /api/reset-demo` · `POST /api/ai-parse` (optional, returns `503 key not set` without a key)

### Optional AI fallback
If `OPENAI_API_KEY` is set, sentences the offline parser cannot understand are sent to an LLM that returns the same JSON shape. If the key is missing or the service is down, the app keeps working on the offline parser.

---

## ⚠️ Known limits (prototype)
- Speech recognition quality depends on the browser engine. Kannada and code-mixed speech work best on Chrome for Android.
- The phone number list is demo data. Reminders open WhatsApp with a pre-filled message, and the shopkeeper taps send.
- There is a single shop per server and no login yet.

## Tests
```bash
npm test
```

Built for Scaler HackOS · MIT License
