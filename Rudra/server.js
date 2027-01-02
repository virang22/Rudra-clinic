require('dotenv').config();

const path = require('path');
const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const PDFDocument = require('pdfkit');
const { OAuth2Client } = require('google-auth-library');

const app = express();
const port = process.env.PORT || 3000;
const jwtSecret = process.env.JWT_SECRET;
const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClient = googleClientId ? new OAuth2Client(googleClientId) : null;
const publicDir = path.join(__dirname, 'dist', 'clinic-app', 'browser');

app.use(cors({ origin: process.env.CORS_ORIGIN?.split(',').map(value => value.trim()).filter(Boolean) || true }));
app.use(express.json({ limit: '2mb' }));

const productSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  description: { type: String, required: true },
  category: { type: String, required: true, enum: ['Skin', 'Hair', 'Laser'] },
  price: { type: Number, required: true, min: 0 },
  discount: { type: Number, default: 0, min: 0, max: 100 },
  stock: { type: Number, required: true, min: 0 },
  images: [{ type: String, required: true }],
  active: { type: Boolean, default: true }
}, { timestamps: true });

const customerSchema = new mongoose.Schema({
  googleId: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  email: { type: String, required: true, lowercase: true, trim: true },
  addresses: [{
    name: String,
    phone: String,
    email: String,
    address: String,
    pinCode: String,
    city: String,
    state: { type: String, default: 'Gujarat' }
  }],
  wishlist: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Product' }]
}, { timestamps: true });

const orderSchema = new mongoose.Schema({
  invoiceNumber: { type: String, required: true, unique: true },
  invoiceToken: { type: String, required: true },
  customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'Customer' },
  customer: {
    name: { type: String, required: true },
    phone: { type: String, required: true },
    email: { type: String, required: true },
    address: { type: String, required: true },
    pinCode: { type: String, required: true },
    state: { type: String, required: true }
  },
  items: [{
    product: { type: mongoose.Schema.Types.ObjectId, ref: 'Product', required: true },
    name: String,
    price: Number,
    discount: Number,
    quantity: { type: Number, required: true, min: 1 }
  }],
  subtotal: { type: Number, required: true },
  discountAmount: { type: Number, default: 0 },
  deliveryCharge: { type: Number, required: true },
  total: { type: Number, required: true },
  couponCode: String,
  paymentMethod: { type: String, enum: ['cod', 'upi'], required: true },
  paymentStatus: { type: String, enum: ['pending', 'verified', 'failed'], default: 'pending' },
  status: { type: String, enum: ['Pending', 'Confirmed', 'Packed', 'Shipped', 'Delivered', 'Cancelled', 'Refunded'], default: 'Pending' }
}, { timestamps: true });

const couponSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true, uppercase: true },
  type: { type: String, enum: ['percent', 'fixed'], required: true },
  value: { type: Number, required: true, min: 0 },
  minOrder: { type: Number, default: 0 },
  maxDiscount: Number,
  expiresAt: Date,
  active: { type: Boolean, default: true }
});

const appointmentSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, required: true, trim: true },
  service: { type: String, required: true },
  date: String,
  message: String,
  status: { type: String, default: 'pending' }
}, { timestamps: true });

const Product = mongoose.model('Product', productSchema);
const Customer = mongoose.model('Customer', customerSchema);
const Order = mongoose.model('Order', orderSchema);
const Coupon = mongoose.model('Coupon', couponSchema);
const Appointment = mongoose.model('Appointment', appointmentSchema);

const inMemoryAppointments = [];
let mongoConnected = false;

function requireMongo(res) {
  if (mongoConnected) return true;
  res.status(503).json({ message: 'Database is unavailable. Configure MONGODB_URI.' });
  return false;
}

function createToken(payload, expiresIn = '7d') {
  if (!jwtSecret) throw new Error('JWT_SECRET is not configured');
  return jwt.sign(payload, jwtSecret, { expiresIn });
}

function auth(requiredRole) {
  return (req, res, next) => {
    const header = req.headers.authorization;
    if (!jwtSecret || !header?.startsWith('Bearer ')) return res.status(401).json({ message: 'Authentication required' });
    try {
      req.user = jwt.verify(header.slice(7), jwtSecret);
      if (requiredRole && req.user.role !== requiredRole) return res.status(403).json({ message: 'Forbidden' });
      next();
    } catch {
      res.status(401).json({ message: 'Invalid or expired authentication token' });
    }
  };
}

function normalizeIndianPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return digits;
}

