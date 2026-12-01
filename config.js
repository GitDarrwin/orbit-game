/* ORBIT config: party mode connects players through Supabase Realtime.
   1. Create a free project at https://supabase.com
   2. Project Settings → API: copy the Project URL and the "anon public" key below.
   The anon key is meant to be public (it ships in every Supabase web app). Keep Row Level
   Security enabled on any database tables you add later. */
window.ORBIT_CONFIG = {
  supabaseUrl: 'https://hegvylarpaxwdclpjibb.supabase.co',
  supabaseKey: 'sb_publishable_Q1gZN21wCirzdGCoO-64lw_IDxVN3XX',
  // Optional second free project just for party-race positions (the chattiest traffic), so a busy race can't
  // affect party rooms or Last Call. Leave empty to use the project above for everything.
  raceSupabaseUrl: 'https://btszylmdjbaeddqdcafp.supabase.co',
  raceSupabaseKey: 'sb_publishable_vmhix_mwk8Z7jyyz1XDDuw_8cJwDf0U',
  raceInDiscord: true,    // set true after adding the "/supabase-race" URL mapping in the Discord Developer Portal
  // Discord Activity: the Application ID from discord.com/developers (public, safe to commit).
  // The client SECRET never goes here: it lives in Netlify's environment variables.
  discordClientId: '1576583208005279835'
};
