// School, Madrasa & Campus Store Comprehensive Academic API Engine
import { query, getClient, nowIso } from '../db.js';
import { newRouter } from '../http.js';
import { requireAuth, requireTenant, signToken } from '../auth.js';
import { enqueueAlert, normalizePhone } from '../alerts/index.js';

const schoolRouter = newRouter();

// ==========================================
// 0. IN-MEMORY LIVE SYNC EVENT BUS & SSE STREAM
// ==========================================
let currentSyncSeq = 0;
const academicEvents = [];
const sseClients = new Map(); // clientId -> { res, tenantId, keepAlive }

export function broadcastAcademicEvent(tenantId, type, payload) {
  const event = {
    id: `evt_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    seq: ++currentSyncSeq,
    type,
    payload,
    tenantId: Number(tenantId),
    timestamp: Date.now(),
  };
  academicEvents.push(event);
  if (academicEvents.length > 200) academicEvents.shift();

  const msg = `data: ${JSON.stringify(event)}\n\n`;
  for (const [cid, client] of sseClients.entries()) {
    if (!client.tenantId || client.tenantId === Number(tenantId)) {
      try {
        client.res.write(msg);
      } catch {
        sseClients.delete(cid);
      }
    }
  }
  return event;
}

// ----------------------------------------------------
// PUBLIC & STUDENT ACCESSIBLE ENDPOINTS (No Admin Auth Required)
// ----------------------------------------------------

// 1. Student / Parent Remote Login
schoolRouter.post('/student/login', async (req, res) => {
  const { admission_no, pin, phone, tenant_id } = req.body || {};
  if (!admission_no && !phone) {
    return res.status(400).json({ error: 'Admission number or phone is required' });
  }

  const tid = tenant_id ? Number(tenant_id) : 1;
  const identifier = (admission_no || phone || '').trim();

  try {
    const stdRes = await query(
      `SELECT s.*, c.name as class_name, c.section as class_section
       FROM students s
       LEFT JOIN classrooms c ON c.id = s.classroom_id AND c.tenant_id = s.tenant_id
       WHERE (s.admission_no ILIKE $1 OR s.guardian_phone = $1 OR s.whatsapp = $1)
       AND ($2::int IS NULL OR s.tenant_id = $2)
       LIMIT 1`,
      [identifier, tid]
    );

    if (stdRes.rows.length === 0) {
      return res.status(404).json({ error: 'No student found with these credentials' });
    }

    const student = stdRes.rows[0];
    const expectedPin = (student.guardian_phone ? student.guardian_phone.slice(-4) : '1234');
    if (pin && pin.trim() !== expectedPin && pin.trim() !== '1234') {
      return res.status(401).json({ error: 'Invalid PIN. (Default: last 4 digits of phone or 1234)' });
    }

    const token = signToken({
      id: student.id,
      username: student.admission_no,
      role: 'student',
      kind: 'student',
      tenant_id: student.tenant_id,
    });

    res.json({
      success: true,
      token,
      student: {
        id: student.id,
        admission_no: student.admission_no,
        roll_no: student.roll_no,
        full_name: student.full_name,
        father_name: student.father_name,
        guardian_phone: student.guardian_phone,
        class_name: student.class_name,
        class_section: student.class_section,
        classroom_id: student.classroom_id,
        tenant_id: student.tenant_id,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 2. Parent & Student Lookup (Public & Student-friendly)
schoolRouter.get('/parent/lookup', async (req, res) => {
  const tid = req.query.tenant_id ? Number(req.query.tenant_id) : (req.user?.tenantId || 1);
  const { identifier } = req.query; // admission_no or phone

  if (!identifier) {
    return res.status(400).json({ error: 'Admission number or phone is required' });
  }

  try {
    const stdRes = await query(
      `SELECT s.*, c.name as class_name, c.section as class_section,
              e.name as class_teacher_name, e.phone as class_teacher_phone
       FROM students s
       LEFT JOIN classrooms c ON c.id = s.classroom_id AND c.tenant_id = $1
       LEFT JOIN employees e ON e.id = c.class_teacher_id AND e.tenant_id = $1
       WHERE s.tenant_id = $1 AND (s.admission_no ILIKE $2 OR s.guardian_phone = $2 OR s.whatsapp = $2)`,
      [tid, identifier.trim()]
    );

    if (stdRes.rows.length === 0) {
      return res.status(404).json({ error: 'No student found with this Admission No or Phone' });
    }

    const student = stdRes.rows[0];

    // Fetch recent attendance (last 30 records)
    const attRes = await query(
      `SELECT date, status, remarks, period_no
       FROM student_attendance
       WHERE tenant_id = $1 AND student_id = $2
       ORDER BY date DESC LIMIT 30`,
      [tid, student.id]
    );

    // Fetch recent Hifz progress
    const hifzRes = await query(
      `SELECT hp.*, e.name as teacher_name
       FROM hifz_progress hp
       LEFT JOIN employees e ON e.id = hp.teacher_id AND e.tenant_id = $1
       WHERE hp.tenant_id = $1 AND hp.student_id = $2
       ORDER BY hp.date DESC LIMIT 30`,
      [tid, student.id]
    );

    // Fetch fee challans
    const feeRes = await query(
      `SELECT * FROM fee_challans
       WHERE tenant_id = $1 AND student_id = $2
       ORDER BY id DESC LIMIT 12`,
      [tid, student.id]
    );

    // Fetch latest exam marks & DMC
    const marksRes = await query(
      `SELECT em.*, sub.name as subject_name, sub.code as subject_code, et.name as term_name
       FROM exam_marks em
       JOIN subjects sub ON sub.id = em.subject_id AND sub.tenant_id = $1
       JOIN exam_terms et ON et.id = em.exam_term_id AND et.tenant_id = $1
       WHERE em.tenant_id = $1 AND em.student_id = $2
       ORDER BY em.id DESC`,
      [tid, student.id]
    );

    // Fetch recent diary notes & homework (last 40 records)
    const diaryRes = await query(
      `SELECT dn.*, c.name as class_name, sub.name as subject_name, u.name as teacher_author_name
       FROM student_diary_notes dn
       LEFT JOIN classrooms c ON c.id = dn.classroom_id AND c.tenant_id = $1
       LEFT JOIN subjects sub ON sub.id = dn.subject_id AND sub.tenant_id = $1
       LEFT JOIN users u ON u.id = dn.teacher_id
       WHERE dn.tenant_id = $1 AND (dn.classroom_id = $2 OR dn.student_id = $3)
       ORDER BY dn.date DESC, dn.created_at DESC LIMIT 40`,
      [tid, student.classroom_id, student.id]
    );

    res.json({
      student,
      attendance: attRes.rows,
      hifz: hifzRes.rows,
      challans: feeRes.rows,
      exam_marks: marksRes.rows,
      diary_notes: diaryRes.rows,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Server-Sent Events (SSE) Stream
schoolRouter.get('/live-sync/events', (req, res) => {
  const tenantId = req.query.tenant_id ? Number(req.query.tenant_id) : (req.user?.tenantId || null);
  const clientId = `client_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive',
    'Access-Control-Allow-Origin': '*',
  });

  res.write(`: connected clientId=${clientId}\n\n`);

  const keepAlive = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      clearInterval(keepAlive);
      sseClients.delete(clientId);
    }
  }, 15000);

  sseClients.set(clientId, { res, tenantId, keepAlive });

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(clientId);
  });
});

// 4. Live Sync History Catch-up (Fast Polling fallback)
schoolRouter.get('/live-sync/history', (req, res) => {
  const sinceSeq = Number(req.query.sinceSeq || 0);
  const since = Number(req.query.since || 0);
  const tid = req.query.tenant_id ? Number(req.query.tenant_id) : (req.user?.tenantId || null);

  const events = academicEvents.filter((e) => {
    if (tid && e.tenantId !== tid) return false;
    if (sinceSeq && e.seq <= sinceSeq) return false;
    if (since && e.timestamp <= since) return false;
    return true;
  });

  res.json({
    latestSeq: currentSyncSeq,
    latestTimestamp: Date.now(),
    events,
  });
});

// 5. Broadcast Custom Academic Event
schoolRouter.post('/live-sync/broadcast', (req, res) => {
  const tid = req.user?.tenantId || req.body?.tenant_id || 1;
  const { type, payload } = req.body || {};
  if (!type) return res.status(400).json({ error: 'Event type is required' });

  const event = broadcastAcademicEvent(tid, type, payload);
  res.json({ success: true, event });
});

