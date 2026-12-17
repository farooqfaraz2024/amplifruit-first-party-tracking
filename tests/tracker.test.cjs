const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto').webcrypto;
const source = fs.readFileSync('frontend/assets/tracker.js','utf8');
function demo() {
  const storage = new Map(), sent=[];
  const AF={user:()=>null,CATALOG:[]};
  const context=vm.createContext({window:{AF},AF,crypto,Date,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    fetch:async (url,opts)=>{sent.push({url,event:JSON.parse(opts.body)});return {ok:true,status:200,json:async()=>({status:'accepted'})}}});
  vm.runInContext(source,context);
  return {tracker:context.window.FirstParty,sent,storage,AF};
}
test('consent defaults off and creates no tracking ID',async()=>{
  const {tracker,sent,storage}=demo(); const r=await tracker.track('Product Viewed',{});
  assert.equal(r.status,'discarded');assert.equal(sent.length,0);assert.equal(storage.size,0);
});
test('first-party transport and persistent session identity',async()=>{
  const {tracker,sent}=demo();tracker.setConsent(true);await tracker.track('Page Viewed',{page_path:'/'});
  await tracker.track('Wishlist Viewed',{wishlist_size:0});
  assert.deepEqual(sent.map(x=>x.event.event_type),['session_start','Page Viewed','Wishlist Viewed']);
  assert.ok(sent.every(x=>x.url==='/api/events'));
  assert.equal(sent[0].event.device_id,sent[2].event.device_id);
  assert.equal(sent[0].event.session_id,sent[2].event.session_id);
  assert.equal(new Set(sent.map(x=>x.event.event_id)).size,3);
});
test('search text sanitized and email fields removed',async()=>{
  const {tracker,sent}=demo();tracker.setConsent(true);await tracker.track('Products Searched',{query:'test@example.test',email:'test@example.test',results_count:0,has_results:false});
  const e=sent.at(-1).event;assert.equal(e.properties.query,'other');assert.equal(e.properties.email,undefined);
});
test('identity linking preserves device across sign-in and resets on sign-out',async()=>{
  const {tracker,sent,AF}=demo();tracker.setConsent(true);await tracker.track('Page Viewed',{page_path:'/'});
  const id=crypto.randomUUID();AF.user=()=>({user_id:id,name:'Demo Person'});
  await tracker.track('Logged In',{login_method:'email'});
  assert.equal(sent.at(-1).event.user_id,id);assert.equal(sent.at(-1).event.device_id,sent[0].event.device_id);
  AF.user=()=>null;tracker.reset();await tracker.track('Page Viewed',{page_path:'/'});
  assert.notEqual(sent.at(-1).event.device_id,sent[0].event.device_id);assert.equal(sent.at(-1).event.user_id,undefined);
});
test('withdraw consent suppresses subsequent events and clears tracking IDs',async()=>{
  const {tracker,sent,storage}=demo();tracker.setConsent(true);await tracker.track('Page Viewed',{page_path:'/'});
  tracker.setConsent(false);await tracker.track('Wishlist Viewed',{wishlist_size:1});
  assert.equal(sent.length,2);assert.equal(storage.has('af_fp_device'),false);assert.equal(storage.has('af_fp_session'),false);
});
test('user property builder rejects direct name and retains allowed operations',()=>{
  const {tracker}=demo();const ops=tracker.userOps(i=>i.set('name','Secret').set('membership_tier','Basic').add('total_orders',1));
  assert.deepEqual(JSON.parse(JSON.stringify(ops)),{'$set':{'membership_tier':'Basic'},'$add':{'total_orders':1}});
});
test('synthetic identity uses same first-party endpoint',async()=>{
  const {tracker,sent}=demo();tracker.setConsent(true);const now=Date.now();await tracker.synthetic('Wishlist Viewed',{wishlist_size:1,sim_run:'run-20261217'},{device_id:'sim-dev-abcdef',time:now,session_id:now-10,city:'Berlin',country:'Germany'});
  assert.equal(sent[0].event.properties.simulated,true);assert.equal(sent[0].event.device_id,'sim-dev-abcdef');assert.equal(sent[0].url,'/api/events');
});
