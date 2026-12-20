// Sales: atomic sale creation via saleService (stock decrement + FEFO batch
// allocation + sale + items in ONE transaction), paginated history, sale
// detail, returns/refunds, and voiding (permission-guarded, restores stock).
import { query, getClient, nowIso, flags01 } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { requirePermission, hasPermission } from '../permissions.js';
import { createSale, todayKey, syncProductStockFromVariants, computeReturnRefund, loyaltyReturnAdjustment, ensureSaleExtrasSchema, getSetting } from '../saleService.js';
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
      branch_id: req.user.branchId,
      actor_role: req.user.role,
      manager_approved: !!approval,
      client_uuid: b.client_uuid,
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
      loyalty_points_redeemed: b.loyalty_points_redeemed,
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
  const schemaClient = await getClient();
  try { await ensureSaleExtrasSchema(schemaClient); } finally { schemaClient.release(); }
  const sr = await query(
    `SELECT id, voided, invoice_no, total, paid_amount, due_amount, customer_id, room_id, table_id,
            promo_code_id, loyalty_points_redeemed, COALESCE(loyalty_points_earned, 0) AS loyalty_points_earned, COALESCE(returned_total, 0) AS returned_total,
            ${businessDateSql('created_at', tz)} AS business_date
     FROM sales WHERE tenant_id = $1 AND id = $2`,
    [tid, id]
  );
  const sale = sr.rows[0];
  if (!sale) return res.status(404).json({ error: 'Sale not found' });
  if (sale.voided) return res.status(400).json({ error: 'Sale is already voided' });
  // A sale with returns is corrected through returns, not voiding:
  // voiding would restore already-returned stock a second time and
  // reverse khata amounts the returns already settled.
  if (Number(sale.returned_total) > 0) {
    return res.status(400).json({ error: 'This sale has returns and can no longer be voided. Process a return for the remaining items instead.' });
  }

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
    // The balance is NOT clamped at 0: if the customer already paid the
    // due, voiding leaves an advance credit the shop owes them, and the
    // balance column must agree with the ledger.
    // Folio (table/room) sales never debited khata, so there is no
    // khata amount to reverse for them.
    const creditToReverse = sale.table_id || sale.room_id ? 0 : Math.max(0, Number(sale.due_amount ?? sale.total) || 0);
    if (sale.customer_id && creditToReverse > 0) {
      await client.query('UPDATE customers SET balance = balance - $1 WHERE tenant_id = $2 AND id = $3', [creditToReverse, tid, sale.customer_id]);
      await client.query(
        `INSERT INTO customer_ledger (tenant_id, customer_id, date, ref, debit, credit, note, created_at)
         VALUES ($1, $2, $3, $4, 0, $5, $6, $7)`,
        [tid, sale.customer_id, todayKey(), `VOID-${sale.invoice_no}`, creditToReverse, reason ? `Sale voided: ${reason}` : 'Sale voided', nowIso()]
      );
    }
    // Loyalty: take back the points this sale accrued and restore the
    // points it redeemed.
    if (sale.customer_id) {
      const loyaltyRate = Number(await getSetting(client, tid, 'loyalty_rate', '100')) || 100;
      const accrued = Number(sale.loyalty_points_earned) > 0
        ? Math.floor(Number(sale.loyalty_points_earned))
        : Math.floor((Number(sale.total) || 0) / loyaltyRate);
      const redeemed = Math.max(0, Number(sale.loyalty_points_redeemed) || 0);
      if (accrued > 0 || redeemed > 0) {
        await client.query(
          'UPDATE customers SET loyalty_points = GREATEST(0, loyalty_points - $1) + $2 WHERE tenant_id = $3 AND id = $4',
          [accrued, redeemed, tid, sale.customer_id]
        );
        const balR = await client.query('SELECT loyalty_points FROM customers WHERE tenant_id = $1 AND id = $2', [tid, sale.customer_id]);
        await client.query(
          `INSERT INTO loyalty_transactions (tenant_id, customer_id, type, points, balance_after, sale_id, invoice_no, note)
           VALUES ($1,$2,'adjust',$3,$4,$5,$6,'Sale void reversal')`,
          [tid, sale.customer_id, redeemed - accrued, Math.max(0, Number(balR.rows[0]?.loyalty_points) || 0), sale.id, sale.invoice_no]
        );
      }
    }
    // Promo: a voided sale must not keep consuming the promo budget.
    if (sale.promo_code_id) {
      await client.query('UPDATE promo_codes SET used_count = GREATEST(0, used_count - 1) WHERE tenant_id = $1 AND id = $2', [tid, sale.promo_code_id]);
    }
    // Hotel folio: remove the sale charge so checkout does not bill a
    // voided sale. A charge on a closed folio blocks the void instead.
    if (sale.room_id) {
      const fc = await client.query(
        `SELECT c.id, f.status FROM room_folio_charges c JOIN room_folios f ON f.id = c.folio_id AND f.tenant_id = c.tenant_id
         WHERE c.tenant_id = $1 AND c.kind = 'sale' AND c.ref_id = $2`,
        [tid, id]
      );
      if (fc.rows.some((r) => r.status !== 'open')) {
        throw Object.assign(new Error('This sale is on a closed room folio and can no longer be voided'), { status: 400 });
      }
      if (fc.rows.length) {
        await client.query("DELETE FROM room_folio_charges WHERE tenant_id = $1 AND kind = 'sale' AND ref_id = $2", [tid, id]);
      }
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

// GET /api/sales/returns — return credit notes, newest first.
router.get('/returns', async (req, res) => {
  const tid = req.user.tenantId;
  const schemaClient = await getClient();
  try { await ensureSaleExtrasSchema(schemaClient); } finally { schemaClient.release(); }
  const r = await query(
    'SELECT * FROM sales_returns WHERE tenant_id = $1 ORDER BY id DESC LIMIT 200',
    [tid]
  );
  res.json(r.rows.map((row) => ({
    ...row,
    items: Array.isArray(row.items) ? row.items : JSON.parse(row.items || '[]'),
  })));
});

// POST /api/sales/:id/return {items:[{line_index|product_id, qty, condition}],
// refund_method: 'cash'|'khata_credit', reason, return_uuid?}
// Refunds the NET paid value of the returned units (bill discount, promo,
// loyalty and tax reverse proportionally), restores stock for good items,
// settles outstanding khata before handing back cash, and reverses
// loyalty proportionally. return_uuid makes the submit idempotent.
router.post('/:id/return', requirePermission('refund'), async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const b = req.body || {};
  const returnUuid = b.return_uuid != null && String(b.return_uuid).trim() !== '' ? String(b.return_uuid).trim() : null;
  const refundMethod = b.refund_method === 'khata_credit' ? 'khata_credit' : 'cash';
  const reason = b.reason ? String(b.reason) : 'Customer Return';
  const requests = Array.isArray(b.items) ? b.items : [];

  const client = await getClient();
  try {
    await client.query('BEGIN');
    await ensureSaleExtrasSchema(client);
    if (returnUuid) {
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sale-rtn:${tid}:${returnUuid}`]);
      const dup = await client.query('SELECT * FROM sales_returns WHERE tenant_id = $1 AND return_uuid = $2', [tid, returnUuid]);
      if (dup.rows[0]) {
        await client.query('COMMIT');
        const row = dup.rows[0];
        return res.json({ ...row, items: Array.isArray(row.items) ? row.items : JSON.parse(row.items || '[]'), duplicate: true });
      }
    }

    const sr = await client.query(
      `SELECT id, voided, invoice_no, total, paid_amount, due_amount, customer_id, customer_name, table_id, room_id,
              promo_code_id, loyalty_points_redeemed, COALESCE(loyalty_points_earned, 0) AS loyalty_points_earned, COALESCE(returned_total, 0) AS returned_total
       FROM sales WHERE tenant_id = $1 AND id = $2 FOR UPDATE`,
      [tid, id]
    );
    const sale = sr.rows[0];
    if (!sale) throw Object.assign(new Error('Sale invoice not found'), { status: 404 });
    if (sale.voided) throw Object.assign(new Error('Cannot return items from a voided invoice'), { status: 400 });

    // A cash refund after today's close would break the counted drawer.
    const today = await businessTodayFor(client, tid);
    const lastClose = await getSetting(client, tid, 'last_close_date', '');
    if (lastClose && lastClose >= today) {
      throw Object.assign(new Error('Day already closed — returns can be processed tomorrow'), { status: 400 });
    }

    const ir = await client.query(
      `SELECT si.*, p.name AS product_name, v.variant_name
       FROM sale_items si
       JOIN products p ON p.id = si.product_id AND p.tenant_id = $1
       LEFT JOIN product_variants v ON v.id = si.variant_id AND v.tenant_id = $1
       WHERE si.tenant_id = $1 AND si.sale_id = $2
       ORDER BY si.id
       FOR UPDATE OF si`,
      [tid, id]
    );
    const saleForMath = {
      total: Number(sale.total) || 0,
      due_amount: Number(sale.due_amount) || 0,
      returned_total: Number(sale.returned_total) || 0,
      items: ir.rows.map((r) => ({ ...r, name: r.product_name })),
    };
    const prior = await client.query(
      'SELECT COALESCE(SUM(khata_part), 0) AS khata, COALESCE(SUM(refund_total), 0) AS refunded FROM sales_returns WHERE tenant_id = $1 AND sale_id = $2',
      [tid, id]
    );
    const calc = computeReturnRefund({
      sale: saleForMath,
      requests,
      priorKhataPart: Number(prior.rows[0].khata) || 0,
      hasCustomer: !!sale.customer_id,
      refundMethod,
    });
    if (!calc.lines.length || calc.refundTotal <= 0) {
      throw Object.assign(new Error('Enter at least one valid return quantity'), { status: 400 });
    }

    // Folio (table/room) sales were never paid or khata-debited: the
    // refund reduces the folio/table bill instead of moving cash or
    // khata. A room sale whose folio already closed was settled by
    // the checkout sale — returns belong against that sale.
    let folioPart = 0;
    if (sale.table_id || sale.room_id) {
      folioPart = calc.refundTotal;
      calc.khataPart = 0;
      calc.cashPart = 0;
      calc.effectiveMethod = 'folio';
      if (sale.room_id) {
        const fc = await client.query(
          `SELECT c.id, c.amount, f.status FROM room_folio_charges c JOIN room_folios f ON f.id = c.folio_id AND f.tenant_id = c.tenant_id
           WHERE c.tenant_id = $1 AND c.kind = 'sale' AND c.ref_id = $2 FOR UPDATE OF c`,
          [tid, id]
        );
        if (fc.rows.some((r) => r.status !== 'open')) {
          throw Object.assign(new Error('This sale was settled at room checkout — process the return against the checkout invoice'), { status: 400 });
        }
        for (const charge of fc.rows) {
          await client.query(
            'UPDATE room_folio_charges SET amount = GREATEST(0, amount - $1) WHERE tenant_id = $2 AND id = $3',
            [folioPart, tid, charge.id]
          );
        }
      }
    }

    // Sequential return number for the business day.
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`sale-rtn-seq:${tid}`]);
    const dayStamp = today.replace(/-/g, '').slice(2);
    const prefix = `RTN-${dayStamp}-`;
    const seqRow = await client.query(
      'SELECT return_no FROM sales_returns WHERE tenant_id = $1 AND return_no LIKE $2 ORDER BY return_no DESC LIMIT 1',
      [tid, prefix + '%']
    );
    let seq = 1;
    if (seqRow.rows[0]) {
      const n = parseInt(String(seqRow.rows[0].return_no).slice(prefix.length), 10);
      if (Number.isFinite(n)) seq = n + 1;
    }
    const returnNo = `${prefix}${String(seq).padStart(4, '0')}`;

    // Stock restore (good items only), in base units.
    for (const line of calc.lines) {
      const item = ir.rows[line.index];
      await client.query(
        'UPDATE sale_items SET returned_qty = COALESCE(returned_qty, 0) + $1 WHERE tenant_id = $2 AND id = $3',
        [line.qty, tid, item.id]
      );
      if (line.condition === 'good') {
        const units = line.qty * (Number(item.unit_multiplier) || 1);
        if (item.variant_id) {
          await client.query('UPDATE product_variants SET stock_qty = stock_qty + $1 WHERE tenant_id = $2 AND id = $3', [units, tid, item.variant_id]);
        } else {
          await client.query('UPDATE products SET stock_qty = stock_qty + $1 WHERE tenant_id = $2 AND id = $3', [units, tid, item.product_id]);
        }
      }
    }

    await client.query(
      'UPDATE sales SET returned_total = COALESCE(returned_total, 0) + $1, return_status = $2 WHERE tenant_id = $3 AND id = $4',
      [calc.refundTotal, calc.allReturned ? 'returned' : 'partial_return', tid, id]
    );

    // Loyalty: reverse accrual / restore redemption for the refunded share.
    let loyaltyDeducted = 0;
    let loyaltyRestored = 0;
    if (sale.customer_id) {
      const loyaltyRate = Number(await getSetting(client, tid, 'loyalty_rate', '100')) || 100;
      const adj = loyaltyReturnAdjustment({
        total: saleForMath.total,
        refundTotal: calc.refundTotal,
        cumRefundBefore: Number(prior.rows[0].refunded) || 0,
        accruedPoints: Number(sale.loyalty_points_earned) > 0
          ? Math.floor(Number(sale.loyalty_points_earned))
          : Math.floor(saleForMath.total / loyaltyRate),
        redeemedPoints: Math.max(0, Number(sale.loyalty_points_redeemed) || 0),
      });
      loyaltyDeducted = adj.deduct;
      loyaltyRestored = adj.restore;
      if (loyaltyDeducted > 0 || loyaltyRestored > 0) {
        await client.query(
          'UPDATE customers SET loyalty_points = GREATEST(0, loyalty_points - $1) + $2 WHERE tenant_id = $3 AND id = $4',
          [loyaltyDeducted, loyaltyRestored, tid, sale.customer_id]
        );
        const balR = await client.query('SELECT loyalty_points FROM customers WHERE tenant_id = $1 AND id = $2', [tid, sale.customer_id]);
        await client.query(
          `INSERT INTO loyalty_transactions (tenant_id, customer_id, type, points, balance_after, sale_id, invoice_no, note)
           VALUES ($1,$2,'adjust',$3,$4,$5,$6,'Return adjustment')`,
          [tid, sale.customer_id, loyaltyRestored - loyaltyDeducted, Math.max(0, Number(balR.rows[0]?.loyalty_points) || 0), sale.id, sale.invoice_no]
        );
      }
    }

    // Khata portion: reduce what the customer owes (balance may go
    // negative = advance credit when the refund exceeds the due).
    if (sale.customer_id && calc.khataPart > 0) {
      await client.query('UPDATE customers SET balance = balance - $1 WHERE tenant_id = $2 AND id = $3', [calc.khataPart, tid, sale.customer_id]);
      await client.query(
        `INSERT INTO customer_ledger (tenant_id, customer_id, date, ref, debit, credit, note, method, created_at)
         VALUES ($1, $2, $3, $4, 0, $5, $6, 'khata_credit', $7)`,
        [tid, sale.customer_id, today, returnNo, calc.khataPart, `Sales Return (${sale.invoice_no})${reason ? `: ${reason}` : ''}`, nowIso()]
      );
    }
    // Cash portion: negative cash tender leg dated today so the drawer
    // math sees the refund on the day the cash leaves.
    if (calc.cashPart > 0) {
      await client.query(
        'INSERT INTO sale_payments (tenant_id, sale_id, method, amount, created_at) VALUES ($1, $2, $3, $4, $5)',
        [tid, id, 'cash', -calc.cashPart, nowIso()]
      );
    }
    // A fully returned sale releases its promo usage.
    if (calc.allReturned && sale.promo_code_id) {
      await client.query('UPDATE promo_codes SET used_count = GREATEST(0, used_count - 1) WHERE tenant_id = $1 AND id = $2', [tid, sale.promo_code_id]);
    }

    const itemsJson = calc.lines.map((l) => ({
      product_id: l.product_id,
      variant_id: l.variant_id,
      name: l.name,
      qty: l.qty,
      rate: l.rate,
      amount: l.amount,
      unit_multiplier: l.unit_multiplier,
      serial_no: l.serial_no || '',
      condition: l.condition,
    }));
    const rr = await client.query(
      `INSERT INTO sales_returns (tenant_id, return_no, sale_id, invoice_no, customer_id, customer_name, items,
                                  refund_total, khata_part, cash_part, loyalty_deducted, loyalty_restored,
                                  refund_method, reason, return_uuid, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) RETURNING id, created_at`,
      [tid, returnNo, id, sale.invoice_no, sale.customer_id, sale.customer_name || 'Walk-in', JSON.stringify(itemsJson),
        calc.refundTotal, calc.khataPart, calc.cashPart, loyaltyDeducted, loyaltyRestored,
        calc.effectiveMethod, reason, returnUuid, nowIso()]
    );

    try {
      await logAudit(req.user.id, 'sale.return', 'sales', id, { return_no: returnNo, refund_total: calc.refundTotal, khata_part: calc.khataPart, cash_part: calc.cashPart }, tid);
    } catch { /* best-effort */ }

    await client.query('COMMIT');
    res.status(201).json({
      id: rr.rows[0].id,
      return_no: returnNo,
      sale_id: id,
      invoice_no: sale.invoice_no,
      customer_id: sale.customer_id || null,
      customer_name: sale.customer_name || 'Walk-in',
      items: itemsJson,
      refund_total: calc.refundTotal,
      khata_part: calc.khataPart,
      cash_part: calc.cashPart,
      folio_part: folioPart,
      refund_method: calc.effectiveMethod,
      reason,
      created_at: rr.rows[0].created_at,
    });
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    if (err.status) return res.status(err.status).json({ error: err.message });
    throw err;
  } finally {
    client.release();
  }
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
  const schemaClient = await getClient();
  try { await ensureSaleExtrasSchema(schemaClient); } finally { schemaClient.release(); }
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
     WHERE si.tenant_id = $1 AND si.sale_id = $2
     ORDER BY si.id`,
    [tid, id]
  );
  sale.items = ir.rows;
  // Return aggregates so the return preview can settle khata before
  // cash exactly like the server will.
  const ra = await query(
    'SELECT COALESCE(SUM(khata_part), 0) AS khata, COALESCE(SUM(cash_part), 0) AS cash FROM sales_returns WHERE tenant_id = $1 AND sale_id = $2',
    [tid, id]
  );
  sale.returned_khata_total = Number(ra.rows[0].khata) || 0;
  sale.returned_cash_total = Number(ra.rows[0].cash) || 0;
  res.json(flags01(sale));
});

export default router;
