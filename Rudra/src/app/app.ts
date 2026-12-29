import { Component, inject, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';

@Component({
  imports: [FormsModule],
  selector: 'app-root',
  styleUrl: './app.css',
  templateUrl: './app.html',
})
export class App implements OnDestroy {
  private http = inject(HttpClient);
  private socialInterval?: ReturnType<typeof setInterval>;
  instagramActive = false;
  language: 'en' | 'gu' = 'en';
  menuOpen = false;
  bookingOpen = false;
  submitting = false;
  success = false;
  form = {
    name: '',
    phone: '',
    service: '',
    date: '',
    message: ''
  };

  services = [
    { icon: '✦', title: 'Skin Care', gujarati: 'ત્વચાની સંભાળ', text: 'Personalised consultation for acne, pigmentation, allergies and everyday skin health.', guText: 'મુહાંસા, રંગછટા, એલર્જી અને રોજિંદા ત્વચા સ્વાસ્થ્ય માટે વ્યક્તિગત પરામર્શ.', page: 'skin.html' },
    { icon: '⌁', title: 'Hair Care', gujarati: 'વાળની સંભાળ', text: 'Assessment and care plans for hair fall, dandruff and scalp concerns.', guText: 'વાળ ખરવા, ખરજવું અને માથાની ત્વચાની સમસ્યાઓ માટે મૂલ્યાંકન અને કાળજી યોજના.', page: 'hair.html' },
    { icon: '◌', title: 'Laser Care', gujarati: 'લેસર સંભાળ', text: 'Guidance on suitable laser services and safe, informed treatment options.', guText: 'યોગ્ય લેસર સેવાઓ અને સલામત સારવાર વિકલ્પો વિશે માર્ગદર્શન.', page: 'laser.html' }
  ];

  constructor() {
    this.socialInterval = setInterval(() => {
      this.instagramActive = !this.instagramActive;
    }, 2000);
  }

  ngOnDestroy() {
    if (this.socialInterval) clearInterval(this.socialInterval);
  }

  toggleLanguage() {
    this.language = this.language === 'en' ? 'gu' : 'en';
  }

  openBooking() {
    this.bookingOpen = true;
    this.success = false;
  }

  closeBooking() {
    this.bookingOpen = false;
  }

  submitBooking() {
    if (!this.form.name || !this.form.phone || !this.form.service) return;
    this.submitting = true;
    this.http.post<{ message: string }>('http://localhost:3000/api/appointments', this.form).subscribe({
      next: () => {
        this.submitting = false;
        this.success = true;
        this.form = { name: '', phone: '', service: '', date: '', message: '' };
      },
      error: () => {
        this.submitting = false;
        const text = encodeURIComponent(`Hello Rudra Clinic, I would like to book an appointment. Name: ${this.form.name}, Phone: ${this.form.phone}, Service: ${this.form.service}`);
        window.open(`https://wa.me/918980708036?text=${text}`, '_blank');
      }
    });
  }
}
