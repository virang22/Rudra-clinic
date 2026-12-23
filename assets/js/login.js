const form = document.getElementById('loginForm');
const errorMessage = document.getElementById('loginError');
const submitButton = document.getElementById('googleSignIn');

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
  window.location.replace('index.html');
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
