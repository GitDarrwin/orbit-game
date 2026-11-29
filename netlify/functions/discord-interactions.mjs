// Discord's Interactions Endpoint: makes the "Play now!" button open ORBIT.
// Set https://<your-site>/api/discord-interactions as the Interactions Endpoint URL in the Discord portal.
import { createPublicKey, verify } from 'node:crypto';

const ED25519_SPKI_PREFIX = Buffer.from('302a300506032b6570032100', 'hex');
export function validSignature(publicKeyHex, signatureHex, timestamp, body){
  try {
    const key = createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, Buffer.from(publicKeyHex, 'hex')]), format: 'der', type: 'spki' });
    return verify(null, Buffer.from(timestamp + body), key, Buffer.from(signatureHex, 'hex'));
  } catch (e) { return false; }
}

export default async (req) => {
  const pk = process.env.DISCORD_PUBLIC_KEY, sig = req.headers.get('x-signature-ed25519'), ts = req.headers.get('x-signature-timestamp');
  const body = await req.text();
  if (!pk || !sig || !ts || !validSignature(pk, sig, ts, body)) return new Response('invalid request signature', { status: 401 });
  const i = JSON.parse(body);
  if (i.type === 1) return Response.json({ type: 1 });                                   // PING (Discord checks the URL)
  if (i.type === 3 && i.data && i.data.custom_id === 'orbit_play') return Response.json({ type: 12 });   // button: LAUNCH_ACTIVITY
  if (i.type === 2) return Response.json({ type: 12 });                                  // a launch command
  return Response.json({ type: 4, data: { content: 'Unknown action', flags: 64 } });
};

export const config = { path: '/api/discord-interactions' };
