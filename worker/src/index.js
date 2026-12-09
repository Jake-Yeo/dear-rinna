// A tiny API for the family notes.
//   GET  /notes  → everyone's notes, in layer order (what the birthday site shows)
//   GET  /letter → the ang bao letter, written together by the family
//   GET  /me     → your own note        } with  Authorization: Bearer <the key from your private link>
//   PUT  /me     → save your own note   }
// The family link opens the letter instead of a note. Several people share that link, so each save says
// which version it was editing; if someone else saved in between, it's refused rather than overwritten.
// A key only ever opens its own person's note. Keys aren't stored anywhere: we keep only their SHA-256.
//   GET  /me/history → earlier versions of your note (or of the letter, with the family link), newest first
// Nothing is ever lost: before a note or the letter is overwritten, the version being replaced is kept (for six months).
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
};
const MAX = 1500, LETTER_MAX = 6000;
const LETTER_FIELDS = { greeting: 120, body: LETTER_MAX, signoff: 120, signature: 200 };

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

// Before anything is overwritten, keep a copy of it. Always when it was last saved a while ago (someone new, or a new
// sitting), when most of it is being deleted, or when asked (restoring an old version). Not for every autosave while
// someone is typing: those are seconds apart and would only fill the history with half-written sentences.
const HIST_TTL = 60 * 60 * 24 * 180;
async function keep(env, kvKey, prev, text, next, force = false) {
  if (!prev?.updatedAt) return;
  const old = Date.now() - Date.parse(prev.updatedAt) > 60 * 1000;
  const cut = text(next).length < text(prev).length * 0.6;
  if (!force && !old && !cut) return;
  await env.NOTES.put(`hist:${kvKey}:${prev.updatedAt}`, JSON.stringify(prev), { expirationTtl: HIST_TTL });
}
async function history(env, kvKey) {
  const { keys } = await env.NOTES.list({ prefix: `hist:${kvKey}:` });
  const recent = keys.map(k => k.name).sort().slice(-40).reverse();
  return json({ versions: (await Promise.all(recent.map(k => env.NOTES.get(k, 'json')))).filter(Boolean) });
}
const noteText = n => n?.message || '';
const letterText = l => [l?.greeting, l?.body, l?.signoff, l?.signature].filter(Boolean).join('\n');

async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    const url = new URL(req.url);
    const people = JSON.parse(env.PEOPLE);

    if (url.pathname === '/notes' && req.method === 'GET') {
      const notes = await Promise.all(people.map(async p => {
        const n = await env.NOTES.get(`note:${p.id}`, 'json');
        return { id: p.id, name: p.name, message: n?.message || '', updatedAt: n?.updatedAt || null };
      }));
      return json({ notes });
    }

    if (url.pathname === '/letter' && req.method === 'GET') {
      return json((await env.NOTES.get('letter', 'json')) || {});
    }

    if (url.pathname === '/me' || url.pathname === '/me/history') {
      const key = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
      if (key.length < 20) return json({ error: 'missing key' }, 401);
      const hash = await sha256(key);
      const isLetter = env.LETTER_HASH && hash === env.LETTER_HASH;
      const person = isLetter ? null : people.find(p => p.hash === hash);
      if (!isLetter && !person) return json({ error: 'unknown key' }, 403);
      if (url.pathname === '/me/history') return req.method === 'GET' ? history(env, isLetter ? 'letter' : `note:${person.id}`) : json({ error: 'not found' }, 404);
      if (isLetter) return letter(req, env);
      const kvKey = `note:${person.id}`;

      if (req.method === 'GET') {
        const n = await env.NOTES.get(kvKey, 'json');
        return json({ id: person.id, name: person.name, index: people.indexOf(person), message: n?.message || '', updatedAt: n?.updatedAt || null });
      }
      if (req.method === 'PUT') {
        let body;
        try { body = await req.json(); } catch { return json({ error: 'bad request' }, 400); }
        const message = String(body?.message ?? '').replace(/\r\n/g, '\n').slice(0, MAX);
        const note = { message, updatedAt: new Date().toISOString() };
        await keep(env, kvKey, await env.NOTES.get(kvKey, 'json'), noteText, note, body?.keep === true);
        await env.NOTES.put(kvKey, JSON.stringify(note));
        return json({ id: person.id, name: person.name, index: people.indexOf(person), ...note });
      }
    }
    return json({ error: 'not found' }, 404);
  },
};

async function letter(req, env) {
  const current = (await env.NOTES.get('letter', 'json')) || {};
  if (req.method === 'GET') return json({ kind: 'letter', name: 'the family', ...current });
  if (req.method !== 'PUT') return json({ error: 'not found' }, 404);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'bad request' }, 400); }
  // someone else saved since this person loaded it: send back theirs instead of overwriting
  if (body.base !== '*' && (current.updatedAt || null) !== (body.base || null)) return json({ error: 'conflict', kind: 'letter', ...current }, 409);
  const next = { updatedAt: new Date().toISOString() };
  for (const [k, max] of Object.entries(LETTER_FIELDS)) next[k] = String(body[k] ?? '').replace(/\r\n/g, '\n').slice(0, max);
  await keep(env, 'letter', current, letterText, next, body.keep === true);
  await env.NOTES.put('letter', JSON.stringify(next));
  return json({ kind: 'letter', name: 'the family', ...next });
}
