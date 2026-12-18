import test from "node:test";
import assert from "node:assert/strict";
import handler, {validate} from "../api/enquiry.js";
const valid = {name:"Demo Prospect",phone:"9876543210",city:"Delhi",model:"Franchise store",consent:"yes"};
test("complete enquiry without budget is normalized", () => assert.equal(validate(valid).phone,"+919876543210"));
test("reject malformed or unconsented requests", () => {
  for (const invalid of [{phone:"1111111111"},{phone:"98765432101"},{city:""},{name:""},{consent:"no"},{website:"spam"},{model:"unknown"}]) assert.equal(validate({...valid,...invalid}),null);
});
test("only listed tracking parameters are kept", () => {
  const result=validate({...valid,utm_source:"meta",secret:"not forwarded"});
  assert.equal(result.utm_source,"meta"); assert.equal("secret" in result,false);
});
test("legacy budget fields are not forwarded", () => {
  const result = validate({...valid,budget:"50L–1Cr"});
  assert.equal("budget" in result,false);
});
function response() { return {code:0,data:null,setHeader(){},status(n){this.code=n;return this;},json(v){this.data=v;return this;}}; }
test("missing backend cannot claim success", async()=>{
  const old=process.env.LEAD_WEBHOOK_URL; delete process.env.LEAD_WEBHOOK_URL;
  try { const res=response(); await handler({method:"POST",headers:{host:"example.com"},body:valid},res); assert.equal(res.code,503); }
  finally {if(old!==undefined)process.env.LEAD_WEBHOOK_URL=old;}
});
test("rejects cross-origin requests", async()=>{
  const res=response(); await handler({method:"POST",headers:{host:"example.com",origin:"https://other.example"},body:valid},res); assert.equal(res.code,403);
});

test("Google script URL must be an exact deployed /exec endpoint", async()=>{
  const {googleScriptUrl}=await import("../api/enquiry.js");
  assert.equal(googleScriptUrl("https://script.google.com/macros/s/deployment_123/exec"),true);
  assert.equal(googleScriptUrl("https://script.google.com.evil.test/macros/s/deployment_123/exec"),false);
  assert.equal(googleScriptUrl("https://script.google.com/macros/s/deployment_123/dev"),false);
});
test("Google Sheets persistence is confirmed after a safe response redirect", async()=>{
  const {deliverLead}=await import("../api/enquiry.js");
  const lead=validate(valid); const token="test-only-not-a-real-secret"; let calls=0;
  const stub=async(url,options)=>{
    calls++;
    if(calls===1){
      assert.equal(options.method,"POST");
      const payload=JSON.parse(options.body);
      assert.equal(payload.webhook_token,token);
      assert.equal(payload.submission_id,lead.submission_id);
      return new Response(null,{status:302,headers:{location:"https://script.googleusercontent.com/macros/echo?test=1"}});
    }
    assert.equal(options.method,"GET");
    assert.equal(options.body,undefined);
    return Response.json({success:true,enquiry_id:lead.submission_id});
  };
  const result=await deliverLead("https://script.google.com/macros/s/test_deploy/exec",token,lead,stub);
  assert.equal(result.success,true);
  assert.equal(calls,2);
});
test("never accepts HTTP 200 without matching sheet confirmation", async()=>{
  const {deliverLead}=await import("../api/enquiry.js");
  const lead=validate(valid);
  for(const body of [{success:false},{success:true,enquiry_id:"other-id"}]){
    await assert.rejects(deliverLead("https://script.google.com/macros/s/test_deploy/exec","test-secret",lead,async()=>Response.json(body)));
  }
});
test("does not follow or forward the token to untrusted destinations", async()=>{
  const {deliverLead}=await import("../api/enquiry.js");
  const lead=validate(valid);let count=0;
  await assert.rejects(deliverLead("https://script.google.com/macros/s/test_deploy/exec","test-secret",lead,async()=>{count++;return new Response(null,{status:302,headers:{location:"https://example.com/steal"}})}));
  assert.equal(count,1);
});

test("warmup sends no lead data or secret and follows no redirect", async()=>{
  const {warmSheetConnection}=await import("../api/enquiry.js");
  let requested=[];
  await warmSheetConnection("https://script.google.com/macros/s/test_deploy/exec",async(url,options)=>{
    requested.push(String(url));
    assert.equal(options.method,"HEAD");
    assert.equal(options.redirect,"manual");
    assert.equal(options.body,undefined);
    assert.equal(options.headers,undefined);
    return new Response(null,{status:302,headers:{location:"https://script.googleusercontent.com/macros/echo"}});
  });
  assert.deepEqual(requested.sort(),["https://script.google.com/","https://script.googleusercontent.com/"]);
  await warmSheetConnection("https://example.com/steal",async()=>{requested.push("unexpected");});
  assert.equal(requested.length,2);
});
test("warmup failure does not change normal submission handling", async()=>{
  const {warmSheetConnection}=await import("../api/enquiry.js");
  await warmSheetConnection("https://script.google.com/macros/s/test_deploy/exec",async()=>{throw new Error("timeout");});
});

