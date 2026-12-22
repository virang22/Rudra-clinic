require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');

const app = express();
const port = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

const appointmentSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  phone: { type: String, required: true, trim: true },
  service: { type: String, required: true },
  date: String,
  message: String,
  status: { type: String, default: 'pending' }
}, { timestamps: true });

const Appointment = mongoose.model('Appointment', appointmentSchema);
let mongoConnected = false;
const inMemoryAppointments = [];

app.get('/api/health', (_req, res) => res.json({ status: 'ok', database: mongoConnected ? 'mongodb' : 'memory' }));

app.post('/api/appointments', async (req, res) => {
  try {
    if (mongoConnected) {
      const appointment = await Appointment.create(req.body);
      return res.status(201).json({ message: 'Appointment request received', id: appointment._id });
    }
    const appointment = { _id: String(Date.now()), ...req.body, status: 'pending', createdAt: new Date() };
    inMemoryAppointments.unshift(appointment);
    return res.status(201).json({ message: 'Appointment request received', id: appointment._id });
  } catch (error) {
    res.status(400).json({ message: 'Could not save appointment', error: error.message });
  }
});

app.get('/api/appointments', async (_req, res) => {
  try {
    if (mongoConnected) {
      const appointments = await Appointment.find().sort({ createdAt: -1 });
      return res.json(appointments);
    }
    return res.json(inMemoryAppointments);
  } catch (error) {
    res.status(500).json({ message: 'Could not load appointments' });
  }
});

async function start() {
  const mongoUri = process.env.MONGODB_URI;
  if (!mongoUri) {
    console.warn('MONGODB_URI is not set. Backend is running, but database operations need a MongoDB connection.');
  } else {
    await mongoose.connect(mongoUri);
    mongoConnected = true;
    console.log('Connected to MongoDB');
  }
  app.listen(port, () => console.log(`Rudra Clinic API listening on http://localhost:${port}`));
}

start().catch((error) => {
  console.error('Could not start server:', error.message);
  process.exit(1);
});
