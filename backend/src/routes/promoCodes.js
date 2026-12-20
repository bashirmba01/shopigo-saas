// Promo codes (Pharmigo-style discount engine).
//
// Table: promo_codes (id, tenant_id, code UNIQUE per tenant, type
// 'percent'|'flat', value, min_bill, max_discount, valid_from, valid_to,
// usage_limit, used_count, is_active).
//
// CRUD is admin/manager only. The /validate endpoint is callable by any
// logged-in counter user (needed by POS at checkout).
import { query, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant, requireRole } from '../auth.js';
import { validatePromo } from '../promoService.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

// POST /api/promo-codes/validate {code, bill_total} -> {valid, discount_amount, reason}
// Open to all logged-in roles (counter needs it at checkout).
router.post('/validate', async (req, res) => {
  const b = req.body || {};
  const result = await validatePromo({ query }, req.user.tenantId, b.code, b.bill_total);
  res.json(result);
});

// ---- CRUD: admin/manager only ----
router.get('/', requireRole('admin', 'manager'), async (req, res) => {
  const r = await query('SELECT * FROM promo_codes WHERE tenant_id = $1 ORDER BY id DESC', [req.user.tenantId]);
  res.json(r.rows);
});

router.post('/', requireRole('admin', 'manager'), async (req, res) => {
  const b = req.body || {};
  const tid = req.user.tenantId;
  const code = String(b.code || '').trim().toUpperCase();
  const type = b.type;
  const value = Number(b.value);
  if (!code) return res.status(400).json({ error: 'code is required' });
  if (type !== 'percent' && type !== 'flat') return res.status(400).json({ error: "type must be 'percent' or 'flat'" });
  if (!(value >= 0)) return res.status(400).json({ error: 'value must be >= 0' });
  if (type === 'percent' && value > 100) return res.status(400).json({ error: 'percent value cannot exceed 100' });
  for (const f of ['min_bill', 'max_discount', 'usage_limit']) {
    if (b[f] !== undefined && b[f] !== null && b[f] !== '' && (!Number.isFinite(Number(b[f])) || Number(b[f]) < 0)) {
      return res.status(400).json({ error: `${f} must be a non-negative number` });
    }
  }
  if (b.valid_from && b.valid_to && String(b.valid_from) > String(b.valid_to)) {
    return res.status(400).json({ error: 'valid_from cannot be after valid_to' });
  }
  try {
    const ir = await query(
      `INSERT INTO promo_codes (tenant_id, code, type, value, min_bill, max_discount, valid_from, valid_to,
                                usage_limit, used_count, is_active, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, $10, $11) RETURNING id`,
      [
        tid, code, type, value,
        b.min_bill === undefined || b.min_bill === null ? 0 : Number(b.min_bill),
        b.max_discount === undefined || b.max_discount === null ? null : Number(b.max_discount),
        b.valid_from || null, b.valid_to || null,
        b.usage_limit === undefined || b.usage_limit === null || b.usage_limit === '' ? null : Number(b.usage_limit),
        b.is_active === undefined ? true : !!b.is_active,
        nowIso(),
      ]
    );
    res.status(201).json({ id: ir.rows[0].id });
  } catch (err) {
    if (err && (err.code === '23505' || /unique|duplicate/i.test(err.message || ''))) {
      return res.status(400).json({ error: 'Code already exists' });
    }
    throw err;
  }
});

router.put('/:id', requireRole('admin', 'manager'), async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const b = req.body || {};
  const pr = await query('SELECT id FROM promo_codes WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!pr.rows[0]) return res.status(404).json({ error: 'Promo code not found' });

  const sets = [];
  const vals = [];
  const push = (col, v) => { sets.push(`${col} = $${vals.length + 1}`); vals.push(v); };
  if (b.code !== undefined) push('code', String(b.code).trim().toUpperCase());
  if (b.type !== undefined) {
    if (b.type !== 'percent' && b.type !== 'flat') return res.status(400).json({ error: "type must be 'percent' or 'flat'" });
    push('type', b.type);
  }
  if (b.value !== undefined) {
    const v = Number(b.value);
    const effType = b.type !== undefined ? b.type : undefined;
    if (!Number.isFinite(v) || v < 0) return res.status(400).json({ error: 'value must be a non-negative number' });
    if (effType === 'percent' && v > 100) return res.status(400).json({ error: 'percent value cannot exceed 100' });
    push('value', v);
  }
  for (const f of ['min_bill', 'max_discount', 'usage_limit']) {
    if (b[f] !== undefined && b[f] !== null && b[f] !== '' && (!Number.isFinite(Number(b[f])) || Number(b[f]) < 0)) {
      return res.status(400).json({ error: `${f} must be a non-negative number` });
    }
  }
  if (b.min_bill !== undefined) push('min_bill', Number(b.min_bill));
  if (b.max_discount !== undefined) push('max_discount', b.max_discount === null || b.max_discount === '' ? null : Number(b.max_discount));
  if (b.valid_from !== undefined) push('valid_from', b.valid_from || null);
  if (b.valid_to !== undefined) push('valid_to', b.valid_to || null);
  if (b.valid_from && b.valid_to && String(b.valid_from) > String(b.valid_to)) {
    return res.status(400).json({ error: 'valid_from cannot be after valid_to' });
  }
  if (b.usage_limit !== undefined) push('usage_limit', b.usage_limit === null || b.usage_limit === '' ? null : Number(b.usage_limit));
  if (b.is_active !== undefined) push('is_active', !!b.is_active);
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
  vals.push(tid, id);
  try {
    await query(`UPDATE promo_codes SET ${sets.join(', ')} WHERE tenant_id = $${vals.length - 1} AND id = $${vals.length}`, vals);
  } catch (err) {
    if (err && (err.code === '23505' || /unique|duplicate/i.test(err.message || ''))) {
      return res.status(400).json({ error: 'Code already exists' });
    }
    throw err;
  }
  res.json({ ok: true });
});

router.delete('/:id', requireRole('admin', 'manager'), async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const dr = await query('DELETE FROM promo_codes WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!dr.rowCount) return res.status(404).json({ error: 'Promo code not found' });
  res.json({ ok: true });
});

export default router;
