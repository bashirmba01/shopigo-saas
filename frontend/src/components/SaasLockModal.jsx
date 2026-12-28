import { useState } from 'react';
import { classifySaasKey, getShopigoTenantDomain, shopigoSaasService } from '../services/saasSubscriptionService';
import { useLang } from '../lang';
import { RecoveryKeyGateOverlay } from './RecoveryKeyGate';

export default function SaasLockModal({ cache, onUnlocked }) {
  const { lang } = useLang();
  const isUr = lang === 'ur';
  const tr = (enText, urText) => isUr ? urText : enText;
  const domain = getShopigoTenantDomain();
  const [keyInput, setKeyInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState(null);
  const [copied, setCopied] = useState(false);
  const [pendingRecoveryKey, setPendingRecoveryKey] = useState('');
  const [resolvedShop, setResolvedShop] = useState(null);

  const isRevoked = Boolean(cache?.isRevoked || cache?.status === 'revoked');
  const canStartTrial = !isRevoked && (!cache || cache.status === 'unactivated');

  const handleCopyDomain = () => {
    navigator.clipboard?.writeText(domain).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCheck = async () => {
    setLoading(true);
    setMsg(null);
    const res = await shopigoSaasService.syncSaasDomainStatus();
    setLoading(false);
    if (!shopigoSaasService.isPortalLocked()) {
      onUnlocked();
    } else if (!res.online) {
      setMsg({ ok: false, text: tr('Cloud server unreachable. Check internet.', 'کلاؤڈ سرور سے رابطہ نہیں ہو سکا، انٹرنیٹ چیک کریں۔') });
    } else {
      setMsg({ ok: false, text: tr('Portal still waiting for activation from MBA SoftHub Admin.', 'پورٹل ایم بی اے سافٹ ہب ایڈمن سے منظوری کا منتظر ہے۔') });
    }
  };

  const handleTrial = async () => {
    setLoading(true);
    setMsg(null);
    const res = await shopigoSaasService.startTrial(cache?.clientName);
    setLoading(false);
    if (res.success && res.recoveryKey) {
      setPendingRecoveryKey(res.recoveryKey);
    } else if (res.success) {
      onUnlocked();
    } else {
      setMsg({ ok: false, text: res.message });
    }
  };

  const doActivate = async (resolvedDomain) => {
    setLoading(true);
    setMsg(null);
    const res = await shopigoSaasService.activateKey(keyInput.trim(), cache?.clientName, { domain: resolvedDomain });
    setLoading(false);
    if (res.success) {
      setResolvedShop(null);
      onUnlocked();
    } else {
      setMsg({ ok: false, text: res.message });
    }
  };

  // License key first identifies its shop (resolve-key): a correct key on
  // the wrong domain must read "Shop mil gayi", never "key ghalat hai".
  const handleActivate = async (e) => {
    e.preventDefault();
    if (!keyInput.trim()) return;
    if (classifySaasKey(keyInput) !== 'license') {
      await doActivate(undefined);
      return;
    }
    setLoading(true);
    setMsg(null);
    const found = await shopigoSaasService.resolveKey(keyInput.trim());
    setLoading(false);
    if (found.found) {
      setResolvedShop(found);
    } else if (found.offline) {
      // No server: keep the offline local-key path working.
      await doActivate(undefined);
    } else {
      setMsg({ ok: false, text: found.message });
    }
  };

  if (pendingRecoveryKey) {
    return (
      <RecoveryKeyGateOverlay
        recoveryKey={pendingRecoveryKey}
        heading="Aap ki Recovery Key"
        proceedLabel="Portal Mein Jayein"
        onProceed={async () => {
          setPendingRecoveryKey('');
          shopigoSaasService.clearRecoveryGate();
          await shopigoSaasService.syncSaasDomainStatus();
          onUnlocked();
        }}
      />
    );
  }

  return (
    <div className="preserve-dark fixed inset-0 z-[120] bg-slate-950/95 backdrop-blur-md flex items-center justify-center p-4 text-slate-100">
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-3xl bg-slate-900 border border-emerald-500/35 p-5 sm:p-6 shadow-2xl space-y-4">
        <div>
          <span className="inline-block text-[10px] font-black uppercase px-2.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/30 mb-1.5">
            {isRevoked ? tr('PORTAL REVOKED', 'پورٹل منسوخ') : tr('SUBSCRIPTION REQUIRED', 'سبسکرپشن درکار ہے')}
          </span>
          <h2 className="text-lg font-black text-white truncate">{cache?.clientName || tr('Shopigo Cloud POS', 'شوپیگو کلاؤڈ پی او ایس')}</h2>
          <p className="text-xs text-slate-400 truncate">{domain} • MBA SoftHub SaaS</p>
        </div>

        <div className="p-3 rounded-2xl bg-slate-950 border border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-[11px] text-slate-400">{tr('Portal Domain', 'پورٹل ڈومین')}</div>
            <div className="text-xs font-mono font-bold text-emerald-300 truncate">{domain}</div>
          </div>
          <button
            type="button"
            onClick={handleCopyDomain}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 border border-slate-700 cursor-pointer shrink-0"
          >
            {copied ? tr('Copied!', 'کاپی ہو گیا!') : tr('Copy', 'کاپی')}
          </button>
        </div>

        {canStartTrial && (
          <div className="p-3.5 rounded-2xl bg-emerald-950/35 border border-emerald-500/30 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-black text-emerald-300">{tr('1-Month (30-Day) Free Web Trial · 1/IP', '1 ماہ (30 دن) کا مفت ویب ٹرائل · 1 فی آئی پی')}</div>
              <div className="text-[11px] text-slate-300">{tr('Full POS, Inventory & Khata free for 30 days.', 'مکمل پی او ایس، اسٹاک اور کھاتہ 30 دن کے لیے مفت آزمائیں۔')}</div>
            </div>
            <button
              type="button"
              onClick={handleTrial}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer shrink-0"
            >
              {tr('Start 1-Month Trial', '1 ماہ ٹرائل شروع کریں')}
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <div className="p-2.5 rounded-2xl bg-slate-950/80 border border-cyan-500/30 text-center">
            <div className="text-[10px] font-black uppercase text-cyan-300">{tr('Monthly Plan', 'ماہانہ پلان')}</div>
            <div className="text-base font-black text-white">$5 <span className="text-[11px] font-normal text-slate-400">/ {tr('month', 'ماہ')}</span></div>
          </div>
          <div className="p-2.5 rounded-2xl bg-slate-950/80 border border-amber-500/40 text-center">
            <div className="text-[10px] font-black uppercase text-amber-300">{tr('One-Time Lifetime', 'لائف ٹائم لائسنس')}</div>
            <div className="text-base font-black text-white">$120 <span className="text-[11px] font-normal text-slate-400">{tr('one-time', 'ایک بار')}</span></div>
          </div>
        </div>

        <form onSubmit={handleActivate} className="space-y-2">
          <label className="block text-xs font-bold text-slate-300">{tr('Enter Cloud SaaS Key', 'کلاؤڈ لائسنس کی درج کریں')}</label>
          <div className="flex gap-2">
            <input
              type="text"
              value={keyInput}
              placeholder="MBA-SAAS-SHP-..."
              onChange={(e) => { setKeyInput(e.target.value); setResolvedShop(null); }}
              className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded-xl px-3 py-2 text-xs font-mono text-white outline-none focus:border-emerald-500"
            />
            <button
              type="submit"
              disabled={loading || !keyInput.trim()}
              className="px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-black text-xs cursor-pointer shrink-0"
            >
              {tr('Activate', 'فعال کریں')}
            </button>
          </div>
          <p className="text-[11px] text-slate-400">License Key par domain likhne ki zaroorat nahi — shop key se khud pehchan li jayegi.</p>
        </form>

        {resolvedShop && (
          <div className="p-3.5 rounded-2xl bg-emerald-950/40 border border-emerald-500/40 space-y-2.5" data-testid="resolved-shop-confirm">
            <p className="text-sm font-black text-emerald-200">
              Shop mil gayi: {resolvedShop.shopName || resolvedShop.domain}
            </p>
            <p className="text-[11px] text-slate-300">
              Domain: <span className="font-mono font-bold text-emerald-300">{resolvedShop.domain}</span>
              {resolvedShop.expiresAt ? ` • Muddat: ${resolvedShop.expiresAt}` : ''}
            </p>
            {resolvedShop.domain !== domain && (
              <p className="text-[11px] text-amber-300">
                Aap is waqt {domain} par hain, ye key {resolvedShop.domain} ki hai — activate karne par portal usi shop ka khul jayega.
              </p>
            )}
            <p className="text-xs font-bold text-slate-200">Aage barhein?</p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => doActivate(resolvedShop.domain)}
                className="flex-1 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-xs cursor-pointer"
              >
                {loading ? 'Activate ho raha hai…' : 'Han, Activate Karein'}
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => setResolvedShop(null)}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs border border-slate-700 cursor-pointer"
              >
                Nahi, Key Badlein
              </button>
            </div>
          </div>
        )}

        {msg && (
          <div className={`p-2.5 rounded-xl border text-xs font-semibold ${msg.ok ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300' : 'bg-rose-950/50 border-rose-500/40 text-rose-300'}`}>
            {msg.text}
          </div>
        )}

        <div className="flex gap-2 pt-1">
          <a
            href={`https://wa.me/923037700067?text=${encodeURIComponent(`Assalam-o-Alaikum, please activate Shopigo SaaS Portal: ${domain}`)}`}
            target="_blank"
            rel="noreferrer"
            className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs text-center"
          >
            {tr('WhatsApp Activation', 'واٹس ایپ ایکٹیویشن')}
          </a>
          <button
            type="button"
            onClick={handleCheck}
            disabled={loading}
            className="py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs border border-slate-700 cursor-pointer"
          >
            {loading ? tr('Checking...', 'چیک جاری...') : tr('Check Status', 'اسٹیٹس چیک')}
          </button>
        </div>
      </div>
    </div>
  );
}
