const api = location.origin;
const state = {
  products: [],
  cart: JSON.parse(localStorage.getItem('rudra-cart') || '[]'),
  wishlist: JSON.parse(localStorage.getItem('rudra-wishlist') || '[]'),
  customerToken: localStorage.getItem('rudra-customer-token') || '',
  customer: null
};

const money = value => `Rs. ${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const el = id => document.getElementById(id);

function message(text) {
  el('message').textContent = text;
  setTimeout(() => { el('message').textContent = ''; }, 5000);
}

function saveCart() {
  localStorage.setItem('rudra-cart', JSON.stringify(state.cart));
  el('cartCount').textContent = state.cart.reduce((sum, item) => sum + item.quantity, 0);
}

function showPage(page) {
  document.querySelectorAll('.page-section').forEach(section => section.classList.toggle('active', section.id === page));
  if (page === 'cart') renderCart();
  if (page === 'checkout') renderCheckoutSummary();
  if (page === 'wishlist') renderWishlist();
  if (page === 'account') renderAccount();
  if (page === 'policy') renderPolicy();
}

async function loadProducts() {
  const params = new URLSearchParams();
  const search = el('search').value.trim();
  const category = el('category').value;
  const sort = el('sort').value;
  if (search) params.set('search', search);
  if (category) params.set('category', category);
  if (sort) params.set('sort', sort);
  try {
    const response = await fetch(`${api}/api/products?${params}`);
    if (!response.ok) throw new Error('Products are unavailable');
    state.products = await response.json();
    renderProducts();
  } catch (error) {
    el('products').textContent = error.message;
  }
}

function productCard(product) {
  const price = product.price * (1 - product.discount / 100);
  return `<article class="product-card">
    <a href="#product/${product._id}"><img src="${product.images[0]}" alt="${escapeHtml(product.name)}"></a>
    <div class="product-card__body">
      <span class="eyebrow">${escapeHtml(product.category)}</span>
      <h2>${escapeHtml(product.name)}</h2>
      <p>${escapeHtml(product.description)}</p>
      <div class="price">${money(price)} ${product.discount ? `<del>${money(product.price)}</del>` : ''}</div>
      <div class="card-actions">
        <button onclick="addToCart('${product._id}')">Add to Cart</button>
        <button class="secondary-btn" onclick="toggleWishlist('${product._id}')">♡</button>
      </div>
    </div>
  </article>`;
}

function renderProducts() {
  el('products').innerHTML = state.products.length ? state.products.map(productCard).join('') : '<p>No products found.</p>';
}

async function renderProduct(id) {
  const response = await fetch(`${api}/api/products/${id}`);
  if (!response.ok) {
    el('productDetail').textContent = 'Product not found';
    return;
  }
  const product = await response.json();
  const price = product.price * (1 - product.discount / 100);
  el('productDetail').innerHTML = `<div class="checkout-grid">
    <img src="${product.images[0]}" alt="${escapeHtml(product.name)}" style="width:100%;border-radius:14px">
    <div><div class="eyebrow">${escapeHtml(product.category)}</div><h1>${escapeHtml(product.name)}</h1>
      <div class="price">${money(price)}</div><p>${escapeHtml(product.description)}</p>
      <p>Stock: ${product.stock}</p>
      <div class="card-actions"><button onclick="addToCart('${product._id}')">Add to Cart</button>
      <button onclick="buyNow('${product._id}')">Buy Now</button></div></div></div>`;
}

function addToCart(id) {
  const product = state.products.find(item => item._id === id);
  if (!product) return;
  const existing = state.cart.find(item => item.product === id);
  if (existing) existing.quantity = Math.min(existing.quantity + 1, product.stock);
  else state.cart.push({ product: id, name: product.name, price: product.price, discount: product.discount, image: product.images[0], quantity: 1 });
  saveCart();
  message('Added to cart');
}

function buyNow(id) {
  addToCart(id);
  location.hash = 'checkout';
}

function toggleWishlist(id) {
  const index = state.wishlist.indexOf(id);
  if (index >= 0) state.wishlist.splice(index, 1);
  else state.wishlist.push(id);
  localStorage.setItem('rudra-wishlist', JSON.stringify(state.wishlist));
  message(index >= 0 ? 'Removed from wishlist' : 'Added to wishlist');
}

function cartSubtotal() {
  return state.cart.reduce((sum, item) => sum + item.price * (1 - item.discount / 100) * item.quantity, 0);
}

function renderCart() {
  el('cartItems').innerHTML = state.cart.length ? state.cart.map(item => `<div class="cart-row">
    <img src="${item.image}" alt="${escapeHtml(item.name)}"><div><strong>${escapeHtml(item.name)}</strong><div>${money(item.price * (1 - item.discount / 100))}</div></div>
    <input type="number" min="1" value="${item.quantity}" onchange="updateQuantity('${item.product}', this.value)">
    <button class="secondary-btn" onclick="removeCart('${item.product}')">Remove</button>
  </div>`).join('') : '<p>Your cart is empty.</p>';
  const subtotal = cartSubtotal();
  el('cartSummary').innerHTML = state.cart.length ? `<h2>Subtotal: ${money(subtotal)}</h2><a class="primary-btn" href="#checkout">Continue to Checkout</a>` : '';
}

function updateQuantity(id, quantity) {
  const item = state.cart.find(entry => entry.product === id);
  if (!item) return;
  item.quantity = Math.max(1, Number(quantity) || 1);
  saveCart();
  renderCart();
}

function removeCart(id) {
  state.cart = state.cart.filter(item => item.product !== id);
  saveCart();
  renderCart();
}

async function renderCheckoutSummary() {
  const subtotal = cartSubtotal();
  const delivery = subtotal >= 999 ? 0 : 79;
  el('checkoutSummary').innerHTML = `<h2>Order summary</h2><p>Subtotal: ${money(subtotal)}</p><p>Delivery: ${money(delivery)}</p><p><strong>Total: ${money(subtotal + delivery)}</strong></p><p>Non-GST order. Delivery within Gujarat only.</p>`;
}

el('checkoutForm').addEventListener('submit', async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.target));
  const pin = String(data.pinCode);
  if (!/^3[0-9]{5}$/.test(pin)) return message('Delivery is currently available within Gujarat PIN codes only.');
  if (!state.cart.length) return message('Your cart is empty.');
  try {
    const response = await fetch(`${api}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ customer: data, items: state.cart, couponCode: data.couponCode, paymentMethod: 'cod' })
    });
    const order = await response.json();
    if (!response.ok) throw new Error(order.message || 'Could not place order');
    state.cart = [];
    saveCart();
    const invoiceUrl = `${api}/api/orders/${order._id}/invoice-public/${order.invoiceToken}`;
    el('checkout').innerHTML = `<div class="summary"><h1>Order placed</h1><p>Invoice: ${escapeHtml(order.invoiceNumber)}</p><a class="primary-btn" href="${invoiceUrl}" target="_blank">Download Invoice</a><p><a href="#shop">Continue shopping</a></p></div>`;
  } catch (error) {
    message(error.message);
  }
});

