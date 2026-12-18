// Attach this script to the private Ekaani lead spreadsheet or create a standalone Apps Script.
// Script Properties: LEADS_SPREADSHEET_ID, LEAD_WEBHOOK_TOKEN (match the Vercel secret).
// Deploy as a Web app, execute as Me, access Anyone; the shared secret gates every write.
function doPost(e) {
  const reply = (obj) => ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
  let data;
  try { data = JSON.parse(e.postData.contents); } catch (_) { return reply({success:false}); }
  if (!data || typeof data !== "object" || Array.isArray(data)) return reply({success:false});
  const props = PropertiesService.getScriptProperties();
  const expected = props.getProperty("LEAD_WEBHOOK_TOKEN");
  const actual = typeof data.webhook_token === "string" ? data.webhook_token : "";
  // Prevent writes if not configured or the token is invalid.
  if (!expected || expected.length < 32 || !constantTimeEqual_(expected, actual)) return reply({success:false});
  const id = String(data.submission_id || "");
  const name = String(data.name || "").trim(), city = String(data.city || "").trim(), phone = String(data.phone || "");
  // Keep previous options accepted during the website deployment transition.
  const models = ["Franchise store", "Home based franchise", "B2C", "Shop-in-shop", "Open to either"];
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ||
      name.length < 2 || name.length > 80 || city.length < 2 || city.length > 80 ||
      !/^\+91[6-9][0-9]{9}$/.test(phone) || !models.includes(data.model) || data.consent !== true) {
    return reply({success:false});
  }
  const lock = LockService.getScriptLock();
  try {
    if (!lock.tryLock(7000)) return reply({success:false});
    const ss = SpreadsheetApp.openById(props.getProperty("LEADS_SPREADSHEET_ID"));
    const sheet = ss.getSheetByName("Website Enquiries");
    if (!sheet || sheet.getRange("A1").getValue() !== "Enquiry ID") return reply({success:false});
    // The same submission ID can be retried safely if the client loses the response.
    const lastRow = sheet.getLastRow();
    const noteHeader = sheet.getRange("P1");
    const header = noteHeader.getValue();
    if (header !== "" && header !== "Notes") return reply({success:false});
    if (header === "") {
      if (lastRow > 1 && !sheet.getRange(2,16,lastRow-1,1).isBlank()) return reply({success:false});
      noteHeader.setValue("Notes");
    }
    const notes = typeof data.notes === "string" ? data.notes.trim().slice(0,300) : "";
    const existing = lastRow > 1 ? sheet.getRange(2,1,lastRow-1,1).createTextFinder(id).matchEntireCell(true).findNext() : null;
    if (existing) {
      // Recover a retry after a deployment transition without duplicating the row.
      const noteCell = sheet.getRange(existing.getRow(),16);
      const previous = noteCell.getValue();
      const safeNotes = /^[=+\-@\t\r\n]/.test(notes) ? "'" + notes : notes;
      if (notes && previous && previous !== notes && previous !== safeNotes) return reply({success:false});
      if (notes && !previous) noteCell.setNumberFormat("@").setValue(safeNotes);
      SpreadsheetApp.flush();
      return reply({success:true,enquiry_id:id,notes_saved:true});
    }
    const ist = Utilities.formatDate(new Date(), "Asia/Kolkata", "yyyy-MM-dd HH:mm:ss");
    const text = (val) => typeof val === "string" ? val.slice(0,300) : "";
    const safe = (val) => /^[=+\-@\t\r\n]/.test(val) ? "'" + val : val;
    const values = [id,ist,name,phone,city,data.model,"Yes","Ekaani franchise landing page",
      data.utm_source,data.utm_medium,data.utm_campaign,data.utm_content,data.utm_term,data.fbclid,data.gclid,notes]
      .map(text).map(safe);
    if (lastRow >= sheet.getMaxRows()) sheet.insertRowsAfter(lastRow,100);
    sheet.getRange(lastRow+1,1,1,values.length).setNumberFormat("@").setValues([values]);
    SpreadsheetApp.flush();
    return reply({success:true,enquiry_id:id,notes_saved:true});
  } catch (_) { return reply({success:false}); }
  finally { if (lock.hasLock()) lock.releaseLock(); }
}
function constantTimeEqual_(a,b) {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i=0; i<a.length; i++) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}
