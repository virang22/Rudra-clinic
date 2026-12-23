const supabaseClient = window.rudraSupabase;

async function requireSignedInSession() {
  if (!supabaseClient) {
    window.location.replace('login.html');
    return false;
  }

  const { data, error } = await supabaseClient.auth.getSession();
  if (error) {
    console.error('Supabase session check failed:', error.message);
    window.location.replace('login.html');
    return false;
  }
  if (!data.session) {
    window.location.replace('login.html');
    return false;
  }
  addSignOutButton();
  return true;
}

function addSignOutButton() {
  const actions = document.querySelector('.actions');
  if (!actions || actions.querySelector('.auth-logout')) return;

  const button = document.createElement('button');
  button.className = 'auth-logout';
  button.type = 'button';
  button.textContent = 'Sign out';
  button.addEventListener('click', async () => {
    button.disabled = true;
    const { error } = await supabaseClient.auth.signOut();
    if (error) {
      console.error('Supabase sign-out failed:', error.message);
      button.disabled = false;
      window.alert('Could not sign out. Please try again.');
      return;
    }
    window.location.replace('login.html');
  });
  actions.appendChild(button);
}

function createAppointmentDialog() {
  const dialog = document.createElement('div');
  dialog.className = 'appointment-dialog';
  dialog.innerHTML = `
    <section class="appointment-dialog__card" role="dialog" aria-modal="true" aria-labelledby="appointmentTitle">
      <button class="appointment-dialog__close" type="button" aria-label="Close">×</button>
      <div class="eyebrow">APPOINTMENT REQUEST</div>
      <h2 id="appointmentTitle">Request a visit</h2>
      <form class="appointment-form">
        <label>Full name<input name="name" autocomplete="name" required></label>
        <label>Phone number<input name="phone" type="tel" autocomplete="tel" required></label>
        <label>Service<select name="service" required><option value="">Select a service</option><option>Skin Care</option><option>Hair Care</option><option>Laser Consultation</option></select></label>
        <label>Preferred date<input name="preferred_date" type="date" required></label>
        <label>Available time<select name="preferred_time" required disabled><option value="">Choose date first</option></select></label>
        <label class="appointment-form__full">Message<textarea name="message" rows="3"></textarea></label>
        <p class="appointment-form__full small">Submitting sends these details to the clinic through WhatsApp.</p>
        <p class="appointment-form__full small">Clinic hours: Monday–Friday, 9:00 AM–1:00 PM and 3:00 PM–8:00 PM. Maximum 2 bookings per slot.</p>
        <p class="appointment-form__error" role="alert"></p>
        <button class="btn primary appointment-form__full" type="submit">Send Request</button>
      </form>
    </section>`;

  document.body.appendChild(dialog);
  const close = () => dialog.remove();
  dialog.querySelector('.appointment-dialog__close').addEventListener('click', close);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close();
  });

  const form = dialog.querySelector('form');
  const errorMessage = dialog.querySelector('.appointment-form__error');
  const submitButton = form.querySelector('button[type="submit"]');
  const dateInput = form.querySelector('input[name="preferred_date"]');
  const timeSelect = form.querySelector('select[name="preferred_time"]');
  let slotLoadVersion = 0;

  function clinicDate() {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
  }

  function formatSlot(time) {
    const [hourText, minute] = time.split(':');
    const hour = Number(hourText);
    return `${hour % 12 || 12}:${minute} ${hour < 12 ? 'AM' : 'PM'}`;
  }

  function isPastSlot(date, time) {
    if (date !== clinicDate()) return false;
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(new Date());
    const values = Object.fromEntries(parts.map((part) => [part.type, Number(part.value)]));
    const nowMinutes = values.hour * 60 + values.minute;
    const [hour, minute] = time.split(':').map(Number);
    return hour * 60 + minute <= nowMinutes;
  }

  async function loadAvailableSlots() {
    const loadVersion = ++slotLoadVersion;
    const selectedDate = dateInput.value;
    timeSelect.replaceChildren(new Option('Choose a time', ''));
    timeSelect.disabled = true;
    errorMessage.textContent = '';
    if (!selectedDate) return;

    const weekday = new Date(`${selectedDate}T00:00:00Z`).getUTCDay();
    if (weekday === 0 || weekday === 6) {
      errorMessage.textContent = 'Appointments are available Monday to Friday only.';
      return;
    }

    let data;
    try {
      const result = await supabaseClient
        .rpc('get_appointment_slot_availability', { slot_date: selectedDate });
      if (result.error) throw result.error;
      data = result.data;
    } catch (error) {
      if (loadVersion !== slotLoadVersion) return;
      console.error('Appointment slot lookup failed:', error);
      errorMessage.textContent = 'Could not load available times. Please try again.';
      return;
    }
    if (loadVersion !== slotLoadVersion) return;

    for (const availableSlot of data || []) {
      const slot = String(availableSlot.preferred_time || '').slice(0, 5);
      if (!/^\d{2}:\d{2}$/.test(slot)) continue;
      const remaining = Math.max(0, Number(availableSlot.remaining_slots) || 0);
      const past = isPastSlot(selectedDate, slot);
      const option = new Option(
        `${formatSlot(slot)}${past ? ' — Past' : remaining === 0 ? ' — Fully booked' : ` — ${remaining} slot${remaining === 1 ? '' : 's'} left`}`,
        slot
      );
      option.disabled = remaining === 0 || past;
      timeSelect.add(option);
    }
    timeSelect.disabled = false;
    if (!Array.from(timeSelect.options).some((option) => option.value && !option.disabled)) {
      errorMessage.textContent = 'No appointment times are available on this date.';
    }
  }

  dateInput.min = clinicDate();
  dateInput.addEventListener('change', loadAvailableSlots);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorMessage.textContent = '';
    submitButton.disabled = true;
    submitButton.textContent = 'Sending...';

    const values = new FormData(form);
    const appointment = {
      name: String(values.get('name')).trim(),
      phone: String(values.get('phone')).trim(),
      service: String(values.get('service')),
      preferred_date: String(values.get('preferred_date')),
      preferred_time: String(values.get('preferred_time')),
      message: String(values.get('message')).trim() || null
    };

    try {
      const { error } = await supabaseClient.from('appointments').insert(appointment);
      if (error) throw error;

      const whatsappText = encodeURIComponent([
        'Hello Rudra Clinic, I submitted an appointment request.',
        `Name: ${appointment.name}`,
        `Phone: ${appointment.phone}`,
        `Service: ${appointment.service}`,
        `Preferred date: ${appointment.preferred_date}`,
        `Preferred time: ${formatSlot(appointment.preferred_time)}`,
        appointment.message ? `Message: ${appointment.message}` : null
      ].filter(Boolean).join('\n'));
      const whatsappUrl = `https://wa.me/918980708036?text=${whatsappText}`;
      window.location.assign(whatsappUrl);
    } catch (error) {
      console.error('Appointment submission failed:', error);
      errorMessage.textContent = error.message || 'Could not send your request. Please try again.';
      submitButton.disabled = false;
      submitButton.textContent = 'Send Request';
    }
  });

  return dialog;
}

async function initializeClinicPage() {
  const signedIn = await requireSignedInSession();
  if (!signedIn) return;

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href*="wa.me/918980708036"]');
    if (!link) return;
    event.preventDefault();
    createAppointmentDialog();
  });
}

initializeClinicPage();
