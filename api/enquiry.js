const BUDGETS = new Set(["50L–1Cr", "1Cr–2Cr", "2Cr+"]);
const MODELS = new Set(["Franchise store", "Shop-in-shop", "Open to either"]);
const trackingKeys = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid"];
const clean = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";

export function validate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return null;
  if (body.website || body.consent !== "yes") return null;
  const name = clean(body.name,80), phone = clean(body.phone,10), city = clean(body.city,80);
  if (name.length < 2 || city.length < 2 || typeof body.phone !== "string" || !/^[6-9]\d{9}$/.test(body.phone.trim()) ||
    !BUDGETS.has(body.budget) || !MODELS.has(body.model)) return null;
  return { name, phone: "+91" + phone, city, budget: body.budget, model: body.model,
    consent: true, source: "Ekaani franchise landing page",
    ...Object.fromEntries(trackingKeys.map(key => [key, clean(body[key],300)]).filter(([,value]) => value)) };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") { res.setHeader("Allow","POST"); return res.status(405).json({error:"Method not allowed."}); }
  if (req.headers.origin && req.headers.origin !== "https://" + req.headers.host && req.headers.origin !== "http://" + req.headers.host) {
    return res.status(403).json({error:"Invalid request origin."});
  }
  let body;
  try { body = typeof req.body === "string" ? JSON.parse(req.body) : req.body; }
  catch { return res.status(400).json({error:"Invalid form submission."}); }
  if (JSON.stringify(body || {}).length > 5000) return res.status(413).json({error:"Submission is too large."});
  const lead = validate(body);
  if (!lead) return res.status(400).json({ error:"Please check your name, mobile number, city, budget, business model and consent." });
  const endpoint = process.env.LEAD_WEBHOOK_URL;
  if (!endpoint || !endpoint.startsWith("https://")) return res.status(503).json({error:"Enquiries are temporarily unavailable. Please try again later."});
  try {
    const headers = {"Content-Type":"application/json","Accept":"application/json"};
    if (process.env.LEAD_WEBHOOK_TOKEN) headers.Authorization = "Bearer " + process.env.LEAD_WEBHOOK_TOKEN;
    const response = await fetch(endpoint, {
      method:"POST", headers, body:JSON.stringify({...lead,received_at:new Date().toISOString()}),
      redirect:"error", signal:AbortSignal.timeout(10000)
    });
    if (!response.ok) throw new Error("Delivery rejected");
    return res.status(200).json({success:true});
  } catch {
    // Never return success or store contact information in logs when forwarding fails.
    return res.status(502).json({error:"We couldn't deliver your enquiry. Please try again shortly."});
  }
}
