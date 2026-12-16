'use strict';

/* ---------- Konfigurasi ---------- */
const STORE_KEY = 'stokpintar.v2';
const DAY = 864e5;
const FREE_HISTORY = 30;
const PLAN_LIMIT = { free: 20, pro: 500, bisnis: Infinity };
const TABS = {
  beranda: ['Beranda', '🏠'], produk: ['Produk', '📦'], kasir: ['Kasir', '🧾'],
  laporan: ['Laporan', '📊'], paket: ['Paket', '⭐'],
};
const PLANS = [
  { key: 'free', name: 'Gratis', price: 'Rp0', feats: ['Maks. 20 produk', 'Catat penjualan', 'Pantau stok & peringatan', 'Riwayat 30 transaksi'] },
  { key: 'pro', name: 'Pro', price: 'Rp29.000/bulan', feats: ['Hingga 500 produk', 'Riwayat transaksi lengkap', 'Laporan detail', 'Ekspor data CSV'] },
  { key: 'bisnis', name: 'Bisnis', price: 'Rp49.000/bulan', feats: ['Produk tanpa batas', 'Semua fitur Pro', 'Bantuan setup & kustomisasi'] },
];

/* ---------- Data & penyimpanan ---------- */
const sum = (a, f) => a.reduce((t, x) => t + f(x), 0);
const SEED_PRODUCTS = [
  { id: 1, name: 'Beras 5 kg', price: 68000, stock: 12, min: 5 },
  { id: 2, name: 'Minyak goreng 1 L', price: 18000, stock: 3, min: 5 },
  { id: 3, name: 'Gula pasir 1 kg', price: 16500, stock: 20, min: 6 },
  { id: 4, name: 'Telur 1 kg', price: 28000, stock: 2, min: 4 },
  { id: 5, name: 'Kopi sachet', price: 2000, stock: 60, min: 20 },
  { id: 6, name: 'Mi instan', price: 3500, stock: 40, min: 15 },
];

function seedSales() {
  const picks = [[1, 1], [3, 2], [6, 5], [5, 4], [4, 2], [2, 3]];
  const out = [];
  for (let d = 6, id = 1; d >= 0; d--) {
    for (let i = 0; i < 2 + (d % 3); i++, id++) {
      const items = [picks[(d + i) % 6], picks[(d + i + 2) % 6]].map(([pid, qty]) => {
        const p = SEED_PRODUCTS.find((x) => x.id === pid);
        return { name: p.name, qty, price: p.price };
      });
      out.push({ id, ts: Date.now() - d * DAY - i * 36e5, items, total: sum(items, (x) => x.qty * x.price) });
    }
  }
  return out.sort((a, b) => b.ts - a.ts);
}

function load() { try { return JSON.parse(localStorage.getItem(STORE_KEY)); } catch { return null; } }
function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* abaikan */ } }

const state = load() || { plan: 'free', nextId: 7, products: SEED_PRODUCTS, sales: seedSales() };
const ui = { tab: 'beranda', cart: [], paid: '', q: '', filter: 'all', period: '7' };

/* ---------- Helper ---------- */
const $ = (s) => document.querySelector(s);
const short = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + 'jt' : n >= 1e3 ? Math.round(n / 1e3) + 'rb' : n || '');
const rp = (n) => 'Rp' + Number(n).toLocaleString('id-ID');
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
const byId = (id) => state.products.find((p) => p.id === id);
const isLow = (p) => p.stock <= p.min;
const isFree = () => state.plan === 'free';
const dayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
const inPeriod = (s, per) => per === 'all' || s.ts >= dayStart() - (per === 'today' ? 0 : 6) * DAY;
const cartTotal = () => sum(ui.cart, (c) => c.qty * byId(c.id).price);
const fmtDate = (ts) => new Date(ts).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });

let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg; el.style.display = 'block';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.style.display = 'none'), 2800);
}

function openDialog(html) { $('#dlg').innerHTML = html; $('#dlg').showModal(); }
const closeDialog = () => $('#dlg').close();

