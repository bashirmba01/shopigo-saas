/* NAV: path=/editions labelKey=ed.title roles=public packs=all */
import { useEffect, useState } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { useTheme } from '../theme';
import { useAuth } from '../auth';
import { api } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import { getDeviceId } from './License';
import AIAssistantWidget from '../components/AIAssistantWidget';
import { RecoveryKeyGate } from '../components/RecoveryKeyGate';

export const EDITIONS = [
  {
    id: 'pharmacy', code: 'PHM', icon: '💊', accent: 'teal',
    titleEn: 'Pharmigo Cloud ERP (Pharmacy)',
    titleUr: 'فارمیگو کلاؤڈ ای آر پی (فارمیسی و ہیلتھ کیئر)',
    descEn: '100,000+ Medicine catalog, generic salts, batch & FEFO expiry alerts, narcotic register, multi-counter token billing.',
    descUr: '1,00,000 ادویات کیٹالاگ، جنرک فارمولا، FEFO بیچ ایکسپائری الرٹ، نارکوٹک رجسٹر، ملٹی کاؤنٹر ٹوکن بلنگ۔',
    priceLifetime: '$120 Lifetime', priceSaas: '$5 / mo',
    platform: 'Desktop App + Cloud Web + SaaS',
    featuresEn: [
      '💊 100,000+ Medicine catalog with generic salts & prices',
      '📋 Narcotics register (Schedule & controlled drugs)',
      '⏰ FEFO batch expiry alerts 30 / 60 / 90 days ahead',
      '⚡ Multi-counter token billing & cash collection',
      '🏥 Multi-branch centralized control & cloud sync',
      '🖨️ A4 / 80mm thermal receipts & prescriptions'
    ],
    features: [
      '📋 نارکوٹک ریجسٹر (مرفین / شیڈول ادویات)',
      '⏰ FEFO بیچ ایکسپائری الرٹ 30 / 60 / 90 دن پہلے',
      '⚡ کاؤنٹر ٹوکن بلنگ مع مین ایڈمن کیشئر کلیکشن',
      '🏥 ملٹی برانچ سینٹرل کنٹرول اور کلاؤڈ سنک',
      '🖨️ A4 / 80mm تھرمل بل و ڈاکٹر پریسکرپشن'
    ],
  },
  {
    id: 'academic', code: 'SCH', icon: '🏫', accent: 'blue',
    titleEn: 'School & University Hybrid ERP',
    titleUr: 'اسکول، کالج و یونیورسٹی ہائبرڈ ای آر پی',
    descEn: 'Unified academic suite: Admissions, 3-part bank fee challans, DMC & transcripts, student portal, hostel, timetable & payroll.',
    descUr: 'مکمل تعلیمی نظام: داخلے، 3 کاپی بینک فیس چالان، امتحانی ڈی ایم سی و ٹرانسکرپٹ، اسٹوڈنٹ پورٹل، ہاسٹل اور پے رول۔',
    priceLifetime: '$120 Lifetime', priceSaas: '$5 / mo',
    platform: 'Desktop App + Cloud Web + SaaS',
    features: [
      '🎓 اسکول و یونیورسٹی داخلے، طالب علم و اساتذہ کارڈز مع کیو آر',
      '🧾 3 کاپی بینک فیس چالان واؤچر و خودکار ماہانہ وصولی',
      '📊 امتحانات ڈی ایم سی (DMC) مارک شیٹ مع پوزیشن و گریڈز',
      '📗 تعلیمی ڈائری، کیمپس پورٹل اور ہاسٹل مینجمنٹ',
      '⏰ ٹائم ٹیبل کلیش ڈیٹیکشن انجن اور بائیو میٹرک حاضری',
      '💻 ڈیسک ٹاپ ونڈو، کلاؤڈ پورٹل اور والدین ایس ایم ایس الرٹس'
    ],
    featuresEn: [
      '🎓 School & University admissions, QR student & faculty IDs',
      '🧾 3-part bank fee chalans & automated monthly billing',
      '📊 Exams DMC transcripts, merit rankings & grade reports',
      '📗 Daily academic progress diary, parent portal & hostel',
      '⏰ Timetable clash detection & QR/biometric attendance',
      '💻 Desktop app, cloud portal & automated parent SMS alerts'
    ],
  },
  {
    id: 'hospitality', code: 'HOS', icon: '🏨', accent: 'orange',
    titleEn: 'Hospitality & Food ERP (Hotel & Restaurant)',
    titleUr: 'ہاسپیٹلیٹی ای آر پی (ہوٹل، ریسٹورنٹ و کچن)',
    descEn: 'Table POS, KDS kitchen display, Under Taken (UT), room booking grid, check-in/out, CNIC scanner, folio billing & housekeeping.',
    descUr: 'ٹیبل پی او ایس، کچن ڈسپلے اسکرین (KDS)، ٹیک اوے و ڈیلیوری، روم بکنگ گرڈ، شناختی کارڈ اسکینر اور ماسٹر فولیو بلنگ۔',
    priceLifetime: '$120 Lifetime', priceSaas: '$5 / mo',
    platform: 'Desktop App + Cloud Web + SaaS',
    featuresEn: [
      '🍽️ Table POS, Kitchen Display System (KDS) & Chef Screen',
      '🛵 Takeaway, delivery riders & Under Taken order management',
      '🏨 Room booking grid, guest check-in/out & ID tracking',
      '🛎️ Individual room service orders & master folio billing',
      '🧹 Housekeeping tracker, tasks & kitchen inventory control',
      '💻 Desktop master app, waiter mobile POS & cloud reports'
    ],
    features: [
      '🍽️ ٹیبل پی او ایس، کچن ڈسپلے اسکرین (KDS) اور شیف اسکرین',
      '🛵 ٹیک اوے، ڈیلیوری اور انڈر ٹیکن (UT) آرڈرز مینجمنٹ',
      '🏨 روم بکنگ گرڈ، چیک اِن/آؤٹ اور سی این آئی سی شناختی ریکارڈ',
      '🛎️ انفرادی روم سروس آرڈرز اور ماسٹر فولیو بلنگ',
      '🧹 ہاؤس کیپنگ ٹریکنگ مع ٹاسک منیجر اور انوینٹری کنٹرول',
      '💻 ڈیسک ٹاپ ایپ، ویٹر موبائل پی او ایس اور کلاؤڈ رپورٹس'
    ],
  },
  {
    id: 'shopigo', code: 'SHP', icon: '🛍️', accent: 'emerald',
    titleEn: 'Shopigo Commercial RMS (Smart Retail)',
    titleUr: 'شوپیگو کمرشل ریٹیل مینجمنٹ سسٹم',
    descEn: 'Candela-style commercial engine: Supermarket/Grocery, Garments/Shoes (Size Matrix), Hardware, Atta Chakki & Wholesale.',
    descUr: 'کینڈیلا سے ایڈوانسڈ ریٹیل سسٹم: گروسری، گارمنٹس و جوتے (سائز کلر میٹرکس)، ہارڈویئر، آٹا چکی اور ہول سیل۔',
    priceLifetime: '$120 Lifetime', priceSaas: '$5 / mo',
    platform: 'Desktop App + Cloud Web + SaaS',
    featuresEn: [
      '👗 Size (S/M/L/XL) & color matrix with barcode sticker printing',
      '🛒 Fast barcode grocery POS with digital weighing scale support',
      '🌾 Atta Chakki grain milling, peesai ledger & 5-50kg bag packing',
      '🔧 Hardware multi-unit POS, contractor khata & sales quotes',
      '⚡ Advanced counter token slip & cashier collection tracking',
      '💻 Desktop master app, tablet/mobile POS & instant cloud sync'
    ],
    features: [
      '👗 کینڈیلا سٹائل سائز (S/M/L/XL) × رنگ میٹرکس اور بارکوڈ پرنٹنگ',
      '🛒 فاسٹ بارکوڈ گروسری پی او ایس مع ڈیجیٹل ویٹنگ اسکیل',
      '🌾 آٹا چکی: گندم اسٹاک، پسائی کٹوتی/نقد کاؤنٹر اور تھیلا پیکنگ',
      '🔧 ہارڈویئر ملٹی یونٹ، کسٹمر ادھار لیجر، کوٹیشن و بلنگ',
      '⚡ ایڈوانسڈ کاؤنٹر ٹوکن سلپ مع مین ایڈمن کیشئر کلیکشن',
      '💻 ڈیسک ٹاپ ماسٹر ایپ، وائی فائی ٹیبلٹ پی او ایس اور کلاؤڈ سنک'
    ],
  },
];

