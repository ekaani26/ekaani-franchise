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