/* ---------- Logika bisnis ---------- */
function saveProduct(data, id) {
  if (id) Object.assign(byId(id), data);
  else if (state.products.length >= PLAN_LIMIT[state.plan]) {
    toast('Batas produk paket Gratis tercapai. Upgrade di menu Paket.');
    return false;
  } else state.products.push({ id: state.nextId++, ...data });
  save(); toast(id ? 'Produk diperbarui' : 'Produk ditambahkan');
  return true;
}

function addToCart(id, delta = 1) {
  const p = byId(id), line = ui.cart.find((c) => c.id === id);
  const qty = (line ? line.qty : 0) + delta;
  if (qty > p.stock) return toast(`Stok ${p.name} hanya sisa ${p.stock}`);
  if (qty < 1) ui.cart = ui.cart.filter((c) => c.id !== id);
  else if (line) line.qty = qty;
  else ui.cart.push({ id, qty });
  drawCart();
}

function checkout() {
  if (!ui.cart.length) return toast('Keranjang masih kosong');
  const total = cartTotal(), paid = ui.paid === '' ? total : Number(ui.paid);
  if (paid < total) return toast('Uang diterima kurang ' + rp(total - paid));
  const items = ui.cart.map((c) => {
    const p = byId(c.id); p.stock -= c.qty;
    return { name: p.name, qty: c.qty, price: p.price };
  });
  state.sales.unshift({ id: Date.now(), ts: Date.now(), items, total });
  save();
  toast(paid > total ? `Tersimpan. Kembalian ${rp(paid - total)}` : 'Transaksi tersimpan, stok berkurang otomatis');
  render('kasir');
}

function exportCsv() {
  if (isFree()) return toast('Ekspor data tersedia di paket Pro dan Bisnis');
  const q = (v) => `"${String(v).replace(/"/g, '""')}"`;
  const rows = state.sales.flatMap((s) => s.items.map((i) =>
    [s.id, new Date(s.ts).toISOString(), q(i.name), i.price, i.qty, i.price * i.qty].join(',')));
  const blob = new Blob(['Transaksi,Waktu,Produk,Harga,Jumlah,Subtotal\n' + rows.join('\n')], { type: 'text/csv' });
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'penjualan-stokpintar.csv' });
  a.click(); URL.revokeObjectURL(a.href);
}

function weekData() {
  return Array.from({ length: 7 }, (_, i) => {
    const t = dayStart() - (6 - i) * DAY;
    return {
      label: new Date(t).toLocaleDateString('id-ID', { weekday: 'short' }),
      total: sum(state.sales.filter((s) => s.ts >= t && s.ts < t + DAY), (s) => s.total),
    };
  });
}

function topProducts() {
  const map = {};
  state.sales.forEach((s) => s.items.forEach((i) => (map[i.name] = (map[i.name] || 0) + i.qty)));
  return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 5);
}

/* ---------- Tampilan ---------- */
const stat = (icon, label, value, cls = '') =>
  `<div class="card stat"><span class="ico">${icon}</span><div><div class="muted">${label}</div><div class="big ${cls}">${value}</div></div></div>`;
const empty = (text) => `<p class="muted empty">${text}</p>`;

