# Ekaani franchise enquiry

A lightweight, branded, mobile-first one-screen franchise enquiry. Locally hosted, compressed Google Fonts: Cormorant Garamond and Arimo (SIL OFL; see assets/fonts licenses). Four required contact and preference fields, optional Notes (up to 300 characters), plus consent. Models: Franchise store, Home based franchise and B2C.

## Google Sheets delivery

1. Use the private Ekaani franchise leads Google spreadsheet. The **Website Enquiries** tab has columns Enquiry ID, Submitted IST, Full name, Mobile, City, Business model, Contact consent, Source, UTM source, UTM medium, UTM campaign, UTM content, UTM term, Meta click ID, Google click ID, Notes (column P; script adds the header when empty).
2. Create an Apps Script project attached to the spreadsheet (Extensions → Apps Script). Paste the code in `integrations/google-apps-script.gs`. In Apps Script Project Settings → Script Properties, set `LEADS_SPREADSHEET_ID` to the spreadsheet ID and `LEAD_WEBHOOK_TOKEN` to a strong, randomly generated secret of at least 32 characters. Keep the sheet private. Never commit the secret.
3. Deploy as a Web app, execute as Me, access Anyone. The web app authenticates all submissions with the shared secret and does not expose lead records. Copy the deployment's /exec URL.
4. In Vercel project **ekaani-franchise**, set `LEAD_WEBHOOK_URL` and `LEAD_WEBHOOK_TOKEN` in Production as server-only variables, then redeploy the main branch. On updates, deploy the new Apps Script version on the current deployment before publishing website changes; maintain the same /exec URL. Notes are acknowledged explicitly by the updated script.
5. Submit a clearly identified internal test enquiry and confirm the row in the spreadsheet. Only a matching acknowledgement from the script reveals the thank-you screen. Retries with the same enquiry ID do not append another row. Until the Apps Script is authorized and configured the form intentionally returns an error instead of claiming to capture leads.

The browser emits `franchise_lead_submitted` into the data layer only after server-confirmed persistence. Meta/Google tracking is not installed by default. For public traffic, configure approved hosting-level anti-abuse/rate-limiting controls.

## Development

`npm test` runs built-in Node validation and delivery tests. Edit `styles.css` and `app.js`, then run `npm run sync:page` to inline them in `index.html` without a blocking stylesheet or script request. For visual preview, use `python -m http.server 8000` from the repository root. The API requires Vercel or a compatible serverless runtime.