function validateGujaratAddress(address) {
  const pinCode = String(address.pinCode || '');
  const gujaratPin = /^3[0-9]{5}$/;
  return gujaratPin.test(pinCode);
}

function calculateDeliveryCharge(subtotal) {
  return subtotal >= 999 ? 0 : 79;
}

async function verifyGoogleToken(idToken) {
  if (!googleClient || !googleClientId) throw new Error('Google sign-in is not configured');
  const ticket = await googleClient.verifyIdToken({ idToken, audience: googleClientId });
  const payload = ticket.getPayload();
  if (!payload?.sub || !payload.email) throw new Error('Invalid Google account');
  return payload;
}

function buildInvoiceDocument(order, res) {
  const doc = new PDFDocument({ margin: 48 });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${order.invoiceNumber}.pdf"`);
  doc.pipe(res);
  doc.fontSize(20).text(process.env.BUSINESS_NAME || 'Rudra Clinic', { align: 'left' });
  doc.fontSize(10).text(process.env.BUSINESS_ADDRESS || '');
  doc.text(`Phone: ${process.env.BUSINESS_PHONE || ''}`);
  doc.text(`Email: ${process.env.BUSINESS_EMAIL || ''}`);
  doc.moveDown();
  doc.fontSize(16).text('INVOICE', { align: 'right' });
  doc.fontSize(10).text(`Invoice No: ${order.invoiceNumber}`, { align: 'right' });
  doc.text(`Date: ${new Date(order.createdAt).toLocaleDateString('en-IN')}`, { align: 'right' });
  doc.moveDown();
  doc.text(`Bill To: ${order.customer.name}`);
  doc.text(order.customer.address);
  doc.text(`PIN: ${order.customer.pinCode}`);
  doc.text(`Phone: ${order.customer.phone}`);
  doc.text(`Email: ${order.customer.email}`);
  doc.moveDown();
  doc.text('Item', 48, doc.y, { continued: true, width: 240 });
  doc.text('Qty', { continued: true, width: 45 });
  doc.text('Price', { continued: true, width: 70 });
  doc.text('Amount');
  order.items.forEach(item => {
    const amount = item.price * (1 - item.discount / 100) * item.quantity;
    doc.text(item.name, 48, doc.y, { continued: true, width: 240 });
    doc.text(String(item.quantity), { continued: true, width: 45 });
    doc.text(`Rs. ${item.price.toFixed(2)}`, { continued: true, width: 70 });
    doc.text(`Rs. ${amount.toFixed(2)}`);
  });
  doc.moveDown();
  doc.text(`Subtotal: Rs. ${order.subtotal.toFixed(2)}`, { align: 'right' });
  doc.text(`Discount: Rs. ${order.discountAmount.toFixed(2)}`, { align: 'right' });
  doc.text(`Delivery: Rs. ${order.deliveryCharge.toFixed(2)}`, { align: 'right' });
  doc.fontSize(12).text(`Total: Rs. ${order.total.toFixed(2)}`, { align: 'right' });
  doc.fontSize(9).moveDown().text('Non-GST invoice. No GST is charged.');
  doc.end();
}

app.get('/api/health', (_req, res) => res.json({ status: 'ok', database: mongoConnected ? 'mongodb' : 'unavailable' }));
app.get('/api/public-config', (_req, res) => res.json({
  googleClientId: googleClientId || '',
  businessName: process.env.BUSINESS_NAME || 'Rudra Clinic',
  deliveryState: 'Gujarat',
  paymentMethods: ['cod']
}));

app.post('/api/appointments', async (req, res) => {
  try {
    if (!requireMongo(res)) return;
    const appointment = await Appointment.create(req.body);
    res.status(201).json({ message: 'Appointment request received', id: appointment._id });
  } catch (error) {
    res.status(400).json({ message: 'Could not save appointment', error: error.message });
  }
});

app.get('/api/appointments', auth('admin'), async (_req, res) => {
  if (!requireMongo(res)) return;
  res.json(await Appointment.find().sort({ createdAt: -1 }));
});

app.get('/api/products', async (req, res) => {
  if (!requireMongo(res)) return;
  const query = { active: true };
  if (req.query.category) query.category = req.query.category;
  if (req.query.search) query.$or = [
    { name: new RegExp(String(req.query.search), 'i') },
    { description: new RegExp(String(req.query.search), 'i') }
  ];
  const sort = req.query.sort === 'price-low' ? { price: 1 } :
    req.query.sort === 'price-high' ? { price: -1 } :
      req.query.sort === 'name' ? { name: 1 } : { createdAt: -1 };
  const products = await Product.find(query).sort(sort);
  res.json(products);
});