test("supports exactly the three new business-model options", () => {
  assert.equal(validate({...valid,model:"Franchise store"}).model,"Franchise store");
  assert.equal(validate({...valid,model:"Home based franchise"}).model,"Home based franchise");
  assert.equal(validate({...valid,model:"B2C"}).model,"B2C");
  assert.equal(validate({...valid,model:"Shop-in-shop"}),null);
  assert.equal(validate({...valid,model:"Open to either"}),null);
});

test("notes are optional, preserved and bounded", () => {
  assert.equal(validate(valid).notes,"");
  assert.equal(validate({...valid,model:"B2C",notes:"  Interested in gifting  "}).notes,"Interested in gifting");
  assert.equal(validate({...valid,notes:"x".repeat(400)}).notes.length,300);
  assert.equal(validate({...valid,notes:123}).notes,"");
});
test("notes are delivered and must be acknowledged by the Sheets webhook", async()=>{
  const {deliverLead}=await import("../api/enquiry.js");
  const lead=validate({...valid,model:"B2C",notes:"Wedding gift enquiry"});
  const endpoint="https://script.google.com/macros/s/test_deploy/exec";
  const token="test-secret";
  await assert.rejects(deliverLead(endpoint,token,lead,async()=>Response.json({success:true,enquiry_id:lead.submission_id})));
  const ack=await deliverLead(endpoint,token,lead,async(_url,options)=>{
    const payload=JSON.parse(options.body);
    assert.equal(payload.model,"B2C");
    assert.equal(payload.notes,"Wedding gift enquiry");
    return Response.json({success:true,enquiry_id:lead.submission_id,notes_saved:true});
  });
  assert.equal(ack.notes_saved,true);
});

test("Apps Script appends B2C notes to column P, adds the header and preserves retries", async()=>{
  const {readFileSync}=await import("node:fs");
  const {runInNewContext}=await import("node:vm");
  const rows=[["Enquiry ID"]];const token="x".repeat(40);
  const getRange=(row,col=1,n=1,m=1)=>{
    if(row==="A1"){row=1;col=1;} if(row==="P1"){row=1;col=16;}
    const get=(r,c)=>rows[r-1]?.[c-1]??"";
    const set=(r,c,v)=>{rows[r-1]??=[];rows[r-1][c-1]=v;};
    const range={
      getValue:()=>get(row,col),setValue:v=>{set(row,col,v);return range;},isBlank:()=>Array.from({length:n},(_,i)=>get(row+i,col)).every(v=>v===""),
      getRow:()=>row,setNumberFormat:()=>range,
      setValues:values=>{values.forEach((record,i)=>record.forEach((v,j)=>set(row+i,col+j,v)));return range;},
      createTextFinder:id=>({matchEntireCell:()=>({findNext:()=>{const i=rows.findIndex((r,i)=>i>=row-1&&i<row-1+n&&r[col-1]===id);return i<0?null:{getRow:()=>i+1};}})})
    };
    return range;
  };
  const sheet={getRange,getLastRow:()=>rows.length,getMaxRows:()=>1000};
  const ctx={
    ContentService:{MimeType:{JSON:"JSON"},createTextOutput:t=>({setMimeType:()=>JSON.parse(t)})},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>k==="LEAD_WEBHOOK_TOKEN"?token:"sheet"})},
    LockService:{getScriptLock:()=>({tryLock:()=>true,hasLock:()=>true,releaseLock(){}})},
    SpreadsheetApp:{openById:()=>({getSheetByName:()=>sheet}),flush(){}},
    Utilities:{formatDate:()=>"2026-12-18 13:00:00"}
  };
  const src=readFileSync(new URL("../integrations/google-apps-script.gs",import.meta.url),"utf8");
  runInNewContext(src,ctx);
  const input=validate({...valid,model:"B2C",notes:"=not a spreadsheet formula"});
  const request={postData:{contents:JSON.stringify({...input,webhook_token:token})}};
  assert.equal(ctx.doPost(request).notes_saved,true);
  assert.equal(rows[0][15],"Notes");
  assert.equal(rows[1][5],"B2C");
  assert.equal(rows[1][15],"'=not a spreadsheet formula");
  assert.equal(ctx.doPost(request).notes_saved,true);
  assert.equal(rows.length,2);
  const noNotes=validate({...valid,model:"Franchise store"});
  assert.equal(ctx.doPost({postData:{contents:JSON.stringify({...noNotes,webhook_token:token})}}).success,true);
  assert.equal(rows[2][15],"");
});

test("page-critical styles and script are inline and match their editable source", async()=>{
  const {readFileSync}=await import("node:fs");
  const source=name=>readFileSync(new URL("../"+name,import.meta.url),"utf8").trim();
  const html=source("index.html");
  assert.equal(html.match(/<style id="page-styles">([\s\S]*?)<\/style>/)[1].trim(),source("styles.css"));
  assert.equal(html.match(/<script id="page-script">([\s\S]*?)<\/script>/)[1].trim(),source("app.js"));
  assert.equal(html.includes("fonts.googleapis.com"),false);
  assert.equal(html.includes("fonts.gstatic.com"),false);
  assert.ok(html.includes("name=\"notes\""));
});
