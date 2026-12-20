// Reports: daily / product-wise / cashier-wise / profit / tax / stock / expiry.
// All sales figures filter on sales.created_at and exclude voided sales.
import { query } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { todayKey } from '../saleService.js';
import { businessDateSql, tenantTimezone } from '../businessDate.js';
import { addDays, expiryReport } from './batches.js';
import { profitByProduct, profitByCategory, stockInsights } from '../advancedAnalytics.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

const NOT_VOID = 'COALESCE(s.voided, false) = false';

// Business-date SQL in the tenant timezone (never UTC/server date).
async function bizDate(tid, column = 's.created_at') {
  return businessDateSql(column, await tenantTimezone({ query }, tid));
}

// ?pack=<id> scopes item-level reports to one business pack ('all' or
// absent = no filter). Products with pack 'all' count in every scope.
function packParam(req) {
  const raw = String(req.query.pack || '').trim().toLowerCase();
  return (!raw || raw === 'all') ? null : raw;
}

function range(req) {
  const to = req.query.to || todayKey();
  const from = req.query.from || addDays(to, -6);
  return { from, to };
}

// GET /api/reports/daily?from&to
router.get('/daily', async (req, res) => {
  const tid = req.user.tenantId;
  const { from, to } = range(req);
  const r = await query(
    `SELECT ${await bizDate(tid)} AS date, COUNT(*) AS transactions,
            COALESCE(SUM(s.total), 0) AS revenue
     FROM sales s WHERE s.tenant_id = $1 AND ${NOT_VOID} AND ${await bizDate(tid)} BETWEEN $2 AND $3
     GROUP BY 1 ORDER BY 1`,
    [tid, from, to]
  );
  const days = r.rows.map((row) => ({
    date: row.date instanceof Date ? row.date.toISOString().slice(0, 10) : String(row.date).slice(0, 10),
    transactions: Number(row.transactions) || 0,
    revenue: Number(row.revenue) || 0,
  }));
  const total = days.reduce((s, d) => s + d.revenue, 0);
  res.json({ from, to, days, total });
});

// GET /api/reports/product-wise?from&to
router.get('/product-wise', async (req, res) => {
  const tid = req.user.tenantId;
  const { from, to } = range(req);
  const pack = packParam(req);
  const r = await query(
    `SELECT p.id AS product_id, p.name AS product_name,
            COALESCE(SUM(si.qty), 0) AS qty, COALESCE(SUM(si.total), 0) AS revenue
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id AND s.tenant_id = $1
     JOIN products p ON p.id = si.product_id AND p.tenant_id = $1
     WHERE si.tenant_id = $1 AND ${NOT_VOID} AND ${await bizDate(tid)} BETWEEN $2 AND $3${pack ? ` AND (p.pack = $4 OR p.pack = 'all')` : ''}
     GROUP BY si.product_id, p.id, p.name ORDER BY revenue DESC`,
    pack ? [tid, from, to, pack] : [tid, from, to]
  );
  res.json({ from, to, data: r.rows });
});

// GET /api/reports/cashier-wise?from&to
router.get('/cashier-wise', async (req, res) => {
  const tid = req.user.tenantId;
  const { from, to } = range(req);
  const r = await query(
    `SELECT u.username AS cashier, COUNT(*) AS transactions, COALESCE(SUM(s.total), 0) AS revenue
     FROM sales s LEFT JOIN users u ON u.id = s.cashier_id AND u.tenant_id = $1
     WHERE s.tenant_id = $1 AND ${NOT_VOID} AND ${await bizDate(tid)} BETWEEN $2 AND $3
     GROUP BY s.cashier_id, u.username ORDER BY revenue DESC`,
    [tid, from, to]
  );
  res.json({ from, to, data: r.rows });
});

// GET /api/reports/profit?from&to -> {revenue, cogs, expenses, net}
router.get('/profit', async (req, res) => {
  const tid = req.user.tenantId;
  const { from, to } = range(req);
  const sr = await query(
    `SELECT COALESCE(SUM(s.total), 0) AS revenue FROM sales s WHERE s.tenant_id = $1 AND ${NOT_VOID} AND ${await bizDate(tid)} BETWEEN $2 AND $3`,
    [tid, from, to]
  );
  const pack = packParam(req);
  const cr = await query(
    `SELECT COALESCE(SUM(si.qty * COALESCE(p.purchase_rate, 0)), 0) AS cogs,
            COALESCE(SUM(si.total), 0) AS item_revenue
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id AND s.tenant_id = $1
     JOIN products p ON p.id = si.product_id AND p.tenant_id = $1
     WHERE si.tenant_id = $1 AND ${NOT_VOID} AND ${await bizDate(tid)} BETWEEN $2 AND $3${pack ? ` AND (p.pack = $4 OR p.pack = 'all')` : ''}`,
    pack ? [tid, from, to, pack] : [tid, from, to]
  );
  const er = await query(
    'SELECT COALESCE(SUM(amount), 0) AS expenses FROM expenses WHERE tenant_id = $1 AND date BETWEEN $2 AND $3',
    [tid, from, to]
  );
  // Pack-scoped profit uses item revenue (sale totals span packs).
  const revenue = pack ? (Number(cr.rows[0].item_revenue) || 0) : (Number(sr.rows[0].revenue) || 0);
  const cogsVal = Number(cr.rows[0].cogs) || 0;
  const expVal = Number(er.rows[0].expenses) || 0;
  res.json({ from, to, pack: pack || 'all', revenue, cogs: cogsVal, expenses: expVal, net: revenue - cogsVal - expVal });
});