app.get('/api/products/:id', async (req, res) => {
  if (!requireMongo(res)) return;
  const product = await Product.findById(req.params.id);
  if (!product || !product.active) return res.status(404).json({ message: 'Product not found' });
  res.json(product);
});

app.post('/api/admin/login', async (req, res) => {
  if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD_HASH) {
    return res.status(503).json({ message: 'Admin authentication is not configured' });
  }
  if (req.body.email?.toLowerCase() !== process.env.ADMIN_EMAIL.toLowerCase()) {
    return res.status(401).json({ message: 'Invalid credentials' });
  }
  const valid = await bcrypt.compare(String(req.body.password || ''), process.env.ADMIN_PASSWORD_HASH);
  if (!valid) return res.status(401).json({ message: 'Invalid credentials' });
  res.json({ token: createToken({ role: 'admin', email: process.env.ADMIN_EMAIL }) });
});

app.post('/api/auth/google', async (req, res) => {
  if (!requireMongo(res)) return;
  try {
    const payload = await verifyGoogleToken(req.body.idToken);
    let customer = await Customer.findOne({ googleId: payload.sub });
    if (!customer) customer = await Customer.create({ googleId: payload.sub, name: payload.name, email: payload.email });
    res.json({ token: createToken({ role: 'customer', customerId: customer._id }), customer });
  } catch (error) {
    res.status(401).json({ message: error.message });
  }
});

app.post('/api/coupons/validate', async (req, res) => {
  if (!requireMongo(res)) return;
  const coupon = await Coupon.findOne({ code: String(req.body.code || '').toUpperCase(), active: true });
  if (!coupon || (coupon.expiresAt && coupon.expiresAt < new Date())) return res.status(404).json({ message: 'Invalid coupon' });
  const subtotal = Number(req.body.subtotal || 0);
  if (subtotal < coupon.minOrder) return res.status(400).json({ message: `Minimum order is Rs. ${coupon.minOrder}` });
  const raw = coupon.type === 'percent' ? subtotal * coupon.value / 100 : coupon.value;
  const discount = Math.min(raw, coupon.maxDiscount || raw);
  res.json({ code: coupon.code, discount: Math.min(discount, subtotal) });
});

