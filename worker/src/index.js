// A tiny API for the family notes.
//   GET  /notes  → everyone's notes, in layer order (what the birthday site shows)
//   GET  /letter → the ang bao letter, written together by the family
//   GET  /me     → your own note        } with  Authorization: Bearer <the key from your private link>
//   PUT  /me     → save your own note   }
// The family link opens the letter instead of a note. Several people share that link, so each save says
// which version it was editing; if someone else saved in between, it's refused rather than overwritten.
// A key only ever opens its own person's note. Keys aren't stored anywhere: we keep only their SHA-256.
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '86400',
};
const MAX = 1500, LETTER_MAX = 6000;
const LETTER_FIELDS = { greeting: 120, body: LETTER_MAX, signoff: 120, signature: 200 };

const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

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

    if (url.pathname === '/me') {
      const key = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '').trim();
      if (key.length < 20) return json({ error: 'missing key' }, 401);
      const hash = await sha256(key);
      if (env.LETTER_HASH && hash === env.LETTER_HASH) return letter(req, env);
      const person = people.find(p => p.hash === hash);
      if (!person) return json({ error: 'unknown key' }, 403);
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
  await env.NOTES.put('letter', JSON.stringify(next));
  return json({ kind: 'letter', name: 'the family', ...next });
}
