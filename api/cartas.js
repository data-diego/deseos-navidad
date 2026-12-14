const crypto = require('crypto');

const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const MAX = 300;

async function redis(cmd) {
  const r = await fetch(URL_, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOK, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const pidOf = key => crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!URL_ || !TOK) return res.status(500).json({ error: 'Falta conectar Upstash Redis en Vercel' });

  try {
    if (req.method === 'GET') {
      const a = (await redis(['HGETALL', 'cartas'])) || [];
      const cartas = [];
      for (let i = 0; i < a.length; i += 2) {
        try { cartas.push({ pid: a[i], ...JSON.parse(a[i + 1]) }); } catch {}
      }
      cartas.sort((x, y) => (x.t || 0) - (y.t || 0));
      return res.json({ cartas });
    }

    if (req.method === 'POST') {
      let b = req.body;
      if (typeof b === 'string') b = JSON.parse(b || '{}');
      b = b || {};
      const key = clean(b.key, 100);
      if (key.length < 16) return res.status(400).json({ error: 'key' });
      const nombre = clean(b.nombre, 40);
      if (!nombre) return res.status(400).json({ error: 'nombre' });
      const regalos = (Array.isArray(b.regalos) ? b.regalos : []).slice(0, 3).map(x => clean(x, 120));
      while (regalos.length < 3) regalos.push('');

      const pid = pidOf(key);
      const prev = await redis(['HGET', 'cartas', pid]);
      let t = Date.now();
      if (prev) { try { t = JSON.parse(prev).t || t; } catch {} }
      else if ((await redis(['HLEN', 'cartas'])) >= MAX) return res.status(429).json({ error: 'lleno' });

      await redis(['HSET', 'cartas', pid, JSON.stringify({ nombre, regalos, t })]);
      return res.json({ ok: true, pid });
    }

    res.status(405).json({ error: 'method' });
  } catch (e) {
    res.status(500).json({ error: 'db' });
  }
};
