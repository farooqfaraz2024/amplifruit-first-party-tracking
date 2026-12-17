/* AmpliFruit practice shop: shared catalog, cart, Amplitude tracking and page layout.
   Every page loads tracker.js, then this file, then calls AF.layout('<page>'). */
(function () {
  const AF = (window.AF = {});

  // ---------- First-party configuration ----------
  AF.CURRENCY = 'AED';

  // ---------- Local storage helpers ----------
  const S = (AF.store = {
    get(k, d) { try { const v = localStorage.getItem('af_' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('af_' + k, JSON.stringify(v)); } catch (e) {} },
    del(k) { try { localStorage.removeItem('af_' + k); } catch (e) {} },
  });

  // ---------- Catalog ----------
  AF.CATALOG = [
    { id: 'F-101', name: 'Alphonso Mango', category: 'Tropical', price: 24, unit: '1 kg', emoji: '🥭', origin: 'India', rating: 4.8 },
    { id: 'F-102', name: 'Golden Pineapple', category: 'Tropical', price: 14, unit: '1 pc', emoji: '🍍', origin: 'Philippines', rating: 4.5 },
    { id: 'F-103', name: 'Dragon Fruit', category: 'Tropical', price: 19, unit: '2 pcs', emoji: '🐉', origin: 'Vietnam', rating: 4.2 },
    { id: 'F-104', name: 'Rambutan', category: 'Tropical', price: 22, unit: '500 g', emoji: '🔴', origin: 'Indonesia', rating: 4.4 },
    { id: 'F-201', name: 'Strawberries', category: 'Berries', price: 16, unit: '250 g', emoji: '🍓', origin: 'Netherlands', rating: 4.6 },
    { id: 'F-202', name: 'Blueberries', category: 'Berries', price: 18, unit: '125 g', emoji: '🫐', origin: 'Peru', rating: 4.7 },
    { id: 'F-301', name: 'Valencia Oranges', category: 'Citrus', price: 9, unit: '1 kg', emoji: '🍊', origin: 'Egypt', rating: 4.3 },
    { id: 'F-302', name: 'Lemons', category: 'Citrus', price: 7, unit: '500 g', emoji: '🍋', origin: 'Spain', rating: 4.1 },
    { id: 'F-401', name: 'Cavendish Bananas', category: 'Everyday', price: 6, unit: '1 kg', emoji: '🍌', origin: 'Ecuador', rating: 4.4 },
    { id: 'F-402', name: 'Royal Gala Apples', category: 'Everyday', price: 11, unit: '1 kg', emoji: '🍎', origin: 'New Zealand', rating: 4.5 },
    { id: 'F-403', name: 'Medjool Dates', category: 'Everyday', price: 32, unit: '500 g', emoji: '🟤', origin: 'UAE', rating: 4.9 },
    { id: 'F-501', name: 'Family Fruit Box', category: 'Gift Boxes', price: 89, unit: '5 kg', emoji: '🎁', origin: 'Mixed', rating: 4.7 },
  ];
  AF.CATEGORIES = ['Tropical', 'Berries', 'Citrus', 'Everyday', 'Gift Boxes'];
  AF.COUPONS = { FRESH10: { type: 'percent', value: 10, label: '10% off' }, MANGO5: { type: 'flat', value: 5, label: 'AED 5 off' } };
  AF.SHIPPING = { standard: { label: 'Standard (2–3 days)', fee: 10 }, express: { label: 'Express (same day)', fee: 25 } };
  AF.VAT = 0.05;

  AF.product = (id) => AF.CATALOG.find((p) => p.id === id);
  AF.productProps = (p, extra) => Object.assign(
    { product_id: p.id, product_name: p.name, category: p.category, price: p.price, currency: AF.CURRENCY }, extra || {});
  AF.money = (n) => AF.CURRENCY + ' ' + (Math.round(n * 100) / 100).toFixed(2);
  AF.param = (k) => new URLSearchParams(location.search).get(k);
  AF.uid = (prefix) => prefix + '-' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
  AF.esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // ---------- Cart, wishlist, user, checkout ----------
  AF.cart = () => S.get('cart', []);
  AF.setCart = (c) => { S.set('cart', c); AF.refreshHeader(); };
  AF.cartLines = () => AF.cart().map((l) => { const p = AF.product(l.id); return { p, qty: l.qty, line: p.price * l.qty }; }).filter((l) => l.p);
  AF.cartCount = () => AF.cart().reduce((s, l) => s + l.qty, 0);
  AF.cartProducts = () => AF.cartLines().map((l) => ({ product_id: l.p.id, product_name: l.p.name, category: l.p.category, price: l.p.price, quantity: l.qty }));

  AF.totals = (couponCode, shippingKey) => {
    const subtotal = AF.cartLines().reduce((s, l) => s + l.line, 0);
    const c = AF.COUPONS[couponCode];
    let discount = 0;
    if (c) discount = c.type === 'percent' ? subtotal * c.value / 100 : Math.min(c.value, subtotal);
    const shipping = subtotal > 0 && shippingKey ? AF.SHIPPING[shippingKey].fee : 0;
    const tax = (subtotal - discount) * AF.VAT;
    const total = subtotal - discount + shipping + tax;
    const r = (n) => Math.round(n * 100) / 100;
    return { subtotal: r(subtotal), discount: r(discount), shipping: r(shipping), tax: r(tax), total: r(total) };
  };

  AF.checkout = () => S.get('checkout', {});
  AF.setCheckout = (patch) => S.set('checkout', Object.assign(AF.checkout(), patch));

  AF.user = () => S.get('user', null);
  AF.wishlist = () => S.get('wishlist', []);
  const ordersKey = () => 'orders_' + ((AF.user() && AF.user().user_id) || 'guest');
  AF.orders = () => S.get(ordersKey(), []);
  AF.saveOrders = (o) => S.set(ordersKey(), o);

  // ---------- Tracking with on-page log ----------
  const LOG_KEY = 'log';
  const logEntries = () => S.get(LOG_KEY, []);
  function logAdd(name, props) {
    const entry = { id: Math.random().toString(36).slice(2), name, props: props || {}, status: 'pending', page: document.title.split('·')[0].trim(), at: new Date().toLocaleTimeString() };
    const all = logEntries(); all.unshift(entry); S.set(LOG_KEY, all.slice(0, 60));
    renderLog();
    return entry.id;
  }
  function logResult(id, result) {
    const all = logEntries(); const e = all.find((x) => x.id === id);
    if (e) {
      e.status = ['accepted','duplicate'].includes(result.status) ? 'ok' : result.status === 'discarded' ? 'off' : 'err';
      e.code = result.code; e.msg = result.message || result.status; S.set(LOG_KEY, all);
    }
    renderLog();
  }
  function watch(name, props, result) {
    if (!FirstParty.consent()) return result;
    const id = logAdd(name, {});
    return result.then(r => {logResult(id,r); return r;});
  }
  AF.track = (name, props) => watch(name, props, FirstParty.track(name, props));
  AF.trackAndGo = (name, props, url) => {
    const t = AF.track(name, props);
    Promise.race([t, new Promise(r => setTimeout(r,1500))]).then(() => {location.href=url;});
  };
  AF.identify = (_label, _props, build) => watch('$identify', {}, FirstParty.track('$identify', {}, FirstParty.userOps(build)));
  AF.revenueProps = (p,qty,price,type,extra) => ({
    '$productId':p.id,'$price':price,'$quantity':qty,'$revenueType':type,'$currency':AF.CURRENCY,
    product_name:p.name,category:p.category,...(extra || {})
  });
  AF.revenue = (p,qty,price,type,extra) => AF.track('revenue_amount', AF.revenueProps(p,qty,price,type,extra));

  // ---------- Shared actions ----------
  AF.addToCart = (p, qty, source) => {
    const cart = AF.cart(); const line = cart.find((l) => l.id === p.id);
    if (line) line.qty += qty; else cart.push({ id: p.id, qty });
    AF.setCart(cart);
    return AF.track('Product Added', AF.productProps(p, { quantity: qty, source, cart_size: AF.cartCount(), cart_value: AF.totals().subtotal }));
  };

  AF.toggleWishlist = (p, source) => {
    const w = AF.wishlist(); const i = w.indexOf(p.id);
    if (i >= 0) { w.splice(i, 1); S.set('wishlist', w); AF.refreshHeader(); AF.track('Product Removed from Wishlist', AF.productProps(p, { source, wishlist_size: w.length })); return false; }
    w.push(p.id); S.set('wishlist', w); AF.refreshHeader(); AF.track('Product Added to Wishlist', AF.productProps(p, { source, wishlist_size: w.length })); return true;
  };

  // ---------- Product card grid ----------
  AF.renderCards = (container, products, listName) => {
    const wl = AF.wishlist();
    container.innerHTML = products.map((p, i) => `
      <div class="card" data-id="${p.id}" data-pos="${i + 1}">
        <div class="emoji" data-act="open">${p.emoji}</div>
        <span class="tag">${AF.esc(p.category)}</span>
        <div class="name" data-act="open">${AF.esc(p.name)}</div>
        <div class="small muted">${AF.esc(p.unit)} · ${AF.esc(p.origin)} · <span class="stars">★</span> ${p.rating}</div>
        <div class="price">${AF.money(p.price)}</div>
        <div class="row">
          <button data-act="add">Add to cart</button>
          <button class="ghost" data-act="wish" title="Wishlist">${wl.includes(p.id) ? '♥' : '♡'}</button>
        </div>
      </div>`).join('') || '<p class="muted">No fruits match.</p>';
    container.onclick = (e) => {
      const act = e.target.dataset.act; if (!act) return;
      const card = e.target.closest('.card'); const p = AF.product(card.dataset.id); const pos = +card.dataset.pos;
      if (act === 'open') AF.trackAndGo('Product Clicked', AF.productProps(p, { list_name: listName, position: pos }), 'product.html?id=' + p.id + '&from=' + encodeURIComponent(listName));
      if (act === 'add') { AF.addToCart(p, 1, listName); e.target.textContent = 'Added ✓'; setTimeout(() => (e.target.textContent = 'Add to cart'), 1200); }
      if (act === 'wish') e.target.textContent = AF.toggleWishlist(p, listName) ? '♥' : '♡';
    };
  };

  // ---------- Checkout helpers ----------
  AF.STEPS = ['Shipping', 'Payment', 'Review'];
  AF.stepsHTML = (n) => '<div class="steps">' + ['Cart'].concat(AF.STEPS).map((s, i) =>
    `<span class="${i === n ? 'on' : i < n ? 'done' : ''}">${i}. ${s}</span>`).join('') + '</div>';

  AF.summaryHTML = () => {
    const co = AF.checkout(); const t = AF.totals(co.coupon, co.shipping && co.shipping.method);
    return `<h2>Order summary</h2><table class="summary">
      ${AF.cartLines().map((l) => `<tr><td>${l.p.emoji} ${AF.esc(l.p.name)} × ${l.qty}</td><td class="num">${AF.money(l.line)}</td></tr>`).join('')}
      <tr><td colspan="2"><hr style="border:0;border-top:1px solid var(--line)"></td></tr>
      <tr><td>Subtotal</td><td class="num">${AF.money(t.subtotal)}</td></tr>
      ${t.discount ? `<tr><td>Discount (${co.coupon})</td><td class="num">− ${AF.money(t.discount)}</td></tr>` : ''}
      <tr><td>Shipping</td><td class="num">${co.shipping ? AF.money(t.shipping) : '—'}</td></tr>
      <tr><td>VAT 5%</td><td class="num">${AF.money(t.tax)}</td></tr>
      <tr class="total"><td>Total</td><td class="num">${AF.money(t.total)}</td></tr></table>`;
  };

  /** Checkout pages: bounce back to the cart if it's empty. */
  AF.requireCart = () => { if (!AF.cartCount()) { location.href = 'cart.html'; return false; } return true; };

  AF.stepProps = (n, extra) => Object.assign({ checkout_id: AF.checkout().checkout_id || 'unknown', step: n, step_name: AF.STEPS[n - 1] }, extra || {});

  // ---------- Layout: header, footer, event log ----------
  const NAV = [
    ['home', 'index.html', 'Home'], ['shop', 'shop.html', 'Shop'], ['wishlist', 'wishlist.html', 'Wishlist'],
    ['account', 'account.html', 'Account'], ['guide', 'guide.html', 'Event guide'], ['simulator', 'simulator.html', 'Simulator'],
  ];

  AF.layout = (active) => {
    const top = document.createElement('div'); top.className = 'topbar';
    top.innerHTML = `<div class="inner">
      <a class="logo" href="index.html">Ampli<span>Fruit</span></a>
      <nav class="nav">${NAV.map(([k, h, l]) => `<a href="${h}" class="${k === active ? 'active' : ''}">${l}<span data-count="${k}"></span></a>`).join('')}</nav>
      <form class="search" id="searchForm"><input name="q" placeholder="Search fruits…" value="${AF.esc(AF.param('q') || '')}"><button>Search</button></form>
      <span class="who" id="who"></span>
      <a class="cart-pill" href="cart.html">🛒 <span id="cartCount">0</span></a>
    </div>`;
    document.body.prepend(top);
    const banner = document.createElement('div');
    banner.className = 'consent-bar';
    banner.innerHTML = '<span><b>Analytics tracking</b> <span class="small muted">Opt in to send synthetic events to the first-party collector.</span></span><label class="consent-toggle"><input id="analyticsConsent" type="checkbox"> Allow analytics</label><a href="/api/stats" target="_blank" rel="noopener">Collector stats</a>';
    document.body.insertBefore(banner,top.nextSibling);
    const toggle = banner.querySelector('input');
    toggle.checked = FirstParty.consent();
    toggle.onchange = () => {
      FirstParty.setConsent(toggle.checked);
      if (toggle.checked) AF.track('Page Viewed',{page_path:location.pathname});
      else { S.del(LOG_KEY); renderLog(); }
      window.dispatchEvent(new Event('analytics-consent-changed'));
    };
    if (FirstParty.consent()) AF.track('Page Viewed',{page_path:location.pathname});

    top.querySelector('#searchForm').onsubmit = (e) => {
      e.preventDefault(); const q = e.target.q.value.trim(); if (!q) return;
      location.href = 'search.html?q=' + encodeURIComponent(q);
    };

    const foot = document.createElement('footer');
    foot.textContent = 'AmpliFruit first-party tracking lab. Use fictional data only. No real orders or payments.';
    document.body.append(foot);

    const log = document.createElement('div'); log.id = 'evlog';
    log.innerHTML = `<header><span><span class="dot" id="evdot"></span><b>First-party events</b> <span class="p" id="evcount"></span></span>
      <span><a href="#" id="evclear" style="color:#9ca3af">clear</a> · <span id="evtoggle">hide</span></span></header><ul id="evlist"></ul>`;
    document.body.append(log);
    if (S.get('logmin', true)) log.classList.add('min'); // starts collapsed so it never covers buttons
    log.querySelector('header').onclick = (e) => {
      if (e.target.id === 'evclear') { e.preventDefault(); S.set(LOG_KEY, []); renderLog(); return; }
      log.classList.toggle('min'); S.set('logmin', log.classList.contains('min')); renderLog();
    };
    AF.refreshHeader(); renderLog();
  };

  AF.refreshHeader = () => {
    const c = document.getElementById('cartCount'); if (c) c.textContent = AF.cartCount();
    const w = document.querySelector('[data-count="wishlist"]'); if (w) w.textContent = AF.wishlist().length ? ` (${AF.wishlist().length})` : '';
    const who = document.getElementById('who'); const u = AF.user();
    if (who) who.innerHTML = u ? `Hi, ${AF.esc(u.name.split(' ')[0])}` : '<a href="account.html">Sign in</a>';
  };

  function renderLog() {
    const list = document.getElementById('evlist'); if (!list) return;
    const all = logEntries();
    const ok = all.filter((e) => e.status === 'ok').length, err = all.filter((e) => e.status === 'err').length;
    document.getElementById('evcount').textContent = `${ok} accepted${err ? ' · ' + err + ' failed' : ''}`;
    document.getElementById('evdot').className = 'dot ' + (err && all[0] && all[0].status === 'err' ? 'err' : ok ? 'ok' : '');
    document.getElementById('evtoggle').textContent = document.getElementById('evlog').classList.contains('min') ? 'show' : 'hide';
    list.innerHTML = all.map((e) => {
      const mark = e.status === 'ok' ? '<span class="ok">✓ stored</span>' : e.status === 'err' ? `<span class="err">✗ ${AF.esc(e.code)} ${AF.esc(e.msg || '')}</span>` : e.status === 'off' ? '<span class="p">discarded</span>' : '<span class="p">sending…</span>';
      const props = Object.keys(e.props).length ? ' <span class="p">' + AF.esc(JSON.stringify(e.props)) + '</span>' : '';
      return `<li>${mark} <b>${AF.esc(e.name)}</b>${props}<br><span class="p">${AF.esc(e.at)} · ${AF.esc(e.page)}</span></li>`;
    }).join('') || '<li class="p">No events yet. Click around the shop.</li>';
  }
})();
