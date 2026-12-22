import { useEffect, useState } from 'react';
import { api, assetUrl, fmtRs, getCurrencySymbol, settingsApi, importApi } from '../api';
import { useToast } from '../toast';
import { Button, Field, Input, Select, Modal, ImageUpload, cx } from '../components/ui';
import { IconUsers, IconSearch, IconSchool, IconUser, IconAward, IconReceipt, IconCheck } from '../components/icons';
import { ImportModal } from '../components/ImportModal';
import { InlineAddModal, ADD_NEW_VALUE, addNewLabel } from '../components/InlineAdd';
import { useLang } from '../lang';

function formatDateToWords(dateStr) {
  if (!dateStr) return '';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const months = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'
    ];
    const day = d.getDate();
    const month = months[d.getMonth()];
    const year = d.getFullYear();
    const ordinals = { 1: 'st', 2: 'nd', 3: 'rd', 21: 'st', 22: 'nd', 23: 'rd', 31: 'st' };
    const suf = ordinals[day] || 'th';
    return `${day}${suf} ${month} ${year}`;
  } catch {
    return dateStr;
  }
}

export default function Students() {
  const toast = useToast();
  const [students, setStudents] = useState([]);
  const [classrooms, setClassrooms] = useState([]);
  const [transportRoutes, setTransportRoutes] = useState([]);
  const { lang } = useLang();
  const [inlineAdd, setInlineAdd] = useState(null);
  const [cfg, setCfg] = useState({});
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState('');
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('Active');

  // Admission / Edit Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [importOpen, setImportOpen] = useState(false);

  const [form, setForm] = useState({
    admission_no: '',
    roll_no: '',
    full_name: '',
    full_name_ur: '',
    father_name: '',
    guardian_phone: '',
    whatsapp: '',
    b_form: '',
    dob: '',
    gender: 'Male',
    blood_group: '',
    address: '',
    photo_url: '',
    classroom_id: '',
    transport_route_id: '',
    admission_date: new Date().toISOString().slice(0, 10),
    status: 'Active',
    discount_category: 'None',
    discount_pct: 0,
    monthly_tuition_override: '',
    notes: '',
  });

  // ==========================================
  // CERTIFICATES MODAL STATE
  // ==========================================
  const [certModalOpen, setCertModalOpen] = useState(false);
  const [selectedCertStudent, setSelectedCertStudent] = useState(null);
  const [certData, setCertData] = useState(null);
  const [loadingCert, setLoadingCert] = useState(false);
  const [certType, setCertType] = useState('slc'); // 'slc' | 'character' | 'hifz'
  const [certForm, setCertForm] = useState({
    issue_date: new Date().toISOString().slice(0, 10),
    leaving_date: new Date().toISOString().slice(0, 10),
    conduct: 'باکردار، خوش اخلاق و باادب (Exemplary & Obedient)',
    reason_for_leaving: 'والدین کی منتقلی / والد کی درخواست (On Parent Request)',
    academic_progress: 'تسلی بخش و قابلِ تعریف (Satisfactory & Commendable)',
    hifz_riwayah: 'حفص عن عاصم (Hafs an Asim)',
    hifz_teacher: '',
    general_remarks: '',
  });

  // ==========================================
  // CLASS PROMOTION WIZARD STATE
  // ==========================================
  const [promotionModalOpen, setPromotionModalOpen] = useState(false);
  const [promoSourceClass, setPromoSourceClass] = useState('');
  const [promoTargetClass, setPromoTargetClass] = useState('');
  const [promoAction, setPromoAction] = useState('promote'); // 'promote' | 'detain' | 'passed_out'
  const [promoYear, setPromoYear] = useState('2026-2027');
  const [promoSelectedIds, setPromoSelectedIds] = useState([]);
  const [submittingPromotion, setSubmittingPromotion] = useState(false);

  const loadData = async () => {
    try {
      setLoading(true);
      const [clsRes, stdRes, transRes, cfgRes] = await Promise.all([
        api('/api/school/classrooms'),
        api('/api/school/students'),
        api('/api/school/transport').catch(() => ({ routes: [] })),
        settingsApi.get().catch(() => ({})),
      ]);
      setClassrooms(clsRes.classrooms || []);
      setStudents(stdRes.students || []);
      setTransportRoutes(transRes.routes || []);
      setCfg(cfgRes || {});
      if (clsRes.classrooms?.length > 0 && !promoSourceClass) {
        setPromoSourceClass(String(clsRes.classrooms[0].id));
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load students');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const openAdd = () => {
    setEditing(null);
    setForm({
      admission_no: '',
      roll_no: '',
      full_name: '',
      full_name_ur: '',
      father_name: '',
      guardian_phone: '',
      whatsapp: '',
      b_form: '',
      dob: '',
      gender: 'Male',
      blood_group: '',
      address: '',
      photo_url: '',
      classroom_id: classrooms[0]?.id ? String(classrooms[0].id) : '',
      transport_route_id: '',
      admission_date: new Date().toISOString().slice(0, 10),
      status: 'Active',
      discount_category: 'None',
      discount_pct: 0,
      monthly_tuition_override: '',
      notes: '',
    });
    setModalOpen(true);
  };

  const openEdit = (s) => {
    setEditing(s);
    setForm({
      admission_no: s.admission_no,
      roll_no: s.roll_no || '',
      full_name: s.full_name,
      full_name_ur: s.full_name_ur || '',
      father_name: s.father_name,
      guardian_phone: s.guardian_phone || '',
      whatsapp: s.whatsapp || '',
      b_form: s.b_form || '',
      dob: s.dob || '',
      gender: s.gender || 'Male',
      blood_group: s.blood_group || '',
      address: s.address || '',
      photo_url: s.photo_url || '',
      classroom_id: s.classroom_id ? String(s.classroom_id) : '',
      transport_route_id: s.transport_route_id ? String(s.transport_route_id) : '',
      admission_date: s.admission_date || '',
      status: s.status || 'Active',
      discount_category: s.discount_category || 'None',
      discount_pct: s.discount_pct || 0,
      monthly_tuition_override: s.monthly_tuition_override || '',
      notes: s.notes || '',
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      await api('/api/school/students', {
        method: 'POST',
        body: editing ? { id: editing.id, ...form } : form,
      });
      toast.success(editing ? 'Student updated' : 'New student enrolled successfully');
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Failed to save student');
    }
  };

  // Open Certificate Modal
  const openCertModal = async (std, defaultType = 'slc') => {
    setSelectedCertStudent(std);
    setCertType(defaultType);
    setCertModalOpen(true);
    try {
      setLoadingCert(true);
      const res = await api(`/api/school/certificate/${std.id}`);
      setCertData(res);
      setCertForm((prev) => ({
        ...prev,
        hifz_teacher: res.hifz?.ustad_name || res.student?.class_teacher_name || '',
      }));
    } catch (err) {
      toast.error(err.message || 'Failed to fetch certificate records');
    } finally {
      setLoadingCert(false);
    }
  };

  // Open Class Promotion Wizard
  const openPromotionWizard = () => {
    const srcId = classrooms[0]?.id ? String(classrooms[0].id) : '';
    setPromoSourceClass(srcId);
    const sourceStudents = students.filter(
      (s) => String(s.classroom_id) === srcId && s.status === 'Active'
    );
    setPromoSelectedIds(sourceStudents.map((s) => s.id));
    setPromotionModalOpen(true);
  };

  const handleSourceClassChange = (cid) => {
    setPromoSourceClass(cid);
    const sourceStudents = students.filter(
      (s) => String(s.classroom_id) === String(cid) && s.status === 'Active'
    );
    setPromoSelectedIds(sourceStudents.map((s) => s.id));
  };

  const toggleSelectPromoStudent = (id) => {
    setPromoSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleExecutePromotion = async (e) => {
    e.preventDefault();
    if (promoSelectedIds.length === 0) {
      return toast.error('براہ کرم پروموشن کے لیے کم از کم ایک طالبعلم منتخب کریں۔');
    }
    if (promoAction === 'promote' && !promoTargetClass) {
      return toast.error('اگلی جماعت (Target Class) کا انتخاب لازمی ہے۔');
    }
    if (promoAction === 'promote' && promoSourceClass === promoTargetClass) {
      return toast.error('اگلی جماعت اور موجودہ جماعت مختلف ہونی چاہیے۔');
    }

    try {
      setSubmittingPromotion(true);
      const res = await api('/api/school/students/promote', {
        method: 'POST',
        body: {
          from_classroom_id: promoSourceClass,
          to_classroom_id: promoAction === 'promote' ? promoTargetClass : null,
          student_ids: promoSelectedIds,
          new_academic_year: promoYear,
          action: promoAction,
        },
      });
      toast.success(res.message || 'Students successfully promoted!');
      setPromotionModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Promotion failed');
    } finally {
      setSubmittingPromotion(false);
    }
  };

  const filtered = students.filter((s) => {
    const matchQ =
      s.full_name.toLowerCase().includes(q.toLowerCase()) ||
      s.admission_no.toLowerCase().includes(q.toLowerCase()) ||
      s.father_name.toLowerCase().includes(q.toLowerCase()) ||
      (s.guardian_phone && s.guardian_phone.includes(q));
    const matchClass = selectedClass ? String(s.classroom_id) === String(selectedClass) : true;
    const matchStatus = selectedStatus ? s.status === selectedStatus : true;
    return matchQ && matchClass && matchStatus;
  });

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2.5 text-gray-900 dark:text-gray-100">
            <span className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 grid place-items-center">
              <IconUsers className="w-5 h-5" />
            </span>
            Student Admissions & Directory
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Enroll students, issue royal certificates, manage bus routes and annual class promotions
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            onClick={() => setImportOpen(true)}
            className="flex items-center gap-1.5 text-xs sm:text-sm shadow-sm"
          >
            <span>📥</span>
            <span>امپورٹ ایکسل (Import)</span>
          </Button>
          <Button
            variant="secondary"
            onClick={async () => {
              try {
                toast.success('Downloading student directory...');
                await importApi.export('students', { format: 'xlsx' });
              } catch (err) {
                toast.error(err.message || 'Export failed');
              }
            }}
            className="flex items-center gap-1.5 text-xs sm:text-sm shadow-sm"
          >
            <span>📤</span>
            <span>ایکسپورٹ ایکسل (Export)</span>
          </Button>
          <Button
            onClick={openPromotionWizard}
            className="bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5 shadow-sm"
          >
            <span>🎓</span>
            <span>سالانہ پروموشن (Class Promotion)</span>
          </Button>
          <Button onClick={openAdd} className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm">
            + New Admission
          </Button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm flex flex-wrap items-center gap-4">
        <div className="flex-1 min-w-[200px] relative">
          <IconSearch className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search student, roll no, phone..."
            className="pl-9"
          />
        </div>

        <div className="w-48">
          <Select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)}>
            <option value="">All Classrooms</option>
            {classrooms.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.section})
              </option>
            ))}
          </Select>
        </div>

        <div className="w-36">
          <Select value={selectedStatus} onChange={(e) => setSelectedStatus(e.target.value)}>
            <option value="">All Statuses</option>
            <option value="Active">Active</option>
            <option value="Leave">On Leave</option>
            <option value="PassedOut">Passed Out</option>
            <option value="StruckOff">Struck Off</option>
          </Select>
        </div>
      </div>

      {/* Student Table */}
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm overflow-hidden">
        {loading ? (
          <div className="text-center py-12 text-gray-400">Loading student directory...</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-12 text-gray-400">No students match the criteria.</div>
        ) : (
          <div className="table-scroll">
          <table className="w-full min-w-[760px] text-left text-sm table-sticky-first">
            <thead className="bg-gray-50 dark:bg-neutral-900 border-b border-gray-200 dark:border-neutral-700 text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase">
              <tr>
                <th className="p-3.5">Adm No</th>
                <th className="p-3.5">Student Name</th>
                <th className="p-3.5">Father Name</th>
                <th className="p-3.5">Class / Sec</th>
                <th className="p-3.5">Transport & Phone</th>
                <th className="p-3.5">Fee / Concession</th>
                <th className="p-3.5">Status</th>
                <th className="p-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 dark:divide-neutral-700">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-gray-50 dark:hover:bg-neutral-750 transition">
                  <td className="p-3.5 font-mono text-xs font-bold text-gray-900 dark:text-gray-100">
                    {s.admission_no}
                  </td>
                  <td className="p-3.5">
                    <div className="flex items-center gap-3">
                      {s.photo_url ? (
                        <img
                          src={assetUrl(s.photo_url)}
                          alt={s.full_name}
                          className="w-10 h-10 rounded-full object-cover border border-line dark:border-white/10 shrink-0 shadow-sm"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold text-xs flex items-center justify-center shrink-0 border border-emerald-200 dark:border-emerald-800">
                          {s.full_name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                          {s.full_name}
                          {s.roll_no && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-neutral-700 font-normal">
                              Roll {s.roll_no}
                            </span>
                          )}
                        </div>
                        {s.full_name_ur && (
                          <span className="text-xs text-gray-400 font-urdu">{s.full_name_ur}</span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="p-3.5 text-gray-600 dark:text-gray-300">{s.father_name}</td>
                  <td className="p-3.5">
                    <span className="px-2 py-0.5 rounded text-xs font-semibold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300">
                      {s.class_name ? `${s.class_name} (${s.class_section})` : 'Unassigned'}
                    </span>
                  </td>
                  <td className="p-3.5">
                    <div className="font-mono text-xs text-gray-800 dark:text-gray-200">{s.guardian_phone}</div>
                    <div className="flex items-center gap-2 mt-0.5">
                      {s.whatsapp && (
                        <a
                          href={`https://wa.me/${s.whatsapp.replace(/[^0-9]/g, '')}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] text-emerald-600 hover:underline font-semibold"
                        >
                          WhatsApp
                        </a>
                      )}
                      {s.transport_route_id && (
                        <span className="text-[10px] bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-400 px-1.5 py-0.2 rounded font-medium">
                          🚌 Bus Route
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="p-3.5">
                    <div className="font-semibold text-xs">
                      {s.monthly_tuition_override ? (
                        <span className="text-amber-600">{fmtRs(s.monthly_tuition_override)} (Custom)</span>
                      ) : (
                        <span>{fmtRs(s.monthly_tuition_fee || 0)}</span>
                      )}
                    </div>
                    {s.discount_category !== 'None' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-semibold block w-fit mt-0.5">
                        {s.discount_category} ({s.discount_pct}%)
                      </span>
                    )}
                  </td>
                  <td className="p-3.5">
                    <span
                      className={cx(
                        'px-2 py-1 rounded text-xs font-bold',
                        s.status === 'Active' && 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
                        s.status === 'StruckOff' && 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300',
                        s.status === 'Leave' && 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300',
                        s.status === 'PassedOut' && 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300'
                      )}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td className="p-3.5 text-right space-x-1.5 whitespace-nowrap">
                    <Button
                      variant="secondary"
                      className="!min-h-[30px] !px-2.5 !text-xs text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-700/60 hover:bg-amber-50 dark:hover:bg-amber-950/30"
                      onClick={() => openCertModal(s)}
                    >
                      📜 سرٹیفکیٹس
                    </Button>
                    <Button
                      variant="secondary"
                      className="!min-h-[30px] !px-2.5 !text-xs"
                      onClick={() => openEdit(s)}
                    >
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        )}
      </div>

      {/* ============================================================ */}
      {/* 1. ADMISSION / EDIT MODAL                                     */}
      {/* ============================================================ */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Student Details' : 'New Student Admission Form'}
        wide
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="p-3.5 bg-gray-50 dark:bg-neutral-850 rounded-xl border border-gray-200 dark:border-neutral-700">
            <span className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-2">
              Student Admission Photo (Passport Size) / تصویر برائے طالب علم
            </span>
            <ImageUpload
              value={form.photo_url}
              onChange={(url) => setForm((f) => ({ ...f, photo_url: url }))}
              label="Click or drag to upload Student Photo"
              hint="Passport size JPG/PNG (Max 2MB)"
              shape="rect"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Field label="Full Name (English) *">
              <Input
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="e.g. Muhammad Bilal"
              />
            </Field>
            <Field label="Name (Urdu / Arabic)">
              <Input
                value={form.full_name_ur}
                onChange={(e) => setForm({ ...form, full_name_ur: e.target.value })}
                placeholder="محمد بلال"
              />
            </Field>
            <Field label="Father Name *">
              <Input
                required
                value={form.father_name}
                onChange={(e) => setForm({ ...form, father_name: e.target.value })}
                placeholder="e.g. Muhammad Aslam"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Field label="Assigned Classroom *">
              <Select
                required
                value={form.classroom_id}
                onChange={(e) => {
                  if (e.target.value === ADD_NEW_VALUE) setInlineAdd('classroom');
                  else setForm({ ...form, classroom_id: e.target.value });
                }}
              >
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} - Sec {c.section} ({fmtRs(c.monthly_tuition_fee)})
                  </option>
                ))}
                <option value={ADD_NEW_VALUE}>{addNewLabel(lang, 'Class', 'Class', 'کلاس')}</option>
              </Select>
            </Field>
            <Field label="Roll Number">
              <Input
                value={form.roll_no}
                onChange={(e) => setForm({ ...form, roll_no: e.target.value })}
                placeholder="e.g. 14"
              />
            </Field>
            <Field label="Admission No (Leave empty to auto-generate)">
              <Input
                value={form.admission_no}
                onChange={(e) => setForm({ ...form, admission_no: e.target.value })}
                placeholder="Auto-generated if blank"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Field label="Guardian Phone *">
              <Input
                required
                value={form.guardian_phone}
                onChange={(e) => setForm({ ...form, guardian_phone: e.target.value })}
                placeholder="0300-1234567"
              />
            </Field>
            <Field label="WhatsApp Number">
              <Input
                value={form.whatsapp}
                onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                placeholder="923001234567"
              />
            </Field>
            <Field label="B-Form / CNIC">
              <Input
                value={form.b_form}
                onChange={(e) => setForm({ ...form, b_form: e.target.value })}
                placeholder="54400-1234567-1"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Field label="Date of Birth">
              <Input
                type="date"
                value={form.dob}
                onChange={(e) => setForm({ ...form, dob: e.target.value })}
              />
            </Field>
            <Field label="Gender">
              <Select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
              >
                <option value="Male">Male (Boy / طالبعلم)</option>
                <option value="Female">Female (Girl / طالبہ)</option>
              </Select>
            </Field>
            <Field label="Blood Group">
              <Input
                value={form.blood_group}
                onChange={(e) => setForm({ ...form, blood_group: e.target.value })}
                placeholder="e.g. B+, O+"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Field label="Fee Concession / Category">
              <Select
                value={form.discount_category}
                onChange={(e) => setForm({ ...form, discount_category: e.target.value })}
              >
                <option value="None">None (Full Fee)</option>
                <option value="Sibling">Sibling Discount (بھائی بہن)</option>
                <option value="Yateem">Yateem / Orphan (یتیم - 100% Free)</option>
                <option value="Scholarship">Merit Scholarship (لائق طالبعلم)</option>
                <option value="StaffChild">Teacher / Staff Child (اساتذہ کے بچے)</option>
                <option value="NeedBased">Mustahiq / Zakat (مستحق زکوٰۃ)</option>
              </Select>
            </Field>
            <Field label="Discount Percentage (%)">
              <Input
                type="number"
                min="0"
                max="100"
                value={form.discount_pct}
                onChange={(e) => setForm({ ...form, discount_pct: e.target.value })}
              />
            </Field>
            <Field label="Monthly Tuition Fee Override (PKR)">
              <Input
                type="number"
                min="0"
                value={form.monthly_tuition_override}
                onChange={(e) => setForm({ ...form, monthly_tuition_override: e.target.value })}
                placeholder="Leave blank for class fee"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <Field label="Assigned Transport Route (وین یا بس روٹ)">
              <Select
                value={form.transport_route_id}
                onChange={(e) => {
                  if (e.target.value === ADD_NEW_VALUE) setInlineAdd('route');
                  else setForm({ ...form, transport_route_id: e.target.value });
                }}
              >
                <option value="">No Transport / Walking (کوئی نہیں)</option>
                {transportRoutes.map((tr) => (
                  <option key={tr.id} value={tr.id}>
                    🚌 {tr.route_name} - {tr.vehicle_no || ''} ({fmtRs(tr.monthly_fare)}/mo)
                  </option>
                ))}
                <option value={ADD_NEW_VALUE}>{addNewLabel(lang, 'Transport Route', 'Route', 'روٹ')}</option>
              </Select>
            </Field>
            <Field label="Student Status">
              <Select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                <option value="Active">Active (زیرِ تعلیم)</option>
                <option value="Leave">On Leave (رخصت)</option>
                <option value="PassedOut">Passed Out (فارغ التحصیل)</option>
                <option value="StruckOff">Struck Off (خارج شدہ)</option>
              </Select>
            </Field>
          </div>

          <Field label="Residential Address">
            <Input
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              placeholder="House, Street, Area, City"
            />
          </Field>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-200 dark:border-neutral-700">
            <Button variant="secondary" type="button" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white">
              {editing ? 'Save Changes' : 'Confirm Admission'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* ============================================================ */}
      {/* 2. ROYAL OFFICIAL CERTIFICATES PRINT MODAL                   */}
      {/* ============================================================ */}
      <Modal
        open={certModalOpen}
        onClose={() => setCertModalOpen(false)}
        title="📜 آفیشل سرٹیفکیٹس جنریٹر (Official Certificates & Sanad Hub)"
        wide
      >
        <div className="space-y-5">
          {/* Certificate Selection Tabs */}
          <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 dark:border-neutral-700 pb-3">
            <button
              type="button"
              onClick={() => setCertType('slc')}
              className={cx(
                'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2',
                certType === 'slc'
                  ? 'bg-amber-600 text-white shadow-md'
                  : 'bg-gray-100 dark:bg-neutral-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200'
              )}
            >
              <span>🎓</span>
              <span>School Leaving Certificate (SLC / فارغ التحصیل)</span>
            </button>
            <button
              type="button"
              onClick={() => setCertType('character')}
              className={cx(
                'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2',
                certType === 'character'
                  ? 'bg-blue-600 text-white shadow-md'
                  : 'bg-gray-100 dark:bg-neutral-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200'
              )}
            >
              <span>⭐</span>
              <span>Character & Conduct (سیرت و کردار)</span>
            </button>
            <button
              type="button"
              onClick={() => setCertType('hifz')}
              className={cx(
                'px-4 py-2 rounded-xl text-xs sm:text-sm font-bold transition flex items-center gap-2',
                certType === 'hifz'
                  ? 'bg-emerald-700 text-white shadow-md'
                  : 'bg-gray-100 dark:bg-neutral-800 text-gray-700 dark:text-gray-300 hover:bg-gray-200'
              )}
            >
              <span>📖</span>
              <span>سند تکمیل حفظ القرآن الکریم (Sanad-e-Hifz)</span>
            </button>
          </div>

          {/* Quick Config Bar for Certificate Customization */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-gray-50 dark:bg-neutral-850 p-3 rounded-xl border border-gray-200 dark:border-neutral-700 text-xs">
            <div>
              <label className="font-semibold block text-gray-600 dark:text-gray-300 mb-1">Issue Date (تاریخ اجراء):</label>
              <Input
                type="date"
                value={certForm.issue_date}
                onChange={(e) => setCertForm({ ...certForm, issue_date: e.target.value })}
                className="!text-xs !py-1"
              />
            </div>
            {certType !== 'hifz' ? (
              <>
                <div>
                  <label className="font-semibold block text-gray-600 dark:text-gray-300 mb-1">Date of Leaving (تاریخ فراغت):</label>
                  <Input
                    type="date"
                    value={certForm.leaving_date}
                    onChange={(e) => setCertForm({ ...certForm, leaving_date: e.target.value })}
                    className="!text-xs !py-1"
                  />
                </div>
                <div>
                  <label className="font-semibold block text-gray-600 dark:text-gray-300 mb-1">Conduct & Moral (کردار و سیرت):</label>
                  <Input
                    value={certForm.conduct}
                    onChange={(e) => setCertForm({ ...certForm, conduct: e.target.value })}
                    className="!text-xs !py-1"
                  />
                </div>
                <div>
                  <label className="font-semibold block text-gray-600 dark:text-gray-300 mb-1">Reason for Leaving (وجہ اخراج):</label>
                  <Input
                    value={certForm.reason_for_leaving}
                    onChange={(e) => setCertForm({ ...certForm, reason_for_leaving: e.target.value })}
                    className="!text-xs !py-1"
                  />
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="font-semibold block text-gray-600 dark:text-gray-300 mb-1">Riwayah (بروایت):</label>
                  <Input
                    value={certForm.hifz_riwayah}
                    onChange={(e) => setCertForm({ ...certForm, hifz_riwayah: e.target.value })}
                    className="!text-xs !py-1 font-urdu"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="font-semibold block text-gray-600 dark:text-gray-300 mb-1">Ustad-ul-Hifz (استاذ الحفظ):</label>
                  <Input
                    value={certForm.hifz_teacher}
                    onChange={(e) => setCertForm({ ...certForm, hifz_teacher: e.target.value })}
                    placeholder="قاری / استاد کا نام"
                    className="!text-xs !py-1"
                  />
                </div>
              </>
            )}
          </div>

          {loadingCert ? (
            <div className="text-center py-16 text-gray-400">Loading verified student academic credentials...</div>
          ) : certData ? (
            <div>
              {/* CSS Print Styles for Royal Quality */}
              <style>{`
                @media print {
                  body * { visibility: hidden !important; }
                  #official-certificate-container, #official-certificate-container * {
                    visibility: visible !important;
                  }
                  #official-certificate-container {
                    position: fixed !important;
                    left: 0 !important;
                    top: 0 !important;
                    width: 100vw !important;
                    height: 100vh !important;
                    margin: 0 !important;
                    padding: 8mm !important;
                    background: #fffefb !important;
                    box-sizing: border-box !important;
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                  }
                  @page {
                    size: A4 landscape;
                    margin: 6mm;
                  }
                }
              `}</style>

              {/* CERTIFICATE CANVAS */}
              <div
                id="official-certificate-container"
                className={cx(
                  'relative p-7 sm:p-9 rounded-2xl shadow-xl transition overflow-hidden text-neutral-900 border-8',
                  certType === 'hifz'
                    ? 'bg-[#fbfcf8] border-[#1b4332]'
                    : certType === 'character'
                    ? 'bg-[#fcfdfe] border-[#1e3a8a]'
                    : 'bg-[#fffefb] border-[#92400e]'
                )}
                style={{
                  borderStyle: 'double',
                  borderWidth: '12px',
                }}
              >
                {/* Dual Inset Gold / Emerald Frame */}
                <div
                  className={cx(
                    'absolute inset-2 pointer-events-none border-2 rounded-xl opacity-75',
                    certType === 'hifz'
                      ? 'border-[#2d6a4f]'
                      : certType === 'character'
                      ? 'border-[#3b82f6]'
                      : 'border-[#b45309]'
                  )}
                />

                {/* Watermark in background */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.04] select-none">
                  {certData.school?.logo_url ? (
                    <img src={assetUrl(certData.school.logo_url)} alt="Watermark" className="w-96 h-96 object-contain" />
                  ) : (
                    <span className="text-8xl font-black uppercase tracking-widest text-gray-500">OFFICIAL</span>
                  )}
                </div>

                {/* ----------------- TOP HEADER ----------------- */}
                <div className="relative text-center pb-4 border-b-2 border-amber-900/20">
                  {certType === 'hifz' && (
                    <div className="text-base sm:text-xl font-urdu font-bold text-[#1b4332] mb-1">
                      بِسْمِ اللَّهِ الرَّحْمَٰنِ الرَّحِيمِ
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-4">
                    {/* Left Serial & Registration */}
                    <div className="text-left text-[11px] font-mono text-gray-600">
                      <div><strong className="text-gray-900">Serial No:</strong> {certData.serial_no}</div>
                      <div><strong className="text-gray-900">Adm No:</strong> {certData.student.admission_no}</div>
                      <div><strong className="text-gray-900">Roll No:</strong> {certData.student.roll_no || 'N/A'}</div>
                    </div>

                    {/* Center Institute Name */}
                    <div className="text-center flex-1">
                      {certData.school?.logo_url && (
                        <img
                          src={assetUrl(certData.school.logo_url)}
                          alt="Logo"
                          className="w-14 h-14 object-contain mx-auto mb-1"
                        />
                      )}
                      <h2 className="text-xl sm:text-2xl font-black uppercase tracking-wide text-neutral-900">
                        {certData.school?.name || 'AL-ACADEMY SYSTEM'}
                      </h2>
                      {certData.school?.name_ur && (
                        <div className="text-sm font-urdu font-bold text-emerald-900 mt-0.5">
                          {certData.school.name_ur}
                        </div>
                      )}
                      <div className="text-[10px] text-gray-500 mt-0.5">
                        {[certData.school?.address, certData.school?.phone].filter(Boolean).join(' • ')}
                      </div>
                    </div>

                    {/* Right Photo or Issue Date */}
                    <div className="text-right flex flex-col items-end">
                      {certData.student.photo_url ? (
                        <img
                          src={assetUrl(certData.student.photo_url)}
                          alt={certData.student.full_name}
                          className="w-16 h-20 rounded-md object-cover border border-gray-400 shadow-sm bg-white"
                        />
                      ) : (
                        <div className="w-16 h-20 rounded-md bg-gray-100 border border-dashed border-gray-300 flex items-center justify-center text-[10px] text-gray-400 text-center p-1">
                          Passport Photo
                        </div>
                      )}
                      <span className="text-[10px] font-mono text-gray-500 mt-1">
                        Date: {certForm.issue_date}
                      </span>
                    </div>
                  </div>

                  {/* Ribbon Title */}
                  <div className="mt-3 inline-block">
                    <div
                      className={cx(
                        'px-6 py-1.5 rounded-full text-sm sm:text-base font-black uppercase tracking-wider text-white shadow-sm',
                        certType === 'hifz'
                          ? 'bg-[#1b4332]'
                          : certType === 'character'
                          ? 'bg-[#1e3a8a]'
                          : 'bg-[#92400e]'
                      )}
                    >
                      {certType === 'hifz'
                        ? 'سَنَدُ تَكْمِيلِ حِفْظِ الْقُرْآنِ الْكَرِيمِ'
                        : certType === 'character'
                        ? 'CHARACTER & CONDUCT CERTIFICATE / سرٹیفکیٹ سیرت و اخلاق'
                        : 'SCHOOL LEAVING CERTIFICATE (SLC) / سرٹیفکیٹ اخراج و فراغت'}
                    </div>
                  </div>
                </div>

                {/* ----------------- CERTIFICATE BODY ----------------- */}
                <div className="relative py-6 px-2 sm:px-6 space-y-4">
                  {certType === 'hifz' ? (
                    /* ================= HIFZ SANAD BODY ================= */
                    <div className="text-center space-y-4 leading-loose text-neutral-800">
                      <div className="text-sm font-urdu italic text-emerald-800">
                        ﴿ إِنَّا نَحْنُ نَزَّلْنَا الذِّكْرَ وَإِنَّا لَهُ لَحَافِظُونَ ﴾ • قال رسول الله ﷺ: «خَيْرُكُمْ مَنْ تَعَلَّمَ الْقُرْآنَ وَعَلَّمَهُ»
                      </div>

                      <div className="text-base sm:text-lg font-urdu text-neutral-900 leading-relaxed">
                        تصدیق کی جاتی ہے کہ عزیزِ محترم طالب علم{' '}
                        <strong className="text-xl sm:text-2xl font-bold text-emerald-900 underline decoration-emerald-500 underline-offset-8">
                          {certData.student.full_name_ur || certData.student.full_name}
                        </strong>{' '}
                        ولد{' '}
                        <strong className="text-lg font-bold text-neutral-900">
                          {certData.student.father_name}
                        </strong>
                        ، جن کا داخلہ نمبر{' '}
                        <strong className="font-mono font-bold">{certData.student.admission_no}</strong>{' '}
                        اور تاریخ پیدائش بمطابق دفتر{' '}
                        <strong className="font-bold">{certData.student.dob || 'دستیاب نہیں'}</strong>{' '}
                        ہے؛ انہوں نے اس جامعہ میں باقاعدہ حاضر رہ کر کلامِ پاک (مکمل تیس پارہ) بحسن و خوبی{' '}
                        <strong className="text-emerald-900 font-bold">بروايت {certForm.hifz_riwayah}</strong>{' '}
                        مع قواعدِ تجوید و ترتیل زیرِ نگرانی استاذ الحفظ{' '}
                        <strong className="font-bold text-neutral-900">{certForm.hifz_teacher || 'اساتذہ کرام'}</strong>{' '}
                        مکمل حفظ فرما لیا ہے۔
                      </div>

                      <div className="text-xs sm:text-sm font-urdu text-gray-700 pt-1">
                        ہم بارگاہِ ایزدی میں دعا گو ہیں کہ اللہ تبارک و تعالیٰ ان کے سینے کو نورِ قرآن سے منور رکھے،
                        انہیں دین و دنیا میں فلاح و سرخروئی عطا فرمائے اور والدین کے لیے تاجِ شفاعت کا سبب بنائے۔ آمین۔
                      </div>
                    </div>
                  ) : (
                    /* ================= SLC / CHARACTER BODY ================= */
                    <div className="space-y-4 text-xs sm:text-sm leading-relaxed text-neutral-800">
                      <p className="text-justify font-sans">
                        This is to certify that{' '}
                        <strong className="text-neutral-950 font-bold underline decoration-amber-600 underline-offset-4 text-sm sm:text-base">
                          {certData.student.full_name}
                        </strong>{' '}
                        {certData.student.full_name_ur && (
                          <span className="font-urdu font-bold text-neutral-700">
                            ({certData.student.full_name_ur})
                          </span>
                        )}
                        , Son / Daughter of Mr.{' '}
                        <strong className="text-neutral-950 font-bold">
                          {certData.student.father_name}
                        </strong>
                        , bearing Admission No.{' '}
                        <strong className="font-mono font-bold text-neutral-900">
                          {certData.student.admission_no}
                        </strong>
                        , was a bonafide student of this institution from{' '}
                        <strong className="font-semibold">{certData.student.admission_date || 'Admission'}</strong>{' '}
                        to <strong className="font-semibold">{certForm.leaving_date}</strong>.
                      </p>

                      {/* Details Matrix */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-2.5 gap-x-4 bg-amber-50/50 dark:bg-neutral-800/30 p-3.5 rounded-xl border border-amber-900/10 text-xs">
                        <div>
                          <span className="text-gray-500 block">Class in which studied:</span>
                          <strong className="text-neutral-900">
                            {certData.student.class_name} ({certData.student.class_section})
                          </strong>
                        </div>
                        <div>
                          <span className="text-gray-500 block">Date of Birth (in figures):</span>
                          <strong className="text-neutral-900 font-mono">
                            {certData.student.dob || 'As per record'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-gray-500 block">Date of Birth (in words):</span>
                          <strong className="text-neutral-900">
                            {formatDateToWords(certData.student.dob) || 'Not recorded'}
                          </strong>
                        </div>
                        <div>
                          <span className="text-gray-500 block">Conduct & Character:</span>
                          <strong className="text-emerald-700 font-semibold">{certForm.conduct}</strong>
                        </div>
                        <div>
                          <span className="text-gray-500 block">School Dues Clearance:</span>
                          <strong
                            className={cx(
                              'font-bold',
                              certData.dues_cleared ? 'text-emerald-700' : 'text-red-600'
                            )}
                          >
                            {certData.dues_cleared
                              ? '✓ All Dues Fully Paid & Cleared'
                              : `⚠️ Dues Pending: ${fmtRs(certData.pending_dues)}`}
                          </strong>
                        </div>
                        <div>
                          <span className="text-gray-500 block">Attendance Record:</span>
                          <strong className="text-neutral-900">
                            {certData.attendance.present_days} / {certData.attendance.total_days} Days (
                            {certData.attendance.percentage}%)
                          </strong>
                        </div>
                        <div className="col-span-2 sm:col-span-3">
                          <span className="text-gray-500 block">Reason for Leaving:</span>
                          <strong className="text-neutral-900">{certForm.reason_for_leaving}</strong>
                        </div>
                      </div>

                      <p className="text-xs text-gray-600 italic">
                        During his/her stay at this institution, his/her character, moral conduct, and general behavior were found to be{' '}
                        <strong>{certForm.conduct}</strong>. We wish him/her success and prosperity in all future academic pursuits.
                      </p>
                    </div>
                  )}
                </div>

                {/* ----------------- OFFICIAL SIGNATURE FOOTER ----------------- */}
                <div className="relative pt-10 sm:pt-14 grid grid-cols-3 gap-6 text-center text-xs font-semibold text-neutral-800">
                  <div className="flex flex-col items-center">
                    <div className="w-40 border-t-2 border-neutral-700 pt-1.5">
                      {certData.school?.signatory_incharge || 'Class Incharge / Teacher'}
                    </div>
                    <span className="text-[10px] text-gray-500">نگرانِ درس / استاد</span>
                  </div>

                  <div className="flex flex-col items-center">
                    <div className="w-20 h-20 -mt-12 rounded-full border-2 border-dashed border-amber-600/50 flex items-center justify-center text-[9px] text-amber-700 uppercase font-bold text-center p-1 bg-amber-50/40">
                      Official Seal / Stamp
                    </div>
                    <div className="w-40 border-t-2 border-neutral-700 pt-1.5 mt-2">
                      {certData.school?.signatory_controller || 'Controller of Exams'}
                    </div>
                    <span className="text-[10px] text-gray-500">ناظمِ امتحانات و ریکارڈ</span>
                  </div>

                  <div className="flex flex-col items-center">
                    <div className="w-40 border-t-2 border-neutral-700 pt-1.5">
                      {certData.school?.signatory_principal || 'Principal / Headmaster'}
                    </div>
                    <span className="text-[10px] text-gray-500">مہتمم و پرنسپل دستخط</span>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex justify-between items-center pt-4 border-t border-gray-200 dark:border-neutral-700">
                <div className="text-xs text-gray-500">
                  A4 Landscape Format • High-Resolution Official Printable Certificate
                </div>
                <div className="flex items-center gap-2">
                  <Button variant="secondary" onClick={() => setCertModalOpen(false)}>
                    Close
                  </Button>
                  <Button
                    onClick={() => window.print()}
                    className="bg-amber-600 hover:bg-amber-700 text-white flex items-center gap-1.5 shadow-sm"
                  >
                    <span>🖨️</span>
                    <span>پرنٹ سرٹیفکیٹ (Print Official Copy)</span>
                  </Button>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </Modal>

      {/* ============================================================ */}
      {/* 3. ANNUAL CLASS PROMOTION WIZARD MODAL                       */}
      {/* ============================================================ */}
      <Modal
        open={promotionModalOpen}
        onClose={() => setPromotionModalOpen(false)}
        title="🎓 سالانہ طلبہ پروموشن وزرڈ (Annual Student Class Promotion)"
        wide
      >
        <form onSubmit={handleExecutePromotion} className="space-y-4">
          <div className="p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 text-xs text-indigo-900 dark:text-indigo-200">
            <span className="font-bold block text-sm mb-1">
              نئے تعلیمی سال کے لیے طلبہ کو اگلی کلاس میں بیک وقت منتقل کریں:
            </span>
            امتحان کے نتائج کی بنیاد پر کامیاب طلبہ کو اگلی کلاس میں پروموٹ کریں، یا اعادہ کے لیے اسی جماعت میں برقرار رکھیں یا فارغ التحصیل کریں۔
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1">
                1. موجودہ جماعت (From Class) *
              </label>
              <Select
                value={promoSourceClass}
                onChange={(e) => handleSourceClassChange(e.target.value)}
                required
              >
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} - Sec {c.section}
                  </option>
                ))}
              </Select>
            </div>

            <div>
              <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1">
                2. ایکشن کا انتخاب (Action) *
              </label>
              <Select
                value={promoAction}
                onChange={(e) => setPromoAction(e.target.value)}
                required
              >
                <option value="promote">اگلی کلاس میں پروموٹ کریں (Promote)</option>
                <option value="detain">اسی کلاس میں اعادہ / فیل (Detain)</option>
                <option value="passed_out">فارغ التحصیل مارک کریں (Graduate)</option>
              </Select>
            </div>

            {promoAction === 'promote' ? (
              <div>
                <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1">
                  3. اگلی جماعت (To Target Class) *
                </label>
                <Select
                  value={promoTargetClass}
                  onChange={(e) => setPromoTargetClass(e.target.value)}
                  required
                >
                  <option value="">اگلی کلاس منتخب کریں...</option>
                  {classrooms.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} - Sec {c.section}
                    </option>
                  ))}
                </Select>
              </div>
            ) : (
              <div className="flex items-center pt-6 text-xs text-amber-600 font-semibold">
                طالب علموں کا سٹیٹس تبدیل ہو جائے گا
              </div>
            )}

            <div>
              <label className="text-xs font-bold text-gray-700 dark:text-gray-300 block mb-1">
                4. نیا تعلیمی سیشن (Session)
              </label>
              <Input
                value={promoYear}
                onChange={(e) => setPromoYear(e.target.value)}
                placeholder="e.g. 2026-2027"
              />
            </div>
          </div>

          {/* Students Checklist */}
          {(() => {
            const classStudents = students.filter(
              (s) => String(s.classroom_id) === String(promoSourceClass) && s.status === 'Active'
            );

            return (
              <div className="space-y-2 border border-gray-200 dark:border-neutral-700 rounded-xl p-3 bg-white dark:bg-neutral-850">
                <div className="flex items-center justify-between pb-2 border-b border-gray-200 dark:border-neutral-700 text-xs">
                  <div className="font-bold text-gray-800 dark:text-gray-200 flex items-center gap-2">
                    <span>منتخب طلبہ کی فہرست ({promoSelectedIds.length} / {classStudents.length})</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPromoSelectedIds(classStudents.map((s) => s.id))}
                      className="px-2.5 py-1 rounded bg-gray-100 dark:bg-neutral-750 text-indigo-600 dark:text-indigo-400 font-semibold hover:bg-gray-200"
                    >
                      سب منتخب کریں
                    </button>
                    <button
                      type="button"
                      onClick={() => setPromoSelectedIds([])}
                      className="px-2.5 py-1 rounded bg-gray-100 dark:bg-neutral-750 text-gray-600 dark:text-gray-400 font-semibold hover:bg-gray-200"
                    >
                      سب غیر منتخب
                    </button>
                  </div>
                </div>

                {classStudents.length === 0 ? (
                  <div className="text-center py-8 text-gray-400 text-xs">
                    منتخب کردہ جماعت میں کوئی ایکٹو طالبعلم موجود نہیں ہے۔
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 max-h-60 overflow-y-auto p-1">
                    {classStudents.map((s) => {
                      const selected = promoSelectedIds.includes(s.id);
                      return (
                        <div
                          key={s.id}
                          onClick={() => toggleSelectPromoStudent(s.id)}
                          className={cx(
                            'p-2 rounded-lg border flex items-center gap-2.5 cursor-pointer transition select-none text-xs',
                            selected
                              ? 'bg-indigo-50/80 border-indigo-300 dark:bg-indigo-950/40 dark:border-indigo-700 font-semibold'
                              : 'bg-gray-50 border-gray-200 dark:bg-neutral-800 dark:border-neutral-700 opacity-60'
                          )}
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => {}}
                            className="rounded text-indigo-600"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-gray-900 dark:text-gray-100 truncate">{s.full_name}</div>
                            <div className="text-[10px] text-gray-400 font-mono">
                              Roll: {s.roll_no || '-'} • Adm: {s.admission_no}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          <div className="flex justify-between items-center pt-3 border-t border-gray-200 dark:border-neutral-700">
            <span className="text-xs text-gray-500">
              پروموشن کے بعد طلبہ کا کلاس ریکارڈ اور فیس کارڈ خودکار اگلی کلاس کے مطابق اپ ڈیٹ ہو جائے گا۔
            </span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" type="button" onClick={() => setPromotionModalOpen(false)}>
                منسوخ کریں
              </Button>
              <Button
                type="submit"
                disabled={submittingPromotion || promoSelectedIds.length === 0}
                className="bg-indigo-600 hover:bg-indigo-700 text-white"
              >
                {submittingPromotion
                  ? 'پروموٹ ہو رہے ہیں...'
                  : `منتخب ${promoSelectedIds.length} طلبہ کو پروموٹ کریں`}
              </Button>
            </div>
          </div>
        </form>
      </Modal>

      {/* Bulk Excel / CSV Student Admissions Import Modal */}
      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        type="students"
        onDone={loadData}
      />
      <InlineAddModal
        open={inlineAdd === 'classroom'}
        onClose={() => setInlineAdd(null)}
        title={addNewLabel(lang, 'Class', 'Class', 'کلاس')}
        lang={lang}
        fields={[
          { key: 'name', label: lang === 'ur-roman' ? 'Class ka naam (maslan Class 5)' : 'Class name (e.g. Class 5)', required: true },
          { key: 'section', label: lang === 'ur-roman' ? 'Section' : 'Section' },
        ]}
        onSave={async (v) => {
          const res = await api('/api/school/classrooms', { method: 'POST', body: { name: v.name.trim(), section: (v.section || '').trim(), monthly_tuition_fee: 0 } });
          return res?.classroom || res;
        }}
        onCreated={(c) => {
          if (c?.id) { setClassrooms((prev) => [...prev, c]); setForm((f) => ({ ...f, classroom_id: c.id })); }
        }}
      />
      <InlineAddModal
        open={inlineAdd === 'route'}
        onClose={() => setInlineAdd(null)}
        title={addNewLabel(lang, 'Transport Route', 'Route', 'روٹ')}
        lang={lang}
        fields={[
          { key: 'route_name', label: lang === 'ur-roman' ? 'Route ka naam' : 'Route name', required: true },
          { key: 'vehicle_no', label: lang === 'ur-roman' ? 'Gaari number' : 'Vehicle number', required: true },
          { key: 'driver_name', label: lang === 'ur-roman' ? 'Driver ka naam' : 'Driver name', required: true },
          { key: 'monthly_fare', label: lang === 'ur-roman' ? 'Mahana kiraya (Rs)' : 'Monthly fare (Rs)', type: 'number', inputMode: 'decimal' },
        ]}
        onSave={async (v) => {
          const res = await api('/api/school/transport', { method: 'POST', body: { route_name: v.route_name.trim(), vehicle_no: v.vehicle_no.trim(), driver_name: v.driver_name.trim(), monthly_fare: Number(v.monthly_fare) || 0 } });
          return res?.route || res;
        }}
        onCreated={(r) => {
          if (r?.id) { setTransportRoutes((prev) => [...prev, r]); setForm((f) => ({ ...f, transport_route_id: String(r.id) })); }
        }}
      />
    </div>
  );
}
