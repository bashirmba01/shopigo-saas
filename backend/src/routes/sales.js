// Sales: atomic sale creation via saleService (stock decrement + FEFO batch
// allocation + sale + items in ONE transaction), paginated history, sale
// detail, and voiding (permission-guarded, restores stock).
import { query, getClient, nowIso, flags01 } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { requirePermission, hasPermission } from '../permissions.js';
import { createSale, todayKey, syncProductStockFromVariants } from '../saleService.js';
import { verifyManagerApproval } from '../auth.js';
import { businessTodayFor, businessDateSql, tenantTimezone } from '../businessDate.js';
import { logAudit } from '../audit.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

// POST /api/sales
router.post('/', async (req, res) => {
  const b = req.body || {};
  const discount = Number(b.discount) || 0;
  const items = Array.isArray(b.items) ? b.items : [];
  const lineDiscountGiven = items.some((it) => Number(it.line_discount) > 0);

  // Discounts need the 'discount' permission or a server-verified manager
  // approval token. Per-line discounts count too, otherwise the check is
  // trivially bypassable. Rate-below-sale-rate is gated in saleService.
  const approval = verifyManagerApproval(b.manager_approval_token, req.user.tenantId);
  if ((discount > 0 || lineDiscountGiven) && !approval && !(await hasPermission(req.user.role, 'discount', req.user.tenantId))) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }

  try {
    const sale = await createSale({
      tenantId: req.user.tenantId,
      branchId: req.user.branchId,
      actor_role: req.user.role,
      manager_approved: !!approval,
      items: items.map((it) => ({
        product_id: it.product_id,
        variant_id: it.variant_id,
        qty: it.qty,
        rate: it.rate,
        line_discount: it.line_discount,
        unit_multiplier: it.unit_multiplier,
        serial_no: it.serial_no,
      })),
      discount,
      price_tier: b.price_tier,
      promo_code: b.promo_code,
      promo_code_id: b.promo_code_id,
      tax: b.tax,
      payment_method: b.payment_method,
      tendered: b.tendered,
      paid_amount: b.paid_amount,
      due_amount: b.due_amount,
      due_date: b.due_date,
      split: b.split,
      customer_name: b.customer_name,
      customer_id: b.customer_id,
      table_id: b.table_id,
      room_id: b.room_id,
      cashier_id: req.user.id,
    });
    res.status(201).json(sale);
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message });
    throw err;
  }
});

