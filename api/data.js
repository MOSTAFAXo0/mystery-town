const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const redis = async (...cmd) => {
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
};
module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!URL_ || !TOKEN) return res.status(500).json({ error: 'قاعدة البيانات غير مربوطة' });
  try {
    const doc = JSON.parse((await redis('GET', 'mt')) || '{"v":0}');
    if (req.method !== 'POST') return res.json(doc);
    const { code, next } = req.body || {};
    const key = 'fail:' + String(req.headers['x-forwarded-for'] || '').split(',')[0];
    if (Number(await redis('GET', key)) >= 5) return res.status(429).json({ error: 'محاولات هواي، انتظر ربع ساعة' });
    if (code !== (process.env.EDIT_CODE || '1972')) {
      await redis('INCR', key); await redis('EXPIRE', key, 900);
      return res.status(401).json({ error: 'الرمز غلط' });
    }
    if (!next || next.v !== doc.v) return res.status(409).json({ error: 'أحد غيّر قبلك، حدّث الصفحة وعيد' });
    next.v++;
    await redis('SET', 'mt', JSON.stringify(next));
    res.json(next);
  } catch (e) { res.status(500).json({ error: 'صار خطأ بالحفظ' }); }
};