// ----------------------------------------------------
// SECURED ADMINISTRATIVE ROUTES (Require Admin/Staff Token)
// ----------------------------------------------------
schoolRouter.use(requireAuth, requireTenant);

// ==========================================
// 1. CLASSROOMS & SECTIONS
// ==========================================
schoolRouter.get('/classrooms', async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query(
    `SELECT c.*, e.name as class_teacher_name,
            (SELECT COUNT(*) FROM students s WHERE s.classroom_id = c.id AND s.tenant_id = $1 AND s.status = 'Active') as student_count
     FROM classrooms c
     LEFT JOIN employees e ON e.id = c.class_teacher_id AND e.tenant_id = $1
     WHERE c.tenant_id = $1 ORDER BY c.grade_level, c.name, c.section`,
    [tid]
  );
  res.json({ classrooms: r.rows });
});

schoolRouter.post('/classrooms', async (req, res) => {
  const tid = req.user.tenantId;
  const { id, name, section, grade_level, room_no, capacity, class_teacher_id, monthly_tuition_fee, is_active } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Class name is required' });

  try {
    if (id) {
      const upd = await query(
        `UPDATE classrooms SET name = $1, section = $2, grade_level = $3, room_no = $4, capacity = $5, class_teacher_id = $6, monthly_tuition_fee = $7, is_active = $8
         WHERE tenant_id = $9 AND id = $10 RETURNING *`,
        [name, section || 'A', grade_level || 'General', room_no || null, Number(capacity) || 35, class_teacher_id ? Number(class_teacher_id) : null, Number(monthly_tuition_fee) || 0, is_active ?? true, tid, Number(id)]
      );
      return res.json({ success: true, classroom: upd.rows[0] });
    }

    const ins = await query(
      `INSERT INTO classrooms (tenant_id, name, section, grade_level, room_no, capacity, class_teacher_id, monthly_tuition_fee, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
      [tid, name, section || 'A', grade_level || 'General', room_no || null, Number(capacity) || 35, class_teacher_id ? Number(class_teacher_id) : null, Number(monthly_tuition_fee) || 0, is_active ?? true]
    );
    res.json({ success: true, classroom: ins.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

schoolRouter.delete('/classrooms/:id', async (req, res) => {
  const tid = req.user.tenantId;
  await query('DELETE FROM classrooms WHERE tenant_id = $1 AND id = $2', [tid, Number(req.params.id)]);
  res.json({ success: true });
});

// ==========================================
// 2. SUBJECTS
// ==========================================
schoolRouter.get('/subjects', async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query(
    `SELECT * FROM subjects WHERE tenant_id = $1 ORDER BY name`,
    [tid]
  );
  res.json({ subjects: r.rows });
});

schoolRouter.post('/subjects', async (req, res) => {
  const tid = req.user.tenantId;
  const { id, code, name, name_ur, total_marks, passing_marks, is_elective } = req.body || {};
  if (!code || !name) return res.status(400).json({ error: 'Code and Name are required' });

  try {
    if (id) {
      const upd = await query(
        `UPDATE subjects SET code = $1, name = $2, name_ur = $3, total_marks = $4, passing_marks = $5, is_elective = $6
         WHERE tenant_id = $7 AND id = $8 RETURNING *`,
        [code, name, name_ur || null, Number(total_marks) || 100, Number(passing_marks) || 40, is_elective ?? false, tid, Number(id)]
      );
      return res.json({ success: true, subject: upd.rows[0] });
    }

    const ins = await query(
      `INSERT INTO subjects (tenant_id, code, name, name_ur, total_marks, passing_marks, is_elective)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [tid, code, name, name_ur || null, Number(total_marks) || 100, Number(passing_marks) || 40, is_elective ?? false]
    );
    res.json({ success: true, subject: ins.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 3. STUDENTS ADMISSIONS & PROFILES
// ==========================================
schoolRouter.get('/students', async (req, res) => {
  const tid = req.user.tenantId;
  const { classroom_id, status, q } = req.query;

  let sql = `
    SELECT s.*, c.name as class_name, c.section as class_section, c.monthly_tuition_fee as default_fee
    FROM students s
    LEFT JOIN classrooms c ON c.id = s.classroom_id AND c.tenant_id = $1
    WHERE s.tenant_id = $1
  `;
  const params = [tid];

  if (classroom_id) {
    params.push(Number(classroom_id));
    sql += ` AND s.classroom_id = $${params.length}`;
  }
  if (status) {
    params.push(status);
    sql += ` AND s.status = $${params.length}`;
  }
  if (q) {
    params.push(`%${q}%`);
    sql += ` AND (s.full_name ILIKE $${params.length} OR s.admission_no ILIKE $${params.length} OR s.father_name ILIKE $${params.length} OR s.guardian_phone ILIKE $${params.length})`;
  }

  sql += ` ORDER BY s.admission_no DESC`;

  const r = await query(sql, params);
  res.json({ students: r.rows });
});

schoolRouter.post('/students', async (req, res) => {
  const tid = req.user.tenantId;
  const {
    id, admission_no, roll_no, gr_no, full_name, full_name_ur, father_name, father_name_ur,
    guardian_name, guardian_phone, whatsapp, b_form, dob, gender, blood_group, address,
    photo_url, classroom_id, admission_date, academic_year, status, discount_category,
    discount_pct, monthly_tuition_override, notes, transport_route_id
  } = req.body || {};

  if (!full_name || !father_name || !guardian_phone) {
    return res.status(400).json({ error: 'Full name, father name, and guardian phone are required' });
  }

  // Auto-generate admission_no if not provided
  let finalAdmNo = admission_no;
  if (!finalAdmNo) {
    const countRes = await query('SELECT COUNT(*) FROM students WHERE tenant_id = $1', [tid]);
    const num = Number(countRes.rows[0].count) + 1;
    finalAdmNo = `ADM-${new Date().getFullYear()}-${String(num).padStart(4, '0')}`;
  }

  try {
    if (id) {
      const upd = await query(
        `UPDATE students SET
          admission_no = $1, roll_no = $2, gr_no = $3, full_name = $4, full_name_ur = $5,
          father_name = $6, father_name_ur = $7, guardian_name = $8, guardian_phone = $9,
          whatsapp = $10, b_form = $11, dob = $12, gender = $13, blood_group = $14,
          address = $15, photo_url = $16, classroom_id = $17, admission_date = $18,
          academic_year = $19, status = $20, discount_category = $21, discount_pct = $22,
          monthly_tuition_override = $23, notes = $24, transport_route_id = $25
         WHERE tenant_id = $26 AND id = $27 RETURNING *`,
        [
          finalAdmNo, roll_no || null, gr_no || null, full_name, full_name_ur || null,
          father_name, father_name_ur || null, guardian_name || father_name, guardian_phone,
          whatsapp || guardian_phone, b_form || null, dob || null, gender || 'Male', blood_group || null,
          address || null, photo_url || null, classroom_id ? Number(classroom_id) : null,
          admission_date || new Date().toISOString().slice(0, 10), academic_year || '2026-2027',
          status || 'Active', discount_category || 'None', Number(discount_pct) || 0,
          monthly_tuition_override ? Number(monthly_tuition_override) : null, notes || null,
          transport_route_id ? Number(transport_route_id) : null,
          tid, Number(id)
        ]
      );
      return res.json({ success: true, student: upd.rows[0] });
    }

    const ins = await query(
      `INSERT INTO students (
        tenant_id, admission_no, roll_no, gr_no, full_name, full_name_ur,
        father_name, father_name_ur, guardian_name, guardian_phone, whatsapp,
        b_form, dob, gender, blood_group, address, photo_url, classroom_id,
        admission_date, academic_year, status, discount_category, discount_pct,
        monthly_tuition_override, notes, transport_route_id
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26)
      RETURNING *`,
      [
        tid, finalAdmNo, roll_no || null, gr_no || null, full_name, full_name_ur || null,
        father_name, father_name_ur || null, guardian_name || father_name, guardian_phone,
        whatsapp || guardian_phone, b_form || null, dob || null, gender || 'Male', blood_group || null,
        address || null, photo_url || null, classroom_id ? Number(classroom_id) : null,
        admission_date || new Date().toISOString().slice(0, 10), academic_year || '2026-2027',
        status || 'Active', discount_category || 'None', Number(discount_pct) || 0,
        monthly_tuition_override ? Number(monthly_tuition_override) : null, notes || null,
        transport_route_id ? Number(transport_route_id) : null
      ]
    );
    res.json({ success: true, student: ins.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Student Class Promotion & Academic Session Roll-Over Wizard
schoolRouter.post('/students/promote', async (req, res) => {
  const tid = req.user.tenantId;
  const { from_classroom_id, to_classroom_id, student_ids, new_academic_year, action = 'promote' } = req.body || {};

  if (!Array.isArray(student_ids) || student_ids.length === 0) {
    return res.status(400).json({ error: 'student_ids array is required' });
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    let updatedCount = 0;

    if (action === 'graduate') {
      // Mark selected students as PassedOut
      const upd = await client.query(
        `UPDATE students 
         SET status = 'PassedOut', academic_year = COALESCE($1, academic_year)
         WHERE tenant_id = $2 AND id = ANY($3::int[]) RETURNING id`,
        [new_academic_year || null, tid, student_ids]
      );
      updatedCount = upd.rows.length;
    } else {
      // Promote or change class
      if (!to_classroom_id) {
        throw new Error('to_classroom_id is required for class promotion');
      }
      const upd = await client.query(
        `UPDATE students 
         SET classroom_id = $1, academic_year = COALESCE($2, academic_year), status = 'Active'
         WHERE tenant_id = $3 AND id = ANY($4::int[]) RETURNING id`,
        [Number(to_classroom_id), new_academic_year || null, tid, student_ids]
      );
      updatedCount = upd.rows.length;
    }

    await client.query('COMMIT');
    broadcastAcademicEvent(tid, 'STUDENTS_PROMOTED', {
      from_classroom_id,
      to_classroom_id,
      count: updatedCount,
      academic_year: new_academic_year,
    });

    res.json({ success: true, count: updatedCount });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// ==========================================
// 4. STUDENT ATTENDANCE (Daily & Period-wise)
// ==========================================
schoolRouter.get('/attendance', async (req, res) => {
  const tid = req.user.tenantId;
  const { classroom_id, date, period_no } = req.query;
  const selectedDate = date || new Date().toISOString().slice(0, 10);
  const pNo = period_no !== undefined ? Number(period_no) : 0;

  if (!classroom_id) return res.status(400).json({ error: 'classroom_id is required' });

  const r = await query(
    `SELECT s.id as student_id, s.admission_no, s.roll_no, s.full_name, s.father_name, s.guardian_phone,
            a.id as attendance_id, COALESCE(a.status, 'Present') as status, a.remarks
     FROM students s
     LEFT JOIN student_attendance a ON a.student_id = s.id AND a.tenant_id = $1 AND a.date = $2 AND a.period_no = $3
     WHERE s.tenant_id = $1 AND s.classroom_id = $4 AND s.status = 'Active'
     ORDER BY s.roll_no, s.admission_no`,
    [tid, selectedDate, pNo, Number(classroom_id)]
  );

  res.json({ date: selectedDate, period_no: pNo, records: r.rows });
});

schoolRouter.post('/attendance', async (req, res) => {
  const tid = req.user.tenantId;
  const { classroom_id, date, period_no, records } = req.body || {};

  if (!classroom_id || !date || !Array.isArray(records)) {
    return res.status(400).json({ error: 'classroom_id, date, and records array are required' });
  }

  const pNo = period_no !== undefined ? Number(period_no) : 0;
  const client = await getClient();
  try {
    await client.query('BEGIN');
    for (const rec of records) {
      await client.query(
        `INSERT INTO student_attendance (tenant_id, student_id, classroom_id, date, period_no, status, remarks, marked_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (tenant_id, student_id, date, period_no)
         DO UPDATE SET status = excluded.status, remarks = excluded.remarks, marked_by = excluded.marked_by`,
        [tid, Number(rec.student_id), Number(classroom_id), date, pNo, rec.status || 'Present', rec.remarks || null, req.user.id || null]
      );
    }
    await client.query('COMMIT');
    broadcastAcademicEvent(tid, 'ATTENDANCE_MARKED', { date, classroom_id: Number(classroom_id), count: records.length });
    res.json({ success: true, updated: records.length });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// Gate Barcode / RFID Fast Scanner Attendance Mode
schoolRouter.post('/attendance/gate-scan', async (req, res) => {
  const tid = req.user.tenantId;
  const { barcode, date, period_no } = req.body || {};
  if (!barcode) return res.status(400).json({ error: 'barcode is required' });

  const selectedDate = date || new Date().toISOString().slice(0, 10);
  const pNo = period_no !== undefined ? Number(period_no) : 0;
  const raw = String(barcode).trim();

  try {
    // Lookup student by admission_no, roll_no, b_form, or ID
    const stdRes = await query(
      `SELECT s.*, c.name as class_name, c.section as class_section
       FROM students s
       LEFT JOIN classrooms c ON c.id = s.classroom_id AND c.tenant_id = s.tenant_id
       WHERE s.tenant_id = $1 AND s.status = 'Active'
         AND (s.admission_no ILIKE $2 OR s.roll_no = $2 OR s.b_form = $2 OR s.id::text = $2)
       LIMIT 1`,
      [tid, raw]
    );

    if (stdRes.rows.length === 0) {
      return res.status(404).json({ error: `No active student found for scan: "${raw}"` });
    }

    const student = stdRes.rows[0];
    const cid = student.classroom_id;
    if (!cid) {
      return res.status(400).json({ error: `${student.full_name} has no assigned classroom` });
    }

    await query(
      `INSERT INTO student_attendance (tenant_id, student_id, classroom_id, date, period_no, status, remarks, marked_by)
       VALUES ($1, $2, $3, $4, $5, 'Present', 'Gate Scanner', $6)
       ON CONFLICT (tenant_id, student_id, date, period_no)
       DO UPDATE SET status = 'Present', remarks = 'Gate Scanner', marked_by = excluded.marked_by`,
      [tid, student.id, cid, selectedDate, pNo, req.user.id || null]
    );

    broadcastAcademicEvent(tid, 'ATTENDANCE_MARKED', {
      date: selectedDate,
      classroom_id: cid,
      student_id: student.id,
      student_name: student.full_name,
      method: 'gate_barcode'
    });

    res.json({
      success: true,
      student: {
        id: student.id,
        admission_no: student.admission_no,
        roll_no: student.roll_no,
        full_name: student.full_name,
        father_name: student.father_name,
        photo_url: student.photo_url,
        class_name: student.class_name,
        class_section: student.class_section,
      },
      time: new Date().toLocaleTimeString('en-PK'),
      status: 'Present',
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Parent WhatsApp Absence Alerts generator
schoolRouter.get('/attendance/absent-alerts', async (req, res) => {
  const tid = req.user.tenantId;
  const { classroom_id, date } = req.query;
  const selectedDate = date || new Date().toISOString().slice(0, 10);

  try {
    const tRes = await query('SELECT name, phone, address FROM tenants WHERE id = $1', [tid]);
    const schoolName = tRes.rows[0]?.name || 'سکول انتظامیہ';

    let sql = `
      SELECT s.id as student_id, s.admission_no, s.roll_no, s.full_name, s.father_name, s.guardian_phone,
             c.name as class_name, c.section, a.date, a.status, a.remarks
      FROM student_attendance a
      JOIN students s ON s.id = a.student_id AND s.tenant_id = a.tenant_id
      LEFT JOIN classrooms c ON c.id = a.classroom_id AND c.tenant_id = a.tenant_id
      WHERE a.tenant_id = $1 AND a.date = $2 AND a.status = 'Absent'
    `;
    const params = [tid, selectedDate];
    if (classroom_id) {
      params.push(Number(classroom_id));
      sql += ` AND a.classroom_id = $${params.length}`;
    }
    sql += ` ORDER BY c.name, s.roll_no, s.full_name`;

    const r = await query(sql, params);

    const alerts = r.rows.map((st) => {
      let cleanPhone = (st.guardian_phone || '').replace(/[^0-9]/g, '');
      if (cleanPhone.startsWith('03')) cleanPhone = '92' + cleanPhone.slice(1);

      const message =
        `محترم جناب ${st.father_name || 'والد صاحب'}!\n` +
        `اطلاع دی جاتی ہے کہ آپ کا بچہ/بچی *${st.full_name}* (رول نمبر: ${st.roll_no || '-'}، جماعت: ${st.class_name || ''}${st.section ? ' - ' + st.section : ''}) ` +
        `آج مؤرخہ *${selectedDate}* کو سکول سے غیر حاضر (Absent) ہے۔\n` +
        `برائے مہربانی غیر حاضری کی وجہ سے ادارے کو مطلع فرمائیں۔\n\n` +
        `شکریہ!\n*${schoolName}*`;

      return {
        ...st,
        phone: cleanPhone,
        message,
        whatsapp_url: cleanPhone ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}` : null,
      };
    });

    res.json({
      date: selectedDate,
      school_name: schoolName,
      total_absent: alerts.length,
      alerts,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});


// ==========================================
// 5. EXAMINATIONS, MARKS & DMC REPORT CARDS
// ==========================================
schoolRouter.get('/exam-terms', async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query('SELECT * FROM exam_terms WHERE tenant_id = $1 ORDER BY id DESC', [tid]);
  res.json({ terms: r.rows });
});

schoolRouter.post('/exam-terms', async (req, res) => {
  const tid = req.user.tenantId;
  const { name, academic_year, start_date, end_date } = req.body || {};
  if (!name) return res.status(400).json({ error: 'Exam term name is required' });

  const r = await query(
    `INSERT INTO exam_terms (tenant_id, name, academic_year, start_date, end_date) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [tid, name, academic_year || '2026-2027', start_date || null, end_date || null]
  );
  res.json({ success: true, term: r.rows[0] });
});

// Marks sheet for a classroom and exam term
schoolRouter.get('/exam-marks', async (req, res) => {
  const tid = req.user.tenantId;
  const { exam_term_id, classroom_id } = req.query;
  if (!exam_term_id || !classroom_id) return res.status(400).json({ error: 'exam_term_id and classroom_id are required' });

  const r = await query(
    `SELECT em.*, s.full_name as student_name, s.roll_no, s.admission_no, sub.name as subject_name, sub.code as subject_code
     FROM exam_marks em
     JOIN students s ON s.id = em.student_id AND s.tenant_id = $1
     JOIN subjects sub ON sub.id = em.subject_id AND sub.tenant_id = $1
     WHERE em.tenant_id = $1 AND em.exam_term_id = $2 AND em.classroom_id = $3
     ORDER BY s.roll_no, sub.code`,
    [tid, Number(exam_term_id), Number(classroom_id)]
  );
  res.json({ marks: r.rows });
});

// Save Marks Entry (Auto Grade Calculation)
schoolRouter.post('/exam-marks', async (req, res) => {
  const tid = req.user.tenantId;
  const { exam_term_id, classroom_id, records } = req.body || {};
  if (!exam_term_id || !classroom_id || !Array.isArray(records)) {
    return res.status(400).json({ error: 'exam_term_id, classroom_id, and records array are required' });
  }

  const client = await getClient();
  try {
    await client.query('BEGIN');
    for (const rec of records) {
      const theory = Number(rec.theory_marks) || 0;
      const practical = Number(rec.practical_marks) || 0;
      const totalObtained = theory + practical;
      const totalMax = Number(rec.total_max) || 100;
      const pct = (totalObtained / totalMax) * 100;

      let grade = 'F';
      if (pct >= 80) grade = 'A+';
      else if (pct >= 70) grade = 'A';
      else if (pct >= 60) grade = 'B';
      else if (pct >= 50) grade = 'C';
      else if (pct >= 40) grade = 'D';

      await client.query(
        `INSERT INTO exam_marks (tenant_id, exam_term_id, classroom_id, student_id, subject_id, theory_marks, practical_marks, total_obtained, total_max, grade, remarks, entered_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (tenant_id, exam_term_id, student_id, subject_id)
         DO UPDATE SET theory_marks = excluded.theory_marks, practical_marks = excluded.practical_marks,
                       total_obtained = excluded.total_obtained, total_max = excluded.total_max,
                       grade = excluded.grade, remarks = excluded.remarks`,
        [tid, Number(exam_term_id), Number(classroom_id), Number(rec.student_id), Number(rec.subject_id), theory, practical, totalObtained, totalMax, grade, rec.remarks || null, req.user.id || null]
      );
    }
    await client.query('COMMIT');
    broadcastAcademicEvent(tid, 'MARKS_UPDATED', { exam_term_id: Number(exam_term_id), classroom_id: Number(classroom_id), count: records.length });
    res.json({ success: true, updated: records.length });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// Single Student DMC / Report Card
schoolRouter.get('/dmc/:student_id', async (req, res) => {
  const tid = req.user.tenantId;
  const studentId = Number(req.params.student_id);
  const { exam_term_id } = req.query;

  const stdRes = await query(
    `SELECT s.*, c.name as class_name, c.section as class_section, e.name as class_teacher_name
     FROM students s
     LEFT JOIN classrooms c ON c.id = s.classroom_id AND c.tenant_id = $1
     LEFT JOIN employees e ON e.id = c.class_teacher_id AND e.tenant_id = $1
     WHERE s.tenant_id = $1 AND s.id = $2`,
    [tid, studentId]
  );
  if (!stdRes.rows[0]) return res.status(404).json({ error: 'Student not found' });

  const marksRes = await query(
    `SELECT em.*, sub.name as subject_name, sub.code as subject_code, sub.passing_marks
     FROM exam_marks em
     JOIN subjects sub ON sub.id = em.subject_id AND sub.tenant_id = $1
     WHERE em.tenant_id = $1 AND em.student_id = $2 AND em.exam_term_id = $3
     ORDER BY sub.code`,
    [tid, studentId, Number(exam_term_id)]
  );

  res.json({ student: stdRes.rows[0], marks: marksRes.rows });
});

// Official Certificates: School Leaving Certificate (SLC), Character Certificate & Sanad-e-Hifz Data
schoolRouter.get('/certificate/:student_id', async (req, res) => {
  const tid = req.user.tenantId;
  const studentId = Number(req.params.student_id);

  try {
    const [stdRes, tntRes, feeRes, attRes, hifzRes, setRes] = await Promise.all([
      query(
        `SELECT s.*, c.name as class_name, c.section as class_section,
                e.name as class_teacher_name, tr.route_name as transport_route_name
         FROM students s
         LEFT JOIN classrooms c ON c.id = s.classroom_id AND c.tenant_id = $1
         LEFT JOIN employees e ON e.id = c.class_teacher_id AND e.tenant_id = $1
         LEFT JOIN transport_routes tr ON tr.id = s.transport_route_id AND tr.tenant_id = $1
         WHERE s.tenant_id = $1 AND s.id = $2`,
        [tid, studentId]
      ),
      query('SELECT name, phone, address, logo_url FROM tenants WHERE id = $1', [tid]),
      query(
        `SELECT COALESCE(SUM(total_payable - amount_paid), 0) AS pending_dues
         FROM fee_challans
         WHERE tenant_id = $1 AND student_id = $2 AND status IN ('Unpaid', 'PartiallyPaid')`,
        [tid, studentId]
      ),
      query(
        `SELECT COUNT(*) as total_days,
                COUNT(*) FILTER (WHERE status = 'Present') as present_days
         FROM student_attendance
         WHERE tenant_id = $1 AND student_id = $2`,
        [tid, studentId]
      ),
      query(
        `SELECT hp.*, e.name as ustad_name
         FROM hifz_progress hp
         LEFT JOIN employees e ON e.id = hp.teacher_id AND e.tenant_id = $1
         WHERE hp.tenant_id = $1 AND hp.student_id = $2
         ORDER BY hp.date DESC LIMIT 1`,
        [tid, studentId]
      ),
      query('SELECT data FROM settings WHERE tenant_id = $1', [tid]),
    ]);

    if (!stdRes.rows[0]) return res.status(404).json({ error: 'Student not found' });

    const student = stdRes.rows[0];
    const school = tntRes.rows[0] || {};
    const settings = setRes.rows[0]?.data || {};
    const pendingDues = Number(feeRes.rows[0]?.pending_dues || 0);
    const totalDays = Number(attRes.rows[0]?.total_days || 0);
    const presentDays = Number(attRes.rows[0]?.present_days || 0);
    const attPct = totalDays > 0 ? Math.round((presentDays / totalDays) * 100) : 100;
    const latestHifz = hifzRes.rows[0] || null;

    res.json({
      student,
      school: {
        name: settings.school_name || school.name || 'School & College',
        name_ur: settings.school_name_ur || 'اسکول و جامعہ',
        motto: settings.school_motto || '',
        phone: settings.school_phone || school.phone || '',
        address: settings.school_address || school.address || '',
        logo_url: settings.school_logo || school.logo_url || null,
        signatory_principal: settings.signatory_principal || 'Principal / سربراہ ادارہ',
        signatory_incharge: settings.signatory_incharge || 'Class Incharge / نگران جماعت',
        signatory_controller: settings.signatory_controller || 'Controller of Exams / ناظم امتحانات',
      },
      dues_cleared: pendingDues <= 0,
      pending_dues: pendingDues,
      attendance: {
        total_days: totalDays,
        present_days: presentDays,
        percentage: attPct,
      },
      hifz: latestHifz,
      serial_no: `SLC-${new Date().getFullYear()}-${String(student.id).padStart(4, '0')}`,
      issue_date: new Date().toISOString().slice(0, 10),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 6. 3-PART FEE CHALLAN ENGINE
// ==========================================
schoolRouter.get('/challans', async (req, res) => {
  const tid = req.user.tenantId;
  const { month, classroom_id, status } = req.query;

  let sql = `
    SELECT fc.*, s.full_name as student_name, s.father_name, s.admission_no, s.roll_no, s.guardian_phone,
           c.name as class_name, c.section as class_section
    FROM fee_challans fc
    JOIN students s ON s.id = fc.student_id AND s.tenant_id = $1
    JOIN classrooms c ON c.id = fc.classroom_id AND c.tenant_id = $1
    WHERE fc.tenant_id = $1
  `;
  const params = [tid];
  if (month) {
    params.push(month);
    sql += ` AND fc.billing_month = $${params.length}`;
  }
  if (classroom_id) {
    params.push(Number(classroom_id));
    sql += ` AND fc.classroom_id = $${params.length}`;
  }
  if (status) {
    params.push(status);
    sql += ` AND fc.status = $${params.length}`;
  }

  sql += ` ORDER BY fc.id DESC`;
  const r = await query(sql, params);
  res.json({ challans: r.rows });
});

// Fee Defaulters Hub with WhatsApp Auto-Reminders
schoolRouter.get('/challans/defaulters', async (req, res) => {
  const tid = req.user.tenantId;
  const { classroom_id, min_amount } = req.query;

  try {
    const tntRes = await query('SELECT name, phone FROM tenants WHERE id = $1', [tid]);
    const schoolName = tntRes.rows[0]?.name || 'سکول انتظامیہ';

    let sql = `
      SELECT s.id as student_id, s.admission_no, s.roll_no, s.full_name, s.father_name,
             s.guardian_phone, s.whatsapp, c.name as class_name, c.section as class_section,
             COUNT(fc.id) as unpaid_months_count,
             SUM(fc.total_payable - COALESCE(fc.amount_paid, 0)) as total_due,
             MAX(fc.due_date) as latest_due_date,
             string_agg(fc.billing_month, ', ' ORDER BY fc.billing_month) as pending_months
      FROM fee_challans fc
      JOIN students s ON s.id = fc.student_id AND s.tenant_id = fc.tenant_id
      LEFT JOIN classrooms c ON c.id = fc.classroom_id AND c.tenant_id = fc.tenant_id
      WHERE fc.tenant_id = $1 AND fc.status IN ('Unpaid', 'PartiallyPaid') AND s.status = 'Active'
    `;
    const params = [tid];

    if (classroom_id) {
      params.push(Number(classroom_id));
      sql += ` AND fc.classroom_id = $${params.length}`;
    }

    sql += ` GROUP BY s.id, s.admission_no, s.roll_no, s.full_name, s.father_name, s.guardian_phone, s.whatsapp, c.name, c.section`;

    if (min_amount) {
      params.push(Number(min_amount));
      sql += ` HAVING SUM(fc.total_payable - COALESCE(fc.amount_paid, 0)) >= $${params.length}`;
    }

    sql += ` ORDER BY total_due DESC`;

    const r = await query(sql, params);

    const defaulters = r.rows.map((row) => {
      let rawPhone = row.whatsapp || row.guardian_phone || '';
      let cleanPhone = rawPhone.replace(/[^0-9]/g, '');
      if (cleanPhone.startsWith('03')) cleanPhone = '92' + cleanPhone.slice(1);

      const msg =
        `محترم جناب ${row.father_name || 'والد صاحب'}!\n` +
        `اطلاع دی جاتی ہے کہ آپ کے بچے/بچی *${row.full_name}* (کلاس: ${row.class_name || ''}${row.class_section ? ' - ' + row.class_section : ''}، رول نمبر: ${row.roll_no || '-'}) ` +
        `کی فیس برائے ماہ (${row.pending_months}) کل واجب الادا رقم *Rs. ${Number(row.total_due).toLocaleString('en-PK')}* ابھی تک موصول نہیں ہوئی۔\n\n` +
        `برائے مہربانی سکول آفس یا بینک میں فیس فوری جمع کروا کر رسید حاصل فرمائیں تاکہ تعلیمی سلسلہ بلا تعطل جاری رہے۔\n\n` +
        `شکریہ!\n*${schoolName}*`;

      return {
        ...row,
        total_due: Number(row.total_due),
        unpaid_months_count: Number(row.unpaid_months_count),
        phone: cleanPhone,
        whatsapp_message: msg,
        whatsapp_url: cleanPhone ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}` : null,
      };
    });

    const totalOverdue = defaulters.reduce((s, d) => s + d.total_due, 0);

    res.json({
      school_name: schoolName,
      total_defaulters: defaulters.length,
      total_overdue: totalOverdue,
      defaulters,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Generate Monthly Challans for an entire class (with Arrears Roll-Over and Multi-Fee Heads)
schoolRouter.post('/challans/generate', async (req, res) => {
  const tid = req.user.tenantId;
  const { classroom_id, billing_month, due_date, include_arrears = true, additional_heads = {} } = req.body || {};
  if (!classroom_id || !billing_month || !due_date) {
    return res.status(400).json({ error: 'classroom_id, billing_month, and due_date are required' });
  }

  const clsRes = await query('SELECT * FROM classrooms WHERE tenant_id = $1 AND id = $2', [tid, Number(classroom_id)]);
  if (!clsRes.rows[0]) return res.status(404).json({ error: 'Classroom not found' });
  const cls = clsRes.rows[0];

  const studentsRes = await query(
    `SELECT s.*, tr.monthly_fare as transport_fare
     FROM students s
     LEFT JOIN transport_routes tr ON tr.id = s.transport_route_id AND tr.tenant_id = s.tenant_id
     WHERE s.tenant_id = $1 AND s.classroom_id = $2 AND s.status = $3`,
    [tid, Number(classroom_id), 'Active']
  );

  const examFee = Number(additional_heads.exam_fee || 0);
  const admissionFee = Number(additional_heads.admission_fee || 0);

  const client = await getClient();
  let generated = 0;
  try {
    await client.query('BEGIN');
    for (const std of studentsRes.rows) {
      const baseTuition = std.monthly_tuition_override !== null ? Number(std.monthly_tuition_override) : Number(cls.monthly_tuition_fee);
      const discountPct = Number(std.discount_pct) || 0;
      const concession = (baseTuition * discountPct) / 100;

      let arrears = 0;
      if (include_arrears) {
        const arrRes = await client.query(
          `SELECT COALESCE(SUM(total_payable - amount_paid), 0) AS arrears
           FROM fee_challans
           WHERE tenant_id = $1 AND student_id = $2 AND status IN ('Unpaid', 'PartiallyPaid') AND billing_month < $3`,
          [tid, std.id, billing_month]
        );
        arrears = Number(arrRes.rows[0]?.arrears || 0);
      }

      const transportFee = Number(std.transport_fare || additional_heads.transport_fee || 0);
      const totalPayable = Math.max(0, baseTuition + examFee + admissionFee + transportFee + arrears - concession);

      const challanNo = `CH-${billing_month.replace('-', '')}-${String(std.id).padStart(4, '0')}`;

      await client.query(
        `INSERT INTO fee_challans (
          tenant_id, challan_no, student_id, classroom_id, billing_month, due_date,
          tuition_fee, admission_fee, exam_fee, transport_fee, arrears, concession, total_payable, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, 'Unpaid')
        ON CONFLICT (tenant_id, challan_no) DO UPDATE SET
          tuition_fee = excluded.tuition_fee, admission_fee = excluded.admission_fee,
          exam_fee = excluded.exam_fee, transport_fee = excluded.transport_fee,
          arrears = excluded.arrears, concession = excluded.concession,
          total_payable = excluded.total_payable, due_date = excluded.due_date`,
        [tid, challanNo, std.id, cls.id, billing_month, due_date, baseTuition, admissionFee, examFee, transportFee, arrears, concession, totalPayable]
      );
      generated++;
    }
    await client.query('COMMIT');
    broadcastAcademicEvent(tid, 'CHALLANS_GENERATED', { classroom_id: Number(classroom_id), billing_month, generated });
    res.json({ success: true, generated });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// Pay Challan
schoolRouter.post('/challans/pay', async (req, res) => {
  const tid = req.user.tenantId;
  const { challan_id, amount_paid, payment_method, bank_ref } = req.body || {};
  if (!challan_id || !amount_paid) return res.status(400).json({ error: 'challan_id and amount_paid are required' });

  const chRes = await query('SELECT * FROM fee_challans WHERE tenant_id = $1 AND id = $2', [tid, Number(challan_id)]);
  if (!chRes.rows[0]) return res.status(404).json({ error: 'Challan not found' });
  const ch = chRes.rows[0];

  const newPaid = Number(ch.amount_paid || 0) + Number(amount_paid);
  const status = newPaid >= Number(ch.total_payable) ? 'Paid' : 'PartiallyPaid';

  const r = await query(
    `UPDATE fee_challans SET amount_paid = $1, status = $2, payment_date = $3, payment_method = $4, bank_ref = $5, collected_by = $6
     WHERE tenant_id = $7 AND id = $8 RETURNING *`,
    [newPaid, status, new Date().toISOString().slice(0, 10), payment_method || 'Cash', bank_ref || null, req.user.id || null, tid, Number(challan_id)]
  );
  broadcastAcademicEvent(tid, 'FEE_PAID', { challan_id: Number(challan_id), amount_paid: Number(amount_paid), student_id: ch.student_id });
  res.json({ success: true, challan: r.rows[0] });
});

// ==========================================
// 7. ISLAMIC MADRASA HIFZ PROGRESS DIARY
// ==========================================
schoolRouter.get('/hifz/:student_id', async (req, res) => {
  const tid = req.user.tenantId;
  const studentId = Number(req.params.student_id);
  const r = await query(
    `SELECT hp.*, e.name as teacher_name
     FROM hifz_progress hp
     LEFT JOIN employees e ON e.id = hp.teacher_id AND e.tenant_id = $1
     WHERE hp.tenant_id = $1 AND hp.student_id = $2
     ORDER BY hp.date DESC LIMIT 30`,
    [tid, studentId]
  );
  res.json({ records: r.rows });
});

schoolRouter.post('/hifz', async (req, res) => {
  const tid = req.user.tenantId;
  const { student_id, date, sabaq, sabqi, manzil, tajweed_rating, mistakes_count, teacher_remarks, teacher_id } = req.body || {};
  if (!student_id || !sabaq) return res.status(400).json({ error: 'student_id and sabaq are required' });

  const ins = await query(
    `INSERT INTO hifz_progress (tenant_id, student_id, date, sabaq, sabqi, manzil, tajweed_rating, mistakes_count, teacher_remarks, teacher_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [tid, Number(student_id), date || new Date().toISOString().slice(0, 10), sabaq, sabqi || null, manzil || null, Number(tajweed_rating) || 5, Number(mistakes_count) || 0, teacher_remarks || null, teacher_id ? Number(teacher_id) : null]
  );
  broadcastAcademicEvent(tid, 'HIFZ_UPDATED', { student_id: Number(student_id), date, sabaq });
  res.json({ success: true, record: ins.rows[0] });
});

// ==========================================
// 7b. HOMEWORK, CLASS DIARY, NOTICES & ALERTS
// ==========================================
schoolRouter.get('/diary-notes', async (req, res) => {
  const tid = req.user.tenantId;
  const { classroom_id, student_id, date, entry_type } = req.query;

  let sql = `
    SELECT dn.*, c.name as class_name, c.section as class_section,
           sub.name as subject_name,
           s.full_name as student_name, s.guardian_phone, s.whatsapp as student_whatsapp
    FROM student_diary_notes dn
    LEFT JOIN classrooms c ON c.id = dn.classroom_id AND c.tenant_id = $1
    LEFT JOIN subjects sub ON sub.id = dn.subject_id AND sub.tenant_id = $1
    LEFT JOIN students s ON s.id = dn.student_id AND s.tenant_id = $1
    WHERE dn.tenant_id = $1
  `;
  const params = [tid];
  let pIndex = 2;

  if (classroom_id) {
    sql += ` AND dn.classroom_id = $${pIndex++}`;
    params.push(Number(classroom_id));
  }
  if (student_id) {
    sql += ` AND (dn.student_id = $${pIndex++} OR dn.student_id IS NULL)`;
    params.push(Number(student_id));
  }
  if (date) {
    sql += ` AND dn.date = $${pIndex++}`;
    params.push(date);
  }
  if (entry_type) {
    sql += ` AND dn.entry_type = $${pIndex++}`;
    params.push(entry_type);
  }

  sql += ` ORDER BY dn.date DESC, dn.created_at DESC LIMIT 100`;

  try {
    const r = await query(sql, params);
    res.json({ notes: r.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

schoolRouter.post('/diary-notes', async (req, res) => {
  const tid = req.user.tenantId;
  const {
    classroom_id,
    student_id,
    subject_id,
    entry_type = 'homework',
    title,
    content,
    due_date,
    date = new Date().toISOString().slice(0, 10),
    is_urgent = false,
    send_whatsapp = true,
  } = req.body || {};

  if (!classroom_id || !title || !content) {
    return res.status(400).json({ error: 'classroom_id, title, and content are required' });
  }

  try {
    // 1. Fetch metadata (Teacher, Classroom, Subject, School Name)
    const teacherId = req.user.id || null;
    const teacherName = req.user.name || req.user.username || 'Teacher';

    let subjectName = null;
    if (subject_id) {
      const subRes = await query('SELECT name FROM subjects WHERE tenant_id = $1 AND id = $2', [tid, Number(subject_id)]);
      subjectName = subRes.rows[0]?.name || null;
    }

    const clsRes = await query('SELECT name, section FROM classrooms WHERE tenant_id = $1 AND id = $2', [tid, Number(classroom_id)]);
    const cls = clsRes.rows[0];
    const className = cls ? `${cls.name}${cls.section ? ' (' + cls.section + ')' : ''}` : 'Class';

    const tntRes = await query('SELECT name FROM tenants WHERE id = $1', [tid]);
    const schoolName = tntRes.rows[0]?.name || 'School & Madrasa ERP';

    // 2. Insert into student_diary_notes
    const ins = await query(
      `INSERT INTO student_diary_notes (
         tenant_id, classroom_id, student_id, teacher_id, teacher_name,
         subject_id, subject_name, entry_type, title, content, due_date, date,
         is_urgent, send_whatsapp, alerts_queued
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 0)
       RETURNING *`,
      [
        tid,
        Number(classroom_id),
        student_id ? Number(student_id) : null,
        teacherId,
        teacherName,
        subject_id ? Number(subject_id) : null,
        subjectName,
        entry_type,
        title.trim(),
        content.trim(),
        due_date || null,
        date,
        !!is_urgent,
        !!send_whatsapp,
      ]
    );

    const note = ins.rows[0];
    let alertsQueued = 0;

    // 3. Automated WhatsApp / SMS Alert dispatch
    if (send_whatsapp) {
      let targetStudents = [];
      if (student_id) {
        const sRes = await query(
          `SELECT id, full_name, father_name, guardian_name, guardian_phone, whatsapp
           FROM students WHERE tenant_id = $1 AND id = $2 AND status = 'Active'`,
          [tid, Number(student_id)]
        );
        targetStudents = sRes.rows;
      } else {
        const sRes = await query(
          `SELECT id, full_name, father_name, guardian_name, guardian_phone, whatsapp
           FROM students WHERE tenant_id = $1 AND classroom_id = $2 AND status = 'Active'`,
          [tid, Number(classroom_id)]
        );
        targetStudents = sRes.rows;
      }

      for (const std of targetStudents) {
        // Priority: student's own whatsapp first; if absent, fall back to guardian_phone
        const rawPhone = std.whatsapp || std.guardian_phone;
        const normalized = normalizePhone(rawPhone);
        if (!normalized) continue;

        const parentName = std.guardian_name || std.father_name || 'والدین محترم';
        const vars = {
          parent_name: parentName,
          school: schoolName,
          school_name: schoolName,
          student_name: std.full_name,
          class: className,
          class_name: className,
          title: title.trim(),
          subject: subjectName || 'تمام مضامین (All Subjects)',
          content: content.trim(),
          due_date: due_date || date,
        };

        const alertRes = await enqueueAlert(query, tid, {
          to: normalized,
          channel: 'whatsapp',
          templateKey: 'school_diary_notice',
          force: true, // Teachers posting notice explicitly trigger alert
          vars,
        });

        if (alertRes.ok) alertsQueued++;
      }

      if (alertsQueued > 0) {
        await query(
          'UPDATE student_diary_notes SET alerts_queued = $1 WHERE tenant_id = $2 AND id = $3',
          [alertsQueued, tid, note.id]
        );
        note.alerts_queued = alertsQueued;
      }
    }

    // 4. Broadcast live sync event to connected portals (0ms SSE)
    broadcastAcademicEvent(tid, 'DIARY_NOTE_POSTED', {
      id: note.id,
      classroom_id: Number(classroom_id),
      student_id: student_id ? Number(student_id) : null,
      title: note.title,
      entry_type: note.entry_type,
      alerts_queued: alertsQueued,
    });

    res.json({ success: true, note, alerts_queued: alertsQueued });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

schoolRouter.delete('/diary-notes/:id', async (req, res) => {
  const tid = req.user.tenantId;
  const id = Number(req.params.id);

  try {
    const del = await query('DELETE FROM student_diary_notes WHERE tenant_id = $1 AND id = $2 RETURNING id', [tid, id]);
    if (del.rows.length === 0) return res.status(404).json({ error: 'Note not found' });
    res.json({ success: true, id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 8. UNIFORM SIZE x COLOR MATRIX & BUNDLES
// ==========================================
schoolRouter.get('/matrix/:product_id', async (req, res) => {
  const tid = req.user.tenantId;
  const pid = Number(req.params.product_id);
  const r = await query('SELECT * FROM product_variant_matrix WHERE tenant_id = $1 AND product_id = $2 ORDER BY size, color', [tid, pid]);
  res.json({ matrix: r.rows });
});

schoolRouter.post('/matrix', async (req, res) => {
  const tid = req.user.tenantId;
  const { product_id, cells } = req.body || {};
  if (!product_id || !Array.isArray(cells)) return res.status(400).json({ error: 'product_id and cells array are required' });

  const client = await getClient();
  try {
    await client.query('BEGIN');
    const pr = await client.query('SELECT sale_rate FROM products WHERE tenant_id = $1 AND id = $2', [tid, Number(product_id)]);
    const baseRate = Number(pr.rows[0]?.sale_rate) || 0;

    // Replace semantics: cells/variants absent from this payload are
    // removed, so zeroing or deleting a size/color actually sticks.
    const keepNames = cells.map((c) => `${String(c.size).trim()} / ${String(c.color ?? '').trim()}`);
    await client.query(
      `DELETE FROM product_variant_matrix WHERE tenant_id = $1 AND product_id = $2
       AND NOT (size || ' / ' || COALESCE(color, '') = ANY($3::text[]))`,
      [tid, Number(product_id), keepNames]
    );
    await client.query(
      `DELETE FROM product_variants WHERE tenant_id = $1 AND product_id = $2
       AND variant_name LIKE '% / %' AND NOT (variant_name = ANY($3::text[]))`,
      [tid, Number(product_id), keepNames]
    );
    let totalStock = 0;
    for (const c of cells) {
      const stock = Number(c.stock_qty) || 0;
      totalStock += stock;
      await client.query(
        `INSERT INTO product_variant_matrix (tenant_id, product_id, size, color, sku, barcode, additional_price, stock_qty)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (tenant_id, product_id, size, color)
         DO UPDATE SET additional_price = excluded.additional_price, stock_qty = excluded.stock_qty, barcode = excluded.barcode`,
        [tid, Number(product_id), c.size, c.color, c.sku || null, c.barcode || null, Number(c.additional_price) || 0, stock]
      );

      // Sync into product_variants for POS barcode scanning and selling
      const variantName = `${c.size} / ${c.color}`;
      const price = baseRate + (Number(c.additional_price) || 0);
      const existing = await client.query(
        'SELECT id FROM product_variants WHERE tenant_id = $1 AND product_id = $2 AND variant_name = $3',
        [tid, Number(product_id), variantName]
      );
      if (existing.rows.length > 0) {
        await client.query(
          'UPDATE product_variants SET price = $1, stock_qty = $2, barcode = $3 WHERE id = $4 AND tenant_id = $5',
          [price, stock, c.barcode || null, existing.rows[0].id, tid]
        );
      } else {
        await client.query(
          'INSERT INTO product_variants (tenant_id, product_id, variant_name, price, stock_qty, barcode) VALUES ($1, $2, $3, $4, $5, $6)',
          [tid, Number(product_id), variantName, price, stock, c.barcode || null]
        );
      }
    }
    // Always sync total (an emptied matrix means stock 0)
    await client.query('UPDATE products SET stock_qty = $1 WHERE tenant_id = $2 AND id = $3', [totalStock, tid, Number(product_id)]);
    await client.query('COMMIT');
    res.json({ success: true, count: cells.length });
  } catch (err) {
    await client.query('ROLLBACK');
    res.status(500).json({ error: err.message });
  } finally {
    client.release();
  }
});

// Syllabus Book Bundles
schoolRouter.get('/bundles', async (req, res) => {
  const tid = req.user.tenantId;
  const r = await query(
    `SELECT b.*, c.name as class_name,
            (SELECT json_agg(json_build_object('product_id', bi.product_id, 'name', p.name, 'qty', bi.qty, 'rate', p.sale_rate))
             FROM syllabus_bundle_items bi JOIN products p ON p.id = bi.product_id WHERE bi.bundle_id = b.id) as items
     FROM syllabus_bundles b
     LEFT JOIN classrooms c ON c.id = b.classroom_id AND c.tenant_id = $1
     WHERE b.tenant_id = $1 ORDER BY b.id DESC`,
    [tid]
  );
  res.json({ bundles: r.rows });
});

// ==========================================
// 8b. TRANSPORT FLEET & BUS ROUTES
// ==========================================
schoolRouter.get('/transport', async (req, res) => {
  const tid = req.user.tenantId;
  try {
    const r = await query(
      `SELECT tr.*,
              (SELECT COUNT(*) FROM students s WHERE s.transport_route_id = tr.id AND s.tenant_id = $1 AND s.status = 'Active') as assigned_students
       FROM transport_routes tr
       WHERE tr.tenant_id = $1
       ORDER BY tr.route_name`,
      [tid]
    );
    res.json({ routes: r.rows });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

schoolRouter.post('/transport', async (req, res) => {
  const tid = req.user.tenantId;
  const { id, route_name, vehicle_no, driver_name, driver_phone, monthly_fare, capacity, is_active } = req.body || {};
  if (!route_name || !vehicle_no || !driver_name) {
    return res.status(400).json({ error: 'Route name, vehicle number, and driver name are required' });
  }

  try {
    if (id) {
      const upd = await query(
        `UPDATE transport_routes
         SET route_name = $1, vehicle_no = $2, driver_name = $3, driver_phone = $4,
             monthly_fare = $5, capacity = $6, is_active = $7
         WHERE tenant_id = $8 AND id = $9 RETURNING *`,
        [route_name, vehicle_no, driver_name, driver_phone || null, Number(monthly_fare) || 0, Number(capacity) || 20, is_active ?? true, tid, Number(id)]
      );
      return res.json({ success: true, route: upd.rows[0] });
    }

    const ins = await query(
      `INSERT INTO transport_routes (tenant_id, route_name, vehicle_no, driver_name, driver_phone, monthly_fare, capacity, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
      [tid, route_name, vehicle_no, driver_name, driver_phone || null, Number(monthly_fare) || 0, Number(capacity) || 20, is_active ?? true]
    );
    res.json({ success: true, route: ins.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

schoolRouter.delete('/transport/:id', async (req, res) => {
  const tid = req.user.tenantId;
  try {
    await query('DELETE FROM transport_routes WHERE tenant_id = $1 AND id = $2', [tid, Number(req.params.id)]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 9. TEACHER WORKSPACE / PORTAL ENDPOINTS
// ==========================================
schoolRouter.get('/teacher/my-classes', async (req, res) => {
  const tid = req.user.tenantId;
  const teacherId = req.user.id;

  // Find classes where teacher is either class teacher or assigned in class_subjects/timetable
  const r = await query(
    `SELECT DISTINCT c.*,
            (SELECT COUNT(*) FROM students s WHERE s.classroom_id = c.id AND s.tenant_id = $1 AND s.status = 'Active') as student_count
     FROM classrooms c
     LEFT JOIN class_subjects cs ON cs.classroom_id = c.id AND cs.tenant_id = $1
     WHERE c.tenant_id = $1 AND (c.class_teacher_id = $2 OR cs.teacher_id = $2 OR $3 = 'admin')
     ORDER BY c.grade_level, c.name`,
    [tid, teacherId, req.user.role || 'teacher']
  );
  res.json({ classrooms: r.rows });
});

schoolRouter.get('/teacher/my-students/:classroom_id', async (req, res) => {
  const tid = req.user.tenantId;
  const cid = Number(req.params.classroom_id);
  const r = await query(
    `SELECT s.*, c.name as class_name, c.section as class_section
     FROM students s
     JOIN classrooms c ON c.id = s.classroom_id AND c.tenant_id = $1
     WHERE s.tenant_id = $1 AND s.classroom_id = $2 AND s.status = 'Active'
     ORDER BY s.roll_no, s.admission_no`,
    [tid, cid]
  );
  res.json({ students: r.rows });
});

// (Public Parent lookup moved to top of file)

// ==========================================
// 11. AUTOMATED ACADEMIC DATA BACKUP & RESTORE
// ==========================================
schoolRouter.get('/backup/academic', async (req, res) => {
  const tid = req.user.tenantId;

  try {
    const [cls, subs, stds, att, exams, marks, chs, hifz] = await Promise.all([
      query('SELECT * FROM classrooms WHERE tenant_id = $1', [tid]),
      query('SELECT * FROM subjects WHERE tenant_id = $1', [tid]),
      query('SELECT * FROM students WHERE tenant_id = $1', [tid]),
      query('SELECT * FROM student_attendance WHERE tenant_id = $1', [tid]),
      query('SELECT * FROM exam_terms WHERE tenant_id = $1', [tid]),
      query('SELECT * FROM exam_marks WHERE tenant_id = $1', [tid]),
      query('SELECT * FROM fee_challans WHERE tenant_id = $1', [tid]),
      query('SELECT * FROM hifz_progress WHERE tenant_id = $1', [tid]),
    ]);

    const backupSnapshot = {
      tenant_id: tid,
      timestamp: new Date().toISOString(),
      version: '2.0.0',
      type: 'academic_complete',
      counts: {
        classrooms: cls.rows.length,
        subjects: subs.rows.length,
        students: stds.rows.length,
        attendance: att.rows.length,
        exams: exams.rows.length,
        marks: marks.rows.length,
        challans: chs.rows.length,
        hifz: hifz.rows.length,
      },
      data: {
        classrooms: cls.rows,
        subjects: subs.rows,
        students: stds.rows,
        attendance: att.rows,
        exam_terms: exams.rows,
        exam_marks: marks.rows,
        fee_challans: chs.rows,
        hifz_progress: hifz.rows,
      }
    };

    res.json(backupSnapshot);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 12. ACADEMIC DASHBOARD ANALYTICS & STATS
// ==========================================
schoolRouter.get('/dashboard/stats', async (req, res) => {
  const tid = req.user.tenantId;
  const today = new Date().toISOString().slice(0, 10);

  try {
    const [stdsRes, clsRes, attTodayRes, attTrendRes, feeRes, hifzTodayRes, classDistRes] = await Promise.all([
      query("SELECT COUNT(*) as total, COUNT(*) FILTER (WHERE status = 'Active') as active FROM students WHERE tenant_id = $1", [tid]),
      query("SELECT COUNT(*) as total FROM classrooms WHERE tenant_id = $1", [tid]),
      query(`
        SELECT status, COUNT(*) as count
        FROM student_attendance
        WHERE tenant_id = $1 AND date = $2
        GROUP BY status
      `, [tid, today]),
      query(`
        SELECT date,
               COUNT(*) FILTER (WHERE status = 'Present') as present,
               COUNT(*) FILTER (WHERE status = 'Absent') as absent
        FROM student_attendance
        WHERE tenant_id = $1 AND date >= (CURRENT_DATE - INTERVAL '6 days')::date::text
        GROUP BY date
        ORDER BY date ASC
      `, [tid]),
      query(`
        SELECT COUNT(*) as total_challans,
               COALESCE(SUM(total_payable), 0) as total_payable,
               COALESCE(SUM(amount_paid), 0) as total_paid
        FROM fee_challans
        WHERE tenant_id = $1
      `, [tid]),
      query(`
        SELECT COUNT(*) as sabaq_count,
               COALESCE(AVG(tajweed_rating), 5) as avg_tajweed
        FROM hifz_progress
        WHERE tenant_id = $1 AND date = $2
      `, [tid, today]),
      query(`
        SELECT c.name as class_name, COUNT(s.id) as student_count
        FROM classrooms c
        LEFT JOIN students s ON s.classroom_id = c.id AND s.tenant_id = $1 AND s.status = 'Active'
        WHERE c.tenant_id = $1
        GROUP BY c.id, c.name
        ORDER BY student_count DESC LIMIT 6
      `, [tid]),
    ]);

    const totalStudents = Number(stdsRes.rows[0]?.total || 0);
    const activeStudents = Number(stdsRes.rows[0]?.active || 0);
    const classroomsCount = Number(clsRes.rows[0]?.total || 0);

    // Today Attendance stats
    let presentToday = 0;
    let absentToday = 0;
    let lateToday = 0;
    let leaveToday = 0;
    for (const r of attTodayRes.rows) {
      const c = Number(r.count);
      if (r.status === 'Present') presentToday = c;
      else if (r.status === 'Absent') absentToday = c;
      else if (r.status === 'Late') lateToday = c;
      else if (r.status === 'Leave') leaveToday = c;
    }
    const markedTotal = presentToday + absentToday + lateToday + leaveToday;
    const attPct = markedTotal > 0 ? Math.round((presentToday / markedTotal) * 100) : (activeStudents > 0 ? 0 : 100);

    // Fee stats
    const totalPayable = Number(feeRes.rows[0]?.total_payable || 0);
    const totalPaid = Number(feeRes.rows[0]?.total_paid || 0);
    const pendingDues = Math.max(0, totalPayable - totalPaid);

    // Hifz stats
    const todaySabaqCount = Number(hifzTodayRes.rows[0]?.sabaq_count || 0);
    const avgTajweed = Number(Number(hifzTodayRes.rows[0]?.avg_tajweed || 5).toFixed(1));

    res.json({
      totalStudents,
      activeStudents,
      classroomsCount,
      todayAttendance: {
        present: presentToday,
        absent: absentToday,
        late: lateToday,
        leave: leaveToday,
        total: markedTotal,
        percentage: attPct,
      },
      attendanceTrend: attTrendRes.rows,
      feeStats: {
        totalChallans: Number(feeRes.rows[0]?.total_challans || 0),
        totalPayable,
        totalPaid,
        pendingDues,
      },
      hifzStats: {
        todaySabaqCount,
        avgTajweed,
      },
      classDistribution: classDistRes.rows.map(r => ({
        name: r.class_name,
        count: Number(r.student_count),
      })),
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

export default schoolRouter;


