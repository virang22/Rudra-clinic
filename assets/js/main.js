if (!sessionStorage.getItem('rudraClinicLogin')) {
 window.location.replace('login.html');
}

const langBtn=document.getElementById('langBtn');
const menuBtn=document.getElementById('menuBtn');
const navLinks=document.getElementById('navLinks');

langBtn.addEventListener('click',()=>{
 const gu=langBtn.textContent.trim()==='ગુજરાતી';
 document.documentElement.lang=gu?'gu':'en';
 langBtn.textContent=gu?'English':'ગુજરાતી';
 document.querySelectorAll('[data-en]').forEach(el=>{
  el.textContent=gu?el.dataset.gu:el.dataset.en;
 });
});

menuBtn.addEventListener('click',()=>navLinks.classList.toggle('open'));
navLinks.querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>navLinks.classList.remove('open')));

document.getElementById('year').textContent=new Date().getFullYear();
document.getElementById('logoutBtn').addEventListener('click',()=>{
 sessionStorage.removeItem('rudraClinicLogin');
 window.location.replace('login.html');
});

const modal=document.createElement('div');
modal.className='modal';
modal.innerHTML=`
<div class="modal-box" role="dialog" aria-modal="true">
 <button class="modal-close" type="button" aria-label="Close">×</button>
 <div class="eyebrow">APPOINTMENT REQUEST</div>
 <h2>Let us know how to reach you.</h2>
 <form class="booking-form" id="bookingForm">
  <label>Full name<input name="name" required></label>
  <label>Phone number<input name="phone" required></label>
  <label>Service<select name="service" required><option value="">Select a service</option><option>Skin Care</option><option>Hair Care</option><option>Laser Consultation</option></select></label>
  <label>Preferred date<input name="date" type="date"></label>
  <label class="full">Message<textarea name="message" rows="3"></textarea></label>
  <button class="btn primary" type="submit">Send Request</button>
 </form>
</div>`;
document.body.appendChild(modal);

const closeModal=()=>modal.classList.remove('open');
document.querySelectorAll('[data-book]').forEach(button=>button.addEventListener('click',()=>modal.classList.add('open')));
modal.querySelector('.modal-close').addEventListener('click',closeModal);
modal.addEventListener('click',event=>{if(event.target===modal)closeModal();});

document.getElementById('bookingForm').addEventListener('submit',event=>{
 event.preventDefault();
 const data=new FormData(event.currentTarget);
 const text=encodeURIComponent(`Hello Rudra Clinic, I would like to book an appointment.\nName: ${data.get('name')}\nPhone: ${data.get('phone')}\nService: ${data.get('service')}\nDate: ${data.get('date')||'Not selected'}\nMessage: ${data.get('message')||'-'}`);
 const box=modal.querySelector('.modal-box');
 box.innerHTML=`<button class="modal-close" type="button" aria-label="Close">×</button><div class="success"><strong>Request ready</strong><p>Continue on WhatsApp to send your appointment request.</p><a class="btn primary" href="https://wa.me/918980708036?text=${text}" target="_blank" rel="noopener">Send on WhatsApp</a></div>`;
 box.querySelector('.modal-close').addEventListener('click',closeModal);
});
