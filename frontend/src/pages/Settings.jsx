/* NAV: path=/settings labelKey=set.title roles=admin,manager packs=all */
/* I18N: {
  "en": {
    "cfg.tab.business": "Business",
    "cfg.tab.receipt": "Receipt",
    "cfg.tab.taxfbr": "Tax & FBR",
    "cfg.tab.users": "Users",
    "cfg.tab.subscription": "Subscription",
    "cfg.tab.backup": "Backup",
    "cfg.tab.pack": "Pack",
    "cfg.address": "Address",
    "cfg.phone": "Phone",
    "cfg.receiptHeader": "Receipt header",
    "cfg.receiptHeaderPh": "e.g. Thank you for shopping with us",
    "cfg.receiptFooter": "Receipt footer",
    "cfg.receiptFooterPh": "e.g. No exchange without receipt",
    "cfg.showLogo": "Show logo on receipt",
    "cfg.paperSize": "Paper size",
    "cfg.paper80": "80mm (thermal)",
    "cfg.paperA4": "A4",
    "cfg.fbrQr": "Print FBR QR on receipt",
    "cfg.posId": "FBR POS ID",
    "cfg.payloadType": "FBR payload type",
    "cfg.payloadSandbox": "Sandbox (testing)",
    "cfg.payloadLive": "Live (production)",
    "cfg.save": "Save settings",
    "cfg.saved": "Settings saved",
    "cfg.usersTitle": "Users",
    "cfg.addUser": "Add user",
    "cfg.editUser": "Edit user",
    "cfg.username": "Username",
    "cfg.password": "Password",
    "cfg.newPassword": "New password (leave blank to keep)",
    "cfg.role": "Role",
    "cfg.role.admin": "Admin",
    "cfg.role.manager": "Manager",
    "cfg.role.cashier": "Cashier",
    "cfg.role.order_booker": "Order Booker (DSR / Sale Booker)",
    "cfg.role.distributor": "Distributor / Delivery Driver",
    "cfg.assignedRoute": "Assigned Market Route",
    "cfg.vehicleType": "Vehicle Type",
    "cfg.vehicleNo": "Vehicle Plate No (Suzuki/Car/Van)",
    "cfg.pin": "Counter PIN (optional)",
    "cfg.pinSetHint": "PIN is set — type a new PIN to change it, or leave blank to keep it",
    "cfg.active": "Active",
    "cfg.inactive": "Inactive",
    "cfg.userSaved": "User saved",
    "cfg.deactivated": "User deactivated",
    "cfg.deactivateTitle": "Deactivate user?",
    "cfg.deactivateMsg": "This user will no longer be able to log in. Their data stays safe.",
    "cfg.deactivate": "Deactivate",
    "cfg.adminOnly": "Only an admin can manage users.",
    "cfg.myPassword": "My password",
    "cfg.plan": "Plan",
    "cfg.status": "Status",
    "cfg.activeSub": "Active",
    "cfg.expiredSub": "Expired",
    "cfg.expiry": "Expiry date",
    "cfg.renew": "Renew subscription",
    "cfg.renewed": "Subscription renewed",
    "cfg.renewMonths": "Renewal period",
    "cfg.months": "months",
    "cfg.paymentRef": "Payment reference (optional)",
    "cfg.invoiceNote": "Invoice history is available from your Shopigo billing portal. Contact support if you need a receipt re-sent.",
    "cfg.exportBackup": "Export backup (JSON)",
    "cfg.exporting": "Preparing…",
    "cfg.exported": "Backup downloaded",
    "cfg.autoBackup": "Automatic daily backup",
    "cfg.autoBackupD": "Shopigo keeps a daily copy of your data automatically.",
    "cfg.restore": "Restore from file",
    "cfg.restoreTitle": "Restore backup?",
    "cfg.restoreMsg": "Restoring replaces ALL current data with the backup file. This cannot be undone. Please contact Shopigo support to complete a restore safely.",
    "cfg.restoreInfo": "Restore requests are handled by Shopigo support — your file has been noted. Nothing was changed.",
    "cfg.chooseFile": "Choose backup file",
    "cfg.packTitle": "Business pack",
    "cfg.packSub": "Switching packs changes which modules appear in your sidebar.",
    "cfg.changePack": "Change pack",
    "cfg.packWarnTitle": "Change business pack?",
    "cfg.packWarnMsg": "Modules will appear or disappear in the sidebar. Your sales, stock and user data are NOT affected.",
    "cfg.packChanged": "Business pack updated",
    "cfg.pack.all": "All Shopigo Commercial Modules",
    "cfg.pack.retail": "Retail",
    "cfg.pack.grocery": "Grocery",
    "cfg.pack.services": "Services",
    "cfg.pack.allD": "Retail + Grocery + Atta Chakki + Garments + Cosmetics + Hardware + Distribution (All Commercial Modules)",
    "cfg.pack.retailD": "Billing + stock",
    "cfg.pack.groceryD": "Adds expiry & batch tracking",
    "cfg.pack.chakki": "Atta Chakki & Flour Mill",
    "cfg.pack.chakkiD": "Wheat procurement, grinding (peesai/katai), milling runs & 5-50kg bagging",
    "cfg.pack.garments": "Garments & Cloth POS",
    "cfg.pack.garmentsD": "Candela-style size/color matrix, barcode stickers & cloth cutting",
    "cfg.pack.distribution": "FMCG Distribution & Wholesale",
    "cfg.pack.distributionD": "Order Booker DSR, route vans, delivery challans & market khata",
    "cfg.pack.hardware": "Hardware & Sanitary Store",
    "cfg.pack.hardwareD": "Multi-unit sales, contractor credit khata & quotations",
    "cfg.pack.cosmetics": "Cosmetics & Beauty Store",
    "cfg.pack.cosmeticsD": "Makeup shades, skincare, perfumes & expiry tracking",
    "cfg.pack.servicesD": "Adds appointments & commission"
  },
  "ur": {
    "cfg.tab.business": "کاروبار",
    "cfg.tab.receipt": "رسید",
    "cfg.tab.taxfbr": "ٹیکس اور ایف بی آر",
    "cfg.tab.users": "صارفین",
    "cfg.tab.subscription": "سبسکرپشن",
    "cfg.tab.backup": "بیک اپ",
    "cfg.tab.pack": "پیک",
    "cfg.address": "پتہ",
    "cfg.phone": "فون",
    "cfg.receiptHeader": "رسید کا ہیڈر",
    "cfg.receiptHeaderPh": "مثلاً ہم سے خریداری کا شکریہ",
    "cfg.receiptFooter": "رسید کا فوٹر",
    "cfg.receiptFooterPh": "مثلاً رسید کے بغیر تبدیلی نہیں",
    "cfg.showLogo": "رسید پر لوگو دکھائیں",
    "cfg.paperSize": "کاغذ کا سائز",
    "cfg.paper80": "80 ملی میٹر (تھرمل)",
    "cfg.paperA4": "A4",
    "cfg.fbrQr": "رسید پر ایف بی آر کیو آر پرنٹ کریں",
    "cfg.posId": "ایف بی آر پی او ایس آئی ڈی",
    "cfg.payloadType": "ایف بی آر پے لوڈ قسم",
    "cfg.payloadSandbox": "سینڈ باکس (آزمائش)",
    "cfg.payloadLive": "لائیو (پروڈکشن)",
    "cfg.save": "ترتیبات محفوظ کریں",
    "cfg.saved": "ترتیبات محفوظ ہو گئیں",
    "cfg.usersTitle": "صارفین",
    "cfg.addUser": "صارف شامل کریں",
    "cfg.editUser": "صارف میں ترمیم",
    "cfg.username": "صارف نام",
    "cfg.password": "پاس ورڈ",
    "cfg.newPassword": "نیا پاس ورڈ (نہ بدلنے کے لیے خالی چھوڑیں)",
    "cfg.role": "کردار",
    "cfg.role.admin": "ایڈمن",
    "cfg.role.manager": "مینیجر",
    "cfg.role.cashier": "کیشیئر",
    "cfg.role.order_booker": "آرڈر برکر (سیل برکر)",
    "cfg.role.distributor": "ڈسٹری بیوٹر / ڈرائیور",
    "cfg.assignedRoute": "مقررہ مارکیٹ روٹ",
    "cfg.vehicleType": "گاڑی کی قسم",
    "cfg.vehicleNo": "گاڑی نمبر (سوزوکی / کار / لوڈر)",
    "cfg.pin": "کاؤنٹر پن (اختیاری)",
    "cfg.pinSetHint": "PIN set hai — badalne ke liye naya PIN likhein, warna khali chhor dein",
    "cfg.active": "فعال",
    "cfg.inactive": "غیر فعال",
    "cfg.userSaved": "صارف محفوظ ہو گیا",
    "cfg.deactivated": "صارف غیر فعال کر دیا گیا",
    "cfg.deactivateTitle": "کیا صارف غیر فعال کریں؟",
    "cfg.deactivateMsg": "یہ صارف اب لاگ اِن نہیں کر سکے گا۔ ان کا ڈیٹا محفوظ رہے گا۔",
    "cfg.deactivate": "غیر فعال کریں",
    "cfg.adminOnly": "صرف ایڈمن صارفین کا انتظام کر سکتا ہے۔",
    "cfg.myPassword": "میرا پاس ورڈ",
    "cfg.plan": "پلان",
    "cfg.status": "حیثیت",
    "cfg.activeSub": "فعال",
    "cfg.expiredSub": "ختم شدہ",
    "cfg.expiry": "ختم ہونے کی تاریخ",
    "cfg.renew": "سبسکرپشن تجدید کریں",
    "cfg.renewed": "سبسکرپشن تجدید ہو گئی",
    "cfg.renewMonths": "تجدید کی مدت",
    "cfg.months": "ماہ",
    "cfg.paymentRef": "ادائیگی کا حوالہ (اختیاری)",
    "cfg.invoiceNote": "انوائس کی تفصیل آپ کے شوپیگو بلنگ پورٹل سے دستیاب ہے۔ رسید دوبارہ چاہیے تو سپورٹ سے رابطہ کریں۔",
    "cfg.exportBackup": "بیک اپ ڈاؤن لوڈ کریں (JSON)",
    "cfg.exporting": "تیار ہو رہا ہے…",
    "cfg.exported": "بیک اپ ڈاؤن لوڈ ہو گیا",
    "cfg.autoBackup": "خودکار روزانہ بیک اپ",
    "cfg.autoBackupD": "شوپیگو آپ کے ڈیٹا کی روزانہ کاپی خودکار رکھتا ہے۔",
    "cfg.restore": "فائل سے بحال کریں",
    "cfg.restoreTitle": "کیا بیک اپ بحال کریں؟",
    "cfg.restoreMsg": "بحالی سے موجودہ تمام ڈیٹا بیک اپ فائل سے بدل جائے گا۔ یہ واپس نہیں ہو سکتا۔ بحالی محفوظ طریقے سے مکمل کرنے کے لیے شوپیگو سپورٹ سے رابطہ کریں۔",
    "cfg.restoreInfo": "بحالی کی درخواستیں شوپیگو سپورٹ دیکھتی ہے — آپ کی فائل نوٹ کر لی گئی ہے۔ کچھ تبدیل نہیں ہوا۔",
    "cfg.chooseFile": "بیک اپ فائل منتخب کریں",
    "cfg.packTitle": "بزنس پیک",
    "cfg.packSub": "پیک بدلنے سے سائیڈبار میں ماڈیولز ظاہر ہوں گے یا چھپیں گے۔",
    "cfg.changePack": "پیک تبدیل کریں",
    "cfg.packWarnTitle": "کیا بزنس پیک تبدیل کریں؟",
    "cfg.packWarnMsg": "سائیڈبار میں ماڈیولز ظاہر ہوں گے یا چھپیں گے۔ آپ کی فروخت، اسٹاک اور صارفین کا ڈیٹا متاثر نہیں ہوگا۔",
    "cfg.packChanged": "بزنس پیک اپ ڈیٹ ہو گیا",
    "cfg.pack.retail": "ریٹیل",
    "cfg.pack.grocery": "گروسری",
    "cfg.pack.services": "سروسز",
    "cfg.pack.retailD": "بلنگ + اسٹاک",
    "cfg.pack.groceryD": "ایکسپائری اور بیچ ٹریکنگ شامل",
    "cfg.pack.chakki": "آٹا چکی و غلہ منڈی",
    "cfg.pack.chakkiD": "گندم اسٹاک، پسائی کٹوتی/نقد کاؤنٹر، ملنگ رن کھات نقصان و تھیلا پیکنگ",
    "cfg.pack.garments": "کپڑے و جوتے (کینڈیلا میٹرکس)",
    "cfg.pack.garmentsD": "سائز و کلر میٹرکس، تھرمل بارکوڈ اسٹیکرز اور میٹر/گز کٹنگ بلنگ",
    "cfg.pack.distribution": "ایف ایم سی جی ڈسٹری بیوشن و ہول سیل",
    "cfg.pack.distributionD": "فیلڈ آرڈر بوکر، روٹ وین ڈلیوری چالان اور دکاندار کھاتہ",
    "cfg.pack.hardware": "ہارڈویئر و سینیٹری اسٹور",
    "cfg.pack.hardwareD": "ملٹی یونٹ پیمائش، ٹھیکیدار ادھار کھاتہ اور کوٹیشن",
    "cfg.pack.cosmetics": "کاسمیٹکس و بیوٹی اسٹور",
    "cfg.pack.cosmeticsD": "میک اپ شیڈز، سکن کیئر، پرفیومز اور ایکسپائری ٹریکنگ",
    "cfg.pack.all": "مکمل جنرل ریٹیل و سپر اسٹور",
    "cfg.pack.allD": "گروسری، گارمنٹس، ہارڈویئر، چکی اور کاسمیٹکس سب شامل",
    "cfg.pack.servicesD": "اپائنٹمنٹس اور کمیشن شامل"
  }
} */
import { useEffect, useRef, useState } from 'react';
import { api, settingsApi, authApi, billingApi, fmtDate, assetUrl } from '../api';
import { useLang } from '../lang';
import { useTheme } from '../theme';
import { useToast } from '../toast';
import { useAuth } from '../auth';
import {
  Button, Input, Field, Select, Modal, ConfirmModal, Skeleton,
  EmptyState, Badge, AlertInline, ImageUpload, cx,
} from '../components/ui';
import { LicenseCard } from './License';
import { shopigoSaasService } from '../services/saasSubscriptionService';
import { RecoveryKeyGateOverlay, RecoveryKeySettingsCard } from '../components/RecoveryKeyGate';
import { IconPlus, IconGear, IconUser } from '../components/icons';
import { autoBackupService } from '../services/autoBackupService';
import CashMemoInvoice, { CASHMEMO_PRESETS } from '../components/CashMemoInvoice';
import Receipt from '../components/Receipt';
import { submitRenewRequest, subscriptionCardState, hasBillingFields, RENEW_MONTH_OPTIONS } from '../utils/subscriptionRenew.js';
import { normalizeShopigoPack } from '../utils/packFilter';
import { PACK_REGISTRY } from '../utils/packs.js';
import { seedPackCategories } from '../offline/cloudFallback';
import { clampLogoScale, scaledLogoDims, LOGO_SCALE_STORAGE_KEY } from '../utils/logo.js';
import {
  normalizeHeaderMode,
  clampBrandNameScale,
  clampHeaderImageScale,
  normalizeHeaderAlign,
  normalizeBrandBold,
  SLIP_HEADER_STORAGE_KEYS,
} from '../utils/slipHeader.js';
import {
  normalizeSidebarBgMode,
  clampSidebarBgVisibility,
  resolveSidebarBg,
  sidebarBgStyleVars,
  SIDEBAR_BG_STORAGE_KEYS,
} from '../utils/sidebarBg.js';

const TABS = [
  { id: 'business', labelKey: 'cfg.tab.business', icon: '🏢', desc: 'Business Model, Store Name & Address' },
  { id: 'ai', labelKey: 'cfg.tab.ai', icon: '🤖', desc: 'Google Gemini AI Copilot & Business Intelligence' },
  { id: 'receipt', labelKey: 'cfg.tab.receipt', icon: '🧾', desc: '80mm Thermal, Wholesale Cash Memo & A4 Layout' },
  { id: 'taxfbr', labelKey: 'cfg.tab.taxfbr', icon: '⚖️', desc: 'FBR Digital POS Integration & GST' },
  { id: 'users', labelKey: 'cfg.tab.users', icon: '👥', desc: 'Cashier Staff, Roles & Counter PINs' },
  { id: 'subscription', labelKey: 'cfg.tab.subscription', icon: '💎', desc: 'SaaS License, Plan Status & Renewal' },
  { id: 'backup', labelKey: 'cfg.tab.backup', icon: '💾', desc: 'Automatic Daily Backup & Snapshots' },
  { id: 'pack', labelKey: 'cfg.tab.pack', icon: '📦', desc: 'Industry Modules Switch & Editions' },
  { id: 'alerts', labelKey: 'cfg.tab.alerts', icon: '🔔', desc: 'WhatsApp & SMS Customer Alerts' },
  { id: 'license', labelKey: 'cfg.tab.license', icon: '🔑', desc: 'Offline HWID Machine Activation' },
  { id: 'cloudsync', labelKey: 'cfg.tab.cloudsync', icon: '☁️', desc: 'PC Installer + Mobile + Link — One Data' },
];

// Pack lists derive from the single registry (utils/packs.js).
const PACKS = PACK_REGISTRY.map((p) => ({
  id: p.id,
  titleKey: `cfg.pack.${p.id}`,
  descKey: `cfg.pack.${p.id}D`,
  titleEn: p.titleEn,
  titleUr: p.titleUr,
  descEn: p.descEn,
  descUr: p.descUr,
}));

export const BUSINESS_MODELS = PACK_REGISTRY.map((p) => ({ ...p, pack: p.id }));

const ROLES = ['admin', 'manager', 'cashier', 'order_booker', 'distributor'];

// Fallback labels so the role dropdown/badge never shows a raw i18n key
// (cfg.role.order_booker) when a translation is missing.
const ROLE_LABELS = {
  admin: { en: 'Admin', ur: 'ایڈمن' },
  manager: { en: 'Manager', ur: 'مینیجر' },
  cashier: { en: 'Cashier', ur: 'کیشیئر' },
  order_booker: { en: 'Order Booker (DSR / Sale Booker)', ur: 'آرڈر برکر (سیل برکر)' },
  distributor: { en: 'Distributor / Delivery Driver', ur: 'ڈسٹری بیوٹر / ڈرائیور' },
};

function roleLabel(t, lang, role) {
  const key = `cfg.role.${role}`;
  const translated = t(key);
  if (translated && translated !== key) return translated;
  return ROLE_LABELS[role]?.[lang === 'ur' ? 'ur' : 'en'] || role;
}

function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative w-12 h-7 rounded-full transition shrink-0',
        checked ? 'bg-accent' : 'bg-gray-300 dark:bg-white/20'
      )}
    >
      <span
        className={cx(
          'absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all',
          checked ? 'start-6' : 'start-1'
        )}
      />
    </button>
  );
}

function SectionTitle({ children, fontCls }) {
  return (
    <h2 className={cx('text-lg font-bold text-[#111418] dark:text-gray-100 mb-4', fontCls)}>
      {children}
    </h2>
  );
}

// ---------- ALERTS TAB (WhatsApp / SMS) ----------
const ALERT_TPL_ORDER = [
  'udhar_reminder',
  'payment_received',
  'low_stock',
  'expiry_alert',
  'receipt_share',
  'dayclose_summary',
];
const ALERT_TPL_VARS = {
  udhar_reminder: '{{shop}} {{name}} {{amount}} {{date}}',
  payment_received: '{{shop}} {{name}} {{amount}} {{balance}}',
  low_stock: '{{shop}} {{name}} {{qty}} {{min}}',
  expiry_alert: '{{shop}} {{count}} {{items}}',
  receipt_share: '{{shop}} {{invoice}} {{date}} {{amount}} {{name}}',
  dayclose_summary: '{{shop}} {{date}} {{expected}} {{counted}} {{difference}}',
};

