import { randomUUID } from "node:crypto";

const MODELS = new Set(["Franchise store", "Home based franchise", "B2C"]);
const trackingKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid"];
const clean = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function validate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (body.website || body.consent !== "yes") return null;
  const name = clean(body.name,80), phone = clean(body.phone,10), city = clean(body.city,80);
  if (name.length < 2 || city.length < 2 || typeof body.phone !== "string" || !/^[6-9]\d{9}$/.test(body.phone.trim()) ||
    !MODELS.has(body.model)) return null;
  if (body.submission_id !== undefined && (typeof body.submission_id !== "string" || !uuid.test(body.submission_id))) return null;
  return { name, phone: "+91" + phone, city, model: body.model, notes: clean(body.notes,300),
    consent: true, source: "Ekaani franchise landing page",
    submission_id: body.submission_id || randomUUID(),
    ...Object.fromEntries(trackingKeys.map(key => [key, clean(body[key],300)]).filter(([,value]) => value)) };
}

export function googleScriptUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.origin === "https://script.google.com" &&
      /^\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(parsed.pathname) &&
      !parsed.username && !parsed.password && !parsed.search && !parsed.hash;
  } catch { return false; }
}

// Apps Script ContentService redirects the response to a one-time Google URL.
// The token is sent only to the configured Apps Script, never to the redirect.
export async function deliverLead(endpoint, token, lead, fetcher = fetch) {
  if (!googleScriptUrl(endpoint) || !token) throw new Error("Sheet integration is not configured");
  const signal = AbortSignal.timeout(16000);
  let response = await fetcher(endpoint, {
    method:"POST", headers:{"Content-Type":"application/json","Accept":"application/json"},
    body:JSON.stringify({...lead, received_at:new Date().toISOString(), webhook_token:token}),
    redirect:"manual", signal
  });
  if ([301,302,303].includes(response.status)) {
    const redirect = new URL(response.headers.get("location") || "", endpoint);
    if (redirect.origin !== "https://script.googleusercontent.com" || redirect.pathname !== "/macros/echo") {
      throw new Error("Unexpected Apps Script response redirect");
    }
    response = await fetcher(redirect, {method:"GET",headers:{Accept:"application/json"},redirect:"error",signal});
  }
  if (!response.ok) throw new Error("Sheet delivery rejected");
  const result = await response.json();
  if (result?.success !== true || result?.enquiry_id !== lead.submission_id || (lead.notes && result?.notes_saved !== true)) {
    throw new Error("Sheet did not confirm persistence");
  }
  return result;
}

// Warm the Google connection without sending a token, payload, or invoking doPost.
let lastWarm = 0;
export async function warmSheetConnection(endpoint, fetcher = fetch) {
  if (!googleScriptUrl(endpoint)) return;
  // Only connect to the two fixed origins; never execute the webhook, send credentials,
  // or follow a redirect during warmup. The real submission still waits for the sheet.
  const origins = ["https://script.google.com/", "https://script.googleusercontent.com/"];
  await Promise.allSettled(origins.map(async origin => {
    const response = await fetcher(origin, {
      method: "HEAD",redirect: "manual",signal: AbortSignal.timeout(1500)
    });
    await response.body?.cancel();
  }));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.headers.origin && req.headers.origin !== "https://" + req.headers.host && req.headers.origin !== "http://" + req.headers.host) {
    return res.status(403).json({error:"Invalid request origin."});
  }
  if (req.method === "HEAD") {
    if (Date.now() - lastWarm > 60000) {
      lastWarm = Date.now();
      await warmSheetConnection(process.env.LEAD_WEBHOOK_URL);
    }
    return res.status(204).end();
  }
  if (req.method !== "POST") { res.setHeader("Allow","POST, HEAD"); return res.status(405).json({error:"Method not allowed."}); }
  let body;
  try { body = typeof req.body === "string" ? JSON.parse(req.body) : req.body; }
  catch { return res.status(400).json({error:"Invalid form submission."}); }
  if (JSON.stringify(body || {}).length > 5000) return res.status(413).json({error:"Submission is too large."});
  const lead = validate(body);
  if (!lead) return res.status(400).json({error:"Please check your name, mobile number, city, business model and consent."});
  const endpoint = process.env.LEAD_WEBHOOK_URL, token = process.env.LEAD_WEBHOOK_TOKEN;
  if (!googleScriptUrl(endpoint) || !token) {
    // Configuration problem only. No customer PII is written to logs.
    console.warn("Franchise lead destination is not configured.");
    return res.status(503).json({error:"Enquiries are temporarily unavailable. Please try again later."});
  }
  try {
    const started = Date.now();
    await deliverLead(endpoint, token, lead);
    res.setHeader("Server-Timing", "sheet;dur=" + (Date.now() - started));
    return res.status(200).json({success:true,enquiry_id:lead.submission_id});
  } catch {
    console.warn("Franchise lead delivery did not receive a storage confirmation.");
    return res.status(502).json({error:"We couldn't save your enquiry. Please try again shortly."});
  }
}
