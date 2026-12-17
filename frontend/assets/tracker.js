/* First-party collector transport. No vendor SDK. Only synthetic demo data. */
(function () {
  'use strict';
  const KEY = 'af_fp_', TTL = 30 * 60 * 1000;
  const read = (k) => { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch (_) { return null; } };
  const write = (k, v) => localStorage.setItem(KEY + k, JSON.stringify(v));
  const drop = (k) => localStorage.removeItem(KEY + k);
  const consent = () => read('analytics_consent') === true;
  const uuid = () => crypto.randomUUID();
  let queue = Promise.resolve();
  const queries = new Set(['mango','berries','dates','apple','citrus','gift','banana','durian','kiwi','pineapple','dragon fruit','rambutan','strawberries','blueberries','oranges','lemons','fruit']);
  const sources = new Set(['Home - Bestsellers','Product Page','Product Page - Buy Now','Product Page - Related','Wishlist','Wishlist - Moved to Cart','Search Results','Cart','Direct','Promo','home_page','Other','Shop - All','Shop - Tropical','Shop - Berries','Shop - Citrus','Shop - Everyday','Shop - Gift Boxes']);
  function clean(props) {
    const p = {...(props || {})};
    for (const key of ['name','email','phone','address','msisdn','cardName','card_number','referrer','url','user_id','customer_id']) delete p[key];
    if ('query' in p) {
      const q = String(p.query).trim().toLowerCase();
      p.query = queries.has(q) || (window.AF && AF.CATALOG.some(x => x.name.toLowerCase() === q)) ? q : 'other';
    }
    if ('coupon_code' in p && !['FRESH10','MANGO5','none'].includes(p.coupon_code)) p.coupon_code = 'invalid';
    if ('source' in p && !sources.has(p.source)) p.source = 'Other';
    return p;
  }
  function userOps(build) {
    const ops = {};
    const fields = new Set(['home_city','membership_tier','signup_method','signup_date','total_orders','lifetime_value','first_order_date','last_order_date','preferred_payment','newsletter_opt_in','is_simulated','total_refunds']);
    const builder = {};
    for (const [name, op] of [['set','$set'],['setOnce','$setOnce'],['add','$add']]) {
      builder[name] = (k,v) => { if(fields.has(k)) (ops[op] ||= {})[k] = v; return builder; };
    }
    build(builder);
    return ops;
  }
  function submit(event) {
    const job = queue.then(async () => {
      if (!consent()) return {status:'discarded',code:0,message:'Analytics disabled'};
      try {
        const r = await fetch('/api/events', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(event), keepalive:true});
        const data = await r.json();
        return {...data, code: r.status, message:r.ok ? data.status : JSON.stringify(data.detail)};
      } catch (_) { return {status:'error',code:0,message:'Collector unavailable'}; }
    });
    queue = job.catch(() => {});
    return job;
  }
  function identity() {
    if (!consent()) return null;
    const now = Date.now();
    let device = read('device');
    if (!device) { device = uuid(); write('device',device); }
    let session = read('session');
    const fresh = !session || now-session.last > TTL;
    if (fresh) session = {id:now,last:now};
    session.last = now; write('session',session);
    const user = window.AF?.user();
    const id = {device_id:device,session_id:session.id,timestamp:now};
    if (user && /^[0-9a-f-]{36}$/.test(user.user_id)) id.user_id=user.user_id;
    return {id,fresh};
  }
  const make = (name,props,id,ops) => ({event_id:uuid(),event_type:name,...id,analytics_consent:true,schema_version:'1.0',properties:clean(props),...(ops ? {user_properties:ops} : {})});
  function track(name,props,ops) {
    const current = identity();
    if (!current) return Promise.resolve({status:'discarded',code:0,message:'Analytics disabled'});
    if (current.fresh && name !== 'session_start') submit(make('session_start',{},current.id));
    if (ops && !Object.keys(ops).length) return Promise.resolve({status:'discarded',code:0,message:'No allowed user properties'});
    return submit(make(name,props,current.id,ops));
  }
  function synthetic(name,props,opts,ops) {
    if (!consent()) return Promise.resolve({status:'discarded',code:0,message:'Analytics disabled'});
    const {device_id,user_id,session_id,time,city,country}=opts;
    // Historical journeys never deliberately emit future timestamps.
    const timestamp=Math.min(time,Date.now());
    return submit(make(name,{...props,simulated:true,city,country},{device_id,...(user_id ? {user_id} : {}),session_id:Math.min(session_id,timestamp),timestamp},ops));
  }
  function setConsent(value) {
    write('analytics_consent',Boolean(value));
    if(!value) {drop('device'); drop('session');}
  }
  function reset() { drop('device'); drop('session'); }
  window.FirstParty = {consent,setConsent,reset,track,synthetic,userOps,deviceId:()=>consent()?read('device'):null,uuid};
})();
