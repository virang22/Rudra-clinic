const form = document.getElementById('loginForm');
const errorMessage = document.getElementById('loginError');
const submitButton = document.getElementById('googleSignIn');
const allowedEmails = (window.RUDRA_ALLOWED_GOOGLE_EMAILS || []).map((email) => email.toLowerCase());
const previousLoginError = sessionStorage.getItem('clinicLoginError');

if (previousLoginError) {
  errorMessage.textContent = previousLoginError;
  sessionStorage.removeItem('clinicLoginError');
}

function isClinicGoogleAccount(email) {
  return Boolean(email && allowedEmails.includes(email.toLowerCase()));
}

async function redirectIfSignedIn() {
  if (!window.rudraSupabase) {
    errorMessage.textContent = 'Login service is unavailable. Please reload the page.';
    return;
  }

  const { data, error } = await window.rudraSupabase.auth.getSession();
  if (error) {
    errorMessage.textContent = 'Could not verify your session. Please try again.';
    console.error('Supabase session check failed:', error.message);
    return;
  }
  if (!data.session) return;

  if (isClinicGoogleAccount(data.session.user.email)) {
    window.location.replace('index.html');
    return;
  }

  const { error: signOutError } = await window.rudraSupabase.auth.signOut();
  if (signOutError) console.error('Supabase sign-out failed:', signOutError.message);
  errorMessage.textContent = 'This Google account is not authorized for the clinic.';
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  errorMessage.textContent = '';
  submitButton.disabled = true;
  submitButton.textContent = 'Connecting to Google...';

  try {
    const { error } = await window.rudraSupabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: new URL('index.html', window.location.href).href,
        queryParams: { prompt: 'select_account' }
      }
    });

    if (error) errorMessage.textContent = error.message;
  } catch (error) {
    console.error('Google sign-in failed:', error);
    errorMessage.textContent = 'Could not connect to Google sign-in. Please try again.';
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = 'Continue with Google';
  }
});

redirectIfSignedIn();
