// Discord Activity support. Only runs when ORBIT is opened inside Discord (as an Activity);
// on the normal website this file does nothing and the Discord SDK is never loaded.
//
// Inside Discord it:
//   - routes Supabase (party mode) through Discord's proxy
//   - signs the player in with Discord and uses their name for party mode
//   - keeps their Discord status up to date ("Daily #4 · 5/8 launches · 312 pts")
(function(){
  const q = new URLSearchParams(location.search);
  const IN_DISCORD = (q.has('frame_id') && q.has('instance_id')) || /\.discordsays\.com$/.test(location.hostname);
  window.IN_DISCORD = IN_DISCORD;
  if (!IN_DISCORD) return;
  document.documentElement.classList.add('in-discord');

  const CFG = window.ORBIT_CONFIG || {};
  const D = window.DISCORD = { sdk: null, user: null, live: false, sent: '', sentAt: 0, mode: '', start: Date.now() };

  const ordinal = n => n + (['th','st','nd','rd'][(n % 100 - 20) % 10] || ['th','st','nd','rd'][n % 100] || 'th');
  const packName = id => { try { return (DATA.packs[id] || DATA.packs.all).name; } catch(e){ return 'Everything'; } };

  // what the player is doing right now, as Discord status lines
  function describe(){
    if (typeof LC !== 'undefined' && LC.on && LC.V){ const me = LC.V.players.find(p => p.id === LC.me), n = LC.V.players.filter(p => !p.bot).length;
      if (me) return { mode: 'lastcall', details: n > 1 ? `Last Call · ${n} at the table` : 'Last Call · bluffing at the bar',
        state: me.alive ? `Round ${Math.max(1, Math.min(LC.V.round, 3))}/3 · ${me.score} pts` : 'Out · watching the table' }; }
    if (typeof Party !== 'undefined' && Party.st){
      const st = Party.st, n = st.players.filter(p => !p.gone).length;
      const party = { id: 'orbit-' + st.code, size: [Math.max(1, n), 8] };
      if (st.phase === 'lobby') return { mode: 'party-lobby', details: 'In a party lobby', state: `${n} player${n === 1 ? '' : 's'} · waiting to start`, party };
      if (st.phase === 'final'){ const me = st.players.find(p => p.id === Party.me.id), rank = [...st.players].sort((a, b) => b.total - a.total).indexOf(me) + 1;
        return { mode: 'party-final', details: 'Party · final results', state: me ? `Finished ${ordinal(rank)} with ${me.total} pts` : 'Watching', party }; }
      const r = st.round; if (!r) return null;
      return { mode: 'party-' + r.n, details: `Party · ${r.mode === 'race' ? 'Race' : 'Orbit'} · round ${r.n}/${st.settings.rounds}`, state: packName(st.settings.pack), party };
    }
    if (window.RACE_ON && typeof RACE !== 'undefined' && RACE.me){
      const me = RACE.me, pk = packName(RACE.soloPack);
      if (me.fin !== null && me.fin !== undefined){ const place = 1 + RACE.cars.filter(c => c !== me && c.fin !== null && c.fin < me.fin).length;
        return { mode: 'race', details: `Racing · ${pk}`, state: `Finished ${ordinal(place)}` }; }
      if (RACE.phase === 'count') return { mode: 'race', details: `Racing · ${pk}`, state: 'On the grid' };
      const pct = Math.round(Math.min(1, me.d / (typeof R_LEN !== 'undefined' ? R_LEN : 1000)) * 100);
      return { mode: 'race', details: `Racing · ${pk}`, state: `${RACE.lastPlace ? ordinal(RACE.lastPlace) + ' place · ' : ''}${pct}% done` };
    }
    if (typeof G !== 'undefined' && G && G.word){
      const pts = G.guesses.reduce((a, g) => a + ptsOf(g.s), 0), max = typeof maxG === 'function' ? maxG() : 8;
      const details = G.mode === 'daily' ? `Daily #${G.day}` : G.mode === 'unlimited' ? `Unlimited · ${packName(store.get('orbit:pack', 'all'))}` : 'Playing a challenge';
      const state = G.done ? `Done · ${pts} pts` : `${G.guesses.length}/${max} launches · ${pts} pts`;
      return { mode: G.mode + ':' + G.wi, details, state };
    }
    return { mode: 'menu', details: 'In the menu', state: 'Picking a mode' };
  }

  function update(){
    if (!D.live) return;
    const a = describe(); if (!a) return;
    if (a.mode !== D.mode){ D.mode = a.mode; D.start = Date.now(); }        // the timer restarts per game
    const key = a.details + '|' + a.state, now = Date.now();
    if (key === D.sent || now - D.sentAt < 4000) return;                     // Discord rate-limits status updates
    D.sent = key; D.sentAt = now;
    const activity = { type: 0, details: a.details, state: a.state, timestamps: { start: D.start },
      assets: { large_image: 'orbit', large_text: 'ORBIT' } };
    if (a.party) activity.party = a.party;
    D.sdk.commands.setActivity({ activity }).catch(e => console.warn('[orbit] setActivity failed', e));
  }

  async function init(){
    if (!CFG.discordClientId){ console.warn('[orbit] discordClientId missing in config.js'); return; }
    const { DiscordSDK, patchUrlMappings } = await import('./vendor/discord/discord-sdk.js');
    // Discord only lets the activity talk to its own proxy: send Supabase through the "/supabase" mapping
    // (the races project, if there is one, needs its own "/supabase-race" mapping in the Developer Portal)
    if (CFG.supabaseUrl) patchUrlMappings([{ prefix: '/supabase', target: new URL(CFG.supabaseUrl).host },
      ...(CFG.raceSupabaseUrl ? [{ prefix: '/supabase-race', target: new URL(CFG.raceSupabaseUrl).host }] : [])]);
    const sdk = D.sdk = new DiscordSDK(CFG.discordClientId);
    await sdk.ready();
    // sign in: Discord gives a one-time code, our Netlify function swaps it for a token (the secret stays on the server)
    const { code } = await sdk.commands.authorize({ client_id: CFG.discordClientId, response_type: 'code', state: '', prompt: 'none', scope: ['identify', 'rpc.activities.write'] });
    const res = await fetch('/.proxy/api/discord-token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
    if (!res.ok){ const j = await res.json().catch(() => ({})); throw new Error(res.status === 500 ? 'server keys missing' : j.detail ? 'Discord refused sign-in (' + j.detail + ')' : 'token exchange failed: ' + res.status); }
    const { access_token } = await res.json();
    const auth = await sdk.commands.authenticate({ access_token });
    D.user = auth.user; D.token = access_token; D.channelId = sdk.channelId; D.guildId = sdk.guildId;
    if (!store.get('orbit:name', '')){ const nm = (auth.user.global_name || auth.user.username || '').replace(/[^\w .-]/g, '').trim().slice(0, 12); if (nm) store.set('orbit:name', nm); }
    D.live = true; update(); D.paint();
    if (D.pending && D.pending.length){ const rs = D.pending; D.pending = null; rs.forEach(r => D.report(r)); }
    if (D.guildId) D.sync();
    setInterval(update, 2000);
  }
  // send a finished Daily / Mystery Sun to the channel's results post (needs the ORBIT bot in that server)
  const say = m => { if (typeof toast !== 'function') return; toast(m); clearTimeout(toast.t); toast.t = setTimeout(() => { const t = document.getElementById('toast'); if (t) t.style.display = 'none'; }, 5000); };   // long enough to read
  // one line for the menu, so it's obvious whether results will post
  D.line = () => D.failed ? 'Discord sign-in failed: results won\'t post'
    : !D.live ? 'Signing in to Discord…'
    : !D.guildId ? 'In a DM: results only post in server channels'
    : 'Signed in · Daily and Mystery Sun results post in this server';
  D.paint = () => { const el = document.getElementById('dcLine'); if (el) el.textContent = D.line(); };
  // today's results from your other devices (phone vs laptop keep separate progress): the game shows them as played
  D.sync = (tries = 0) => {
    if (!D.token || !D.guildId || !D.channelId || typeof dayNum !== 'function') return;
    fetch('/.proxy/api/discord-result', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sync: true, day: dayNum(), access_token: D.token, channel_id: D.channelId, guild_id: D.guildId }) })
      .then(x => x.json()).then(j => { if (j && j.ok && typeof orbitRemote === 'function') orbitRemote(j); })
      .catch(e => { if (tries < 1) setTimeout(() => D.sync(tries + 1), 4000); else console.warn('[orbit] could not fetch today\'s results', e); });
  };
  D.report = (r, tries = 0) => {
    if (D.failed){ say('NOT POSTED: DISCORD SIGN-IN FAILED'); return; }
    if (!D.live){ (D.pending = D.pending || []).push(r); return; }           // still signing in: send once ready (Daily and Mystery Sun can both be waiting)
    if (!D.token || !D.channelId){ say('NOT POSTED: NO CHANNEL'); return; }
    if (!D.guildId){ say('NOT POSTED: RESULTS ONLY POST IN SERVERS, NOT DMS'); return; }
    if (!tries) say('POSTING RESULT TO DISCORD…');
    // a slow or dropped reply (a cold server, a flaky phone connection) is tried again twice before giving up
    const again = why => { if (tries < 2){ console.warn('[orbit] results post failed, trying again:', why); setTimeout(() => D.report(r, tries + 1), tries ? 8000 : 3000); return true; } return false; };
    fetch('/.proxy/api/discord-result', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...r, access_token: D.token, channel_id: D.channelId, guild_id: D.guildId }) })
      .then(x => x.json().catch(() => ({ ok: false, error: 'http ' + x.status }))).then(j => {
        if (j.posted || j.edited) say(j.already ? 'RESULT IS IN THE CHANNEL POST' : 'RESULT POSTED TO THE CHANNEL');
        else if (/^http 5/.test(j.error || '') && again(j.error)) return;
        else { console.warn('[orbit] results post:', j);
          say(/not in this server/i.test(j.error || '') ? 'ADD THE ORBIT BOT TO THIS SERVER TO POST RESULTS'
            : /access|permission/i.test(j.error || '') || j.status === 403 ? "ORBIT BOT CAN'T POST IN ANY CHANNEL HERE"
            : j.error === 'bot not configured' ? 'RESULTS BOT NOT SET UP YET'
            : 'COULD NOT POST: ' + String(j.error || 'unknown').toUpperCase().slice(0, 40)); }
      }).catch(e => { if (!again(e)) { console.warn('[orbit] results post failed', e); say('COULD NOT REACH THE SERVER'); } });
  };
  init().catch(e => { console.warn('[orbit] Discord setup failed; the game still works, just without status updates.', e);
    D.failed = String(e && e.message || e).slice(0, 60); D.paint(); setTimeout(() => say('DISCORD SIGN-IN FAILED: ' + D.failed.toUpperCase()), 1500); });
})();
