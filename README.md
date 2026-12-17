# Ekaani franchise enquiry

A lightweight, logo-free, mobile-first one-screen franchise enquiry experience. Google Fonts: Cormorant Garamond and Arimo. Minimum investment: ₹50 lakh. Five qualification/contact fields and consent. It allows natural scrolling on unusually short screens, when a keyboard opens, and when accessibility zoom is enabled.

## Deployment

1. Import this repository into Vercel as an **Other** (static HTML) project, with no build command and the repository root as the output directory. Vercel automatically exposes `api/enquiry.js` as a serverless endpoint.
2. Set `LEAD_WEBHOOK_URL` to a confirmed Ekaani-controlled/approved HTTPS lead endpoint (e.g. a Kylas/Make integration). Configure `LEAD_WEBHOOK_TOKEN` if that endpoint requires a bearer token. Keep both in server-side environment variables; never commit credentials.
3. Deploy, then submit a clearly identified internal test enquiry and verify receipt at the intended destination. Do not run ads before successful end-to-end verification. Without a webhook, the form intentionally returns a clear error instead of claiming to capture leads.

Lead payload: name, Indian mobile number in E.164 format, city, investment budget, preferred business model, consent, source, optional UTM/click identifiers, received_at. Configure your endpoint to handle duplicates by mobile number.

The browser emits `franchise_lead_submitted` into the data layer only after confirmed server response. Meta/Google tracking is not installed by default. If receiving public traffic, add your approved rate limiting and anti-abuse service at the hosting/backend layer.

## Development

`npm test` runs built-in Node validation tests. For visual preview only, use `python -m http.server 8000` from the repository root. The API requires Vercel or a compatible local serverless runtime.