async function renderAccount() {
  el('accountBox').innerHTML = state.customerToken ? '<p>Loading account…</p>' : '<p>Google sign-in is required for saved addresses and order history.</p><div id="googleSignIn"></div>';
  if (!state.customerToken) {
    const config = await fetch(`${api}/api/public-config`).then(response => response.json());
    if (!config.googleClientId) return;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.onload = () => google.accounts.id.initialize({
      client_id: config.googleClientId,
      callback: async credential => {
        const response = await fetch(`${api}/api/auth/google`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: credential.credential })
        });
        const result = await response.json();
        if (!response.ok) return message(result.message);
        state.customerToken = result.token;
        localStorage.setItem('rudra-customer-token', result.token);
        state.customer = result.customer;
        renderAccount();
      }
    });
    document.head.appendChild(script);
    setTimeout(() => google.accounts.id.renderButton(el('googleSignIn'), { theme: 'outline', size: 'large' }), 500);
  } else {
    const response = await fetch(`${api}/api/customer/profile`, { headers: { Authorization: `Bearer ${state.customerToken}` } });
    if (response.ok) {
      state.customer = await response.json();
      el('accountBox').innerHTML = `<h2>${escapeHtml(state.customer.name)}</h2><p>${escapeHtml(state.customer.email)}</p><h3>Saved addresses</h3><pre>${escapeHtml(JSON.stringify(state.customer.addresses || [], null, 2))}</pre>`;
    }
  }
}

function renderWishlist() {
  el('wishlistItems').innerHTML = state.products.filter(product => state.wishlist.includes(product._id)).map(productCard).join('') || '<p>No saved products.</p>';
}

function renderPolicy() {
  el('policyContent').innerHTML = `<h2>Privacy Policy</h2><p>We collect the details required to fulfil and support your order. We do not sell customer data.</p><h2>Terms and Conditions</h2><p>Orders are confirmed after stock and delivery checks.</p><h2>Shipping Policy</h2><p>Delivery is currently limited to Gujarat. Delivery charges are shown before order confirmation.</p><h2>Return and Refund Policy</h2><p>Contact Rudra Clinic for return or refund eligibility. Refund status can be tracked through order support.</p>`;
}

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[character]));
}

function route() {
  const hash = location.hash.slice(1) || 'shop';
  const [page, id] = hash.split('/');
  showPage(page);
  if (page === 'product' && id) renderProduct(id);
}

window.addEventListener('hashchange', route);
el('search').addEventListener('input', loadProducts);
el('category').addEventListener('change', loadProducts);
el('sort').addEventListener('change', loadProducts);
saveCart();
loadProducts();
route();
