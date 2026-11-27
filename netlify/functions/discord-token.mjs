// Swaps the one-time code from Discord's sign-in for an access token.
// Runs on Netlify, so the client secret never reaches the browser.
// Set DISCORD_CLIENT_ID and DISCORD_CLIENT_SECRET in Netlify → Site configuration → Environment variables.
export default async (req) => {
  if (req.method !== 'POST') return new Response('POST only', { status: 405 });
  let code;
  try { ({ code } = await req.json()); } catch (e) {}
  if (typeof code !== 'string' || code.length > 200) return Response.json({ error: 'missing code' }, { status: 400 });
  const { DISCORD_CLIENT_ID: id, DISCORD_CLIENT_SECRET: secret } = process.env;
  if (!id || !secret) return Response.json({ error: 'server not configured' }, { status: 500 });
  const r = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: id, client_secret: secret, grant_type: 'authorization_code', code }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) return Response.json({ error: 'discord refused the code' }, { status: 400 });
  return Response.json({ access_token: j.access_token });
};

export const config = { path: '/api/discord-token' };
