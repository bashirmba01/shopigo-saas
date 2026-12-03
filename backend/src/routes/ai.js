import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { query, getClient, nowIso } from '../db.js';
import { askAICopilot, gatherTenantContext, askGemini, askGroq } from '../services/aiAssistantService.js';
import { nextVoucherNo } from '../vouchers.js';
import { logAudit } from '../audit.js';

const router = newRouter();
router.use(requireAuth, requireTenant);

// POST /api/ai/chat — Ask AI Copilot anything with live business context
router.post('/chat', async (req, res) => {
  try {
    const tid = req.user.tenantId;
    const { prompt, history, languageMode, voiceEmotion } = req.body || {};

    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      return res.status(400).json({ error: 'Prompt is required' });
    }

    const result = await askAICopilot(tid, prompt.trim(), history || [], { languageMode, voiceEmotion });
    res.json(result);
  } catch (err) {
    console.error('AI chat error:', err);
    res.status(500).json({ error: err.message || 'AI Assistant could not process your query' });
  }
});

// POST /api/ai/action — Autonomous action execution (Add expense, create customer, etc.)
router.post('/action', async (req, res) => {
  try {
    const tid = req.user.tenantId;
    const { type, payload } = req.body || {};

    if (!type) {
      return res.status(400).json({ error: 'Action type is required' });
    }

    // 1. Create Expense
    if (type === 'create_expense') {
      const { amount, note, category = 'General', payment_mode = 'cash' } = payload || {};
      const amt = Number(amount);
      if (!(amt > 0)) return res.status(400).json({ error: 'Amount must be greater than 0' });

      const client = await getClient();
      let newId, voucherNo;
      try {
        await client.query('BEGIN');
        voucherNo = await nextVoucherNo(client, tid);
        const ir = await client.query(
          'INSERT INTO expenses (tenant_id, date, category, amount, note, by_user, voucher_no, payment_mode, paid_to, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id',
          [tid, new Date().toISOString().slice(0, 10), category, amt, note || null, req.user.id, voucherNo, payment_mode, category, nowIso()]
        );
        newId = ir.rows[0].id;
        await client.query('COMMIT');
      } catch (err) {
        try { await client.query('ROLLBACK'); } catch {}
        throw err;
      } finally {
        client.release();
      }

      try { await logAudit(req.user.id, 'expense.create.ai', 'expenses', newId, { amount: amt, voucher_no: voucherNo }, tid); } catch {}
      return res.json({ ok: true, id: newId, voucher_no: voucherNo, amount: amt, note });
    }

    // 2. Create Customer
    if (type === 'create_customer') {
      const { name, phone = '', address = '', opening_balance = 0 } = payload || {};
      if (!name || !name.trim()) return res.status(400).json({ error: 'Customer name is required' });

      const cr = await query(
        'INSERT INTO customers (tenant_id, name, phone, address, balance, is_active, created_at) VALUES ($1, $2, $3, $4, $5, true, $6) RETURNING id, name, phone',
        [tid, name.trim(), phone.trim(), address.trim(), Number(opening_balance) || 0, nowIso()]
      );

      return res.json({ ok: true, customer: cr.rows[0] });
    }

    // 3. Start Van Trip
    if (type === 'start_van_trip') {
      const { vehicle_no, driver_name, start_km, assigned_route = 'General Route' } = payload || {};
      if (!vehicle_no || !start_km) return res.status(400).json({ error: 'Vehicle number and start km are required' });

      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const countRes = await query('SELECT COUNT(*)::int AS cnt FROM distribution_van_trips WHERE tenant_id = $1', [tid]);
      const nextNum = (countRes.rows[0]?.cnt || 0) + 1;
      const tripNo = `TRP-${dateStr}-${String(nextNum).padStart(4, '0')}`;

      const tr = await query(`
        INSERT INTO distribution_van_trips
          (tenant_id, trip_no, vehicle_no, driver_name, trip_date, start_km, assigned_route, start_time, status, created_at)
        VALUES
          ($1, $2, $3, $4, CURRENT_DATE, $5, $6, now(), 'started', now())
        RETURNING id, trip_no, vehicle_no, driver_name, start_km, assigned_route, status
      `, [tid, tripNo, vehicle_no, driver_name || 'Assigned Driver', Number(start_km), assigned_route]);

      return res.json({ ok: true, trip: tr.rows[0] });
    }

    return res.status(400).json({ error: `Unknown action type: ${type}` });
  } catch (err) {
    console.error('AI action execution error:', err);
    res.status(500).json({ error: err.message || 'Failed to execute autonomous action' });
  }
});

// GET /api/ai/brief — Get quick executive summary & alert counts
router.get('/brief', async (req, res) => {
  try {
    const tid = req.user.tenantId;
    const ctx = await gatherTenantContext(tid);

    res.json({
      ok: true,
      business_name: ctx.business_name,
      currency: ctx.currency,
      sales_today: ctx.sales.revenue,
      sales_count: ctx.sales.count,
      expenses_today: ctx.expenses.total,
      net_profit: ctx.net_profit_estimate,
      low_stock_count: ctx.low_stock.length,
      active_orders: ctx.active_kot_orders,
      van_trips: ctx.distribution?.trips || 0,
      photo_verified_visits: ctx.distribution?.verified_visits || 0,
      has_gemini_key: !!(ctx.gemini_api_key && ctx.gemini_api_key.trim().length > 10),
      has_groq_key: !!(ctx.groq_api_key && ctx.groq_api_key.trim().length > 10)
    });
  } catch (err) {
    console.error('AI brief error:', err);
    res.status(500).json({ error: 'Failed to generate AI brief' });
  }
});

// POST /api/ai/test-key — Test connection with Groq or Gemini API
router.post('/test-key', async (req, res) => {
  try {
    const { api_key, provider = 'auto' } = req.body || {};
    const rawKey = (api_key || '').trim();
    const isGroq = provider === 'groq' || rawKey.startsWith('gsk_');
    const key = rawKey || (isGroq ? process.env.GROQ_API_KEY : process.env.GEMINI_API_KEY);

    if (!key || key.trim().length < 10) {
      return res.status(400).json({ error: `A valid ${isGroq ? 'Groq' : 'Gemini'} API Key is required` });
    }

    const startTime = Date.now();
    const testContext = {
      business_name: 'Test Store',
      business_pack: 'retail',
      currency: 'PKR',
      today: new Date().toISOString().slice(0, 10),
      sales: { revenue: 0, count: 0, cash_collected: 0, credit_given: 0 },
      expenses: { total: 0 },
      net_profit_estimate: 0,
      low_stock: [],
      active_kot_orders: 0,
      customer_debtors: [],
      top_products_7d: []
    };

    let reply;
    let modelName;
    if (isGroq) {
      reply = await askGroq(key.trim(), 'Test connection. Reply in 1 short sentence: Connection established successfully.', testContext);
      modelName = 'llama-3.3-70b-versatile (Groq Cloud LPU)';
    } else {
      reply = await askGemini(key.trim(), 'Test connection. Reply in 1 short sentence: Connection established successfully.', testContext);
      modelName = 'gemini-2.0-flash (Google Cloud)';
    }
    const latency = Date.now() - startTime;

    res.json({
      ok: true,
      model: modelName,
      latency_ms: latency,
      reply
    });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Connection test failed. Check your API key.' });
  }
});

export default router;
