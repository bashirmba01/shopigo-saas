/* NAV: path=/chakki labelKey=nav.chakki roles=admin,manager,cashier packs=chakki,all */
import { useEffect, useState } from 'react';
import { api, fmtRs, getCurrencySymbol } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import { Button, Input, Field, Select, Modal, Badge, cx } from '../components/ui';

export default function Chakki() {
  const { t, lang } = useLang();
  const toast = useToast();
  const fontCls = lang === 'ur' ? 'font-urdu' : '';
  const isUr = lang === 'ur';

  const [activeTab, setActiveTab] = useState('dashboard');
  const [stats, setStats] = useState({
    stock: { wheat_kg: 0, flour_kg: 0, chokar_kg: 0, bagged_kg: 0 },
    today: { milling_output_kg: 0, peesai_revenue: 0, peesai_orders: 0 },
    recent_milling: [],
    recent_peesai: []
  });
  const [loading, setLoading] = useState(true);

  // --- Peesai Counter State ---
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [wheatKg, setWheatKg] = useState('');
  const [ratePerKg, setRatePerKg] = useState('8');
  const [paymentMode, setPaymentMode] = useState('cash'); // 'cash' or 'wheat_katai'
  const [kataiPerMaund, setKataiPerMaund] = useState('2'); // kg katai per 40kg maund
  const [submittingPeesai, setSubmittingPeesai] = useState(false);
  const [lastPeesaiSlip, setLastPeesaiSlip] = useState(null);
  const [printModalOpen, setPrintModalOpen] = useState(false);

  // --- Milling Run State ---
  const [millingBatch, setMillingBatch] = useState(`MIL-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}`);
  const [wheatInputKg, setWheatInputKg] = useState('');
  const [flourOutputKg, setFlourOutputKg] = useState('');
  const [chokarOutputKg, setChokarOutputKg] = useState('');
  const [millingNotes, setMillingNotes] = useState('');
  const [submittingMilling, setSubmittingMilling] = useState(false);

  // --- Bagging Run State ---
  const [bagSizeKg, setBagSizeKg] = useState('20');
  const [bagCount, setBagCount] = useState('');
  const [submittingBagging, setSubmittingBagging] = useState(false);

  const fetchStats = async () => {
    try {
      setLoading(true);
      const res = await api('/api/chakki/stats');
      if (res && res.ok) {
        setStats(res);
      }
    } catch (err) {
      toast.error(err.message || 'Error loading Chakki data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  // Calculated Peesai fields
  const parsedWheat = parseFloat(wheatKg) || 0;
  const parsedRate = parseFloat(ratePerKg) || 0;
  const parsedKatai = parseFloat(kataiPerMaund) || 0;

  const peesaiTotalCash = parsedWheat * parsedRate;
  // Account for standard ~3% cleaning & grinding moisture/chokar loss even on cash peesai orders
  const peesaiWheatKataiTotal = paymentMode === 'wheat_katai'
    ? (parsedWheat / 40) * parsedKatai
    : Math.round(parsedWheat * 0.03 * 100) / 100;
  const flourReturnedKg = Math.max(0, Math.round((parsedWheat - peesaiWheatKataiTotal) * 100) / 100);

  const handlePeesaiSubmit = async (e) => {
    e.preventDefault();
    if (parsedWheat <= 0) {
      toast.error(isUr ? 'گندم کا وزن درج کریں' : 'Enter wheat weight');
      return;
    }
    setSubmittingPeesai(true);
    try {
      const payload = {
        customer_name: customerName || (isUr ? 'عام کسٹمر' : 'Walk-in Customer'),
        customer_phone: customerPhone,
        wheat_weight_kg: parsedWheat,
        rate_per_kg: parsedRate,
        payment_mode: paymentMode,
        katai_wheat_kg: paymentMode === 'wheat_katai' ? peesaiWheatKataiTotal : 0,
        amount_paid: paymentMode === 'cash' ? peesaiTotalCash : 0,
        flour_returned_kg: flourReturnedKg,
      };
      const res = await api('/api/chakki/peesai', {
        method: 'POST',
        body: payload,
      });
      if (res && res.ok) {
        toast.success(isUr ? 'پسائی آرڈر کامیابی سے درج ہو گیا!' : 'Peesai order recorded successfully!');
        setLastPeesaiSlip({ ...payload, id: res.id || Date.now(), date: new Date().toLocaleString('en-PK') });
        setPrintModalOpen(true);
        setWheatKg('');
        setCustomerName('');
        setCustomerPhone('');
        fetchStats();
      }
    } catch (err) {
      toast.error(err.message || 'Failed to submit Peesai order');
    } finally {
      setSubmittingPeesai(false);
    }
  };

  // Calculated Milling fields
  const parsedWheatIn = parseFloat(wheatInputKg) || 0;
  const parsedFlourOut = parseFloat(flourOutputKg) || 0;
  const parsedChokarOut = parseFloat(chokarOutputKg) || 0;
  const totalOut = parsedFlourOut + parsedChokarOut;
  const lossKg = Math.max(0, parsedWheatIn - totalOut);
  const recoveryPct = parsedWheatIn > 0 ? ((totalOut / parsedWheatIn) * 100).toFixed(1) : 0;
  const lossPct = parsedWheatIn > 0 ? ((lossKg / parsedWheatIn) * 100).toFixed(1) : 0;

  const handleMillingSubmit = async (e) => {
    e.preventDefault();
    if (parsedWheatIn <= 0 || parsedFlourOut <= 0) {
      toast.error(isUr ? 'گندم اور تیار آٹا کا وزن درج کریں' : 'Enter wheat input and flour output');
      return;
    }
    setSubmittingMilling(true);
    try {
      const payload = {
        batch_number: millingBatch,
        wheat_input_kg: parsedWheatIn,
        flour_output_kg: parsedFlourOut,
        chokar_output_kg: parsedChokarOut,
        loss_kg: lossKg,
        recovery_pct: recoveryPct,
        notes: millingNotes,
      };
      const res = await api('/api/chakki/milling', {
        method: 'POST',
        body: payload,
      });
      if (res && res.ok) {
        toast.success(isUr ? 'گندم پسائی پروسیس کامیابی سے محفوظ ہو گیا!' : 'Milling run recorded successfully!');
        setWheatInputKg('');
        setFlourOutputKg('');
        setChokarOutputKg('');
        setMillingNotes('');
        setMillingBatch(`MIL-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(Math.random()*100)}`);
        fetchStats();
      }
    } catch (err) {
      toast.error(err.message || 'Failed to save milling run');
    } finally {
      setSubmittingMilling(false);
    }
  };

  // Calculated Bagging fields
  const parsedBagSize = parseFloat(bagSizeKg) || 20;
  const parsedBagCount = parseInt(bagCount, 10) || 0;
  const totalFlourNeeded = parsedBagSize * parsedBagCount;

  const handleBaggingSubmit = async (e) => {
    e.preventDefault();
    if (parsedBagCount <= 0) {
      toast.error(isUr ? 'تھیلوں کی تعداد درج کریں' : 'Enter number of bags');
      return;
    }
    setSubmittingBagging(true);
    try {
      const payload = {
        bag_size_kg: parsedBagSize,
        bag_count: parsedBagCount,
        flour_consumed_kg: totalFlourNeeded,
      };
      const res = await api('/api/chakki/bagging', {
        method: 'POST',
        body: payload,
      });
      if (res && res.ok) {
        toast.success(isUr ? 'تھیلا پیکنگ مکمل، اسٹاک اپ ڈیٹ ہو گیا!' : 'Bagging run completed, stock updated!');
        setBagCount('');
        fetchStats();
      }
    } catch (err) {
      toast.error(err.message || 'Failed to record bagging run');
    } finally {
      setSubmittingBagging(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 space-y-6 max-w-7xl mx-auto">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-amber-500 via-amber-600 to-amber-700 text-white p-6 rounded-2xl shadow-lg">
        <div>
          <div className="flex items-center gap-3">
            <span className="text-3xl">🌾</span>
            <div>
              <h1 className={cx('text-2xl sm:text-3xl font-black tracking-tight', fontCls)}>
                {isUr ? 'آٹا چکی و غلہ منڈی مینجمنٹ سسٹم' : 'Atta Chakki & Flour Mill Operations'}
              </h1>
              <p className={cx('text-amber-100 text-xs sm:text-sm mt-0.5', fontCls)}>
                {isUr
                  ? 'گندم پسائی، کٹائی/نقد کاؤنٹر، آٹا، چوکر کھات و تھیلا پیکنگ کا مکمل خودکار نظام'
                  : 'Complete wheat procurement, customer grinding (peesai/katai), milling runs & bagging system'}
              </p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button
            variant="secondary"
            onClick={fetchStats}
            className="bg-white/20 hover:bg-white/30 text-white border-white/30 text-xs"
          >
            🔄 {isUr ? 'تازہ ترین' : 'Refresh'}
          </Button>
        </div>
      </div>

      {/* Top Metric Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Wheat Stock */}
        <div className="card p-4 bg-gradient-to-br from-amber-50 to-amber-100/50 dark:from-amber-950/30 dark:to-amber-900/10 border-amber-200 dark:border-amber-800/40">
          <div className="flex items-center justify-between text-amber-800 dark:text-amber-300">
            <span className={cx('text-xs font-bold uppercase', fontCls)}>
              {isUr ? 'گندم اسٹاک' : 'Wheat Stock'}
            </span>
            <span className="text-xl">🌾</span>
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-amber-950 dark:text-amber-100">
            {stats.stock.wheat_kg.toLocaleString()} <span className="text-sm font-normal text-muted">KG</span>
          </div>
          <p className="text-[11px] text-muted mt-1">
            ≈ {(stats.stock.wheat_kg / 40).toFixed(1)} {isUr ? 'من — گودام میں ثابت گندم' : 'Maunds (Unmilled Silo Grain)'}
          </p>
        </div>

        {/* Loose Flour Stock */}
        <div className="card p-4 bg-gradient-to-br from-blue-50 to-blue-100/50 dark:from-blue-950/30 dark:to-blue-900/10 border-blue-200 dark:border-blue-800/40">
          <div className="flex items-center justify-between text-blue-800 dark:text-blue-300">
            <span className={cx('text-xs font-bold uppercase', fontCls)}>
              {isUr ? 'تیار آٹا اسٹاک (کھلا)' : 'Loose Flour Stock'}
            </span>
            <span className="text-xl">⚪</span>
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-blue-950 dark:text-blue-100">
            {stats.stock.flour_kg.toLocaleString()} <span className="text-sm font-normal text-muted">KG</span>
          </div>
          <p className="text-[11px] text-muted mt-1">
            {isUr
              ? `کھلا آٹا + ${Number(stats.stock.bagged_kg || 0).toLocaleString()} KG تھیلوں میں (${stats.total_bags || 0} بیگز) · پسائی میزان: ${Number(stats.stock.milled_wheat_kg || 2000).toLocaleString()} KG = ${Number(stats.stock.flour_kg || 0)} + ${Number(stats.stock.bagged_kg || 0)} + ${Number(stats.stock.chokar_kg || 0)} + ${Number(stats.stock.loss_kg || 60)} خسارہ`
              : `Loose + ${Number(stats.stock.bagged_kg || 0).toLocaleString()} KG packed (${stats.total_bags || 0} bags) · Milled ${Number(stats.stock.milled_wheat_kg || 2000).toLocaleString()} kg = ${Number(stats.stock.flour_kg || 0)} + ${Number(stats.stock.bagged_kg || 0)} + ${Number(stats.stock.chokar_kg || 0)} bran + ${Number(stats.stock.loss_kg || 60)} loss`}
          </p>
        </div>

        {/* Chokar / Bhosi Stock */}
        <div className="card p-4 bg-gradient-to-br from-emerald-50 to-emerald-100/50 dark:from-emerald-950/30 dark:to-emerald-900/10 border-emerald-200 dark:border-emerald-800/40">
          <div className="flex items-center justify-between text-emerald-800 dark:text-emerald-300">
            <span className={cx('text-xs font-bold uppercase', fontCls)}>
              {isUr ? 'چوکر / بھوسی اسٹاک' : 'Chokar / Bran Stock'}
            </span>
            <span className="text-xl">🍂</span>
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-emerald-950 dark:text-emerald-100">
            {stats.stock.chokar_kg.toLocaleString()} <span className="text-sm font-normal text-muted">KG</span>
          </div>
          <p className="text-[11px] text-muted mt-1">
            {isUr ? 'جانوروں کا فیڈ / بائے پروڈکٹ' : 'Livestock bran stock'}
          </p>
        </div>

        {/* Today's Peesai Income */}
        <div className="card p-4 bg-gradient-to-br from-green-50 to-green-100/50 dark:from-green-950/30 dark:to-green-900/10 border-green-200 dark:border-green-800/40">
          <div className="flex items-center justify-between text-green-800 dark:text-green-300">
            <span className={cx('text-xs font-bold uppercase', fontCls)}>
              {isUr ? 'آج کی پسائی آمدن' : "Today's Grinding Income"}
            </span>
            <span className="text-xl">💵</span>
          </div>
          <div className="mt-2 text-2xl sm:text-3xl font-extrabold text-green-950 dark:text-green-100">
            {fmtRs(stats.today.peesai_revenue)}
          </div>
          <p className="text-[11px] text-muted mt-1">
            {stats.today.peesai_orders} {isUr ? 'گاہکوں کی پسائی مکمل' : 'Customer orders processed'}
          </p>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[#E5E7EB] dark:border-white/10 pb-2">
        <button
          onClick={() => setActiveTab('dashboard')}
          className={cx(
            'py-2.5 px-4 rounded-xl font-bold text-sm transition flex items-center gap-2',
            activeTab === 'dashboard'
              ? 'bg-amber-600 text-white shadow-md shadow-amber-500/20'
              : 'hover:bg-gray-100 dark:hover:bg-white/5 text-muted'
          )}
        >
          📊 {isUr ? 'خلاصہ و سرگرمیاں' : 'Live Dashboard'}
        </button>
        <button
          onClick={() => setActiveTab('peesai')}
          className={cx(
            'py-2.5 px-4 rounded-xl font-bold text-sm transition flex items-center gap-2',
            activeTab === 'peesai'
              ? 'bg-amber-600 text-white shadow-md shadow-amber-500/20'
              : 'hover:bg-gray-100 dark:hover:bg-white/5 text-muted'
          )}
        >
          ⚡ {isUr ? 'کسٹمر پسائی کاؤنٹر (پرچی)' : 'Customer Peesai Counter'}
        </button>
        <button
          onClick={() => setActiveTab('milling')}
          className={cx(
            'py-2.5 px-4 rounded-xl font-bold text-sm transition flex items-center gap-2',
            activeTab === 'milling'
              ? 'bg-amber-600 text-white shadow-md shadow-amber-500/20'
              : 'hover:bg-gray-100 dark:hover:bg-white/5 text-muted'
          )}
        >
          ⚙️ {isUr ? 'گندم پسائی پروسیس (Milling)' : 'Wheat Milling Run'}
        </button>
        <button
          onClick={() => setActiveTab('bagging')}
          className={cx(
            'py-2.5 px-4 rounded-xl font-bold text-sm transition flex items-center gap-2',
            activeTab === 'bagging'
              ? 'bg-amber-600 text-white shadow-md shadow-amber-500/20'
              : 'hover:bg-gray-100 dark:hover:bg-white/5 text-muted'
          )}
        >
          🛍️ {isUr ? 'تھیلا پیکنگ (5/10/20/40/50 KG)' : 'Bagging / Packaging'}
        </button>
      </div>

      {/* TAB 1: DASHBOARD & RECENT ACTIVITY */}
      {activeTab === 'dashboard' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Quick Milling Activity */}
          <div className="card p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] dark:border-white/10 pb-3">
              <h3 className={cx('font-extrabold text-lg text-[#111418] dark:text-gray-100', fontCls)}>
                ⚙️ {isUr ? 'حالیہ پسائی رن (Milling Runs)' : 'Recent Milling Runs'}
              </h3>
              <Button variant="secondary" onClick={() => setActiveTab('milling')} className="text-xs h-8 px-3">
                {isUr ? 'نیا رن شروع کریں' : 'New Run'}
              </Button>
            </div>
            {stats.recent_milling.length === 0 ? (
              <p className="text-sm text-muted text-center py-8">{isUr ? 'کوئی پسائی ریکارڈ نہیں' : 'No recent milling runs'}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-start">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] dark:border-white/10 text-muted">
                      <th className="py-2 text-start">Batch</th>
                      <th className="py-2 text-end">Wheat (KG)</th>
                      <th className="py-2 text-end">Flour (KG)</th>
                      <th className="py-2 text-end">Chokar (KG)</th>
                      <th className="py-2 text-end">Loss</th>
                      <th className="py-2 text-end">Recovery</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB] dark:divide-white/10">
                    {stats.recent_milling.map((m) => (
                      <tr key={m.id} className="hover:bg-gray-50 dark:hover:bg-white/5">
                        <td className="py-2.5 font-mono font-bold text-amber-600">{m.batch_number}</td>
                        <td className="py-2.5 text-end font-bold">{m.wheat_input_kg}</td>
                        <td className="py-2.5 text-end text-blue-600 font-bold">{m.flour_output_kg}</td>
                        <td className="py-2.5 text-end text-emerald-600">{m.chokar_output_kg}</td>
                        <td className="py-2.5 text-end text-rose-500 font-bold">{m.loss_kg} kg</td>
                        <td className="py-2.5 text-end">
                          <Badge tone="green">{m.recovery_pct}%</Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Quick Peesai Activity */}
          <div className="card p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] dark:border-white/10 pb-3">
              <h3 className={cx('font-extrabold text-lg text-[#111418] dark:text-gray-100', fontCls)}>
                🧾 {isUr ? 'حالیہ کسٹمر پسائی آرڈرز' : 'Recent Customer Peesai Orders'}
              </h3>
              <Button variant="secondary" onClick={() => setActiveTab('peesai')} className="text-xs h-8 px-3">
                {isUr ? 'نیا آرڈر درج کریں' : 'New Order'}
              </Button>
            </div>
            {stats.recent_peesai.length === 0 ? (
              <p className="text-sm text-muted text-center py-8">{isUr ? 'کوئی پسائی آرڈر نہیں' : 'No recent peesai orders'}</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-start">
                  <thead>
                    <tr className="border-b border-[#E5E7EB] dark:border-white/10 text-muted">
                      <th className="py-2 text-start">{isUr ? 'گاہک' : 'Customer'}</th>
                      <th className="py-2 text-end">{isUr ? 'گندم' : 'Wheat'}</th>
                      <th className="py-2 text-center">{isUr ? 'طریقہ' : 'Mode'}</th>
                      <th className="py-2 text-end">{isUr ? 'واپسی آٹا' : 'Flour Back'}</th>
                      <th className="py-2 text-end">{isUr ? 'رقم' : 'Amount'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB] dark:divide-white/10">
                    {stats.recent_peesai.map((p) => (
                      <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-white/5">
                        <td className="py-2.5">
                          <div className="font-bold text-[#111418] dark:text-gray-100">{p.customer_name}</div>
                          {p.customer_phone && <div className="text-[10px] text-muted font-mono">{p.customer_phone}</div>}
                        </td>
                        <td className="py-2.5 text-end font-bold">{p.wheat_weight_kg} KG</td>
                        <td className="py-2.5 text-center">
                          <Badge tone={p.payment_mode === 'cash' ? 'green' : 'amber'}>
                            {p.payment_mode === 'cash' ? (isUr ? 'نقد' : 'Cash') : (isUr ? 'گندم کٹوتی' : 'Wheat Katai')}
                          </Badge>
                        </td>
                        <td className="py-2.5 text-end font-bold text-blue-600">{p.flour_returned_kg} KG</td>
                        <td className="py-2.5 text-end font-bold text-green-600">
                          {p.payment_mode === 'cash' ? fmtRs(p.amount_paid) : (isUr ? `${p.katai_wheat_kg} kg کٹائی` : `${p.katai_wheat_kg} kg katai`)}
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

      {/* TAB 2: CUSTOMER PEESAI COUNTER */}
      {activeTab === 'peesai' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Peesai Form */}
          <form onSubmit={handlePeesaiSubmit} className="lg:col-span-2 card p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] dark:border-white/10 pb-3">
              <div>
                <h2 className={cx('text-xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
                  {isUr ? 'کسٹمر پسائی کاؤنٹر و بلنگ' : 'Customer Peesai & Grinding Counter'}
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  {isUr
                    ? 'کسٹمر سے گندم وصول کریں، نقد پسائی یا گندم کٹوتی منتخب کریں اور تھرمل پرچی پرنٹ کریں'
                    : 'Record incoming wheat, compute cash charge or wheat deduction, and print slip'}
                </p>
              </div>
              <span className="text-2xl">⚡</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label={isUr ? 'کسٹمر کا نام' : 'Customer Name'}>
                <Input
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder={isUr ? 'مثلاً چوہدری اصغر علی' : 'e.g. Asghar Ali'}
                />
              </Field>

              <Field label={isUr ? 'فون نمبر (اختیاری)' : 'Phone (Optional)'}>
                <Input
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="03001234567"
                  dir="ltr"
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Field label={isUr ? 'گندم کا کل وزن (KG) *' : 'Wheat Weight (KG) *'}>
                <Input
                  type="number"
                  step="0.1"
                  min="1"
                  required
                  value={wheatKg}
                  onChange={(e) => setWheatKg(e.target.value)}
                  placeholder="40"
                  className="text-lg font-bold text-amber-600 font-mono"
                  dir="ltr"
                />
              </Field>

              <Field label={isUr ? `پسائی ریٹ فی کلو (${getCurrencySymbol()})` : `Grinding Rate per KG (${getCurrencySymbol()})`}>
                <Input
                  type="number"
                  step="0.5"
                  value={ratePerKg}
                  onChange={(e) => setRatePerKg(e.target.value)}
                  className="font-mono font-bold"
                  dir="ltr"
                />
              </Field>

              <Field label={isUr ? 'ادائیگی کا طریقہ' : 'Payment Mode'}>
                <Select
                  value={paymentMode}
                  onChange={(e) => setPaymentMode(e.target.value)}
                  className="font-bold"
                >
                  <option value="cash">💵 {isUr ? 'نقد پسائی (Cash)' : 'Cash Payment'}</option>
                  <option value="wheat_katai">🌾 {isUr ? 'گندم کٹوتی (Wheat Katai)' : 'Wheat Katai (Deduction)'}</option>
                </Select>
              </Field>
            </div>

            {paymentMode === 'wheat_katai' && (
              <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className={cx('text-xs font-bold text-amber-900 dark:text-amber-200', fontCls)}>
                    {isUr ? 'گندم کٹوتی کی شرح (فی من یعنی 40 کلو پر کٹوتی)' : 'Katai Rate (KG per 40kg Maund)'}
                  </span>
                  <span className="text-xs text-muted font-mono">{parsedKatai} KG / 40 KG</span>
                </div>
                <div className="flex items-center gap-3">
                  <Input
                    type="number"
                    step="0.5"
                    min="0"
                    value={kataiPerMaund}
                    onChange={(e) => setKataiPerMaund(e.target.value)}
                    className="max-w-[150px] font-mono font-bold"
                    dir="ltr"
                  />
                  <span className="text-xs text-muted">
                    {isUr ? 'مثلاً 40 کلو پر 2 کلو کٹوتی چکی اپنے پاس رکھے گی' : 'kg deduction kept by the mill'}
                  </span>
                </div>
              </div>
            )}

            <Button
              type="submit"
              disabled={submittingPeesai || parsedWheat <= 0}
              className="w-full bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-base py-3 shadow-md shadow-amber-500/20"
            >
              {submittingPeesai ? '…' : (isUr ? '✅ پسائی آرڈر محفوظ و پرچی پرنٹ کریں' : 'Save & Print Peesai Slip')}
            </Button>
          </form>

          {/* Live Calculation Preview Card */}
          <div className="card p-6 bg-gradient-to-br from-slate-900 to-slate-950 text-white space-y-5 border-amber-500/30 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <span className="text-xs font-bold uppercase tracking-wider text-amber-400">
                {isUr ? 'حساب کتاب و بل خلاصہ' : 'Order Calculation'}
              </span>
              <span className="text-xs font-mono text-slate-400">Chakki POS</span>
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between items-center text-slate-300">
                <span>{isUr ? 'وصول شدہ گندم:' : 'Wheat Received:'}</span>
                <span className="font-mono font-bold text-white text-base">{parsedWheat} KG</span>
              </div>

              {paymentMode === 'cash' ? (
                <>
                  <div className="flex justify-between items-center text-slate-300">
                    <span>{isUr ? 'پسائی ریٹ فی کلو:' : 'Rate per KG:'}</span>
                    <span className="font-mono text-white">{fmtRs(parsedRate)}</span>
                  </div>
                  <div className="border-t border-slate-800 pt-3 flex justify-between items-center text-emerald-400 font-extrabold text-lg">
                    <span>{isUr ? 'کل نقد رقم:' : 'Total Cash:'}</span>
                    <span className="font-mono">{fmtRs(peesaiTotalCash)}</span>
                  </div>
                  <div className="flex justify-between items-center text-amber-400 text-xs">
                    <span>{isUr ? 'صفائی و پسائی کٹوتی (~3%):' : 'Cleaning / Moisture Loss (~3%):'}</span>
                    <span className="font-mono font-bold">-{peesaiWheatKataiTotal.toFixed(2)} KG</span>
                  </div>
                  <div className="flex justify-between items-center text-blue-400 font-bold">
                    <span>{isUr ? 'واپسی آٹا:' : 'Flour to Handover:'}</span>
                    <span className="font-mono text-white">{flourReturnedKg.toFixed(2)} KG</span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex justify-between items-center text-amber-400">
                    <span>{isUr ? 'کٹائی گندم (چکی میں جمع):' : 'Wheat Deducted:'}</span>
                    <span className="font-mono font-bold">{peesaiWheatKataiTotal.toFixed(2)} KG</span>
                  </div>
                  <div className="border-t border-slate-800 pt-3 flex justify-between items-center text-emerald-400 font-extrabold text-lg">
                    <span>{isUr ? 'نقد رقم:' : 'Cash to Pay:'}</span>
                    <span className="font-mono text-slate-400">{fmtRs(0)} {isUr ? '(گندم کٹوتی)' : '(Wheat Deduction)'}</span>
                  </div>
                  <div className="flex justify-between items-center text-blue-300 font-bold text-base">
                    <span>{isUr ? 'صافی آٹا واپسی:' : 'Net Flour to Return:'}</span>
                    <span className="font-mono text-white font-extrabold text-xl">{flourReturnedKg.toFixed(2)} KG</span>
                  </div>
                </>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-slate-900/90 border border-slate-800 text-[11px] text-slate-400 space-y-1">
              <div className="flex items-center gap-1.5 text-amber-300 font-bold">
                <span>💡</span> {isUr ? 'خودکار اسٹاک اور آمدن' : 'Automated Ledger & Stock'}
              </div>
              <p>
                {paymentMode === 'cash'
                  ? (isUr ? 'پسائی کی نقد رقم خودکار طور پر ڈیلی کیش میں جمع ہوگی۔' : 'Cash peesai directly registers in your cash book.')
                  : (isUr ? 'کٹائی والی گندم خودکار طور پر چکی کے اپنے گندم اسٹاک میں شامل ہو جائے گی۔' : 'Katai wheat is auto-credited to the mill wheat stock.')}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: MILLING RUN (گندم پسائی پروسیس) */}
      {activeTab === 'milling' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleMillingSubmit} className="lg:col-span-2 card p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] dark:border-white/10 pb-3">
              <div>
                <h2 className={cx('text-xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
                  ⚙️ {isUr ? 'گندم پسائی پروسیس (Milling Run)' : 'Wheat Milling Run'}
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  {isUr
                    ? 'گندم کو چکی میں ڈال کر آٹا اور چوکر نکالیں۔ نمی اور کھات کا نقصان خودکار نکلے گا۔'
                    : 'Convert raw wheat into pure flour and bran with automated recovery and loss calculation'}
                </p>
              </div>
              <Badge tone="accent">Mill Operations</Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label={isUr ? 'بیچ نمبر / لاٹ نمبر' : 'Batch / Lot Number'}>
                <Input
                  value={millingBatch}
                  onChange={(e) => setMillingBatch(e.target.value)}
                  className="font-mono font-bold"
                  dir="ltr"
                />
              </Field>

              <Field label={isUr ? 'گندم ان پٹ (KG) *' : 'Wheat Input (KG) *'}>
                <Input
                  type="number"
                  step="0.1"
                  min="1"
                  required
                  value={wheatInputKg}
                  onChange={(e) => setWheatInputKg(e.target.value)}
                  placeholder="1000"
                  className="text-lg font-bold text-amber-600 font-mono"
                  dir="ltr"
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label={isUr ? 'تیار آٹا آؤٹ پٹ (KG) *' : 'Flour Output (KG) *'}>
                <Input
                  type="number"
                  step="0.1"
                  min="1"
                  required
                  value={flourOutputKg}
                  onChange={(e) => setFlourOutputKg(e.target.value)}
                  placeholder="920"
                  className="text-lg font-bold text-blue-600 font-mono"
                  dir="ltr"
                />
              </Field>

              <Field label={isUr ? 'چوکر / بھوسی آؤٹ پٹ (KG)' : 'Chokar / Bran Output (KG)'}>
                <Input
                  type="number"
                  step="0.1"
                  min="0"
                  value={chokarOutputKg}
                  onChange={(e) => setChokarOutputKg(e.target.value)}
                  placeholder="60"
                  className="text-lg font-bold text-emerald-600 font-mono"
                  dir="ltr"
                />
              </Field>
            </div>

            <Field label={isUr ? 'تفصیل / نوٹ' : 'Notes / Remarks'}>
              <Input
                value={millingNotes}
                onChange={(e) => setMillingNotes(e.target.value)}
                placeholder={isUr ? 'مثلاً پنجاب گندم سپیشل کوالٹی' : 'e.g. Punjab No 1 Grade Wheat'}
              />
            </Field>

            <Button
              type="submit"
              disabled={submittingMilling || parsedWheatIn <= 0 || parsedFlourOut <= 0}
              className="w-full bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-base py-3"
            >
              {submittingMilling ? '…' : (isUr ? '✅ پسائی رن محفوظ کریں اور اسٹاک اپ ڈیٹ کریں' : 'Save Milling Run & Adjust Stock')}
            </Button>
          </form>

          {/* Live Recovery Card */}
          <div className="card p-6 bg-slate-900 text-white space-y-4 border-amber-500/30">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <span className="text-xs font-bold uppercase text-amber-400">
                {isUr ? 'ریکوری و نقصان کا تخمینہ' : 'Recovery Analysis'}
              </span>
              <span className="text-xs font-mono">{recoveryPct}% Yield</span>
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between items-center text-slate-300">
                <span>{isUr ? 'کل ان پٹ گندم:' : 'Input Wheat:'}</span>
                <span className="font-mono font-bold text-white">{parsedWheatIn} KG</span>
              </div>
              <div className="flex justify-between items-center text-blue-300">
                <span>{isUr ? 'خالص آٹا:' : 'Pure Flour:'}</span>
                <span className="font-mono font-bold">{parsedFlourOut} KG</span>
              </div>
              <div className="flex justify-between items-center text-emerald-300">
                <span>{isUr ? 'چوکر / بھوسی:' : 'Bran / Chokar:'}</span>
                <span className="font-mono font-bold">{parsedChokarOut} KG</span>
              </div>
              <div className="border-t border-slate-800 pt-3 flex justify-between items-center text-rose-400 font-bold">
                <span>{isUr ? 'کھات / نمی کا نقصان (Loss):' : 'Milling Loss:'}</span>
                <span className="font-mono text-lg">{lossKg.toFixed(1)} KG ({lossPct}%)</span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 space-y-1">
              <div className="font-bold text-amber-300 flex items-center gap-1">
                <span>📊</span> {isUr ? 'خودکار انوینٹری ایڈجسٹمنٹ' : 'Inventory Effects'}
              </div>
              <ul className="list-disc list-inside space-y-1 text-[11px] text-slate-400">
                <li>گندم اسٹاک سے <strong>{parsedWheatIn} KG</strong> کم ہوگا۔</li>
                <li>کھلے آٹے کے اسٹاک میں <strong>{parsedFlourOut} KG</strong> اضافہ ہوگا۔</li>
                <li>چوکر اسٹاک میں <strong>{parsedChokarOut} KG</strong> اضافہ ہوگا۔</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: BAGGING / PACKAGING (تھیلا پیکنگ) */}
      {activeTab === 'bagging' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form onSubmit={handleBaggingSubmit} className="lg:col-span-2 card p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] dark:border-white/10 pb-3">
              <div>
                <h2 className={cx('text-xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>
                  🛍️ {isUr ? 'تھیلا پیکنگ مینوفیکچرنگ' : 'Flour Bagging & Packing'}
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  {isUr
                    ? 'کھلے آٹے کو برانڈڈ تھیلوں (5، 10، 20، 40، 50 کلو) میں پیک کر کے تیار مال کے اسٹاک میں ڈالیں'
                    : 'Pack bulk flour into ready retail bags and update product inventory'}
                </p>
              </div>
              <Badge tone="green">Packaging</Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label={isUr ? 'تھیلے کا سائز (KG) *' : 'Bag Size (KG) *'}>
                <Select
                  value={bagSizeKg}
                  onChange={(e) => setBagSizeKg(e.target.value)}
                  className="font-bold text-base"
                >
                  <option value="5">5 KG {isUr ? 'چھوٹا فیملی تھیلا' : 'Family Bag'}</option>
                  <option value="10">10 KG {isUr ? 'میڈیم تھیلا' : 'Medium Bag'}</option>
                  <option value="15">15 KG {isUr ? 'سپیشل تھیلا' : 'Special Bag'}</option>
                  <option value="20">20 KG {isUr ? 'سٹینڈرڈ تھیلا' : 'Standard Bag'}</option>
                  <option value="40">40 KG {isUr ? 'ایک من تھیلا' : '1 Maund Bag'}</option>
                  <option value="50">50 KG {isUr ? 'کمرشل مل تھیلا' : 'Commercial Bag'}</option>
                </Select>
              </Field>

              <Field label={isUr ? 'پیک کیے گئے تھیلوں کی تعداد *' : 'Number of Bags to Pack *'}>
                <Input
                  type="number"
                  min="1"
                  required
                  value={bagCount}
                  onChange={(e) => setBagCount(e.target.value)}
                  placeholder="50"
                  className="text-lg font-bold text-amber-600 font-mono"
                  dir="ltr"
                />
              </Field>
            </div>

            <Button
              type="submit"
              disabled={submittingBagging || parsedBagCount <= 0}
              className="w-full bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-base py-3"
            >
              {submittingBagging ? '…' : (isUr ? '✅ تھیلے پیک کریں اور اسٹاک اپ ڈیٹ کریں' : 'Complete Bagging & Update Stock')}
            </Button>
          </form>

          {/* Bagging Summary Card */}
          <div className="card p-6 bg-slate-900 text-white space-y-4 border-amber-500/30">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <span className="text-xs font-bold uppercase text-amber-400">
                {isUr ? 'پیکنگ خلاصہ' : 'Packaging Summary'}
              </span>
              <span className="text-xs font-mono">{totalFlourNeeded} KG Flour</span>
            </div>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between items-center text-slate-300">
                <span>{isUr ? 'منتخب سائز:' : 'Bag Size:'}</span>
                <span className="font-mono font-bold text-white">{parsedBagSize} KG</span>
              </div>
              <div className="flex justify-between items-center text-slate-300">
                <span>{isUr ? 'تھیلوں کی تعداد:' : 'Total Bags:'}</span>
                <span className="font-mono font-bold text-amber-400 text-lg">{parsedBagCount}</span>
              </div>
              <div className="border-t border-slate-800 pt-3 flex justify-between items-center text-blue-300 font-bold">
                <span>{isUr ? 'استعمال ہونے والا کھلا آٹا:' : 'Loose Flour Consumed:'}</span>
                <span className="font-mono text-white text-xl">{totalFlourNeeded} KG</span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 space-y-1">
              <div className="font-bold text-emerald-400 flex items-center gap-1">
                <span>📦</span> {isUr ? 'پی او ایس کاؤنٹر پر فروخت' : 'Ready for POS Sale'}
              </div>
              <p className="text-[11px] text-slate-400">
                {isUr
                  ? 'یہ تھیلے خودکار طور پر دکان کے پوائنٹ آف سیل (POS) پر برانڈڈ پروڈکٹ کے طور پر بارکوڈ کے ساتھ فروخت کے لیے تیار ہو جائیں گے۔'
                  : 'These packaged bags are immediately available on your POS counter for quick retail/wholesale billing.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* THERMAL RECEIPT MODAL */}
      <Modal
        open={printModalOpen}
        onClose={() => setPrintModalOpen(false)}
        title={isUr ? 'آٹا چکی کسٹمر پرچی (Thermal Slip)' : 'Atta Chakki Customer Slip'}
        wide={false}
      >
        {lastPeesaiSlip && (
          <div className="space-y-4">
            {/* Printable Slip Preview */}
            <div
              id="chakki-print-slip"
              className="p-4 bg-white text-black border border-gray-300 rounded-lg font-mono text-xs max-w-[280px] mx-auto shadow-md"
            >
              <div className="text-center pb-2 border-b border-dashed border-gray-400">
                <h3 className="font-extrabold text-sm tracking-wider">🌾 ATTA CHAKKI & FLOUR MILL</h3>
                <p className="text-[10px]">آٹا چکی و غلہ منڈی</p>
                <p className="text-[10px] mt-0.5">Date: {lastPeesaiSlip.date}</p>
                <p className="text-[10px]">Slip #: CHK-{lastPeesaiSlip.id}</p>
              </div>

              <div className="py-2 border-b border-dashed border-gray-400 space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span>Customer:</span>
                  <span className="font-bold">{lastPeesaiSlip.customer_name}</span>
                </div>
                {lastPeesaiSlip.customer_phone && (
                  <div className="flex justify-between">
                    <span>Phone:</span>
                    <span>{lastPeesaiSlip.customer_phone}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span>Wheat Weight:</span>
                  <span className="font-bold">{lastPeesaiSlip.wheat_weight_kg} KG</span>
                </div>
                <div className="flex justify-between">
                  <span>Payment Mode:</span>
                  <span className="font-bold">
                    {lastPeesaiSlip.payment_mode === 'cash' ? 'Cash' : 'Wheat Katai'}
                  </span>
                </div>
              </div>

              <div className="py-2 border-b border-dashed border-gray-400 space-y-1 text-[11px]">
                {lastPeesaiSlip.payment_mode === 'cash' ? (
                  <>
                    <div className="flex justify-between">
                      <span>Rate / KG:</span>
                      <span>{fmtRs(lastPeesaiSlip.rate_per_kg)}</span>
                    </div>
                    <div className="flex justify-between font-extrabold text-xs">
                      <span>Total Cash Paid:</span>
                      <span>{fmtRs(lastPeesaiSlip.amount_paid)}</span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between font-extrabold text-xs">
                    <span>Katai Deducted:</span>
                    <span>{lastPeesaiSlip.katai_wheat_kg.toFixed(2)} KG</span>
                  </div>
                )}
                <div className="flex justify-between font-black text-sm pt-1 border-t border-gray-300">
                  <span>Flour Given:</span>
                  <span>{lastPeesaiSlip.flour_returned_kg.toFixed(2)} KG</span>
                </div>
              </div>

              <div className="text-center pt-2 text-[10px] space-y-0.5 text-gray-600">
                <p>تسلی بخش پسائی ہماری ترجیح ہے</p>
                <p>Thank you for choosing us!</p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setPrintModalOpen(false)}>
                {isUr ? 'بند کریں' : 'Close'}
              </Button>
              <Button
                onClick={() => {
                  window.print();
                }}
                className="bg-amber-500 hover:bg-amber-600 text-white font-bold"
              >
                🖨️ {isUr ? 'پرچی پرنٹ کریں' : 'Print Thermal Slip'}
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