const views = {
  beranda() {
    const today = state.sales.filter((s) => inPeriod(s, 'today'));
    const lows = state.products.filter(isLow), week = weekData();
    const max = Math.max(...week.map((d) => d.total), 1), top = topProducts();
    return `
      <section class="hero">
        <div><h1>Halo, Faiz 👋</h1><p>${new Date().toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long' })} · ringkasan usaha Anda</p></div>
        <button class="btn" data-action="go" data-tab="kasir">+ Catat penjualan</button>
      </section>
      <div class="grid stats">
        ${stat('💰', 'Penjualan hari ini', rp(sum(today, (s) => s.total)))}
        ${stat('🧾', 'Transaksi hari ini', today.length)}
        ${stat('📦', 'Jumlah produk', state.products.length)}
        ${stat('⚠️', 'Stok menipis', lows.length, lows.length ? 'warn' : '')}
      </div>
      <div class="card"><h2>Penjualan 7 hari terakhir</h2><div class="chart">
        ${week.map((d, i) => `<div class="bar ${i === 6 ? 'today' : ''}" title="${rp(d.total)}"><em>${short(d.total)}</em><div class="track"><span style="height:${Math.round((d.total / max) * 100)}%"></span></div><small>${d.label}</small></div>`).join('')}
      </div></div>
      <div class="grid two">
        <div class="card"><h2>Perlu diisi ulang</h2>${lows.length ? lows.map((p) => `
          <div class="line"><div><b>${esc(p.name)}</b><div class="warn">sisa ${p.stock}</div></div>
          <button class="btn sm" data-action="restock" data-id="${p.id}">Isi stok</button></div>`).join('') : empty('Semua stok aman 👍')}</div>
        <div class="card"><h2>Terlaris</h2>${top.length ? top.map(([n, q], i) =>
          `<div class="line"><span><span class="rank">${i + 1}</span>${esc(n)}</span><b>${q} terjual</b></div>`).join('') : empty('Belum ada penjualan.')}</div>
      </div>`;
  },

  produk() {
    return `
      <h1>Produk</h1>
      <div class="toolbar">
        <input id="q" type="search" placeholder="Cari produk…" value="${esc(ui.q)}" aria-label="Cari produk">
        <select id="flt" aria-label="Filter stok">
          <option value="all">Semua stok</option>
          <option value="low" ${ui.filter === 'low' ? 'selected' : ''}>Stok menipis</option>
        </select>
        <button class="btn" data-action="add-product">+ Tambah produk</button>
      </div>
      <div class="card tw"><table>
        <thead><tr><th>Nama</th><th>Harga</th><th>Stok</th><th></th></tr></thead><tbody id="plist"></tbody>
      </table></div>`;
  },

  kasir() {
    return `
      <h1>Kasir</h1>
      <div class="pos">
        <div><input id="q" type="search" placeholder="Cari produk…" aria-label="Cari produk"><div id="pgrid" class="tiles"></div></div>
        <div class="card cart"><h2>Keranjang</h2><div id="cart"></div></div>
      </div>`;
  },

  laporan() {
    const list = state.sales.filter((s) => inPeriod(s, ui.period));
    const shown = isFree() ? list.slice(0, FREE_HISTORY) : list;
    const opt = ([v, l]) => `<option value="${v}" ${ui.period === v ? 'selected' : ''}>${l}</option>`;
    return `
      <h1>Laporan</h1>
      <div class="toolbar">
        <select id="per" aria-label="Periode">${[['today', 'Hari ini'], ['7', '7 hari terakhir'], ['all', 'Semua']].map(opt).join('')}</select>
        <button class="btn alt" data-action="export">Ekspor CSV ${isFree() ? '🔒' : ''}</button>
      </div>
      <div class="grid stats">
        ${stat('💰', 'Omzet', rp(sum(list, (s) => s.total)))}
        ${stat('🧾', 'Transaksi', list.length)}
        ${stat('🛒', 'Barang terjual', sum(list, (s) => sum(s.items, (i) => i.qty)))}
      </div>
      <div class="card tw"><table>
        <thead><tr><th>Waktu</th><th>Barang</th><th>Total</th></tr></thead>
        <tbody>${shown.map((s) => `<tr><td>${fmtDate(s.ts)}</td><td>${esc(s.items.map((i) => `${i.name} x${i.qty}`).join(', '))}</td><td>${rp(s.total)}</td></tr>`).join('')
          || `<tr><td colspan="3">${empty('Belum ada transaksi pada periode ini.')}</td></tr>`}</tbody>
      </table>${isFree() && list.length > FREE_HISTORY ? '<p class="muted">Paket Gratis menampilkan 30 transaksi terakhir.</p>' : ''}</div>`;
  },

  paket() {
    const limit = PLAN_LIMIT[state.plan], pct = Number.isFinite(limit) ? Math.min(100, (state.products.length / limit) * 100) : 0;
    return `
      <h1>Paket</h1>
      <div class="card"><b>Pemakaian produk</b>
        <div class="meter"><span style="width:${pct}%"></span></div>
        <p class="muted">${state.products.length} / ${Number.isFinite(limit) ? limit : 'tanpa batas'} produk</p></div>
      <div class="grid">${PLANS.map((p) => `
        <div class="card plan ${state.plan === p.key ? 'current' : ''}">
          <h2>${p.name}</h2><div class="big">${p.price}</div>
          <ul>${p.feats.map((f) => `<li>${f}</li>`).join('')}</ul>
          ${state.plan === p.key ? '<span class="badge">Paket aktif</span>' : `<button class="btn" data-action="set-plan" data-plan="${p.key}">Pilih ${p.name}</button>`}
        </div>`).join('')}</div>
      <p class="muted">Mode demo: perpindahan paket belum melalui pembayaran.</p>`;
  },
};

