const crypto = require('crypto');

const env = process.env;
const pick = (...tests) => {
  for (const t of tests) for (const k of Object.keys(env)) if (t(k) && env[k]) return env[k];
  return null;
};
// Upstash REST (cualquier prefijo que ponga Vercel)
const URL_ = pick(k => /(^|_)KV_REST_API_URL$/.test(k), k => /UPSTASH_REDIS_REST_URL$/.test(k));
const TOK = pick(k => /(^|_)KV_REST_API_TOKEN$/.test(k), k => /UPSTASH_REDIS_REST_TOKEN$/.test(k));
// Redis por TCP (integración "Redis" de Vercel)
const TCP = !URL_ && pick(k => /(^|_)REDIS_URL$/.test(k), k => /(^|_)KV_URL$/.test(k));
const MAX = 300;

let tcpClient = null;
async function tcp() {
  if (!tcpClient) {
    const { createClient } = require('redis');
    tcpClient = createClient({ url: TCP });
    tcpClient.on('error', () => {});
    await tcpClient.connect();
  }
  return tcpClient;
}

async function redis(cmd) {
  if (URL_ && TOK) {
    const r = await fetch(URL_, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + TOK, 'Content-Type': 'application/json' },
      body: JSON.stringify(cmd),
    });
    const j = await r.json();
    if (j.error) throw new Error(j.error);
    return j.result;
  }
  const c = await tcp();
  const res = await c.sendCommand(cmd.map(String));
  return res;
}

const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const pidOf = key => crypto.createHash('sha256').update(key).digest('hex').slice(0, 16);

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!(URL_ && TOK) && !TCP) {
    return res.status(500).json({ error: 'Falta conectar la base de datos (Redis) al proyecto en Vercel y hacer Redeploy' });
  }

  try {
    if (req.method === 'GET') {
      const a = (await redis(['HGETALL', 'cartas'])) || [];
      const flat = Array.isArray(a) ? a : Object.entries(a).flat();
      const cartas = [];
      for (let i = 0; i < flat.length; i += 2) {
        try { cartas.push({ pid: flat[i], ...JSON.parse(flat[i + 1]) }); } catch {}
      }
      cartas.sort((x, y) => (x.t || 0) - (y.t || 0));
      return res.json({ cartas });
    }

    if (req.method === 'POST') {
      let b = req.body;
      if (typeof b === 'string') b = JSON.parse(b || '{}');
      b = b || {};
      const key = clean(b.key, 100);
      if (key.length < 16) return res.status(400).json({ error: 'Clave inválida, recarga la página' });
      const nombre = clean(b.nombre, 40);
      if (!nombre) return res.status(400).json({ error: 'Falta el nombre' });
      const regalos = (Array.isArray(b.regalos) ? b.regalos : []).slice(0, 3).map(x => clean(x, 120));
      while (regalos.length < 3) regalos.push('');

      const pid = pidOf(key);
      const prev = await redis(['HGET', 'cartas', pid]);
      let t = Date.now();
      if (prev) { try { t = JSON.parse(prev).t || t; } catch {} }
      else if (Number(await redis(['HLEN', 'cartas'])) >= MAX) return res.status(429).json({ error: 'lleno' });

      await redis(['HSET', 'cartas', pid, JSON.stringify({ nombre, regalos, t })]);
      return res.json({ ok: true, pid });
    }

    res.status(405).json({ error: 'method' });
  } catch (e) {
    res.status(500).json({ error: 'Error de base de datos: ' + String(e && e.message || e).slice(0, 120) });
  }
};
