// Staff: employees CRUD (PIN stored as bcrypt pin_hash), attendance, payroll.
import bcrypt from 'bcryptjs';
import { query, getClient, nowIso, flags01 } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant } from '../auth.js';
import { todayKey } from '../saleService.js';
import { logAudit } from '../audit.js';

const employeesRouter = newRouter();
const attendanceRouter = newRouter();
const payrollRouter = newRouter();
employeesRouter.use(requireAuth, requireTenant);
attendanceRouter.use(requireAuth, requireTenant);
payrollRouter.use(requireAuth, requireTenant);

function currentMonth() {
  return todayKey().slice(0, 7); // business month (Asia/Karachi), YYYY-MM
}

const ATTENDANCE_STATUSES = ['present', 'absent', 'late', 'half_day', 'leave'];

function daysInMonth(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

async function resolveBranchId(tid, branchId, fallback) {
  if (branchId === undefined || branchId === null || branchId === '') return fallback ?? null;
  const r = await query('SELECT id FROM branches WHERE tenant_id = $1 AND id = $2', [tid, Number(branchId)]);
  if (!r.rows[0]) throw Object.assign(new Error(`Branch #${branchId} not found`), { status: 400 });
  return Number(branchId);
}

// ---------- Attendance ----------
attendanceRouter.get('/', async (req, res) => {
  const tid = req.user.tenantId;
  const date = req.query.date || todayKey();
  const r = await query(
    `SELECT e.id, e.name, e.role, e.branch, a.status
     FROM employees e LEFT JOIN attendance a ON a.employee_id = e.id AND a.tenant_id = $1 AND a.date = $2
     WHERE e.tenant_id = $1 AND e.is_active = true ORDER BY e.name`,
    [tid, date]
  );
  res.json({ date, records: r.rows });
});

attendanceRouter.post('/', async (req, res) => {
  const tid = req.user.tenantId;
  const { date, records } = req.body || {};
  if (!date) return res.status(400).json({ error: 'date is required' });
  if (!Array.isArray(records) || records.length === 0) {
    return res.status(400).json({ error: 'records must be a non-empty array' });
  }
  const client = await getClient();
  try {
    await client.query('BEGIN');
    for (const rec of records) {
      const empId = Number(rec.employee_id);
      if (!empId) throw Object.assign(new Error('Each record needs employee_id'), { status: 400 });
      const er = await client.query('SELECT id FROM employees WHERE tenant_id = $1 AND id = $2 AND is_active = true', [tid, empId]);
      if (!er.rows[0]) throw Object.assign(new Error(`Employee #${empId} not found or inactive`), { status: 400 });
      if (rec.status !== undefined && rec.status !== null && rec.status !== '' && !ATTENDANCE_STATUSES.includes(rec.status)) {
        throw Object.assign(new Error(`status must be one of: ${ATTENDANCE_STATUSES.join(', ')}`), { status: 400 });
      }
      await client.query(
        `INSERT INTO attendance (tenant_id, employee_id, date, status) VALUES ($1, $2, $3, $4)
         ON CONFLICT (tenant_id, employee_id, date) DO UPDATE SET status = excluded.status`,
        [tid, empId, date, rec.status || 'present']
      );
    }
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    if (err.status === 400) return res.status(400).json({ error: err.message });
    throw err;
  } finally {
    client.release();
  }
  try { await logAudit(req.user.id, 'attendance.mark', 'attendance', null, { date, count: records.length }, tid); } catch {}
  res.json({ ok: true, date, count: records.length });
});

// ---------- Payroll ----------
payrollRouter.get('/', async (req, res) => {
  const tid = req.user.tenantId;
  const month = req.query.month || currentMonth();
  const r = await query(
    `SELECT p.*, e.name AS employee_name, e.role
     FROM payroll p JOIN employees e ON e.id = p.employee_id AND e.tenant_id = $1
     WHERE p.tenant_id = $1 AND p.month = $2 ORDER BY e.name`,
    [tid, month]
  );
  res.json({ month, records: r.rows.map(flags01) });
});

payrollRouter.post('/', async (req, res) => {
  const tid = req.user.tenantId;
  const month = (req.body || {}).month || currentMonth();
  if (!/^\d{4}-\d{2}$/.test(month)) return res.status(400).json({ error: 'month must be YYYY-MM' });
  const er = await query('SELECT id, salary FROM employees WHERE tenant_id = $1 AND is_active = true', [tid]);
  const pr = await query('SELECT employee_id FROM payroll WHERE tenant_id = $1 AND month = $2', [tid, month]);
  const exists = new Set(pr.rows.map((r) => r.employee_id));
  const client = await getClient();
  let created = 0;
  try {
    await client.query('BEGIN');
    const dim = daysInMonth(month);
    for (const e of er.rows) {
      if (exists.has(e.id)) continue;
      const basic = Number(e.salary) || 0;
      // Absent days (and half days at half rate) deduct per-day salary.
      let absentDays = 0;
      try {
        const ar = await client.query(
          `SELECT status, COUNT(*) AS c FROM attendance
           WHERE tenant_id = $1 AND employee_id = $2 AND date LIKE $3 GROUP BY status`,
          [tid, e.id, `${month}-%`]
        );
        for (const r of ar.rows) {
          if (r.status === 'absent') absentDays += Number(r.c) || 0;
          if (r.status === 'half_day') absentDays += (Number(r.c) || 0) * 0.5;
        }
      } catch { /* attendance optional */ }
      const absentDeduction = Math.round((basic / dim) * absentDays * 100) / 100;
      // Service commission from completed appointments in the month.
      let commission = 0;
      try {
        const cr = await client.query(
          `SELECT COALESCE(SUM(price * commission_pct / 100), 0) AS c FROM appointments
           WHERE tenant_id = $1 AND staff_id = $2 AND date LIKE $3 AND status IN ('done', 'completed')`,
          [tid, e.id, `${month}-%`]
        );
        commission = Math.round((Number(cr.rows[0]?.c) || 0) * 100) / 100;
      } catch { /* appointments optional */ }
      const deductions = Math.min(basic, absentDeduction);
      const net = Math.round((basic - deductions + commission) * 100) / 100;
      await client.query(
        'INSERT INTO payroll (tenant_id, employee_id, month, basic, deductions, net, paid, created_at) VALUES ($1, $2, $3, $4, $5, $6, false, $7)',
        [tid, e.id, month, basic, deductions, net, nowIso()]
      );
      created++;
    }
    await client.query('COMMIT');
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch { /* ignore */ }
    throw err;
  } finally {
    client.release();
  }
  try { await logAudit(req.user.id, 'payroll.generate', 'payroll', null, { month, created }, tid); } catch {}
  res.status(201).json({ ok: true, month, created });
});

payrollRouter.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const pr = await query('SELECT * FROM payroll WHERE tenant_id = $1 AND id = $2', [tid, id]);
  const p = pr.rows[0];
  if (!p) return res.status(404).json({ error: 'Payroll record not found' });
  const { deductions, paid } = req.body || {};
  if (deductions !== undefined && (!Number.isFinite(Number(deductions)) || Number(deductions) < 0)) {
    return res.status(400).json({ error: 'deductions must be a non-negative number' });
  }
  const basic = Number(p.basic) || 0;
  const newDeductions = Math.min(basic, deductions === undefined ? Number(p.deductions) || 0 : Number(deductions) || 0);
  const newPaid = paid === undefined ? p.paid : !!paid;
  let commission = 0;
  try {
    const cr = await query(
      `SELECT COALESCE(SUM(price * commission_pct / 100), 0) AS c FROM appointments
       WHERE tenant_id = $1 AND staff_id = $2 AND date LIKE $3 AND status IN ('done', 'completed')`,
      [tid, p.employee_id, `${p.month}-%`]
    );
    commission = Math.round((Number(cr.rows[0]?.c) || 0) * 100) / 100;
  } catch { /* appointments optional */ }
  const net = Math.max(0, Math.round((basic - newDeductions + commission) * 100) / 100);
  await query('UPDATE payroll SET deductions = $1, net = $2, paid = $3 WHERE tenant_id = $4 AND id = $5',
    [newDeductions, net, newPaid, tid, id]);
  // Salary actually paid must hit the cash book (day-close counts cash expenses).
  if (newPaid && !p.paid && net > 0) {
    try {
      const er2 = await query('SELECT name FROM employees WHERE tenant_id = $1 AND id = $2', [tid, p.employee_id]);
      await query(
        'INSERT INTO expenses (tenant_id, date, category, amount, note, by_user, voucher_no, payment_mode, paid_to, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)',
        [tid, todayKey(), 'Salary', net, `Salary ${p.month}`, req.user.id, `SAL-${p.month}-${p.employee_id}`, 'cash', er2.rows[0]?.name || 'Staff', nowIso()]
      );
    } catch { /* expense mirror best-effort */ }
  }
  try { await logAudit(req.user.id, 'payroll.update', 'payroll', id, { deductions: newDeductions, paid: newPaid }, tid); } catch {}
  res.json({ ok: true, id, deductions: newDeductions, commission, net, paid: newPaid ? 1 : 0 });
});

