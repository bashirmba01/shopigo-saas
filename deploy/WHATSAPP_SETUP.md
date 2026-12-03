# WhatsApp Alerts Setup (Shopigo)

Shopigo sends order / udhar / stock alerts through **Meta's WhatsApp Cloud API**
(the official, free way to send WhatsApp messages from software). You need a
Meta developer account and a WhatsApp Business number. This takes ~15 minutes.

> **No credentials?** Set the provider in **Settings → Alerts** to
> **"Log only (testing)"**. Alerts will be queued and marked *sent* in the
> **Message log** page without sending anything — good for testing templates.

## The 3 values you need

After the steps below you will have exactly 3 values. Paste them into
**Settings → Alerts** (provider = **WhatsApp Cloud API (Meta)**):

| # | Value | Where to find it in Meta | Where it goes in Shopigo |
|---|-------|--------------------------|--------------------------|
| 1 | **Phone number ID** | Meta App Dashboard → WhatsApp → API Setup → "Phone number ID" (a long number like `123456789012345`) | *WhatsApp phone number ID* field |
| 2 | **Permanent access token** | Meta App Dashboard → WhatsApp → API Setup → generate a **System User** token (see step 4) | *WhatsApp access token* field (password box) |
| 3 | **Display name** | The business display name you registered (e.g. `My Shop`) | *WhatsApp display name* field |

## Step by step

### 1. Create a Meta developer account
1. Go to <https://developers.facebook.com> and log in / sign up.
2. **My Apps → Create App** → choose **Business** type, name it (e.g. `Shopigo Alerts`).

### 2. Add the WhatsApp product
1. In the app dashboard: **Add Product → WhatsApp → Set up**.
2. Under **API Setup**, Meta gives you a **test phone number** (free). You can
   send to up to 5 of your own numbers for testing immediately.

### 3. Copy the Phone number ID (value #1)
- In **WhatsApp → API Setup**, under "Send and receive messages", find
  **Phone number ID** → copy it → paste into Shopigo's
  *WhatsApp phone number ID* field.

### 4. Create a permanent access token (value #2)
The temporary token on the API Setup page expires in 24 hours. For a shop
you need a **permanent** one:
1. **Business Settings** (<https://business.facebook.com/settings>) →
   **Users → System users → Add** → give it a name (e.g. `shopigo-sender`),
   role **Employee**.
2. **Add assets** → select your WhatsApp app → enable **Develop app**
   (`whatsapp_business_messaging` permission).
3. **Generate new token** → select the app → check
   `whatsapp_business_messaging` → copy the token.
4. Paste it into Shopigo's *WhatsApp access token* field.
   - The field is a password box; the token is **never shown back** in the
     app (the API only returns "token saved ✓"). Leave it blank to keep the
     saved token when editing other settings.

### 5. Display name (value #3)
- Use the exact display name shown in **WhatsApp → API Setup**
  (e.g. `My Shop`). It is informational in Shopigo — Meta uses the registered
  name when sending.

### 6. Add your real business number (production)
1. **WhatsApp → API Setup → Add phone number** and verify it via SMS/voice.
2. Register it (accept Meta's messaging terms). The **Phone number ID**
   changes — copy the new one into Shopigo.
3. Until Meta approves your display name / message templates, you can only
   message customers who **opted in** in the last 24h. For utility alerts
   (receipts, reminders) create **Utility templates** under
   **WhatsApp → Message templates**; Shopigo sends free-form text, which works
   inside the 24-hour customer-service window.

### 7. Test from Shopigo
1. **Settings → Alerts**: provider = WhatsApp Cloud API, paste the 3 values,
   set **Owner phone** (e.g. `03001234567`) — stock/expiry/day-close alerts go here.
2. Scroll to **Send test**: enter your own number, channel **WhatsApp**,
   click **Send test**. The result panel shows `status: sent` (or the exact
   Meta error, e.g. invalid token).
3. Check **Message log** (sidebar) — every queued alert appears with its
   status; failures show the error text and can be **retried**.

## SMS gateway alternative

If you prefer a local Pakistani SMS gateway instead of WhatsApp:
1. Provider = **SMS webhook (local gateway)**.
2. **SMS gateway URL template** — your gateway's HTTP API with `{to}` and
   `{msg}` placeholders, e.g.
   `https://api.example-sms.pk/send?username=U&password=P&to={to}&text={msg}&mask=MYSHOP`
3. `{to}` is replaced with the normalized number (`923001234567`), `{msg}`
   with the URL-encoded message. **Both placeholders are required** — the
   test/send will fail with a clear error if either is missing. Choose
   **GET** or **POST** to match your gateway (POST sends JSON `{to, message}`).

> **Receipt share note:** the per-template toggles in *Message templates*
> govern *automatic* alerts only. The POS receipt "Send on WhatsApp" button
> is an explicit user action, so it always sends even if the
> `receipt_share` template toggle is off.

## Troubleshooting

| Symptom | Likely cause |
|---|---|
| `WhatsApp API error: Invalid OAuth token` | Token expired/revoked — generate a new permanent token (step 4) |
| `HTTP 400 … phone number not registered` | Phone number ID belongs to the test number; copy the ID of the registered number |
| `Missing alerts.wa_phone_number_id` | You didn't save the ID in Settings → Alerts |
| Messages stuck `pending` | Background sender runs every 60s; check the backend logs |
| `failed` after 3 attempts | See the `error` column in Message log; fix the cause, then **Retry** |

## Notes

- Templates are editable in **Settings → Alerts** with `{{variables}}`
  (e.g. `{{name}}`, `{{amount}}`, `{{invoice}}`). Urdu text is fully supported.
- The access token is stored per-tenant in the `settings` table and is never
  returned by any GET API — the frontend only shows "token saved ✓".
- Failed messages retry automatically with backoff (1m → 2m → 4m), then stay
  `failed` until you retry them manually from the Message log.
