import { useState, useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { api, fmtRs } from '../api';
import { useToast } from '../toast';
import { useLang } from '../lang';
import { Button, Field, Input, Modal, cx } from '../components/ui';
import { IconUsers, IconClipboard, IconQuran, IconReceipt, IconAward, IconSearch, IconPrint } from '../components/icons';
import BarcodeSVG from '../components/BarcodeSVG';
import StudentIdCardModal from '../components/StudentIdCardModal';
import { liveSyncService } from '../services/liveSyncService';

export default function ParentPortal() {
  const toast = useToast();
  const { tLabel, isPureEnglish } = useLang();
  const [identifier, setIdentifier] = useState('');
  const [pin, setPin] = useState('');
  const [isLoginMode, setIsLoginMode] = useState(false);
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null); // { student, attendance, hifz, challans, exam_marks }
  const [activeTab, setActiveTab] = useState('summary'); // 'summary' | 'attendance' | 'hifz' | 'fees' | 'exams'
  const [showQrModal, setShowQrModal] = useState(false);
  const [showIdCardModal, setShowIdCardModal] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [livePulse, setLivePulse] = useState(false);

  // 1. Check existing saved student session on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem('academic_student_session');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed?.student?.admission_no) {
          setIdentifier(parsed.student.admission_no);
          fetchStudent(parsed.student.admission_no, true);
        }
      }
    } catch {
      /* noop */
    }
  }, []);

  // 2. Auto-lookup on mount if query parameter is present (e.g. from QR scan)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const qParam = params.get('adm') || params.get('q') || params.get('admission_no');
    if (qParam) {
      setIdentifier(qParam);
      fetchStudent(qParam);
    }
  }, []);

  // 3. Real-time Live Sync via liveSyncService (SSE + BroadcastChannel + Polling)
  useEffect(() => {
    liveSyncService.init();

    const unsubscribe = liveSyncService.subscribe((event) => {
      // Trigger live visual pulse
      setLivePulse(true);
      setTimeout(() => setLivePulse(false), 2000);

      // If viewing a student, refresh data silently
      if (identifier?.trim()) {
        fetchStudent(identifier.trim(), true);
        if (event.type === 'ATTENDANCE_MARKED') {
          toast.success('🟢 Live: New attendance recorded!');
        } else if (event.type === 'HIFZ_UPDATED') {
          toast.success('🟢 Live: Quran Hifz diary updated!');
        } else if (event.type === 'DIARY_NOTE_POSTED') {
          toast.success('🟢 Live: New Homework / Notice posted by Teacher!');
        } else if (event.type === 'FEE_PAID') {
          toast.success('🟢 Live: Fee payment received!');
        } else if (event.type === 'MARKS_UPDATED') {
          toast.success('🟢 Live: Exam marks published!');
        }
      }
    });

    return () => {
      unsubscribe();
    };
  }, [identifier]);

  const fetchStudent = async (idVal, silent = false) => {
    if (!idVal?.trim()) return;
    try {
      if (!silent) setLoading(true);
      const res = await api(`/api/school/parent/lookup?identifier=${encodeURIComponent(idVal.trim())}`);
      setData(res);
      if (!silent) toast.success('Student records loaded');
    } catch (err) {
      if (!silent) {
        toast.error(err.message || 'No records found for this Admission No / Phone');
        setData(null);
      }
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const handleLookup = async (e) => {
    if (e) e.preventDefault();
    if (!identifier.trim()) {
      toast.error('Please enter Admission Number or Guardian Phone');
      return;
    }
    await fetchStudent(identifier);
    setActiveTab('summary');
  };

  const handleStudentLogin = async (e) => {
    if (e) e.preventDefault();
    if (!identifier.trim()) {
      toast.error('Admission number or Phone is required');
      return;
    }
    setLoading(true);
    try {
      const res = await api('/api/school/student/login', {
        method: 'POST',
        body: { admission_no: identifier.trim(), pin: pin.trim() },
      });
      localStorage.setItem('academic_student_session', JSON.stringify(res));
      toast.success(`Welcome, ${res.student.full_name}!`);
      await fetchStudent(res.student.admission_no, true);
      setIsLoginMode(false);
    } catch (err) {
      toast.error(err.message || 'Invalid Admission Number or PIN');
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('academic_student_session');
    setData(null);
    setIdentifier('');
    setPin('');
    toast.success('Logged out of student portal');
  };

  const student = data?.student;
  const attendance = data?.attendance || [];
  const hifz = data?.hifz || [];
  const challans = data?.challans || [];
  const marks = data?.exam_marks || [];
  const diaryNotes = data?.diary_notes || [];

  // Calculations
  const presentCount = attendance.filter((a) => a.status === 'Present').length;
  const attPct = attendance.length > 0 ? Math.round((presentCount / attendance.length) * 100) : 100;
  const pendingFees = challans
    .filter((c) => c.status !== 'Paid')
    .reduce((sum, c) => sum + (Number(c.total_payable) - Number(c.amount_paid || 0)), 0);

  const studentPortalUrl =
    typeof window !== 'undefined' && student?.admission_no
      ? `${window.location.origin}/parent-portal?adm=${encodeURIComponent(student.admission_no)}`
      : '';

  return (
    <div className="min-h-screen bg-bg text-ink p-4 md:p-8 transition-colors duration-200">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Header Branding */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-emerald-600 text-white font-black text-2xl grid place-items-center mx-auto shadow-xl shadow-emerald-600/20">
            🎓
          </div>
          <div className="flex items-center justify-center gap-2">
            <h1 className="text-2xl md:text-3xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
              Parent & Student Online Portal (سرپرست و طالب علم پورٹل)
            </h1>
            <span
              className={cx(
                'inline-flex items-center gap-1 text-[11px] font-extrabold px-2.5 py-0.5 rounded-full border transition',
                livePulse
                  ? 'bg-emerald-500 text-white scale-105 border-emerald-400'
                  : 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30'
              )}
            >
              <span className="live-dot" />
              0ms Live Sync
            </span>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Real-time live synchronization for attendance, Quran Hifz diary, fee challans, and DMC result cards.
          </p>
        </div>

        {/* Search or Login Card */}
        {!student && (
          <div className="card p-5 md:p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-line dark:border-white/10 pb-3">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setIsLoginMode(false)}
                  className={cx(
                    'px-3.5 py-1.5 rounded-xl font-bold text-xs transition',
                    !isLoginMode
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-muted hover:bg-gray-100 dark:hover:bg-white/5'
                  )}
                >
                  🔍 Quick Search (فوری تلاش)
                </button>
                <button
                  type="button"
                  onClick={() => setIsLoginMode(true)}
                  className={cx(
                    'px-3.5 py-1.5 rounded-xl font-bold text-xs transition',
                    isLoginMode
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'text-muted hover:bg-gray-100 dark:hover:bg-white/5'
                  )}
                >
                  🔐 Student Login (طالب علم لاگ اِن)
                </button>
              </div>
              <span className="text-[11px] text-muted hidden sm:inline">
                {isLoginMode ? 'Enter Admission No & PIN' : 'Enter Admission No or Phone'}
              </span>
            </div>

            {!isLoginMode ? (
              <form onSubmit={handleLookup} className="flex flex-col sm:flex-row gap-3">
                <div className="flex-1 relative">
                  <input
                    type="text"
                    placeholder="Enter Student Admission No (e.g. ADM-2026-0001) or Guardian Phone"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="input font-semibold"
                  />
                </div>
                <Button type="submit" disabled={loading} className="px-6 py-3 font-bold text-sm bg-emerald-600 hover:bg-emerald-700 text-white">
                  {loading ? 'Searching…' : 'View Record (دیکھیں)'}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleStudentLogin} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-muted mb-1 block">Admission No / Roll No</label>
                    <input
                      type="text"
                      placeholder="e.g. ADM-2026-0001"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      className="input font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-muted mb-1 block">PIN / Password</label>
                    <input
                      type="password"
                      placeholder="Default: last 4 digits of phone or 1234"
                      value={pin}
                      onChange={(e) => setPin(e.target.value)}
                      className="input"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between pt-2">
                  <span className="text-[11px] text-muted">
                    💡 Default PIN is the last 4 digits of guardian's phone number or 1234.
                  </span>
                  <Button type="submit" disabled={loading} className="px-6 py-2.5 font-bold text-sm bg-emerald-600 hover:bg-emerald-700 text-white">
                    {loading ? 'Logging in…' : 'Login to Portal'}
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Student Record Content */}
        {student && (
          <div className="space-y-6">
            {/* Student Profile Card (Pharmigo Style) */}
            <div className="bg-gradient-to-r from-emerald-600 via-emerald-700 to-teal-800 rounded-2xl p-5 md:p-6 text-white shadow-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 border border-emerald-500/30">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 text-white font-black text-xl grid place-items-center shrink-0 shadow-inner">
                  {student.roll_no || student.admission_no?.slice(-2)}
                </div>
                <div>
                  <div className="text-xs uppercase font-semibold text-emerald-200">Enrolled Student • طالب علم</div>
                  <h2 className="text-2xl font-black">{student.full_name}</h2>
                  <div className="text-sm opacity-90">
                    S/O: {student.father_name} | Class: {student.class_name} {student.class_section ? `(${student.class_section})` : ''}
                  </div>
                </div>
              </div>

              {/* Action Buttons & Barcode Trigger */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full md:w-auto">
                <button
                  type="button"
                  onClick={() => setShowIdCardModal(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/20 hover:bg-white/30 text-white font-bold text-xs transition border border-white/30 shadow-sm"
                >
                  <span>🪪</span>
                  <span>{tLabel('Print ID Card', 'کارڈ')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowQrModal(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/20 hover:bg-white/30 text-white font-bold text-xs transition border border-white/30 shadow-sm"
                >
                  <span>📱</span>
                  <span>{tLabel('Scan QR', 'بارکوڈ')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-black/25 hover:bg-black/40 text-emerald-100 text-xs font-semibold transition"
                  title="Switch Student"
                >
                  <span>Switch</span>
                </button>
              </div>
            </div>

            {/* Barcode & Student Metadata Card */}
            <div className="card p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex flex-col items-center sm:items-start">
                <span className="text-[11px] font-bold text-muted uppercase tracking-wider mb-1">
                  Student Official Barcode (Code128)
                </span>
                <BarcodeSVG value={student.admission_no} height={36} barWidth={1.5} showText={true} />
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs w-full sm:w-auto border-t sm:border-t-0 sm:border-s border-line dark:border-white/10 pt-3 sm:pt-0 sm:ps-6">
                <div>
                  <div className="text-muted">Admission No</div>
                  <div className="font-mono font-bold text-ink">{student.admission_no}</div>
                </div>
                <div>
                  <div className="text-muted">Roll Number</div>
                  <div className="font-mono font-bold text-ink">{student.roll_no || '—'}</div>
                </div>
                <div>
                  <div className="text-muted">Class Teacher</div>
                  <div className="font-bold text-ink">{student.class_teacher_name || 'Staff'}</div>
                </div>
              </div>
            </div>

            {/* Quick KPI Stat Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 md:gap-4">
              <div className="card p-4 text-center">
                <div className="text-xs text-muted font-semibold">Attendance</div>
                <div className="text-xl md:text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-1">
                  {attPct}%
                </div>
                <div className="text-[11px] text-muted mt-0.5">{presentCount} of {attendance.length} days</div>
              </div>

              <div className="card p-4 text-center">
                <div className="text-xs text-muted font-semibold">Fee Balance</div>
                <div className={cx("text-xl md:text-2xl font-black mt-1", pendingFees > 0 ? "text-rose-500" : "text-emerald-500")}>
                  {fmtRs(pendingFees)}
                </div>
                <div className="text-[11px] text-muted mt-0.5">{pendingFees > 0 ? 'Pending Dues' : 'All Clear'}</div>
              </div>

              <div className="card p-4 text-center">
                <div className="text-xs text-muted font-semibold">Today's Sabaq</div>
                <div className="text-sm md:text-base font-bold text-ink mt-1 truncate">
                  {hifz[0]?.sabaq || '—'}
                </div>
                <div className="text-[11px] text-muted mt-0.5">{hifz[0]?.date || 'No entry today'}</div>
              </div>

              <div className="card p-4 text-center">
                <div className="text-xs text-muted font-semibold">Latest Grade</div>
                <div className="text-xl md:text-2xl font-black text-blue-600 dark:text-blue-400 mt-1">
                  {marks[0]?.grade || 'A+'}
                </div>
                <div className="text-[11px] text-muted mt-0.5">{marks[0]?.term_name || 'Exams'}</div>
              </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-b border-line dark:border-white/10 space-x-2 overflow-x-auto pb-1">
              {[
                { id: 'summary', label: tLabel('Overview', 'خلاصہ') },
                { id: 'diary', label: tLabel('Homework & Diary', 'ہوم ورک و نوٹس') },
                { id: 'attendance', label: tLabel('Attendance', 'حاضری') },
                { id: 'hifz', label: tLabel('Quran Hifz', 'حفظ ڈائری') },
                { id: 'fees', label: tLabel('Fee Challans', 'فیس چالان') },
                { id: 'exams', label: tLabel('Result Card', 'رزلٹ کارڈ') },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={cx(
                    'px-4 py-2 font-bold text-sm rounded-xl transition-all whitespace-nowrap',
                    activeTab === tab.id
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
                      : 'text-muted hover:bg-gray-100 dark:hover:bg-white/5'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab: Homework & Diary */}
            {activeTab === 'diary' && (
              <div className="card p-6 space-y-4">
                <div className="flex items-center justify-between border-b border-line dark:border-white/10 pb-3">
                  <div>
                    <h3 className="font-bold text-ink flex items-center gap-2 text-base">
                      <span>📖</span>
                      <span>{tLabel('Daily Homework, Diary & Notices', 'ہوم ورک، روزنامچہ و نوٹس')}</span>
                    </h3>
                    <p className="text-xs text-muted mt-0.5">
                      {isPureEnglish ? 'Daily tasks assigned by class teachers with due dates and teacher remarks.' : 'اساتذہ کی طرف سے روزانہ ہوم ورک و نوٹس مع ڈیڈ لائن'}
                    </p>
                  </div>
                  <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    {diaryNotes.length} Record(s)
                  </span>
                </div>

                {diaryNotes.length === 0 ? (
                  <div className="py-12 text-center text-muted space-y-2">
                    <div className="text-4xl">📝</div>
                    <p className="font-semibold text-ink">کوئی ہوم ورک یا نوٹس درج نہیں ہے۔</p>
                    <p className="text-xs">No pending homework or notices found for this student.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {diaryNotes.map((note) => (
                      <div
                        key={note.id}
                        className={cx(
                          'p-4 rounded-xl border transition shadow-sm space-y-3',
                          note.is_urgent
                            ? 'bg-rose-50/60 dark:bg-rose-950/20 border-rose-300 dark:border-rose-900/50'
                            : 'bg-white dark:bg-gray-900 border-line dark:border-white/10'
                        )}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={cx(
                                'px-2 py-0.5 rounded text-[11px] font-bold uppercase',
                                note.entry_type === 'homework' ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/50 dark:text-blue-300' :
                                note.entry_type === 'notice' ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300' :
                                note.entry_type === 'behavior' ? 'bg-red-100 text-red-800 dark:bg-red-900/50 dark:text-red-300' :
                                'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                              )}>
                                {note.entry_type === 'homework' ? 'ہوم ورک' :
                                 note.entry_type === 'notice' ? 'نوٹس' :
                                 note.entry_type === 'behavior' ? 'طرز عمل' : 'ڈائری'}
                              </span>
                              {note.subject_name && (
                                <span className="text-xs font-semibold text-muted bg-gray-100 dark:bg-gray-800 px-2 py-0.5 rounded">
                                  📚 {note.subject_name}
                                </span>
                              )}
                              {note.is_urgent && (
                                <span className="text-xs font-bold text-rose-600 bg-rose-100 dark:bg-rose-950 px-1.5 py-0.5 rounded flex items-center gap-1">
                                  ⚡ ضروری (Urgent)
                                </span>
                              )}
                            </div>
                            <h4 className="text-base font-bold text-ink mt-1.5">{note.title}</h4>
                          </div>
                          <div className="text-end shrink-0">
                            <span className="text-[11px] text-muted block font-mono">{note.date}</span>
                            {note.due_date && (
                              <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 block">
                                Due: {note.due_date}
                              </span>
                            )}
                          </div>
                        </div>

                        <p className="text-sm text-ink/90 whitespace-pre-line bg-gray-50/70 dark:bg-gray-800/40 p-3 rounded-lg border border-gray-100 dark:border-gray-800/60 leading-relaxed font-urdu">
                          {note.content}
                        </p>

                        <div className="flex items-center justify-between text-xs text-muted pt-1 border-t border-gray-100 dark:border-gray-800/60">
                          <span>👨‍🏫 استاد: {note.teacher_name || note.teacher_author_name || 'Class Teacher'}</span>
                          <span>{note.student_id ? '👤 انفرادی نوٹ (Personal)' : '👥 پوری کلاس (Class-wide)'}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Tab: Attendance */}
            {activeTab === 'attendance' && (
              <div className="card p-6 space-y-4">
                <h3 className="font-bold text-ink">Attendance History (گزشتہ 30 دن کی حاضری)</h3>
                <div className="divide-y divide-line dark:divide-white/10">
                  {attendance.length === 0 ? (
                    <div className="py-8 text-center text-muted text-sm">No attendance records found.</div>
                  ) : (
                    attendance.map((a, idx) => (
                      <div key={idx} className="py-3 flex items-center justify-between text-sm">
                        <div className="font-semibold text-ink">{a.date}</div>
                        <span
                          className={cx(
                            'px-2.5 py-0.5 rounded-full text-xs font-bold',
                            a.status === 'Present' && 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400',
                            a.status === 'Absent' && 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400',
                            a.status === 'Late' && 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400',
                            a.status === 'Leave' && 'bg-blue-100 text-blue-700 dark:bg-blue-950/50 dark:text-blue-400'
                          )}
                        >
                          {a.status}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Tab: Hifz Diary */}
            {activeTab === 'hifz' && (
              <div className="card p-6 space-y-4">
                <h3 className="font-bold text-ink flex items-center gap-2">
                  <IconQuran className="w-5 h-5 text-emerald-500" />
                  Quran Hifz & Nazra Daily Progress (حفظ قرآن ڈائری)
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface dark:bg-white/5 text-muted uppercase font-semibold">
                      <tr>
                        <th className="py-2.5 px-3">Date</th>
                        <th className="py-2.5 px-3">Sabaq (سبق)</th>
                        <th className="py-2.5 px-3">Sabqi (سبقی)</th>
                        <th className="py-2.5 px-3">Manzil (منزل)</th>
                        <th className="py-2.5 px-3">Tajweed</th>
                        <th className="py-2.5 px-3">Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line dark:divide-white/10">
                      {hifz.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="py-8 text-center text-muted">No Hifz diary records found.</td>
                        </tr>
                      ) : (
                        hifz.map((h) => (
                          <tr key={h.id}>
                            <td className="py-2.5 px-3 font-semibold text-ink">{h.date}</td>
                            <td className="py-2.5 px-3 font-bold text-emerald-600 dark:text-emerald-400">{h.sabaq}</td>
                            <td className="py-2.5 px-3 text-muted">{h.sabqi || '—'}</td>
                            <td className="py-2.5 px-3 text-muted">{h.manzil || '—'}</td>
                            <td className="py-2.5 px-3">{'⭐'.repeat(h.tajweed_rating || 5)}</td>
                            <td className="py-2.5 px-3 text-muted">{h.teacher_remarks || '—'}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab: Fees */}
            {activeTab === 'fees' && (
              <div className="card p-6 space-y-4">
                <h3 className="font-bold text-ink flex items-center gap-2">
                  <IconReceipt className="w-5 h-5 text-emerald-500" />
                  Monthly Fee Challans (فیس واؤچرز)
                </h3>
                <div className="divide-y divide-line dark:divide-white/10">
                  {challans.length === 0 ? (
                    <div className="py-8 text-center text-muted text-sm">No fee challans generated.</div>
                  ) : (
                    challans.map((c) => (
                      <div key={c.id} className="py-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                        <div>
                          <div className="font-mono font-bold text-sm text-ink">{c.challan_no}</div>
                          <div className="text-xs text-muted">
                            Month: <span className="font-semibold">{c.billing_month}</span> | Due: {c.due_date}
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="text-right">
                            <div className="font-bold text-sm text-ink">{fmtRs(c.total_payable)}</div>
                            <div className="text-[11px] text-muted">
                              {c.status === 'Paid' ? `Paid: ${fmtRs(c.amount_paid || 0)}` : 'Unpaid'}
                            </div>
                          </div>
                          <span
                            className={cx(
                              'px-3 py-1 rounded-full text-xs font-bold',
                              c.status === 'Paid'
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400'
                                : 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400'
                            )}
                          >
                            {c.status}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Tab: Exams & DMC */}
            {activeTab === 'exams' && (
              <div className="card p-6 space-y-4">
                <h3 className="font-bold text-ink flex items-center gap-2">
                  <IconAward className="w-5 h-5 text-emerald-500" />
                  Detailed Marks Certificate (DMC / رزلٹ کارڈ)
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface dark:bg-white/5 text-muted uppercase font-semibold">
                      <tr>
                        <th className="py-2.5 px-3">Subject</th>
                        <th className="py-2.5 px-3">Exam Term</th>
                        <th className="py-2.5 px-3">Obtained</th>
                        <th className="py-2.5 px-3">Total</th>
                        <th className="py-2.5 px-3">Grade</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line dark:divide-white/10">
                      {marks.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-muted">No examination marks recorded yet.</td>
                        </tr>
                      ) : (
                        marks.map((m) => (
                          <tr key={m.id}>
                            <td className="py-2.5 px-3 font-semibold text-ink">{m.subject_name} ({m.subject_code})</td>
                            <td className="py-2.5 px-3 text-muted">{m.term_name}</td>
                            <td className="py-2.5 px-3 font-bold text-emerald-600 dark:text-emerald-400">{m.total_obtained}</td>
                            <td className="py-2.5 px-3 text-muted">{m.total_max}</td>
                            <td className="py-2.5 px-3 font-bold text-blue-600 dark:text-blue-400">{m.grade}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* QR Code & Barcode Modal */}
        {student && (
          <Modal
            isOpen={showQrModal}
            onClose={() => setShowQrModal(false)}
            title="Student Mobile Portal QR & Barcode"
            size="sm"
          >
            <div className="text-center space-y-4 p-2">
              <p className="text-xs text-muted">
                Scan this QR code or Barcode with any mobile phone camera to open this student's live portal instantly.
              </p>
              <div className="p-4 bg-white rounded-2xl inline-block shadow-md border border-line">
                <QRCodeSVG value={studentPortalUrl} size={180} level="H" />
              </div>
              <div>
                <BarcodeSVG value={student.admission_no} height={40} barWidth={1.6} showText={true} />
              </div>
              <div className="text-xs font-mono font-bold text-ink bg-surface dark:bg-white/5 p-2 rounded-xl border border-line dark:border-white/10 break-all">
                {studentPortalUrl}
              </div>
              <div className="flex gap-2 justify-center">
                <Button
                  onClick={() => {
                    navigator.clipboard.writeText(studentPortalUrl);
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  }}
                  variant="primary"
                  className="text-xs px-4 py-2"
                >
                  {copiedLink ? 'Copied! ✅' : 'Copy Direct Link'}
                </Button>
                <Button onClick={() => window.print()} variant="ghost" className="text-xs px-4 py-2">
                  Print QR
                </Button>
              </div>
            </div>
          </Modal>
        )}

        {/* Student ID Card Modal */}
        {student && (
          <StudentIdCardModal
            isOpen={showIdCardModal}
            onClose={() => setShowIdCardModal(false)}
            student={student}
          />
        )}
      </div>
    </div>
  );
}
