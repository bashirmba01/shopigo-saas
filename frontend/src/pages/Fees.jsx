import { useEffect, useState } from 'react';
import { api, settingsApi, assetUrl, fmtRs, getCurrencySymbol } from '../api';
import { useToast } from '../toast';
import { Button, Field, Input, Select, Modal, cx } from '../components/ui';
import { IconCash, IconReceipt, IconSearch, IconPrint } from '../components/icons';
import { InlineAddModal, ADD_NEW_VALUE, addNewLabel } from '../components/InlineAdd';
import { useLang } from '../lang';

export default function Fees() {
  const toast = useToast();
  const [challans, setChallans] = useState([]);
  const [classrooms, setClassrooms] = useState([]);
  const { lang } = useLang();
  const [addClassOpen, setAddClassOpen] = useState(false);
  const [cfg, setCfg] = useState({});
  const [loading, setLoading] = useState(true);

  const [selectedMonth, setSelectedMonth] = useState(new Date().toISOString().slice(0, 7)); // YYYY-MM
  const [selectedClass, setSelectedClass] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');
  const [q, setQ] = useState('');

  const [activeTab, setActiveTab] = useState('challans'); // 'challans' | 'defaulters'
  const [defaultersData, setDefaultersData] = useState(null);
  const [loadingDefaulters, setLoadingDefaulters] = useState(false);

  // Generate Modal
  const [genModalOpen, setGenModalOpen] = useState(false);
  const [genForm, setGenForm] = useState({
    classroom_id: '',
    billing_month: new Date().toISOString().slice(0, 7),
    due_date: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
    include_arrears: true,
    exam_fee: '',
    admission_fee: '',
    transport_fee: '',
  });

  // Pay Modal
  const [payModalOpen, setPayModalOpen] = useState(false);
  const [activeChallan, setActiveChallan] = useState(null);
  const [payForm, setPayForm] = useState({
    amount_paid: '',
    payment_method: 'Cash',
    bank_ref: '',
  });

  // Print 3-Part Challan Modal
  const [printChallan, setPrintChallan] = useState(null);

  const loadData = async () => {
    try {
      setLoading(true);
      const [clsRes, chRes, sCfg] = await Promise.all([
        api('/api/school/classrooms'),
        api(`/api/school/challans?month=${selectedMonth}${selectedClass ? `&classroom_id=${selectedClass}` : ''}`),
        settingsApi.get().catch(() => ({})),
      ]);
      setClassrooms(clsRes.classrooms || []);
      setChallans(chRes.challans || []);
      setCfg(sCfg || {});
    } catch (err) {
      toast.error(err.message || 'Failed to load fee challans');
    } finally {
      setLoading(false);
    }
  };

  const loadDefaulters = async () => {
    try {
      setLoadingDefaulters(true);
      const res = await api(`/api/school/challans/defaulters${selectedClass ? `?classroom_id=${selectedClass}` : ''}`);
      setDefaultersData(res);
    } catch (err) {
      toast.error(err.message || 'Failed to load defaulters');
    } finally {
      setLoadingDefaulters(false);
    }
  };

  useEffect(() => {
    loadData();
    if (activeTab === 'defaulters') {
      loadDefaulters();
    }
  }, [selectedMonth, selectedClass, activeTab]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    try {
      const res = await api('/api/school/challans/generate', {
        method: 'POST',
        body: {
          classroom_id: genForm.classroom_id,
          billing_month: genForm.billing_month,
          due_date: genForm.due_date,
          include_arrears: genForm.include_arrears,
          additional_heads: {
            exam_fee: Number(genForm.exam_fee) || 0,
            admission_fee: Number(genForm.admission_fee) || 0,
            transport_fee: Number(genForm.transport_fee) || 0,
          },
        },
      });
      toast.success(`Generated ${res.generated} fee challans successfully`);
      setGenModalOpen(false);
      loadData();
      if (activeTab === 'defaulters') loadDefaulters();
    } catch (err) {
      toast.error(err.message || 'Failed to generate challans');
    }
  };

  const openPayModal = (ch) => {
    setActiveChallan(ch);
    const due = Number(ch.total_payable) - Number(ch.amount_paid || 0);
    setPayForm({
      amount_paid: String(due),
      payment_method: 'Cash',
      bank_ref: '',
    });
    setPayModalOpen(true);
  };

  const handlePay = async (e) => {
    e.preventDefault();
    try {
      await api('/api/school/challans/pay', {
        method: 'POST',
        body: {
          challan_id: activeChallan.id,
          ...payForm,
        },
      });
      toast.success('Payment recorded successfully');
      setPayModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err.message || 'Payment failed');
    }
  };

  const exportDefaultersCSV = () => {
    const list = defaultersData?.defaulters || [];
    if (list.length === 0) {
      toast.error('No defaulters data to export');
      return;
    }
    const headers = ['Student Name', 'Admission No', 'Father Name', 'Class Name', 'Section', 'Guardian Phone', 'Overdue Months', 'Total Due (PKR)'];
    const rows = list.map((d) => [
      `"${(d.full_name || '').replace(/"/g, '""')}"`,
      `"${(d.admission_no || '').replace(/"/g, '""')}"`,
      `"${(d.father_name || '').replace(/"/g, '""')}"`,
      `"${(d.class_name || '').replace(/"/g, '""')}"`,
      `"${(d.class_section || '').replace(/"/g, '""')}"`,
      `"${(d.guardian_phone || d.whatsapp || '').replace(/"/g, '""')}"`,
      d.unpaid_months_count || 1,
      d.total_due || 0,
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `fee-defaulters-${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Fee Defaulters CSV downloaded successfully');
  };

  const exportChallansCSV = () => {
    if (challans.length === 0) {
      toast.error('No challans to export');
      return;
    }
    const headers = ['Challan No', 'Student Name', 'Admission No', 'Class', 'Billing Month', 'Due Date', 'Tuition Fee', 'Admission Fee', 'Exam Fee', 'Transport Fee', 'Arrears', 'Concession', 'Total Payable', 'Paid', 'Status'];
    const rows = challans.map((c) => [
      `"${(c.challan_no || '').replace(/"/g, '""')}"`,
      `"${(c.student_name || '').replace(/"/g, '""')}"`,
      `"${(c.admission_no || '').replace(/"/g, '""')}"`,
      `"${(c.class_name || '')} (${c.class_section || ''})"`,
      `"${c.billing_month || ''}"`,
      `"${c.due_date || ''}"`,
      Number(c.tuition_fee || 0),
      Number(c.admission_fee || 0),
      Number(c.exam_fee || 0),
      Number(c.transport_fee || 0),
      Number(c.arrears || 0),
      Number(c.concession || 0),
      Number(c.total_payable || 0),
      Number(c.amount_paid || 0),
      `"${c.status || ''}"`,
    ]);
    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `fee-challans-${selectedMonth || 'all'}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success('Challans CSV downloaded successfully');
  };

  const filtered = challans.filter((c) => {
    const matchQ =
      c.student_name.toLowerCase().includes(q.toLowerCase()) ||
      c.admission_no.toLowerCase().includes(q.toLowerCase()) ||
      c.challan_no.toLowerCase().includes(q.toLowerCase());
    const matchStatus = selectedStatus ? c.status === selectedStatus : true;
    return matchQ && matchStatus;
  });

  const totalBilled = filtered.reduce((acc, c) => acc + Number(c.total_payable || 0), 0);
  const totalCollected = filtered.reduce((acc, c) => acc + Number(c.amount_paid || 0), 0);
  const totalPending = Math.max(0, totalBilled - totalCollected);

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2.5 text-gray-900 dark:text-gray-100">
            <span className="w-9 h-9 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 grid place-items-center">
              <IconReceipt className="w-5 h-5" />
            </span>
            3-Part Bank Fee Challan Management
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            Auto-generate monthly challans, collect dues, and print 3-part bank vouchers
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="secondary"
            onClick={exportChallansCSV}
            className="flex items-center gap-1.5 shadow-sm text-xs sm:text-sm"
          >
            <span>📥</span>
            <span>ایکسپورٹ چالانز (CSV)</span>
          </Button>
          <Button
            onClick={() => {
              setGenForm({
                classroom_id: classrooms[0]?.id ? String(classrooms[0].id) : '',
                billing_month: selectedMonth,
                due_date: new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10),
              });
              setGenModalOpen(true);
            }}
            className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
          >
            + Generate Class Challans
          </Button>
        </div>
      </div>

      {/* Main Tabs */}
      <div className="flex border-b border-gray-200 dark:border-neutral-700 gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('challans')}
          className={cx(
            'px-4 py-2.5 font-bold text-sm border-b-2 transition flex items-center gap-2',
            activeTab === 'challans'
              ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
              : 'border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-gray-200'
          )}
        >
          <span>📋</span>
          <span>ماہانہ فیس چالانز (Monthly Challans)</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setActiveTab('defaulters');
            loadDefaulters();
          }}
          className={cx(
            'px-4 py-2.5 font-bold text-sm border-b-2 transition flex items-center gap-2',
            activeTab === 'defaulters'
              ? 'border-rose-600 text-rose-600 dark:text-rose-400'
              : 'border-transparent text-gray-500 hover:text-gray-900 dark:hover:text-gray-200'
          )}
        >
          <span>⚠️</span>
          <span>فیس نادہندگان و واٹس ایپ ریکوری (Defaulters & WhatsApp Recovery)</span>
          {defaultersData?.total_defaulters > 0 && (
            <span className="px-2 py-0.5 rounded-full text-xs bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-400 font-extrabold">
              {defaultersData.total_defaulters}
            </span>
          )}
        </button>
      </div>

      {activeTab === 'challans' ? (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm">
              <span className="text-xs font-semibold text-gray-500 block">Total Billed ({selectedMonth})</span>
              <span className="text-2xl font-bold text-gray-900 dark:text-white mt-1 block">
                {fmtRs(totalBilled)}
              </span>
            </div>
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm">
              <span className="text-xs font-semibold text-emerald-600 block">Total Collected</span>
              <span className="text-2xl font-bold text-emerald-600 dark:text-emerald-400 mt-1 block">
                {fmtRs(totalCollected)}
              </span>
            </div>
            <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm">
              <span className="text-xs font-semibold text-red-500 block">Pending Outstanding Dues</span>
              <span className="text-2xl font-bold text-red-600 dark:text-red-400 mt-1 block">
                {fmtRs(totalPending)}
              </span>
            </div>
          </div>

          {/* Filter Bar */}
          <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm flex flex-wrap items-center gap-4">
            <div className="w-44">
              <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">
                Billing Month:
              </label>
              <Input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
              />
            </div>

            <div className="w-56">
              <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">
                Classroom:
              </label>
              <Select value={selectedClass} onChange={(e) => setSelectedClass(e.target.value)}>
                <option value="">All Classrooms</option>
                {classrooms.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.section})
                  </option>
                ))}
              </Select>
            </div>

            <div className="w-44">
              <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">
                Payment Status:
              </label>
              <Select value={selectedStatus} onChange={(e) => setSelectedStatus(e.target.value)}>
                <option value="">All Statuses</option>
                <option value="Unpaid">Unpaid</option>
                <option value="PartiallyPaid">Partially Paid</option>
                <option value="Paid">Paid</option>
              </Select>
            </div>

            <div className="flex-1 min-w-[200px] self-end">
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search student, challan no, adm no..."
              />
            </div>
          </div>

          {/* Challans Table */}
          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm overflow-hidden">
            {loading ? (
              <div className="text-center py-12 text-gray-400">Loading fee challans...</div>
            ) : filtered.length === 0 ? (
              <div className="text-center py-12 text-gray-400">
                No fee challans generated for this month. Click "+ Generate Class Challans".
              </div>
            ) : (
              <div className="table-scroll">
          <table className="w-full min-w-[720px] text-left text-sm table-sticky-first">
                <thead className="bg-gray-50 dark:bg-neutral-900 border-b border-gray-200 dark:border-neutral-700 text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase">
                  <tr>
                    <th className="p-3.5">Challan No</th>
                    <th className="p-3.5">Student / Adm No</th>
                    <th className="p-3.5">Class / Sec</th>
                    <th className="p-3.5">Due Date</th>
                    <th className="p-3.5">Total Payable</th>
                    <th className="p-3.5">Paid Amount</th>
                    <th className="p-3.5">Status</th>
                    <th className="p-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-neutral-700">
                  {filtered.map((ch) => {
                    const isPaid = ch.status === 'Paid';
                    return (
                      <tr key={ch.id} className="hover:bg-gray-50 dark:hover:bg-neutral-750 transition">
                        <td className="p-3.5 font-mono text-xs font-bold text-gray-900 dark:text-gray-100">
                          {ch.challan_no}
                        </td>
                        <td className="p-3.5 font-semibold text-gray-900 dark:text-white">
                          {ch.student_name}
                          <span className="text-xs text-gray-400 font-mono ml-2 font-normal">
                            ({ch.admission_no})
                          </span>
                        </td>
                        <td className="p-3.5 text-gray-600 dark:text-gray-300">
                          {ch.class_name} ({ch.class_section})
                        </td>
                        <td className="p-3.5 font-mono text-xs text-gray-600 dark:text-gray-400">
                          {ch.due_date}
                        </td>
                        <td className="p-3.5 font-bold font-mono text-gray-900 dark:text-white">
                          {fmtRs(ch.total_payable)}
                        </td>
                        <td className="p-3.5 font-bold font-mono text-emerald-600 dark:text-emerald-400">
                          {fmtRs(ch.amount_paid || 0)}
                        </td>
                        <td className="p-3.5">
                          <span
                            className={cx(
                              'px-2 py-0.5 rounded text-xs font-semibold',
                              isPaid
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400'
                                : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-400'
                            )}
                          >
                            {ch.status}
                          </span>
                        </td>
                        <td className="p-3.5 text-right space-x-2">
                          {!isPaid && (
                            <Button
                              variant="ghost"
                              onClick={() => openPayModal(ch)}
                              className="text-xs text-emerald-600 font-semibold p-1"
                            >
                              Collect
                            </Button>
                          )}
                          <Button
                            variant="ghost"
                            onClick={() => setPrintChallan(ch)}
                            className="text-xs text-blue-600 font-semibold p-1"
                          >
                            Print 3-Part
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
          </div>
            )}
          </div>
        </>
      ) : (
        /* Defaulters Recovery View */
        <div className="space-y-4">
          {/* Defaulters KPI Summary & Export Action */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 flex-1">
              <div className="bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 p-4 rounded-xl shadow-sm">
                <span className="text-xs font-bold text-rose-700 dark:text-rose-300 block">
                  کل نادہندگان طلباء (Total Defaulter Students)
                </span>
                <span className="text-2xl font-black text-rose-900 dark:text-rose-200 mt-1 block">
                  {defaultersData?.total_defaulters || 0} طلباء
                </span>
              </div>
              <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 p-4 rounded-xl shadow-sm">
                <span className="text-xs font-bold text-amber-700 dark:text-amber-300 block">
                  کل واجب الادا رقم (Total Outstanding Overdue)
                </span>
                <span className="text-2xl font-black text-amber-900 dark:text-amber-200 mt-1 block font-mono">
                  {fmtRs(defaultersData?.total_overdue || 0)}
                </span>
              </div>
            </div>
            <Button
              variant="secondary"
              onClick={exportDefaultersCSV}
              className="bg-white dark:bg-neutral-850 text-rose-700 dark:text-rose-400 border border-rose-300 dark:border-rose-800 hover:bg-rose-50 flex items-center justify-center gap-2 h-fit py-3 px-4 shadow-sm"
            >
              <span>📥</span>
              <span className="font-bold text-xs sm:text-sm">ڈاؤن لوڈ نادہندگان ایکسل (Export CSV)</span>
            </Button>
          </div>

          {/* Defaulters Table */}
          <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm overflow-hidden">
            {loadingDefaulters ? (
              <div className="text-center py-12 text-gray-400">Loading defaulters list...</div>
            ) : (defaultersData?.defaulters || []).length === 0 ? (
              <div className="text-center py-12 text-emerald-600 font-bold">
                🎉 زبردست! اس وقت کوئی فیس نادہندہ طالب علم نہیں ہے۔ تمام بقایا جات کلیئر ہیں۔
              </div>
            ) : (
              <div className="table-scroll">
          <table className="w-full min-w-[720px] text-left text-sm table-sticky-first">
                <thead className="bg-gray-50 dark:bg-neutral-900 border-b border-gray-200 dark:border-neutral-700 text-xs font-semibold text-gray-600 dark:text-gray-300 uppercase">
                  <tr>
                    <th className="p-3.5">Student / Adm No</th>
                    <th className="p-3.5">Father Name</th>
                    <th className="p-3.5">Class / Sec</th>
                    <th className="p-3.5">Unpaid Months</th>
                    <th className="p-3.5">Pending Months</th>
                    <th className="p-3.5">Total Overdue</th>
                    <th className="p-3.5 text-right">WhatsApp Recovery Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-neutral-700">
                  {(defaultersData?.defaulters || []).map((d) => (
                    <tr key={d.student_id} className="hover:bg-gray-50 dark:hover:bg-neutral-750 transition">
                      <td className="p-3.5 font-semibold text-gray-900 dark:text-white">
                        {d.full_name}
                        <span className="text-xs text-gray-400 font-mono ml-2 font-normal">
                          ({d.admission_no})
                        </span>
                      </td>
                      <td className="p-3.5 text-gray-600 dark:text-gray-300">
                        {d.father_name}
                      </td>
                      <td className="p-3.5 text-gray-600 dark:text-gray-300">
                        {d.class_name} ({d.class_section})
                      </td>
                      <td className="p-3.5">
                        <span className="px-2 py-0.5 rounded-full text-xs font-extrabold bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-400">
                          {d.unpaid_months_count} Months
                        </span>
                      </td>
                      <td className="p-3.5 font-mono text-xs text-gray-500">
                        {d.pending_months}
                      </td>
                      <td className="p-3.5 font-mono font-black text-rose-600 dark:text-rose-400 text-base">
                        {fmtRs(d.total_due)}
                      </td>
                      <td className="p-3.5 text-right space-x-2">
                        {d.whatsapp_url ? (
                          <a
                            href={d.whatsapp_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-green-600 hover:bg-green-700 text-white font-bold text-xs shadow-sm transition"
                          >
                            <span>📲</span>
                            <span>واٹس ایپ بھیجیں</span>
                          </a>
                        ) : (
                          <span className="text-xs text-muted">No phone</span>
                        )}
                        <Button
                          variant="secondary"
                          onClick={() => {
                            navigator.clipboard.writeText(d.whatsapp_message);
                            toast.success('یاددہانی کا پیغام کاپی ہو گیا!');
                          }}
                          className="text-xs font-semibold p-1.5"
                        >
                          📋 کاپی
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
          </div>
            )}
          </div>
        </div>
      )}

      {/* Generate Challans Modal */}
      <Modal open={genModalOpen} onClose={() => setGenModalOpen(false)} title="Generate Monthly Fee Challans">
        <form onSubmit={handleGenerate} className="space-y-4">
          <Field label="Select Classroom *">
            <Select
              required
              value={genForm.classroom_id}
              onChange={(e) => {
                if (e.target.value === ADD_NEW_VALUE) setAddClassOpen(true);
                else setGenForm({ ...genForm, classroom_id: e.target.value });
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

          <div className="grid grid-cols-2 gap-3">
            <Field label="Billing Month *">
              <Input
                type="month"
                required
                value={genForm.billing_month}
                onChange={(e) => setGenForm({ ...genForm, billing_month: e.target.value })}
              />
            </Field>
            <Field label="Due Date *">
              <Input
                type="date"
                required
                value={genForm.due_date}
                onChange={(e) => setGenForm({ ...genForm, due_date: e.target.value })}
              />
            </Field>
          </div>

          {/* Arrears Auto Roll-Over Option */}
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/40 rounded-xl space-y-1">
            <label className="flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-300 cursor-pointer">
              <input
                type="checkbox"
                checked={genForm.include_arrears}
                onChange={(e) => setGenForm({ ...genForm, include_arrears: e.target.checked })}
                className="rounded accent-emerald-600 w-4 h-4"
              />
              <span>سابقہ بقایا جات خودکار شامل کریں (Auto-include Previous Month Arrears)</span>
            </label>
            <p className="text-[11px] text-muted ps-6">
              اگر طالب علم کی پچھلے مہینوں کی فیس واجب الادا ہے تو وہ رقم نئے چالان میں خودکار شامل ہو جائے گی۔
            </p>
          </div>

          {/* Optional Multi-Fee Heads */}
          <div className="grid grid-cols-3 gap-2">
            <Field label="Exam Fee (امتحانی فیس)">
              <Input
                type="number"
                value={genForm.exam_fee}
                onChange={(e) => setGenForm({ ...genForm, exam_fee: e.target.value })}
                placeholder="Optional"
              />
            </Field>
            <Field label="Admission Fee (داخلہ فیس)">
              <Input
                type="number"
                value={genForm.admission_fee}
                onChange={(e) => setGenForm({ ...genForm, admission_fee: e.target.value })}
                placeholder="Optional"
              />
            </Field>
            <Field label="Transport Fee (گاڑی فیس)">
              <Input
                type="number"
                value={genForm.transport_fee}
                onChange={(e) => setGenForm({ ...genForm, transport_fee: e.target.value })}
                placeholder="Optional"
              />
            </Field>
          </div>

          <div className="flex justify-end gap-2 pt-3">
            <Button variant="secondary" type="button" onClick={() => setGenModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
              Generate All Challans
            </Button>
          </div>
        </form>
      </Modal>

      {/* Collect Fee Modal */}
      <Modal open={payModalOpen} onClose={() => setPayModalOpen(false)} title="Collect Fee Payment">
        {activeChallan && (
          <form onSubmit={handlePay} className="space-y-4">
            <div className="p-3 bg-gray-50 dark:bg-neutral-800 rounded-lg text-xs space-y-1">
              <div>Student: <strong>{activeChallan.student_name}</strong> ({activeChallan.admission_no})</div>
              <div>Class: <strong>{activeChallan.class_name} ({activeChallan.class_section})</strong></div>
              <div>Total Payable: <strong>{fmtRs(activeChallan.total_payable)}</strong></div>
              <div>Already Paid: <strong>{fmtRs(activeChallan.amount_paid || 0)}</strong></div>
            </div>

            <Field label={`Amount to Collect (${getCurrencySymbol()}) *`}>
              <Input
                type="number"
                required
                value={payForm.amount_paid}
                onChange={(e) => setPayForm({ ...payForm, amount_paid: e.target.value })}
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Payment Method">
                <Select
                  value={payForm.payment_method}
                  onChange={(e) => setPayForm({ ...payForm, payment_method: e.target.value })}
                >
                  <option value="Cash">Cash Desk</option>
                  <option value="Bank">Bank Deposit</option>
                  <option value="JazzCash">JazzCash</option>
                  <option value="EasyPaisa">EasyPaisa</option>
                  <option value="Online">1Link / Online</option>
                </Select>
              </Field>
              <Field label="Bank Slip / Ref No">
                <Input
                  value={payForm.bank_ref}
                  onChange={(e) => setPayForm({ ...payForm, bank_ref: e.target.value })}
                  placeholder="Optional ref"
                />
              </Field>
            </div>

            <div className="flex justify-end gap-2 pt-3">
              <Button variant="secondary" type="button" onClick={() => setPayModalOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white">
                Record Payment
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* 3-Part Bank Challan Print Preview Modal */}
      <Modal
        open={Boolean(printChallan)}
        onClose={() => setPrintChallan(null)}
        title="3-Part Official Bank Fee Voucher (Bank / School / Parent Copy)"
        wide
      >
        {printChallan && (
          <div className="space-y-6">
            <style>{`
              @media print {
                body * { visibility: hidden !important; }
                #challan-print-sheet, #challan-print-sheet * { visibility: visible !important; }
                #challan-print-sheet {
                  position: fixed !important;
                  left: 0 !important;
                  top: 0 !important;
                  width: 100vw !important;
                  margin: 0 !important;
                  padding: 10px !important;
                  background: white !important;
                  color: black !important;
                  display: grid !important;
                  grid-template-columns: repeat(3, 1fr) !important;
                  gap: 12px !important;
                }
                @page { size: landscape; margin: 8mm; }
              }
            `}</style>

            <div id="challan-print-sheet" className="grid grid-cols-1 md:grid-cols-3 gap-3 border border-gray-300 p-4 rounded-xl bg-white text-gray-900 shadow-sm">
              {[
                { title: 'BANK COPY', ur: 'بینک کاپی', tone: 'bg-amber-100 text-amber-900 border-amber-300' },
                { title: 'INSTITUTE / ACCOUNTS COPY', ur: 'دفتر / ادارہ کاپی', tone: 'bg-blue-100 text-blue-900 border-blue-300' },
                { title: 'STUDENT / PARENT COPY', ur: 'طالب علم کاپی', tone: 'bg-emerald-100 text-emerald-900 border-emerald-300' }
              ].map((copy, idx) => (
                <div key={copy.title} className="border border-dashed border-gray-400 p-3 rounded-lg text-xs space-y-2.5 relative flex flex-col justify-between">
                  <div>
                    {/* Header */}
                    <div className="text-center border-b pb-2">
                      <div className="flex items-center justify-center gap-2 mb-1">
                        {(cfg.school_logo || cfg.logo_url) ? (
                          <img
                            src={assetUrl(cfg.school_logo || cfg.logo_url)}
                            alt="Logo"
                            className="w-8 h-8 object-contain rounded"
                          />
                        ) : null}
                        <div className="text-left">
                          <div className="font-black text-xs uppercase tracking-tight text-gray-900 leading-tight">
                            {cfg.school_name || cfg.store_name || 'AL-JAMIA / ISLAMIC SCHOOL'}
                          </div>
                          {cfg.school_name_ur && (
                            <div className="font-urdu text-[11px] text-gray-700 leading-tight">
                              {cfg.school_name_ur}
                            </div>
                          )}
                        </div>
                      </div>

                      {cfg.school_motto && (
                        <div className="text-[9px] text-gray-500 italic mb-1">{cfg.school_motto}</div>
                      )}

                      {/* Bank Details Banner */}
                      <div className="bg-gray-50 border border-gray-200 rounded p-1.5 text-[10px] space-y-0.5 text-left font-mono">
                        <div className="font-bold text-gray-800 font-sans text-[10.5px]">
                          {cfg.bank_name || 'Meezan Bank Ltd / Allied Bank / HBL'}
                        </div>
                        {cfg.bank_account_title && (
                          <div className="text-gray-600 truncate">Title: <strong>{cfg.bank_account_title}</strong></div>
                        )}
                        {cfg.bank_account_no && (
                          <div className="text-gray-800">A/C #: <strong>{cfg.bank_account_no}</strong></div>
                        )}
                        {cfg.bank_iban && (
                          <div className="text-gray-500 text-[9px] truncate">IBAN: {cfg.bank_iban}</div>
                        )}
                      </div>

                      <div className={cx("mt-1.5 font-black text-[9.5px] px-2 py-0.5 rounded border inline-flex items-center gap-1.5", copy.tone)}>
                        <span>{copy.title}</span>
                        <span className="font-urdu text-[10px]">({copy.ur})</span>
                      </div>
                    </div>

                    {/* Challan Meta */}
                    <div className="space-y-1 font-mono text-[10.5px] pt-1.5">
                      <div className="flex justify-between border-b border-gray-100 pb-0.5">
                        <span className="text-gray-500">Challan #:</span>
                        <strong className="text-blue-700">{printChallan.challan_no}</strong>
                      </div>
                      <div className="flex justify-between border-b border-gray-100 pb-0.5">
                        <span className="text-gray-500">Billing Month:</span>
                        <strong>{printChallan.billing_month}</strong>
                      </div>
                      <div className="flex justify-between border-b border-gray-100 pb-0.5">
                        <span className="text-gray-500">Due Date:</span>
                        <strong className="text-red-700">{printChallan.due_date}</strong>
                      </div>
                    </div>

                    {/* Student Info */}
                    <div className="border-t border-gray-200 pt-1.5 space-y-1 text-[10.5px]">
                      <div>Name: <strong className="text-gray-900">{printChallan.student_name}</strong></div>
                      <div>Father: <span className="text-gray-700">{printChallan.father_name || '—'}</span></div>
                      <div>Class: <strong className="text-gray-800">{printChallan.class_name} ({printChallan.class_section})</strong></div>
                      <div className="flex justify-between text-gray-600 font-mono text-[10px]">
                        <span>Adm #: {printChallan.admission_no}</span>
                        <span>Roll #: {printChallan.roll_no || '—'}</span>
                      </div>
                    </div>

                    {/* Fee Details */}
                    <div className="border-t border-gray-200 pt-1.5 space-y-1 text-[10.5px]">
                      <div className="flex justify-between">
                        <span>Tuition Fee:</span>
                        <span>{fmtRs(printChallan.tuition_fee || 0)}</span>
                      </div>
                      {Number(printChallan.concession) > 0 && (
                        <div className="flex justify-between text-emerald-600">
                          <span>Fee Concession:</span>
                          <span>- {fmtRs(printChallan.concession)}</span>
                        </div>
                      )}
                      <div className="flex justify-between font-black border-t-2 border-gray-800 pt-1 text-xs text-gray-950">
                        <span>Net Payable:</span>
                        <span className="bg-gray-100 px-1 rounded">{fmtRs(printChallan.total_payable || 0)}</span>
                      </div>
                      {printChallan.status === 'paid' && (
                        <div className="mt-1 text-center py-0.5 bg-emerald-100 border border-emerald-300 text-emerald-800 font-bold rounded text-[9.5px]">
                          PAID ON {printChallan.paid_date || 'RECORD'}
                        </div>
                      )}
                    </div>

                    {/* Terms & Notes */}
                    <div className="border-t border-gray-200 pt-1 text-[8.5px] text-gray-500 whitespace-pre-line leading-tight">
                      {cfg.challan_terms || '• Please deposit fee before due date.\n• Late fee applicable after due date.\n• Retain this slip for official verification.'}
                    </div>
                  </div>

                  {/* Signatures */}
                  <div className="pt-6 flex justify-between items-end text-[9px] text-gray-600 font-medium border-t border-gray-200 mt-2">
                    <div className="text-center">
                      <div className="w-16 border-b border-gray-400 mb-0.5"></div>
                      <div>Bank Officer</div>
                    </div>
                    <div className="text-center">
                      <div className="w-20 border-b border-gray-400 mb-0.5"></div>
                      <div>{cfg.signatory_accountant || 'Accounts Officer'}</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-between items-center pt-2">
              <div className="text-xs text-gray-500">
                Tip: Click <strong>Print 3-Part Challan</strong> to generate official print sheet for Bank deposit.
              </div>
              <div className="flex gap-2">
                <Button variant="secondary" onClick={() => setPrintChallan(null)}>
                  Close
                </Button>
                <Button onClick={() => window.print()} className="bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5">
                  <IconPrint className="w-4 h-4" /> Print 3-Part Challan
                </Button>
              </div>
            </div>
          </div>
        )}
      </Modal>
      <InlineAddModal
        open={addClassOpen}
        onClose={() => setAddClassOpen(false)}
        title={addNewLabel(lang, 'Class', 'Class', 'کلاس')}
        lang={lang}
        fields={[
          { key: 'name', label: lang === 'ur-roman' ? 'Class ka naam' : 'Class name', required: true },
          { key: 'section', label: 'Section' },
        ]}
        onSave={async (v) => {
          const res = await api('/api/school/classrooms', { method: 'POST', body: { name: v.name.trim(), section: (v.section || '').trim(), monthly_tuition_fee: 0 } });
          return res?.classroom || res;
        }}
        onCreated={(c) => {
          if (c?.id) { setClassrooms((prev) => [...prev, c]); setGenForm((f) => ({ ...f, classroom_id: c.id })); }
        }}
      />
    </div>
  );
}