app.post('/api/orders', async (req, res) => {
  if (!requireMongo(res)) return;
  const { items = [], customer = {}, couponCode, paymentMethod = 'cod' } = req.body;
  if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ message: 'Cart is empty' });
  if (!['cod', 'upi'].includes(paymentMethod)) return res.status(400).json({ message: 'Invalid payment method' });
  if (!validateGujaratAddress(customer)) return res.status(400).json({ message: 'We currently deliver within Gujarat only' });
  if (!customer.name || normalizeIndianPhone(customer.phone).length !== 10 || !customer.email || !customer.address || !customer.pinCode) {
    return res.status(400).json({ message: 'Complete customer and delivery details are required' });
  }
  const productIds = items.map(item => item.product);
  const products = await Product.find({ _id: { $in: productIds }, active: true });
  const productMap = new Map(products.map(product => [String(product._id), product]));
  let subtotal = 0;
  const orderItems = [];
  for (const item of items) {
    const product = productMap.get(String(item.product));
    const quantity = Number(item.quantity);
    if (!product || !Number.isInteger(quantity) || quantity < 1) return res.status(400).json({ message: 'Invalid product or quantity' });
    if (quantity > product.stock) return res.status(400).json({ message: `Only ${product.stock} units available for ${product.name}` });
    const price = product.price * (1 - product.discount / 100);
    subtotal += price * quantity;
    orderItems.push({ product: product._id, name: product.name, price: product.price, discount: product.discount, quantity });
  }
  let discountAmount = 0;
  if (couponCode) {
    const coupon = await Coupon.findOne({ code: String(couponCode).toUpperCase(), active: true });
    if (coupon && (!coupon.expiresAt || coupon.expiresAt >= new Date()) && subtotal >= coupon.minOrder) {
      const raw = coupon.type === 'percent' ? subtotal * coupon.value / 100 : coupon.value;
      discountAmount = Math.min(raw, coupon.maxDiscount || raw, subtotal);
    }
  }
  const deliveryCharge = calculateDeliveryCharge(subtotal);
  const total = Math.round((subtotal - discountAmount + deliveryCharge) * 100) / 100;
  const invoiceNumber = `RC-${new Date().getFullYear()}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const order = await Order.create({
    invoiceNumber,
    invoiceToken: crypto.randomBytes(24).toString('hex'),
    customerId: req.user?.customerId,
    customer: { ...customer, phone: normalizeIndianPhone(customer.phone), state: 'Gujarat' },
    items: orderItems,
    subtotal: Math.round(subtotal * 100) / 100,
    discountAmount: Math.round(discountAmount * 100) / 100,
    deliveryCharge,
    total,
    couponCode: couponCode || undefined,
    paymentMethod,
    paymentStatus: paymentMethod === 'cod' ? 'pending' : 'pending'
  });
  for (const item of orderItems) await Product.updateOne({ _id: item.product }, { $inc: { stock: -item.quantity } });
  res.status(201).json(order);
});

app.post('/api/admin/products', auth('admin'), async (req, res) => {
  if (!requireMongo(res)) return;
  const product = await Product.create(req.body);
  res.status(201).json(product);
});

app.put('/api/admin/products/:id', auth('admin'), async (req, res) => {
  if (!requireMongo(res)) return;
  const product = await Product.findByIdAndUpdate(req.params.id, req.body, { new: true, runValidators: true });
  if (!product) return res.status(404).json({ message: 'Product not found' });
  res.json(product);
});

app.delete('/api/admin/products/:id', auth('admin'), async (req, res) => {
  if (!requireMongo(res)) return;
  await Product.findByIdAndUpdate(req.params.id, { active: false });
  res.status(204).end();
});

app.get('/api/admin/orders', auth('admin'), async (_req, res) => {
  if (!requireMongo(res)) return;
  res.json(await Order.find().sort({ createdAt: -1 }));
});

app.patch('/api/admin/orders/:id/status', auth('admin'), async (req, res) => {
  if (!requireMongo(res)) return;
  const statuses = ['Pending', 'Confirmed', 'Packed', 'Shipped', 'Delivered', 'Cancelled', 'Refunded'];
  if (!statuses.includes(req.body.status)) return res.status(400).json({ message: 'Invalid order status' });
  const order = await Order.findByIdAndUpdate(req.params.id, { status: req.body.status }, { new: true });
  if (!order) return res.status(404).json({ message: 'Order not found' });
  res.json(order);
});

app.get('/api/orders/:id/invoice', auth('customer'), async (req, res) => {
  if (!requireMongo(res)) return;
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: 'Order not found' });
  if (String(order.customerId || '') !== String(req.user.customerId)) return res.status(403).json({ message: 'Forbidden' });
  buildInvoiceDocument(order, res);
});

app.get('/api/orders/:id/invoice-public/:token', async (req, res) => {
  if (!requireMongo(res)) return;
  const order = await Order.findById(req.params.id);
  if (!order || order.invoiceToken !== req.params.token) return res.status(404).json({ message: 'Invoice not found' });
  buildInvoiceDocument(order, res);
});

app.get('/api/customer/profile', auth('customer'), async (req, res) => {
  if (!requireMongo(res)) return;
  const customer = await Customer.findById(req.user.customerId).populate('wishlist');
  if (!customer) return res.status(404).json({ message: 'Customer not found' });
  res.json(customer);
});

app.put('/api/customer/profile', auth('customer'), async (req, res) => {
  if (!requireMongo(res)) return;
  const customer = await Customer.findById(req.user.customerId);
  if (!customer) return res.status(404).json({ message: 'Customer not found' });
  if (Array.isArray(req.body.addresses)) customer.addresses = req.body.addresses;
  if (Array.isArray(req.body.wishlist)) customer.wishlist = req.body.wishlist;
  await customer.save();
  res.json(customer);
});

app.get('/api/customer/orders', auth('customer'), async (req, res) => {
  if (!requireMongo(res)) return;
  const orders = await Order.find({ customerId: req.user.customerId }).sort({ createdAt: -1 });
  res.json(orders);
});

app.use(express.static(publicDir));
app.get('/{*splat}', (_req, res) => res.sendFile(path.join(publicDir, 'index.html')));

async function start() {
  const mongoUri = process.env.MONGODB_URI;
  if (mongoUri) {
    await mongoose.connect(mongoUri);
    mongoConnected = true;
    console.log('Connected to MongoDB');
  } else {
    console.warn('MONGODB_URI is not set. API ecommerce endpoints require MongoDB.');
  }
  app.listen(port, () => console.log(`Rudra Clinic API listening on http://localhost:${port}`));
}

start().catch(error => {
  console.error('Could not start server:', error.message);
  process.exit(1);
});