// GET /api/reports/tax?from&to
router.get('/tax', async (req, res) => {
  const tid = req.user.tenantId;
  const { from, to } = range(req);
  const r = await query(
    `SELECT COUNT(*) AS transactions, COALESCE(SUM(s.total), 0) AS revenue,
            COALESCE(SUM(s.tax), 0) AS tax, COALESCE(SUM(s.discount), 0) AS discount
     FROM sales s WHERE s.tenant_id = $1 AND ${NOT_VOID} AND ${await bizDate(tid)} BETWEEN $2 AND $3`,
    [tid, from, to]
  );
  const row = r.rows[0];
  res.json({
    from, to,
    transactions: Number(row.transactions) || 0,
    revenue: Number(row.revenue) || 0,
    tax: Number(row.tax) || 0,
    discount: Number(row.discount) || 0,
  });
});

// GET /api/reports/stock
router.get('/stock', async (req, res) => {
  const tid = req.user.tenantId;
  const pack = packParam(req);
  const r = await query(
    `SELECT id, name, sku, category, stock_qty, min_stock, purchase_rate, sale_rate, is_active,
            (stock_qty * COALESCE(purchase_rate, 0)) AS stock_value,
            CASE WHEN stock_qty < min_stock THEN 1 ELSE 0 END AS low_stock
     FROM products WHERE tenant_id = $1 AND is_active = true${pack ? ` AND (pack = $2 OR pack = 'all')` : ''} ORDER BY low_stock DESC, name`,
    pack ? [tid, pack] : [tid]
  );
  const rows = r.rows.map((row) => ({
    ...row,
    is_active: row.is_active ? 1 : 0,
    low_stock: Number(row.low_stock) || 0,
    stock_value: Number(row.stock_value) || 0,
  }));
  const totalValue = rows.reduce((s, row) => s + row.stock_value, 0);
  res.json({ data: rows, total_value: totalValue });
});

// GET /api/reports/expiry?days=90
router.get('/expiry', async (req, res) => {
  const days = Math.max(1, Number(req.query.days) || 90);
  res.json(await expiryReport(req.user.tenantId, days));
});

// Shared per-product revenue/COGS aggregation for profit analytics.
async function productProfitRows(tid, from, to) {
  const r = await query(
    `SELECT p.id AS product_id, p.name AS product_name, p.category AS category,
            COALESCE(SUM(si.qty * COALESCE(si.unit_multiplier, 1)), 0) AS qty,
            COALESCE(SUM(si.total), 0) AS revenue,
            COALESCE(SUM(si.qty * COALESCE(si.unit_multiplier, 1) * COALESCE(p.purchase_rate, 0)), 0) AS cogs
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id AND s.tenant_id = $1
     JOIN products p ON p.id = si.product_id AND p.tenant_id = $1
     WHERE si.tenant_id = $1 AND ${NOT_VOID} AND ${await bizDate(tid)} BETWEEN $2 AND $3
     GROUP BY p.id, p.name, p.category`,
    [tid, from, to]
  );
  return r.rows;
}

// GET /api/reports/profit-by-product?from&to
router.get('/profit-by-product', async (req, res) => {
  const { from, to } = range(req);
  const rows = await productProfitRows(req.user.tenantId, from, to);
  res.json({ from, to, ...profitByProduct(rows) });
});

// GET /api/reports/profit-by-category?from&to
router.get('/profit-by-category', async (req, res) => {
  const { from, to } = range(req);
  const rows = await productProfitRows(req.user.tenantId, from, to);
  res.json({ from, to, ...profitByCategory(rows) });
});

// GET /api/reports/stock-insights?days=30&deadDays=90
router.get('/stock-insights', async (req, res) => {
  const tid = req.user.tenantId;
  const windowDays = Math.min(365, Math.max(1, Number(req.query.days) || 30));
  const deadDays = Math.min(730, Math.max(1, Number(req.query.deadDays) || 90));
  const to = todayKey();
  const from = addDays(to, -(windowDays - 1));
  const pr = await query(
    `SELECT id, name, category, stock_qty, purchase_rate, sale_rate, created_at
     FROM products WHERE tenant_id = $1 AND is_active = true`,
    [tid]
  );
  const sr = await query(
    `SELECT si.product_id,
            COALESCE(SUM(si.qty * COALESCE(si.unit_multiplier, 1)), 0) AS qty,
            COALESCE(SUM(si.total), 0) AS revenue,
            MAX(s.created_at) AS last_sold_at
     FROM sale_items si
     JOIN sales s ON s.id = si.sale_id AND s.tenant_id = $1
     WHERE si.tenant_id = $1 AND ${NOT_VOID} AND ${await bizDate(tid)} BETWEEN $2 AND $3
     GROUP BY si.product_id`,
    [tid, from, to]
  );
  const sold = new Map();
  for (const row of sr.rows) {
    sold.set(row.product_id, {
      qty: Number(row.qty) || 0,
      revenue: Number(row.revenue) || 0,
      lastSoldAt: row.last_sold_at ? new Date(row.last_sold_at).getTime() : null,
    });
  }
  // Dead-stock needs last sale ever, not just inside the window.
  const lr = await query(
    `SELECT si.product_id, MAX(s.created_at) AS last_sold_at
     FROM sale_items si JOIN sales s ON s.id = si.sale_id AND s.tenant_id = $1
     WHERE si.tenant_id = $1 AND ${NOT_VOID} GROUP BY si.product_id`,
    [tid]
  );
  for (const row of lr.rows) {
    const cur = sold.get(row.product_id) || { qty: 0, revenue: 0, lastSoldAt: null };
    cur.lastSoldAt = row.last_sold_at ? new Date(row.last_sold_at).getTime() : cur.lastSoldAt;
    sold.set(row.product_id, cur);
  }
  res.json(stockInsights(pr.rows, sold, { windowDays, deadDays }));
});

export default router;
