if (!window.supabase || !window.RUDRA_SUPABASE_URL || !window.RUDRA_SUPABASE_PUBLISHABLE_KEY) {
  throw new Error('Supabase client configuration is missing.');
}

window.rudraSupabase = window.supabase.createClient(
  window.RUDRA_SUPABASE_URL,
  window.RUDRA_SUPABASE_PUBLISHABLE_KEY
);