// ---------- Employees CRUD ----------
employeesRouter.get('/', async (req, res) => {
  const r = await query(
    'SELECT id, tenant_id, branch_id, name, role, branch, phone, salary, employee_code, blood_group, emergency_contact, photo_url, assigned_route, commission_rate, monthly_target, vehicle_type, vehicle_no, is_active, created_at FROM employees WHERE tenant_id = $1 AND is_active = true ORDER BY name',
    [req.user.tenantId]
  );
  res.json(r.rows.map(flags01));
});

employeesRouter.post('/', async (req, res) => {
  const tid = req.user.tenantId;
  const { name, role, branch, branch_id, phone, salary, pin, employee_code, blood_group, emergency_contact, photo_url, assigned_route, commission_rate, monthly_target, vehicle_type, vehicle_no } = req.body || {};
  if (!name || !String(name).trim()) return res.status(400).json({ error: 'name is required' });
  let resolvedBranchId;
  try {
    resolvedBranchId = await resolveBranchId(tid, branch_id, req.user.branchId);
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message });
    throw err;
  }
  const pinHash = pin ? bcrypt.hashSync(String(pin), 10) : null;
  const ir = await query(
    `INSERT INTO employees (tenant_id, branch_id, name, role, branch, phone, salary, pin_hash, employee_code, blood_group, emergency_contact, photo_url, assigned_route, commission_rate, monthly_target, vehicle_type, vehicle_no, is_active, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, true, $18) RETURNING id`,
    [tid, resolvedBranchId, String(name).trim(), role || null, branch || null, phone || null, Number(salary) || 0, pinHash,
     employee_code ? String(employee_code).trim() : null, blood_group ? String(blood_group).trim() : null,
     emergency_contact ? String(emergency_contact).trim() : null, photo_url ? String(photo_url) : null,
     assigned_route ? String(assigned_route).trim() : null, Number(commission_rate) || 0, Number(monthly_target) || 0,
     vehicle_type ? String(vehicle_type).trim() : null, vehicle_no ? String(vehicle_no).trim() : null, nowIso()]
  );
  const newId = ir.rows[0].id;
  try { await logAudit(req.user.id, 'employee.create', 'employees', newId, { name: String(name).trim(), role }, tid); } catch {}
  res.status(201).json({ id: newId });
});

