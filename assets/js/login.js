if (sessionStorage.getItem('rudraClinicLogin')) {
 window.location.replace('index.html');
}

const langBtn=document.getElementById('langBtn');
const menuBtn=document.getElementById('menuBtn');
const navLinks=document.getElementById('navLinks');
if (langBtn) {
 langBtn.addEventListener('click',()=>{
  const gu=langBtn.textContent.trim()==='ગુજરાતી';
  document.documentElement.lang=gu?'gu':'en';
  langBtn.textContent=gu?'English':'ગુજરાતી';
  document.querySelectorAll('[data-en]').forEach(el=>{
   el.textContent=gu?el.dataset.gu:el.dataset.en;
  });
 });
}
if (menuBtn && navLinks) {
 menuBtn.addEventListener('click',()=>navLinks.classList.toggle('open'));
 navLinks.querySelectorAll('a').forEach(link=>link.addEventListener('click',()=>navLinks.classList.remove('open')));
}
const year=document.getElementById('year');
if(year) year.textContent=new Date().getFullYear();

const form=document.getElementById('loginForm');
const error=document.getElementById('loginError');
const submit=form.querySelector('button[type="submit"]');
const password=document.getElementById('password');

document.getElementById('togglePassword').addEventListener('click',()=>{
 const visible=password.type==='text';
 password.type=visible?'password':'text';
 document.getElementById('togglePassword').textContent=visible?'Show':'Hide';
});

form.addEventListener('submit',event=>{
 event.preventDefault();
 error.textContent='';
 submit.disabled=true;
 submit.textContent='Signing in...';

 const data=new FormData(form);
 const username=String(data.get('username')).trim();
 const pass=String(data.get('password'));

 setTimeout(()=>{
  if (username.toLowerCase()==='admin' && pass==='rudra2026') {
   sessionStorage.setItem('rudraClinicLogin','admin');
   window.location.replace('index.html');
   return;
  }
  error.textContent='Invalid username or password.';
  submit.disabled=false;
  submit.textContent='Sign In';
 },500);
});
