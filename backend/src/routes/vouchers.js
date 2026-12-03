// Payment vouchers: unified read endpoint for printable payment vouchers.
// GET /api/vouchers/:type/:id  (type = expense | supplier_payment)
// Returns a voucher-shaped document: voucher_no, date, paid_to, amount,
// payment_mode, narration, prepared_by — always scoped to the caller's tenant.
import { query } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

router.get('/:type/:id', async (req, res) => {
  const tid = req.user.tenantId;
  const id = Number(req.params.id);
  const type = req.params.type;

  if (type === 'expense') {
    const r = await query(
      `SELECT e.*, u.username AS by_username
       FROM expenses e LEFT JOIN users u ON u.id = e.by_user AND u.tenant_id = $1
       WHERE e.tenant_id = $1 AND e.id = $2`,
      [tid, id]
    );
    const e = r.rows[0];
    if (!e) return res.status(404).json({ error: 'Expense not found' });
    return res.json({
      type: 'expense',
      id: e.id,
      voucher_no: e.voucher_no || `EXP-${String(e.id).padStart(4, '0')}`,
      date: e.date,
      paid_to: e.paid_to || e.category || '—',
      amount: Number(e.amount) || 0,
      payment_mode: e.payment_mode || 'cash',
      narration: e.note || e.category || '',
      prepared_by: e.by_username || '',
      created_at: e.created_at,
    });
  }

  if (type === 'supplier_payment') {
    const r = await query(
      `SELECT sp.*, s.name AS supplier_name, u.username AS by_username
       FROM supplier_payments sp LEFT JOIN suppliers s ON s.id = sp.supplier_id AND s.tenant_id = $1
       LEFT JOIN users u ON u.id = sp.by_user AND u.tenant_id = $1
       WHERE sp.tenant_id = $1 AND sp.id = $2`,
      [tid, id]
    );
    const p = r.rows[0];
    if (!p) return res.status(404).json({ error: 'Supplier payment not found' });
    return res.json({
      type: 'supplier_payment',
      id: p.id,
      voucher_no: p.voucher_no || `SP-${String(p.id).padStart(4, '0')}`,
      date: p.date,
      paid_to: p.supplier_name || '—',
      amount: Number(p.amount) || 0,
      payment_mode: p.payment_mode || 'cash',
      narration: p.note || '',
      prepared_by: p.by_username || '',
      created_at: p.created_at,
    });
  }

  return res.status(400).json({ error: 'type must be expense or supplier_payment' });
});

export default router;