/* ---------- Render ---------- */
function render(tab = ui.tab) {
  if (tab !== ui.tab) Object.assign(ui, { q: '', filter: 'all' });
  ui.tab = tab;
  if (tab === 'kasir') Object.assign(ui, { cart: [], paid: '' });
  $('#nav').innerHTML = Object.entries(TABS).map(([k, [label, icon]]) =>
    `<button class="${k === tab ? 'on' : ''}" data-action="go" data-tab="${k}"><span>${icon}</span>${label}</button>`).join('');
  $('#plan').textContent = 'Paket ' + PLANS.find((p) => p.key === state.plan).name;
  $('#v').innerHTML = views[tab]();
  if (tab === 'produk') drawRows();
  if (tab === 'kasir') { drawTiles(); drawCart(); }
  window.scrollTo(0, 0);
}

function visibleProducts() {
  const q = ui.q.trim().toLowerCase();
  return state.products
    .filter((p) => p.name.toLowerCase().includes(q) && (ui.filter === 'all' || isLow(p)))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function drawRows() {
  const list = visibleProducts();
  $('#plist').innerHTML = list.map((p) => `
    <tr><td class="nm"><span class="av">${esc(p.name[0])}</span>${esc(p.name)}</td><td>${rp(p.price)}</td>
    <td><span class="pill ${isLow(p) ? 'low' : ''}">${p.stock}</span></td>
    <td class="acts">
      <button class="btn ghost sm" data-action="restock" data-id="${p.id}">+ Stok</button>
      <button class="btn ghost sm" data-action="edit-product" data-id="${p.id}">Ubah</button>
      <button class="btn ghost sm" data-action="delete-product" data-id="${p.id}">Hapus</button>
    </td></tr>`).join('') || `<tr><td colspan="4">${empty('Produk tidak ditemukan. Coba kata lain atau tambah produk baru.')}</td></tr>`;
}

function drawTiles() {
  const list = visibleProducts();
  $('#pgrid').innerHTML = list.map((p) => `
    <button class="tile" data-action="add" data-id="${p.id}" ${p.stock ? '' : 'disabled'}>
      <b>${esc(p.name)}</b><span>${rp(p.price)}</span>
      <small class="${isLow(p) ? 'warn' : 'muted'}">${p.stock ? 'stok ' + p.stock : 'habis'}</small>
    </button>`).join('') || empty('Produk tidak ditemukan.');
}

function drawCart() {
  const total = cartTotal();
  $('#cart').innerHTML = ui.cart.length ? `
    ${ui.cart.map((c) => { const p = byId(c.id); return `
      <div class="line"><div><b>${esc(p.name)}</b><div class="muted">${rp(p.price)}</div></div>
      <div class="qty"><button data-action="dec" data-id="${c.id}" aria-label="Kurangi">−</button><span>${c.qty}</span>
      <button data-action="inc" data-id="${c.id}" aria-label="Tambah">+</button></div></div>`; }).join('')}
    <div class="total"><span>Total</span><b>${rp(total)}</b></div>
    <label for="paid">Uang diterima</label>
    <div class="paid"><input id="paid" type="number" min="0" value="${ui.paid}"><button class="btn ghost sm" data-action="exact">Uang pas</button></div>
    <p id="change" class="muted"></p>
    <button class="btn block" data-action="checkout">Simpan transaksi</button>`
    : empty('Keranjang kosong. Ketuk produk untuk menambahkannya.');
  drawChange();
}

function drawChange() {
  const el = $('#change');
  if (!el) return;
  const diff = Number(ui.paid) - cartTotal();
  el.textContent = ui.paid === '' ? 'Kosongkan jika uang pas.' : diff >= 0 ? 'Kembalian ' + rp(diff) : 'Kurang ' + rp(-diff);
}

/* ---------- Dialog ---------- */
function productDialog(id) {
  const p = byId(id) || { name: '', price: '', stock: '', min: 5 };
  openDialog(`
    <form data-form="product" data-id="${id || ''}">
      <h2>${id ? 'Ubah' : 'Tambah'} produk</h2>
      <label for="pn">Nama barang</label><input id="pn" value="${esc(p.name)}" required>
      <div class="two-col">
        <div><label for="pp">Harga (Rp)</label><input id="pp" type="number" min="0" value="${p.price}" required></div>
        <div><label for="ps">Stok</label><input id="ps" type="number" min="0" value="${p.stock}" required></div>
      </div>
      <label for="pm">Beri peringatan saat stok ≤</label><input id="pm" type="number" min="0" value="${p.min}" required>
      <div class="actions"><button type="button" class="btn ghost" data-action="close">Batal</button><button class="btn">Simpan</button></div>
    </form>`);
}

function restockDialog(id) {
  const p = byId(id);
  openDialog(`
    <form data-form="restock" data-id="${id}">
      <h2>Isi stok</h2><p class="muted">${esc(p.name)} · stok saat ini ${p.stock}</p>
      <label for="rq">Jumlah barang masuk</label><input id="rq" type="number" min="1" value="10" required>
      <div class="actions"><button type="button" class="btn ghost" data-action="close">Batal</button><button class="btn">Tambah stok</button></div>
    </form>`);
}

/* ---------- Event ---------- */
const actions = {
  go: (el) => render(el.dataset.tab),
  theme: () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem('stokpintar.theme', next); } catch { /* abaikan */ }
  },
  'add-product': () => productDialog(),
  'edit-product': (el) => productDialog(Number(el.dataset.id)),
  restock: (el) => restockDialog(Number(el.dataset.id)),
  'delete-product': (el) => {
    const p = byId(Number(el.dataset.id));
    if (!confirm(`Hapus "${p.name}"?`)) return;
    state.products = state.products.filter((x) => x !== p);
    save(); toast('Produk dihapus'); drawRows();
  },
  add: (el) => addToCart(Number(el.dataset.id)),
  inc: (el) => addToCart(Number(el.dataset.id), 1),
  dec: (el) => addToCart(Number(el.dataset.id), -1),
  exact: () => { ui.paid = String(cartTotal()); drawCart(); },
  checkout,
  export: exportCsv,
  'set-plan': (el) => { state.plan = el.dataset.plan; save(); toast('Paket diubah'); render('paket'); },
  close: closeDialog,
};