// POST /api/sales/:id/void {reason} — void a sale, restore stock, audit.
router.post('/:id/void', requirePermission('void'), async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const tz = await tenantTimezone({ query }, tid);
  const sr = await query(
    `SELECT id, voided, invoice_no, total, paid_amount, due_amount, customer_id,
            ${businessDateSql('created_at', tz)} AS business_date
     FROM sales WHERE tenant_id = $1 AND id = $2`,
    [tid, id]
  );
  const sale = sr.rows[0];
  if (!sale) return res.status(404).json({ error: 'Sale not found' });
  if (sale.voided) return res.status(400).json({ error: 'Sale is already voided' });

  // A closed day is final: voids after close would retroactively change
  // the counted cash. Correct closed-day mistakes with a reversal entry
  // on the current day instead.
  const lc = await query("SELECT value FROM settings WHERE tenant_id = $1 AND key = 'last_close_date'", [tid]);
  const lastClose = lc.rows[0]?.value || '';
  const saleDate = sale.business_date instanceof Date
    ? sale.business_date.toISOString().slice(0, 10)
    : String(sale.business_date || '').slice(0, 10);
  if (lastClose && saleDate && saleDate <= lastClose) {
    return res.status(400).json({ error: 'Day is already closed — this sale can no longer be voided. Use a reversal entry instead.' });
  }

  const reason = (req.body && req.body.reason) || '';
  const client = await getClient();
  try {
    await client.query('BEGIN');
    // Atomic void guard: only the first void wins (no double stock restore).
    const vu = await client.query(
      'UPDATE sales SET voided = true WHERE tenant_id = $1 AND id = $2 AND COALESCE(voided, false) = false RETURNING id',
      [tid, id]
    );
    if (!vu.rows[0]) {
      throw Object.assign(new Error('Sale is already voided'), { status: 400 });
    }
    // Restore stock at product/variant level in BASE units (qty ×
    // unit_multiplier) — batch rows are not restored (consumed batches
    // stay consumed; restoration is best-effort at product level).
    const ir = await client.query(
      'SELECT product_id, variant_id, qty, serial_no, COALESCE(unit_multiplier, 1) AS unit_multiplier FROM sale_items WHERE tenant_id = $1 AND sale_id = $2',
      [tid, id]
    );
    // Serial units return to stock on void so they can be sold again.
    for (const it of ir.rows) {
      if (it.serial_no) {
        await client.query(
          "UPDATE imei_serials SET status = 'in_stock', invoice_no = NULL, customer_name = NULL, sold_at = NULL WHERE tenant_id = $1 AND serial_no = $2 AND invoice_no = $3",
          [tid, it.serial_no, sale.invoice_no]
        );
      }
    }
    for (const it of ir.rows) {
      const baseQty = (Number(it.qty) || 0) * (Number(it.unit_multiplier) || 1);
      if (it.variant_id) {
        // Return/void restores THAT variant's stock, then re-syncs the
        // product total (stock_qty = SUM of variant stocks).
        await client.query('UPDATE product_variants SET stock_qty = stock_qty + $1 WHERE tenant_id = $2 AND id = $3', [baseQty, tid, it.variant_id]);
        await syncProductStockFromVariants(client, tid, it.product_id);
      } else {
        await client.query('UPDATE products SET stock_qty = stock_qty + $1 WHERE tenant_id = $2 AND id = $3', [baseQty, tid, it.product_id]);
      }
    }
    // Reverse only the unpaid Khata portion (due_amount) for customer sales so cash payments aren't wrongly credited.
    const creditToReverse = Math.max(0, Number(sale.due_amount ?? sale.total) || 0);
    if (sale.customer_id && creditToReverse > 0) {
      await client.query('UPDATE customers SET balance = GREATEST(0, balance - $1) WHERE tenant_id = $2 AND id = $3', [creditToReverse, tid, sale.customer_id]);
      await client.query(
        `INSERT INTO customer_ledger (tenant_id, customer_id, date, ref, debit, credit, note, created_at)
         VALUES ($1, $2, $3, $4, 0, $5, $6, $7)`,
        [tid, sale.customer_id, todayKey(), `VOID-${sale.invoice_no}`, creditToReverse, reason ? `Sale voided: ${reason}` : 'Sale voided', nowIso()]
      );
    }
    try {
      await logAudit(req.user.id, 'sale.void', 'sales', id, { invoice_no: sale.invoice_no, total: sale.total, reason }, tid);
    } catch { /* best-effort */ }
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  } finally {
    client.release();
  }

  res.json({ ok: true, id });
});

// GET /api/sales?page=1&limit=20 — newest first
router.get('/', async (req, res) => {
  const tid = req.user.tenantId;
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const offset = (page - 1) * limit;
  const tr = await query('SELECT COUNT(*) AS c FROM sales WHERE tenant_id = $1', [tid]);
  const total = Number(tr.rows[0].c);
  const dr = await query(
    `SELECT s.*, u.username AS cashier_name,
       (SELECT COUNT(*) FROM sale_items si WHERE si.tenant_id = $1 AND si.sale_id = s.id) AS item_count
     FROM sales s LEFT JOIN users u ON u.id = s.cashier_id AND u.tenant_id = $1
     WHERE s.tenant_id = $1
     ORDER BY s.id DESC LIMIT $2 OFFSET $3`,
    [tid, limit, offset]
  );
  res.json({ data: dr.rows.map(flags01), total, page, limit });
});

// GET /api/sales/:id — sale with items (each with product_name)
router.get('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const sr = await query(
    `SELECT s.*, u.username AS cashier_name, pc.code AS promo_code, c.phone AS customer_phone
     FROM sales s LEFT JOIN users u ON u.id = s.cashier_id AND u.tenant_id = $1
     LEFT JOIN promo_codes pc ON pc.id = s.promo_code_id AND pc.tenant_id = $1
     LEFT JOIN customers c ON c.id = s.customer_id AND c.tenant_id = $1
     WHERE s.tenant_id = $1 AND s.id = $2`,
    [tid, id]
  );
  const sale = sr.rows[0];
  if (!sale) return res.status(404).json({ error: 'Sale not found' });
  const ir = await query(
    `SELECT si.*, p.name AS product_name, v.variant_name
     FROM sale_items si
     JOIN products p ON p.id = si.product_id AND p.tenant_id = $1
     LEFT JOIN product_variants v ON v.id = si.variant_id AND v.tenant_id = $1
     WHERE si.tenant_id = $1 AND si.sale_id = $2`,
    [tid, id]
  );
  sale.items = ir.rows;
  res.json(flags01(sale));
});

export default router;
