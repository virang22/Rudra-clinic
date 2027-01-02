const api = location.origin;
const supabase = window.rudraSupabase;
const state = {
  products: [],
  cart: JSON.parse(localStorage.getItem('rudra-cart') || '[]'),
  wishlist: JSON.parse(localStorage.getItem('rudra-wishlist') || '[]'),
  customerToken: localStorage.getItem('rudra-customer-token') || '',
  customer: null
};

const money = value => `Rs. ${Number(value || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
const el = id => document.getElementById(id);

supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_IN' && session?.user) {
    supabase.from('store_customers').upsert({
      id: session.user.id,
      name: session.user.user_metadata.full_name || 'Customer',
      email: session.user.email
    });
  }
});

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
    let query = supabase.from('store_products').select('*').eq('active', true);
    if (search) query = query.or(`name.ilike.%${search}%,description.ilike.%${search}%`);
    if (category) query = query.eq('category', category);
    query = sort === 'price-low' ? query.order('price', { ascending: true }) :
      sort === 'price-high' ? query.order('price', { ascending: false }) :
        sort === 'name' ? query.order('name') : query.order('created_at', { ascending: false });
    const { data, error } = await query;
    if (error) throw error;
    state.products = data || [];
    renderProducts();
  } catch (error) {
    el('products').textContent = error.message;
  }
}

function productCard(product) {
  const price = product.price * (1 - product.discount / 100);
  return `<article class="product-card">
    <a href="#product/${product.id}"><img src="${product.images[0]}" alt="${escapeHtml(product.name)}"></a>
    <div class="product-card__body">
      <span class="eyebrow">${escapeHtml(product.category)}</span>
      <h2>${escapeHtml(product.name)}</h2>
      <p>${escapeHtml(product.description)}</p>
      <div class="price">${money(price)} ${product.discount_percent ? `<del>${money(product.price)}</del>` : ''}</div>
      <div class="card-actions">
        <button onclick="addToCart('${product.id}')">Add to Cart</button>
        <button class="secondary-btn" onclick="toggleWishlist('${product.id}')">♡</button>
      </div>
    </div>
  </article>`;
}

function renderProducts() {
  el('products').innerHTML = state.products.length ? state.products.map(productCard).join('') : '<p>No products found.</p>';
}

async function renderProduct(id) {
  const { data: product, error } = await supabase.from('store_products').select('*').eq('id', id).eq('active', true).maybeSingle();
  if (error || !product) {
    el('productDetail').textContent = 'Product not found';
    return;
  }
  const price = product.price * (1 - product.discount_percent / 100);
  el('productDetail').innerHTML = `<div class="checkout-grid">
    <img src="${product.images[0]}" alt="${escapeHtml(product.name)}" style="width:100%;border-radius:14px">
    <div><div class="eyebrow">${escapeHtml(product.category)}</div><h1>${escapeHtml(product.name)}</h1>
      <div class="price">${money(price)}</div><p>${escapeHtml(product.description)}</p>
      <p>Stock: ${product.stock}</p>
      <div class="card-actions"><button onclick="addToCart('${product.id}')">Add to Cart</button>
      <button onclick="buyNow('${product.id}')">Buy Now</button></div></div></div>`;
}

function addToCart(id) {
  const product = state.products.find(item => item._id === id);
  if (!product) return;
  const existing = state.cart.find(item => item.product === id);
  if (existing) existing.quantity = Math.min(existing.quantity + 1, product.stock);
  else state.cart.push({ product: id, name: product.name, price: product.price, discount: product.discount_percent, image: product.images[0], quantity: 1 });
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
  syncWishlist(id, index < 0);
  message(index >= 0 ? 'Removed from wishlist' : 'Added to wishlist');
}

async function syncWishlist(productId, add) {
  const userResult = await supabase.auth.getUser();
  const userId = userResult.data.user?.id;
  if (!userId) return;
  if (add) {
    await supabase.from('store_wishlist').upsert({ customer_id: userId, product_id: productId });
  } else {
    await supabase.from('store_wishlist').delete().eq('customer_id', userId).eq('product_id', productId);
  }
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
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      location.href = '/login.html';
      return;
    }
    const items = state.cart.map(item => ({ product_id: item.product, quantity: item.quantity }));
    const { data: orderId, error } = await supabase.rpc('place_store_order', {
      p_customer_name: data.name,
      p_customer_phone: data.phone,
      p_customer_email: data.email,
      p_delivery_address: data.address,
      p_pin_code: pin,
      p_items: items,
      p_coupon_code: data.couponCode || null
    });
    if (error) throw error;
    const { data: order, error: orderError } = await supabase
      .from('store_orders')
      .select('*')
      .eq('id', orderId)
      .single();
    if (orderError) throw orderError;
    state.cart = [];
    saveCart();
    el('checkout').innerHTML = `<div class="summary"><h1>Order placed</h1><p>Invoice: ${escapeHtml(order.invoice_number)}</p><p>Non-GST COD order. Downloadable PDF invoice is available from your order history.</p><p><a href="#account">View order history</a> · <a href="#shop">Continue shopping</a></p></div>`;
  } catch (error) {
    message(error.message);
  }
});

async function renderAccount() {
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) {
    el('accountBox').innerHTML = '<p>Sign in with Google to save addresses and view order history.</p><a class="primary-btn" href="/login.html">Continue with Google</a>';
    return;
  }
  const user = sessionData.session.user;
  const { data: profile } = await supabase.from('store_customers').select('*').eq('id', user.id).maybeSingle();
  const { data: orders } = await supabase.from('store_orders').select('id,invoice_number,total,status,created_at').eq('customer_id', user.id).order('created_at', { ascending: false });
  el('accountBox').innerHTML = `<h2>${escapeHtml(profile?.name || user.user_metadata.full_name)}</h2><p>${escapeHtml(profile?.email || user.email)}</p><h3>Order history</h3>${(orders || []).map(order => `<p>${escapeHtml(order.invoice_number)} — ${money(order.total)} — ${escapeHtml(order.status)}</p>`).join('') || '<p>No orders yet.</p>'}`;
}

async function renderWishlist() {
  const userResult = await supabase.auth.getUser();
  const userId = userResult.data.user?.id;
  const { data: wishlistRows } = userId
    ? await supabase.from('store_wishlist').select('product_id').eq('customer_id', userId)
    : { data: [] };
  const ids = (wishlistRows || []).map(row => row.product_id);
  el('wishlistItems').innerHTML = state.products.filter(product => ids.includes(product.id)).map(productCard).join('') || '<p>No saved products.</p>';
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