document.addEventListener('click', (e) => {
  if (e.target === $('#dlg')) return closeDialog(); // klik di luar dialog
  const el = e.target.closest('[data-action]');
  if (el && actions[el.dataset.action]) actions[el.dataset.action](el);
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'q') { ui.q = e.target.value; ui.tab === 'kasir' ? drawTiles() : drawRows(); }
  if (e.target.id === 'paid') { ui.paid = e.target.value; drawChange(); }
});

document.addEventListener('change', (e) => {
  if (e.target.id === 'flt') { ui.filter = e.target.value; drawRows(); }
  if (e.target.id === 'per') { ui.period = e.target.value; render('laporan'); }
});

document.addEventListener('submit', (e) => {
  e.preventDefault();
  const { form, id } = e.target.dataset, num = (s) => Number($(s).value);
  if (form === 'product') {
    const data = { name: $('#pn').value.trim(), price: num('#pp'), stock: num('#ps'), min: num('#pm') };
    if (!saveProduct(data, Number(id))) return closeDialog();
  } else if (form === 'restock') {
    const p = byId(Number(id)); p.stock += num('#rq');
    save(); toast(`Stok ${p.name} menjadi ${p.stock}`);
  }
  closeDialog();
  render();
});

/* ---------- Mulai ---------- */
try {
  const saved = localStorage.getItem('stokpintar.theme');
  document.documentElement.dataset.theme = saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
} catch { document.documentElement.dataset.theme = 'light'; }
render('beranda');