employeesRouter.get('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const r = await query(
    'SELECT id, tenant_id, branch_id, name, role, branch, phone, salary, employee_code, blood_group, emergency_contact, photo_url, assigned_route, commission_rate, monthly_target, vehicle_type, vehicle_no, is_active, created_at FROM employees WHERE tenant_id = $1 AND id = $2',
    [req.user.tenantId, id]
  );
  const e = r.rows[0];
  if (!e) return res.status(404).json({ error: 'Employee not found' });
  res.json(flags01(e));
});

employeesRouter.put('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const er = await query('SELECT id FROM employees WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!er.rows[0]) return res.status(404).json({ error: 'Employee not found' });
  const { name, role, branch, branch_id, phone, salary, is_active, pin, employee_code, blood_group, emergency_contact, photo_url, assigned_route, commission_rate, monthly_target, vehicle_type, vehicle_no } = req.body || {};
  const sets = [];
  const vals = [];
  if (name !== undefined) { sets.push(`name = $${vals.length + 1}`); vals.push(String(name).trim()); }
  if (role !== undefined) { sets.push(`role = $${vals.length + 1}`); vals.push(role || null); }
  if (branch !== undefined) { sets.push(`branch = $${vals.length + 1}`); vals.push(branch || null); }
  if (branch_id !== undefined) {
    try {
      vals.push(await resolveBranchId(tid, branch_id, null));
    } catch (err) {
      if (err.status === 400) return res.status(400).json({ error: err.message });
      throw err;
    }
    sets.push(`branch_id = $${vals.length}`);
  }
  if (phone !== undefined) { sets.push(`phone = $${vals.length + 1}`); vals.push(phone || null); }
  if (salary !== undefined) { sets.push(`salary = $${vals.length + 1}`); vals.push(Number(salary) || 0); }
  if (is_active !== undefined) { sets.push(`is_active = $${vals.length + 1}`); vals.push(!!is_active); }
  if (pin !== undefined) { sets.push(`pin_hash = $${vals.length + 1}`); vals.push(pin ? bcrypt.hashSync(String(pin), 10) : null); }
  if (employee_code !== undefined) { sets.push(`employee_code = $${vals.length + 1}`); vals.push(employee_code ? String(employee_code).trim() : null); }
  if (blood_group !== undefined) { sets.push(`blood_group = $${vals.length + 1}`); vals.push(blood_group ? String(blood_group).trim() : null); }
  if (emergency_contact !== undefined) { sets.push(`emergency_contact = $${vals.length + 1}`); vals.push(emergency_contact ? String(emergency_contact).trim() : null); }
  if (photo_url !== undefined) { sets.push(`photo_url = $${vals.length + 1}`); vals.push(photo_url ? String(photo_url) : null); }
  if (assigned_route !== undefined) { sets.push(`assigned_route = $${vals.length + 1}`); vals.push(assigned_route ? String(assigned_route).trim() : null); }
  if (commission_rate !== undefined) { sets.push(`commission_rate = $${vals.length + 1}`); vals.push(Number(commission_rate) || 0); }
  if (monthly_target !== undefined) { sets.push(`monthly_target = $${vals.length + 1}`); vals.push(Number(monthly_target) || 0); }
  if (vehicle_type !== undefined) { sets.push(`vehicle_type = $${vals.length + 1}`); vals.push(vehicle_type ? String(vehicle_type).trim() : null); }
  if (vehicle_no !== undefined) { sets.push(`vehicle_no = $${vals.length + 1}`); vals.push(vehicle_no ? String(vehicle_no).trim() : null); }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update' });
  vals.push(tid, id);
  await query(`UPDATE employees SET ${sets.join(', ')} WHERE tenant_id = $${vals.length - 1} AND id = $${vals.length}`, vals);
  try { await logAudit(req.user.id, 'employee.update', 'employees', id, { name, role, branch, salary, is_active }, tid); } catch {}
  res.json({ ok: true });
});

employeesRouter.delete('/:id', async (req, res) => {
  const id = Number(req.params.id);
  const tid = req.user.tenantId;
  const er = await query('SELECT id FROM employees WHERE tenant_id = $1 AND id = $2', [tid, id]);
  if (!er.rows[0]) return res.status(404).json({ error: 'Employee not found' });
  await query('UPDATE employees SET is_active = false WHERE tenant_id = $1 AND id = $2', [tid, id]);
  try { await logAudit(req.user.id, 'employee.delete', 'employees', id, {}, tid); } catch {}
  res.json({ ok: true });
});

export { employeesRouter, attendanceRouter, payrollRouter };
