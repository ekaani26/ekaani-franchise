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
  let calls=0;
  await warmSheetConnection("https://script.google.com/macros/s/test_deploy/exec",async(url,options)=>{
    calls++;
    assert.equal(options.method,"HEAD");
    assert.equal(options.redirect,"manual");
    assert.equal(options.body,undefined);
    assert.equal(options.headers,undefined);
    return new Response(null,{status:302,headers:{location:"https://script.googleusercontent.com/macros/echo"}});
  });
  assert.equal(calls,1);
  await warmSheetConnection("https://example.com/steal",async()=>{calls++;});
  assert.equal(calls,1);
});
test("warmup failure does not change normal submission handling", async()=>{
  const {warmSheetConnection}=await import("../api/enquiry.js");
  await warmSheetConnection("https://script.google.com/macros/s/test_deploy/exec",async()=>{throw new Error("timeout");});
});

test("supports exactly the two new franchise options", () => {
  assert.equal(validate({...valid,model:"Franchise store"}).model,"Franchise store");
  assert.equal(validate({...valid,model:"Home based franchise"}).model,"Home based franchise");
  assert.equal(validate({...valid,model:"Shop-in-shop"}),null);
  assert.equal(validate({...valid,model:"Open to either"}),null);
});
