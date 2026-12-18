(() => {
  "use strict";
  const form = document.querySelector("#franchise-form");
  const phone = form.elements.phone;
  const button = form.querySelector("button");
  const message = document.querySelector("#form-message");
  const success = document.querySelector("#success");
  let pending = false;
  const submissionId = crypto.randomUUID();
  // Start the function and warm its network connection during form entry.
  // This is best-effort only, does not write a lead, and never delays submission.
  let warmed = false;
  const warm = () => {
    if (warmed) return;
    warmed = true;
    fetch(form.action, { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(3000) }).catch(() => {});
  };
  form.addEventListener("pointerdown", warm, { once: true, passive: true, capture: true });
  form.addEventListener("focusin", warm, { once: true });
  form.addEventListener("input", warm, { once: true });
  phone.addEventListener("input", () => {
    let value = phone.value.replace(/\D/g, "");
    if (value.length === 12 && value.startsWith("91")) value = value.slice(2);
    phone.value = value.slice(0, 10);
  });
  const params = new URLSearchParams(location.search);
  const tracking = Object.fromEntries(
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "gclid"]
      .filter(key => params.has(key))
      .map(key => [key, params.get(key).slice(0, 300)])
  );
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (pending || !form.reportValidity()) return;
    pending = true;
    button.disabled = true;
    button.querySelector("span").textContent = "Saving your enquiry…";
    form.setAttribute("aria-busy", "true");
    message.hidden = true;
    try {
      const data = { ...Object.fromEntries(new FormData(form)), ...tracking, submission_id: submissionId };
      const response = await fetch(form.action, {
        method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(data), signal: AbortSignal.timeout(22000)
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.success !== true) {
        throw new Error(result?.error || "We couldn't submit your enquiry. Please try again.");
      }
      form.hidden = true; success.hidden = false; success.focus();
      // Only report a lead after the server confirms delivery.
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event: "franchise_lead_submitted" });
    } catch (error) {
      message.textContent = error?.name === "TimeoutError" ? "The request timed out. Please try again." :
        (error?.message || "We couldn't submit your enquiry. Please try again.");
      message.hidden = false;
    } finally {
      pending = false; button.disabled = false;
      form.removeAttribute("aria-busy");
      button.querySelector("span").textContent = "Request a consultation";
    }
  });
})();
