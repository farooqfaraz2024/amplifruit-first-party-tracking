// Execute the original simulator's inline script with stubbed DOM and actual tracker code.
// Captured first-party envelopes are then checked by Python against the real schema.
const fs=require('fs'),vm=require('vm'),crypto=require('node:crypto').webcrypto;
let seed=Number(process.env.SIM_SEED||42); const seededMath=Object.create(Math); seededMath.random=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
const data=new Map(), els=new Map(), sent=[];
const element=id=>{if(!els.has(id))els.set(id,{value:id==='users'?'5':id==='days'?'30':'',textContent:'',innerHTML:'',disabled:false,style:{}});return els.get(id);};
const ctx=vm.createContext({crypto,Date,Math:seededMath,console,setTimeout,clearTimeout,document:{title:"Simulator · AmpliFruit",getElementById:id=>id==="evlist"?null:element(id)},
 localStorage:{getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)},
 fetch:async (url,options)=>{if(url!=='/api/events')throw Error('unexpected URL');sent.push(JSON.parse(options.body));return {ok:true,status:200,json:async()=>({status:'accepted'})}}});
ctx.window=ctx;
vm.runInContext(fs.readFileSync('frontend/assets/tracker.js','utf8'),ctx);
vm.runInContext(fs.readFileSync('frontend/assets/store.js','utf8'),ctx);
ctx.AF.layout=()=>{};
ctx.FirstParty.setConsent(true);
const script=fs.readFileSync('frontend/simulator.html','utf8').match(/<script>([\s\S]*?)<\/script>/)[1];
vm.runInContext(script,ctx);
element('go').onclick();
const deadline=Date.now()+10000;
(function wait(){if(!element('go').disabled){
 if(Number(element('sErr').textContent))throw Error('Simulator failed');
 process.stdout.write(JSON.stringify(sent));
 }else if(Date.now()>deadline){throw Error('Simulator timeout');}else setTimeout(wait,10);})();