function CloudSyncTab({ t, toast, fontCls, isAdmin }) {
  const [loading, setLoading] = useState(true);
  const [available, setAvailable] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [status, setStatus] = useState(null);
  const [enabled, setEnabled] = useState(false);
  const [domain, setDomain] = useState('');
  const [licenseKey, setLicenseKey] = useState('');

  const load = async () => {
    try {
      const s = await api('/api/cloud-sync/status');
      setStatus(s);
      setEnabled(Boolean(s.enabled));
      setDomain(s.domain || '');
      setAvailable(true);
    } catch (err) {
      // Web/SaaS mode has no local backend: the fallback answers with an
      // error for this route. Show the installer-only note instead.
      setAvailable(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const save = async () => {
    setSaving(true);
    try {
      const body = { enabled, domain: domain.trim().toLowerCase() };
      if (licenseKey.trim()) body.licenseKey = licenseKey.trim();
      await api('/api/cloud-sync/config', { method: 'PUT', body });
      setLicenseKey('');
      toast.success(t('cfg.cloudsync.saved'));
      await load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const syncNow = async () => {
    setSyncing(true);
    try {
      const out = await api('/api/cloud-sync/run', { method: 'POST', body: {} });
      if (out?.ok) toast.success(t('cfg.cloudsync.synced'));
      else toast.error(out?.error || 'Sync failed');
      await load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSyncing(false);
    }
  };

  if (loading) return <div className="card p-6">…</div>;
  if (!available) {
    return (
      <div className="card p-6 space-y-4">
        <SectionTitle fontCls={fontCls}>{t('cfg.cloudsync.title')}</SectionTitle>
        <p className="text-sm text-muted">{t('cfg.cloudsync.installerOnly')}</p>
      </div>
    );
  }
  return (
    <div className="card p-6 space-y-5">
      <div>
        <SectionTitle fontCls={fontCls}>{t('cfg.cloudsync.title')}</SectionTitle>
        <p className="text-xs text-muted mt-1">{t('cfg.cloudsync.desc')}</p>
      </div>
      <Toggle checked={enabled} onChange={setEnabled} label={t('cfg.cloudsync.enable')} />
      <div className="grid sm:grid-cols-2 gap-4">
        <Field label={t('cfg.cloudsync.domain')}>
          <Input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder={t('cfg.cloudsync.domainPh')} dir="ltr" disabled={!isAdmin} />
        </Field>
        <Field label={t('cfg.cloudsync.license')} hint={status?.hasLicenseKey ? '••••••••' : ''}>
          <Input type="password" value={licenseKey} onChange={(e) => setLicenseKey(e.target.value)} placeholder={t('cfg.cloudsync.licensePh')} dir="ltr" disabled={!isAdmin} autoComplete="off" />
        </Field>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button onClick={save} disabled={saving || !isAdmin} className="!min-h-[44px] font-bold">
          {saving ? '…' : t('cfg.cloudsync.save')}
        </Button>
        <Button onClick={syncNow} disabled={syncing || !status?.enabled} className="!min-h-[44px]">
          {syncing ? '…' : t('cfg.cloudsync.syncNow')}
        </Button>
      </div>
      <div className="grid sm:grid-cols-3 gap-4 text-sm">
        <div>
          <div className="text-muted text-xs">{t('cfg.cloudsync.lastSync')}</div>
          <div className="font-mono" dir="ltr">{status?.lastSyncAt ? new Date(status.lastSyncAt).toLocaleString() : t('cfg.cloudsync.never')}</div>
        </div>
        <div>
          <div className="text-muted text-xs">{t('cfg.cloudsync.pending')}</div>
          <div className="font-mono">{status?.pendingChanges ?? 0}</div>
        </div>
        <div>
          <div className="text-muted text-xs">{t('cfg.cloudsync.error')}</div>
          <div className="text-rose-600 dark:text-rose-400 break-words">{status?.lastError || '—'}</div>
        </div>
      </div>
    </div>
  );
}

function AlertsTab({ t, toast, fontCls, isAdmin }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [cfg, setCfg] = useState({ provider: 'log', enabled: {} });
  const [token, setToken] = useState('');
  const [templates, setTemplates] = useState([]);
  const [testTo, setTestTo] = useState('');
  const [testChannel, setTestChannel] = useState('whatsapp');
  const [testMsg, setTestMsg] = useState('');
  const [testBusy, setTestBusy] = useState(false);
  const [testResult, setTestResult] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [c, tpl] = await Promise.all([
          api('/api/alerts/config'),
          api('/api/alerts/templates'),
        ]);
        if (!alive) return;
        setCfg(c || { provider: 'log', enabled: {} });
        const list = Array.isArray(tpl) ? tpl : [];
        setTemplates(
          ALERT_TPL_ORDER.map((key) => list.find((x) => x.key === key) || { key, body: '', is_active: true })
        );
      } catch (err) {
        if (alive && err?.message !== 'UNAUTHORIZED') toast.error(err.message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const setC = (k) => (e) => setCfg((c) => ({ ...c, [k]: e.target.value }));
  const setEnabled = (key, v) =>
    setCfg((c) => ({ ...c, enabled: { ...(c.enabled || {}), [key]: v } }));
  const setTplBody = (key, body) =>
    setTemplates((ts) => ts.map((x) => (x.key === key ? { ...x, body } : x)));

  const save = async (e) => {
    e?.preventDefault?.();
    setSaving(true);
    try {
      await api('/api/alerts/config', {
        method: 'PUT',
        body: {
          provider: cfg.provider,
          wa_phone_number_id: cfg.wa_phone_number_id || '',
          wa_display_name: cfg.wa_display_name || '',
          wa_template_name: cfg.wa_template_name || '',
          wa_template_lang: cfg.wa_template_lang || 'en_US',
          wa_tpl_udhar_reminder: cfg.wa_tpl_udhar_reminder ?? 'udhar_reminder',
          wa_tpl_payment_received: cfg.wa_tpl_payment_received ?? 'payment_received',
          wa_tpl_sale_receipt: cfg.wa_tpl_sale_receipt ?? 'sale_receipt',
          wa_payment_received_auto: !!cfg.wa_payment_received_auto,
          sms_url: cfg.sms_url || '',
          sms_method: cfg.sms_method || 'GET',
          owner_phone: cfg.owner_phone || '',
          enabled: cfg.enabled || {},
          ...(token ? { wa_access_token: token } : {}),
        },
      });
      await api('/api/alerts/templates', {
        method: 'PUT',
        body: { templates: templates.map((x) => ({ key: x.key, body: x.body, is_active: true })) },
      });
      setToken('');
      toast.success(t('alerts.saved'));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const sendTest = async () => {
    setTestBusy(true);
    setTestResult(null);
    try {
      const r = await api('/api/alerts/test', {
        method: 'POST',
        body: { to: testTo, channel: testChannel, message: testMsg || undefined },
      });
      setTestResult(r);
      if (r?.status === 'sent') toast.success(t('alerts.testOk'));
      else toast.error(t('alerts.testFail'));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
      setTestResult({ status: 'failed', error: err?.message });
    } finally {
      setTestBusy(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {!isAdmin && <AlertInline>{t('cfg.adminOnly')}</AlertInline>}

      {/* Provider + credentials */}
      <form onSubmit={save} className="card p-6 space-y-4">
        <SectionTitle fontCls={fontCls}>{t('cfg.tab.alerts')}</SectionTitle>
        <Field label={t('alerts.provider')}>
          <Select value={cfg.provider || 'log'} onChange={setC('provider')} disabled={!isAdmin}>
            <option value="log">{t('alerts.providerLog')}</option>
            <option value="whatsapp-cloud">{t('alerts.providerWa')}</option>
            <option value="sms-webhook">{t('alerts.providerSms')}</option>
          </Select>
        </Field>

        {(cfg.provider === 'whatsapp-cloud') && (
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label={t('alerts.waPhoneNumberId')}>
              <Input value={cfg.wa_phone_number_id || ''} onChange={setC('wa_phone_number_id')}
                className="font-mono" dir="ltr" disabled={!isAdmin} placeholder="123456789012345" />
            </Field>
            <Field label={t('alerts.waDisplayName')}>
              <Input value={cfg.wa_display_name || ''} onChange={setC('wa_display_name')}
                disabled={!isAdmin} placeholder="My Shop" />
            </Field>
            <Field label={t('alerts.waTemplateName')} hint={t('alerts.waTemplateNameHint')}>
              <Input value={cfg.wa_template_name || ''} onChange={setC('wa_template_name')}
                className="font-mono" dir="ltr" disabled={!isAdmin} placeholder="hello_world" />
            </Field>
            <Field label={t('alerts.waTemplateLang')} hint={t('alerts.waTemplateLangHint')}>
              <Input value={cfg.wa_template_lang || 'en_US'} onChange={setC('wa_template_lang')}
                className="font-mono" dir="ltr" disabled={!isAdmin} placeholder="en_US" />
            </Field>
            <div className="sm:col-span-2">
              <Field label={t('alerts.waAccessToken')} hint={t('alerts.waAccessTokenHint')}>
                <Input type="password" value={token} onChange={(e) => setToken(e.target.value)}
                  className="font-mono" dir="ltr" disabled={!isAdmin}
                  placeholder={cfg.wa_access_token_set ? '••••••••••••' : ''} autoComplete="new-password" />
              </Field>
              {cfg.wa_access_token_set && !token && (
                <p className="text-xs text-green-700 dark:text-green-400 font-bold mt-1">{t('alerts.waAccessTokenSet')}</p>
              )}
            </div>
            {/* Per-event Meta templates (templates pack): each event
                sends its own approved template with ordered variables.
                Blank = fall back to the single template name above. */}
            <div className="sm:col-span-2 border border-line dark:border-white/10 rounded-[10px] p-4 space-y-4">
              <span className={cx('text-sm font-bold text-gray-700 dark:text-gray-300', fontCls)}>
                {t('alerts.waEventTemplates')}
              </span>
              <div className="grid sm:grid-cols-2 gap-4">
                <Field label={t('alerts.waTplUdhar')} hint={t('alerts.waTplEventHint')}>
                  <Input id="wa_tpl_udhar_reminder" value={cfg.wa_tpl_udhar_reminder ?? 'udhar_reminder'} onChange={setC('wa_tpl_udhar_reminder')}
                    className="font-mono" dir="ltr" disabled={!isAdmin} placeholder="udhar_reminder" />
                </Field>
                <Field label={t('alerts.waTplPayment')} hint={t('alerts.waTplEventHint')}>
                  <Input id="wa_tpl_payment_received" value={cfg.wa_tpl_payment_received ?? 'payment_received'} onChange={setC('wa_tpl_payment_received')}
                    className="font-mono" dir="ltr" disabled={!isAdmin} placeholder="payment_received" />
                </Field>
                <Field label={t('alerts.waTplReceipt')} hint={t('alerts.waTplEventHint')}>
                  <Input id="wa_tpl_sale_receipt" value={cfg.wa_tpl_sale_receipt ?? 'sale_receipt'} onChange={setC('wa_tpl_sale_receipt')}
                    className="font-mono" dir="ltr" disabled={!isAdmin} placeholder="sale_receipt" />
                </Field>
                <div className="flex items-end pb-1">
                  <Toggle
                    checked={!!cfg.wa_payment_received_auto}
                    onChange={(v) => setCfg((c) => ({ ...c, wa_payment_received_auto: v }))}
                    label={t('alerts.waPaymentAuto')}
                  />
                </div>
              </div>
              <p className="text-xs text-muted">{t('alerts.waPaymentAutoHint')}</p>
            </div>
          </div>
        )}

        {(cfg.provider === 'sms-webhook') && (
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Field label={t('alerts.smsUrl')} hint={t('alerts.smsUrlHint')}>
                <Input value={cfg.sms_url || ''} onChange={setC('sms_url')}
                  className="font-mono" dir="ltr" disabled={!isAdmin}
                  placeholder="https://gateway.example/send?to={to}&text={msg}" />
              </Field>
            </div>
            <Field label={t('alerts.smsMethod')}>
              <Select value={cfg.sms_method || 'GET'} onChange={setC('sms_method')} disabled={!isAdmin}>
                <option value="GET">GET</option>
                <option value="POST">POST</option>
              </Select>
            </Field>
          </div>
        )}

        <Field label={t('alerts.ownerPhone')} hint={t('alerts.ownerPhoneHint')}>
          <Input value={cfg.owner_phone || ''} onChange={setC('owner_phone')}
            className="font-mono" dir="ltr" inputMode="tel" disabled={!isAdmin} placeholder="03001234567" />
        </Field>

        <Button type="submit" disabled={saving || !isAdmin}>
          {saving ? '…' : t('cfg.save')}
        </Button>
      </form>

      {/* Templates */}
      <div className="card p-6 space-y-5">
        <SectionTitle fontCls={fontCls}>{t('alerts.templatesTitle')}</SectionTitle>
        {templates.map((tpl) => (
          <div key={tpl.key} className="border border-line dark:border-white/10 rounded-[10px] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <span className={cx('text-sm font-bold text-gray-700 dark:text-gray-300', fontCls)}>
                {t(`alerts.tpl.${tpl.key}`)}
              </span>
              <Toggle
                checked={!!(cfg.enabled || {})[tpl.key]}
                onChange={(v) => setEnabled(tpl.key, v)}
                label={t('alerts.enable')}
              />
            </div>
            <textarea
              value={tpl.body || ''}
              onChange={(e) => setTplBody(tpl.key, e.target.value)}
              rows={3}
              dir="auto"
              disabled={!isAdmin}
              className="input w-full min-h-[72px] leading-relaxed"
            />
            <p className="text-xs text-muted font-mono" dir="ltr">
              {t('alerts.variables')}: {ALERT_TPL_VARS[tpl.key]}
            </p>
          </div>
        ))}
        <Button onClick={save} disabled={saving || !isAdmin}>
          {saving ? '…' : t('cfg.save')}
        </Button>
      </div>

      {/* Test send */}
      <div className="card p-6 space-y-4">
        <SectionTitle fontCls={fontCls}>{t('alerts.sendTest')}</SectionTitle>
        <div className="grid sm:grid-cols-3 gap-4">
          <Field label={t('alerts.testTo')}>
            <Input value={testTo} onChange={(e) => setTestTo(e.target.value)}
              className="font-mono" dir="ltr" inputMode="tel" placeholder="03001234567" disabled={!isAdmin} />
          </Field>
          <Field label={t('alerts.testChannel')}>
            <Select value={testChannel} onChange={(e) => setTestChannel(e.target.value)} disabled={!isAdmin}>
              <option value="whatsapp">WhatsApp</option>
              <option value="sms">SMS</option>
            </Select>
          </Field>
          <div className="flex items-end">
            <Button onClick={sendTest} disabled={testBusy || !isAdmin || !testTo.trim()} className="w-full">
              {testBusy ? t('alerts.testing') : t('alerts.sendTest')}
            </Button>
          </div>
        </div>
        <Field label={t('alerts.testMessage')}>
          <textarea
            value={testMsg}
            onChange={(e) => setTestMsg(e.target.value)}
            rows={2}
            dir="auto"
            disabled={!isAdmin}
            className="input w-full"
            placeholder="…"
          />
        </Field>
        {testResult && (
          <div className={cx(
            'rounded-[10px] p-4 text-sm font-mono break-all',
            testResult.status === 'sent'
              ? 'bg-green-50 dark:bg-green-500/10 text-green-800 dark:text-green-300'
              : 'bg-red-50 dark:bg-red-500/10 text-red-800 dark:text-red-300'
          )} dir="ltr">
            <div><strong>status:</strong> {testResult.status}</div>
            <div><strong>provider:</strong> {testResult.provider}</div>
            <div><strong>to:</strong> {testResult.to}</div>
            {testResult.wa_template_name && <div><strong>template:</strong> {testResult.wa_template_name}</div>}
            {testResult.error && <div><strong>error:</strong> {testResult.error}</div>}
            {testResult.messageId && <div><strong>messageId:</strong> {testResult.messageId}</div>}
          </div>
        )}
      </div>
    </div>
  );
}

export default function Settings() {
  const { t, lang, setLang, displayMode, setDisplayMode, isPureEnglish } = useLang();
  const { theme, setTheme, themes } = useTheme();
  const toast = useToast();
  const { user } = useAuth();
  const [tab, setTab] = useState('business');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);

  // AI Assistant Copilot
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [groqApiKey, setGroqApiKey] = useState('');
  const [aiPersona, setAiPersona] = useState('business_copilot');
  const [aiTesting, setAiTesting] = useState(false);
  const [aiTestResult, setAiTestResult] = useState(null);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showGroqKey, setShowGroqKey] = useState(false);

  // Business
  const [businessModel, setBusinessModel] = useState(() => normalizeShopigoPack(localStorage.getItem('shopigo_business_model') || localStorage.getItem('shopigo_active_pack') || 'grocery'));
  const [storeName, setStoreName] = useState('');
  const [storeLogo, setStoreLogo] = useState(() => localStorage.getItem('shopigo_store_logo') || '');
  const [logoScale, setLogoScale] = useState(() => clampLogoScale(localStorage.getItem(LOGO_SCALE_STORAGE_KEY)));
  // Sidebar background: Default Art | Custom Image | Logo | Brand Name | None
  const [sidebarBgMode, setSidebarBgMode] = useState(() => normalizeSidebarBgMode(localStorage.getItem(SIDEBAR_BG_STORAGE_KEYS.mode)));
  const [sidebarBgImage, setSidebarBgImage] = useState(() => localStorage.getItem(SIDEBAR_BG_STORAGE_KEYS.image) || '');
  const [sidebarBgVisibility, setSidebarBgVisibility] = useState(() => clampSidebarBgVisibility(localStorage.getItem(SIDEBAR_BG_STORAGE_KEYS.visibility)));
  const [storeAddress, setStoreAddress] = useState(() => localStorage.getItem('shopigo_store_address') || '');
  const [storePhone, setStorePhone] = useState(() => localStorage.getItem('shopigo_store_phone') || '');
  const [storeWhatsapp, setStoreWhatsapp] = useState(() => localStorage.getItem('shopigo_store_whatsapp') || '');
  const [currency, setCurrency] = useState(() => localStorage.getItem('shopigo_currency') || 'PKR');
  const [cardTerminalId, setCardTerminalId] = useState(() => localStorage.getItem('shopigo_card_terminal_id') || 'POS-01');
  const [cardSurcharge, setCardSurcharge] = useState(() => localStorage.getItem('shopigo_card_surcharge') || '0');

  // Receipt
  const [receiptHeader, setReceiptHeader] = useState('');
  const [receiptFooter, setReceiptFooter] = useState('');
  const [logoEnabled, setLogoEnabled] = useState(true);
  // Slip header (top of billing slip): Logo | Brand Name | Logo + Name | Custom Image
  const [slipHeaderMode, setSlipHeaderMode] = useState(() => normalizeHeaderMode(localStorage.getItem(SLIP_HEADER_STORAGE_KEYS.mode)));
  const [slipBrandScale, setSlipBrandScale] = useState(() => clampBrandNameScale(localStorage.getItem(SLIP_HEADER_STORAGE_KEYS.brandNameScale)));
  const [slipBrandBold, setSlipBrandBold] = useState(() => normalizeBrandBold(localStorage.getItem(SLIP_HEADER_STORAGE_KEYS.brandBold)));
  const [slipHeaderAlign, setSlipHeaderAlign] = useState(() => normalizeHeaderAlign(localStorage.getItem(SLIP_HEADER_STORAGE_KEYS.align)));
  const [slipHeaderImage, setSlipHeaderImage] = useState(() => localStorage.getItem(SLIP_HEADER_STORAGE_KEYS.customImage) || '');
  const [slipHeaderImageScale, setSlipHeaderImageScale] = useState(() => clampHeaderImageScale(localStorage.getItem(SLIP_HEADER_STORAGE_KEYS.customImageScale)));
  const [paperSize, setPaperSize] = useState('80mm');
  const [fbrQr, setFbrQr] = useState(true);
  // Cash Memo & Commercial Wholesale Invoice State
  const [cashmemoPreset, setCashmemoPreset] = useState(() => normalizeShopigoPack(localStorage.getItem('shopigo_active_pack') || 'grocery'));
  const [cashmemoTitle, setCashmemoTitle] = useState(() => (typeof window !== 'undefined' && localStorage.getItem('shopigo_cashmemo_title')) || 'Cash Memo/Invoice');
  const [cashmemoCols, setCashmemoCols] = useState(() => {
    try {
      const s = typeof window !== 'undefined' && localStorage.getItem('shopigo_cashmemo_columns');
      return s ? JSON.parse(s) : CASHMEMO_PRESETS.wholesale.columns;
    } catch {
      return CASHMEMO_PRESETS.wholesale.columns;
    }
  });
  const [cashmemoSections, setCashmemoSections] = useState(() => {
    try {
      const s = typeof window !== 'undefined' && localStorage.getItem('shopigo_cashmemo_sections');
      return s ? JSON.parse(s) : CASHMEMO_PRESETS.wholesale.sections;
    } catch {
      return CASHMEMO_PRESETS.wholesale.sections;
    }
  });
  const [cashmemoOrderBooker, setCashmemoOrderBooker] = useState(() => (typeof window !== 'undefined' && localStorage.getItem('shopigo_cashmemo_order_booker')) || '');
  const [cashmemoDeliveredBy, setCashmemoDeliveredBy] = useState(() => (typeof window !== 'undefined' && localStorage.getItem('shopigo_cashmemo_delivered_by')) || '');
  const [cashmemoChannel, setCashmemoChannel] = useState(() => (typeof window !== 'undefined' && localStorage.getItem('shopigo_cashmemo_channel')) || 'Retail');
  // Tax & FBR
  const [taxRate, setTaxRate] = useState('0');
  const [taxName, setTaxName] = useState(() => (typeof window !== 'undefined' && localStorage.getItem('shopigo_tax_name')) || 'GST');
  const [fbrPosId, setFbrPosId] = useState('');
  const [fbrPayload, setFbrPayload] = useState('sandbox');
  // International / Global
  const [countryCode, setCountryCode] = useState(() => (typeof window !== 'undefined' && localStorage.getItem('shopigo_country_code')) || '');
  const [countryPhoneCode, setCountryPhoneCode] = useState(() => (typeof window !== 'undefined' && localStorage.getItem('shopigo_country_phone_code')) || '92');
  // Loyalty points (keys consumed by POS + sale engines)
  const [loyaltyEnabled, setLoyaltyEnabled] = useState(true);
  const [loyaltyRate, setLoyaltyRate] = useState('100');
  const [loyaltyPointValue, setLoyaltyPointValue] = useState('1');
  const [loyaltyMinRedeem, setLoyaltyMinRedeem] = useState('0');
  const [loyaltyExpiryDays, setLoyaltyExpiryDays] = useState('0');
  // Backup
  const [autoBackup, setAutoBackup] = useState(true);
  const [backupCfg, setBackupCfg] = useState(() => autoBackupService.getConfig());
  const [snapshots, setSnapshots] = useState(() => autoBackupService.getSnapshots());
  const [backupBusy, setBackupBusy] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [restoreFile, setRestoreFile] = useState(null);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const fileRef = useRef(null);
  // Pack
  const [pack, setPack] = useState(() => normalizeShopigoPack(localStorage.getItem('shopigo_active_pack') || 'grocery'));
  const [packPick, setPackPick] = useState(() => normalizeShopigoPack(localStorage.getItem('shopigo_active_pack') || 'grocery'));
  const [packWarnOpen, setPackWarnOpen] = useState(false);
  const [packBusy, setPackBusy] = useState(false);

  // Users
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(false);
  const [userModal, setUserModal] = useState(null); // 'add' | user object
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formRole, setFormRole] = useState('cashier');
  const [formPin, setFormPin] = useState('');
  const [formPinClear, setFormPinClear] = useState(false);
  const [formPhone, setFormPhone] = useState('');
  const [formRoute, setFormRoute] = useState('');
  const [formVehicleType, setFormVehicleType] = useState('Suzuki Ravi');
  const [formVehicleNo, setFormVehicleNo] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [userBusy, setUserBusy] = useState(false);
  const [toDeactivate, setToDeactivate] = useState(null);
  const [deactBusy, setDeactBusy] = useState(false);

  // My password
  const [oldPw, setOldPw] = useState('');
  const [rotatedRecoveryKey, setRotatedRecoveryKey] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwBusy, setPwBusy] = useState(false);

  const fontCls = lang === 'ur' ? 'font-urdu' : '';
  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const s = await settingsApi.get();
        if (!alive) return;
        // Fall back to the tenant business name captured at login when the
        // store_name setting is still blank (fresh cloud tenant).
        setStoreName(s?.store_name || localStorage.getItem('shopigo_store_name') || '');
        setStoreAddress(s?.store_address || localStorage.getItem('shopigo_store_address') || '');
        setStorePhone(s?.store_phone || localStorage.getItem('shopigo_store_phone') || '');
        setStoreWhatsapp(s?.store_whatsapp || localStorage.getItem('shopigo_store_whatsapp') || s?.store_phone || '');
        if (s?.store_address) localStorage.setItem('shopigo_store_address', s.store_address);
        if (s?.store_phone) localStorage.setItem('shopigo_store_phone', s.store_phone);
        if (s?.store_whatsapp) localStorage.setItem('shopigo_store_whatsapp', s.store_whatsapp);
        const curr = s?.currency || localStorage.getItem('shopigo_currency') || 'PKR';
        setCurrency(curr);
        localStorage.setItem('shopigo_currency', curr);

        const logo = s?.logo_url || localStorage.getItem('shopigo_store_logo') || '';
        setStoreLogo(logo);
        if (logo) localStorage.setItem('shopigo_store_logo', logo);
        const scale = clampLogoScale(s?.logo_scale ?? localStorage.getItem(LOGO_SCALE_STORAGE_KEY));
        setLogoScale(scale);
        localStorage.setItem(LOGO_SCALE_STORAGE_KEY, String(scale));

        const bgMode = normalizeSidebarBgMode(s?.sidebar_bg_mode ?? localStorage.getItem(SIDEBAR_BG_STORAGE_KEYS.mode));
        setSidebarBgMode(bgMode);
        localStorage.setItem(SIDEBAR_BG_STORAGE_KEYS.mode, bgMode);
        const bgImage = Object.prototype.hasOwnProperty.call(s || {}, 'sidebar_bg_image')
          ? (s.sidebar_bg_image || '')
          : (localStorage.getItem(SIDEBAR_BG_STORAGE_KEYS.image) || '');
        setSidebarBgImage(bgImage);
        if (bgImage) localStorage.setItem(SIDEBAR_BG_STORAGE_KEYS.image, bgImage);
        else localStorage.removeItem(SIDEBAR_BG_STORAGE_KEYS.image);
        const bgVisibility = clampSidebarBgVisibility(s?.sidebar_bg_visibility ?? localStorage.getItem(SIDEBAR_BG_STORAGE_KEYS.visibility));
        setSidebarBgVisibility(bgVisibility);
        localStorage.setItem(SIDEBAR_BG_STORAGE_KEYS.visibility, String(bgVisibility));

        if (s?.card_terminal_id) {
          setCardTerminalId(s.card_terminal_id);
          localStorage.setItem('shopigo_card_terminal_id', s.card_terminal_id);
        }
        if (s?.card_surcharge !== undefined) {
          setCardSurcharge(String(s.card_surcharge));
          localStorage.setItem('shopigo_card_surcharge', String(s.card_surcharge));
        }

        // The backend masks saved API keys ('••••••'): treat the mask as
        // "saved, unchanged" — blank field keeps the stored key.
        const unmask = (v) => (v && v !== '••••••' ? v : '');
        setGeminiApiKey(unmask(s?.gemini_api_key));
        setGroqApiKey(unmask(s?.groq_api_key));
        setAiPersona(s?.ai_persona || 'business_copilot');

        setReceiptHeader(s?.receipt_header || '');
        setReceiptFooter(s?.receipt_footer || '');
        setLogoEnabled(s?.logo_enabled !== false);
        const slipMode = normalizeHeaderMode(s?.slip_header_mode ?? localStorage.getItem(SLIP_HEADER_STORAGE_KEYS.mode));
        setSlipHeaderMode(slipMode);
        localStorage.setItem(SLIP_HEADER_STORAGE_KEYS.mode, slipMode);
        const brandScale = clampBrandNameScale(s?.slip_brand_name_scale ?? localStorage.getItem(SLIP_HEADER_STORAGE_KEYS.brandNameScale));
        setSlipBrandScale(brandScale);
        localStorage.setItem(SLIP_HEADER_STORAGE_KEYS.brandNameScale, String(brandScale));
        const brandBold = normalizeBrandBold(s?.slip_brand_bold ?? localStorage.getItem(SLIP_HEADER_STORAGE_KEYS.brandBold));
        setSlipBrandBold(brandBold);
        localStorage.setItem(SLIP_HEADER_STORAGE_KEYS.brandBold, String(brandBold));
        const headerAlign = normalizeHeaderAlign(s?.slip_header_align ?? localStorage.getItem(SLIP_HEADER_STORAGE_KEYS.align));
        setSlipHeaderAlign(headerAlign);
        localStorage.setItem(SLIP_HEADER_STORAGE_KEYS.align, headerAlign);
        const headerImage = s?.slip_header_image || localStorage.getItem(SLIP_HEADER_STORAGE_KEYS.customImage) || '';
        setSlipHeaderImage(headerImage);
        if (headerImage) localStorage.setItem(SLIP_HEADER_STORAGE_KEYS.customImage, headerImage);
        const headerImageScale = clampHeaderImageScale(s?.slip_header_image_scale ?? localStorage.getItem(SLIP_HEADER_STORAGE_KEYS.customImageScale));
        setSlipHeaderImageScale(headerImageScale);
        localStorage.setItem(SLIP_HEADER_STORAGE_KEYS.customImageScale, String(headerImageScale));
        setPaperSize(s?.paper_size || '80mm');
        setFbrQr(s?.fbr_qr !== false);
        if (s?.cashmemo_title) setCashmemoTitle(s.cashmemo_title);
        // Object settings persist as JSON text server-side: parse back.
        const parseObjSetting = (v) => {
          if (!v) return null;
          if (typeof v === 'object') return v;
          try { return JSON.parse(v); } catch { return null; }
        };
        const cols = parseObjSetting(s?.cashmemo_columns);
        if (cols) setCashmemoCols(cols);
        const secs = parseObjSetting(s?.cashmemo_sections);
        if (secs) setCashmemoSections(secs);
        if (s?.cashmemo_order_booker) setCashmemoOrderBooker(s.cashmemo_order_booker);
        if (s?.cashmemo_delivered_by) setCashmemoDeliveredBy(s.cashmemo_delivered_by);
        if (s?.cashmemo_channel) setCashmemoChannel(s.cashmemo_channel);
        setTaxRate(String(s?.tax_rate ?? '0'));
        if (s?.tax_name) {
          setTaxName(s.tax_name);
          localStorage.setItem('shopigo_tax_name', s.tax_name);
        }
        setFbrPosId(s?.fbr_pos_id || '');
        setFbrPayload(s?.fbr_payload_type || 'sandbox');
        if (s?.country_phone_code) {
          setCountryPhoneCode(String(s.country_phone_code));
          localStorage.setItem('shopigo_country_phone_code', String(s.country_phone_code));
        }
        if (s?.country_code) {
          setCountryCode(String(s.country_code));
          localStorage.setItem('shopigo_country_code', String(s.country_code));
        }
        setAutoBackup(s?.auto_backup !== false);
        setLoyaltyEnabled(s?.loyalty_enabled !== 'false' && s?.loyalty_enabled !== false);
        setLoyaltyRate(String(s?.loyalty_rate ?? '100'));
        setLoyaltyPointValue(String(s?.loyalty_point_value ?? '1'));
        setLoyaltyMinRedeem(String(s?.loyalty_min_redeem ?? '0'));
        setLoyaltyExpiryDays(String(s?.loyalty_expiry_days ?? '0'));
        const p = normalizeShopigoPack(s?.business_pack || 'grocery');
        setPack(p);
        setPackPick(p);
        setCashmemoPreset(s?.cashmemo_preset || p);
        const bmNorm = normalizeShopigoPack(s?.business_model || p);
        setBusinessModel(bmNorm);
        localStorage.setItem('shopigo_business_model', bmNorm);
      } catch (err) {
        if (alive && err?.message !== 'UNAUTHORIZED') toast.error(err.message);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const loadUsers = async () => {
    setUsersLoading(true);
    try {
      const data = await api('/api/users');
      const rows = Array.isArray(data) ? data : data?.rows || [];
      // Normalize: backend returns has_pin; the offline fallback returns pin.
      setUsers(rows.map((u) => ({ ...u, has_pin: u.has_pin ?? !!u.pin })));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setUsersLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'users' && isAdmin && users.length === 0) loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  const saveSettings = async (payload) => {
    setSaving(true);
    try {
      await settingsApi.update(payload);
      toast.success(t('cfg.saved'));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleTestAI = async (provider = 'auto') => {
    const keyToTest = provider === 'groq' ? groqApiKey : (geminiApiKey || groqApiKey);
    if (!keyToTest || keyToTest.trim().length < 10) {
      toast.error(lang === 'ur' ? 'برائے مہربانی درست API Key درج کریں۔' : 'Please enter a valid API Key first.');
      return;
    }
    setAiTesting(true);
    setAiTestResult(null);
    try {
      const res = await api('/api/ai/test-key', {
        method: 'POST',
        body: { api_key: keyToTest.trim(), provider }
      });
      setAiTestResult({ ok: true, msg: `✓ Connection Successful (${res.latency_ms}ms) — Model: ${res.model}` });
      toast.success(lang === 'ur' ? 'کنکشن کامیاب! AI کلاؤڈ ماڈل فعال ہے۔' : 'AI Connection Verified Successfully!');
    } catch (err) {
      setAiTestResult({ ok: false, msg: `❌ Connection Failed: ${err.message}` });
      toast.error(err.message);
    } finally {
      setAiTesting(false);
    }
  };

  const saveAISettings = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    // Blank key field = keep the saved key (the backend masks it on
    // read, so the real value is never round-tripped through the form).
    const payload = { ai_persona: aiPersona };
    if (geminiApiKey.trim()) payload.gemini_api_key = geminiApiKey.trim();
    if (groqApiKey.trim()) payload.groq_api_key = groqApiKey.trim();
    await saveSettings(payload);
  };

  const switchBusinessSuite = async (bm) => {
    setBusinessModel(bm.id);
    const targetPack = bm.pack || pack;
    localStorage.setItem('shopigo_business_model', bm.id);
    localStorage.setItem('shopigo_active_pack', targetPack);
    setPack(targetPack);
    setPackPick(targetPack);
    try {
      await saveSettings({
        business_model: bm.id,
        business_pack: targetPack,
      });
      seedPackCategories(targetPack).catch(() => {});
      window.dispatchEvent(new CustomEvent('shopigo_pack_changed', { detail: { pack: targetPack, suiteId: bm.id } }));
      toast.success(lang === 'ur' ? `${bm.titleUr} فعال ہو گیا ہے` : `${bm.titleEn} activated!`);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  // Logo scale persists immediately (local + server) so POS/receipt/sidebar
  // pick it up without waiting for a form save.
  const persistLogoScale = async (value) => {
    const scale = clampLogoScale(value);
    setLogoScale(scale);
    localStorage.setItem(LOGO_SCALE_STORAGE_KEY, String(scale));
    window.dispatchEvent(new CustomEvent('shopigo_settings_updated'));
    try {
      await api('/api/settings', { method: 'PUT', body: { logo_scale: scale } });
    } catch {}
  };

  // Sidebar background persists immediately (local + server) so the Shell
  // sidebar/drawer repaint live while the owner is choosing.
  const persistSidebarBg = async (patch) => {
    const next = {
      mode: patch.mode !== undefined ? normalizeSidebarBgMode(patch.mode) : sidebarBgMode,
      image: patch.image !== undefined ? (patch.image || '') : sidebarBgImage,
      visibility: patch.visibility !== undefined ? clampSidebarBgVisibility(patch.visibility) : sidebarBgVisibility,
    };
    setSidebarBgMode(next.mode);
    setSidebarBgImage(next.image);
    setSidebarBgVisibility(next.visibility);
    localStorage.setItem(SIDEBAR_BG_STORAGE_KEYS.mode, next.mode);
    if (next.image) localStorage.setItem(SIDEBAR_BG_STORAGE_KEYS.image, next.image);
    else localStorage.removeItem(SIDEBAR_BG_STORAGE_KEYS.image);
    localStorage.setItem(SIDEBAR_BG_STORAGE_KEYS.visibility, String(next.visibility));
    window.dispatchEvent(new CustomEvent('shopigo_settings_updated'));
    try {
      await api('/api/settings', {
        method: 'PUT',
        body: {
          sidebar_bg_mode: next.mode,
          sidebar_bg_image: next.image,
          sidebar_bg_visibility: next.visibility,
        },
      });
    } catch {}
  };

  const saveBusiness = (e) => {
    e.preventDefault();
    const lRate = Number(loyaltyRate);
    const lPointValue = Number(loyaltyPointValue);
    const lMinRedeem = Number(loyaltyMinRedeem);
    const lExpiryDays = Number(loyaltyExpiryDays);
    if (!Number.isFinite(lRate) || lRate < 1 || !Number.isFinite(lPointValue) || lPointValue <= 0
      || !Number.isFinite(lMinRedeem) || lMinRedeem < 0 || !Number.isFinite(lExpiryDays) || lExpiryDays < 0) {
      toast.error(lang === 'ur' ? 'لائلٹی ترتیبات درست کریں: شرح کم از کم 1، پوائنٹ قیمت 0 سے زیادہ' : 'Fix loyalty settings: earn rate at least 1, point value above 0, minimums 0 or more');
      return;
    }
    const matchedModel = BUSINESS_MODELS.find((m) => m.id === businessModel);
    const targetPack = matchedModel?.pack || pack;
    localStorage.setItem('shopigo_business_model', businessModel);
    localStorage.setItem('shopigo_active_pack', targetPack);
    localStorage.setItem('shopigo_store_name', storeName.trim());
    localStorage.setItem('shopigo_store_address', storeAddress.trim());
    localStorage.setItem('shopigo_store_phone', storePhone.trim());
    localStorage.setItem('shopigo_store_whatsapp', storeWhatsapp.trim());
    localStorage.setItem('shopigo_store_logo', storeLogo || '');
    localStorage.setItem(LOGO_SCALE_STORAGE_KEY, String(clampLogoScale(logoScale)));
    localStorage.setItem(SIDEBAR_BG_STORAGE_KEYS.mode, normalizeSidebarBgMode(sidebarBgMode));
    if (sidebarBgImage) localStorage.setItem(SIDEBAR_BG_STORAGE_KEYS.image, sidebarBgImage);
    else localStorage.removeItem(SIDEBAR_BG_STORAGE_KEYS.image);
    localStorage.setItem(SIDEBAR_BG_STORAGE_KEYS.visibility, String(clampSidebarBgVisibility(sidebarBgVisibility)));
    localStorage.setItem('shopigo_currency', currency.trim() || 'PKR');
    localStorage.setItem('shopigo_card_terminal_id', cardTerminalId.trim());
    localStorage.setItem('shopigo_card_surcharge', cardSurcharge.trim());
    localStorage.setItem('shopigo_country_phone_code', countryPhoneCode.trim() || '92');
    setPack(targetPack);
    setPackPick(targetPack);
    saveSettings({
      store_name: storeName.trim(),
      store_address: storeAddress.trim(),
      store_phone: storePhone.trim(),
      store_whatsapp: storeWhatsapp.trim(),
      currency: currency.trim() || 'PKR',
      logo_url: storeLogo || '',
      store_logo: storeLogo || '',
      logo_scale: clampLogoScale(logoScale),
      sidebar_bg_mode: normalizeSidebarBgMode(sidebarBgMode),
      sidebar_bg_image: sidebarBgImage || '',
      sidebar_bg_visibility: clampSidebarBgVisibility(sidebarBgVisibility),
      business_model: businessModel,
      business_pack: targetPack,
      card_terminal_id: cardTerminalId.trim(),
      card_surcharge: cardSurcharge.trim(),
      country_code: countryCode,
      country_phone_code: countryPhoneCode.trim() || '92',
      loyalty_enabled: loyaltyEnabled ? 'true' : 'false',
      loyalty_rate: Math.floor(lRate),
      loyalty_point_value: lPointValue,
      loyalty_min_redeem: Math.floor(lMinRedeem),
      loyalty_expiry_days: Math.floor(lExpiryDays),
    });
    window.dispatchEvent(new CustomEvent('shopigo_settings_updated'));
    window.dispatchEvent(new CustomEvent('shopigo_pack_changed', { detail: { pack: targetPack, suiteId: businessModel } }));
  };

  const applyCashMemoPreset = (presetKey) => {
    const p = CASHMEMO_PRESETS[presetKey];
    if (!p) return;
    setCashmemoPreset(presetKey);
    setCashmemoTitle(p.title);
    setCashmemoCols({ ...p.columns });
    setCashmemoSections({ ...p.sections });
    toast.success(lang === 'ur' ? `${p.nameUr} فارمیٹ لاگو ہو گیا` : `${p.nameEn} preset applied!`);
  };

  const saveReceipt = (e) => {
    e.preventDefault();
    localStorage.setItem('shopigo_paper_size', paperSize);
    localStorage.setItem('shopigo_cashmemo_title', cashmemoTitle);
    localStorage.setItem('shopigo_cashmemo_columns', JSON.stringify(cashmemoCols));
    localStorage.setItem('shopigo_cashmemo_sections', JSON.stringify(cashmemoSections));
    localStorage.setItem('shopigo_cashmemo_order_booker', cashmemoOrderBooker);
    localStorage.setItem('shopigo_cashmemo_delivered_by', cashmemoDeliveredBy);
    localStorage.setItem('shopigo_cashmemo_channel', cashmemoChannel);
    localStorage.setItem(SLIP_HEADER_STORAGE_KEYS.mode, normalizeHeaderMode(slipHeaderMode));
    localStorage.setItem(SLIP_HEADER_STORAGE_KEYS.brandNameScale, String(clampBrandNameScale(slipBrandScale)));
    localStorage.setItem(SLIP_HEADER_STORAGE_KEYS.brandBold, String(slipBrandBold));
    localStorage.setItem(SLIP_HEADER_STORAGE_KEYS.align, normalizeHeaderAlign(slipHeaderAlign));
    localStorage.setItem(SLIP_HEADER_STORAGE_KEYS.customImage, slipHeaderImage || '');
    localStorage.setItem(SLIP_HEADER_STORAGE_KEYS.customImageScale, String(clampHeaderImageScale(slipHeaderImageScale)));

    saveSettings({
      receipt_header: receiptHeader.trim(),
      receipt_footer: receiptFooter.trim(),
      logo_enabled: logoEnabled,
      slip_header_mode: normalizeHeaderMode(slipHeaderMode),
      slip_brand_name_scale: clampBrandNameScale(slipBrandScale),
      slip_brand_bold: slipBrandBold,
      slip_header_align: normalizeHeaderAlign(slipHeaderAlign),
      slip_header_image: slipHeaderImage || '',
      slip_header_image_scale: clampHeaderImageScale(slipHeaderImageScale),
      paper_size: paperSize,
      fbr_qr: fbrQr,
      logo_url: storeLogo || '',
      store_logo: storeLogo || '',
      logo_scale: clampLogoScale(logoScale),
      cashmemo_title: cashmemoTitle.trim(),
      cashmemo_columns: cashmemoCols,
      cashmemo_sections: cashmemoSections,
      cashmemo_order_booker: cashmemoOrderBooker.trim(),
      cashmemo_delivered_by: cashmemoDeliveredBy.trim(),
      cashmemo_channel: cashmemoChannel.trim(),
    });
  };

  const saveTaxFbr = (e) => {
    e.preventDefault();
    const rate = Number(taxRate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      toast.error(lang === 'ur' ? 'ٹیکس ریٹ 0 سے 100 کے درمیان ہو' : 'Tax rate must be between 0 and 100');
      return;
    }
    localStorage.setItem('shopigo_tax_name', taxName.trim() || 'GST');
    saveSettings({
      tax_rate: rate,
      tax_name: taxName.trim() || 'GST',
      fbr_pos_id: fbrPosId.trim(),
      fbr_payload_type: fbrPayload,
    });
  };

  const changePassword = async (e) => {
    e.preventDefault();
    if (newPw !== confirmPw) {
      toast.error(t('set.mismatch'));
      return;
    }
    if ((newPw || '').trim().length < 8) {
      toast.error(isUr ? 'نیا پاس ورڈ کم از کم 8 حروف کا ہو' : 'New password must be at least 8 characters');
      return;
    }
    setPwBusy(true);
    try {
      // A rejected change (wrong current password, weak new password)
      // must surface as an error — never claim success on failure.
      await authApi.changePassword(oldPw, newPw);
      try {
        // Never persist the plaintext password locally; the SaaS record
        // update below is the server-side copy.
        localStorage.removeItem('shopigo_admin_custom_pwd');
        const tenantDom = sessionStorage.getItem('mba_shopigo_tenant');
        if (tenantDom) {
          fetch('https://api.mbasofthub.com/api/saas/update-tenant-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ domain: tenantDom, username: 'admin', currentPassword: oldPw.trim(), newPassword: newPw.trim() }),
          })
            .then((r) => r.json().catch(() => ({})))
            .then((d) => { if (d?.recoveryKey) setRotatedRecoveryKey(d.recoveryKey); })
            .catch(() => {});
        }
      } catch {}
      setOldPw('');
      setNewPw('');
      setConfirmPw('');
      toast.success(t('set.changed'));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setPwBusy(false);
    }
  };

  // ---- Users ----
  const openAdd = () => {
    setFormUsername('');
    setFormPassword('');
    setFormRole('cashier');
    setFormPin('');
    setFormPinClear(false);
    setFormPhone('');
    setFormRoute('');
    setFormVehicleType('Suzuki Ravi');
    setFormVehicleNo('');
    setFormActive(true);
    setUserModal('add');
  };

  const openEdit = (u) => {
    setFormUsername(u.username || '');
    setFormPassword('');
    setFormRole(u.role || 'cashier');
    // The API never returns the PIN itself, only has_pin. Start blank:
    // leaving it blank keeps the current PIN, typing sets a new one,
    // and the clear toggle removes it.
    setFormPin('');
    setFormPinClear(false);
    setFormPhone(u.phone || '');
    setFormRoute(u.assigned_route || '');
    setFormVehicleType(u.vehicle_type || 'Suzuki Ravi');
    setFormVehicleNo(u.vehicle_no || '');
    setFormActive(u.is_active !== false);
    setUserModal(u);
  };

  const saveUser = async (e) => {
    e.preventDefault();
    if (!formUsername.trim()) {
      toast.error(t('cfg.username'));
      return;
    }
    if (userModal === 'add' && formPassword.length < 8) {
      toast.error(lang === 'ur' ? 'پاس ورڈ کم از کم 8 حروف کا ہو' : 'Password must be at least 8 characters');
      return;
    }
    if (formPassword && formPassword.length < 8) {
      toast.error(lang === 'ur' ? 'پاس ورڈ کم از کم 8 حروف کا ہو' : 'Password must be at least 8 characters');
      return;
    }
    if (formPin && !/^\d{4,6}$/.test(formPin)) {
      toast.error('PIN must be 4 to 6 digits');
      return;
    }
    // Last-admin guard (backend enforces too): demoting/deactivating
    // the only active admin would strand the shop.
    if (userModal !== 'add' && userModal?.role === 'admin' && userModal?.is_active !== false) {
      const activeAdmins = users.filter((u) => u.role === 'admin' && u.is_active !== false);
      if (activeAdmins.length <= 1 && (formRole !== 'admin' || !formActive)) {
        toast.error(lang === 'ur' ? 'آخری فعال ایڈمن کو ہٹایا نہیں جا سکتا' : 'Cannot demote or deactivate the last active admin');
        return;
      }
    }
    setUserBusy(true);
    try {
      if (userModal === 'add') {
        await api('/api/users', {
          method: 'POST',
          body: {
            username: formUsername.trim(),
            password: formPassword,
            role: formRole,
            pin: formPin || undefined,
            phone: formPhone.trim() || undefined,
            assigned_route: formRoute.trim() || undefined,
            vehicle_type: formVehicleType || undefined,
            vehicle_no: formVehicleNo.trim() || undefined,
          },
        });
      } else {
        const body = {
          role: formRole,
          is_active: formActive,
          phone: formPhone.trim() || null,
          assigned_route: formRoute.trim() || null,
          vehicle_type: formVehicleType || null,
          vehicle_no: formVehicleNo.trim() || null,
        };
        if (formPassword) body.password = formPassword;
        if (formPin) body.pin = formPin;
        else if (formPinClear) body.pin = '';
        const res = await api(`/api/users/${userModal.id}`, { method: 'PUT', body });
        // Reflect the server's saved shape immediately (has_pin dots),
        // then reload the list as the source of truth.
        if (res?.user) {
          setUsers((us) => us.map((u) => (u.id === res.user.id ? { ...u, ...res.user, has_pin: res.user.has_pin ?? !!res.user.pin } : u)));
        }
      }
      setUserModal(null);
      await loadUsers();
      toast.success(t('cfg.userSaved'));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setUserBusy(false);
    }
  };

  const deactivateUser = async () => {
    if (!toDeactivate) return;
    setDeactBusy(true);
    try {
      await api(`/api/users/${toDeactivate.id}`, { method: 'PUT', body: { is_active: false } });
      setUsers((us) => us.map((u) => (u.id === toDeactivate.id ? { ...u, is_active: false } : u)));
      toast.success(t('cfg.deactivated'));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setDeactBusy(false);
      setToDeactivate(null);
    }
  };

  // ---- Subscription ----
  const [subBusy, setSubBusy] = useState(false);
  const [subInfo, setSubInfo] = useState({ plan: '', status: '', expiry: '', isActive: false });

  const [renewMonths, setRenewMonths] = useState(1);
  const [renewRef, setRenewRef] = useState('');
  const [renewOutcome, setRenewOutcome] = useState(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      // Billing status is the source of truth for plan/expiry; legacy
      // settings keys are only a fallback (installer/offline mode).
      let billing = null;
      try {
        billing = await billingApi.status();
      } catch {
        /* fall through to settings fallback */
      }
      let fallback = null;
      // A bare `{ ok: true }` stub is not a billing answer — fetch the
      // settings fallback whenever billing carries no subscription fields.
      if (!hasBillingFields(billing)) {
        try {
          fallback = await settingsApi.get();
        } catch {
          /* already toasted on first load */
        }
      }
      if (!alive) return;
      setSubInfo(subscriptionCardState(billing, fallback));
    })();
    return () => { alive = false; };
  }, []);

  // Files a renewal REQUEST. Only the platform owner can extend a
  // subscription (after confirming payment), so this never changes the
  // status/expiry shown here and never claims "renewed".
  const requestRenewal = async () => {
    setSubBusy(true);
    try {
      const outcome = await submitRenewRequest(billingApi.renewRequest, renewMonths, renewRef);
      setRenewOutcome(outcome.kind);
      toast.success(t(
        outcome.kind === 'already-pending' ? 'sub.requestAlreadyPending'
          : outcome.kind === 'queued-auth' ? 'sub.requestQueuedAuth'
            : outcome.kind === 'queued-retry' ? 'sub.requestQueuedRetry'
              : outcome.kind === 'queued' ? 'sub.requestQueued'
                : 'sub.requestSent'
      ));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSubBusy(false);
    }
  };

  // ---- Backup ----
  const exportBackup = async () => {
    setExporting(true);
    try {
      const data = await api('/api/backup/export');
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `shopigo-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast.success(t('cfg.exported'));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setExporting(false);
    }
  };

  const toggleAutoBackup = async (v) => {
    setAutoBackup(v);
    try {
      await settingsApi.update({ auto_backup: v });
      toast.success(t('cfg.saved'));
    } catch (err) {
      setAutoBackup(!v);
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    }
  };

  const [restorePreview, setRestorePreview] = useState(null);

  const pickRestoreFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setRestoreFile(f);
    setRestorePreview(null);
    setRestoreOpen(true);
    // Dry-run first: validate the file and show exactly what would be
    // restored before anything is overwritten.
    try {
      const parsed = JSON.parse(await f.text());
      const tables = parsed?.tables || parsed;
      const dry = await api('/api/backup/restore', {
        method: 'POST',
        body: { tables, dry_run: true },
      });
      setRestorePreview(dry);
    } catch (err) {
      setRestorePreview({ error: err.message || 'Invalid backup file' });
    }
  };

  const confirmRestore = async () => {
    if (!restoreFile) return;
    if (restorePreview?.error) {
      toast.error(restorePreview.error);
      return;
    }
    setRestoring(true);
    try {
      const text = await restoreFile.text();
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') {
        throw new Error('Invalid JSON file format');
      }
      const tables = parsed.tables || parsed;
      const res = await api('/api/backup/restore', {
        method: 'POST',
        body: { tables },
      });
      setRestoreOpen(false);
      setRestoreFile(null);
      toast.success(lang === 'ur' ? `ڈیٹا کامیابی سے بحال ہو گیا (${res.restored_rows || 0} ریکارڈز)` : `Data restored successfully (${res.restored_rows || 0} records)`);
      setTimeout(() => window.location.reload(), 1500);
    } catch (err) {
      toast.error(err.message || 'Restore failed');
    } finally {
      setRestoring(false);
    }
  };

  // ---- Pack ----
  const requestPackChange = () => {
    if (packPick === pack) return;
    setPackWarnOpen(true);
  };

  const confirmPackChange = async () => {
    setPackBusy(true);
    try {
      await settingsApi.update({ business_pack: packPick, business_model: packPick });
      localStorage.setItem('shopigo_active_pack', packPick);
      localStorage.setItem('shopigo_business_model', packPick);
      setPack(packPick);
      setBusinessModel(packPick);
      seedPackCategories(packPick).catch(() => {});
      window.dispatchEvent(new CustomEvent('shopigo_pack_changed', { detail: { pack: packPick, suiteId: packPick } }));
      toast.success(t('cfg.packChanged'));
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setPackBusy(false);
      setPackWarnOpen(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 w-full">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  // Live sidebar-background preview resolution (current form state).
  const sidebarBgPreview = resolveSidebarBg(
    {
      sidebar_bg_mode: sidebarBgMode,
      sidebar_bg_image: sidebarBgImage,
      sidebar_bg_visibility: sidebarBgVisibility,
    },
    { storeLogo, storeName }
  );
  const sidebarBgPreviewStyle = sidebarBgStyleVars(sidebarBgPreview, assetUrl(sidebarBgPreview.imageUrl));

  return (
    <div className="space-y-6 w-full">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className={cx('text-2xl sm:text-3xl font-black text-[#111418] dark:text-gray-100 tracking-tight', fontCls)}>
            {t('set.title')}
          </h1>
          <p className="text-xs sm:text-sm text-muted mt-0.5">
            {lang === 'ur'
              ? 'کاروباری نوعیت، پرنٹر کیش میمو، اسٹاف، بیک اپ اور ساس لائسنس کنفیگریشن'
              : 'Configure your business suite, cash memo invoice layout, staff roles, backup & system features'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="accent" className="font-mono text-xs uppercase px-3 py-1.5 font-bold shadow-xs">
            {businessModel} ({pack})
          </Badge>
        </div>
      </div>

      {/* Modern Pharmigo-Style Expansive Settings Tab Navigation */}
      <div className="bg-surface dark:bg-slate-900/90 p-5 rounded-3xl border border-line dark:border-slate-800 shadow-sm space-y-4 w-full">
        <div className="flex items-center justify-between border-b border-line/60 dark:border-slate-800 pb-3">
          <span className="text-xs font-black uppercase tracking-wider text-muted font-mono flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-[0_0_8px_#10b981]" />
            <span>{lang === 'ur' ? 'سسٹم سیٹنگز ماڈیولز (Settings Modules)' : 'System Settings & Modules'}</span>
          </span>
          <span className="text-xs font-mono font-bold text-muted bg-gray-100 dark:bg-slate-800 px-2.5 py-0.5 rounded-full">
            {lang === 'ur'
              ? `مرحلہ ${TABS.findIndex((t) => t.id === tab) + 1} از ${TABS.length}`
              : `Step ${TABS.findIndex((t) => t.id === tab) + 1} of ${TABS.length}`}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3.5">
          {TABS.map((tb) => {
            const isActive = tab === tb.id;
            return (
              <button
                key={tb.id}
                type="button"
                onClick={() => setTab(tb.id)}
                className={cx(
                  'neon-card p-4 rounded-2xl text-start cursor-pointer flex flex-col justify-between gap-3 border min-h-[110px] group relative',
                  isActive
                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-950 dark:text-emerald-300 shadow-md shadow-emerald-500/30 ring-2 ring-emerald-500/40 font-black'
                    : 'bg-gray-50/80 dark:bg-slate-800/70 border-line dark:border-slate-700 text-gray-800 dark:text-gray-200 hover:bg-white dark:hover:bg-slate-800 hover:border-emerald-500/60 font-bold'
                )}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-2xl p-2 rounded-xl bg-white dark:bg-slate-900 shadow-xs border border-line/60 dark:border-white/10 group-hover:scale-110 transition-transform">
                    {tb.icon}
                  </span>
                  {isActive && (
                    <span className="flex h-2.5 w-2.5 relative">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
                    </span>
                  )}
                </div>
                <div>
                  <div className={cx('text-sm font-black leading-snug tracking-tight', fontCls)}>
                    {t(tb.labelKey)}
                  </div>
                  <div className="text-[11px] text-muted line-clamp-2 mt-1 leading-normal">
                    {tb.desc}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* AI ASSISTANT & COPILOT SETTINGS */}
      {tab === 'ai' && (
        <form onSubmit={saveAISettings} className="card p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-line dark:border-white/10">
            <div>
              <div className="flex items-center gap-2.5 mb-1">
                <span className="text-2xl">🤖</span>
                <SectionTitle fontCls={fontCls}>
                  {lang === 'ur' ? 'اسمارٹ بزنس AI کوپائلٹ ترتیبات (Enterprise AI Settings)' : 'Enterprise AI Copilot & Intelligence Settings'}
                </SectionTitle>
              </div>
              <p className="text-xs text-muted max-w-2xl">
                {lang === 'ur'
                  ? 'یہاں سے آپ گوگل جیمنائی (Google Gemini) AI ماڈل کنفیگر کر سکتے ہیں۔ اگر API Key درج نہ بھی کی جائے، تب بھی ہمارا لوکل انٹیلیجنس انجن بغیر انٹرنیٹ سسٹم کے تمام ڈیٹا کا 100% درست جواب دیتا ہے۔'
                  : 'Configure Google Gemini Cloud LLM. Even without an API key, our Native Autonomous Business Engine answers queries accurately using your live database.'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className={cx(
                "px-3 py-1.5 rounded-xl text-xs font-black border flex items-center gap-1.5 font-mono",
                groqApiKey && groqApiKey.length > 10
                  ? "bg-amber-500/15 border-amber-500/30 text-amber-400"
                  : geminiApiKey && geminiApiKey.length > 10
                  ? "bg-violet-500/15 border-violet-500/30 text-violet-400"
                  : "bg-emerald-500/15 border-emerald-500/30 text-emerald-400"
              )}>
                <span className="w-2 h-2 rounded-full bg-current animate-pulse" />
                {groqApiKey && groqApiKey.length > 10
                  ? '⚡ Groq Llama 3.3 70B'
                  : geminiApiKey && geminiApiKey.length > 10
                  ? '✨ Gemini 2.0 Flash'
                  : '🌿 Native ERP Intelligence (Offline-Safe)'}
              </span>
            </div>
          </div>

          {/* Free Voice Synthesis Info Card */}
          <div className="bg-gradient-to-r from-teal-500/10 via-emerald-500/10 to-blue-500/10 border border-teal-500/30 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="text-2xl p-2 rounded-xl bg-teal-500/20 text-teal-400">🎙️</span>
              <div>
                <h5 className="text-xs font-black text-slate-900 dark:text-white">
                  {lang === 'ur' ? 'مفت نیچرل وائس اسپیچ انجن فعال ہے (100% Free Smart TTS)' : 'Free Smart Browser Speech Engine Active'}
                </h5>
                <p className="text-[11px] text-muted">
                  {lang === 'ur'
                    ? 'رومن اردو، ہنگلش ("پر جائیں"، "کریں")، اردو، پشتو، عربی اور انگلش کے لیے فونیٹک صوتیات اور ایج / کروم نیچرل وائسز خودکار طور پر سیٹ ہیں۔ کسی پیڈ وائس API کی ضرورت نہیں۔'
                    : 'Phonetic normalization and Edge/Chrome South Asian Natural Voices active for Roman Urdu/Hinglish, Urdu, Pashto, Arabic & English.'}
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[10px] font-black shrink-0">
              {lang === 'ur' ? '✓ مفت و بغیر لاگت' : '✓ 100% Free & Fast'}
            </span>
          </div>

          {/* Groq Cloud LPU (Ultra-Fast Free Llama 3.3 70B) */}
          <div className="bg-surface-elevated/40 dark:bg-white/[0.02] border border-amber-500/30 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base">⚡</span>
                  <h4 className="text-sm font-black text-slate-900 dark:text-white">
                    {lang === 'ur' ? 'گروک کلاؤڈ AI کلید (Groq Llama 3.3 70B — مفت اور دنیا میں تیز ترین)' : 'Groq Cloud AI Key (Ultra-Fast Llama 3.3 70B — 100% Free)'}
                  </h4>
                </div>
                <p className="text-xs text-muted">
                  {lang === 'ur'
                    ? 'گروک پر فری اکاؤنٹ بنا کر مفت میں Llama 3.3 کی الٹرا فاسٹ API Key لگائیں۔'
                    : 'Get a free, generous rate-limit API Key from Groq Console for 500+ tok/sec responses.'}
                </p>
              </div>

              <a
                href="https://console.groq.com/keys"
                target="_blank"
                rel="noreferrer"
                className="text-xs font-bold text-amber-500 dark:text-amber-400 hover:underline flex items-center gap-1 shrink-0"
              >
                <span>🔑 {lang === 'ur' ? 'مفت Groq Key حاصل کریں' : 'Get Free Groq Key'}</span>
                <span>↗</span>
              </a>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1">
                <input
                  type={showGroqKey ? 'text' : 'password'}
                  value={groqApiKey}
                  onChange={(e) => setGroqApiKey(e.target.value)}
                  placeholder="gsk_..."
                  className="input pe-10 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowGroqKey(!showGroqKey)}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-xs text-muted hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  {showGroqKey ? '🙈' : '👁️'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => handleTestAI('groq')}
                disabled={aiTesting || !groqApiKey}
                className="px-4 py-2.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-600 dark:text-amber-300 border border-amber-500/30 text-xs font-black transition disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <span>⚡</span>
                <span>{aiTesting ? (lang === 'ur' ? 'ٹیسٹ ہو رہا ہے...' : 'Testing...') : (lang === 'ur' ? 'Groq ٹیسٹ کریں' : 'Test Groq')}</span>
              </button>
            </div>
          </div>

          {/* Gemini API Key Configuration Card */}
          <div className="bg-surface-elevated/40 dark:bg-white/[0.02] border border-line dark:border-white/10 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-black text-slate-900 dark:text-white">
                  {lang === 'ur' ? 'گوگل جیمنائی API کلید (Google Gemini 2.0 Flash)' : 'Google Gemini 2.0 Flash API Key'}
                </h4>
                <p className="text-xs text-muted">
                  {lang === 'ur'
                    ? 'گوگل اے آئی اسٹوڈیو سے حاصل کردہ مفت API Key یہاں درج کریں۔'
                    : 'Enter your free Google Gemini API Key from Google AI Studio.'}
                </p>
              </div>

              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noreferrer"
                className="text-xs font-bold text-violet-600 dark:text-violet-400 hover:underline flex items-center gap-1 shrink-0"
              >
                <span>🔑 {lang === 'ur' ? 'مفت Gemini Key حاصل کریں' : 'Get Free Gemini Key'}</span>
                <span>↗</span>
              </a>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1">
                <input
                  type={showApiKey ? 'text' : 'password'}
                  value={geminiApiKey}
                  onChange={(e) => setGeminiApiKey(e.target.value)}
                  placeholder="AIzaSy..."
                  className="input pe-10 font-mono text-xs"
                />
                <button
                  type="button"
                  onClick={() => setShowApiKey(!showApiKey)}
                  className="absolute end-2.5 top-1/2 -translate-y-1/2 text-xs text-muted hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  {showApiKey ? '🙈' : '👁️'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => handleTestAI('gemini')}
                disabled={aiTesting || !geminiApiKey}
                className="px-4 py-2.5 rounded-xl bg-violet-600/15 hover:bg-violet-600/25 text-violet-600 dark:text-violet-300 border border-violet-500/30 text-xs font-black transition disabled:opacity-40 flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <span>⚡</span>
                <span>{aiTesting ? (lang === 'ur' ? 'ٹیسٹ ہو رہا ہے...' : 'Testing...') : (lang === 'ur' ? 'Gemini ٹیسٹ کریں' : 'Test Gemini')}</span>
              </button>
            </div>

            {aiTestResult && (
              <div className={cx(
                "p-3 rounded-xl border text-xs font-bold flex items-center gap-2 animate-in fade-in",
                aiTestResult.ok
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                  : "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400"
              )}>
                <span>{aiTestResult.msg}</span>
              </div>
            )}
          </div>

          {/* AI Persona Selection */}
          <div className="space-y-3">
            <div>
              <h4 className="text-sm font-black text-slate-900 dark:text-white">
                {lang === 'ur' ? 'AI اسسٹنٹ کا انداز و کردار (Copilot Persona)' : 'AI Copilot Tone & Persona'}
              </h4>
              <p className="text-xs text-muted">
                {lang === 'ur'
                  ? 'منتخب کریں کہ AI آپ کے سوالات کا جواب کس انداز میں دے۔'
                  : 'Choose how the AI advisor speaks and structures financial answers.'}
              </p>
            </div>

            <div className="grid sm:grid-cols-3 gap-3">
              {[
                {
                  id: 'business_copilot',
                  icon: '📈',
                  titleEn: 'Smart Business Advisor',
                  titleUr: 'کاروباری مشیر و اسمارٹ مینیجر',
                  descEn: 'Balances profits, growth tips, stock planning & marketing ideas.',
                  descUr: 'منافع و گروتھ، اسٹاک پلاننگ اور کاروباری تجاویز پر مرکوز'
                },
                {
                  id: 'accountant',
                  icon: '🧮',
                  titleEn: 'Strict Financial Auditor',
                  titleUr: 'سخت مالیاتی آڈیٹر و اکاونٹنٹ',
                  descEn: 'Focuses on ledger reconciliations, cash accuracy, and zero discrepancy.',
                  descUr: 'کھاتہ لیجر، کیش تضادات اور سخت آڈٹ پر مرکوز'
                },
                {
                  id: 'urdu_munshi',
                  icon: '✍️',
                  titleEn: 'Traditional Munshi',
                  titleUr: 'دیسی منشی و تیز ترین مددگار',
                  descEn: 'Fast conversational Urdu/Roman Urdu responses for daily shopkeepers.',
                  descUr: 'روایتی دکاندار بھائیوں کے لیے تیز ترین اور آسان اردو انداز'
                }
              ].map((p) => {
                const isSelected = aiPersona === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setAiPersona(p.id)}
                    className={cx(
                      "p-4 rounded-2xl border text-start transition cursor-pointer flex flex-col justify-between space-y-2",
                      isSelected
                        ? "bg-violet-500/10 border-violet-500/40 shadow-sm ring-1 ring-violet-500/30 text-violet-900 dark:text-violet-200"
                        : "bg-surface-elevated/30 dark:bg-white/[0.02] border-line dark:border-white/10 text-muted hover:border-line-hover"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xl">{p.icon}</span>
                      {isSelected && (
                        <span className="w-2 h-2 rounded-full bg-violet-500 animate-pulse" />
                      )}
                    </div>
                    <div>
                      <h5 className="text-xs font-black text-slate-900 dark:text-white">
                        {lang === 'ur' ? p.titleUr : p.titleEn}
                      </h5>
                      <p className="text-[11px] text-muted line-clamp-2 mt-1">
                        {lang === 'ur' ? p.descUr : p.descEn}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Capabilities Grid */}
          <div className="bg-surface-elevated/20 dark:bg-white/[0.01] border border-line dark:border-white/10 rounded-2xl p-4 text-xs space-y-2">
            <h5 className="font-black text-slate-900 dark:text-white flex items-center gap-1.5">
              <span>⚡</span>
              <span>{lang === 'ur' ? 'فعال جدید صلاحیتیں (Active AI Capabilities):' : 'Active System Superpowers:'}</span>
            </h5>
            <div className="grid sm:grid-cols-2 gap-2 text-muted">
              <div className="flex items-center gap-1.5">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>{lang === 'ur' ? 'لائیو سیلز، منافع اور اخراجات کا فوری تجزیہ' : 'Real-time Sales, Profits & Expense Analytics'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>{lang === 'ur' ? 'کم اسٹاک کی پیشگی وارننگ اور ری آرڈر تجاویز' : 'Automatic Low Stock & Re-order Alerts'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>{lang === 'ur' ? 'مائیکروفون پر اردو و انگلش بول کر سوال پوچھنا' : 'Voice Typing via Web Speech API in Urdu & English'}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-emerald-500 font-bold">✓</span>
                <span>{lang === 'ur' ? 'سسٹم اسکرینز کے 1-کلک ایکشنز و نیویگیشن' : '1-Click Direct Screen Navigation & Action Shortcuts'}</span>
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-4 border-t border-line dark:border-white/10">
            <button
              type="submit"
              disabled={saving}
              className="btn btn-primary px-6 font-black text-xs cursor-pointer"
            >
              {saving ? (lang === 'ur' ? 'محفوظ ہو رہا ہے...' : 'Saving...') : (lang === 'ur' ? 'AI ترتیبات محفوظ کریں' : 'Save AI Settings')}
            </button>
          </div>
        </form>
      )}

      {/* BUSINESS */}
      {tab === 'business' && (
        <form onSubmit={saveBusiness} className="card p-6 space-y-6">
          {/* Business Model / Industry Profile Selector */}
          <div className="space-y-4 pb-6 border-b border-line dark:border-white/10">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <SectionTitle fontCls={fontCls}>
                  {lang === 'ur' ? 'کاروباری ماڈل و انڈسٹری کی نوعیت (Business Mode Switcher)' : 'Business Mode & Industry Switcher'}
                </SectionTitle>
                <p className="text-xs text-muted">
                  {lang === 'ur'
                    ? 'یہاں سے کسی بھی وقت اپنے کاروبار کا ماڈل تبدیل کریں۔ منتخب کردہ ماڈل کے مطابق تمام سائیڈبار ٹیبز، پی او ایس لے آؤٹ، کارٹ اور فیچرز خودکار لاگو ہو جائیں گے۔'
                    : 'Switch your active business mode anytime. The sidebar tabs, POS workflow, cart icons, and features dynamically adapt to your selected industry.'}
                </p>
              </div>
              <Badge tone="accent" className="self-start sm:self-auto font-mono text-xs uppercase px-3 py-1">
                {businessModel} ({pack})
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
              {BUSINESS_MODELS.map((bm) => {
                const isSelected = businessModel === bm.id || (pack === bm.pack && businessModel === bm.id);
                return (
                  <div
                    key={bm.id}
                    className={cx(
                      'p-4 rounded-2xl border text-start transition flex flex-col justify-between gap-3 relative',
                      isSelected
                        ? 'border-accent bg-accent/10 shadow-md ring-2 ring-accent/30 scale-[1.01]'
                        : 'border-line dark:border-white/10 hover:border-gray-300 dark:hover:border-white/20 bg-gray-50/50 dark:bg-white/[0.02]'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-3xl">{bm.icon}</span>
                      {isSelected ? (
                        <span className="text-[10px] font-black text-white px-2.5 py-0.5 rounded-full bg-emerald-600 shadow-xs">
                          {lang === 'ur' ? '✓ فعال ماڈل' : '✓ Active Mode'}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => switchBusinessSuite(bm)}
                          className="text-[11px] font-bold text-accent hover:underline cursor-pointer bg-accent/10 px-2 py-0.5 rounded-lg"
                        >
                          {lang === 'ur' ? 'تبدیل کریں ←' : 'Switch Mode →'}
                        </button>
                      )}
                    </div>
                    <div>
                      <h4 className={cx('font-black text-sm text-[#111418] dark:text-gray-100', fontCls)}>
                        {lang === 'ur' ? bm.titleUr : bm.titleEn}
                      </h4>
                      <p className={cx('text-xs text-muted mt-1 leading-relaxed', fontCls)}>
                        {lang === 'ur' ? bm.descUr : bm.descEn}
                      </p>
                    </div>
                    {!isSelected && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => switchBusinessSuite(bm)}
                        className="!min-h-[32px] !py-1 !text-xs font-bold w-full mt-1"
                      >
                        {lang === 'ur' ? `یہ ماڈل منتخب کریں` : `Activate ${bm.titleEn.split(/[ ,&]/)[0]}`}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Theme Color, Language & Display Mode */}
          <div className="space-y-4 pb-6 border-b border-line dark:border-white/10">
            <SectionTitle fontCls={fontCls}>
              {lang === 'ur' ? 'تھیم، سسٹم زبان و ڈسپلے موڈ (Theme & Language)' : 'Theme, Language & Display Mode'}
            </SectionTitle>

            <div className="grid sm:grid-cols-2 gap-4">
              {/* Language Selector */}
              <div className="p-4 bg-gray-50 dark:bg-white/5 rounded-2xl border border-line dark:border-white/10 space-y-2 sm:col-span-2">
                <label className="text-sm font-bold text-gray-800 dark:text-gray-200 block">
                  {lang === 'ur' ? 'سسٹم کی زبان (Language)' : 'System Language'}
                </label>
                <p className="text-xs text-muted">
                  {lang === 'ur' ? 'انگریزی یا اردو رسم الخط بمع دائیں سے بائیں (RTL) لے آؤٹ' : lang === 'ur-roman' ? 'English, Roman Urdu ya Urdu script — Roman Urdu LTR layout me rehta hai' : 'Switch between English, Roman Urdu and Urdu script (RTL)'}
                </p>
                <div className="grid grid-cols-3 gap-3 pt-1 max-w-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setLang('en');
                      localStorage.setItem('shopigo_lang', 'en');
                      toast.success('Language changed to English');
                    }}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-2 ${
                      lang === 'en'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-black ring-2 ring-emerald-500/30'
                        : 'border-line dark:border-white/10 text-muted hover:text-foreground'
                    }`}
                  >
                    <span>🇺🇸/🇬🇧</span>
                    <span>English</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLang('ur-roman');
                      localStorage.setItem('shopigo_lang', 'ur-roman');
                      toast.success('Zuban Roman Urdu me badal gayi');
                    }}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-2 ${
                      lang === 'ur-roman'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-black ring-2 ring-emerald-500/30'
                        : 'border-line dark:border-white/10 text-muted hover:text-foreground'
                    }`}
                  >
                    <span>🇵🇰</span>
                    <span>Roman Urdu</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLang('ur');
                      localStorage.setItem('shopigo_lang', 'ur');
                      toast.success('زبان اردو میں تبدیل ہو گئی');
                    }}
                    className={`py-2 px-3 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-2 ${
                      lang === 'ur'
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-black ring-2 ring-emerald-500/30'
                        : 'border-line dark:border-white/10 text-muted hover:text-foreground'
                    }`}
                  >
                    <span>🇵🇰</span>
                    <span>اردو (Urdu)</span>
                  </button>
                </div>
              </div>

              {/* Display Localization Style (Worldwide Pure English vs Bilingual Pakistan) */}
              <div className="p-4 bg-gray-50 dark:bg-white/5 rounded-2xl border border-line dark:border-white/10 space-y-2 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-bold text-gray-800 dark:text-gray-200 block">
                    {lang === 'ur' ? 'انٹرنیشنل بمقابلہ پاکستانی انداز (Localization Style)' : 'Display & Localization Style (Worldwide vs. Bilingual)'}
                  </label>
                  <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 uppercase">
                    Mode: {lang === 'ur-roman' ? 'Roman Urdu' : displayMode}
                  </span>
                </div>
                <p className="text-xs text-muted">
                  {lang === 'ur'
                    ? 'عالمی استعمال کے لیے خالص انگلش منتخب کریں تاکہ کسی بھی سکرین، ٹیب یا پرنٹ پر کوئی اردو لفظ نہ آئے'
                    : 'Choose Pure International English for global standard (zero Urdu on screens or receipts)'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDisplayMode('international');
                      toast.success('Pure International English activated (Worldwide standard)');
                    }}
                    className={`p-3 rounded-xl border text-start transition flex flex-col justify-between cursor-pointer ${
                      lang === 'en' && displayMode === 'international'
                        ? 'border-emerald-500 ring-2 ring-emerald-500/40 bg-emerald-500/10'
                        : 'border-line dark:border-white/15 hover:border-gray-300 dark:hover:border-white/30 bg-white dark:bg-slate-900/80'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-lg">🌐</span>
                      {lang === 'en' && displayMode === 'international' && <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">✓ Active</span>}
                    </div>
                    <div className="mt-1">
                      <span className="text-xs font-bold block text-slate-900 dark:text-white">Pure International English</span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-300 block">Worldwide: 100% English only</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDisplayMode('bilingual');
                      toast.success('Bilingual Pakistan mode activated (English + Urdu)');
                    }}
                    className={`p-3 rounded-xl border text-start transition flex flex-col justify-between cursor-pointer ${
                      lang === 'en' && displayMode === 'bilingual'
                        ? 'border-emerald-500 ring-2 ring-emerald-500/40 bg-emerald-500/10'
                        : 'border-line dark:border-white/15 hover:border-gray-300 dark:hover:border-white/30 bg-white dark:bg-slate-900/80'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-lg">🇵🇰</span>
                      {lang === 'en' && displayMode === 'bilingual' && <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">✓ Active</span>}
                    </div>
                    <div className="mt-1">
                      <span className="text-xs font-bold block text-slate-900 dark:text-white">Bilingual Pakistan</span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-300 block font-urdu">انگریزی مع اردو بریکٹ رہنمائی</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setDisplayMode('urdu');
                      toast.success('مکمل اردو انٹرفیس فعال ہو گیا');
                    }}
                    className={`p-3 rounded-xl border text-start transition flex flex-col justify-between cursor-pointer ${
                      lang === 'ur'
                        ? 'border-emerald-500 ring-2 ring-emerald-500/40 bg-emerald-500/10'
                        : 'border-line dark:border-white/15 hover:border-gray-300 dark:hover:border-white/30 bg-white dark:bg-slate-900/80'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-lg">🕌</span>
                      {lang === 'ur' && <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">✓ Active</span>}
                    </div>
                    <div className="mt-1">
                      <span className="text-xs font-bold block text-slate-900 dark:text-white font-urdu">مکمل اردو (RTL)</span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-300 block font-urdu">خالص اردو لے آؤٹ و پرنٹس</span>
                    </div>
                  </button>
                </div>
              </div>

              {/* Theme Modes */}
              <div className="p-4 bg-gray-50 dark:bg-white/5 rounded-2xl border border-line dark:border-white/10 space-y-2 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <label className="text-sm font-bold text-gray-800 dark:text-gray-200 block">
                    {lang === 'ur' ? 'تھیم اور رنگ کا انتخاب (Theme Palette)' : 'Theme Palette & Display Mode'}
                  </label>
                  <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400 uppercase">
                    Active: {theme}
                  </span>
                </div>
                <p className="text-xs text-muted">
                  {lang === 'ur' ? 'دکان یا کاؤنٹر کے مطابق پسندیدہ تھیم منتخب کریں' : 'Choose your preferred visual theme for day or night shifts'}
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-2">
                  {themes.map((th) => (
                    <button
                      key={th.id}
                      type="button"
                      onClick={() => {
                        setTheme(th.id);
                        toast.success(`${th.label} theme activated`);
                      }}
                      className={`p-3 rounded-xl border text-start transition relative flex flex-col justify-between h-20 ${
                        theme === th.id
                          ? 'border-emerald-500 ring-2 ring-emerald-500/40 bg-emerald-500/10 shadow-md'
                          : 'border-line dark:border-white/10 hover:border-gray-300 dark:hover:border-white/30 bg-card'
                      }`}
                      style={{ borderLeftColor: th.border, borderLeftWidth: '5px' }}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className="text-lg">{th.icon}</span>
                        <span
                          className="w-3.5 h-3.5 rounded-full border border-white/20 shadow-sm"
                          style={{ backgroundColor: th.color }}
                        />
                      </div>
                      <div>
                        <span className="text-xs font-bold block text-foreground truncate leading-tight">
                          {th.label}
                        </span>
                        <span className="text-[10px] text-muted block font-urdu">
                          {th.labelUr}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Store Logo & Brand Identity */}
          <div className="space-y-4 pb-6 border-b border-line dark:border-white/10">
            <SectionTitle fontCls={fontCls}>
              {lang === 'ur' ? 'کاروباری مونوگرام و برانڈ لوگو (Store Logo)' : 'Store Logo & Brand Identity'}
            </SectionTitle>
            <div className="p-4 bg-gray-50 dark:bg-white/5 rounded-2xl border border-line dark:border-white/10">
              <Field label={lang === 'ur' ? 'دکان / کاروبار کا مونوگرام / لوگو' : 'Store / Business Logo'}>
                <ImageUpload
                  downscale
                  value={storeLogo}
                  onChange={async (val) => {
                    const cleanVal = val || '';
                    setStoreLogo(cleanVal);
                    localStorage.setItem('shopigo_store_logo', cleanVal);
                    try {
                      await api('/api/settings', { method: 'PUT', body: { logo_url: cleanVal, store_logo: cleanVal } });
                      window.dispatchEvent(new CustomEvent('shopigo_settings_updated'));
                    } catch {}
                  }}
                  label={lang === 'ur' ? 'لوگو تصویر اپلوڈ کریں' : 'Upload Store Logo'}
                  hint={lang === 'ur' ? 'PNG, JPG یا WEBP — بڑی تصویر خود بخود 1024px تک چھوٹی ہو جائے گی (ٹاپ بار، لاگ ان سکرین اور رسیدوں پر ظاہر ہوگا)' : 'PNG, JPG or WEBP — large images auto-downscale to 1024px (Topbar, Login screen, Invoices & Receipts)'}
                />
              </Field>
              {storeLogo && (
                <>
                  <div className="mt-4">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-bold text-foreground">
                        {lang === 'ur' ? 'لوگو کا سائز (Scale)' : 'Logo Size (Scale)'}
                      </span>
                      <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">{logoScale}%</span>
                    </div>
                    <input
                      type="range"
                      min="50"
                      max="200"
                      step="5"
                      value={logoScale}
                      onChange={(e) => persistLogoScale(e.target.value)}
                      className="w-full accent-emerald-500 cursor-pointer"
                      aria-label={lang === 'ur' ? 'لوگو کا سائز' : 'Logo scale'}
                    />
                    <div className="flex justify-between text-[10px] text-muted font-mono">
                      <span>50%</span><span>100%</span><span>200%</span>
                    </div>
                    {/* Live previews at the chosen scale */}
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <div className="p-3 rounded-xl bg-white border border-line text-center">
                        <div className="flex justify-center items-center min-h-[52px]">
                          <img
                            src={assetUrl(storeLogo)}
                            alt=""
                            className="object-contain"
                            style={{ height: scaledLogoDims(150, 48, logoScale).height, maxWidth: scaledLogoDims(150, 48, logoScale).width }}
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                        </div>
                        <div className="text-[10px] text-muted mt-1">{lang === 'ur' ? 'رسید (80mm) پیش نظارہ' : 'Receipt (80mm) preview'}</div>
                      </div>
                      <div className="p-3 rounded-xl bg-white dark:bg-slate-900 border border-line dark:border-white/10">
                        <div className="flex items-center gap-2 min-h-[52px]">
                          <img
                            src={assetUrl(storeLogo)}
                            alt=""
                            className="object-contain rounded-lg shrink-0"
                            style={{ height: Math.min(52, scaledLogoDims(40, 40, logoScale).height), maxWidth: scaledLogoDims(120, 40, logoScale).width }}
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                          <span className="text-sm font-extrabold truncate">{storeName || 'Shopigo'}</span>
                        </div>
                        <div className="text-[10px] text-muted mt-1">{lang === 'ur' ? 'سائڈ بار پیش نظارہ' : 'Sidebar preview'}</div>
                      </div>
                    </div>
                  </div>
                  <div className="mt-3 flex items-center justify-between">
                    <span className="text-xs text-success font-semibold flex items-center gap-1.5">
                      <span>✓</span> {lang === 'ur' ? 'لوگو محفوظ ہے' : 'Custom logo active'}
                    </span>
                    <button
                      type="button"
                      onClick={async () => {
                        setStoreLogo('');
                        localStorage.removeItem('shopigo_store_logo');
                        try {
                          await api('/api/settings', { method: 'PUT', body: { logo_url: '', store_logo: '' } });
                          window.dispatchEvent(new CustomEvent('shopigo_settings_updated'));
                        } catch {}
                      }}
                      className="text-xs text-danger hover:underline font-bold cursor-pointer"
                    >
                      {lang === 'ur' ? 'لوگو ہٹائیں' : 'Remove Logo'}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Sidebar Background (Appearance / Branding) */}
          <div className="space-y-4 pb-6 border-b border-line dark:border-white/10">
            <SectionTitle fontCls={fontCls}>{t('cfg.sidebarBg.title')}</SectionTitle>
            <div className="p-4 bg-gray-50 dark:bg-white/5 rounded-2xl border border-line dark:border-white/10 space-y-4">
              <p className="text-xs text-muted">{t('cfg.sidebarBg.desc')}</p>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {[
                  { id: 'default', labelKey: 'cfg.sidebarBg.default', icon: '🌾' },
                  { id: 'custom_image', labelKey: 'cfg.sidebarBg.custom', icon: '🎨' },
                  { id: 'logo', labelKey: 'cfg.sidebarBg.logo', icon: '🖼️' },
                  { id: 'brand', labelKey: 'cfg.sidebarBg.brand', icon: '🔤' },
                  { id: 'none', labelKey: 'cfg.sidebarBg.none', icon: '🪟' },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => persistSidebarBg({ mode: m.id })}
                    className={cx(
                      'p-2.5 rounded-xl border text-center transition cursor-pointer flex flex-col items-center gap-1',
                      sidebarBgMode === m.id
                        ? 'border-accent bg-accent/15 ring-2 ring-accent/30 font-black'
                        : 'border-line dark:border-white/10 hover:border-accent font-semibold text-xs'
                    )}
                  >
                    <span className="text-xl">{m.icon}</span>
                    <span className="text-[11px] leading-tight">{t(m.labelKey)}</span>
                  </button>
                ))}
              </div>

              {sidebarBgMode === 'custom_image' && (
                <Field label={t('cfg.sidebarBg.customLabel')}>
                  <ImageUpload
                    downscale
                    value={sidebarBgImage}
                    onChange={(val) => persistSidebarBg({ image: val || '' })}
                    label={t('cfg.sidebarBg.upload')}
                    removeLabel={t('cfg.sidebarBg.removeImage')}
                    hint={t('cfg.sidebarBg.uploadHint')}
                  />
                  {!sidebarBgImage && (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold mt-2">{t('cfg.sidebarBg.customMissing')}</p>
                  )}
                </Field>
              )}

              {sidebarBgMode === 'logo' && (
                <p className={cx('text-[11px] font-semibold', storeLogo ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400')}>
                  {storeLogo ? t('cfg.sidebarBg.logoReady') : t('cfg.sidebarBg.logoMissing')}
                </p>
              )}
              {sidebarBgMode === 'brand' && (
                <p className="text-[11px] text-muted font-semibold">{t('cfg.sidebarBg.brandHint')}</p>
              )}
              {sidebarBgMode === 'none' && (
                <p className="text-[11px] text-muted font-semibold">{t('cfg.sidebarBg.noneHint')}</p>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-foreground">{t('cfg.sidebarBg.visibility')}</span>
                  <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">{sidebarBgVisibility}%</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  value={sidebarBgVisibility}
                  onChange={(e) => persistSidebarBg({ visibility: e.target.value })}
                  className="w-full accent-emerald-500 cursor-pointer"
                  aria-label={t('cfg.sidebarBg.visibility')}
                />
                <div className="flex justify-between text-[10px] text-muted font-mono">
                  <span>0%</span><span>50%</span><span>100%</span>
                </div>
                <p className="text-[11px] text-muted mt-1">{t('cfg.sidebarBg.visibilityHint')}</p>
              </div>

              {/* Live mini-sidebar preview */}
              <div>
                <div className="text-[10px] text-muted mb-1.5 font-bold uppercase tracking-wider">{t('cfg.sidebarBg.preview')}</div>
                <div
                  className="sidebar-art preserve-dark dark relative overflow-hidden rounded-2xl h-80 w-60 max-w-full flex flex-col select-none"
                  data-sidebar-bg-mode={sidebarBgPreview.effectiveMode}
                  style={sidebarBgPreviewStyle}
                >
                  {sidebarBgPreview.showBrand && (
                    <div className="sidebar-brand-watermark" style={{ opacity: sidebarBgPreview.brandOpacity }} aria-hidden="true">
                      {sidebarBgPreview.brandName}
                    </div>
                  )}
                  <div className="sidebar-glass-strip flex items-center gap-2.5 px-3 h-14 border-b border-slate-800/80 shrink-0">
                    {storeLogo ? (
                      <img src={assetUrl(storeLogo)} alt="" className="w-9 h-9 rounded-xl object-contain bg-white shrink-0" onError={(e) => { e.currentTarget.style.display = 'none'; }} />
                    ) : (
                      <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-emerald-600 to-teal-500 text-slate-950 font-black flex items-center justify-center shrink-0">⚡</div>
                    )}
                    <span className="text-sm font-extrabold text-white truncate">{storeName || 'Shopigo'}</span>
                  </div>
                  <div className="flex-1 px-3 py-3 space-y-1.5">
                    {[t('nav.dashboard'), t('nav.pos'), t('nav.products'), t('nav.settings')].map((label, i) => (
                      <div
                        key={label}
                        className={cx(
                          'px-3 py-2 rounded-xl text-[12px] font-bold truncate',
                          i === 0 ? 'sidebar-tab-active border border-emerald-500' : 'nav-item-inactive'
                        )}
                      >
                        {label}
                      </div>
                    ))}
                  </div>
                  <div className="sidebar-glass-strip border-t border-slate-800/80 p-3 shrink-0">
                    <div className="text-[10px] font-mono text-slate-400">MBA Software Hub</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Business Name, Address & Contact */}
          <div className="space-y-4 pb-6 border-b border-line dark:border-white/10">
            <SectionTitle fontCls={fontCls}>
              {lang === 'ur' ? 'دکان و ادارے کی معلومات' : 'Business Profile & Contact Info'}
            </SectionTitle>
            <Field label={t('set.storeName')} hint={lang === 'ur' ? 'یہ نام لاگ ان سکرین، ٹاپ بار اور تمام رسیدوں پر پرنٹ ہوگا' : 'This name appears on the Login screen, Topbar, Reports, and Receipts'}>
              <Input value={storeName} onChange={(e) => setStoreName(e.target.value)} placeholder="e.g. Al-Madina Supermarket & Traders" />
            </Field>
            <Field label={t('cfg.address')}>
              <Input value={storeAddress} onChange={(e) => setStoreAddress(e.target.value)} placeholder="e.g. Main Bazar, Shop #12, Lahore, Pakistan" />
            </Field>
            <div className="grid sm:grid-cols-3 gap-4">
              <Field label={t('cfg.phone')}>
                <Input value={storePhone} onChange={(e) => setStorePhone(e.target.value)} inputMode="tel" className="font-mono" dir="ltr" placeholder="0300-1234567" />
              </Field>
              <Field label={lang === 'ur' ? 'واٹس ایپ بزنس نمبر' : 'WhatsApp Number'}>
                <Input
                  value={storeWhatsapp}
                  onChange={(e) => setStoreWhatsapp(e.target.value)}
                  inputMode="tel"
                  className="font-mono"
                  dir="ltr"
                  placeholder="923001234567"
                />
              </Field>
              {/* Currency Selector with Quick Presets */}
              <Field label={t('set.currency')} hint={lang === 'ur' ? 'سافٹ ویئر کی کرنسی کا ماڈل' : 'System-wide currency symbol'}>
                <div className="flex gap-2 items-center">
                  <Select
                    value={['PKR', 'USD', 'EUR', 'GBP', 'SAR', 'AED'].includes(currency) ? currency : 'OTHER'}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val !== 'OTHER') {
                        setCurrency(val);
                        localStorage.setItem('shopigo_currency', val);
                        if (val !== 'PKR') {
                          setDisplayMode('international');
                          toast.success(`${val} Currency: Auto-switched to Pure International English`);
                        }
                      }
                    }}
                    className="flex-1"
                  >
                    <option value="PKR">PKR - Pakistani Rupee (Rs / روپیہ)</option>
                    <option value="USD">USD - US Dollar ($)</option>
                    <option value="EUR">EUR - Euro (€)</option>
                    <option value="GBP">GBP - British Pound (£)</option>
                    <option value="SAR">SAR - Saudi Riyal (ر.س)</option>
                    <option value="AED">AED - UAE Dirham (د.إ)</option>
                    <option value="OTHER">Custom Currency Symbol</option>
                  </Select>
                  {!['PKR', 'USD', 'EUR', 'GBP', 'SAR', 'AED'].includes(currency) && (
                    <Input
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                      placeholder="Symbol"
                      className="w-28 font-mono font-bold"
                      maxLength={8}
                    />
                  )}
                </div>
              </Field>
            </div>

            {/* Worldwide Regional Settings */}
            <div className="p-4 bg-blue-50 dark:bg-blue-900/10 rounded-2xl border border-blue-200 dark:border-blue-800/40 space-y-3">
              <div className="flex items-center gap-2">
                <span className="text-base">🌐</span>
                <span className="text-sm font-bold text-gray-800 dark:text-gray-200">
                  {lang === 'ur' ? 'بین الاقوامی ترتیبات (Worldwide Regional Setup)' : 'Worldwide Regional Setup'}
                </span>
              </div>
              <p className="text-xs text-muted">
                {lang === 'ur'
                  ? 'ملک منتخب کریں — واٹس ایپ ڈائلنگ کوڈ خودکار سیٹ ہوگا۔'
                  : 'Select your country to auto-set the WhatsApp dialing code for customer messages.'}
              </p>
              <div className="grid sm:grid-cols-2 gap-4">
                {/* Country Quick Preset */}
                <Field label={lang === 'ur' ? 'ملک / خطہ (Country Preset)' : 'Country / Region Preset'}>
                  <Select
                    value={countryCode}
                    onChange={(e) => {
                      const v = e.target.value;
                      setCountryCode(v);
                      localStorage.setItem('shopigo_country_code', v);
                      const PRESETS = {
                        PK: { code: '92', currency: 'PKR', taxName: 'GST', name: '🇵🇰 Pakistan' },
                        US: { code: '1',  currency: 'USD', taxName: 'Sales Tax', name: '🇺🇸 United States' },
                        GB: { code: '44', currency: 'GBP', taxName: 'VAT', name: '🇬🇧 United Kingdom' },
                        AE: { code: '971', currency: 'AED', taxName: 'VAT', name: '🇦🇪 UAE' },
                        SA: { code: '966', currency: 'SAR', taxName: 'VAT', name: '🇸🇦 Saudi Arabia' },
                        EU: { code: '49', currency: 'EUR', taxName: 'VAT', name: '🇪🇺 Europe (Germany)' },
                        CA: { code: '1', currency: 'CAD', taxName: 'GST/HST', name: '🇨🇦 Canada' },
                        AU: { code: '61', currency: 'AUD', taxName: 'GST', name: '🇦🇺 Australia' },
                        BD: { code: '880', currency: 'BDT', taxName: 'VAT', name: '🇧🇩 Bangladesh' },
                        IN: { code: '91', currency: 'INR', taxName: 'GST', name: '🇮🇳 India' },
                        OM: { code: '968', currency: 'OMR', taxName: 'VAT', name: '🇴🇲 Oman' },
                        QA: { code: '974', currency: 'QAR', taxName: 'VAT', name: '🇶🇦 Qatar' },
                        KW: { code: '965', currency: 'KWD', taxName: 'VAT', name: '🇰🇼 Kuwait' },
                      };
                      if (!v || !PRESETS[v]) return;
                      const p = PRESETS[v];
                      setCountryPhoneCode(p.code);
                      setTaxName(p.taxName);
                      localStorage.setItem('shopigo_country_phone_code', p.code);
                      localStorage.setItem('shopigo_tax_name', p.taxName);
                      // Currency
                      if (['PKR','USD','EUR','GBP','SAR','AED'].includes(p.currency)) {
                        setCurrency(p.currency);
                        localStorage.setItem('shopigo_currency', p.currency);
                      }
                      toast.success(`${p.name} preset applied — Dialing +${p.code}, Tax: ${p.taxName}`);
                    }}
                  >
                    <option value="">— Select country to auto-fill —</option>
                    <option value="PK">🇵🇰 Pakistan (+92 / PKR / GST)</option>
                    <option value="US">🇺🇸 United States (+1 / USD / Sales Tax)</option>
                    <option value="GB">🇬🇧 United Kingdom (+44 / GBP / VAT)</option>
                    <option value="AE">🇦🇪 UAE (+971 / AED / VAT)</option>
                    <option value="SA">🇸🇦 Saudi Arabia (+966 / SAR / VAT)</option>
                    <option value="EU">🇪🇺 Europe (+49 / EUR / VAT)</option>
                    <option value="CA">🇨🇦 Canada (+1 / CAD / GST)</option>
                    <option value="AU">🇦🇺 Australia (+61 / AUD / GST)</option>
                    <option value="BD">🇧🇩 Bangladesh (+880 / BDT / VAT)</option>
                    <option value="IN">🇮🇳 India (+91 / INR / GST)</option>
                    <option value="OM">🇴🇲 Oman (+968 / OMR / VAT)</option>
                    <option value="QA">🇶🇦 Qatar (+974 / QAR / VAT)</option>
                    <option value="KW">🇰🇼 Kuwait (+965 / KWD / VAT)</option>
                  </Select>
                </Field>
                {/* WhatsApp Country Dialing Code */}
                <Field
                  label={lang === 'ur' ? 'واٹس ایپ ڈائلنگ کوڈ (بغیر +)' : 'WhatsApp Dialing Code (no +)'}
                  hint={lang === 'ur' ? 'مثال: پاکستان 92، UAE 971، UK 44' : 'e.g. 92 for PK, 971 for UAE, 44 for UK, 1 for US'}
                >
                  <Input
                    value={countryPhoneCode}
                    onChange={(e) => {
                      const v = e.target.value.replace(/\D/g, '');
                      setCountryPhoneCode(v);
                      localStorage.setItem('shopigo_country_phone_code', v);
                    }}
                    placeholder="92"
                    className="font-mono font-bold w-32"
                    dir="ltr"
                    maxLength={4}
                    inputMode="numeric"
                  />
                </Field>
              </div>
            </div>
          </div>

          {/* Electronic Card Machine & POS Terminal Settings */}
          <div className="space-y-4 pb-6 border-b border-line dark:border-white/10">
            <SectionTitle fontCls={fontCls}>
              {lang === 'ur' ? 'کارڈ سوائپ مشین و ڈیجیٹل پیمنٹ ترتیبات' : 'Card POS Machine & Terminal Settings'}
            </SectionTitle>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label={lang === 'ur' ? 'بینک پی او ایس ٹرمینل شناخت / نام' : 'POS Card Terminal Machine ID'} hint="e.g. Alfalah POS #01 / Meezan Merchant 8802">
                <Input
                  value={cardTerminalId}
                  onChange={(e) => setCardTerminalId(e.target.value)}
                  placeholder="POS-01"
                  className="font-mono"
                />
              </Field>
              <Field label={lang === 'ur' ? 'کارڈ سرچارج / فیس فیصد (اختیاری)' : 'Card Surcharge % (Optional)'} hint="Default 0% (No extra charge)">
                <div className="flex items-center gap-2">
                  <Input
                    type="number"
                    min="0"
                    max="10"
                    step="0.1"
                    value={cardSurcharge}
                    onChange={(e) => setCardSurcharge(e.target.value)}
                    placeholder="0"
                    className="font-mono w-28 text-end"
                  />
                  <span className="text-sm font-bold text-muted">%</span>
                </div>
              </Field>
            </div>
            <div className="flex items-center gap-3 pt-1">
              <span className="text-xs text-muted font-bold">{lang === 'ur' ? 'سپورٹڈ کارڈ نیٹ ورکس:' : 'Supported Card Networks:'}</span>
              <div className="flex gap-2 flex-wrap">
                {['Visa', 'Mastercard', 'PayPak', 'UnionPay'].map((net) => (
                  <span key={net} className="px-2 py-0.5 rounded-md bg-slate-200 dark:bg-slate-800 text-[10px] font-black font-mono text-slate-700 dark:text-slate-300">
                    {net}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* Loyalty Points Settings */}
          <div className="space-y-4 pb-6 border-b border-line dark:border-white/10">
            <SectionTitle fontCls={fontCls}>
              {lang === 'ur' ? 'لائلٹی پوائنٹس ترتیبات' : 'Loyalty Points Settings'}
            </SectionTitle>
            <Toggle
              checked={loyaltyEnabled}
              onChange={setLoyaltyEnabled}
              label={lang === 'ur' ? 'لائلٹی پوائنٹس فعال کریں' : 'Enable loyalty points'}
            />
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label={lang === 'ur' ? 'کمانے کی شرح (روپے فی پوائنٹ)' : 'Earn rate (Rs per point)'} hint={lang === 'ur' ? 'مثلاً 100 = ہر 100 روپے کی فروخت پر 1 پوائنٹ' : 'e.g. 100 = 1 point per Rs 100 sale'}>
                <Input
                  type="number"
                  min="1"
                  step="1"
                  value={loyaltyRate}
                  onChange={(e) => setLoyaltyRate(e.target.value)}
                  disabled={!loyaltyEnabled}
                  className="font-mono w-32 text-end"
                  dir="ltr"
                />
              </Field>
              <Field label={lang === 'ur' ? 'پوائنٹ کی قیمت (روپے)' : 'Point value (Rs)'} hint={lang === 'ur' ? 'چھڑانے پر 1 پوائنٹ = اتنے روپے رعایت' : '1 redeemed point = this many Rs discount'}>
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={loyaltyPointValue}
                  onChange={(e) => setLoyaltyPointValue(e.target.value)}
                  disabled={!loyaltyEnabled}
                  className="font-mono w-32 text-end"
                  dir="ltr"
                />
              </Field>
              <Field label={lang === 'ur' ? 'کم از کم چھڑانے کے پوائنٹس' : 'Minimum points to redeem'} hint={lang === 'ur' ? '0 = کوئی کم از کم حد نہیں' : '0 = no minimum'}>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={loyaltyMinRedeem}
                  onChange={(e) => setLoyaltyMinRedeem(e.target.value)}
                  disabled={!loyaltyEnabled}
                  className="font-mono w-32 text-end"
                  dir="ltr"
                />
              </Field>
              <Field label={lang === 'ur' ? 'پوائنٹس کی میعاد (دن)' : 'Points expiry (days)'} hint={lang === 'ur' ? '0 = پوائنٹس کبھی ختم نہیں ہوتے' : '0 = points never expire'}>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={loyaltyExpiryDays}
                  onChange={(e) => setLoyaltyExpiryDays(e.target.value)}
                  disabled={!loyaltyEnabled}
                  className="font-mono w-32 text-end"
                  dir="ltr"
                />
              </Field>
            </div>
          </div>

          <Button type="submit" disabled={saving} className="!min-h-[48px] !text-base font-bold">
            {saving ? '…' : (lang === 'ur' ? 'تمام کاروباری ترتیبات محفوظ کریں' : t('set.save'))}
          </Button>
        </form>
      )}

      {/* RECEIPT & CASH MEMO */}
      {tab === 'receipt' && (
        <form onSubmit={saveReceipt} className="card p-6 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 border-b border-line dark:border-white/10">
            <div>
              <SectionTitle fontCls={fontCls}>
                {lang === 'ur' ? 'رسید، کیش میمو و کمرشل انوائس لے آؤٹ' : 'Receipt, Cash Memo & Commercial Invoice Layout'}
              </SectionTitle>
              <p className="text-xs text-muted">
                {lang === 'ur'
                  ? 'کاؤنٹر تھرمل پرچی یا کمرشل ہول سیل کیش میمو منتخب کریں۔ مختلف کاروباروں (ہول سیل، ہارڈویئر، گروسری، گارمنٹس) کے مطابق ٹیبل کے کالمز آن یا آف کریں۔'
                  : 'Configure 80mm thermal receipts or commercial A4/A5 Cash Memos. Customize table columns and sections to fit Wholesale, Hardware, Grocery, Garments, or custom shops.'}
              </p>
            </div>
            <Badge tone="accent" className="self-start sm:self-auto font-mono text-xs uppercase px-3 py-1">
              {paperSize === 'A4' ? 'A4 Cash Memo' : '80mm Thermal'}
            </Badge>
          </div>

          {/* 1. DOCUMENT TEMPLATE / PAPER SIZE SELECTOR */}
          <div className="space-y-3 pb-5 border-b border-line dark:border-white/10">
            <label className={cx('text-xs font-bold uppercase tracking-wider text-muted font-mono block', fontCls)}>
              {lang === 'ur' ? '۱۔ پرنٹ فارمیٹ و پیپر سائز کا انتخاب' : '1. Print Format & Paper Size Selection'}
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setPaperSize('80mm')}
                className={cx(
                  'p-4 rounded-2xl border text-start transition flex items-start gap-3 cursor-pointer',
                  paperSize === '80mm'
                    ? 'border-accent bg-accent/10 ring-2 ring-accent/30 shadow-sm'
                    : 'border-line dark:border-white/10 hover:border-gray-300 dark:hover:border-white/20'
                )}
              >
                <span className="text-2xl p-2 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0">🧾</span>
                <div>
                  <div className="font-bold text-sm text-slate-900 dark:text-white">
                    {lang === 'ur' ? '80mm تھرمل کاؤنٹر پرچی' : '80mm Thermal Receipt'}
                  </div>
                  <p className="text-[11px] text-muted mt-0.5 leading-snug">
                    {lang === 'ur'
                      ? 'چھوٹے تھرمل رول پرنٹر کے لیے تیز رفتار رسید (گروسری، کیفے، بیکری)'
                      : 'Compact roll printer slip for high-speed retail checkout counters'}
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setPaperSize('A4')}
                className={cx(
                  'p-4 rounded-2xl border text-start transition flex items-start gap-3 cursor-pointer',
                  paperSize === 'A4'
                    ? 'border-accent bg-accent/10 ring-2 ring-accent/30 shadow-sm'
                    : 'border-line dark:border-white/10 hover:border-gray-300 dark:hover:border-white/20'
                )}
              >
                <span className="text-2xl p-2 rounded-xl bg-slate-100 dark:bg-slate-800 shrink-0">📄</span>
                <div>
                  <div className="font-bold text-sm text-slate-900 dark:text-white">
                    {lang === 'ur' ? 'کمرشل کیش میمو / انوائس (A4 / A5)' : 'Commercial Cash Memo / Invoice (A4 / A5)'}
                  </div>
                  <p className="text-[11px] text-muted mt-0.5 leading-snug">
                    {lang === 'ur'
                      ? 'مکمل بارڈرڈ کیش میمو جس میں ڈسٹری بیوٹر، کسٹمر، کارٹن، بونص اور دستخط شامل ہیں'
                      : 'Full bordered distribution Cash Memo with SKU, CTN, Box, Bonus, TP, NP & Signatures'}
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* SLIP HEADER: Logo / Brand Name / Custom Image at the top of the slip */}
          <div className="space-y-3 pb-5 border-b border-line dark:border-white/10">
            <div>
              <label className={cx('text-xs font-bold uppercase tracking-wider text-muted font-mono block', fontCls)}>
                {lang === 'ur' ? 'پرچی کا اوپری حصہ (Slip Header)' : 'Slip Header — Top of Billing Slip'}
              </label>
              <p className="text-[11px] text-muted mt-0.5">
                {lang === 'ur'
                  ? 'تھرمل پرچی اور کیش میمو کے اوپر لوگو، برانڈ نام یا کسٹم تصویر منتخب کریں۔ نام اور لوگو کا سائز بڑا بھی کر سکتے ہیں۔'
                  : 'Choose what prints at the top of the thermal slip and cash memo: logo, brand name, both, or a custom image. Name and logo can be enlarged.'}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {[
                { id: 'logo', en: 'Logo Only', ur: 'صرف لوگو', icon: '🖼️' },
                { id: 'brand', en: 'Brand Name', ur: 'برانڈ نام', icon: '🔤' },
                { id: 'logo_brand', en: 'Logo + Name', ur: 'لوگو + نام', icon: '🏷️' },
                { id: 'custom_image', en: 'Custom Image', ur: 'کسٹم تصویر', icon: '🎨' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSlipHeaderMode(m.id)}
                  className={cx(
                    'p-2.5 rounded-xl border text-center transition cursor-pointer flex flex-col items-center gap-1',
                    slipHeaderMode === m.id
                      ? 'border-accent bg-accent/15 ring-2 ring-accent/30 font-black'
                      : 'border-line dark:border-white/10 hover:border-accent font-semibold text-xs'
                  )}
                >
                  <span className="text-xl">{m.icon}</span>
                  <span className="text-[11px] leading-tight">{lang === 'ur' ? m.ur : m.en}</span>
                </button>
              ))}
            </div>

            {slipHeaderMode === 'custom_image' && (
              <Field label={lang === 'ur' ? 'کسٹم ہیڈر تصویر' : 'Custom Header Image'}>
                <ImageUpload
                  downscale
                  value={slipHeaderImage}
                  onChange={async (val) => {
                    const cleanVal = val || '';
                    setSlipHeaderImage(cleanVal);
                    localStorage.setItem(SLIP_HEADER_STORAGE_KEYS.customImage, cleanVal);
                    try {
                      await api('/api/settings', { method: 'PUT', body: { slip_header_image: cleanVal } });
                      window.dispatchEvent(new CustomEvent('shopigo_settings_updated'));
                    } catch {}
                  }}
                  label={lang === 'ur' ? 'ہیڈر تصویر اپلوڈ کریں' : 'Upload Header Image'}
                  hint={lang === 'ur' ? 'PNG, JPG یا WEBP — بڑی تصویر خود بخود 1024px تک چھوٹی ہو جائے گی' : 'PNG, JPG or WEBP — large images auto-downscale to 1024px'}
                />
                {slipHeaderImage && (
                  <button
                    type="button"
                    onClick={async () => {
                      setSlipHeaderImage('');
                      localStorage.removeItem(SLIP_HEADER_STORAGE_KEYS.customImage);
                      try {
                        await api('/api/settings', { method: 'PUT', body: { slip_header_image: '' } });
                        window.dispatchEvent(new CustomEvent('shopigo_settings_updated'));
                      } catch {}
                    }}
                    className="text-xs text-danger hover:underline font-bold cursor-pointer mt-2"
                  >
                    {lang === 'ur' ? 'تصویر ہٹائیں' : 'Remove Image'}
                  </button>
                )}
              </Field>
            )}

            <div className="grid sm:grid-cols-2 gap-4">
              {(slipHeaderMode === 'logo' || slipHeaderMode === 'logo_brand') && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-foreground">{lang === 'ur' ? 'لوگو کا سائز' : 'Logo Size'}</span>
                    <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">{logoScale}%</span>
                  </div>
                  <input
                    type="range" min="50" max="200" step="5" value={logoScale}
                    onChange={(e) => persistLogoScale(e.target.value)}
                    className="w-full accent-emerald-500 cursor-pointer"
                    aria-label={lang === 'ur' ? 'لوگو کا سائز' : 'Logo scale'}
                  />
                  <div className="flex justify-between text-[10px] text-muted font-mono"><span>50%</span><span>100%</span><span>200%</span></div>
                </div>
              )}

              {(slipHeaderMode === 'brand' || slipHeaderMode === 'logo_brand') && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-foreground">{lang === 'ur' ? 'برانڈ نام کا سائز' : 'Brand Name Size'}</span>
                    <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">{slipBrandScale}%</span>
                  </div>
                  <input
                    type="range" min="100" max="300" step="10" value={slipBrandScale}
                    onChange={(e) => setSlipBrandScale(clampBrandNameScale(e.target.value))}
                    className="w-full accent-emerald-500 cursor-pointer"
                    aria-label={lang === 'ur' ? 'برانڈ نام کا سائز' : 'Brand name scale'}
                  />
                  <div className="flex justify-between text-[10px] text-muted font-mono"><span>100%</span><span>200%</span><span>300%</span></div>
                </div>
              )}

              {slipHeaderMode === 'custom_image' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-foreground">{lang === 'ur' ? 'تصویر کا سائز' : 'Image Size'}</span>
                    <span className="text-xs font-mono font-bold text-emerald-600 dark:text-emerald-400">{slipHeaderImageScale}%</span>
                  </div>
                  <input
                    type="range" min="50" max="300" step="10" value={slipHeaderImageScale}
                    onChange={(e) => setSlipHeaderImageScale(clampHeaderImageScale(e.target.value))}
                    className="w-full accent-emerald-500 cursor-pointer"
                    aria-label={lang === 'ur' ? 'تصویر کا سائز' : 'Header image scale'}
                  />
                  <div className="flex justify-between text-[10px] text-muted font-mono"><span>50%</span><span>100%</span><span>300%</span></div>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-6 pt-1">
              {(slipHeaderMode === 'brand' || slipHeaderMode === 'logo_brand') && (
                <div className="flex items-center gap-3">
                  <span className={cx('text-sm font-semibold text-gray-700 dark:text-gray-300', fontCls)}>
                    {lang === 'ur' ? 'نام موٹا (Bold)' : 'Bold Brand Name'}
                  </span>
                  <Toggle checked={slipBrandBold} onChange={setSlipBrandBold} label={lang === 'ur' ? 'نام موٹا' : 'Bold brand name'} />
                </div>
              )}
              <div className="flex items-center gap-2">
                <span className={cx('text-sm font-semibold text-gray-700 dark:text-gray-300', fontCls)}>
                  {lang === 'ur' ? 'ترتیب (Alignment)' : 'Alignment'}
                </span>
                {[
                  { id: 'left', en: 'Left', ur: 'بائیں' },
                  { id: 'center', en: 'Center', ur: 'درمیان' },
                  { id: 'right', en: 'Right', ur: 'دائیں' },
                ].map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSlipHeaderAlign(a.id)}
                    className={cx(
                      'px-3 py-1.5 rounded-lg border text-xs cursor-pointer transition',
                      slipHeaderAlign === a.id
                        ? 'border-accent bg-accent/15 font-black'
                        : 'border-line dark:border-white/10 font-semibold'
                    )}
                  >
                    {lang === 'ur' ? a.ur : a.en}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 2. 1-CLICK INDUSTRY PRESETS FOR CASH MEMO */}
          <div className="space-y-3 pb-5 border-b border-line dark:border-white/10">
            <div className="flex items-center justify-between">
              <label className={cx('text-xs font-bold uppercase tracking-wider text-muted font-mono block', fontCls)}>
                {lang === 'ur' ? '۲۔ مختلف دکانوں کے لیے 1-Click پری سیٹس' : '2. 1-Click Industry Presets'}
              </label>
              <span className="text-[11px] text-muted">
                {lang === 'ur' ? 'کاروبار پر کلک کریں، کالمز خودکار سیٹ ہو جائیں گے' : 'Click a preset to auto-configure columns'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
              {Object.values(CASHMEMO_PRESETS).map((p) => {
                const isCur = cashmemoPreset === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyCashMemoPreset(p.id)}
                    className={cx(
                      'p-2.5 rounded-xl border text-center transition cursor-pointer flex flex-col items-center gap-1.5',
                      isCur
                        ? 'border-accent bg-accent/15 ring-2 ring-accent/30 font-black'
                        : 'border-line dark:border-white/10 hover:border-accent hover:bg-slate-50 dark:hover:bg-white/5 font-semibold text-xs'
                    )}
                  >
                    <span className="text-xl">{p.icon}</span>
                    <span className="text-[11px] leading-tight">
                      {lang === 'ur' ? p.nameUr : p.nameEn}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. CASH MEMO TABLE COLUMNS CUSTOMIZER */}
          <div className="space-y-3 pb-5 border-b border-line dark:border-white/10">
            <div className="flex items-center justify-between">
              <div>
                <h4 className={cx('text-sm font-bold text-slate-900 dark:text-white', fontCls)}>
                  {lang === 'ur' ? '۳۔ کیش میمو ٹیبل کے لازمی کالمز (Table Columns)' : '3. Cash Memo Table Columns Customizer'}
                </h4>
                <p className="text-[11px] text-muted">
                  {lang === 'ur'
                    ? 'اپنی مرضی سے مطلوبہ کالمز فعال یا غیر فعال کریں۔ لائیو پریویو فوراً اپڈیٹ ہوگا۔'
                    : 'Toggle any column on/off. The live preview will adapt immediately.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
              {[
                { key: 'sku', labelEn: 'SKU Code (آئٹم کوڈ)', labelUr: 'SKU کوڈ' },
                { key: 'ctn', labelEn: 'CTN (Cartons)', labelUr: 'کارٹن (CTN)' },
                { key: 'box_qty', labelEn: 'Box / Units (ڈبے / تعداد)', labelUr: 'ڈبے / تعداد' },
                { key: 'free_units', labelEn: 'Free Units (مفت یونٹس / بونص)', labelUr: 'مفت یونٹس / بونص' },
                { key: 'trade_price', labelEn: 'T.P. Per Box (ٹریڈ ریٹ)', labelUr: 'T.P. فی ڈبہ ریٹ' },
                { key: 'gross_amount', labelEn: 'Gross Amount (گراس رقم)', labelUr: 'کل گراس رقم' },
                { key: 'total_discount', labelEn: 'Total Discount (ڈسکاؤنٹ / رعایت)', labelUr: 'ڈسکاؤنٹ / رعایت' },
                { key: 'net_amount', labelEn: 'Net Amount (صافی رقم)', labelUr: 'صافی رقم' },
                { key: 'net_unit_price', labelEn: 'N.P Per Box (نیٹ فی ڈبہ قیمت)', labelUr: 'N.P. خالص فی ڈبہ قیمت' },
              ].map((col) => {
                const checked = !!cashmemoCols[col.key];
                return (
                  <label
                    key={col.key}
                    className={cx(
                      'p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition select-none',
                      checked
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-950 dark:text-emerald-200'
                        : 'border-line dark:border-white/10 opacity-70 hover:opacity-100 bg-gray-50/50 dark:bg-white/[0.02]'
                    )}
                  >
                    <span className="text-xs font-bold truncate">
                      {lang === 'ur' ? col.labelUr : col.labelEn}
                    </span>
                    <Toggle
                      checked={checked}
                      onChange={(val) => {
                        setCashmemoCols((prev) => ({ ...prev, [col.key]: val }));
                        setCashmemoPreset('custom');
                      }}
                      label={col.labelEn}
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {/* 4. INVOICE SECTIONS & METADATA TOGGLES */}
          <div className="space-y-3 pb-5 border-b border-line dark:border-white/10">
            <h4 className={cx('text-sm font-bold text-slate-900 dark:text-white', fontCls)}>
              {lang === 'ur' ? '۴۔ اضافی خانے و سیکشنز (Sections & Metadata)' : '4. Additional Sections & Signatures'}
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {[
                { key: 'promotions_box', labelEn: 'Promotions Applied Box', labelUr: 'پروموشنز اسکیم باکس' },
                { key: 'signatures', labelEn: 'Triple Signatures Footer', labelUr: 'تینوں دستخطی خانے' },
                { key: 'route_pjp', labelEn: 'Route / PJP Name', labelUr: 'روٹ و آرڈر بوکر نام' },
                { key: 'delivery_date', labelEn: 'Delivery Date', labelUr: 'تاریخ ترسیل' },
                { key: 'channel', labelEn: 'Sales Channel', labelUr: 'سیلز چینل (Retail/Wholesale)' },
                { key: 'customer_details', labelEn: 'Customer Details & Code', labelUr: 'گاہک کی معلومات و کوڈ' },
                { key: 'distributor_header', labelEn: 'Distributor / Store Header', labelUr: 'ڈسٹری بیوٹر کی معلومات' },
              ].map((sect) => {
                const checked = !!cashmemoSections[sect.key];
                return (
                  <label
                    key={sect.key}
                    className={cx(
                      'p-2.5 rounded-xl border flex items-center justify-between gap-2 cursor-pointer transition select-none',
                      checked
                        ? 'border-blue-500 bg-blue-500/10 text-blue-950 dark:text-blue-200'
                        : 'border-line dark:border-white/10 opacity-70 hover:opacity-100 bg-gray-50/50 dark:bg-white/[0.02]'
                    )}
                  >
                    <span className="text-xs font-bold truncate">
                      {lang === 'ur' ? sect.labelUr : sect.labelEn}
                    </span>
                    <Toggle
                      checked={checked}
                      onChange={(val) => {
                        setCashmemoSections((prev) => ({ ...prev, [sect.key]: val }));
                        setCashmemoPreset('custom');
                      }}
                      label={sect.labelEn}
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {/* 5. TITLES & HEADER DETAILS */}
          <div className="space-y-4 pb-5 border-b border-line dark:border-white/10">
            <h4 className={cx('text-sm font-bold text-slate-900 dark:text-white', fontCls)}>
              {lang === 'ur' ? '۵۔ انوائس ٹائٹل اور عملے کے نام' : '5. Document Title & Staff Names'}
            </h4>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label={lang === 'ur' ? 'کیش میمو کا عنوان (Document Title)' : 'Document Title'}>
                <Input
                  value={cashmemoTitle}
                  onChange={(e) => setCashmemoTitle(e.target.value)}
                  placeholder="Cash Memo/Invoice"
                  className="font-bold"
                />
              </Field>
              <Field label={lang === 'ur' ? 'ڈیفالٹ آرڈر بوکر / PJP نام' : 'Default Order Booker / PJP Name'}>
                <Input
                  value={cashmemoOrderBooker}
                  onChange={(e) => setCashmemoOrderBooker(e.target.value)}
                  placeholder="e.g. Booker / Route Name (Optional)"
                />
              </Field>
              <Field label={lang === 'ur' ? 'ڈیفالٹ ڈلیوری سٹاف نام' : 'Default Delivered By Name'}>
                <Input
                  value={cashmemoDeliveredBy}
                  onChange={(e) => setCashmemoDeliveredBy(e.target.value)}
                  placeholder="e.g. Delivery Staff (Optional)"
                />
              </Field>
              <Field label={lang === 'ur' ? 'سیلز چینل' : 'Sales Channel'}>
                <Input
                  value={cashmemoChannel}
                  onChange={(e) => setCashmemoChannel(e.target.value)}
                  placeholder="Retail / Wholesale"
                />
              </Field>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 pt-2">
              <Field label={t('cfg.receiptHeader')}>
                <Input value={receiptHeader} onChange={(e) => setReceiptHeader(e.target.value)} placeholder={t('cfg.receiptHeaderPh')} />
              </Field>
              <Field label={t('cfg.receiptFooter')}>
                <Input value={receiptFooter} onChange={(e) => setReceiptFooter(e.target.value)} placeholder={t('cfg.receiptFooterPh')} />
              </Field>
            </div>

            <div className="flex flex-wrap gap-6 pt-2">
              <div className="flex items-center gap-3">
                <span className={cx('text-sm font-semibold text-gray-700 dark:text-gray-300', fontCls)}>
                  {t('cfg.showLogo')}
                </span>
                <Toggle checked={logoEnabled} onChange={setLogoEnabled} label={t('cfg.showLogo')} />
              </div>
              <div className="flex items-center gap-3">
                <span className={cx('text-sm font-semibold text-gray-700 dark:text-gray-300', fontCls)}>
                  {t('cfg.fbrQr')}
                </span>
                <Toggle checked={fbrQr} onChange={setFbrQr} label={t('cfg.fbrQr')} />
              </div>
            </div>
          </div>

          {/* 6. LIVE INTERACTIVE PREVIEW */}
          <div className="space-y-3 pb-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <h4 className={cx('text-sm font-bold text-slate-900 dark:text-white', fontCls)}>
                  {lang === 'ur' ? '۶۔ لائیو کیش میمو پریویو (Live Preview)' : '6. Live Cash Memo / Invoice Preview'}
                </h4>
              </div>
              <span className="px-2.5 py-0.5 rounded-full bg-slate-200 dark:bg-slate-800 text-[10px] font-mono font-bold">
                {paperSize === 'A4' ? 'A4 Scaled View' : '80mm Thermal View'}
              </span>
            </div>

            <div className="p-3 sm:p-4 bg-gray-100 dark:bg-slate-950 rounded-2xl border border-line dark:border-slate-800 overflow-x-auto">
              <div className={cx('bg-white p-3 sm:p-5 rounded-lg shadow-md mx-auto text-black', paperSize === 'A4' ? 'max-w-[780px]' : 'max-w-[340px]')}>
                <Receipt
                  format={paperSize}
                  sale={{
                    invoice_no: 'INV-PREVIEW-01',
                    date: new Date().toLocaleDateString('en-PK'),
                    delivery_date: new Date(Date.now() + 86400000).toLocaleDateString('en-PK'),
                    pjp_name: cashmemoOrderBooker || 'Main Route',
                    channel: cashmemoChannel || 'Retail',
                    order_booker: cashmemoOrderBooker || 'Counter Staff',
                    delivered_by: cashmemoDeliveredBy || 'Store Delivery',
                    customer_name: 'Walk-in Sample Buyer',
                    customer_code: 'CUST-SAMPLE',
                    customer_address: 'Sample Customer Street',
                    customer_phone: '0311-0000000',
                    items: [
                      {
                        name: 'Sample Item A (Preview)',
                        sku: 'SAMPLE-01',
                        ctn: '-',
                        qty: 2,
                        free_units: '-',
                        rate: 450,
                        gross: 900,
                        line_discount: 0,
                        net: 900,
                        amount: 900,
                      },
                      {
                        name: 'Sample Item B (Preview)',
                        sku: 'SAMPLE-02',
                        ctn: '-',
                        qty: 1,
                        free_units: '-',
                        rate: 650,
                        gross: 650,
                        line_discount: 50,
                        net: 600,
                        amount: 600,
                      },
                    ],
                    subtotal: 1550,
                    discount: 50,
                    total: 1450,
                    payment_method: 'cash',
                    paid_amount: 1450,
                    cashier: 'Counter Staff',
                  }}
                  store={{
                    store_name: storeName || localStorage.getItem('shopigo_store_name') || 'Sample Store',
                    store_address: storeAddress || localStorage.getItem('shopigo_store_address') || 'Main Market',
                    store_phone: storePhone || localStorage.getItem('shopigo_store_phone') || '0300-0000000',
                    store_logo: storeLogo,
                    logo_enabled: logoEnabled,
                    logo_scale: clampLogoScale(logoScale),
                    slip_header_mode: slipHeaderMode,
                    slip_brand_name_scale: clampBrandNameScale(slipBrandScale),
                    slip_brand_bold: slipBrandBold,
                    slip_header_align: slipHeaderAlign,
                    slip_header_image: slipHeaderImage,
                    slip_header_image_scale: clampHeaderImageScale(slipHeaderImageScale),
                    receipt_header: receiptHeader,
                    receipt_footer: receiptFooter,
                    paper_size: paperSize,
                  }}
                  configOverride={{
                    columns: cashmemoCols,
                    sections: { ...cashmemoSections, distributor_header: true, customer_details: true },
                    title: cashmemoTitle,
                    orderBookerDefault: cashmemoOrderBooker,
                    deliveryStaffDefault: cashmemoDeliveredBy,
                    channelDefault: cashmemoChannel,
                  }}
                />
              </div>
            </div>
          </div>

          <Button type="submit" disabled={saving} className="!min-h-[48px] !text-base font-bold w-full sm:w-auto">
            {saving ? '…' : (lang === 'ur' ? 'تمام رسید و کیش میمو ترتیبات محفوظ کریں' : t('set.save'))}
          </Button>
        </form>
      )}

      {/* TAX & FBR */}
      {tab === 'taxfbr' && (
        <form onSubmit={saveTaxFbr} className="card p-6 space-y-4">
          <SectionTitle fontCls={fontCls}>{t('cfg.tab.taxfbr')}</SectionTitle>
          <div className="grid sm:grid-cols-3 gap-4">
            <Field label={lang === 'ur' ? 'ٹیکس / VAT کا نام' : 'Tax / VAT Label'} hint="e.g. GST, VAT, Sales Tax, FED">
              <Select value={taxName} onChange={(e) => { setTaxName(e.target.value); localStorage.setItem('shopigo_tax_name', e.target.value); }}>
                <option value="GST">GST — General Sales Tax</option>
                <option value="VAT">VAT — Value Added Tax</option>
                <option value="Sales Tax">Sales Tax</option>
                <option value="FED">FED — Federal Excise Duty</option>
                <option value="SST">SST — Service Sales Tax</option>
                <option value="TAX">TAX (Generic)</option>
              </Select>
            </Field>
            <Field label={t('set.taxRate')}>
              <Input
                type="number" min="0" step="0.01"
                value={taxRate} onChange={(e) => setTaxRate(e.target.value)}
                className="font-mono" dir="ltr"
              />
            </Field>
            <Field label={t('cfg.posId')}>
              <Input value={fbrPosId} onChange={(e) => setFbrPosId(e.target.value)} className="font-mono" dir="ltr" />
            </Field>
          </div>
          <Field label={t('cfg.payloadType')}>
            <Select value={fbrPayload} onChange={(e) => setFbrPayload(e.target.value)}>
              <option value="sandbox">{t('cfg.payloadSandbox')}</option>
              <option value="live">{t('cfg.payloadLive')}</option>
            </Select>
          </Field>
          <Button type="submit" disabled={saving}>
            {saving ? '…' : t('set.save')}
          </Button>
        </form>
      )}

      {/* USERS */}
      {tab === 'users' && (
        <div className="space-y-6">
          <div className="card p-6">
            <div className="flex items-center justify-between mb-4">
              <SectionTitle fontCls={fontCls}>{t('cfg.usersTitle')}</SectionTitle>
              {isAdmin && (
                <Button onClick={openAdd}>
                  <IconPlus className="w-5 h-5" /> {t('cfg.addUser')}
                </Button>
              )}
            </div>
            {!isAdmin ? (
              <AlertInline>{t('cfg.adminOnly')}</AlertInline>
            ) : usersLoading ? (
              <div className="space-y-2">
                <Skeleton className="h-12" />
                <Skeleton className="h-12" />
              </div>
            ) : users.length === 0 ? (
              <EmptyState
                icon={<IconUser className="w-7 h-7" />}
                title={t('cfg.usersTitle')}
                message=""
                actionLabel={t('cfg.addUser')}
                onAction={openAdd}
              />
            ) : (
              <div className="overflow-x-auto rounded-[10px] border border-[#E5E7EB] dark:border-white/10">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-gray-50 dark:bg-white/5">
                      {[t('cfg.username'), t('cfg.role'), t('cfg.pin'), t('cfg.status'), ''].map((h, i) => (
                        <th key={i} className={cx('text-start px-4 py-3 font-bold text-muted whitespace-nowrap', fontCls)}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB] dark:divide-white/10">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-gray-50 dark:hover:bg-white/5">
                        <td className="px-4 py-3">
                          <span className="font-bold text-[#111418] dark:text-gray-100 block">{u.username}</span>
                          {u.role === 'order_booker' && (
                            <span className="text-xs text-muted block mt-0.5">
                              📍 {u.assigned_route || 'All Routes'} {u.phone ? `• 📞 ${u.phone}` : ''}
                            </span>
                          )}
                          {u.role === 'distributor' && (
                            <span className="text-xs text-muted block mt-0.5">
                              🚗 {u.vehicle_type || 'Vehicle'} {u.vehicle_no ? `(${u.vehicle_no})` : ''} {u.phone ? `• 📞 ${u.phone}` : ''}
                            </span>
                          )}
                          {u.role !== 'order_booker' && u.role !== 'distributor' && u.phone && (
                            <span className="text-xs text-muted block mt-0.5">📞 {u.phone}</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge tone={
                            u.role === 'admin' ? 'accent' :
                            u.role === 'manager' ? 'amber' :
                            u.role === 'order_booker' ? 'primary' :
                            u.role === 'distributor' ? 'cyan' :
                            'gray'
                          }>
                            {roleLabel(t, lang, u.role)}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 font-mono">{u.has_pin ? '••••' : '—'}</td>
                        <td className="px-4 py-3">
                          <Badge tone={u.is_active !== false ? 'green' : 'red'}>
                            {u.is_active !== false ? t('cfg.active') : t('cfg.inactive')}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-end whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => openEdit(u)}
                            className="text-sm font-bold text-accent hover:underline me-4"
                          >
                            {t('common.edit')}
                          </button>
                          {u.is_active !== false && (
                            <button
                              type="button"
                              onClick={() => setToDeactivate(u)}
                              className="text-sm font-bold text-danger hover:underline"
                            >
                              {t('cfg.deactivate')}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <form onSubmit={changePassword} className="card p-6 space-y-4">
            <SectionTitle fontCls={fontCls}>{t('cfg.myPassword')}</SectionTitle>
            <Field label={t('set.old')}>
              <Input type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} autoComplete="current-password" required />
            </Field>
            <div className="grid sm:grid-cols-2 gap-4">
              <Field label={t('set.new')}>
                <Input type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="new-password" required minLength={4} />
              </Field>
              <Field label={t('set.confirmNew')}>
                <Input type="password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} autoComplete="new-password" required minLength={4} />
              </Field>
            </div>
            <Button type="submit" disabled={pwBusy || !oldPw || !newPw || !confirmPw}>
              {pwBusy ? '…' : t('set.update')}
            </Button>
          </form>

          {/* Recovery Key card (admin only): hash-only on server, rotate with re-entry */}
          <RecoveryKeySettingsCard
            isAdmin={isAdmin}
            defaultUsername={user?.username || 'admin'}
            onRotate={(u, p) => shopigoSaasService.rotateRecoveryKey(u, p)}
          />
          {rotatedRecoveryKey && (
            <RecoveryKeyGateOverlay
              recoveryKey={rotatedRecoveryKey}
              heading="Aap ki Nayi Recovery Key"
              proceedLabel="Band Karein"
              onProceed={() => setRotatedRecoveryKey('')}
            />
          )}
        </div>
      )}

      {/* SUBSCRIPTION */}
      {tab === 'subscription' && (
        <div className="card p-6 space-y-4">
          <SectionTitle fontCls={fontCls}>{t('cfg.tab.subscription')}</SectionTitle>
          <div className="rounded-[12px] border border-[#E5E7EB] dark:border-white/15 divide-y divide-[#E5E7EB] dark:divide-white/10">
            <div className="flex items-center justify-between px-4 py-3">
              <span className={cx('text-sm text-muted', fontCls)}>{t('cfg.plan')}</span>
              <span className={cx('font-bold text-[#111418] dark:text-gray-100', fontCls)}>
                {subInfo.plan || '1-Month Free Trial / Cloud SaaS'}
              </span>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <span className={cx('text-sm text-muted', fontCls)}>{t('cfg.status')}</span>
              <Badge tone={subInfo.isActive ? 'green' : 'red'}>
                {subInfo.isActive ? t('cfg.activeSub') : t('cfg.expiredSub')}
              </Badge>
            </div>
            <div className="flex items-center justify-between px-4 py-3">
              <span className={cx('text-sm text-muted', fontCls)}>{t('cfg.expiry')}</span>
              <span className={cx('font-bold text-[#111418] dark:text-gray-100', fontCls)}>
                {subInfo.expiry ? fmtDate(subInfo.expiry) : '—'}
              </span>
            </div>
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10">
              <div className="text-[11px] font-black uppercase text-emerald-600 dark:text-emerald-400">Free Web Trial</div>
              <div className="text-lg font-black text-gray-900 dark:text-white mt-0.5">30 Days Free</div>
              <div className="text-xs text-muted">1-Month Web Trial · 1 per IP</div>
            </div>
            <div className="p-3.5 rounded-xl border border-cyan-500/30 bg-cyan-500/10">
              <div className="text-[11px] font-black uppercase text-cyan-600 dark:text-cyan-400">Monthly SaaS</div>
              <div className="text-lg font-black text-gray-900 dark:text-white mt-0.5">$5 / month</div>
              <div className="text-xs text-muted">Full Cloud Portal + Updates</div>
            </div>
            <div className="p-3.5 rounded-xl border border-amber-500/40 bg-amber-500/10">
              <div className="text-[11px] font-black uppercase text-amber-600 dark:text-amber-400">One-Time Lifetime</div>
              <div className="text-lg font-black text-gray-900 dark:text-white mt-0.5">$120 Lifetime</div>
              <div className="text-xs text-muted">One-Time Payment · Zero Monthly Fee</div>
            </div>
          </div>
          <div className="rounded-[12px] border border-[#E5E7EB] dark:border-white/15 p-4 space-y-3">
            <p className={cx('text-sm text-muted', fontCls)}>{t('sub.renewHint')}</p>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label={t('cfg.renewMonths')}>
                <Select value={renewMonths} onChange={(e) => setRenewMonths(Number(e.target.value))}>
                  {RENEW_MONTH_OPTIONS.map((m) => (
                    <option key={m} value={m}>{m} {t('cfg.months')}</option>
                  ))}
                </Select>
              </Field>
              <Field label={t('cfg.paymentRef')}>
                <Input
                  value={renewRef}
                  onChange={(e) => setRenewRef(e.target.value)}
                  placeholder="JazzCash / Easypaisa ref"
                  className="font-mono"
                  dir="ltr"
                />
              </Field>
            </div>
            {renewOutcome ? (
              <AlertInline>{t(
                renewOutcome === 'already-pending' ? 'sub.requestAlreadyPending'
                  : renewOutcome === 'queued-auth' ? 'sub.requestQueuedAuth'
                    : renewOutcome === 'queued-retry' ? 'sub.requestQueuedRetry'
                      : renewOutcome === 'queued' ? 'sub.requestQueued'
                        : 'sub.requestSent'
              )}</AlertInline>
            ) : (
              <Button onClick={requestRenewal} disabled={subBusy}>
                {subBusy ? t('sub.sending') : t('sub.requestRenewal')}
              </Button>
            )}
          </div>
          <p className={cx('text-sm text-muted', fontCls)}>{t('cfg.invoiceNote')}</p>
        </div>
      )}

      {/* BACKUP */}
      {tab === 'backup' && (
        <div className="card p-6 space-y-6">
          <SectionTitle fontCls={fontCls}>{t('cfg.tab.backup')}</SectionTitle>

          {/* Schedule Configuration Card */}
          <div className="p-5 rounded-2xl border border-[#E5E7EB] dark:border-white/15 space-y-4 bg-gray-50/50 dark:bg-white/[0.02]">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className={cx('font-bold text-base text-[#111418] dark:text-gray-100', fontCls)}>
                  Automatic Store & Business ERP Backup (خودکار بیک اپ)
                </p>
                <p className={cx('text-xs text-muted mt-0.5', fontCls)}>
                  Scheduled automatic snapshots of all store catalog, POS sales, inventory, and financial records.
                </p>
              </div>
              <Toggle
                checked={backupCfg.enabled}
                onChange={(enabled) => {
                  const updated = autoBackupService.saveConfig({ enabled });
                  setBackupCfg(updated);
                }}
                label="Auto Backup"
              />
            </div>

            {backupCfg.enabled && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#E5E7EB] dark:border-white/10">
                <Field label="Frequency (تعدد)">
                  <Select
                    value={backupCfg.frequency}
                    onChange={(e) => {
                      const updated = autoBackupService.saveConfig({ frequency: e.target.value });
                      setBackupCfg(updated);
                    }}
                  >
                    <option value="daily">Daily (روزانہ)</option>
                    <option value="weekly">Weekly (ہفتہ وار)</option>
                    <option value="monthly">Monthly (ماہانہ)</option>
                  </Select>
                </Field>

                <Field label="Scheduled Time (مقررہ وقت)">
                  <Input
                    type="time"
                    value={backupCfg.time}
                    onChange={(e) => {
                      const updated = autoBackupService.saveConfig({ time: e.target.value });
                      setBackupCfg(updated);
                    }}
                  />
                </Field>

                <Field label="Auto-Download File">
                  <div className="pt-2 flex items-center gap-3">
                    <Toggle
                      checked={backupCfg.autoDownload}
                      onChange={(autoDownload) => {
                        const updated = autoBackupService.saveConfig({ autoDownload });
                        setBackupCfg(updated);
                      }}
                      label="Auto Download"
                    />
                    <span className="text-xs text-muted">Save copy to PC</span>
                  </div>
                </Field>
              </div>
            )}

            {backupCfg.lastBackupDate && (
              <div className="text-xs text-muted flex items-center gap-2 pt-2">
                <span>Last Backup: <strong>{backupCfg.lastBackupDate}</strong></span>
                <span>•</span>
                <span className={backupCfg.lastBackupStatus === 'success' ? 'text-emerald-500 font-semibold' : 'text-rose-500 font-semibold'}>
                  {backupCfg.lastBackupMessage}
                </span>
              </div>
            )}
          </div>

          {/* Action Buttons */}
          <div className="flex flex-wrap gap-3">
            <Button
              onClick={async () => {
                try {
                  setBackupBusy(true);
                  await autoBackupService.triggerBackup('manual');
                  setSnapshots(autoBackupService.getSnapshots());
                  setBackupCfg(autoBackupService.getConfig());
                  toast.success('Business backup snapshot created successfully');
                } catch (err) {
                  toast.error(err.message || 'Backup failed');
                } finally {
                  setBackupBusy(false);
                }
              }}
              disabled={backupBusy}
            >
              <IconGear className="w-5 h-5" /> {backupBusy ? 'Backing up…' : 'Backup Business Data Now (فورا نیا بیک اپ لیں)'}
            </Button>
            <Button variant="secondary" onClick={exportBackup} disabled={exporting}>
              {exporting ? t('cfg.exporting') : t('cfg.exportBackup')}
            </Button>
            <Button variant="secondary" onClick={() => fileRef.current?.click()}>
              {t('cfg.restore')}
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={pickRestoreFile}
            />
            <Button
              variant="danger"
              onClick={async () => {
                if (!window.confirm(lang === 'ur' ? 'کیا آپ واقعی تمام کاروباری ڈیٹا صاف کر کے نیا آغاز کرنا چاہتے ہیں؟ یہ عمل واپس نہیں ہو سکتا!' : 'Factory Reset: Clear ALL sample products, sales, customers, suppliers, and expenses to start clean? Store profile settings are kept.')) return;
                await api('/api/factory-reset', { method: 'POST' });
                toast.success(lang === 'ur' ? 'تمام ڈیٹا صاف کر دیا گیا — نیا آغاز تیار ہے!' : 'All business data cleared — clean slate ready!');
                setTimeout(() => window.location.reload(), 1200);
              }}
            >
              {lang === 'ur' ? 'تمام ڈیٹا صاف کریں (Clean Reset)' : 'Clear All Data (Clean Reset)'}
            </Button>
          </div>

          {/* Snapshots History Table */}
          {snapshots.length > 0 && (
            <div className="space-y-3 pt-4 border-t border-[#E5E7EB] dark:border-white/10">
              <h4 className="font-bold text-sm text-[#111418] dark:text-gray-100">
                Recent Backup Snapshots (حالیہ بیک اپ ریکارڈ)
              </h4>
              <div className="table-scroll rounded-xl border border-[#E5E7EB] dark:border-white/15">
                <table className="w-full min-w-[560px] text-left text-xs table-sticky-first">
                  <thead className="bg-gray-50 dark:bg-white/[0.04] text-muted uppercase font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">Date & Time</th>
                      <th className="py-2.5 px-3">Filename</th>
                      <th className="py-2.5 px-3">Size</th>
                      <th className="py-2.5 px-3">Type</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB] dark:divide-white/10">
                    {snapshots.map((s) => (
                      <tr key={s.id}>
                        <td className="py-2.5 px-3 font-semibold text-gray-800 dark:text-gray-200">
                          {s.timestamp?.slice(0, 19).replace('T', ' ')}
                        </td>
                        <td className="py-2.5 px-3 text-muted truncate max-w-[200px]">{s.filename}</td>
                        <td className="py-2.5 px-3 font-mono">{(s.sizeBytes / 1024).toFixed(1)} KB</td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400">
                            {s.triggerType}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <button
                            onClick={() => autoBackupService.downloadSnapshotFile(s.filename, s.jsonData)}
                            className="font-bold text-accent hover:underline me-3"
                          >
                            Download
                          </button>
                          <button
                            onClick={async () => {
                              if (!window.confirm(lang === 'ur' ? 'کیا آپ واقعی اس بیک اپ کو بحال کرنا چاہتے ہیں؟ موجودہ ڈیٹا اس بیک اپ فائل سے بدل جائے گا۔' : 'Are you sure you want to restore this snapshot? Current data will be replaced.')) return;
                              try {
                                const parsed = JSON.parse(s.jsonData);
                                const tables = parsed?.tables || parsed;
                                if (!tables || typeof tables !== 'object' || Array.isArray(tables)) {
                                  throw new Error('Invalid snapshot format');
                                }
                                await api('/api/backup/restore', {
                                  method: 'POST',
                                  body: { tables, dry_run: true },
                                });
                                const res = await api('/api/backup/restore', {
                                  method: 'POST',
                                  body: { tables },
                                });
                                toast.success(lang === 'ur' ? `اسنیپ شاٹ بحال ہو گیا (${res.restored_rows || 0} ریکارڈز)` : `Snapshot restored successfully (${res.restored_rows || 0} records)`);
                                setTimeout(() => window.location.reload(), 1500);
                              } catch (err) {
                                toast.error(err.message || 'Snapshot restore failed');
                              }
                            }}
                            className="font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                          >
                            {lang === 'ur' ? 'بحال کریں' : 'Restore'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* PACK */}
      {tab === 'pack' && (
        <div className="card p-6 space-y-5">
          <SectionTitle fontCls={fontCls}>{t('cfg.packTitle')}</SectionTitle>
          <p className={cx('text-sm text-muted -mt-3', fontCls)}>{t('cfg.packSub')}</p>
          <div className="grid sm:grid-cols-2 gap-3">
            {PACKS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setPackPick(p.id)}
                className={cx(
                  'text-start p-4 rounded-[12px] border-2 transition flex items-center gap-3 min-h-[44px]',
                  packPick === p.id
                    ? 'border-accent bg-accent-light dark:bg-accent/10'
                    : 'border-[#E5E7EB] dark:border-white/15 bg-white dark:bg-white/5 hover:border-gray-300 dark:hover:border-white/30'
                )}
              >
                <span className={cx('font-bold text-[#111418] dark:text-gray-100', fontCls)}>
                  {lang === 'ur' ? p.titleUr : p.titleEn}
                </span>
                <span className={cx('text-sm text-muted', fontCls)}>{lang === 'ur' ? p.descUr : p.descEn}</span>
                {pack === p.id && <Badge tone="accent" className="ms-auto">{t('cfg.activeSub')}</Badge>}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={requestPackChange} disabled={packBusy || packPick === pack}>
              {packPick === pack
                ? (lang === 'ur' ? 'یہ پیک فعال ہے ✓' : 'Currently Active ✓')
                : (lang === 'ur' ? 'منتخب پیک لاگو کریں' : 'Apply Selected Pack')}
            </Button>
            {packPick === pack && (
              <span className="text-xs text-muted">
                {lang === 'ur' ? 'سوئچ کرنے کے لیے اوپر کوئی دوسرا پیک منتخب کریں' : 'Select a different pack above to switch suite'}
              </span>
            )}
          </div>

        </div>
      )}

      {/* LICENSE (installer mode; SaaS shows a note) */}
      {tab === 'license' && (
        <div className="card p-6 space-y-4">
          <SectionTitle fontCls={fontCls}>{t('cfg.tab.license')}</SectionTitle>
          <LicenseCard />
        </div>
      )}

      {/* ALERTS */}
      {tab === 'alerts' && (
        <AlertsTab t={t} toast={toast} fontCls={fontCls} isAdmin={isAdmin} />
      )}

      {/* CLOUD SYNC */}
      {tab === 'cloudsync' && (
        <CloudSyncTab t={t} toast={toast} fontCls={fontCls} isAdmin={isAdmin} />
      )}

      {/* Add/Edit user modal */}
      <Modal
        open={!!userModal}
        onClose={() => setUserModal(null)}
        title={userModal === 'add' ? t('cfg.addUser') : t('cfg.editUser')}
      >
        <form onSubmit={saveUser} className="space-y-4">
          <Field label={t('cfg.username')}>
            <Input
              value={formUsername}
              onChange={(e) => setFormUsername(e.target.value)}
              required
              disabled={userModal !== 'add'}
              autoFocus
            />
          </Field>
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label={t('cfg.role')}>
              <Select value={formRole} onChange={(e) => setFormRole(e.target.value)}>
                {ROLES.map((r) => (
                  <option key={r} value={r}>{roleLabel(t, lang, r)}</option>
                ))}
              </Select>
            </Field>
            <Field
              label={t('cfg.pin')}
              hint={userModal !== 'add' && userModal?.has_pin ? t('cfg.pinSetHint') : undefined}
            >
              <Input
                value={formPin}
                onChange={(e) => { setFormPin(e.target.value.replace(/\D/g, '').slice(0, 6)); setFormPinClear(false); }}
                inputMode="numeric"
                type="password"
                className="font-mono" dir="ltr" placeholder="••••"
              />
              {userModal !== 'add' && userModal?.has_pin && (
                <button
                  type="button"
                  onClick={() => { setFormPinClear(!formPinClear); setFormPin(''); }}
                  className="mt-1.5 text-xs font-bold text-rose-500 hover:underline"
                >
                  {formPinClear
                    ? (lang === 'ur' ? 'PIN برقرار رکھیں' : 'Keep current PIN')
                    : (lang === 'ur' ? 'PIN ختم کریں' : 'Remove PIN')}
                </button>
              )}
            </Field>
          </div>

          {formRole === 'order_booker' && (
            <div className="grid sm:grid-cols-2 gap-4 p-3 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900/40">
              <Field label={t('cfg.phone')}>
                <Input
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  placeholder="0300-1234567"
                  className="font-mono"
                  inputMode="tel"
                />
              </Field>
              <Field label={t('cfg.assignedRoute')}>
                <Input
                  value={formRoute}
                  onChange={(e) => setFormRoute(e.target.value)}
                  placeholder="e.g. Saddar Market Route"
                />
              </Field>
            </div>
          )}

          {formRole === 'distributor' && (
            <div className="space-y-3 p-3 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40">
              <div className="grid sm:grid-cols-2 gap-4">
                <Field label={t('cfg.vehicleType')}>
                  <Select value={formVehicleType} onChange={(e) => setFormVehicleType(e.target.value)}>
                    <option value="Suzuki Ravi">Suzuki Ravi (سوزوکی راوی پک اپ)</option>
                    <option value="Suzuki Bolan">Suzuki Bolan (سوزوکی بولان ڈبہ)</option>
                    <option value="Shahzore Loader">Shahzore Loader (شہزور لوڈر)</option>
                    <option value="Delivery Van">Delivery Van (ڈیلیوری وین)</option>
                    <option value="Car">Car (کار)</option>
                    <option value="Motorcycle">Motorcycle (موٹر سائیکل)</option>
                  </Select>
                </Field>
                <Field label={t('cfg.vehicleNo')}>
                  <Input
                    value={formVehicleNo}
                    onChange={(e) => setFormVehicleNo(e.target.value)}
                    placeholder="e.g. LEA-4521 / KHI-8910"
                    className="font-mono uppercase"
                  />
                </Field>
              </div>
              <div className="grid sm:grid-cols-2 gap-4">
                <Field label={t('cfg.phone')}>
                  <Input
                    value={formPhone}
                    onChange={(e) => setFormPhone(e.target.value)}
                    placeholder="0301-7766554"
                    className="font-mono"
                    inputMode="tel"
                  />
                </Field>
                <Field label={t('cfg.assignedRoute')}>
                  <Input
                    value={formRoute}
                    onChange={(e) => setFormRoute(e.target.value)}
                    placeholder="e.g. Main Bazaar Route"
                  />
                </Field>
              </div>
            </div>
          )}

          {formRole !== 'order_booker' && formRole !== 'distributor' && (
            <Field label={t('cfg.phone')}>
              <Input
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                placeholder="0300-1234567"
                className="font-mono"
                inputMode="tel"
              />
            </Field>
          )}
          <Field label={userModal === 'add' ? t('cfg.password') : t('cfg.newPassword')}>
            <Input
              type="password"
              value={formPassword}
              onChange={(e) => setFormPassword(e.target.value)}
              required={userModal === 'add'}
              minLength={4}
              autoComplete="new-password"
            />
          </Field>
          {userModal !== 'add' && (
            <div className="flex items-center justify-between gap-3">
              <span className={cx('text-sm font-semibold text-gray-700 dark:text-gray-300', fontCls)}>
                {t('cfg.active')}
              </span>
              <Toggle checked={formActive} onChange={setFormActive} label={t('cfg.active')} />
            </div>
          )}
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setUserModal(null)}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={userBusy}>
              {userBusy ? '…' : t('cfg.save')}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Deactivate confirm */}
      <ConfirmModal
        open={!!toDeactivate}
        title={t('cfg.deactivateTitle')}
        message={t('cfg.deactivateMsg')}
        confirmLabel={t('cfg.deactivate')}
        danger
        busy={deactBusy}
        onConfirm={deactivateUser}
        onClose={() => setToDeactivate(null)}
      />

      {/* Restore confirm */}
      <ConfirmModal
        open={restoreOpen}
        title={t('cfg.restoreTitle')}
        message={restoreFile
          ? `${t('cfg.restoreMsg')} (${restoreFile.name})${
              restorePreview?.error
                ? `\n⚠ ${restorePreview.error}`
                : restorePreview
                  ? `\n${lang === 'ur' ? 'بحال ہوں گے' : 'Would restore'}: ${restorePreview.would_restore_rows ?? restorePreview.restored_rows ?? 0} ${lang === 'ur' ? 'ریکارڈز' : 'records'}`
                  : `\n${lang === 'ur' ? 'فائل چیک ہو رہی ہے…' : 'Checking file…'}`
            }`
          : t('cfg.restoreMsg')}
        confirmLabel={t('common.confirm')}
        danger
        onConfirm={confirmRestore}
        onClose={() => { setRestoreOpen(false); setRestoreFile(null); setRestorePreview(null); }}
      />

      {/* Pack change warning */}
      <ConfirmModal
        open={packWarnOpen}
        title={t('cfg.packWarnTitle')}
        message={t('cfg.packWarnMsg')}
        confirmLabel={t('cfg.changePack')}
        danger
        busy={packBusy}
        onConfirm={confirmPackChange}
        onClose={() => setPackWarnOpen(false)}
      />
    </div>
  );
}