// Accent styles per edition color
const ACC = {
  amber:   'border-amber-500/60 ring-amber-500/30 bg-amber-500/20 text-amber-300 border-t-amber-500/30 dot-amber',
  blue:    'border-blue-500/60 ring-blue-500/30 bg-blue-500/20 text-blue-300 border-t-blue-500/30 dot-blue',
  emerald: 'border-emerald-500/60 ring-emerald-500/30 bg-emerald-500/20 text-emerald-300 dot-emerald',
  teal:    'border-teal-500/60 ring-teal-500/30 bg-teal-500/20 text-teal-300 dot-teal',
  purple:  'border-purple-500/60 ring-purple-500/30 bg-purple-500/20 text-purple-300 dot-purple',
  green:   'border-green-500/60 ring-green-500/30 bg-green-500/20 text-green-300 dot-green',
  cyan:    'border-cyan-500/60 ring-cyan-500/30 bg-cyan-500/20 text-cyan-300 dot-cyan',
  orange:  'border-orange-500/60 ring-orange-500/30 bg-orange-500/20 text-orange-300 dot-orange',
  indigo:  'border-indigo-500/60 ring-indigo-500/30 bg-indigo-500/20 text-indigo-300 dot-indigo',
};

function getAccentClasses(accent) {
  const map = {
    teal:    { border: 'border-teal-500/60',    ring: 'ring-teal-500/30',    badge: 'bg-teal-500/20 text-teal-300 border border-teal-500/30',    dot: 'bg-teal-400' },
    blue:    { border: 'border-blue-500/60',    ring: 'ring-blue-500/30',    badge: 'bg-blue-500/20 text-blue-300 border border-blue-500/30',    dot: 'bg-blue-400' },
    orange:  { border: 'border-orange-500/60',  ring: 'ring-orange-500/30',  badge: 'bg-orange-500/20 text-orange-300 border border-orange-500/30',  dot: 'bg-orange-400' },
    emerald: { border: 'border-emerald-500/60', ring: 'ring-emerald-500/30', badge: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30', dot: 'bg-emerald-400' },
  };
  return map[accent] || map.emerald;
}

// License verification is server-side only (Ed25519 MBA2 keys verified by
// the backend against the vendor public key). The client never holds a
// signing secret and never activates a key by itself.

export function getStableMachineHwid() {
  try {
    if (typeof window !== 'undefined') {
      const cached = localStorage.getItem('pharmigo_machine_hwid') || localStorage.getItem('shopigo_machine_hwid');
      if (cached) {
        const clean = cached.replace(/[^A-Za-z0-9]/g, '').slice(-8).toUpperCase();
        if (clean.length >= 6) return clean;
      }
      const nav = window.navigator;
      const raw = `${nav.language}|${window.screen.colorDepth}x${window.screen.width}x${window.screen.height}|${nav.hardwareConcurrency || 4}`;
      let hash = 0;
      for (let i = 0; i < raw.length; i++) {
        hash = ((hash << 5) - hash) + raw.charCodeAt(i);
        hash |= 0;
      }
      const clean = Math.abs(hash).toString(16).toUpperCase().padStart(8, '0').slice(-8);
      localStorage.setItem('shopigo_machine_hwid', `MBA-HWID-${clean}`);
      localStorage.setItem('pharmigo_machine_hwid', `PHARM-HWID-${clean}`);
      return clean;
    }
  } catch {}
  return '38A2F1C0';
}

export default function Editions() {
  const { lang, cycleLang } = useLang();
  const toast = useToast();
  const navigate = useNavigate();
  const isUr = lang === 'ur';
  const fc = isUr ? 'font-urdu' : '';

  const [searchParams, setSearchParams] = useSearchParams();
  const { dark: themeDark, setTheme } = useTheme();
  const packFromUrl = searchParams.get('pack');
  const [selectedPack, setSelectedPackState] = useState(
    EDITIONS.some((e) => e.id === packFromUrl) ? packFromUrl : 'shopigo'
  );
  const setSelectedPack = (id) => {
    setSelectedPackState(id);
    setSearchParams({ pack: id }, { replace: true });
  };
  const [editionInfo, setEditionInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [licenseKey, setLicenseKey] = useState('');
  const [activating, setActivating] = useState(false);
  const [startingTrial, setStartingTrial] = useState(false);
  const [copied, setCopied] = useState(false);

  const cleanHwid = getStableMachineHwid();
  const fullHwidDisplay = `MBA-HWID-${cleanHwid}`;
  const deviceId = getDeviceId();
  const { isAuthed } = useAuth();

  useEffect(() => {
    let alive = true;
    api('/api/license/edition-info')
      .then((res) => { if (alive && res && res.ok) { setEditionInfo(res); if (!packFromUrl && res.active_pack && EDITIONS.some((e) => e.id === res.active_pack)) setSelectedPackState(res.active_pack); } })
      .catch(() => {})
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);

  const currentEdition = EDITIONS.find((e) => e.id === selectedPack) || EDITIONS[0];
  const acc = getAccentClasses(currentEdition.accent);

  const [trialForm, setTrialForm] = useState({ ownerName: '', shopName: '', phone: '', city: '', password: '' });
  const [trialResult, setTrialResult] = useState(null);
  const [trialKeySaved, setTrialKeySaved] = useState(false);
  const PACK_PRODUCT_CODE = { pharmacy: 'PHM', academic: 'SCH', hospitality: 'RES', shopigo: 'SHP' };
  const handleSaasTrialSignup = async (e) => {
    e.preventDefault();
    setStartingTrial(true);
    setTrialResult(null);
    try {
      const res = await fetch('https://api.mbasofthub.com/api/saas/demo-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productCode: PACK_PRODUCT_CODE[selectedPack] || 'SHP',
          ownerName: trialForm.ownerName.trim(),
          shopName: trialForm.shopName.trim(),
          phone: trialForm.phone.trim(),
          city: trialForm.city.trim(),
          adminUsername: 'admin',
          adminPassword: trialForm.password,
          planInterest: '1-Month Free Trial',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) throw new Error(data.error || 'Signup failed. Please retry.');
      setTrialKeySaved(false);
      setTrialResult(data);
      if (data.portalReady) toast.success(isUr ? '🎉 آپ کا 30 دن کا مفت ٹرائل پورٹل تیار ہے!' : '🎉 Your 30-day free trial portal is ready!');
      else toast.success(isUr ? 'درخواست موصول ہو گئی — منظوری کے بعد پورٹل فعال ہوگا۔' : 'Request received — your portal activates after approval.');
    } catch (err) {
      toast.error(err.message || 'Signup failed');
    } finally {
      setStartingTrial(false);
    }
  };

  const handleStartTrial = async () => {
    if (editionInfo && editionInfo.trial_used) {
      toast.error(isUr ? 'اس کمپیوٹر پر مفت 7 دن کا ٹرائل پہلے ہی استعمال ہو چکا ہے۔' : '7-Day Free Trial already used on this machine. Please activate a license.');
      return;
    }
    setStartingTrial(true);

    // If user selected Pharmigo, activate directly without requiring port 4000 backend!
    if (selectedPack === 'pharmacy') {
      const now = new Date();
      const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
      const trialData = {
        startedAt: now.toISOString().split('T')[0],
        expiresAt: expiresAt.toISOString().split('T')[0],
        isActive: true
      };
      localStorage.setItem('pharmigo_web_trial', JSON.stringify(trialData));
      localStorage.setItem('shopigo_active_pack', 'pharmacy');
      toast.success(isUr ? '🎉 فارمیگو کلاؤڈ کا 7 روزہ مفت ٹرائل فعال ہو گیا!' : '🎉 7-Day Free Trial started for Pharmigo Cloud ERP!');
      setTimeout(() => {
        window.location.href = `${window.location.protocol}//${window.location.hostname}:5174`;
      }, 1000);
      setStartingTrial(false);
      return;
    }

    try {
      const res = await api('/api/license/start-trial', { method: 'POST', body: { pack: selectedPack, device_id: deviceId } });
      if (res && res.ok) {
        toast.success(isUr ? `مبارک ہو! 7 دن کا فری ٹرائل فعال ہو گیا!` : `7-Day Free Trial started for ${currentEdition.titleEn}!`);
        localStorage.setItem('shopigo_active_pack', selectedPack);
        setTimeout(() => navigate('/login'), 800);
      }
    } catch (err) {
      if (err.message === 'NETWORK_ERROR') {
        // Offline trial fallback for other packs
        const now = new Date();
        const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
        localStorage.setItem('shopigo_offline_trial', JSON.stringify({
          pack: selectedPack,
          startedAt: now.toISOString().split('T')[0],
          expiresAt: expiresAt.toISOString().split('T')[0],
          isActive: true
        }));
        localStorage.setItem('shopigo_active_pack', selectedPack);
        toast.success(isUr ? `مبارک ہو! آف لائن 7 دن کا فری ٹرائل فعال ہو گیا!` : `7-Day Free Trial started for ${currentEdition.titleEn}!`);
        setTimeout(() => navigate('/login'), 800);
      } else {
        toast.error(err.message || 'Trial shuru nahi ho saka — dobara koshish karein.');
      }
    } finally {
      setStartingTrial(false);
    }
  };

  const handleActivateLicense = async () => {
    // MBA2 keys are case-sensitive (base64url); legacy MBA- keys are hex.
    const trimmed = licenseKey.trim();
    const rawKey = trimmed.startsWith('MBA2.') ? trimmed : trimmed.toUpperCase();
    if (!rawKey) {
      toast.error(isUr ? 'براہِ کرم لائسنس کی درج کریں' : 'Please enter license key');
      return;
    }
    setActivating(true);

    try {
      // Activation is decided by the server (Ed25519 verification). The
      // client stores only the server-confirmed result for offline use.
      const res = await api('/api/license/activate', { method: 'POST', body: { key: rawKey, device_id: deviceId } });
      if (res && res.ok) {
        const pack = res.pack || selectedPack;
        localStorage.setItem('shopigo_active_pack', pack);
        localStorage.setItem('shopigo_offline_license', JSON.stringify({
          licenseKey: rawKey,
          pack,
          hwid: cleanHwid,
          expiryDate: res.expires_at || 'lifetime',
          isActivated: true,
          activatedAt: new Date().toISOString(),
        }));
        if (pack === 'pharmacy') {
          localStorage.setItem('pharmigo_offline_license', JSON.stringify({
            licenseKey: rawKey,
            machineFingerprint: `PHARM-HWID-${cleanHwid}`,
            issuedTo: 'Main Pharmacy Store',
            issuedAt: new Date().toISOString().split('T')[0],
            expiryDate: res.expires_at || 'lifetime',
            isActivated: true,
            isRevoked: false,
            highestMonotonicTimestamp: Date.now(),
            clockTampered: false,
          }));
          toast.success(isUr ? '🎉 مبارک ہو! فارمیگو لائسنس کامیابی سے ایکٹیویٹ ہو گیا!' : '🎉 Pharmigo License Activated Successfully!');
          setTimeout(() => {
            window.location.href = `${window.location.protocol}//${window.location.hostname}:5174`;
          }, 1000);
          return;
        }
        toast.success(isUr ? `🎉 لائسنس کامیابی سے ایکٹیویٹ ہو گیا!` : `🎉 License activated for ${String(pack).toUpperCase()}!`);
        setTimeout(() => navigate('/login'), 1000);
      }
    } catch (err) {
      if (err.message === 'NETWORK_ERROR') {
        toast.error(isUr
          ? 'بیک اینڈ سرور آف لائن ہے۔ لائسنس ایکٹیویشن کے لیے سرور چلانا ضروری ہے (START_BACKEND_SERVER.bat)۔'
          : 'Backend server is offline. License activation needs the server running (START_BACKEND_SERVER.bat).');
      } else {
        toast.error(err.message || 'License activate nahi ho saka — key dobara check karke dalen.');
      }
    } finally {
      setActivating(false);
    }
  };

  const copyHwid = () => {
    navigator.clipboard.writeText(fullHwidDisplay);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const openWhatsApp = () => {
    const txt = encodeURIComponent(
      'السلام علیکم! MBA سافٹ ویئر، مجھے درج ذیل سافٹ ویئر کا لائسنس کی درکار ہے:\n\n' +
      'Product: ' + currentEdition.titleEn + ' (' + currentEdition.code + ')\n' +
      'Machine HWID: ' + fullHwidDisplay + '\n\n' +
      'براہِ کرم میری آفیشل لائسنس کی جاری فرمائیں۔ شکریہ!'
    );
    window.open('https://wa.me/923037700067?text=' + txt, '_blank');
  };

  return (
    <div className="editions-root preserve-dark min-h-dvh w-full relative overflow-x-hidden bg-gradient-to-br from-[#0c1e3f] via-[#132c57] to-[#0a1833]">
      {/* ── HEADER ─────────────────────────────────────────────────── */}
      <header className="sticky top-0 z-30 bg-[#061533]/95 backdrop-blur-md border-b border-blue-200/15 px-3 sm:px-8 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 flex items-center justify-center text-lg sm:text-xl font-black text-white shadow-lg shadow-emerald-500/25 shrink-0">
            ✚
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-extrabold text-sm sm:text-lg tracking-wide text-white truncate">Shopigo ERP Catalog</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 font-bold whitespace-nowrap">v2026 PRO</span>
            </div>
            <p className={'hidden sm:block text-[11px] text-blue-200/80 font-medium ' + fc}>
              {isUr ? '4 مرکزی سافٹ ویئر سسٹمز (Desktop + Web + SaaS)' : '4 Master Specialized Enterprise Editions'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setTheme(themeDark ? 'light' : 'awais')}
            className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
            aria-label={themeDark ? 'Light mode' : 'Dark mode'}
          >
            <span aria-hidden>{themeDark ? '☀️' : '🌙'}</span>
            <span className="hidden sm:inline">{themeDark ? (isUr ? 'روشن' : 'Light') : (isUr ? 'تاریک' : 'Dark')}</span>
          </button>
          <button
            onClick={cycleLang}
            className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 hover:text-white text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer whitespace-nowrap"
            title="Language: English / Roman Urdu / اردو"
          >
            🌐 <span>{lang === 'en' ? 'English' : lang === 'ur-roman' ? 'Roman Urdu' : 'اردو'}</span>
          </button>
          <Link
            to={isAuthed ? '/' : '/login'}
            className="px-3 sm:px-4 py-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-xs transition-all shadow-md shadow-emerald-500/20 whitespace-nowrap"
          >
            {isAuthed
              ? (isUr ? '← ڈیش بورڈ' : '← Dashboard')
              : (isUr ? 'لاگ اِن کریں ←' : 'Go to Login →')}
          </Link>
        </div>
      </header>

      {/* ── MAIN ───────────────────────────────────────────────────── */}
      <main className="relative z-10 max-w-7xl w-full mx-auto p-4 sm:p-8 space-y-8 pb-24">

        {/* Hero */}
        <div className="text-center space-y-3 max-w-3xl mx-auto pt-4">
          <div className="inline-flex items-center gap-1.5 px-4 py-1 rounded-full bg-white/10 border border-blue-200/30 text-[11px] font-extrabold tracking-widest text-blue-200">
            <span>✦</span><span>MBA SOFTWARE HUB — SMART ERP PLATFORM</span><span>✦</span>
          </div>
          <h1 className={'text-2xl sm:text-4xl font-black tracking-tight text-white ' + (isUr ? 'font-urdu leading-[2.2]' : 'leading-tight')}>
            {isUr ? 'اپنے کاروبار کے لیے 4 ماسٹر سافٹ ویئر سسٹمز میں سے منتخب کریں' : 'Select From Our 4 Master Software Editions'}
          </h1>
          <p className={'text-sm text-blue-200/80 ' + (isUr ? 'font-urdu leading-loose' : '')}>
            {isUr
              ? 'فارمیگو کلاؤڈ، اسکول و یونیورسٹی، ہوٹل و ریسٹورنٹ، اور شوپیگو ریٹیل۔ ہر سافٹ ویئر کے لیے ڈیسک ٹاپ ایپ، ویب پورٹل اور SaaS کلاؤڈ دستیاب ہے۔'
              : 'Pharmigo Cloud, School & University, Hospitality Suite, and Shopigo Commercial RMS. Complete with Desktop App, Cloud Web and SaaS for every edition.'}
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <Link
              to={isAuthed ? '/' : '/login'}
              className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950 font-black text-sm transition-all shadow-xl shadow-emerald-500/25 flex items-center gap-2 whitespace-nowrap"
            >
              <span>🚀</span>
              <span>{isAuthed
                ? (isUr ? 'واپس ڈیش بورڈ پر جائیں' : 'Return to ERP Dashboard')
                : (isUr ? 'براہِ راست سافٹ ویئر / پی او ایس میں داخل ہوں' : 'Launch Master ERP & POS (Login)')}</span>
            </Link>
          </div>
        </div>

        {/* ── 4 MASTER EDITIONS GRID ──────────────────────────────── */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {EDITIONS.map((ed) => {
            const isSelected = selectedPack === ed.id;
            const a = getAccentClasses(ed.accent);
            return (
              <div
                key={ed.id}
                onClick={() => setSelectedPack(ed.id)}
                className={
                  'cursor-pointer rounded-3xl p-5 transition-all duration-200 border relative flex flex-col justify-between space-y-4 backdrop-blur-sm ' +
                  (isSelected
                    ? a.border + ' bg-slate-800/95 shadow-2xl ring-2 ' + a.ring + ' scale-[1.02]'
                    : 'border-slate-700/50 bg-slate-900/50 hover:border-slate-500/60 hover:bg-slate-800/60')
                }
              >
                {isSelected && (
                  <span className="absolute -top-3 right-4 bg-gradient-to-r from-emerald-500 to-teal-400 text-slate-950 font-black text-[10px] px-3 py-0.5 rounded-full uppercase tracking-wider shadow-md">
                    {isUr ? 'منتخب' : 'Selected'}
                  </span>
                )}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="text-3xl">{ed.icon}</span>
                    <span className={'font-mono text-[11px] font-bold px-2 py-0.5 rounded-md ' + a.badge}>{ed.code}</span>
                  </div>
                  <div className="mb-2">
                    <span className="text-[10px] uppercase font-mono font-bold tracking-wider text-emerald-400 bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
                      {ed.platform}
                    </span>
                  </div>
                  <h3 className={'font-black text-sm sm:text-base text-white leading-snug mt-1 ' + fc}>{isUr ? ed.titleUr : ed.titleEn}</h3>
                  <p className={'text-xs text-slate-300 mt-2 leading-relaxed ' + fc}>{isUr ? ed.descUr : ed.descEn}</p>
                </div>
                <div className="pt-3 border-t border-white/10">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[10px] text-slate-400 uppercase font-bold">{isUr ? 'تاحیات آف لائن' : 'Lifetime Offline'}</span>
                    <span className="font-black text-sm text-emerald-400 font-mono">{ed.priceLifetime}</span>
                  </div>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-[10px] text-slate-400 uppercase">{isUr ? 'ماہانہ کلاؤڈ' : 'Monthly Cloud'}</span>
                    <span className="text-xs text-slate-200 font-mono font-bold">{ed.priceSaas}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* ── SELECTED EDITION DETAIL PANEL ────────────────────────── */}
        <div className="rounded-3xl border border-slate-700/60 bg-[#061533]/80 backdrop-blur-xl p-6 sm:p-8 shadow-2xl space-y-8">

          {/* Edition header */}
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 border-b border-white/10 pb-6">
            <div className="flex items-start gap-4">
              <div className={'w-16 h-16 rounded-2xl border flex items-center justify-center text-4xl shadow-lg shrink-0 bg-slate-800/80 ' + acc.border}>
                {currentEdition.icon}
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className={'text-xl sm:text-2xl font-black text-white ' + fc}>
                    {isUr ? currentEdition.titleUr : currentEdition.titleEn}
                  </h2>
                  <span className={'font-mono text-xs font-bold px-2.5 py-1 rounded-lg ' + acc.badge}>
                    PACK: {currentEdition.code}
                  </span>
                </div>
                <p className={'text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl ' + fc}>
                  {isUr ? currentEdition.descUr : currentEdition.descEn}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-6 bg-white/5 p-4 rounded-2xl border border-white/10 self-start lg:self-auto shrink-0">
              <div>
                <span className="block text-[10px] uppercase font-bold text-slate-400">{isUr ? 'آف لائن تاحیات' : 'Offline Lifetime'}</span>
                <span className="font-black text-lg text-emerald-400 font-mono">{currentEdition.priceLifetime}</span>
              </div>
              <div className="h-8 w-px bg-white/10" />
              <div>
                <span className="block text-[10px] uppercase font-bold text-slate-400">{isUr ? 'ماہانہ کلاؤڈ' : 'Monthly Cloud'}</span>
                <span className="font-black text-lg text-slate-200 font-mono">{currentEdition.priceSaas}</span>
              </div>
            </div>
          </div>

          {/* Features */}
          <div>
            <h4 className={'text-xs font-extrabold text-slate-300 uppercase tracking-widest mb-4 ' + fc}>
              {isUr ? 'نمایاں اور خصوصی خصوصیات (Key Highlights):' : 'Specialized Features Included:'}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {(isUr ? currentEdition.features : (currentEdition.featuresEn || currentEdition.features)).map((feat, idx) => (
                <div key={idx} className="p-3 rounded-xl bg-white/5 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-2.5">
                  <span className={'w-5 h-5 rounded-full flex items-center justify-center shrink-0 text-[10px] font-black text-slate-950 ' + acc.dot}>✓</span>
                  <span className={fc}>{feat}</span>
                </div>
              ))}
            </div>
          </div>

          {/* ── TWO ACTION PATHS ──────────────────────────────────── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-white/10">

            {/* OPTION 1: 1-Month (30-Day) SaaS / Free Trial */}
            <div className="rounded-2xl p-6 bg-gradient-to-br from-emerald-950/40 to-teal-950/20 border border-emerald-500/30 space-y-4 flex flex-col justify-between">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">{isUr ? 'آپشن 1 · 1 ماہ ویب ٹرائل (فی IP ایک)' : 'Option 1 · 1-Month Web Trial (1/IP)'}</span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-[10px] font-bold">
                    {isUr ? '1 ماہ مفت آزمائش' : 'Free 30 Days · Then $5/mo'}
                  </span>
                </div>
                <h3 className={'text-lg font-black text-white ' + fc}>
                  {isUr ? '1 ماہ (30 دن) کا مفت ٹرائل شروع کریں' : 'Start 1-Month (30-Day) Free Trial'}
                </h3>
                <p className={'text-xs text-slate-300 leading-relaxed ' + fc}>
                  {isUr
                    ? 'بغیر کسی کارڈ یا پیمنٹ کے 30 دن تک تمام فیچرز چلا کر تسلی کریں (ہر IP پر ایک بار)۔ بعد ازاں صرف $5/ماہ یا $120 تاحیات لائسنس!'
                    : 'Experience all unlocked features for 30 days with zero upfront payment (strictly once per IP). Upgrade anytime for $5/mo or $120 Lifetime.'}
                </p>
              </div>
              <div className="pt-2">
                {!trialResult ? (
                  <form onSubmit={handleSaasTrialSignup} className="space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input required minLength={2} value={trialForm.ownerName} onChange={(e) => setTrialForm({ ...trialForm, ownerName: e.target.value })} placeholder={isUr ? 'آپ کا نام' : 'Your name'} className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/70 border border-slate-700 focus:border-emerald-500 text-white placeholder:text-slate-500 text-xs font-semibold outline-none" />
                      <input required minLength={2} value={trialForm.shopName} onChange={(e) => setTrialForm({ ...trialForm, shopName: e.target.value })} placeholder={isUr ? 'کاروبار / اسکول کا نام' : 'Business / school name'} className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/70 border border-slate-700 focus:border-emerald-500 text-white placeholder:text-slate-500 text-xs font-semibold outline-none" />
                      <input required minLength={6} value={trialForm.phone} onChange={(e) => setTrialForm({ ...trialForm, phone: e.target.value })} placeholder={isUr ? 'واٹس ایپ نمبر' : 'WhatsApp / mobile number'} dir="ltr" className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/70 border border-slate-700 focus:border-emerald-500 text-white placeholder:text-slate-500 text-xs font-semibold outline-none" />
                      <input value={trialForm.city} onChange={(e) => setTrialForm({ ...trialForm, city: e.target.value })} placeholder={isUr ? 'شہر' : 'City'} className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/70 border border-slate-700 focus:border-emerald-500 text-white placeholder:text-slate-500 text-xs font-semibold outline-none" />
                    </div>
                    <input required type="password" minLength={8} value={trialForm.password} onChange={(e) => setTrialForm({ ...trialForm, password: e.target.value })} placeholder={isUr ? 'ایڈمن پاس ورڈ (کم از کم 8 حروف)' : 'Admin password (min 8 characters)'} className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950/70 border border-slate-700 focus:border-emerald-500 text-white placeholder:text-slate-500 text-xs font-semibold outline-none" />
                    <button
                      type="submit"
                      disabled={startingTrial}
                      className="w-full py-3.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 disabled:opacity-60 text-slate-950 font-black text-sm tracking-wider uppercase shadow-xl shadow-emerald-500/25 transition-all hover:scale-[1.01] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      🚀 {startingTrial ? 'Creating...' : (isUr ? 'میرا 30 دن کا مفت ٹرائل پورٹل بنائیں' : 'Create My 30-Day Free Trial Portal')}
                    </button>
                  </form>
                ) : (
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/40 space-y-2 text-xs">
                    <p className="font-black text-emerald-300">{trialResult.portalReady ? (isUr ? '🎉 پورٹل تیار ہے!' : '🎉 Your portal is ready!') : (isUr ? 'درخواست موصول ہو گئی' : 'Request received')}</p>
                    <p className="text-slate-300 leading-relaxed">{trialResult.message}</p>
                    {trialResult.recoveryKey && !trialKeySaved ? (
                      <RecoveryKeyGate
                        recoveryKey={trialResult.recoveryKey}
                        heading="Aap ki Recovery Key"
                        proceedLabel="Portal Link Dekhayein"
                        onProceed={() => setTrialKeySaved(true)}
                      />
                    ) : (
                      trialResult.demoUrl && (
                        <a href={trialResult.demoUrl} target="_blank" rel="noopener noreferrer" className="block font-mono font-bold text-emerald-300 hover:underline break-all" dir="ltr">{trialResult.demoUrl}</a>
                      )
                    )}
                    {trialResult.licenseKey && (
                      <p className="font-mono text-[11px] text-amber-300 break-all">License Key: {trialResult.licenseKey}</p>
                    )}
                    {trialResult.expiresAt && <p className="text-slate-400">Trial valid till: {trialResult.expiresAt}</p>}
                  </div>
                )}
                <button
                  type="button"
                  onClick={handleStartTrial}
                  disabled={startingTrial}
                  className="w-full mt-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-bold text-xs transition-all cursor-pointer disabled:opacity-60"
                >
                  {isUr ? 'آف لائن انسٹالر کا 7 دن کا ٹرائل (اس کمپیوٹر پر)' : 'Offline installer 7-day trial (this computer only)'}
                </button>
                <p className="text-[10px] text-slate-500 text-center mt-2 font-mono">
                  Device HWID: <span className="text-slate-400">{fullHwidDisplay}</span>
                </p>
              </div>
            </div>

            {/* OPTION 2: Permanent Lifetime License */}
            <div className="rounded-2xl p-6 bg-gradient-to-br from-indigo-950/50 to-slate-900/60 border border-indigo-500/30 space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-widest text-indigo-300">{isUr ? 'آپشن 2 · تاحیات لائسنس' : 'Option 2 · Lifetime License'}</span>
                <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 text-[10px] font-bold">
                  {isUr ? 'مستقل لائسنس' : 'Lifetime Offline'}
                </span>
              </div>
              <div>
                <h3 className={'text-lg font-black text-white ' + fc}>
                  {isUr ? 'مستقل آفیشل لائسنس ایکٹیویٹ کریں' : 'Activate Permanent License'}
                </h3>
                <p className={'text-xs text-slate-300 mt-1 ' + fc}>
                  {isUr
                    ? 'اپنا ہارڈویئر ID کاپی کر کے ہمیں واٹس ایپ بھیجیں اور حاصل شدہ کی (License Key) درج کریں۔'
                    : 'Send your HWID to MBA Software via WhatsApp to receive your official cryptographic key.'}
                </p>
              </div>

              {/* HWID display */}
              <div className="p-3 rounded-xl bg-slate-950/70 border border-indigo-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="block text-[10px] text-indigo-300 uppercase font-bold tracking-wider">{isUr ? 'کمپیوٹر HWID:' : 'PC/Machine HWID:'}</span>
                  <span className="font-mono font-black text-sm text-indigo-200 select-all tracking-wider">{fullHwidDisplay}</span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={copyHwid}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 hover:text-white text-xs font-bold transition flex items-center gap-1 cursor-pointer"
                  >
                    {copied ? '✓ Copied!' : '📋 Copy'}
                  </button>
                  <button
                    type="button"
                    onClick={openWhatsApp}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-sm flex items-center gap-1 cursor-pointer"
                  >
                    💬 WhatsApp
                  </button>
                </div>
              </div>

              {/* Key input & activate */}
              <div className="space-y-2">
                <input
                  type="text"
                  value={licenseKey}
                  onChange={(e) => setLicenseKey(e.target.value.toUpperCase())}
                  placeholder="MBA2-XXXX-XXXX-XXXX-XXXX"
                  dir="ltr"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 text-white font-mono text-xs text-center tracking-widest outline-none transition"
                />
                <button
                  onClick={handleActivateLicense}
                  disabled={activating || !licenseKey.trim()}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 disabled:from-slate-700 disabled:to-slate-700 disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed text-white font-black text-sm shadow-lg shadow-indigo-500/25 transition-all cursor-pointer"
                >
                  ⚡ {activating ? 'Verifying...' : (isUr ? 'مستقل لائسنس ایکٹیویٹ کریں' : 'Activate License & Lock Edition')}
                </button>
              </div>
            </div>

          </div>
        </div>

        {/* ── FOOTER ───────────────────────────────────────────────── */}
        <div className="text-center text-xs text-slate-500 space-y-1.5 py-4 border-t border-white/5">
          <div className="flex items-center justify-center gap-2">
            <span className="font-extrabold text-slate-300 flex items-center gap-1">
              <span className="text-emerald-400">⚡</span>
              <span>MBA Software Hub</span>
            </span>
            <span className="text-slate-700">•</span>
            <a href="https://mbasofthub.com" target="_blank" rel="noopener noreferrer" className="text-emerald-400 hover:text-emerald-300 font-bold font-mono underline underline-offset-4 cursor-pointer">
              www.mbasofthub.com
            </a>
          </div>
          <div className="flex items-center justify-center flex-wrap gap-3 text-[10px]" dir="ltr">
            <span>🛡️ 100% Data Guarantee</span>
            <span className="text-slate-700">•</span>
            <span className="inline-flex items-center gap-1.5">📱 WhatsApp:<a href="https://wa.me/923037700067" target="_blank" rel="noopener noreferrer" className="text-emerald-400 font-mono font-bold hover:underline">+92 303 7700067</a></span>
            <span className="text-slate-700">•</span>
            <span>✉️ <a href="mailto:support@mbasofthub.com" className="text-cyan-400 hover:underline">support@mbasofthub.com</a></span>
          </div>
        </div>

        {/* Global Corner AI Assistant */}
        <AIAssistantWidget />
      </main>
    </div>
  );
}
