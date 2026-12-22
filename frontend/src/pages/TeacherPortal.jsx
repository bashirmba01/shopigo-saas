import { useEffect, useState } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { useToast } from '../toast';
import { useLang } from '../lang';
import { playSuccessChime, playErrorAlert } from '../chime';
import { Button, Field, Input, Select, Modal, cx } from '../components/ui';
import { IconClipboard, IconQuran, IconAward, IconUsers, IconCheck, IconSearch } from '../components/icons';

export default function TeacherPortal() {
  const { user } = useAuth();
  const toast = useToast();
  const { tLabel, isPureEnglish } = useLang();

  const [classes, setClasses] = useState([]);
  const [selectedClassId, setSelectedClassId] = useState('');
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('attendance'); // 'attendance' | 'hifz' | 'marks' | 'students'

  // Attendance state
  const [attDate, setAttDate] = useState(new Date().toISOString().slice(0, 10));
  const [attRecords, setAttRecords] = useState({}); // student_id -> status ('Present'|'Absent'|'Late'|'Leave')
  const [attSaving, setAttSaving] = useState(false);

  // Hifz state
  const [selectedStudentId, setSelectedStudentId] = useState('');
  const [hifzHistory, setHifzHistory] = useState([]);
  const [hifzForm, setHifzForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    sabaq: '',
    sabqi: '',
    manzil: '',
    tajweed_rating: 5,
    mistakes_count: 0,
    teacher_remarks: '',
  });

  // Marks state
  const [examTerms, setExamTerms] = useState([]);
  const [subjects, setSubjects] = useState([]);
  const [selectedTermId, setSelectedTermId] = useState('');
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [marksSheet, setMarksSheet] = useState({}); // student_id -> { theory, practical, max }

  // Diary & Homework state
  const [diaryNotes, setDiaryNotes] = useState([]);
  const [diaryLoading, setDiaryLoading] = useState(false);
  const [diaryTarget, setDiaryTarget] = useState('class'); // 'class' | 'student'
  const [diaryStudentId, setDiaryStudentId] = useState('');
  const [diarySubjectId, setDiarySubjectId] = useState('');
  const [diaryType, setDiaryType] = useState('homework'); // 'homework' | 'diary' | 'notice' | 'note' | 'behavior'
  const [diaryTitle, setDiaryTitle] = useState('');
  const [diaryContent, setDiaryContent] = useState('');
  const [diaryDueDate, setDiaryDueDate] = useState('');
  const [diaryDate, setDiaryDate] = useState(new Date().toISOString().slice(0, 10));
  const [diaryUrgent, setDiaryUrgent] = useState(false);
  const [diarySendWhatsApp, setDiarySendWhatsApp] = useState(true);
  const [diarySaving, setDiarySaving] = useState(false);
  const [diaryFilterType, setDiaryFilterType] = useState('all');

  // Load teacher classes
  const loadTeacherClasses = async () => {
    try {
      setLoading(true);
      const res = await api('/api/school/teacher/my-classes');
      const clsList = res.classrooms || [];
      setClasses(clsList);
      if (clsList.length > 0) {
        setSelectedClassId(String(clsList[0].id));
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load teacher classes');
    } finally {
      setLoading(false);
    }
  };

  // Load students of selected class
  const loadStudents = async (cid) => {
    if (!cid) return;
    try {
      const res = await api(`/api/school/teacher/my-students/${cid}`);
      const stdList = res.students || [];
      setStudents(stdList);

      // Initialize attendance map
      const initAtt = {};
      stdList.forEach((s) => {
        initAtt[s.id] = 'Present';
      });
      setAttRecords(initAtt);

      if (stdList.length > 0) {
        setSelectedStudentId(String(stdList[0].id));
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load class students');
    }
  };

  // Load Hifz history for selected student
  const loadHifzHistory = async (sid) => {
    if (!sid) return;
    try {
      const res = await api(`/api/school/hifz/${sid}`);
      setHifzHistory(res.records || []);
    } catch (err) {
      console.error(err);
    }
  };

  // Load diary notes
  const loadDiaryNotes = async (cid) => {
    if (!cid) return;
    try {
      setDiaryLoading(true);
      const res = await api(`/api/school/diary-notes?classroom_id=${cid}`);
      setDiaryNotes(res.notes || []);
    } catch (err) {
      console.error(err);
    } finally {
      setDiaryLoading(false);
    }
  };

  // Load exams and subjects for marks
  const loadExamsAndSubjects = async () => {
    try {
      const [tRes, sRes] = await Promise.all([
        api('/api/school/exam-terms'),
        api('/api/school/subjects'),
      ]);
      setExamTerms(tRes.terms || []);
      setSubjects(sRes.subjects || []);
      if (tRes.terms?.length > 0) setSelectedTermId(String(tRes.terms[0].id));
      if (sRes.subjects?.length > 0) setSelectedSubjectId(String(sRes.subjects[0].id));
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadTeacherClasses();
    loadExamsAndSubjects();
  }, []);

  useEffect(() => {
    if (selectedClassId) {
      loadStudents(selectedClassId);
      if (activeTab === 'diary') {
        loadDiaryNotes(selectedClassId);
      }
    }
  }, [selectedClassId, activeTab]);

  useEffect(() => {
    if (selectedStudentId && activeTab === 'hifz') {
      loadHifzHistory(selectedStudentId);
    }
  }, [selectedStudentId, activeTab]);

  // Attendance Handlers
  const handleMarkAll = (status) => {
    const updated = { ...attRecords };
    students.forEach((s) => {
      updated[s.id] = status;
    });
    setAttRecords(updated);
  };

  const handleSaveAttendance = async () => {
    if (!selectedClassId) return;
    try {
      setAttSaving(true);
      const records = students.map((s) => ({
        student_id: s.id,
        status: attRecords[s.id] || 'Present',
      }));
      await api('/api/school/attendance', {
        method: 'POST',
        body: {
          classroom_id: Number(selectedClassId),
          date: attDate,
          period_no: 0,
          records,
        },
      });
      playSuccessChime();
      toast.success('Attendance saved successfully');
    } catch (err) {
      playErrorAlert();
      toast.error(err.message || 'Failed to save attendance');
    } finally {
      setAttSaving(false);
    }
  };

  // Hifz Handlers
  const handleSaveHifz = async (e) => {
    e.preventDefault();
    if (!selectedStudentId) return;
    try {
      await api('/api/school/hifz', {
        method: 'POST',
        body: {
          student_id: Number(selectedStudentId),
          teacher_id: user?.id,
          ...hifzForm,
        },
      });
      playSuccessChime();
      toast.success('Hifz sabaq entry recorded');
      setHifzForm({
        date: new Date().toISOString().slice(0, 10),
        sabaq: '',
        sabqi: '',
        manzil: '',
        tajweed_rating: 5,
        mistakes_count: 0,
        teacher_remarks: '',
      });
      loadHifzHistory(selectedStudentId);
    } catch (err) {
      playErrorAlert();
      toast.error(err.message || 'Failed to record Hifz entry');
    }
  };

  // Marks Handlers
  const handleSaveMarks = async () => {
    if (!selectedTermId || !selectedClassId || !selectedSubjectId) {
      toast.error('Please select Exam Term, Class and Subject');
      return;
    }
    try {
      const records = students.map((s) => {
        const row = marksSheet[s.id] || {};
        return {
          student_id: s.id,
          subject_id: Number(selectedSubjectId),
          theory_marks: Number(row.theory) || 0,
          practical_marks: Number(row.practical) || 0,
          total_max: Number(row.max) || 100,
          remarks: row.remarks || '',
        };
      });

      await api('/api/school/exam-marks', {
        method: 'POST',
        body: {
          exam_term_id: Number(selectedTermId),
          classroom_id: Number(selectedClassId),
          records,
        },
      });
      playSuccessChime();
      toast.success('Exam marks saved successfully');
    } catch (err) {
      playErrorAlert();
      toast.error(err.message || 'Failed to save marks');
    }
  };

  // Diary & Homework Handlers
  const handleSaveDiaryNote = async (e) => {
    if (e) e.preventDefault();
    if (!selectedClassId || !diaryTitle.trim() || !diaryContent.trim()) {
      toast.error('براہ کرم کلاس، عنوان اور تفصیل درج کریں (Please fill Class, Title and Content)');
      return;
    }
    try {
      setDiarySaving(true);
      const res = await api('/api/school/diary-notes', {
        method: 'POST',
        body: {
          classroom_id: Number(selectedClassId),
          student_id: diaryTarget === 'student' && diaryStudentId ? Number(diaryStudentId) : null,
          subject_id: diarySubjectId ? Number(diarySubjectId) : null,
          entry_type: diaryType,
          title: diaryTitle.trim(),
          content: diaryContent.trim(),
          due_date: diaryDueDate || null,
          date: diaryDate,
          is_urgent: diaryUrgent,
          send_whatsapp: diarySendWhatsApp,
        },
      });

      playSuccessChime();
      const count = res.alerts_queued || 0;
      if (count > 0) {
        toast.success(`ہوم ورک محفوظ ہو گیا اور ${count} والدین کو خودکار واٹس ایپ الرٹ کیو ہو گیا!`);
      } else {
        toast.success('ہوم ورک و نوٹس کامیابی سے محفوظ ہو گیا!');
      }

      setDiaryTitle('');
      setDiaryContent('');
      setDiaryDueDate('');
      loadDiaryNotes(selectedClassId);
    } catch (err) {
      playErrorAlert();
      toast.error(err.message || 'نوٹس محفوظ نہیں ہو سکا');
    } finally {
      setDiarySaving(false);
    }
  };

  const handleDeleteDiaryNote = async (id) => {
    if (!window.confirm('کیا آپ واقعی یہ ہوم ورک/نوٹس حذف کرنا چاہتے ہیں؟')) return;
    try {
      await api(`/api/school/diary-notes/${id}`, { method: 'DELETE' });
      toast.success('نوٹس حذف کر دیا گیا');
      loadDiaryNotes(selectedClassId);
    } catch (err) {
      toast.error(err.message || 'حذف نہیں ہو سکا');
    }
  };

  const handleDirectWhatsAppShare = (note, targetPhone = null) => {
    const phone = targetPhone || note.guardian_phone || note.student_whatsapp;
    if (!phone) {
      toast.error('اس طالب علم کے پاس فون یا واٹس ایپ نمبر درج نہیں ہے');
      return;
    }
    let cleanPhone = String(phone).replace(/\D/g, '');
    if (cleanPhone.startsWith('0')) cleanPhone = '92' + cleanPhone.slice(1);

    const typeLabels = {
      homework: 'ہوم ورک (Homework)',
      diary: 'روزنامچہ (Daily Diary)',
      notice: 'اسکول نوٹس (Notice)',
      note: 'ٹیچر نوٹ (Teacher Note)',
      behavior: 'طرز عمل و اخلاق (Behavior Note)',
    };
    const typeUr = typeLabels[note.entry_type] || 'نوٹس';

    const text = `السلام علیکم!\n*اسکول نوٹس و ہوم ورک*\n👤 طالب علم: ${note.student_name || 'طالب علم'} (کلاس: ${selectedClass?.name || ''})\n📌 قسم: ${typeUr}\n📚 عنوان: *${note.title}*\n📝 تفصیل: ${note.content}${note.due_date ? `\n📅 آخری تاریخ: ${note.due_date}` : ''}\nشکریہ!`;

    window.open(`https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`, '_blank');
  };

  const selectedClass = classes.find((c) => String(c.id) === String(selectedClassId));

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-6">
      {/* Top Banner: Teacher Greeting & Class Switcher */}
      <div className="bg-gradient-to-r from-emerald-600 to-teal-700 rounded-2xl p-6 text-white shadow-lg shadow-emerald-600/10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div>
          <div className="text-xs uppercase tracking-wider font-semibold opacity-80">Teacher & Muallim Workspace (استاد پورٹل)</div>
          <h1 className="text-2xl font-black mt-1">Welcome, {user?.username || 'Teacher'}</h1>
          <p className="text-sm opacity-90 mt-0.5">Manage your classes, student attendance, Hifz diary, and examinations.</p>
        </div>

        {/* Class Switcher */}
        <div className="bg-white/10 backdrop-blur-md p-2 rounded-xl border border-white/20 w-full md:w-auto">
          <label className="block text-xs font-medium text-white/80 mb-1">Select Active Class (کلاس منتخب کریں):</label>
          <select
            value={selectedClassId}
            onChange={(e) => setSelectedClassId(e.target.value)}
            className="w-full md:w-64 bg-slate-900/90 text-white rounded-lg px-3 py-2 text-sm font-semibold border border-white/10 focus:outline-none focus:ring-2 focus:ring-emerald-400"
          >
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} {c.section ? `(${c.section})` : ''} — {c.student_count || 0} Students
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex border-b border-gray-200 dark:border-gray-800 space-x-2 md:space-x-4 overflow-x-auto pb-1">
        <button
          onClick={() => setActiveTab('attendance')}
          className={cx(
            'flex items-center gap-2 px-4 py-2.5 font-bold text-sm rounded-xl transition-all whitespace-nowrap',
            activeTab === 'attendance'
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
              : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
          )}
        >
          <IconClipboard className="w-4 h-4" />
          {tLabel('Mark Attendance', 'حاضری')}
        </button>

        <button
          onClick={() => setActiveTab('diary')}
          className={cx(
            'flex items-center gap-2 px-4 py-2.5 font-bold text-sm rounded-xl transition-all whitespace-nowrap',
            activeTab === 'diary'
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
              : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
          )}
        >
          <span className="text-base">📝</span>
          {tLabel('Homework & Notices', 'ہوم ورک و نوٹس')}
        </button>

        <button
          onClick={() => setActiveTab('hifz')}
          className={cx(
            'flex items-center gap-2 px-4 py-2.5 font-bold text-sm rounded-xl transition-all whitespace-nowrap',
            activeTab === 'hifz'
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
              : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
          )}
        >
          <IconQuran className="w-4 h-4" />
          {tLabel('Quran Hifz Diary', 'روزنامچہ حفظ')}
        </button>

        <button
          onClick={() => setActiveTab('marks')}
          className={cx(
            'flex items-center gap-2 px-4 py-2.5 font-bold text-sm rounded-xl transition-all whitespace-nowrap',
            activeTab === 'marks'
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
              : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
          )}
        >
          <IconAward className="w-4 h-4" />
          {tLabel('Exam Marks Entry', 'امتحانی نمبرات')}
        </button>

        <button
          onClick={() => setActiveTab('students')}
          className={cx(
            'flex items-center gap-2 px-4 py-2.5 font-bold text-sm rounded-xl transition-all whitespace-nowrap',
            activeTab === 'students'
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30'
              : 'text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800'
          )}
        >
          <IconUsers className="w-4 h-4" />
          {tLabel('Class Roster', 'طالب علم فہرست')}
        </button>
      </div>

      {/* Tab 1: Fast Attendance */}
      {activeTab === 'attendance' && (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4 sm:p-6 space-y-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                Daily Attendance: {selectedClass?.name} {selectedClass?.section}
              </h2>
              <p className="text-xs text-gray-500">Tap P (Present), A (Absent), L (Late), or Lv (Leave) for each student.</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <input
                type="date"
                value={attDate}
                onChange={(e) => setAttDate(e.target.value)}
                className="bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-3 py-1.5 text-sm font-semibold text-gray-800 dark:text-gray-200"
              />
              <Button onClick={() => handleMarkAll('Present')} variant="secondary" size="sm">
                All Present
              </Button>
              <Button onClick={handleSaveAttendance} disabled={attSaving} size="sm">
                {attSaving ? 'Saving…' : 'Save Attendance'}
              </Button>
            </div>
          </div>

          <div className="divide-y divide-gray-100 dark:divide-gray-800">
            {students.length === 0 ? (
              <div className="text-center py-12 text-gray-400 text-sm">No active students in this classroom.</div>
            ) : (
              students.map((s) => {
                const cur = attRecords[s.id] || 'Present';
                return (
                  <div key={s.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold text-xs grid place-items-center shrink-0">
                        {s.roll_no || s.admission_no?.slice(-2) || 'S'}
                      </div>
                      <div>
                        <div className="text-sm font-bold text-gray-900 dark:text-gray-100">{s.full_name}</div>
                        <div className="text-xs text-gray-400">
                          Roll: {s.roll_no || '—'} | S/O: {s.father_name} | {s.guardian_phone}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {[
                        { code: 'Present', label: 'P', color: 'bg-emerald-700 text-white' },
                        { code: 'Absent', label: 'A', color: 'bg-rose-600 text-white' },
                        { code: 'Late', label: 'L', color: 'bg-amber-600 text-white' },
                        { code: 'Leave', label: 'Lv', color: 'bg-blue-500 text-white' },
                      ].map((btn) => (
                        <button
                          key={btn.code}
                          type="button"
                          onClick={() => setAttRecords({ ...attRecords, [s.id]: btn.code })}
                          className={cx(
                            'w-8 h-8 rounded-lg text-xs font-bold transition-all',
                            cur === btn.code
                              ? btn.color + ' shadow-md scale-105'
                              : 'bg-gray-100 dark:bg-gray-800 text-gray-500 hover:bg-gray-200 dark:hover:bg-gray-700'
                          )}
                        >
                          {btn.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Quran Hifz Diary */}
      {activeTab === 'hifz' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Form */}
          <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 space-y-4 shadow-sm">
            <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
              <IconQuran className="w-5 h-5 text-emerald-500" />
              New Sabaq Entry (روزانہ سبق و دہرائی)
            </h2>

            <Field label="Select Student (طالب علم)">
              <Select value={selectedStudentId} onChange={(e) => setSelectedStudentId(e.target.value)}>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.admission_no} - {s.full_name} ({s.father_name})
                  </option>
                ))}
              </Select>
            </Field>

            <form onSubmit={handleSaveHifz} className="space-y-4">
              <Field label="Date (تاریخ)">
                <Input type="date" value={hifzForm.date} onChange={(e) => setHifzForm({ ...hifzForm, date: e.target.value })} required />
              </Field>

              <Field label="Sabaq / Daily Lesson (روزانہ کا نیا سبق)">
                <Input
                  placeholder="e.g. Surah Al-Baqarah Ayah 1-10 or Para 2, Page 5"
                  value={hifzForm.sabaq}
                  onChange={(e) => setHifzForm({ ...hifzForm, sabaq: e.target.value })}
                  required
                />
              </Field>

              <Field label="Sabqi / Recent Revision (سبقی / حالیہ دہرائی)">
                <Input
                  placeholder="e.g. Surah Al-Baqarah Ruku 1 to 5"
                  value={hifzForm.sabqi}
                  onChange={(e) => setHifzForm({ ...hifzForm, sabqi: e.target.value })}
                />
              </Field>

              <Field label="Manzil / Old Revision (منزل / پچھلا سبق)">
                <Input
                  placeholder="e.g. Para 1 complete"
                  value={hifzForm.manzil}
                  onChange={(e) => setHifzForm({ ...hifzForm, manzil: e.target.value })}
                />
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Tajweed (تجوید 1-5)">
                  <Select
                    value={hifzForm.tajweed_rating}
                    onChange={(e) => setHifzForm({ ...hifzForm, tajweed_rating: Number(e.target.value) })}
                  >
                    <option value={5}>⭐⭐⭐⭐⭐ 5 (Mumtaz)</option>
                    <option value={4}>⭐⭐⭐⭐ 4 (Jayyid Jiddan)</option>
                    <option value={3}>⭐⭐⭐ 3 (Jayyid)</option>
                    <option value={2}>⭐⭐ 2 (Maqbool)</option>
                    <option value={1}>⭐ 1 (Needs Work)</option>
                  </Select>
                </Field>

                <Field label="Mistakes (غلطیاں)">
                  <Input
                    type="number"
                    min="0"
                    value={hifzForm.mistakes_count}
                    onChange={(e) => setHifzForm({ ...hifzForm, mistakes_count: e.target.value })}
                  />
                </Field>
              </div>

              <Field label="Teacher Remarks (استاد کے تاثرات)">
                <Input
                  placeholder="e.g. ماشاءاللہ بہت عمدہ محنت کی ضرورت ہے"
                  value={hifzForm.teacher_remarks}
                  onChange={(e) => setHifzForm({ ...hifzForm, teacher_remarks: e.target.value })}
                />
              </Field>

              <Button type="submit" className="w-full">
                Record Hifz Sabaq
              </Button>
            </form>
          </div>

          {/* Right History Table */}
          <div className="lg:col-span-2 bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 space-y-4 shadow-sm">
            <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">Recent Hifz History (حالیہ ریکارڈ)</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-gray-50 dark:bg-gray-800 text-gray-500 uppercase font-semibold">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Sabaq (سبق)</th>
                    <th className="py-2.5 px-3">Sabqi (سبقی)</th>
                    <th className="py-2.5 px-3">Manzil (منزل)</th>
                    <th className="py-2.5 px-3">Tajweed</th>
                    <th className="py-2.5 px-3">Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {hifzHistory.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-gray-400">
                        No Hifz diary entries recorded yet.
                      </td>
                    </tr>
                  ) : (
                    hifzHistory.map((h) => (
                      <tr key={h.id}>
                        <td className="py-2.5 px-3 font-semibold text-gray-800 dark:text-gray-200">{h.date}</td>
                        <td className="py-2.5 px-3 font-bold text-emerald-600 dark:text-emerald-400">{h.sabaq}</td>
                        <td className="py-2.5 px-3 text-gray-600 dark:text-gray-400">{h.sabqi || '—'}</td>
                        <td className="py-2.5 px-3 text-gray-600 dark:text-gray-400">{h.manzil || '—'}</td>
                        <td className="py-2.5 px-3">{'⭐'.repeat(h.tajweed_rating || 5)}</td>
                        <td className="py-2.5 px-3 text-gray-500">{h.teacher_remarks || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Exam Marks Entry */}
      {activeTab === 'marks' && (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-4 sm:p-6 space-y-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">Exam Marks Entry</h2>
              <p className="text-xs text-gray-500">Enter Theory and Practical scores; grades calculate automatically.</p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Select value={selectedTermId} onChange={(e) => setSelectedTermId(e.target.value)} className="w-40">
                {examTerms.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </Select>

              <Select value={selectedSubjectId} onChange={(e) => setSelectedSubjectId(e.target.value)} className="w-40">
                {subjects.map((sub) => (
                  <option key={sub.id} value={sub.id}>
                    {sub.name} ({sub.code})
                  </option>
                ))}
              </Select>

              <Button onClick={handleSaveMarks} size="sm">
                Save All Marks
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50 dark:bg-gray-800 text-gray-500 text-xs uppercase font-semibold">
                <tr>
                  <th className="py-3 px-4">Roll</th>
                  <th className="py-3 px-4">Student Name</th>
                  <th className="py-3 px-4">Theory Marks</th>
                  <th className="py-3 px-4">Practical Marks</th>
                  <th className="py-3 px-4">Max Total</th>
                  <th className="py-3 px-4">Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {students.map((s) => {
                  const val = marksSheet[s.id] || { theory: '', practical: '', max: 100, remarks: '' };
                  return (
                    <tr key={s.id}>
                      <td className="py-3 px-4 font-bold text-gray-500">{s.roll_no || '—'}</td>
                      <td className="py-3 px-4 font-bold text-gray-900 dark:text-gray-100">{s.full_name}</td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          className="w-24 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-2.5 py-1 text-sm font-semibold"
                          value={val.theory}
                          placeholder="0"
                          onChange={(e) =>
                            setMarksSheet({
                              ...marksSheet,
                              [s.id]: { ...val, theory: e.target.value },
                            })
                          }
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          className="w-24 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-2.5 py-1 text-sm font-semibold"
                          value={val.practical}
                          placeholder="0"
                          onChange={(e) =>
                            setMarksSheet({
                              ...marksSheet,
                              [s.id]: { ...val, practical: e.target.value },
                            })
                          }
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="number"
                          className="w-20 bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-2.5 py-1 text-sm font-semibold"
                          value={val.max}
                          onChange={(e) =>
                            setMarksSheet({
                              ...marksSheet,
                              [s.id]: { ...val, max: e.target.value },
                            })
                          }
                        />
                      </td>
                      <td className="py-3 px-4">
                        <input
                          type="text"
                          className="w-full bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 rounded-lg px-2.5 py-1 text-xs"
                          placeholder="Optional notes"
                          value={val.remarks}
                          onChange={(e) =>
                            setMarksSheet({
                              ...marksSheet,
                              [s.id]: { ...val, remarks: e.target.value },
                            })
                          }
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab: Homework, Daily Diary & Notices */}
      {activeTab === 'diary' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Create Form (5 cols) */}
          <div className="lg:col-span-5 bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 space-y-5 shadow-sm">
            <div className="border-b border-gray-100 dark:border-gray-800 pb-3">
              <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <span>📝</span>
                <span>New Homework / Notice (نیا ہوم ورک یا نوٹس)</span>
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                Assign homework, daily diary, or urgent notices with auto WhatsApp alerts to parents.
              </p>
            </div>

            <form onSubmit={handleSaveDiaryNote} className="space-y-4">
              {/* Recipient Target Selector */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1.5">
                  Target Recipient (کس کے لیے ہے؟):
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => { setDiaryTarget('class'); setDiaryStudentId(''); }}
                    className={cx(
                      'py-2 px-3 text-xs font-bold rounded-xl border text-center transition flex items-center justify-center gap-1.5',
                      diaryTarget === 'class'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                        : 'bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700'
                    )}
                  >
                    <span>👥 Entire Class</span>
                    <span className="text-[11px] opacity-80">(پوری کلاس)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDiaryTarget('student')}
                    className={cx(
                      'py-2 px-3 text-xs font-bold rounded-xl border text-center transition flex items-center justify-center gap-1.5',
                      diaryTarget === 'student'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                        : 'bg-gray-50 dark:bg-gray-800 text-gray-700 dark:text-gray-300 border-gray-200 dark:border-gray-700'
                    )}
                  >
                    <span>👤 Specific Student</span>
                    <span className="text-[11px] opacity-80">(مخصوص طالب علم)</span>
                  </button>
                </div>
              </div>

              {/* Specific Student Dropdown (if student target) */}
              {diaryTarget === 'student' && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Select Student (طالب علم منتخب کریں):
                  </label>
                  <select
                    value={diaryStudentId}
                    onChange={(e) => setDiaryStudentId(e.target.value)}
                    required
                    className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 font-medium focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">-- Choose Student --</option>
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.full_name} S/O {s.father_name} (Adm: {s.admission_no}) {s.whatsapp || s.guardian_phone ? `• 📞 ${s.whatsapp || s.guardian_phone}` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Type & Subject Row */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Notice Type (نوعیت):
                  </label>
                  <select
                    value={diaryType}
                    onChange={(e) => setDiaryType(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 font-medium focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="homework">📝 Homework (ہوم ورک)</option>
                    <option value="diary">📅 Daily Diary (روزنامچہ)</option>
                    <option value="notice">📢 School Notice (نوٹس)</option>
                    <option value="note">💬 Teacher Note (استاد کا نوٹ)</option>
                    <option value="behavior">⚠️ Behavior / Complaint (طرز عمل)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Subject (مضمون - اختیاری):
                  </label>
                  <select
                    value={diarySubjectId}
                    onChange={(e) => setDiarySubjectId(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 font-medium focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">-- All / General (عام) --</option>
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name} {sub.code ? `(${sub.code})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Title */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Title / Topic (عنوان):
                </label>
                <input
                  type="text"
                  placeholder="e.g. English Chapter 4 Questions, Math Ex 3.2, etc."
                  value={diaryTitle}
                  onChange={(e) => setDiaryTitle(e.target.value)}
                  required
                  className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 font-semibold focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Detailed Description / Content */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                  Task Details & Instructions (کام کی تفصیل و ہدایات):
                </label>
                <textarea
                  rows={4}
                  placeholder="تفصیل لکھیں: صفحہ نمبر 42 کے سوال نمبر 1 تا 5 کاپی پر حل کر کے لائیں۔"
                  value={diaryContent}
                  onChange={(e) => setDiaryContent(e.target.value)}
                  required
                  className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3 text-sm text-gray-900 dark:text-gray-100 font-urdu focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              {/* Dates & Urgent */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Date (تاریخ):
                  </label>
                  <input
                    type="date"
                    value={diaryDate}
                    onChange={(e) => setDiaryDate(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 font-medium focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1">
                    Due Date (آخری تاریخ):
                  </label>
                  <input
                    type="date"
                    value={diaryDueDate}
                    onChange={(e) => setDiaryDueDate(e.target.value)}
                    className="w-full rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-gray-900 dark:text-gray-100 font-medium focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              {/* Urgent Toggle & Auto WhatsApp Toggle */}
              <div className="space-y-2 pt-2">
                <label className="flex items-center gap-2.5 p-3 rounded-xl border border-emerald-500/20 bg-emerald-500/5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={diarySendWhatsApp}
                    onChange={(e) => setDiarySendWhatsApp(e.target.checked)}
                    className="w-4 h-4 text-emerald-600 rounded focus:ring-emerald-500"
                  />
                  <div>
                    <div className="text-xs font-bold text-gray-900 dark:text-gray-100 flex items-center gap-1.5">
                      <span>📲 Send Auto WhatsApp / SMS Alert</span>
                      <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">(والدین کو الرٹ بھیجیں)</span>
                    </div>
                    <div className="text-[11px] text-gray-500 dark:text-gray-400">
                      طالب علم کے واٹس ایپ یا والد کے نمبر پر بیک گراؤنڈ میں میسج چلا جائے گا۔
                    </div>
                  </div>
                </label>

                <label className="flex items-center gap-2.5 p-2 rounded-xl border border-gray-200 dark:border-gray-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={diaryUrgent}
                    onChange={(e) => setDiaryUrgent(e.target.checked)}
                    className="w-4 h-4 text-rose-600 rounded focus:ring-rose-500"
                  />
                  <span className="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1">
                    <span>⚡</span> Mark as Urgent / Important (ضروری نوٹس)
                  </span>
                </label>
              </div>

              {/* Submit Button */}
              <button
                type="submit"
                disabled={diarySaving}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold text-sm shadow-md shadow-emerald-600/20 transition flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {diarySaving ? (
                  <span>Saving & Queuing Alerts...</span>
                ) : (
                  <>
                    <span>📤 Publish Homework & Send Alert</span>
                    <span className="text-xs opacity-90">(محفوظ کریں اور الرٹ بھیجیں)</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Right Column: History & Published Notes (7 cols) */}
          <div className="lg:col-span-7 bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 space-y-4 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 dark:border-gray-800 pb-3">
              <div>
                <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">
                  Published Homework & Notices ({diaryNotes.length})
                </h2>
                <div className="text-xs text-gray-500">
                  Showing entries for {selectedClass?.name} {selectedClass?.section}
                </div>
              </div>

              {/* Type filter */}
              <div className="flex items-center gap-1 bg-gray-100 dark:bg-gray-800 p-1 rounded-xl text-xs overflow-x-auto">
                {['all', 'homework', 'diary', 'notice', 'behavior'].map((t) => (
                  <button
                    key={t}
                    onClick={() => setDiaryFilterType(t)}
                    className={cx(
                      'px-2.5 py-1 rounded-lg font-semibold transition capitalize',
                      diaryFilterType === t
                        ? 'bg-white dark:bg-gray-700 text-emerald-600 dark:text-emerald-400 shadow-sm'
                        : 'text-gray-500 hover:text-gray-900 dark:hover:text-gray-100'
                    )}
                  >
                    {t === 'all' ? 'All' : t}
                  </button>
                ))}
              </div>
            </div>

            {/* List */}
            {diaryLoading ? (
              <div className="py-12 text-center text-gray-400 text-sm">Loading diary notes...</div>
            ) : diaryNotes.filter((n) => diaryFilterType === 'all' || n.entry_type === diaryFilterType).length === 0 ? (
              <div className="py-16 text-center text-gray-400 space-y-2">
                <div className="text-4xl">📝</div>
                <div className="font-semibold text-gray-600 dark:text-gray-300">No notes or homework published yet.</div>
                <div className="text-xs">Use the form on the left to assign work or send notices to parents.</div>
              </div>
            ) : (
              <div className="space-y-4 max-h-[700px] overflow-y-auto pr-1">
                {diaryNotes
                  .filter((n) => diaryFilterType === 'all' || n.entry_type === diaryFilterType)
                  .map((note) => (
                    <div
                      key={note.id}
                      className={cx(
                        'p-4 rounded-xl border transition shadow-sm space-y-3',
                        note.is_urgent
                          ? 'bg-rose-50/50 dark:bg-rose-950/20 border-rose-300 dark:border-rose-900/60'
                          : 'bg-gray-50/60 dark:bg-gray-800/40 border-gray-200/80 dark:border-gray-800'
                      )}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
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
                              <span className="text-xs font-semibold text-gray-600 dark:text-gray-300 bg-white dark:bg-gray-700 px-2 py-0.5 rounded border border-gray-200 dark:border-gray-600">
                                📚 {note.subject_name}
                              </span>
                            )}
                            {note.is_urgent && (
                              <span className="text-xs font-bold text-rose-600 bg-rose-100 dark:bg-rose-950 px-1.5 py-0.5 rounded">
                                ⚡ ضروری (Urgent)
                              </span>
                            )}
                          </div>
                          <h3 className="font-black text-base text-gray-900 dark:text-gray-100">{note.title}</h3>
                          <div className="text-xs text-gray-500 flex items-center gap-2 mt-0.5">
                            <span>📅 Date: {note.date}</span>
                            {note.due_date && <span className="font-semibold text-amber-600 dark:text-amber-400">• Due: {note.due_date}</span>}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {/* 1-Click WhatsApp Button */}
                          <button
                            type="button"
                            onClick={() => handleDirectWhatsAppShare(note)}
                            title="Direct 1-Click WhatsApp"
                            className="p-2 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-bold text-xs transition border border-emerald-500/20 flex items-center gap-1"
                          >
                            <span>💬</span>
                            <span className="hidden sm:inline">WhatsApp</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteDiaryNote(note.id)}
                            title="Delete Note"
                            className="p-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-600 dark:text-rose-400 transition"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>

                      {/* Content */}
                      <p className="text-sm text-gray-800 dark:text-gray-200 whitespace-pre-line bg-white dark:bg-gray-900 p-3 rounded-xl border border-gray-200/60 dark:border-gray-800 leading-relaxed font-urdu">
                        {note.content}
                      </p>

                      {/* Footer Info */}
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-gray-500 pt-1 border-t border-gray-200/50 dark:border-gray-800">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold">
                            {note.student_id ? (
                              <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                👤 {note.student_name} (Adm: {note.student_id})
                              </span>
                            ) : (
                              <span className="text-blue-600 dark:text-blue-400 font-bold">
                                👥 Entire Class ({selectedClass?.name})
                              </span>
                            )}
                          </span>
                          {(note.guardian_phone || note.student_whatsapp) && (
                            <span className="font-mono text-gray-400">
                              📞 {note.student_whatsapp || note.guardian_phone}
                            </span>
                          )}
                        </div>

                        {note.alerts_queued > 0 && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold text-[11px]">
                            <span>✓</span>
                            <span>{note.alerts_queued} WhatsApp Queued</span>
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab 4: Student Roster */}
      {activeTab === 'students' && (
        <div className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-6 space-y-4 shadow-sm">
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100">
            Enrolled Students in {selectedClass?.name} ({students.length})
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {students.map((s) => (
              <div
                key={s.id}
                className="p-4 rounded-xl bg-gray-50 dark:bg-gray-800/50 border border-gray-200/80 dark:border-gray-700 flex items-start gap-3"
              >
                <div className="w-12 h-12 rounded-xl bg-emerald-500/10 text-emerald-600 font-black text-sm grid place-items-center shrink-0">
                  {s.roll_no || s.admission_no?.slice(-2)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm text-gray-900 dark:text-gray-100 truncate">{s.full_name}</div>
                  <div className="text-xs text-gray-500">Father: {s.father_name}</div>
                  <div className="text-xs text-emerald-600 font-semibold mt-1">Adm: {s.admission_no}</div>
                  <div className="text-xs text-gray-400 mt-0.5">📞 {s.guardian_phone}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
