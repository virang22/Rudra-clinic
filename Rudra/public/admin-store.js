const api = location.origin;
let token = sessionStorage.getItem('rudra-admin-token') || '';

document.getElementById('loginForm').addEventListener('submit', async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.target));
  const response = await fetch(`${api}/api/admin/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  const result = await response.json();
  if (!response.ok) return document.getElementById('loginError').textContent = result.message;
  token = result.token;
  sessionStorage.setItem('rudra-admin-token', token);
  document.getElementById('login').hidden = true;
  document.getElementById('dashboard').hidden = false;
  loadAdmin();
});

document.getElementById('productForm').addEventListener('submit', async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.target));
  data.price = Number(data.price);
  data.discount = Number(data.discount);
  data.stock = Number(data.stock);
  data.images = [data.images];
  const response = await fetch(`${api}/api/admin/products`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(data) });
  if (response.ok) {
    event.target.reset();
    loadAdmin();
  }
});

async function loadAdmin() {
  const [products, orders] = await Promise.all([
    fetch(`${api}/api/products`).then(r => r.json()),
    fetch(`${api}/api/admin/orders`, { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json())
  ]);
  document.getElementById('products').innerHTML = `<table><thead><tr><th>Name</th><th>Category</th><th>Price</th><th>Stock</th></tr></thead><tbody>${products.map(p => `<tr><td>${p.name}</td><td>${p.category}</td><td>Rs. ${p.price}</td><td>${p.stock}</td></tr>`).join('')}</tbody></table>`;
  document.getElementById('orders').innerHTML = `<table><thead><tr><th>Invoice</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead><tbody>${orders.map(o => `<tr><td>${o.invoiceNumber}</td><td>${o.customer.name}</td><td>Rs. ${o.total}</td><td><select onchange="updateStatus('${o._id}',this.value)">${['Pending','Confirmed','Packed','Shipped','Delivered','Cancelled','Refunded'].map(s => `<option ${s === o.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table>`;
}

async function updateStatus(id, status) {
  await fetch(`${api}/api/admin/orders/${id}/status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ status }) });
}

if (token) {
  document.getElementById('login').hidden = true;
  document.getElementById('dashboard').hidden = false;
  loadAdmin();
}
