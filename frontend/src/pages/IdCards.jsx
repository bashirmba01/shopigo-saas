/* NAV: path=/id-cards labelKey=nav.idCards roles=admin,manager packs=all */
// Student & Staff ID cards: pick students or employees and print CR80 cards (front + back).
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, assetUrl } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import {
  Button, Skeleton, EmptyState, Badge, Input, Select, cx,
} from '../components/ui';
import { IconIdCard, IconPrint, IconUsers, IconSearch } from '../components/icons';

function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

export default function IdCards() {
  const { t, lang } = useLang();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('student'); // 'student' | 'staff'
  const [loading, setLoading] = useState(true);

  // Student State
  const [students, setStudents] = useState([]);
  const [classrooms, setClassrooms] = useState([]);
  const [selectedClass, setSelectedClass] = useState('');
  const [studentQ, setStudentQ] = useState('');
  const [selectedStudents, setSelectedStudents] = useState(new Set());

  // Staff State
  const [employees, setEmployees] = useState([]);
  const [selectedEmployees, setSelectedEmployees] = useState(new Set());

  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  const loadStudents = async () => {
    try {
      setLoading(true);
      const [clsRes, stuRes] = await Promise.all([
        api('/api/school/classrooms').catch(() => ({ classrooms: [] })),
        api(`/api/school/students${selectedClass ? `?classroom_id=${selectedClass}` : ''}`).catch(() => ({ students: [] })),
      ]);
      setClassrooms(clsRes.classrooms || []);
      setStudents(stuRes.students || []);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message || 'Failed to load students');
    } finally {
      setLoading(false);
    }
  };

  const loadEmployees = async () => {
    try {
      setLoading(true);
      const res = await api('/api/employees');
      setEmployees(Array.isArray(res) ? res : res?.data || []);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message || 'Failed to load employees');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'student') {
      loadStudents();
    } else {
      loadEmployees();
    }
  }, [activeTab, selectedClass]); // eslint-disable-line react-hooks/exhaustive-deps

  // Toggle selection
  const toggleStudent = (id) => {
    setSelectedStudents((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const toggleAllStudents = () => {
    const filtered = filteredStudents;
    setSelectedStudents((s) => (s.size === filtered.length ? new Set() : new Set(filtered.map((st) => st.id))));
  };

  const toggleEmployee = (id) => {
    setSelectedEmployees((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const toggleAllEmployees = () => {
    setSelectedEmployees((s) => (s.size === employees.length ? new Set() : new Set(employees.map((e) => e.id))));
  };

  const openPrint = (ids, type) => {
    const p = new URLSearchParams();
    p.set('type', type);
    if (ids.length) p.set('ids', ids.join(','));
    window.open(`/print/id-cards?${p.toString()}`, '_blank', 'noopener');
  };

  const filteredStudents = students.filter((st) => {
    if (!studentQ) return true;
    const q = studentQ.toLowerCase();
    return (
      (st.full_name && st.full_name.toLowerCase().includes(q)) ||
      (st.admission_no && String(st.admission_no).toLowerCase().includes(q)) ||
      (st.father_name && st.father_name.toLowerCase().includes(q)) ||
      (st.roll_no && String(st.roll_no).toLowerCase().includes(q))
    );
  });

  const selStudentCount = selectedStudents.size;
  const selEmployeeCount = selectedEmployees.size;

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className={cx('text-2xl font-extrabold text-[#111418] dark:text-gray-100 flex items-center gap-2', fontCls)}>
            <IconIdCard className="w-7 h-7 text-accent-strong" /> {lang === 'ur' ? 'شناختی کارڈز (طلباء و عملہ)' : 'ID Cards (Student & Staff)'}
          </h1>
          <p className="text-xs text-muted mt-0.5">
            {lang === 'ur'
              ? 'طلباء اور عملے کے آفیشل پلاسٹک سائز (CR80) شناختی کارڈز تیار اور پرنٹ کریں'
              : 'Generate & print standard CR80 identification cards with photos & QR codes'}
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex bg-gray-100 dark:bg-neutral-800 p-1 rounded-xl border border-gray-200 dark:border-white/10">
          <button
            type="button"
            onClick={() => setActiveTab('student')}
            className={cx(
              'px-4 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5',
              activeTab === 'student'
                ? 'bg-white dark:bg-neutral-700 text-accent-strong shadow-sm'
                : 'text-muted hover:text-gray-900 dark:hover:text-white'
            )}
          >
            🎓 {lang === 'ur' ? 'طلباء کارڈز' : 'Student Cards'}
            <span className="px-1.5 py-0.2 rounded-full bg-accent/10 text-accent-strong text-[10px]">
              {students.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('staff')}
            className={cx(
              'px-4 py-2 rounded-lg text-xs font-bold transition flex items-center gap-1.5',
              activeTab === 'staff'
                ? 'bg-white dark:bg-neutral-700 text-accent-strong shadow-sm'
                : 'text-muted hover:text-gray-900 dark:hover:text-white'
            )}
          >
            💼 {lang === 'ur' ? 'اسٹاف / اساتذہ کارڈز' : 'Staff Cards'}
            <span className="px-1.5 py-0.2 rounded-full bg-accent/10 text-accent-strong text-[10px]">
              {employees.length}
            </span>
          </button>
        </div>
      </div>

      {/* ================= STUDENT CARDS TAB ================= */}
      {activeTab === 'student' && (
        <div className="space-y-4">
          {/* Controls bar */}
          <div className="card p-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[280px]">
              <div className="w-48">
                <Select
                  value={selectedClass}
                  onChange={(e) => setSelectedClass(e.target.value)}
                >
                  <option value="">{lang === 'ur' ? 'تمام کلاسز' : 'All Classes'}</option>
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} - Sec {c.section}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="relative flex-1 min-w-[180px]">
                <Input
                  value={studentQ}
                  onChange={(e) => setStudentQ(e.target.value)}
                  placeholder={lang === 'ur' ? 'نام، داخلہ نمبر یا رول نمبر سے تلاش کریں...' : 'Search student by name, roll, adm #...'}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                onClick={toggleAllStudents}
                disabled={filteredStudents.length === 0}
              >
                {selStudentCount === filteredStudents.length && filteredStudents.length > 0
                  ? (lang === 'ur' ? 'انتخاب ختم کریں' : 'Deselect All')
                  : (lang === 'ur' ? 'سب منتخب کریں' : 'Select All')}
              </Button>
              <Button
                variant="secondary"
                onClick={() => openPrint(Array.from(selectedStudents), 'student')}
                disabled={selStudentCount === 0}
              >
                <IconPrint className="w-4 h-4" /> {lang === 'ur' ? `منتخب پرنٹ (${selStudentCount})` : `Print Selected (${selStudentCount})`}
              </Button>
              <Button
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={() => openPrint([], 'student')}
                disabled={filteredStudents.length === 0}
              >
                <IconPrint className="w-4 h-4" /> {lang === 'ur' ? 'تمام پرنٹ کریں' : 'Print All Cards'}
              </Button>
            </div>
          </div>

          {/* Cards Grid */}
          {loading ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-44" />)}
            </div>
          ) : filteredStudents.length === 0 ? (
            <EmptyState
              icon={<IconUsers className="w-7 h-7" />}
              title={lang === 'ur' ? 'کوئی طالب علم نہیں ملا' : 'No students found'}
              message={lang === 'ur' ? 'طلباء کے داخلے کریں تاکہ ان کے کارڈز پرنٹ ہو سکیں' : 'Add students from the Admission page to print their ID cards.'}
            />
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredStudents.map((st) => {
                const checked = selectedStudents.has(st.id);
                return (
                  <div
                    key={st.id}
                    onClick={() => toggleStudent(st.id)}
                    className={cx(
                      'card p-4 space-y-3 cursor-pointer transition border-2 relative select-none',
                      checked
                        ? 'border-accent dark:border-accent bg-accent/5 dark:bg-accent/10 shadow-md'
                        : 'border-transparent hover:border-line dark:hover:border-white/10'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        {st.photo_url ? (
                          <img
                            src={assetUrl(st.photo_url)}
                            alt={st.full_name}
                            className="w-12 h-14 rounded-md object-cover border border-gray-200 dark:border-white/10 shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-14 rounded-md bg-emerald-100 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 font-black grid place-items-center text-base shrink-0 border border-emerald-300">
                            {initials(st.full_name)}
                          </div>
                        )}
                        <div>
                          <p className="font-extrabold text-sm text-[#111418] dark:text-gray-100 leading-tight">
                            {st.full_name}
                          </p>
                          <p className="text-xs text-gray-500">{st.father_name ? `S/O: ${st.father_name}` : '—'}</p>
                          <div className="mt-1 flex items-center gap-1.5">
                            <span className="font-mono text-[11px] font-bold text-blue-600 dark:text-blue-400">
                              Adm: {st.admission_no}
                            </span>
                            {st.roll_no && (
                              <span className="text-[10.5px] text-gray-400 font-mono">
                                · Roll: {st.roll_no}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <Badge tone="accent">
                        {st.class_name ? `${st.class_name}-${st.class_section}` : 'Class'}
                      </Badge>
                    </div>

                    <div className="flex justify-between text-xs border-t border-gray-100 dark:border-white/5 pt-2">
                      <span className="text-muted">{lang === 'ur' ? 'بلڈ گروپ' : 'Blood Group'}:</span>
                      <span className="font-bold font-mono">{st.blood_group || '—'}</span>
                    </div>

                    <div className="flex justify-between text-xs">
                      <span className="text-muted">{lang === 'ur' ? 'والد کا فون' : 'Guardian Phone'}:</span>
                      <span className="font-mono">{st.guardian_phone || st.emergency_contact || '—'}</span>
                    </div>

                    <div className="flex gap-2 pt-1">
                      <Button
                        variant="secondary"
                        className="flex-1 !min-h-[38px] text-xs"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          openPrint([st.id], 'student');
                        }}
                      >
                        <IconPrint className="w-3.5 h-3.5" /> {lang === 'ur' ? 'پرنٹ' : 'Print'}
                      </Button>
                      <Link
                        to="/students"
                        onClick={(ev) => ev.stopPropagation()}
                        className="min-h-[38px] flex-1 rounded-[8px] border border-line dark:border-white/10 text-xs font-bold text-accent-strong hover:bg-gray-50 dark:hover:bg-white/5 grid place-items-center"
                      >
                        {lang === 'ur' ? 'ترمیم' : 'Edit'}
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= STAFF CARDS TAB ================= */}
      {activeTab === 'staff' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-muted">
              {lang === 'ur' ? 'ملازمین اور اساتذہ کے شناختی کارڈز منتخب کر کے پرنٹ کریں' : 'Select employees or teachers to print standard staff ID cards'}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={toggleAllEmployees} disabled={employees.length === 0}>
                {t('idc.selectAll')}
              </Button>
              <Button
                variant="secondary"
                onClick={() => openPrint(Array.from(selectedEmployees), 'staff')}
                disabled={selEmployeeCount === 0}
              >
                <IconPrint className="w-5 h-5" /> {t('idc.print')} ({selEmployeeCount})
              </Button>
              <Button onClick={() => openPrint([], 'staff')} disabled={employees.length === 0}>
                <IconPrint className="w-5 h-5" /> {t('idc.printAll')}
              </Button>
            </div>
          </div>

          {loading ? (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-36" />)}
            </div>
          ) : employees.length === 0 ? (
            <EmptyState
              icon={<IconUsers className="w-7 h-7" />}
              title={t('idc.noEmployees')}
              message={t('idc.noEmployeesHint')}
            />
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {employees.map((e) => {
                const src = e.photo_url ? assetUrl(e.photo_url) : null;
                const checked = selectedEmployees.has(e.id);
                return (
                  <div
                    key={e.id}
                    onClick={() => toggleEmployee(e.id)}
                    className={cx(
                      'card p-5 space-y-3 cursor-pointer transition border-2',
                      checked
                        ? 'border-accent dark:border-accent shadow-md'
                        : 'border-transparent hover:border-line dark:hover:border-white/10'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        {src ? (
                          <img src={src} alt={e.name} className="w-12 h-12 rounded-full object-cover shrink-0" />
                        ) : (
                          <div className="w-12 h-12 rounded-full bg-accent-light dark:bg-accent/15 grid place-items-center text-accent-strong font-extrabold shrink-0">
                            {initials(e.name)}
                          </div>
                        )}
                        <div>
                          <p className="font-bold text-[#111418] dark:text-gray-100">{e.name}</p>
                          <p className="text-sm text-muted font-mono">{e.employee_code || `#${e.id}`}</p>
                        </div>
                      </div>
                      <Badge tone={e.role === 'manager' ? 'accent' : 'gray'}>
                        {t(`staff.${e.role}`) || e.role}
                      </Badge>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted">{t('idc.bloodGroup')}</span>
                      <span className="font-semibold font-mono">{e.blood_group || '—'}</span>
                    </div>
                    <div className="flex justify-between text-sm">
                      <span className="text-muted">{t('staff.branch')}</span>
                      <span className="font-semibold">{e.branch || '—'}</span>
                    </div>
                    <div className="flex gap-2 pt-1">
                      <Button
                        variant="secondary"
                        className="flex-1 !min-h-[44px]"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          openPrint([e.id], 'staff');
                        }}
                      >
                        <IconPrint className="w-4 h-4" /> {t('idc.print')}
                      </Button>
                      <Link
                        to="/staff"
                        onClick={(ev) => ev.stopPropagation()}
                        className="min-h-[44px] flex-1 rounded-[8px] border border-line dark:border-white/10 text-sm font-bold text-accent-strong hover:bg-gray-50 dark:hover:bg-white/5 grid place-items-center"
                      >
                        {t('common.edit')}
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
