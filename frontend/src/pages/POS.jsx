/* I18N-POS-ADD: {"en": {"pos.postTo": "Post to", "pos.chargeToTable": "Charge to table", "pos.chargeToRoom": "Charge to room", "pos.chargedTable": "Charged to table", "pos.chargedRoom": "Charged to room", "pos.selectTable": "Select table", "pos.selectRoom": "Select room", "pos.noTables": "No tables available", "pos.noRooms": "No occupied rooms"}, "ur": {"pos.postTo": "کھاتے میں ڈالیں", "pos.chargeToTable": "ٹیبل پر چارج", "pos.chargeToRoom": "کمرے پر چارج", "pos.chargedTable": "ٹیبل پر چارج کر دیا گیا", "pos.chargedRoom": "کمرے پر چارج کر دیا گیا", "pos.selectTable": "ٹیبل منتخب کریں", "pos.selectRoom": "کمرہ منتخب کریں", "pos.noTables": "کوئی ٹیبل دستیاب نہیں", "pos.noRooms": "کوئی مصروف کمرہ نہیں"}} */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../auth';
import { useLang } from '../lang';
import { useToast } from '../toast';
import { api, productsApi, salesApi, fmtRs, assetUrl } from '../api';
import { Link, useLocation } from 'react-router-dom';
import { BUSINESS_SUITES } from '../components/Shell';
import Receipt from '../components/Receipt';
import { waLink } from '../utils/waUtils';
import { db, nextLocalInvoiceNo } from '../offline/db';
import { ensureDexieSeeded } from '../offline/cloudFallback';
import { pullAll } from '../offline/sync';
import { useOffline } from '../offline/useOffline';
import {
  Button, Input, Field, Modal, ConfirmModal, Skeleton, EmptyState,
  StockDot, stockStatus, Badge, ProductImage, cx,
} from '../components/ui';
import {
  IconSearch, IconPlus, IconMinus, IconTrash, IconPrint, IconPause,
  IconCash, IconCard, IconSplit, IconCheck, IconBox, IconX, IconReceipt, IconPOS,
} from '../components/icons';
import ManagerPinModal from '../components/ManagerPinModal';
import { InlineAddModal, ADD_NEW_VALUE, addNewLabel } from '../components/InlineAdd';
import { useWindowedList } from '../utils/windowing';
import {
  getProductPack,
  getCategoryPack,
  packMatches,
  normalizeShopigoPack,
} from '../utils/packFilter';
import { cartSerialIssues } from '../utils/serialSale.js';
import { cartVariantQty, effectiveStock } from '../utils/variantStock';
import { productBatches, isExpired } from '../utils/fefo';
import { round2, computeCartTotals, computeTender, isLoyaltyEnabledSetting } from '../utils/saleMath.mjs';
export { getProductPack };

/** Sellable (non-expired) stock; falls back to plain stock when the
 *  product carries no batch/expiry data. */
export function sellableStock(p, variant) {
  const batches = productBatches(p);
  if (batches.length === 0) return effectiveStock(p, variant);
  const batchAvail = batches.filter((b) => !isExpired(b.expiry_date)).reduce((s, b) => s + b.qty, 0);
  return Math.min(effectiveStock(p, variant), batchAvail);
}

export function isFullyExpired(p) {
  const batches = productBatches(p);
  return batches.length > 0 && batches.every((b) => b.qty <= 0 || isExpired(b.expiry_date));
}

export const SUITE_POS_META = {
  grocery: {
    icon: '🛒',
    nameEn: 'Supermarket POS',
    nameUr: 'سپر مارکیٹ پی او ایس',
    cartTitleEn: 'Grocery Cart',
    cartTitleUr: 'گروسری کارٹ',
    emptyHintEn: 'Scan barcode or click items to add to cart',
    emptyHintUr: 'بارکوڈ اسکین کریں یا آئٹم پر کلک کریں',
    nameRoman: 'Supermarket POS (Grocery)',
    cartTitleRoman: 'Grocery Cart (Tokri)',
    emptyHintRoman: 'Barcode scan karein ya item par click karke cart me dalein',
  },
  garments: {
    icon: '👗',
    nameEn: 'Garments & Fashion POS',
    nameUr: 'گارمنٹس و فیشن کاؤنٹر',
    cartTitleEn: 'Fashion Shopping Bag',
    cartTitleUr: 'کپڑے و جوتے بیگ',
    emptyHintEn: 'Select size/color matrix variants or scan price tag',
    emptyHintUr: 'سائز و رنگ منتخب کریں یا بارکوڈ اسکین کریں',
    nameRoman: 'Garments aur Fashion POS',
    cartTitleRoman: 'Kapron ka Bag (Cart)',
    emptyHintRoman: 'Size/rang chunein ya price tag scan karein',
  },
  retail: {
    icon: '🔧',
    nameEn: 'Hardware & Sanitary POS',
    nameUr: 'ہارڈویئر و سینیٹری بلنگ',
    cartTitleEn: 'Hardware Cart',
    cartTitleUr: 'ہارڈویئر کارٹ',
    emptyHintEn: 'Select hardware fittings, sanitary parts or search SKU',
    emptyHintUr: 'ہارڈویئر یا سینیٹری پارٹس منتخب کریں',
    nameRoman: 'Hardware aur Sanitary POS',
    cartTitleRoman: 'Hardware Cart (Tokri)',
    emptyHintRoman: 'Hardware fittings, sanitary parts chunein ya SKU dhoondein',
  },
  hardware: {
    icon: '🔧',
    nameEn: 'Hardware & Sanitary POS',
    nameUr: 'ہارڈویئر و سینیٹری بلنگ',
    cartTitleEn: 'Hardware Cart',
    cartTitleUr: 'ہارڈویئر کارٹ',
    emptyHintEn: 'Select hardware fittings, sanitary parts or search SKU',
    emptyHintUr: 'ہارڈویئر یا سینیٹری پارٹس منتخب کریں',
    nameRoman: 'Hardware aur Sanitary POS',
    cartTitleRoman: 'Hardware Cart (Tokri)',
    emptyHintRoman: 'Hardware fittings, sanitary parts chunein ya SKU dhoondein',
  },
  distribution: {
    icon: '🚚',
    nameEn: 'FMCG Distribution & Wholesale POS',
    nameUr: 'ڈسٹری بیوشن و ہول سیل کاؤنٹر',
    cartTitleEn: 'Wholesale Dispatch Cart',
    cartTitleUr: 'ڈسٹری بیوشن کارٹ',
    emptyHintEn: 'Select wholesale cartons, FMCG items or search SKU',
    emptyHintUr: 'ہول سیل کارٹن یا ایف ایم سی جی آئٹم منتخب کریں',
    nameRoman: 'FMCG Distribution aur Wholesale POS',
    cartTitleRoman: 'Wholesale Dispatch Cart',
    emptyHintRoman: 'Wholesale carton, FMCG item chunein ya SKU dhoondein',
  },
  chakki: {
    icon: '🌾',
    nameEn: 'Atta Chakki & Milling Counter',
    nameUr: 'آٹا چکی و غلہ کاؤنٹر',
    cartTitleEn: 'Milling & Flour Batch',
    cartTitleUr: 'آٹا چکی پرچی',
    emptyHintEn: 'Add grinding peesai, flour bags or wheat items',
    emptyHintUr: 'پسائی، آٹا تھیلا یا گندم آئٹم شامل کریں',
    nameRoman: 'Atta Chakki aur Milling Counter',
    cartTitleRoman: 'Peesai aur Aata Batch',
    emptyHintRoman: 'Peesai, aata thaila ya gandum item add karein',
  },
  cosmetics: {
    icon: '💄',
    nameEn: 'Cosmetics & Beauty POS',
    nameUr: 'کاسمیٹکس و بیوٹی کاؤنٹر',
    cartTitleEn: 'Beauty Basket',
    cartTitleUr: 'بیوٹی باسکٹ',
    emptyHintEn: 'Select makeup, skincare, perfumes or scan barcode',
    emptyHintUr: 'میک اپ، سکن کیئر یا پرفیوم منتخب کریں',
    nameRoman: 'Cosmetics aur Beauty POS',
    cartTitleRoman: 'Beauty Basket (Tokri)',
    emptyHintRoman: 'Makeup, skincare, perfume chunein ya barcode scan karein',
  },
  pharmacy: {
    icon: '💊',
    nameEn: 'Pharmacy & Medical POS',
    nameUr: 'فارمیسی و میڈیکل کاؤنٹر',
    cartTitleEn: 'Prescription Basket',
    cartTitleUr: 'میڈیسن باسکٹ',
    emptyHintEn: 'Scan medicine barcode or search generic formula',
    emptyHintUr: 'ادویات کا بارکوڈ اسکین کریں یا فارمولا تلاش کریں',
    nameRoman: 'Pharmacy aur Medical POS',
    cartTitleRoman: 'Dawai ki Tokri',
    emptyHintRoman: 'Dawai ka barcode scan karein ya formula dhoondein',
  },
  campus: {
    icon: '🏫',
    nameEn: 'School Campus & Uniform Store',
    nameUr: 'اسکول کیمپس و یونیفارم کاؤنٹر',
    cartTitleEn: 'Campus Supplies Cart',
    cartTitleUr: 'اسکول سپلائیز کارٹ',
    emptyHintEn: 'Add uniform, books, or stationary items for student',
    emptyHintUr: 'طالب علم کے لیے یونیفارم یا کتب منتخب کریں',
    nameRoman: 'School Campus aur Uniform Store',
    cartTitleRoman: 'Campus Samaan Cart',
    emptyHintRoman: 'Student ke liye uniform, kitabain ya stationary add karein',
  },
  all: {
    icon: '⚡',
    nameEn: 'Mega Enterprise POS',
    nameUr: 'میگا ای آر پی پی او ایس',
    cartTitleEn: 'Enterprise Cart',
    cartTitleUr: 'آل اِن ون کارٹ',
    emptyHintEn: 'All products and multi-store items available',
    emptyHintUr: 'تمام اسٹورز اور ماڈیولز کے آئٹمز دستیاب ہیں',
    nameRoman: 'Mega Enterprise POS',
    cartTitleRoman: 'Enterprise Cart (Tokri)',
    emptyHintRoman: 'Sab products aur multi-store items dastiyab hain',
  },
  electronics: {
    icon: '📱',
    nameEn: 'Electronics & Solar POS',
    nameUr: 'الیکٹرانکس و سولر پی او ایس',
    cartTitleEn: 'Electronics Cart',
    cartTitleUr: 'الیکٹرانکس کارٹ',
    emptyHintEn: 'Scan IMEI, serial number or product SKU',
    emptyHintUr: 'آئی ایم ای آئی، سیریل یا آئٹم منتخب کریں',
    nameRoman: 'Electronics aur Solar POS',
    cartTitleRoman: 'Electronics Cart (Tokri)',
    emptyHintRoman: 'IMEI, serial number ya product SKU scan karein',
  },
};

export const SUITE_DEFAULT_CATS = {
  chakki: [
    { name: 'Raw Wheat', name_ur: 'گندم خام', icon: '🌾', pack: 'chakki', sort_order: 1 },
    { name: 'Flour Bags', name_ur: 'چکی آٹا و تھیلے', icon: '🍚', pack: 'chakki', sort_order: 2 },
    { name: 'By-Products', name_ur: 'چوکر، سوجی و میدہ', icon: '🌾', pack: 'chakki', sort_order: 3 },
    { name: 'Milling Services', name_ur: 'چکی پسائی و کٹوتی', icon: '⚙️', pack: 'chakki', sort_order: 4 },
  ],
  cosmetics: [
    { name: 'Makeup', name_ur: 'میک اپ و شیڈز', icon: '💄', pack: 'cosmetics', sort_order: 1 },
    { name: 'Skincare', name_ur: 'سکن کیئر و لوشن', icon: '🧴', pack: 'cosmetics', sort_order: 2 },
    { name: 'Fragrances', name_ur: 'پرفیومز و باڈی مسٹ', icon: '🌸', pack: 'cosmetics', sort_order: 3 },
    { name: 'Haircare', name_ur: 'ہیئر کیئر و شیمپو', icon: '💇‍♀️', pack: 'cosmetics', sort_order: 4 },
    { name: 'Nail & Beauty', name_ur: 'نیلز و بیوٹی لوازمات', icon: '💅', pack: 'cosmetics', sort_order: 5 },
  ],
  garments: [
    { name: 'Suits & Shirts', name_ur: 'سوٹس و شرٹس', icon: '👔', pack: 'garments', sort_order: 1 },
    { name: 'Pants & Trousers', name_ur: 'پینٹس و جینز', icon: '👖', pack: 'garments', sort_order: 2 },
    { name: 'Ladies Collection', name_ur: 'خواتین کلیکشن', icon: '👗', pack: 'garments', sort_order: 3 },
    { name: 'Footwear', name_ur: 'جوتے و سینڈلز', icon: '👞', pack: 'garments', sort_order: 4 },
  ],
  retail: [
    { name: 'Tools & Machinery', name_ur: 'ٹولز و مشینری', icon: '🔧', pack: 'retail', sort_order: 1 },
    { name: 'Sanitary & Pipes', name_ur: 'سینیٹری و پائپس', icon: '🚿', pack: 'retail', sort_order: 2 },
    { name: 'Paints & Chemicals', name_ur: 'پینٹ و کیمیکلز', icon: '🎨', pack: 'retail', sort_order: 3 },
    { name: 'Fittings & Screws', name_ur: 'فٹنگز و نٹ بولٹ', icon: '🔩', pack: 'retail', sort_order: 4 },
  ],
  hardware: [
    { name: 'Tools & Machinery', name_ur: 'ٹولز و مشینری', icon: '🔧', pack: 'hardware', sort_order: 1 },
    { name: 'Sanitary & Pipes', name_ur: 'سینیٹری و پائپس', icon: '🚿', pack: 'hardware', sort_order: 2 },
    { name: 'Paints & Chemicals', name_ur: 'پینٹ و کیمیکلز', icon: '🎨', pack: 'hardware', sort_order: 3 },
    { name: 'Fittings & Screws', name_ur: 'فٹنگز و نٹ بولٹ', icon: '🔩', pack: 'hardware', sort_order: 4 },
  ],
  distribution: [
    { name: 'Pulses & Oil', name_ur: 'دالیں و کوکنگ آئل', icon: '🥫', pack: 'grocery', sort_order: 1 },
    { name: 'Beverages & Snacks', name_ur: 'مشروبات و سنیکس', icon: '🧃', pack: 'grocery', sort_order: 2 },
    { name: 'Household & Soaps', name_ur: 'صابن و سرف', icon: '🧼', pack: 'grocery', sort_order: 3 },
    { name: 'Wholesale Cartons', name_ur: 'ہول سیل کارٹن', icon: '📦', pack: 'distribution', sort_order: 4 },
  ],
  grocery: [
    { name: 'Pulses & Oil', name_ur: 'دالیں و کوکنگ آئل', icon: '🥫', pack: 'grocery', sort_order: 1 },
    { name: 'Rice & Flour', name_ur: 'چاول، چینی و آٹا', icon: '🍚', pack: 'grocery', sort_order: 2 },
    { name: 'Beverages & Snacks', name_ur: 'مشروبات و سنیکس', icon: '🧃', pack: 'grocery', sort_order: 3 },
    { name: 'Household & Soaps', name_ur: 'صابن و سرف', icon: '🧼', pack: 'grocery', sort_order: 4 },
  ],
  pharmacy: [
    { name: 'Tablets & Capsules', name_ur: 'گولیاں و کیپسول', icon: '💊', pack: 'pharmacy', sort_order: 1 },
    { name: 'Syrups & Suspensions', name_ur: 'شربت و سیرپ', icon: '🧪', pack: 'pharmacy', sort_order: 2 },
    { name: 'Injections', name_ur: 'انجیکشن و اینٹی بائیوٹکس', icon: '💉', pack: 'pharmacy', sort_order: 3 },
    { name: 'Surgical & First Aid', name_ur: 'طبی آلات و پٹیاں', icon: '🩹', pack: 'pharmacy', sort_order: 4 },
  ],
  campus: [
    { name: 'Books & Syllabi', name_ur: 'درسی کتب و کاپیاں', icon: '📚', pack: 'campus', sort_order: 1 },
    { name: 'School Uniforms', name_ur: 'اسکول یونیفارم', icon: '👕', pack: 'campus', sort_order: 2 },
    { name: 'Bags & Stationery', name_ur: 'بیگز و اسٹیشنری', icon: '🎒', pack: 'campus', sort_order: 3 },
  ],
};

const HELD_KEY = 'shopigo_held_v1';
const COUNTER_SLIPS_KEY = 'shopigo_pending_counter_slips_v1';

function loadHeld() {
  try {
    return JSON.parse(localStorage.getItem(HELD_KEY) || '[]');
  } catch {
    return [];
  }
}
function saveHeld(list) {
  try {
    localStorage.setItem(HELD_KEY, JSON.stringify(list));
  } catch {
    /* noop */
  }
}

function loadCounterSlips() {
  try {
    return JSON.parse(localStorage.getItem(COUNTER_SLIPS_KEY) || '[]');
  } catch {
    return [];
  }
}

function saveCounterSlips(list) {
  try {
    localStorage.setItem(COUNTER_SLIPS_KEY, JSON.stringify(list));
  } catch {}
}

function nextTokenNo() {
  try {
    const today = new Date().toISOString().split('T')[0];
    const lastDate = localStorage.getItem('shopigo_token_date') || '';
    let seq = parseInt(localStorage.getItem('shopigo_token_seq') || '100', 10);
    if (lastDate !== today) {
      seq = 100;
      localStorage.setItem('shopigo_token_date', today);
    }
    seq += 1;
    localStorage.setItem('shopigo_token_seq', String(seq));
    return `T-${seq}`;
  } catch {
    return `T-${Math.floor(100 + Math.random() * 900)}`;
  }
}

function playChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.1);
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  } catch {}
}

function resolveTierUnitPrice(p, variant, tier = 'auto', qty = 1) {
  if (!p && !variant) return 0;
  const retail = Number(variant ? variant.price : (p?.sale_rate ?? 0)) || 0;
  const ws = Number(variant?.wholesale_price ?? p?.wholesale_rate ?? 0) || 0;
  const dst = Number(p?.distributor_rate ?? ws ?? 0) || 0;
  const minWsQty = Number(p?.wholesale_min_qty || 0);
  if (tier === 'distributor' && dst > 0) return dst;
  if (tier === 'wholesale' && ws > 0) return ws;
  if (tier === 'auto' && ws > 0 && minWsQty > 0 && Number(qty) >= minWsQty) return ws;
  return retail;
}
function unitPrice(p, variant) {
  return resolveTierUnitPrice(p, variant, 'retail', 1);
}
function availStock(p, variant) {
  if (!p && !variant) return 0;
  return Number(variant ? variant.stock_qty : (p?.stock_qty ?? 0)) || 0;
}

export function getProductEmoji(p) {
  if (!p) return '📦';
  const name = `${p.name || ''} ${p.name_ur || ''}`.toLowerCase();
  const cat = (p.category || '').toLowerCase();
  if (name.includes('daal') || name.includes('dal') || cat.includes('pulse') || name.includes('دال')) return '🌾';
  if (name.includes('rice') || cat.includes('rice') || name.includes('چاول')) return '🍚';
  if (name.includes('oil') || name.includes('ghee') || name.includes('آئل') || name.includes('گھی')) return '🥫';
  if (name.includes('sugar') || name.includes('چینی')) return '🧂';
  if (name.includes('flour') || name.includes('atta') || name.includes('آٹا') || name.includes('wheat') || name.includes('گندم')) return '🌾';
  if (name.includes('tea') || name.includes('chai') || name.includes('چائے')) return '🫖';
  if (name.includes('milk') || name.includes('dairy') || name.includes('دودھ')) return '🥛';
  if (name.includes('drink') || name.includes('cola') || name.includes('beverage') || name.includes('شربت')) return '🧃';
  if (name.includes('biscuit') || name.includes('cookie') || name.includes('بسکٹ')) return '🍪';
  if (name.includes('soap') || name.includes('detergent') || name.includes('صابن') || name.includes('سرف')) return '🧼';
  if (name.includes('shampoo') || name.includes('lotion') || cat.includes('skincare')) return '🧴';
  if (name.includes('perfume') || name.includes('attar') || cat.includes('fragrance')) return '🌸';
  if (name.includes('lipstick') || cat.includes('makeup')) return '💄';
  if (cat.includes('garments') || name.includes('shirt') || name.includes('suit') || name.includes('pant')) return '👗';
  if (cat.includes('hardware') || name.includes('tool') || name.includes('screw')) return '🔧';
  if (cat.includes('pharmacy') || name.includes('tablet') || name.includes('syrup') || name.includes('panadol')) return '💊';
  return '📦';
}

export function isGroceryScaleProduct(p) {
  if (!p) return false;
  const u = (p.unit || '').toLowerCase().trim();
  // Packaged multi-kg bags (e.g. 'bag', '20kg bag') sell as whole bags at bag rate rather than per-kg scale pricing
  if (['kg', 'gm', 'gram', 'g'].includes(u)) return true;
  if (u === 'ltr' || u === 'liter') {
    const rp = (p.pack || '').toLowerCase();
    return rp === 'grocery' || !rp;
  }
  return false;
}

// ---------------- Product tile ----------------
// Memoized: with a windowed grid of 60+ tiles, cart/search state changes
// must not re-render every tile on each keystroke.
const ProductTile = memo(function ProductTile({ p, onAdd, pulse, highlighted }) {
  const status = stockStatus(p);
  const expiredBlocked = isFullyExpired(p);
  const disabled = status === 'out' || expiredBlocked;
  const hasVariants = (p.variants || []).length > 0;
  const isScale = isGroceryScaleProduct(p);
  const emoji = getProductEmoji(p);

  return (
    <button
      onClick={() => onAdd(p)}
      disabled={disabled}
      className={cx(
        'card neon-card p-3 text-start min-h-[104px] flex gap-3 items-center transition active:scale-[0.97] group relative overflow-hidden',
        disabled ? 'opacity-40 cursor-not-allowed' : 'hover:border-emerald-500 hover:shadow-[0_0_15px_rgba(16,185,129,0.25)] cursor-pointer',
        pulse && 'tile-pulse',
        highlighted && 'ring-2 ring-emerald-500 ring-offset-1 dark:ring-offset-slate-900 border-emerald-500'
      )}
      aria-current={highlighted || undefined}
      data-highlighted={highlighted || undefined}
    >
      <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-xl overflow-hidden shrink-0 bg-gray-100 dark:bg-white/5 border border-line dark:border-white/10 flex items-center justify-center text-2xl sm:text-3xl shadow-2xs">
        {p.image_url ? (
          <img src={assetUrl(p.image_url)} alt={p.name} className="w-full h-full object-cover group-hover:scale-105 transition" loading="lazy" />
        ) : (
          <span className="group-hover:scale-110 transition">{emoji}</span>
        )}
      </div>
      <div className="flex-1 min-w-0 self-stretch flex flex-col justify-between py-0.5 gap-1">
        <div className="flex items-start justify-between gap-1.5">
          <span className="text-[13px] font-bold leading-snug line-clamp-2 text-[#111418] dark:text-gray-100">
            {p.name}
          </span>
          <StockDot product={p} className="mt-1 shrink-0" />
        </div>
        <div className="space-y-1">
          <div className="flex items-baseline justify-between gap-1 flex-wrap">
            <span className="font-mono font-black text-accent-dark dark:text-accent-strong text-sm whitespace-nowrap">
              {fmtRs(p.sale_rate)}
            </span>
            {p.unit && (
              <span className="text-[10px] text-muted font-bold whitespace-nowrap">/ {p.unit}</span>
            )}
          </div>
          {(hasVariants || isScale) && (
            <div className="flex flex-wrap items-center gap-1">
              {hasVariants && (
                <div className="flex flex-col gap-0.5 w-full">
                  <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-bold text-[10px] truncate max-w-full">
                    {p.variants.slice(0, 2).map((v) => `${String(v.variant_name || '').split('(')[0].trim()} Rs ${v.price || p.sale_rate}`).join(' · ')}
                  </span>
                </div>
              )}
              {isScale && (
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-[10px] whitespace-nowrap">
                  ⚖️ Scale
                </span>
              )}
            </div>
          )}
          {expiredBlocked && (
            <span className="px-1.5 py-0.5 rounded bg-red-600 text-white font-black text-[10px] whitespace-nowrap self-start">
              EXPIRED — BLOCKED
            </span>
          )}
        </div>
      </div>
    </button>
  );
});

// ---------------- Numpad ----------------
function Numpad({ onKey }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back', 'C'];
  return (
    <div className="grid grid-cols-3 gap-2">
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => onKey(k)}
          className="min-h-[52px] rounded-[8px] bg-gray-100 dark:bg-white/10 hover:bg-gray-200 dark:hover:bg-white/15 font-mono font-bold text-lg text-[#111418] dark:text-gray-100 transition active:scale-95 flex items-center justify-center"
        >
          {k === 'back' ? (
            <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 5H8l-5 7 5 7h13a1 1 0 0 0 1-1V6a1 1 0 0 0-1-1z" />
              <line x1="18" y1="9" x2="12" y2="15" />
              <line x1="12" y1="9" x2="18" y2="15" />
            </svg>
          ) : (
            k
          )}
        </button>
      ))}
    </div>
  );
}

// ================= POS page =================
export default function POS() {
  const { t, lang } = useLang();
  const toast = useToast();
  const { user } = useAuth();
  // POS product search is LOCAL to this screen (Round 11): it must
  // never inherit the topbar global-search query from another screen.
  const [q, setQ] = useState('');
  // Connectivity: drives Dexie-first catalog + offline sale capture.
  const { online } = useOffline();

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('');
  const [cart, setCart] = useState([]);
  const [customer, setCustomer] = useState('');
  const { search: routerSearch } = useLocation();
  const isQuoteMode = useMemo(() => new URLSearchParams(routerSearch || '').get('mode') === 'quotation', [routerSearch]);
  const [discount, setDiscount] = useState(0);
  const [taxRate, setTaxRate] = useState(0);
  const [store, setStore] = useState({});
  const [activePack, setActivePack] = useState(() => normalizeShopigoPack(localStorage.getItem('shopigo_active_pack') || 'grocery'));
  const [suiteModalOpen, setSuiteModalOpen] = useState(false);
  const [cardAuthCode, setCardAuthCode] = useState('');
  const [cardNetwork, setCardNetwork] = useState('Visa');
  const [dbCategories, setDbCategories] = useState([]);
  const [managerPinModal, setManagerPinModal] = useState(null);
  // Server-issued manager approval token (5-min, tenant-bound). Sent with
  // the sale so the backend accepts cashier discounts / rate overrides.
  const [managerApprovalToken, setManagerApprovalToken] = useState(null);
  const [priceTier, setPriceTier] = useState('auto'); // 'auto' | 'retail' | 'wholesale' | 'distributor'
  const [warehouseId, setWarehouseId] = useState('wh_shop');
  const [warehouses, setWarehouses] = useState([
    { id: 'wh_shop', name: 'Main Shop Counter' },
    { id: 'wh_godown', name: 'Central Godown #1' },
    { id: 'wh_van', name: 'Delivery Van #1' },
  ]);
  const [inStockSerials, setInStockSerials] = useState([]);

  // Listen to business pack changes dispatched by Topbar switcher or Settings
  useEffect(() => {
    const onPackChange = (e) => {
      const p = normalizeShopigoPack(e.detail?.pack || localStorage.getItem('shopigo_active_pack') || 'grocery');
      setActivePack(p);
      setStore((prev) => ({ ...prev, business_pack: p }));
      setCategory(''); // reset category filter to All on pack switch
      setQ(''); // clear stale search across suites (Bug 18)
    };
    window.addEventListener('shopigo_pack_changed', onPackChange);
    return () => window.removeEventListener('shopigo_pack_changed', onPackChange);
  }, []);

  const currentPackKey = normalizeShopigoPack(activePack || store.business_pack || 'grocery');
  const suiteMeta = SUITE_POS_META[currentPackKey] || SUITE_POS_META.grocery;

  const [variantFor, setVariantFor] = useState(null);
  const [payOpen, setPayOpen] = useState(false);
  const [payMethod, setPayMethod] = useState('cash');
  const [tendered, setTendered] = useState('');
  const [splitRows, setSplitRows] = useState([
    { method: 'cash', amount: '' },
    { method: 'card', amount: '' },
    { method: 'credit', amount: '' },
  ]);
  const [placing, setPlacing] = useState(false);

  // Category CRUD State in POS
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catEditing, setCatEditing] = useState(null);
  const [catName, setCatName] = useState('');
  const [catNameUr, setCatNameUr] = useState('');
  const [catIcon, setCatIcon] = useState('📦');
  const [catSort, setCatSort] = useState('0');
  const [catSaving, setCatSaving] = useState(false);
  const [catToDelete, setCatToDelete] = useState(null);

  // Customer & Khata (Due) State in POS
  const [customerList, setCustomerList] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [newCustomerModal, setNewCustomerModal] = useState(false);
  const [newWarehouseModal, setNewWarehouseModal] = useState(false);
  const [newCustForm, setNewCustForm] = useState({ name: '', phone: '', address: '', credit_limit: '50000' });
  const [savingCust, setSavingCust] = useState(false);
  const [dueDate, setDueDate] = useState(() => {
    const d = new Date(Date.now() + 7 * 86400000);
    return d.toISOString().slice(0, 10);
  });
  const [paidInput, setPaidInput] = useState('');
  // Explicit khata choice: when tendered < total, the remainder goes on
  // khata ONLY if the cashier ticks this (or picks Khata / Full Udhar).
  const [khataRemainder, setKhataRemainder] = useState(false);

  // Supermarket Weight & Grain Variant State
  const [groceryWeightModal, setGroceryWeightModal] = useState(null);
  const [selectedSubVariant, setSelectedSubVariant] = useState(null);
  const [weightPreset, setWeightPreset] = useState('1kg'); // '1kg' | '500g' | '250g' | '125g' | '5kg' | '10kg' | 'custom'
  const [customGrams, setCustomGrams] = useState('');
  const [customKg, setCustomKg] = useState('');
  const [customRs, setCustomRs] = useState('');

  const [heldOpen, setHeldOpen] = useState(false);
  const [held, setHeld] = useState(loadHeld);
  const [heldToDelete, setHeldToDelete] = useState(null);

  const [receipt, setReceipt] = useState(null);
  const [receiptFormat, setReceiptFormat] = useState(() => (typeof window !== 'undefined' && localStorage.getItem('shopigo_paper_size')) || '80mm');
  // WhatsApp receipt sharing: asks for the customer's number, then queues
  // the receipt_share alert via /api/alerts/receipt-share.
  const [waShare, setWaShare] = useState({ open: false, phone: '', busy: false });
  const [confirmClear, setConfirmClear] = useState(false);
  const [pulseKey, setPulseKey] = useState('');

  // Charge-to-table / charge-to-room (restaurant & hotel packs)
  const [chargeOpen, setChargeOpen] = useState(null); // 'table' | 'room' | null
  const [chargeTargets, setChargeTargets] = useState([]);
  const [chargeLoading, setChargeLoading] = useState(false);

  // Counter Station vs Cashier Desk vs Direct POS
  const [posStation, setPosStation] = useState(() => localStorage.getItem('shopigo_pos_station_mode') || 'direct');
  const [pendingSlips, setPendingSlips] = useState(loadCounterSlips);
  const [activeToken, setActiveToken] = useState(null);
  const [tokenModal, setTokenModal] = useState(null);
  const [pendingTokensOpen, setPendingTokensOpen] = useState(false);
  const [tokenSearch, setTokenSearch] = useState('');

  const searchRef = useRef(null);
  const discountRef = useRef(null);
  const customerRef = useRef(null);
  const gridScrollRef = useRef(null);
  const [highlightIdx, setHighlightIdx] = useState(0);
  // Idempotency key for the current sale attempt: generated on first
  // submit, reused if the submit is retried (lost response / double
  // tap), cleared when the bill changes or the sale succeeds. The
  // backend and the fallback both dedupe on it.
  const saleUuidRef = useRef(null);
  const getSaleUuid = () => {
    if (!saleUuidRef.current) {
      saleUuidRef.current = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `sale_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    }
    return saleUuidRef.current;
  };
  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  // Real-time Counter Slip Queue listener via BroadcastChannel + storage
  useEffect(() => {
    const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('shopigo_counter_queue') : null;
    if (bc) {
      bc.onmessage = (e) => {
        if (e.data?.type === 'NEW_TOKEN' && e.data?.slip) {
          const incoming = e.data.slip;
          setPendingSlips((prev) => {
            if (prev.some((x) => x.tokenNo === incoming.tokenNo)) return prev;
            return [incoming, ...prev];
          });
          if (posStation === 'cashier' || posStation === 'direct') {
            playChime();
            toast.success(`🎫 ${lang === 'ur' ? 'نیا کاؤنٹر بل' : lang === 'ur-roman' ? 'Naya Counter Bill' : 'New Counter Bill'}: Token #${incoming.tokenNo} (${fmtRs(incoming.total)})`);
          }
        } else if (e.data?.type === 'TOKEN_PAID' && e.data?.tokenNo) {
          setPendingSlips((prev) => prev.filter((x) => x.tokenNo !== e.data.tokenNo));
        }
      };
    }

    const onStorage = (e) => {
      if (e.key === 'shopigo_last_counter_slip' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (parsed?.slip) {
            setPendingSlips(loadCounterSlips());
            if (posStation === 'cashier' || posStation === 'direct') {
              playChime();
            }
          }
        } catch {}
      } else if (e.key === COUNTER_SLIPS_KEY) {
        setPendingSlips(loadCounterSlips());
      }
    };
    window.addEventListener('storage', onStorage);

    return () => {
      bc?.close();
      window.removeEventListener('storage', onStorage);
    };
  }, [posStation, lang, toast]);

  // Load products + settings: local-first from Dexie (renders instantly and
  // works offline), then refresh from the server when online and re-read the
  // cache so Dexie stays the single source of truth.
  useEffect(() => {
    let alive = true;
    const readLocal = async () => {
      try {
        let cached = await db.products.toArray();
        if (!cached || cached.length === 0) {
          await ensureDexieSeeded();
          cached = await db.products.toArray();
        }
        let catRows = await db.categories.toArray();
        let custRows = await db.customers.toArray();
        const [whRows, serRows] = await Promise.all([
          api('/api/warehouses').catch(() => []),
          api('/api/serials?status=in_stock').catch(() => []),
        ]);
        if (alive && Array.isArray(whRows) && whRows.length) setWarehouses(whRows);
        if (alive && Array.isArray(serRows)) setInStockSerials(serRows);
        const srows = await db.settings.toArray();
        const smap = {};
        srows.forEach((r) => {
          smap[r.key] = r.value;
        });
        if (!alive) return false;
        if (cached && cached.length) {
          setProducts(cached);
          setLoading(false);
        }
        if (catRows && catRows.length) {
          setDbCategories(catRows);
        }
        if (custRows && custRows.length) {
          setCustomerList(custRows);
        }
        if (smap.tax_rate !== undefined) setTaxRate(Number(smap.tax_rate) || 0);
        setStore(smap);
        const storedActivePack = normalizeShopigoPack(localStorage.getItem('shopigo_active_pack') || smap.business_pack || 'grocery');
        setActivePack(storedActivePack);
        return cached.length > 0;
      } catch {
        return false;
      }
    };
    (async () => {
      await readLocal();
      if (navigator.onLine) {
        try {
          await pullAll();
          await readLocal();
          const [catRes, custRes] = await Promise.allSettled([
            api('/api/categories'),
            api('/api/customers'),
          ]);
          if (alive && catRes.status === 'fulfilled' && Array.isArray(catRes.value)) {
            setDbCategories(catRes.value);
          }
          if (alive && custRes.status === 'fulfilled' && Array.isArray(custRes.value)) {
            setCustomerList(custRes.value);
          }
        } catch (err) {
          if (alive && err?.message !== 'UNAUTHORIZED' && err?.message !== 'NETWORK_ERROR') {
            toast.error(err.message);
          }
        }
      }
      if (alive) setLoading(false);
    })();

    const onSyncCompleted = () => {
      readLocal();
    };
    window.addEventListener('shopigo_sync_completed', onSyncCompleted);
    window.addEventListener('shopigo_products_updated', onSyncCompleted);
    // Settings saved in the Settings tab (e.g. loyalty on/off) must reach
    // POS without a remount: re-read Dexie on the settings event and
    // whenever the cashier returns to this tab/window.
    window.addEventListener('shopigo_settings_updated', onSyncCompleted);
    window.addEventListener('focus', onSyncCompleted);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') readLocal();
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      alive = false;
      window.removeEventListener('shopigo_sync_completed', onSyncCompleted);
      window.removeEventListener('shopigo_products_updated', onSyncCompleted);
      window.removeEventListener('shopigo_settings_updated', onSyncCompleted);
      window.removeEventListener('focus', onSyncCompleted);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // --- Category CRUD Handlers in POS ---
  const openCatModal = () => {
    setCatEditing(null);
    setCatName('');
    setCatNameUr('');
    setCatIcon('📦');
    setCatSort('0');
    setCatModalOpen(true);
  };

  const editCategory = (c) => {
    setCatEditing(c);
    setCatName(c.name || '');
    setCatNameUr(c.name_ur || '');
    setCatIcon(c.icon || '📦');
    setCatSort(String(c.sort_order || 0));
  };

  const saveCategory = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!catName.trim()) {
      toast.error(lang === 'ur' ? 'براہ کرم زمرہ کا نام درج کریں' : lang === 'ur-roman' ? 'Category ka naam likhein' : 'Category name is required');
      return;
    }
    setCatSaving(true);
    try {
      const body = {
        name: catName.trim(),
        name_ur: catNameUr.trim() || null,
        icon: catIcon || '📦',
        pack: currentPackKey || 'all',
        sort_order: Number(catSort) || 0,
      };
      if (catEditing) {
        const key = encodeURIComponent(catEditing.id || catEditing.name);
        const res = await api(`/api/categories/${key}`, { method: 'PUT', body });
        const updated = { ...catEditing, ...res };
        setDbCategories((prev) => prev.map((x) => ((x.id || x.name) === (catEditing.id || catEditing.name) ? updated : x)));
        await db.categories.put(updated).catch(() => {});
        toast.success(lang === 'ur' ? 'زمرہ کامیابی سے تبدیل ہو گیا' : lang === 'ur-roman' ? 'Category badal gayi' : 'Category updated');
      } else {
        const res = await api('/api/categories', { method: 'POST', body });
        setDbCategories((prev) => [...prev, res]);
        await db.categories.put(res).catch(() => {});
        toast.success(lang === 'ur' ? 'نیا زمرہ شامل ہو گیا' : lang === 'ur-roman' ? 'Nayi category add ho gayi' : 'Category added');
      }
      setCatEditing(null);
      setCatName('');
      setCatNameUr('');
      setCatIcon('📦');
      setCatSort('0');
    } catch (err) {
      toast.error(err.message || 'Error saving category');
    } finally {
      setCatSaving(false);
    }
  };

  const deleteCategory = async (c) => {
    try {
      const key = encodeURIComponent(c.id || c.name);
      await api(`/api/categories/${key}`, { method: 'DELETE' });
      setDbCategories((prev) => prev.filter((x) => (x.id || x.name) !== (c.id || c.name)));
      await db.categories.delete(c.name).catch(() => {});
      if (category.toLowerCase() === (c.name || '').toLowerCase()) setCategory('');
      setCatToDelete(null);
      toast.success(lang === 'ur' ? 'زمرہ حذف کر دیا گیا' : lang === 'ur-roman' ? 'Category delete ho gayi' : 'Category deleted');
    } catch (err) {
      toast.error(err.message || 'Error deleting category');
    }
  };

  // --- Quick Customer Creation in POS ---
  const saveQuickCustomer = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!newCustForm.name.trim()) {
      toast.error(lang === 'ur' ? 'گاہک کا نام درج کریں' : lang === 'ur-roman' ? 'Gahak ka naam likhein' : 'Customer name is required');
      return;
    }
    setSavingCust(true);
    try {
      const res = await api('/api/customers', {
        method: 'POST',
        body: {
          name: newCustForm.name.trim(),
          phone: newCustForm.phone.trim() || null,
          address: newCustForm.address.trim() || null,
          credit_limit: Number(newCustForm.credit_limit) || 50000,
          balance: 0,
        },
      });
      setCustomerList((prev) => [res, ...prev]);
      setSelectedCustomer(res);
      setCustomer(res.name);
      await db.customers.put(res).catch(() => {});
      setNewCustomerModal(false);
      setNewCustForm({ name: '', phone: '', address: '', credit_limit: '50000' });
      toast.success(lang === 'ur' ? `گاہک "${res.name}" شامل ہو گیا` : lang === 'ur-roman' ? `Gahak "${res.name}" add ho gaya` : `Customer "${res.name}" added`);
    } catch (err) {
      toast.error(err.message || 'Failed to add customer');
    } finally {
      setSavingCust(false);
    }
  };

  // Autofocus search
  useEffect(() => {
    searchRef.current?.focus();
  }, []);

  const suiteCategories = useMemo(() => {
    const list = [];
    const seen = new Set();
    const catCount = new Map();

    // Count active products belonging to the current suite per category
    (products || []).forEach((p) => {
      if (!p || p.is_active === false || !p.category) return;
      const resolvedPack = getProductPack(p);
      if (['hotel', 'pharmacy', 'campus', 'restaurant'].includes(resolvedPack)) return;
      const packMatch = currentPackKey === 'all' || packMatches(resolvedPack, currentPackKey);
      if (!packMatch) return;
      const key = String(p.category).trim().toLowerCase();
      if (key) catCount.set(key, (catCount.get(key) || 0) + 1);
    });

    // 1. Categories from DB matching this pack that have products (or custom newly added non-default cats)
    (dbCategories || []).forEach((c) => {
      if (!c || !c.name) return;
      const cPack = getCategoryPack(c);
      if (['hotel', 'pharmacy', 'campus', 'restaurant'].includes(cPack)) return;
      const packMatch = currentPackKey === 'all' || packMatches(cPack, currentPackKey);
      const nameKey = String(c.name).trim().toLowerCase();
      if (packMatch && nameKey && !seen.has(nameKey) && (catCount.get(nameKey) || 0) > 0) {
        seen.add(nameKey);
        list.push(c);
      }
    });

    // 2. Built-in default categories for this pack that actually have suite products
    const defaults = currentPackKey === 'all'
      ? Object.entries(SUITE_DEFAULT_CATS)
          .filter(([k]) => !['pharmacy', 'campus', 'hotel', 'restaurant'].includes(k))
          .flatMap(([, cats]) => cats)
      : (SUITE_DEFAULT_CATS[currentPackKey] || []);
    (defaults || []).forEach((c) => {
      if (!c || !c.name) return;
      const nameKey = String(c.name).trim().toLowerCase();
      if (nameKey && !seen.has(nameKey) && (catCount.get(nameKey) || 0) > 0) {
        seen.add(nameKey);
        list.push(c);
      }
    });

    // 3. Include categories directly from products belonging to this suite
    (products || []).forEach((p) => {
      if (!p || p.is_active === false) return;
      const resolvedPack = getProductPack(p);
      if (['hotel', 'pharmacy', 'campus', 'restaurant'].includes(resolvedPack)) return;
      const packMatch = currentPackKey === 'all' || packMatches(resolvedPack, currentPackKey);
      if (packMatch && p.category) {
        const catKey = String(p.category).trim().toLowerCase();
        if (catKey && !seen.has(catKey)) {
          seen.add(catKey);
          list.push({ name: String(p.category), icon: '📦', pack: resolvedPack });
        }
      }
    });

    return list.sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
  }, [dbCategories, currentPackKey, products]);

  const filtered = useMemo(() => {
    const needle = (q || '').trim().toLowerCase();
    return (products || []).filter((p) => {
      if (!p || p.is_active === false) return false;
      const resolvedPack = getProductPack(p);
      if (['hotel', 'pharmacy', 'campus', 'restaurant'].includes(resolvedPack)) return false;

      // 1. Suite pack filter:
      if (!packMatches(resolvedPack, currentPackKey)) {
        return false;
      }

      // 2. Selected category tab filter:
      if (category && String(p.category || '').toLowerCase() !== String(category).toLowerCase()) {
        return false;
      }

      // 3. Search query match
      if (!needle) return true;
      const baseMatch = [p.name, p.name_ur, p.sku, p.barcode, p.generic_name]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(needle));
      if (baseMatch) return true;
      if ((p.variants || []).some((vr) =>
        [vr?.variant_name, vr?.barcode, vr?.sku].filter(Boolean).some((v) => String(v).toLowerCase().includes(needle))
      )) return true;
      return (inStockSerials || []).some(
        (sr) => String(sr.product_id) === String(p.id) && String(sr.serial_no || '').toLowerCase().includes(needle)
      );
    });
  }, [products, q, category, currentPackKey, inStockSerials]);

  // Windowed product grid: first 60 tiles render immediately, more load as
  // the cashier scrolls — a 2,000-SKU catalog stays at a constant DOM size.
  const {
    visible: visibleProducts,
    hasMore: gridHasMore,
    loadMore: gridLoadMore,
    sentinelRef: gridSentinelRef,
    count: gridCount,
  } = useWindowedList(filtered, { step: 60, resetKey: `${q}|${category}|${currentPackKey}` });

  // Keyboard highlight follows the filtered list; reset to the top result
  // whenever the search/category changes.
  useEffect(() => {
    setHighlightIdx(0);
  }, [q, category, currentPackKey]);

  // Keep the highlighted tile inside the rendered window + viewport.
  useEffect(() => {
    if (highlightIdx >= gridCount && gridHasMore) gridLoadMore();
    const node = gridScrollRef.current?.querySelector('[data-highlighted="true"]');
    node?.scrollIntoView({ block: 'nearest' });
  }, [highlightIdx, gridCount, gridHasMore, gridLoadMore]);

  // ---- Cart ops ----
  const applyPriceTierToCart = useCallback(
    (nextTier, sourceProducts = products) => {
      setPriceTier(nextTier);
      setCart((prev) =>
        prev.map((l) => {
          const prod = sourceProducts.find((p) => p.id === l.product_id);
          if (!prod) return l;
          const variant = (prod.variants || []).find((v) => v.id === l.variant_id) || null;
          const mult = Number(l.unit_multiplier || 1);
          const effectiveBaseQty = l.qty * mult;
          const baseRate = resolveTierUnitPrice(prod, variant, nextTier, effectiveBaseQty);
          return { ...l, base_rate: baseRate, rate: Math.round(baseRate * mult * 100) / 100 };
        })
      );
    },
    [products]
  );

  const toggleCartLineUnit = (key) => {
    setCart((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        const conv = Number(l.unit_conversion || 1);
        if (!(conv > 1 && l.secondary_unit)) return l;
        const isBulk = Number(l.unit_multiplier || 1) > 1;
        const nextMult = isBulk ? 1 : conv;
        const prod = products.find((p) => p.id === l.product_id);
        const variant = (prod?.variants || []).find((v) => v.id === l.variant_id) || null;
        const baseRate = resolveTierUnitPrice(prod, variant, priceTier, l.qty * nextMult) || Number(l.base_rate || l.rate);
        return {
          ...l,
          unit_multiplier: nextMult,
          active_unit: nextMult > 1 ? l.secondary_unit : l.base_unit,
          base_rate: baseRate,
          rate: Math.round(baseRate * nextMult * 100) / 100,
        };
      })
    );
  };

  const setCartLineSerial = (key, serial_no) => {
    setCart((prev) => prev.map((l) => (l.key === key ? { ...l, serial_no } : l)));
  };

  const addToCart = useCallback(
    (p, variant) => {
      if (isFullyExpired(p)) {
        toast.error(t('pos.outOfStock'));
        return;
      }
      const stock = sellableStock(p, variant);
      if (stock <= 0) return;
      // Serial-tracked units each get their own cart line (one IMEI per
      // unit) — qty can never merge two serials into one line.
      const key = p.track_serial
        ? `${p.id}::${variant?.id || ''}::ser${Date.now()}${Math.random().toString(36).slice(2, 5)}`
        : `${p.id}::${variant?.id || ''}`;
      setCart((prev) => {
        // Aggregate across ALL lines of this product+variant (weight lines
        // are keyed per-weight, so per-line checks alone can oversell).
        if (cartVariantQty(prev, p.id, variant?.id || null) + 1 > stock) {
          toast.error(t('pos.outOfStock'));
          return prev;
        }
        const line = prev.find((l) => l.key === key);
        if (line) {
          const nextQty = line.qty + 1;
          const mult = Number(line.unit_multiplier || 1);
          const baseRate = resolveTierUnitPrice(p, variant, priceTier, nextQty * mult);
          return prev.map((l) =>
            l.key === key
              ? { ...l, qty: nextQty, base_rate: baseRate, rate: Math.round(baseRate * mult * 100) / 100 }
              : l
          );
        }
        const rate = resolveTierUnitPrice(p, variant, priceTier, 1);
        return [
          ...prev,
          {
            key,
            product_id: p.id,
            variant_id: variant?.id || null,
            name: p.name,
            variant_name: variant?.variant_name || '',
            sku: variant?.sku || p.sku || p.barcode || p.code || '',
            pack_size: p.pack_size || p.pieces_per_carton || null,
            unit: p.unit || 'pcs',
            base_unit: p.unit || 'pcs',
            secondary_unit: p.secondary_unit || '',
            unit_conversion: Number(p.unit_conversion || 1),
            unit_multiplier: 1,
            active_unit: p.unit || 'pcs',
            track_serial: Boolean(p.track_serial),
            warranty_months: Number(p.warranty_months || 0),
            serial_no: '',
            qty: 1,
            base_rate: rate,
            rate,
            lineDisc: 0,
            max: stock,
          },
        ];
      });
      setPulseKey(key);
      window.setTimeout(() => setPulseKey(''), 450);
      toast.success(`${p.name} · ${t('pos.added')}`);
    },
    [t, toast, priceTier]
  );

  const addGroceryToCart = (p, variant, qtyKg, labelUrdu, customRate = null) => {
    if (isFullyExpired(p)) {
      toast.error(t('pos.outOfStock'));
      return;
    }
    const stock = sellableStock(p, variant);
    if (stock <= 0) {
      toast.error(t('pos.outOfStock'));
      return;
    }
    const cleanQty = Math.round(Number(qtyKg) * 1000) / 1000;
    if (cleanQty <= 0) return;
    if (cartVariantQty(cart, p.id, variant?.id || null) + cleanQty > stock) {
      toast.error(t('pos.outOfStock'));
      return;
    }
    const rate = (customRate != null && Number(customRate) > 0)
      ? Math.round(Number(customRate) * 100) / 100
      : resolveTierUnitPrice(p, variant, priceTier, cleanQty);
    const key = `${p.id}::${variant?.id || ''}::${cleanQty}`;
    setCart((prev) => {
      const line = prev.find((l) => l.key === key);
      if (line) {
        const mult = Number(line.unit_multiplier || 1);
        if ((line.qty + cleanQty) * mult > stock) {
          toast.error(t('pos.outOfStock'));
          return prev;
        }
        return prev.map((l) => (l.key === key ? { ...l, qty: Math.round((l.qty + cleanQty) * 1000) / 1000 } : l));
      }
      return [
        ...prev,
        {
          key,
          product_id: p.id,
          variant_id: variant?.id || null,
          name: p.name,
          variant_name: labelUrdu || (variant?.variant_name ? variant.variant_name : ''),
          sku: variant?.sku || p.sku || p.barcode || p.code || '',
          pack_size: p.pack_size || p.pieces_per_carton || null,
          unit: p.unit || 'kg',
          base_unit: p.unit || 'kg',
          secondary_unit: p.secondary_unit || '',
          unit_conversion: Number(p.unit_conversion || 1),
          unit_multiplier: 1,
          active_unit: p.unit || 'kg',
          track_serial: Boolean(p.track_serial),
          serial_no: '',
          qty: cleanQty,
          base_rate: rate,
          rate,
          lineDisc: 0,
          max: stock,
        },
      ];
    });
    setPulseKey(key);
    window.setTimeout(() => setPulseKey(''), 450);
    toast.success(`${p.name} (${labelUrdu || `${cleanQty} ${p.unit || 'kg'}`}) · ${t('pos.added')}`);
  };

  const bump = (key, delta) => {
    setCart((prev) =>
      prev
        .map((l) => {
          if (l.key !== key) return l;
          let step = 1;
          if (l.qty < 1) {
            step = l.qty <= 0.25 ? 0.125 : (l.qty <= 0.5 ? 0.25 : 0.5);
          }
          const change = delta > 0 ? step : -step;
          const qty = Math.round((l.qty + change) * 1000) / 1000;
          const othersQty = cartVariantQty(prev, l.product_id, l.variant_id || null) - l.qty * (Number(l.unit_multiplier) || 1);
          if (l.track_serial && qty > 1) {
            toast.error(lang === 'ur' ? 'سیریل والا آئٹم ایک لائن میں صرف 1 ہو سکتا ہے' : lang === 'ur-roman' ? 'Serial wala item ek line me sirf 1 ho sakta hai' : 'Serial-tracked items: one unit per line');
            return l;
          }
          if (qty > l.max || othersQty + qty * (Number(l.unit_multiplier) || 1) > l.max) {
            toast.error(t('pos.outOfStock'));
            return l;
          }
          return { ...l, qty, lineDisc: Math.min(Number(l.lineDisc) || 0, qty * l.rate) };
        })
        .filter((l) => l.qty > 0)
    );
  };
  const removeLine = (key) => setCart((prev) => prev.filter((l) => l.key !== key));

  const chooseProduct = useCallback((p) => {
    if (isGroceryScaleProduct(p) || (p.variants || []).length > 0) {
      setGroceryWeightModal(p);
      setSelectedSubVariant(p.variants?.[0] || null);
      setWeightPreset('1kg');
      setCustomGrams('');
      setCustomKg('');
      setCustomRs('');
    } else {
      addToCart(p, null);
    }
  }, [addToCart]);

  // ---- Totals (line discounts -> bill discount -> promo -> loyalty -> tax)
  // All money math lives in utils/saleMath.mjs (paisa-rounded, capped),
  // mirrored by the backend saleService so screen, receipt and stored
  // sale always agree.
  const cartTotals = computeCartTotals(cart, { discount });
  const subtotal = cartTotals.subtotal;
  const lineDiscTotal = cartTotals.lineDiscTotal;
  const afterLine = cartTotals.afterLine;
  const billDisc = cartTotals.billDisc;

  // ---- Cashier Manager PIN Override Handlers ----
  const handleRequestClearCart = useCallback(() => {
    if (user?.role === 'owner' || user?.role === 'admin') {
      setConfirmClear(true);
    } else {
      setManagerPinModal({
        actionLabel: lang === 'ur' ? 'کارٹ اور بل مکمل ختم کریں (Void Cart)' : lang === 'ur-roman' ? 'Cart aur bill mukammal khatam karein (Void Cart)' : 'Void Cart / Clear Entire Bill',
        onSuccess: () => {
          setCart([]);
          setDiscount(0);
          clearPromo();
          toast.success(lang === 'ur' ? 'مینیجر منظوری کے بعد بل صاف کر دیا گیا' : lang === 'ur-roman' ? 'Manager ki manzoori ke baad bill saaf ho gaya' : 'Bill voided with manager authorization');
        }
      });
    }
  }, [user, lang, toast]);

  const handleDiscountChange = useCallback((val) => {
    const num = Number(val) || 0;
    const maxDiscountAllowed = Math.round(afterLine * 0.15); // 15% cashier threshold
    if (num > maxDiscountAllowed && afterLine > 0 && user?.role !== 'owner' && user?.role !== 'admin') {
      setManagerPinModal({
        actionLabel: lang === 'ur' ? `خصوصی رعایت ${fmtRs(num)} (15% سے زائد)` : lang === 'ur-roman' ? `Khasoosi riayat ${fmtRs(num)} (15% se zyada)` : `High Discount Approval (${fmtRs(num)})`,
        onSuccess: (approvalToken) => {
          setManagerApprovalToken(approvalToken || null);
          setDiscount(num);
          toast.success(lang === 'ur' ? 'مینیجر رعایت منظور ہو گئی' : lang === 'ur-roman' ? 'Manager ne riayat manzoor kar di' : 'Discount approved by manager');
        }
      });
    } else {
      setDiscount(num);
    }
  }, [afterLine, user, lang, toast]);

  // ---- Promo code ----
  const [promoInput, setPromoInput] = useState('');
  const [promo, setPromo] = useState(null); // {id, code, amount}
  const [promoError, setPromoError] = useState('');
  const [promoApplying, setPromoApplying] = useState(false);
  const promoBase = round2(afterLine - billDisc);

  const applyPromo = useCallback(async (code) => {
    const c = String(code || '').trim();
    if (!c) return;
    setPromoApplying(true);
    setPromoError('');
    try {
      const r = await api('/api/promo-codes/validate', { method: 'POST', body: { code: c, bill_total: promoBase } });
      if (r?.valid) {
        setPromo({ id: r.promo_id, code: (r.code || c).toUpperCase(), amount: Number(r.discount_amount) || 0 });
        toast.success(t('promo.applied'));
      } else {
        setPromo(null);
        setPromoError(r?.reason || t('pos.promoInvalid'));
      }
    } catch (err) {
      if (err?.message === 'NETWORK_ERROR') {
        setPromo(null);
        setPromoError('Offline: promo codes need a connection');
      } else if (err?.message !== 'UNAUTHORIZED') {
        setPromo(null);
        setPromoError(err.message);
      }
    } finally {
      setPromoApplying(false);
    }
  }, [promoBase, toast, t]);

  const clearPromo = () => {
    setPromo(null);
    setPromoInput('');
    setPromoError('');
  };

  // Keep the applied promo honest when the bill changes (debounced).
  useEffect(() => {
    if (!promo) return;
    if (cart.length === 0) { clearPromo(); return; }
    const id = window.setTimeout(async () => {
      try {
        const r = await api('/api/promo-codes/validate', { method: 'POST', body: { code: promo.code, bill_total: promoBase } });
        if (r?.valid) {
          setPromo({ id: r.promo_id, code: (r.code || promo.code).toUpperCase(), amount: Number(r.discount_amount) || 0 });
          setPromoError('');
        } else {
          setPromo(null);
          setPromoError(r?.reason || '');
        }
      } catch {
        /* keep the promo; the server re-validates at sale time */
      }
    }, 600);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [promoBase]);

  // Loyalty redemption state (settings-driven: point value, min redeem, on/off)
  const [redeemLoyalty, setRedeemLoyalty] = useState(false);
  const loyaltyEnabled = isLoyaltyEnabledSetting(store?.loyalty_enabled);
  const loyaltyPointValue = Number(store?.loyalty_point_value || 1) || 1;
  const loyaltyMinRedeem = Number(store?.loyalty_min_redeem || 0) || 0;
  const loyaltyRate = Number(store?.loyalty_rate || 100) || 100;
  const custLoyaltyPoints = Math.max(0, Math.floor(Number(selectedCustomer?.loyalty_points) || 0));
  const totals = computeCartTotals(cart, {
    discount,
    promoAmount: promo ? promo.amount : 0,
    redeemPoints: redeemLoyalty,
    customerPoints: custLoyaltyPoints,
    pointValue: loyaltyPointValue,
    loyaltyEnabled,
    minRedeem: loyaltyMinRedeem,
    taxRate,
  });
  const promoAmt = totals.promoAmt;
  // Loyalty OFF is absolute: never carry a redemption into totals or the
  // sale payload, even if redeem state was set before the toggle flipped.
  const loyaltyDisc = loyaltyEnabled ? totals.loyaltyDisc : 0;
  const loyaltyPointsUsed = loyaltyEnabled ? totals.loyaltyPointsUsed : 0;
  const redeemablePoints = loyaltyEnabled ? totals.redeemablePoints : 0;
  const maxLoyaltyDisc = loyaltyEnabled ? totals.maxLoyaltyDisc : 0;
  const taxBase = totals.taxBase;
  const tax = totals.tax;
  const total = totals.total;
  const saved = totals.saved;

  // Clear any applied redemption the moment loyalty is switched off.
  useEffect(() => {
    if (!loyaltyEnabled && redeemLoyalty) setRedeemLoyalty(false);
  }, [loyaltyEnabled, redeemLoyalty]);

  const setLineDisc = (key, v) => {
    setCart((prev) =>
      prev.map((l) => {
        if (l.key !== key) return l;
        const cap = l.qty * l.rate;
        return { ...l, lineDisc: Math.min(Math.max(Number(v) || 0, 0), cap) };
      })
    );
  };

  // ---- Keyboard ----
  useEffect(() => {
    const onKey = (e) => {
      if (payOpen || receipt || variantFor || heldOpen) return;
      const inSearch = document.activeElement === searchRef.current;
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.altKey) {
        // Alt+↑/↓ adjusts the last cart line's quantity without leaving
        // the search box — fast correction after a scan.
        e.preventDefault();
        const last = cart[cart.length - 1];
        if (last) bump(last.key, e.key === 'ArrowUp' ? 1 : -1);
      } else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && inSearch) {
        e.preventDefault();
        setHighlightIdx((i) => {
          const max = Math.max(0, filtered.length - 1);
          return e.key === 'ArrowDown' ? Math.min(max, i + 1) : Math.max(0, i - 1);
        });
      } else if (e.key === 'Escape' && inSearch && q) {
        e.preventDefault();
        setQ('');
      } else if (e.key === 'Enter' && inSearch) {
        const needle = q.trim().toLowerCase();
        if (!needle) return;

        // IMEI / serial scan: an in-stock serial adds its product with
        // the serial prefilled (Electronics POS hint promises this).
        const serialHit = (inStockSerials || []).find(
          (sr) => String(sr.serial_no || '').toLowerCase() === needle
        );
        if (serialHit) {
          const sp = products.find((x) => String(x.id) === String(serialHit.product_id));
          if (sp) {
            addToCart(sp, null);
            setCart((prev) => {
              const idx = [...prev].reverse().findIndex((l) => String(l.product_id) === String(sp.id) && !l.serial_no);
              if (idx < 0) return prev;
              const realIdx = prev.length - 1 - idx;
              return prev.map((l, i) => (i === realIdx ? { ...l, serial_no: serialHit.serial_no } : l));
            });
            setQ('');
            return;
          }
        }

        // Direct variant barcode scan match (Candela barcode sticker scan)
        for (const p of products) {
          const matchedVariant = (p.variants || []).find((v) =>
            (v.barcode && String(v.barcode).toLowerCase() === needle) ||
            (v.variant_name && String(v.variant_name).toLowerCase() === needle)
          );
          if (matchedVariant) {
            addToCart(p, matchedVariant);
            setQ('');
            return;
          }
        }

        // Enter adds the arrow-highlighted result when it is sellable,
        // otherwise the first in-stock match (previous behaviour).
        const highlighted = filtered[highlightIdx];
        const target = highlighted && stockStatus(highlighted) !== 'out'
          ? highlighted
          : filtered.find((p) => stockStatus(p) !== 'out');
        if (target) {
          chooseProduct(target);
          setQ('');
        }
      } else if (e.key === 'F6') {
        e.preventDefault();
        customerRef.current?.focus();
      } else if (e.key === 'F2') {
        e.preventDefault();
        discountRef.current?.focus();
      } else if (e.key === 'F3') {
        e.preventDefault();
        holdCart();
      } else if (e.key === 'F4') {
        e.preventDefault();
        if (cart.length) openPay('cash');
      } else if (e.key === 'F8') {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (posStation === 'counter') {
          generateCounterSlip();
        } else if (cart.length) {
          openPay('cash');
        }
      } else if (e.key === 'F10') {
        e.preventDefault();
        setPendingTokensOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payOpen, receipt, variantFor, heldOpen, q, products, filtered, highlightIdx, cart, posStation, addToCart, chooseProduct]);

  // ---- Counter Slips (Tokens) ----
  const generateCounterSlip = () => {
    if (!cart.length) return;
    const tokenNo = nextTokenNo();
    const slip = {
      tokenNo,
      timestamp: new Date().toISOString(),
      counterName: user?.username || 'Counter 1',
      customer: customer.trim() || t('pos.walkin'),
      items: cart.map((it) => ({ ...it })),
      subtotal,
      discount: billDisc,
      tax,
      total,
      saved,
    };
    const next = [slip, ...pendingSlips];
    setPendingSlips(next);
    saveCounterSlips(next);

    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('shopigo_counter_queue');
        bc.postMessage({ type: 'NEW_TOKEN', slip });
        bc.close();
      }
      localStorage.setItem('shopigo_last_counter_slip', JSON.stringify({ slip, time: Date.now() }));
    } catch {}

    setTokenModal(slip);
    setCart([]);
    setDiscount(0);
    clearPromo();
    setCustomer('');
    toast.success(lang === 'ur' ? `🎫 ٹوکن سلپ #${tokenNo} جاری ہو گئی!` : lang === 'ur-roman' ? `🎫 Token #${tokenNo} jari ho gaya!` : `🎫 Counter Token #${tokenNo} Issued!`);
  };

  const loadTokenToCashier = (slip) => {
    setCart(slip.items.map((it) => ({ ...it })));
    setCustomer(slip.customer || '');
    setDiscount(slip.discount || 0);
    setActiveToken(slip.tokenNo);
    setPendingTokensOpen(false);
    toast.success(lang === 'ur' ? `ٹوکن #${slip.tokenNo} کیشئر ڈیسک پر لوڈ ہو گیا` : lang === 'ur-roman' ? `Token #${slip.tokenNo} Cashier Desk par load ho gaya` : `Token #${slip.tokenNo} loaded to Cashier Desk`);
  };

  const handleQuickTokenLoad = (raw) => {
    const clean = raw.replace(/[#tT-]/g, '').trim();
    if (!clean) return;
    const found = pendingSlips.find((s) => s.tokenNo.replace(/[#tT-]/g, '') === clean);
    if (found) {
      loadTokenToCashier(found);
      setTokenSearch('');
    } else {
      toast.error(lang === 'ur' ? `ٹوکن #${raw} نہیں ملا` : lang === 'ur-roman' ? `Token #${raw} pending me nahi mila` : `Token #${raw} not found in pending queue`);
    }
  };

  const deleteCounterSlip = (tokenNo) => {
    const next = pendingSlips.filter((s) => s.tokenNo !== tokenNo);
    setPendingSlips(next);
    saveCounterSlips(next);
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('shopigo_counter_queue');
        bc.postMessage({ type: 'TOKEN_PAID', tokenNo });
        bc.close();
      }
    } catch {}
    toast.success(`Token #${tokenNo} deleted`);
  };

  // ---- Hold ----
  const holdCart = () => {
    if (!cart.length) return;
    const entry = {
      id: Date.now(),
      at: new Date().toISOString(),
      cashier: user?.username || '',
      customer,
      items: cart,
      discount,
      taxRate,
    };
    const next = [entry, ...held];
    setHeld(next);
    saveHeld(next);
    setCart([]);
    setDiscount(0);
    clearPromo();
    setCustomer('');
    toast.success(t('pos.heldToast'));
  };

  const resumeHeld = (h) => {
    setCart((prev) => {
      const merged = [...prev];
      h.items.forEach((item) => {
        const ex = merged.find((l) => l.key === item.key);
        if (ex) ex.qty = Math.min(ex.qty + item.qty, item.max);
        else merged.push({ ...item });
      });
      return merged;
    });
    if (h.customer) setCustomer(h.customer);
    setDiscount(h.discount || 0);
    setTaxRate(h.taxRate || 0);
    clearPromo();
    const next = held.filter((x) => x.id !== h.id);
    setHeld(next);
    saveHeld(next);
    setHeldOpen(false);
    toast.success(t('pos.resumed'));
  };

  // ---- Payment ----
  const openPay = (method) => {
    if (!cart.length) return;
    setPayMethod(method);
    const exactAmt = String(Math.round(total * 100) / 100);
    if (method === 'credit' || method === 'split') {
      setPaidInput('');
      setTendered('');
    } else {
      setPaidInput(exactAmt);
      setTendered(exactAmt);
    }
    setKhataRemainder(method === 'credit');
    setSplitRows([
      { method: 'cash', amount: '' },
      { method: 'card', amount: '' },
      { method: 'credit', amount: '' },
    ]);
    setPayOpen(true);
  };

  // Single sync point: tendered is what the customer handed over; Amount
  // Received mirrors the part applied to the bill (capped at the total).
  const applyTendered = (raw) => {
    const v = String(raw ?? '');
    setTendered(v);
    const n = Number(v) || 0;
    setPaidInput(v === '' ? '' : String(Math.min(n, Math.round(total * 100) / 100)));
    if (n >= total - 0.005 && total > 0) setKhataRemainder(false);
  };

  const numKey = (k) => {
    if (k === 'C') {
      applyTendered('');
    } else if (k === 'back') {
      applyTendered(tendered.slice(0, -1));
    } else if (k === '.') {
      applyTendered(tendered.includes('.') ? tendered : (tendered || '0') + '.');
    } else {
      applyTendered((tendered + k).replace(/^0+(?=\d)/, '').slice(0, 10));
    }
  };

  // Tendered drives everything: Amount Received is the part of the tendered
  // money applied to the bill (never above the total), change is the
  // cash overpay returned (cash only — card/split/credit never yield
  // change), and any shortfall becomes khata only when the cashier
  // explicitly chooses it. Split rows must sum to the total (±0.01,
  // the same tolerance the backend enforces).
  // Khata dues need a real customer account (selected), not just a typed
  // name — the backend rejects dues without customer_id.
  const hasCustomer = Boolean(selectedCustomer);
  // A changed bill is a new sale attempt — drop the old idempotency key.
  useEffect(() => {
    saleUuidRef.current = null;
  }, [cart, discount, promo, selectedCustomer, payMethod]);

  const tenderCalc = computeTender({
    total,
    payMethod,
    tendered,
    splitRows,
    hasCustomer,
    khataRemainder,
    cartCount: cart.length,
    placing,
  });
  const splitNonCreditTotal = tenderCalc.splitNonCredit;
  const splitCreditTotal = tenderCalc.splitCredit;
  const splitSumAll = tenderCalc.splitSum;
  const tenderedTotal = tenderCalc.tenderedTotal;
  const resolvedPaidAmount = tenderCalc.paidAmount;
  const dueAmount = tenderCalc.dueAmount;
  const change = tenderCalc.change;
  const paidInFull = total > 0 && tenderCalc.paidInFull;
  const serialIssues = cartSerialIssues(cart);
  const canComplete = tenderCalc.canComplete && serialIssues.ok;

  // ---- Charge to table / room ----
  const openCharge = async (kind) => {
    setChargeOpen(kind);
    setChargeLoading(true);
    try {
      const data = kind === 'table' ? await api('/api/tables') : await api('/api/rooms');
      let list = Array.isArray(data) ? data : data?.data || [];
      if (kind === 'room') list = list.filter((r) => r.status === 'occupied');
      setChargeTargets(list);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
      setChargeTargets([]);
    } finally {
      setChargeLoading(false);
    }
  };

  const completeCharge = async (target) => {
    if (!cart.length || placing || !chargeOpen) return;
    const kind = chargeOpen;
    setPlacing(true);
    try {
      const payload = {
        client_uuid: getSaleUuid(),
        warehouse_id: warehouseId,
        price_tier: priceTier,
        items: cart.map((l) => ({
          product_id: l.product_id,
          variant_id: l.variant_id,
          name: l.name,
          qty: l.qty,
          unit: l.active_unit || l.unit || 'pcs',
          unit_multiplier: Number(l.unit_multiplier || 1),
          serial_no: l.serial_no || undefined,
          rate: l.rate,
          line_discount: round2(l.lineDisc),
        })),
        discount: billDisc,
        promo_code_id: promo ? promo.id : undefined,
        loyalty_points_redeemed: loyaltyPointsUsed,
        tax,
        payment_method: kind,
        tendered: total,
        change: 0,
        // customer_id is safe on folio charges: the backend treats
        // table/room sales as folio receivables (no khata debit), and
        // the customer link lets loyalty redemption apply.
        customer_id: selectedCustomer?.id || undefined,
        customer_name: customer.trim() || t('pos.walkin'),
      };
      if (kind === 'table') payload.table_id = target.id;
      else payload.room_id = target.id;
      await salesApi.create(payload);
      window.dispatchEvent(new CustomEvent('shopigo_sale_created', { detail: payload }));
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const bc = new BroadcastChannel('shopigo_realtime_channel');
          bc.postMessage({ type: 'SALE_CREATED', payload });
          bc.close();
        }
      } catch {}
      const label = target.name || target.room_no || target.number || `#${target.id}`;
      setChargeOpen(null);
      setPayOpen(false);
      setCart([]);
      setDiscount(0);
      clearPromo();
      setCustomer('');
      toast.success(`${t(kind === 'table' ? 'pos.chargedTable' : 'pos.chargedRoom')} ${label}`);
      productsApi
        .list()
        .then((prods) => setProducts(Array.isArray(prods) ? prods : prods?.data || []))
        .catch(() => {});
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setPlacing(false);
    }
  };

  // ---- Offline sale: queue in the Dexie outbox with a provisional local
  // invoice no (L-<yymmdd>-<seq>). It syncs via /api/sync/push later; the
  // server mints the real INV- number and deducts authoritative stock.
  const completeSaleOffline = async () => {
    if (!canComplete || placing) return;
    setPlacing(true);
    try {
      const client_uuid = crypto.randomUUID();
      const invoice_no = await nextLocalInvoiceNo();
      const now = new Date().toLocaleString('en-PK');
      const activeCust = selectedCustomer || (customer.trim() ? { name: customer.trim() } : null);
      const items = cart.map((l) => ({
        product_id: l.product_id,
        variant_id: l.variant_id,
        // name/variant_name are local-only (ignored by the server) so the
        // sale can be reprinted from the outbox while offline.
        name: l.name,
        variant_name: l.variant_name,
        qty: l.qty,
        rate: l.rate,
        unit_multiplier: Number(l.unit_multiplier || 1),
        serial_no: l.serial_no || undefined,
        line_discount: round2(l.lineDisc),
      }));
      await db.outbox.add({
        client_uuid,
        invoice_no, // local display only — server mints the real INV- number on sync
        items,
        subtotal,
        discount: billDisc,
        promo_code: promo ? promo.code : undefined,
        promo_code_id: promo ? promo.id : undefined,
        loyalty_points_redeemed: loyaltyPointsUsed,
        tax,
        total,
        payment_method: payMethod,
        tendered: tenderedTotal,
        paid_amount: resolvedPaidAmount,
        due_amount: dueAmount,
        due_date: dueDate,
        ...(payMethod === 'split' ? { split: splitRows.filter((r) => Number(r.amount) > 0) } : {}),
        customer_id: selectedCustomer?.id || null,
        change,
        customer_name: activeCust?.name || t('pos.walkin'),
        created_local: new Date().toISOString(),
      });
      // Provisional stock decrement in the local cache so the same item can't
      // be oversold offline. The next server pull replaces this with truth.
      for (const l of cart) {
        try {
          const p = await db.products.get(l.product_id);
          if (!p) continue;
          if (l.variant_id && Array.isArray(p.variants)) {
            const v = p.variants.find((x) => x.id === l.variant_id);
            if (v) v.stock_qty = Math.max(0, Number(v.stock_qty) - l.qty * Number(l.unit_multiplier || 1));
            await db.products.put(p);
          } else {
            const stock = Math.max(0, Number(p.stock_qty) - l.qty * Number(l.unit_multiplier || 1));
            await db.products.update(l.product_id, { stock_qty: stock, stock });
          }
        } catch {
          /* non-fatal */
        }
      }
      const fresh = await db.products.toArray().catch(() => null);
      if (fresh) setProducts(fresh);

      const custNewBal = selectedCustomer ? (Number(selectedCustomer.balance) || 0) + dueAmount : (dueAmount > 0 ? dueAmount : undefined);
      setReceipt({
        sale_id: null,
        invoice_no,
        date: now,
        cashier: user?.username || '',
        customer_name: activeCust?.name || t('pos.walkin'),
        customer_balance: custNewBal,
        paid_amount: resolvedPaidAmount,
        due_amount: dueAmount,
        due_date: dueDate,
        payment_method: payMethod,
        items: cart.map((l) => ({
          name: l.name,
          variant_name: l.variant_name,
          sku: l.sku || '',
          ctn: l.ctn ?? (l.pack_size ? Math.floor(l.qty / l.pack_size) : '-'),
          qty: l.qty,
          box_qty: l.qty,
          free_units: l.free_units || '-',
          rate: l.rate,
          amount: round2(l.qty * l.rate),
          gross: round2(l.qty * l.rate),
          line_discount: round2(l.lineDisc),
          net: round2(l.qty * l.rate - round2(l.lineDisc)),
        })),
        subtotal,
        discount: billDisc,
        promo_code: promo?.code,
        promo_discount: promoAmt,
        loyalty_discount: loyaltyDisc,
        tax,
        total,
        tendered: tenderedTotal,
        change,
        pending_sync: true,
      });
      if (activeToken) {
        const nextSlips = loadCounterSlips().filter((s) => s.tokenNo !== activeToken);
        saveCounterSlips(nextSlips);
        setPendingSlips(nextSlips);
        try {
          if (typeof BroadcastChannel !== 'undefined') {
            const bc = new BroadcastChannel('shopigo_counter_queue');
            bc.postMessage({ type: 'TOKEN_PAID', tokenNo: activeToken });
            bc.close();
          }
        } catch {}
        setActiveToken(null);
      }
      if (selectedCustomer && dueAmount > 0) {
        const nextBal = (Number(selectedCustomer.balance) || 0) + dueAmount;
        setCustomerList((prev) =>
          prev.map((c) => (c.id === selectedCustomer.id ? { ...c, balance: nextBal } : c))
        );
        setSelectedCustomer((prev) => (prev ? { ...prev, balance: nextBal } : null));
        db.customers.update(selectedCustomer.id, { balance: nextBal }).catch(() => {});
      }
      setPayOpen(false);
      setCart([]);
      setDiscount(0);
      clearPromo();
      setCustomer('');
      setSelectedCustomer(null);
      setPaidInput('');
      setTendered('');
      setKhataRemainder(false);
      setCardAuthCode('');
      setPriceTier('auto');
      toast.success('Saved offline — will sync');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setPlacing(false);
    }
  };

  const completeSale = async () => {
    if (!canComplete) return;
    // Offline: queue the sale locally; it syncs via the outbox later.
    if (!online) return completeSaleOffline();
    setPlacing(true);
    try {
      const activeCust = selectedCustomer || (customer.trim() ? { name: customer.trim() } : null);
      const payload = {
        client_uuid: getSaleUuid(),
        warehouse_id: warehouseId,
        price_tier: priceTier,
        items: cart.map((l) => ({
          product_id: l.product_id,
          variant_id: l.variant_id,
          name: l.name,
          qty: l.qty,
          unit: l.active_unit || l.unit || 'pcs',
          unit_multiplier: Number(l.unit_multiplier || 1),
          serial_no: l.serial_no || undefined,
          rate: l.rate,
          line_discount: round2(l.lineDisc),
        })),
        discount: billDisc,
        promo_code_id: promo ? promo.id : undefined,
        loyalty_points_redeemed: loyaltyPointsUsed,
        loyalty_discount: loyaltyDisc,
        tax,
        payment_method: payMethod,
        tendered: tenderedTotal,
        paid_amount: resolvedPaidAmount,
        due_amount: dueAmount,
        due_date: dueDate,
        customer_id: selectedCustomer?.id || undefined,
        customer_name: activeCust?.name || t('pos.walkin'),
        ...(payMethod === 'card' ? { card_auth_code: cardAuthCode, card_network: cardNetwork } : {}),
        ...(payMethod === 'split'
          ? { split: splitRows.filter((r) => Number(r.amount) > 0) }
          : {}),
        ...(managerApprovalToken ? { manager_approval_token: managerApprovalToken } : {}),
      };
      const res = await salesApi.create(payload);
      setManagerApprovalToken(null); // approval is single-sale, short-lived
      window.dispatchEvent(new CustomEvent('shopigo_sale_created', { detail: res }));
      try {
        if (typeof BroadcastChannel !== 'undefined') {
          const bc = new BroadcastChannel('shopigo_realtime_channel');
          bc.postMessage({ type: 'SALE_CREATED', payload: res });
          bc.close();
        }
      } catch {}
      const now = new Date().toLocaleString('en-PK');
      // Receipt prints the STORED amounts returned by the server (or
      // fallback), never the screen's pre-submit estimate — the two
      // must never disagree on paper.
      const storedPaid = res.paid_amount !== undefined && res.paid_amount !== null ? round2(res.paid_amount) : resolvedPaidAmount;
      const storedDue = res.due_amount !== undefined && res.due_amount !== null ? round2(res.due_amount) : dueAmount;
      const custNewBal = selectedCustomer ? round2((Number(selectedCustomer.balance) || 0) + storedDue) : (storedDue > 0 ? storedDue : undefined);
      setReceipt({
        sale_id: res.id,
        invoice_no: res.invoice_no,
        fbr_pos_id: res.fbr_pos_id,
        fbr_invoice_no: res.fbr_invoice_no,
        date: now,
        cashier: user?.username || '',
        customer_name: activeCust?.name || t('pos.walkin'),
        customer_balance: custNewBal,
        paid_amount: storedPaid,
        due_amount: storedDue,
        due_date: dueDate,
        payment_method: payMethod,
        card_network: payMethod === 'card' ? cardNetwork : undefined,
        card_auth_code: payMethod === 'card' ? cardAuthCode : undefined,
        items: cart.map((l) => ({
          name: l.serial_no
            ? `${l.name} [IMEI: ${l.serial_no}]${Number(l.warranty_months || 0) > 0 ? ` — Warranty ${Number(l.warranty_months)} mo` : ''}`
            : (Number(l.unit_multiplier || 1) > 1 ? `${l.name} (${l.active_unit})` : l.name),
          variant_name: l.variant_name,
          sku: l.sku || '',
          ctn: l.ctn ?? (l.pack_size ? Math.floor(l.qty / l.pack_size) : '-'),
          qty: l.qty,
          box_qty: l.qty,
          free_units: l.free_units || '-',
          rate: l.rate,
          amount: round2(l.qty * l.rate),
          gross: round2(l.qty * l.rate),
          line_discount: round2(l.lineDisc),
          net: round2(l.qty * l.rate - round2(l.lineDisc)),
        })),
        subtotal: res.subtotal !== undefined && res.subtotal !== null ? round2(res.subtotal) : subtotal,
        discount: res.discount !== undefined && res.discount !== null ? round2(res.discount) : billDisc,
        promo_code: promo?.code,
        promo_discount: res.promo_discount !== undefined && res.promo_discount !== null ? round2(res.promo_discount) : promoAmt,
        loyalty_discount: res.loyalty_discount !== undefined && res.loyalty_discount !== null ? round2(res.loyalty_discount) : loyaltyDisc,
        tax: res.tax !== undefined && res.tax !== null ? round2(res.tax) : tax,
        total: res.total !== undefined && res.total !== null ? round2(res.total) : total,
        tendered: tenderedTotal,
        change: res.change !== undefined && res.change !== null ? round2(res.change) : change,
      });
      if (activeToken) {
        const nextSlips = loadCounterSlips().filter((s) => s.tokenNo !== activeToken);
        saveCounterSlips(nextSlips);
        setPendingSlips(nextSlips);
        try {
          if (typeof BroadcastChannel !== 'undefined') {
            const bc = new BroadcastChannel('shopigo_counter_queue');
            bc.postMessage({ type: 'TOKEN_PAID', tokenNo: activeToken });
            bc.close();
          }
        } catch {}
        setActiveToken(null);
      }
      if (selectedCustomer && storedDue > 0) {
        const nextBal = round2((Number(selectedCustomer.balance) || 0) + storedDue);
        setCustomerList((prev) =>
          prev.map((c) => (c.id === selectedCustomer.id ? { ...c, balance: nextBal } : c))
        );
        setSelectedCustomer((prev) => (prev ? { ...prev, balance: nextBal } : null));
        db.customers.update(selectedCustomer.id, { balance: nextBal }).catch(() => {});
      }
      setPayOpen(false);
      setCart([]);
      setDiscount(0);
      clearPromo();
      setCustomer('');
      setSelectedCustomer(null);
      setPaidInput('');
      setTendered('');
      setKhataRemainder(false);
      setCardAuthCode('');
      setPriceTier('auto');
      toast.success(t('pos.saleDone'));
      api('/api/serials?status=in_stock').then((sr) => { if (Array.isArray(sr)) setInStockSerials(sr); }).catch(() => {});
      // refresh stock quietly
      productsApi
        .list()
        .then((prods) => setProducts(Array.isArray(prods) ? prods : prods?.data || []))
        .catch(() => {});
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setPlacing(false);
    }
  };

  return (
    <div className="flex flex-col gap-2 h-full flex-1 min-h-0 overflow-hidden">
      {/* ============ TOP STATION & QUEUE CONTROL BAR ============ */}
      {isQuoteMode && (
        <div className="px-3.5 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-amber-800 dark:text-amber-200">
            🧾 {lang === 'ur' ? 'مٹیریل کوٹیشن موڈ: اشیاء کارٹ میں شامل کر کے "کوٹیشن" بٹن پر کلک کریں۔' : lang === 'ur-roman' ? 'Quotation Mode: Items cart me dalein, zaroorat ho to gahak chunein, phir "Quotation Banao" dabakar official estimate print karein.' : 'Quotation & Estimate Mode: Add items to the cart, select customer if needed, then click "Quote" to print or export an official estimate.'}
          </span>
          <span className="font-mono font-black text-amber-700 dark:text-amber-300">
            {`${cart.length} items · ${fmtRs(total)}`}
          </span>
        </div>
      )}
      <div className="card p-2 px-3 flex flex-wrap items-center justify-between gap-2 bg-white dark:bg-slate-900/90 border border-line shadow-sm shrink-0">
        {/* Station Mode Switcher */}
        <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-950/70 border border-slate-200 dark:border-white/5 max-w-full overflow-x-auto custom-scrollbar">
          <button
            type="button"
            onClick={() => { setPosStation('counter'); localStorage.setItem('shopigo_pos_station_mode', 'counter'); }}
            className={cx(
              'px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap min-h-[40px]',
              posStation === 'counter'
                ? 'bg-amber-500 text-slate-950 shadow-md font-black'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/5'
            )}
          >
            <span>🛒</span>
            <span className={fontCls}>{t('pos.counterClerk')}</span>
          </button>
          <button
            type="button"
            onClick={() => { setPosStation('cashier'); localStorage.setItem('shopigo_pos_station_mode', 'cashier'); }}
            className={cx(
              'px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 relative cursor-pointer shrink-0 whitespace-nowrap min-h-[40px]',
              posStation === 'cashier'
                ? 'bg-emerald-600 dark:bg-emerald-700 text-white dark:text-slate-950 shadow-md font-black'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/5'
            )}
          >
            <span>💰</span>
            <span className={fontCls}>{lang === 'ur' ? 'مین کیشئر / ایڈمن ڈیسک' : lang === 'ur-roman' ? 'Cashier Desk (Wasooli)' : 'Cashier Desk (Collect & Pay)'}</span>
            {pendingSlips.length > 0 && (
              <span className="w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center animate-pulse">
                {pendingSlips.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => { setPosStation('direct'); localStorage.setItem('shopigo_pos_station_mode', 'direct'); }}
            className={cx(
              'px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap min-h-[40px]',
              posStation === 'direct'
                ? 'bg-blue-600 text-white shadow-md font-black'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-white/5'
            )}
          >
            <span>⚡</span>
            <span className={fontCls}>{lang === 'ur' ? 'ایکسپریس آل ان ون' : lang === 'ur-roman' ? 'Express Direct POS' : 'Express Direct POS'}</span>
          </button>
        </div>

        {/* Active Business Mode Switcher Pill */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSuiteModalOpen(true)}
            className="inline-flex items-center gap-2 min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs font-bold transition shadow-xs cursor-pointer whitespace-nowrap"
            title={lang === 'ur' ? 'کاروباری ماڈل تبدیل کریں' : lang === 'ur-roman' ? 'Karobar ka Model Badlein' : 'Switch Business Suite'}
          >
            <span className="text-base">{suiteMeta.icon}</span>
            <span className={fontCls}>{lang === 'ur' ? suiteMeta.nameUr : lang === 'ur-roman' ? (suiteMeta.nameRoman || suiteMeta.nameEn) : suiteMeta.nameEn}</span>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-300">▾</span>
          </button>
        </div>

        {/* Quick Pending Counter Slips Lookup / Drawer */}
        <div className="flex items-center gap-2">
          {posStation === 'cashier' && (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={tokenSearch}
                onChange={(e) => setTokenSearch(e.target.value.toUpperCase())}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleQuickTokenLoad(tokenSearch);
                  }
                }}
                placeholder="Token # (e.g. 101)"
                className="input !min-h-[40px] !py-1 w-32 shrink-0 font-mono text-xs text-center uppercase"
              />
              <Button
                variant="secondary"
                size="sm"
                className="!min-h-[40px] !px-3 !text-xs font-bold"
                onClick={() => handleQuickTokenLoad(tokenSearch)}
              >
                ⚡ Load
              </Button>
            </div>
          )}

          <button
            type="button"
            onClick={() => setPendingTokensOpen(true)}
            className={cx(
              'px-3.5 py-1.5 min-h-[40px] rounded-xl border text-xs font-bold transition flex items-center gap-2 cursor-pointer whitespace-nowrap',
              pendingSlips.length > 0
                ? 'bg-amber-500/20 border-amber-500/50 text-amber-700 dark:text-amber-300 ring-2 ring-amber-500/20 shadow-md animate-pulse'
                : 'bg-slate-100 dark:bg-slate-800/80 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700'
            )}
          >
            <span>🎫</span>
            <span className={fontCls}>{lang === 'ur' ? 'پینڈنگ کاؤنٹر ٹوکنز' : lang === 'ur-roman' ? 'Pending Bills (F10) — Baqi Token' : 'Pending Bills (F10)'}</span>
            <span className="font-mono px-2 py-0.5 rounded-full bg-emerald-600 dark:bg-black/40 font-black text-[11px] text-white">
              {pendingSlips.length}
            </span>
          </button>
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-3 flex-1 min-h-0 overflow-y-auto md:overflow-hidden">
        {/* ============ LEFT — products (independently scrollable) ============ */}
        <section className="md:flex-1 min-w-0 flex flex-col gap-2 h-[58dvh] min-h-[340px] shrink-0 md:shrink md:min-h-0 md:h-full overflow-hidden">
          <div className="relative shrink-0">
            <IconSearch className="w-5 h-5 absolute start-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
            <input
              ref={searchRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t('pos.search')}
              className="input ps-10 pe-4 !min-h-[46px] text-sm shadow-sm"
            />
          </div>
          <div className="hidden md:flex flex-wrap items-center gap-1.5 shrink-0" aria-label="Keyboard shortcuts">
            {[
              ['F8', lang === 'ur-roman' ? 'Dhoondein' : 'Search'],
              ['↑↓', lang === 'ur-roman' ? 'Chunein' : 'Select'],
              ['Enter', lang === 'ur-roman' ? 'Item add' : 'Add item'],
              ['Alt+↑↓', lang === 'ur-roman' ? 'Qty' : 'Qty'],
              ['F6', lang === 'ur-roman' ? 'Gahak' : 'Customer'],
              ['F2', lang === 'ur-roman' ? 'Riayat' : 'Discount'],
              ['F3', lang === 'ur-roman' ? 'Hold (Rok Kar)' : 'Hold'],
              ['F4', lang === 'ur-roman' ? 'Adaiygi' : 'Payment'],
              ['F10', lang === 'ur-roman' ? 'Pending Bills' : 'Pending'],
            ].map(([key, label]) => (
              <span key={key} className="inline-flex items-center gap-1 text-[10px] font-bold text-muted">
                <kbd className="kbd-badge">{key}</kbd>
                {label}
              </span>
            ))}
          </div>

          <div className="flex gap-1.5 overflow-x-auto pb-1 -mx-1 px-1 custom-scrollbar shrink-0">
            <button
              onClick={() => setCategory('')}
              className={cx(
                'chip flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold shrink-0 transition-all cursor-pointer',
                !category
                  ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-600/30 ring-2 ring-emerald-500/30 font-black'
                  : 'bg-surface dark:bg-[#151b22] border-line dark:border-white/10 text-gray-700 dark:text-gray-300 hover:border-emerald-500/60 hover:shadow-[0_0_12px_rgba(16,185,129,0.25)] hover:scale-105'
              )}
            >
              <span>✨</span>
              <span className={fontCls}>{t('pos.allCats')}</span>
            </button>
            {suiteCategories.map((c) => {
              const isSelected = category.toLowerCase() === c.name.toLowerCase();
              const label = lang === 'ur' && c.name_ur ? c.name_ur : c.name;
              return (
                <button
                  key={c.name}
                  onClick={() => setCategory(isSelected ? '' : c.name)}
                  className={cx(
                    'chip flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold shrink-0 transition-all cursor-pointer',
                    isSelected
                      ? 'bg-emerald-600 text-white border-emerald-500 shadow-md shadow-emerald-600/30 ring-2 ring-emerald-500/30 font-black'
                      : 'bg-surface dark:bg-[#151b22] border-line dark:border-white/10 text-gray-700 dark:text-gray-300 hover:border-emerald-500/60 hover:shadow-[0_0_12px_rgba(16,185,129,0.25)] hover:scale-105'
                  )}
                >
                  <span>{c.icon || '📦'}</span>
                  <span className={fontCls}>{label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={openCatModal}
              className="chip flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold shrink-0 transition-all cursor-pointer bg-slate-800 text-amber-300 border border-amber-500/40 hover:bg-slate-700 hover:border-amber-400"
              title={lang === 'ur' ? 'زمرہ جات شامل، تبدیل یا حذف کریں' : lang === 'ur-roman' ? 'Categories add, badlein ya delete karein' : 'Add, Edit, or Delete Categories'}
            >
              <span>📂</span>
              <span className={fontCls}>{lang === 'ur' ? '+ زمرہ جات' : lang === 'ur-roman' ? '+ Categories' : '+ Manage Cats'}</span>
            </button>
          </div>

          <div ref={gridScrollRef} className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pe-1">
            {loading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5">
                {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-[96px]" />)}
              </div>
            ) : filtered.length === 0 ? (
              <EmptyState
                icon={<IconBox className="w-7 h-7" />}
                title={t('prod.noProducts')}
                message={q ? t('prod.noProductsHint') : t('pos.noProductsYet')}
                actionLabel={q ? t('pos.clearSearch') : t('pos.addProduct')}
                onAction={q ? () => setQ('') : undefined}
                actionTo={q ? undefined : '/products'}
              />
            ) : (
              <>
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-3 2xl:grid-cols-4 gap-2.5">
                  {visibleProducts.map((p, i) => (
                    <ProductTile
                      key={p.id}
                      p={p}
                      onAdd={chooseProduct}
                      pulse={pulseKey === `${p.id}::`}
                      highlighted={i === highlightIdx}
                    />
                  ))}
                </div>
                {gridHasMore && (
                  <div ref={gridSentinelRef} className="flex justify-center py-3">
                    <button
                      type="button"
                      onClick={gridLoadMore}
                      className="min-h-[40px] px-4 rounded-[8px] text-xs font-bold text-accent-dark dark:text-accent-strong border border-line dark:border-white/15 hover:bg-accent-light dark:hover:bg-white/5 transition"
                    >
                      {t('pos.showMore')} ({visibleProducts.length}/{filtered.length})
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
          <p className="text-xs text-muted hidden lg:block shrink-0 ps-14">{t('pos.kbd')}</p>
        </section>

        {/* ============ RIGHT CART ============ */}
        <aside id="pos-cart" className="w-full md:w-[320px] lg:w-[360px] xl:w-[395px] 2xl:w-[420px] shrink-0 card flex flex-col min-h-[360px] md:min-h-0 md:h-full overflow-hidden shadow-sm scroll-mt-2">
          {activeToken && (
            <div className="p-2.5 bg-amber-500/15 border-b border-amber-500/30 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-lg">🎫</span>
                <div>
                  <span className="font-mono font-black text-xs text-amber-300">TOKEN #{activeToken}</span>
                  <p className="text-[10px] text-amber-200/80">Counter Bill Loaded · Ready for payment</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveToken(null);
                  setCart([]);
                  setCustomer('');
                  setDiscount(0);
                }}
                className="text-xs text-amber-300/80 hover:text-amber-200 font-bold cursor-pointer"
              >
                ✕ Unload
              </button>
            </div>
          )}

          {/* Dynamic Industry Cart Header */}
          <div className="px-4 py-3 bg-slate-100 dark:bg-slate-800/80 border-b border-line dark:border-white/10 flex items-center justify-between shrink-0">
            <div className="flex items-center gap-2.5">
              <span className="text-2xl">{suiteMeta.icon}</span>
              <div>
                <h3 className={cx('text-sm font-black text-slate-900 dark:text-white leading-tight', fontCls)}>
                  {lang === 'ur' ? suiteMeta.cartTitleUr : lang === 'ur-roman' ? (suiteMeta.cartTitleRoman || suiteMeta.cartTitleEn) : suiteMeta.cartTitleEn}
                </h3>
                <span className="text-[10px] text-muted font-mono uppercase tracking-wider">{currentPackKey} mode</span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 font-mono font-black text-xs">
                {`${cart.length} ${cart.length === 1 ? 'item' : 'items'}`}
              </span>
            </div>
          </div>

          <div className="p-3 border-b border-line dark:border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <label className={cx('text-xs font-bold text-gray-700 dark:text-gray-300 flex items-center gap-1.5', fontCls)}>
                <span>👤</span>
                <span>{t('pos.customer')} / {t('pos.customerKhata')}</span>
              </label>
              <button
                type="button"
                onClick={() => setNewCustomerModal(true)}
                className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer min-h-[40px] px-2 -my-2"
              >
                <span>+</span>
                <span>{t('pos.newCustomer')}</span>
              </button>
            </div>

            <div className="relative">
              <select
                ref={customerRef}
                value={selectedCustomer ? selectedCustomer.id : (customer ? 'custom' : '')}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === ADD_NEW_VALUE) {
                    setNewCustomerModal(true);
                  } else if (!val) {
                    setSelectedCustomer(null);
                    setCustomer('');
                    if (priceTier !== 'auto') applyPriceTierToCart('auto');
                  } else if (val === 'custom') {
                    setSelectedCustomer(null);
                  } else {
                    const found = customerList.find((c) => String(c.id) === String(val));
                    if (found) {
                      setSelectedCustomer(found);
                      setCustomer(found.name);
                      if (found.price_tier && ['wholesale', 'distributor'].includes(found.price_tier)) {
                        applyPriceTierToCart(found.price_tier);
                        toast.success(`Applied ${found.price_tier} tier for ${found.name}`);
                      }
                    }
                  }
                }}
                className="w-full min-h-[44px] text-xs font-semibold px-2.5 py-2 rounded-xl border border-line dark:border-white/15 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                <option value="">{t('pos.walkin')} ({lang === 'ur' ? 'کیش واک ان' : lang === 'ur-roman' ? 'Walk-in Cash (Naqad)' : 'Walk-in Cash'})</option>
                {customerList.map((c) => {
                  const bal = Number(c.balance) || 0;
                  return (
                    <option key={c.id} value={c.id}>
                      {`${c.name}${c.phone ? ` (${c.phone})` : ''}${bal > 0 ? ` · Udhar: Rs ${bal.toLocaleString('en-PK')}` : ''}`}
                    </option>
                  );
                })}
                <option value={ADD_NEW_VALUE}>{addNewLabel(lang, 'Customer', 'Customer', 'گاہک')}</option>
                {customer && !selectedCustomer && (
                  <option value="custom">✍️ {customer} ({lang === 'ur' ? 'کسٹم نام' : lang === 'ur-roman' ? 'Apna Naam' : 'Custom Name'})</option>
                )}
              </select>
            </div>

            {selectedCustomer ? (
              <div className="space-y-1.5">
                <div className="p-2 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-bold text-amber-900 dark:text-amber-200">{selectedCustomer.name}</span>
                    {selectedCustomer.phone && <span className="text-[10px] text-muted block">{selectedCustomer.phone}</span>}
                  </div>
                  <div className="text-end">
                    <span className="text-[10px] text-muted block">{lang === 'ur' ? 'سابقہ ادھار' : lang === 'ur-roman' ? 'Pichla Udhar' : 'Previous Due'}</span>
                    <span className={cx('font-mono font-black', Number(selectedCustomer.balance) > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400')}>
                      {fmtRs(selectedCustomer.balance || 0)}
                    </span>
                  </div>
                </div>
                {loyaltyEnabled && custLoyaltyPoints > 0 && (
                  <div className="p-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700/60 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm">🪙</span>
                      <div>
                        <span className="font-bold text-amber-900 dark:text-amber-200 text-[11px]">
                          {`${custLoyaltyPoints} ${lang === 'ur' ? 'پوائنٹس' : 'Points'} (${fmtRs(maxLoyaltyDisc)})`}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={redeemablePoints === 0 && !redeemLoyalty}
                      onClick={() => setRedeemLoyalty(!redeemLoyalty)}
                      className={cx(
                        'px-2 py-0.5 rounded text-[10px] font-extrabold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                        redeemLoyalty
                          ? 'bg-emerald-600 text-white shadow-sm'
                          : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                      )}
                    >
                      {redeemLoyalty ? (lang === 'ur' ? '✓ استعمال شدہ' : lang === 'ur-roman' ? '✓ Lag gaya' : '✓ Applied') : (lang === 'ur' ? 'استعمال کریں' : lang === 'ur-roman' ? 'Points istemal karo' : 'Redeem')}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Input
                value={customer}
                onChange={(e) => {
                  setCustomer(e.target.value);
                  setSelectedCustomer(null);
                }}
                placeholder={lang === 'ur' ? 'یا گاہک کا نام ٹائپ کریں...' : lang === 'ur-roman' ? 'Ya gahak ka naam likhein...' : 'Or enter custom customer name...'}
                className="!text-xs !min-h-[40px] !py-1"
              />
            )}

            {/* Price Tier (Retail / Wholesale / Distributor) & Godown Selector */}
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <select
                aria-label="Price Tier"
                value={priceTier}
                onChange={(e) => applyPriceTierToCart(e.target.value)}
                className="min-w-0 min-h-[40px] text-[11px] font-bold px-2 py-1.5 rounded-lg border border-line dark:border-white/15 bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300"
              >
                <option value="auto">🏷️ {lang === 'ur' ? 'آٹو ریٹ' : lang === 'ur-roman' ? 'Auto Rate' : 'Auto Rate Slab'}</option>
                <option value="retail">🛍️ {lang === 'ur' ? 'ریٹیل ریٹ' : lang === 'ur-roman' ? 'Retail Rate (Parchoon)' : 'Retail Price'}</option>
                <option value="wholesale">📦 {lang === 'ur' ? 'ہول سیل ریٹ' : lang === 'ur-roman' ? 'Wholesale Rate' : 'Wholesale Tier'}</option>
                <option value="distributor">🚚 {lang === 'ur' ? 'ڈسٹریبیوٹر ریٹ' : lang === 'ur-roman' ? 'Distributor Rate' : 'Distributor Tier'}</option>
              </select>
              <select
                aria-label="Godown / Warehouse"
                value={warehouseId}
                onChange={(e) => {
                  if (e.target.value === ADD_NEW_VALUE) setNewWarehouseModal(true);
                  else setWarehouseId(e.target.value);
                }}
                className="min-w-0 min-h-[40px] text-[11px] font-bold px-2 py-1.5 rounded-lg border border-line dark:border-white/15 bg-white dark:bg-slate-900 text-emerald-700 dark:text-emerald-300"
              >
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>🏭 {w.name}</option>
                ))}
                <option value={ADD_NEW_VALUE}>{addNewLabel(lang, 'Godown', 'Godown', 'گودام')}</option>
              </select>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2 custom-scrollbar">
            {cart.length === 0 ? (
              <div className="h-full grid place-items-center text-center py-8">
                <div>
                  <div className="w-16 h-16 mx-auto mb-3 rounded-3xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-3xl shadow-xs">
                    {suiteMeta.icon}
                  </div>
                  <p className={cx('font-black text-gray-800 dark:text-gray-200 text-sm', fontCls)}>
                    {`${lang === 'ur' ? suiteMeta.cartTitleUr : lang === 'ur-roman' ? (suiteMeta.cartTitleRoman || suiteMeta.cartTitleEn) : suiteMeta.cartTitleEn} ${t('pos.cartEmptySuffix')}`}
                  </p>
                  <p className={cx('text-xs text-muted mt-1 max-w-[240px] mx-auto leading-relaxed', fontCls)}>
                    {lang === 'ur' ? suiteMeta.emptyHintUr : lang === 'ur-roman' ? (suiteMeta.emptyHintRoman || suiteMeta.emptyHintEn) : suiteMeta.emptyHintEn}
                  </p>
                  {/* Industry workflow quick jump shortcuts */}
                  <div className="mt-4 flex flex-wrap gap-1.5 justify-center">
                    {(currentPackKey === 'chakki' || currentPackKey === 'all') && (
                      <Link to="/chakki" className="px-2.5 py-2 min-h-[40px] inline-flex items-center rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-bold transition">
                        🌾 {lang === 'ur' ? 'آٹا چکی پسائی و اسٹاک' : lang === 'ur-roman' ? 'Chakki Peesai aur Stock' : 'Chakki Operations'}
                      </Link>
                    )}
                    {(currentPackKey === 'cosmetics' || currentPackKey === 'all') && (
                      <Link to="/products" className="px-2.5 py-2 min-h-[40px] inline-flex items-center rounded-lg bg-pink-500/10 hover:bg-pink-500/20 text-pink-600 dark:text-pink-400 text-xs font-bold transition">
                        💄 {lang === 'ur' ? 'کاسمیٹکس پروڈکٹس' : lang === 'ur-roman' ? 'Cosmetics Products (Samaan)' : 'Cosmetics Products'}
                      </Link>
                    )}
                    {(currentPackKey === 'garments' || currentPackKey === 'all') && (
                      <Link to="/uniform-matrix" className="px-2.5 py-2 min-h-[40px] inline-flex items-center rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-bold transition">
                        👗 {lang === 'ur' ? 'سائز میٹرکس' : lang === 'ur-roman' ? 'Size / Rang Matrix' : 'Size Matrix'}
                      </Link>
                    )}
                    {(currentPackKey === 'grocery' || currentPackKey === 'pharmacy' || currentPackKey === 'all') && (
                      <Link to="/expiry" className="px-2.5 py-2 min-h-[40px] inline-flex items-center rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 text-xs font-bold transition">
                        ⏳ {lang === 'ur' ? 'ایکسپائری چیک' : lang === 'ur-roman' ? 'Expiry Check (Muddat)' : 'Expiry Check'}
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              cart.map((l) => (
                <div key={l.key} className="p-2.5 rounded-[8px] bg-gray-50 dark:bg-white/5 border border-line dark:border-white/10">
                  <div className="flex items-center gap-2">
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-bold truncate text-[#111418] dark:text-gray-100">{l.name}</div>
                      {l.variant_name && <div className="text-xs text-muted">{l.variant_name}</div>}
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        <span className="text-xs font-mono text-muted">{fmtRs(l.rate)} / {l.active_unit || l.unit || 'pcs'}</span>
                        {l.secondary_unit && Number(l.unit_conversion) > 1 && (
                          <button
                            type="button"
                            onClick={() => toggleCartLineUnit(l.key)}
                            className={cx(
                              'text-[10px] font-extrabold px-1.5 py-0.5 rounded border transition cursor-pointer',
                              Number(l.unit_multiplier || 1) > 1
                                ? 'bg-sky-600 text-white border-sky-500'
                                : 'bg-white dark:bg-white/10 text-sky-600 dark:text-sky-300 border-sky-400/50 hover:bg-sky-50'
                            )}
                            title="Switch between Piece & Bulk Carton/Box"
                          >
                            {Number(l.unit_multiplier || 1) > 1
                              ? `📦 ${l.secondary_unit} (×${l.unit_conversion})`
                              : `↔ ${l.secondary_unit}`}
                          </button>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button onClick={() => bump(l.key, -1)} aria-label="decrease" className="w-11 h-11 shrink-0 grid place-items-center rounded-[8px] bg-surface dark:bg-white/10 border border-line dark:border-white/10 hover:border-accent active:scale-95 transition">
                        <IconMinus className="w-4 h-4" />
                      </button>
                      <span className="w-8 text-center font-mono font-bold">{l.qty}</span>
                      <button onClick={() => bump(l.key, 1)} aria-label="increase" className="w-11 h-11 shrink-0 grid place-items-center rounded-[8px] bg-surface dark:bg-white/10 border border-line dark:border-white/10 hover:border-accent active:scale-95 transition">
                        <IconPlus className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="w-20 shrink-0 text-end font-mono font-bold text-[15px] truncate">{fmtRs(l.qty * l.rate - (Number(l.lineDisc) || 0))}</div>
                    <button onClick={() => removeLine(l.key)} aria-label="remove" className="w-11 h-11 shrink-0 grid place-items-center rounded-[8px] text-muted hover:text-danger hover:bg-red-50 dark:hover:bg-red-500/10">
                      <IconTrash className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="flex items-center gap-2 mt-1.5">
                    <label className={cx('text-xs text-muted', fontCls)}>{t('pos.lineDisc')}</label>
                    <input
                      type="number"
                      min="0"
                      value={l.lineDisc || ''}
                      placeholder="0"
                      onChange={(e) => setLineDisc(l.key, e.target.value)}
                      className="input !min-h-[40px] !py-1 w-24 shrink-0 text-end font-mono !text-xs"
                    />
                    {Number(l.lineDisc) > 0 && (
                      <span className="text-xs font-mono text-success">− {fmtRs(l.lineDisc)}</span>
                    )}
                  </div>
                  {l.track_serial && (
                    <div className="flex items-center gap-2 mt-1.5">
                      <span className="text-[11px] font-bold text-purple-600 dark:text-purple-400 shrink-0">📱 IMEI:</span>
                      <input
                        type="text"
                        list={`serials-${l.key}`}
                        value={l.serial_no || ''}
                        onChange={(e) => setCartLineSerial(l.key, e.target.value)}
                        placeholder={lang === 'ur-roman' ? 'IMEI / Serial scan ya chunein... (zaroori)' : 'Scan or select IMEI / Serial... (required)'}
                        aria-required="true"
                        className={cx('input !min-h-[28px] !py-0.5 flex-1 font-mono !text-[11px]', !l.serial_no && '!border-red-400')}
                      />
                      <datalist id={`serials-${l.key}`}>
                        {inStockSerials
                          .filter((sr) => sr.product_id === l.product_id)
                          .filter((sr) => !cart.some((x) => x.key !== l.key && x.serial_no === sr.serial_no))
                          .map((sr) => (
                            <option key={sr.id} value={sr.serial_no} />
                          ))}
                      </datalist>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>

          {/* Totals */}
          <div className="p-3 border-t border-line dark:border-white/10 space-y-1.5 bg-gray-50/70 dark:bg-white/[0.02] shrink-0">
            <div className="flex justify-between text-xs font-semibold">
              <span className="text-muted">{t('pos.subtotal')}</span>
              <span className="font-mono">{fmtRs(subtotal)}</span>
            </div>

            {/* Discount & Tax Compact Row */}
            <div className="grid grid-cols-2 gap-2">
              <div className="flex items-center justify-between gap-1.5">
                <label className={cx('text-xs text-muted truncate', fontCls)}>{t('pos.discount')}</label>
                <input
                  ref={discountRef}
                  type="number"
                  min="0"
                  value={discount || ''}
                  placeholder="0"
                  onChange={(e) => handleDiscountChange(e.target.value)}
                  className="input !min-h-[40px] !py-1 w-20 shrink-0 text-end font-mono text-xs"
                />
              </div>
              <div className="flex items-center justify-between gap-1.5">
                <label className={cx('text-xs text-muted truncate', fontCls)}>{t('pos.tax')}</label>
                <input
                  type="number"
                  min="0"
                  value={taxRate || ''}
                  placeholder="0"
                  onChange={(e) => setTaxRate(Number(e.target.value) || 0)}
                  className="input !min-h-[40px] !py-1 w-16 shrink-0 text-end font-mono text-xs"
                />
              </div>
            </div>

            {/* Promo code */}
            <div className="space-y-0.5">
              {promo ? (
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-success truncate">
                    ✓ {promo.code} · − {fmtRs(promoAmt)}
                  </span>
                  <button onClick={clearPromo} className="text-[11px] font-bold text-muted hover:text-danger cursor-pointer">
                    {t('promo.remove')}
                  </button>
                </div>
              ) : (
                <div className="flex items-center gap-1.5">
                  <input
                    value={promoInput}
                    onChange={(e) => { setPromoInput(e.target.value.toUpperCase()); setPromoError(''); }}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyPromo(promoInput); } }}
                    placeholder={t('promo.placeholder')}
                    className="input !min-h-[40px] !py-1 flex-1 min-w-0 font-mono uppercase text-xs"
                  />
                  <Button variant="secondary" className="!min-h-[40px] !px-3 !text-xs font-bold shrink-0" onClick={() => applyPromo(promoInput)} disabled={promoApplying || !promoInput.trim() || !cart.length}>
                    {promoApplying ? '…' : t('promo.apply')}
                  </Button>
                </div>
              )}
              {promoError && <p className="text-[11px] text-danger font-bold">{promoError}</p>}
            </div>

            {saved > 0 && (
              <div className="flex justify-between text-xs font-bold text-success">
                <span>{t('pos.youSaved')}</span>
                <span className="font-mono">{fmtRs(saved)}</span>
              </div>
            )}

            <div className="flex justify-between items-baseline pt-0.5">
              <span className={cx('font-extrabold text-sm', fontCls)}>{t('pos.total')}</span>
              <span className="font-mono font-black text-2xl text-accent-dark dark:text-accent-strong leading-none">
                {fmtRs(total)}
              </span>
            </div>

            {posStation === 'counter' ? (
              <div className="space-y-1.5 pt-1">
                <Button
                  className="w-full !min-h-[46px] !text-sm bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-slate-950 font-black shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2"
                  onClick={generateCounterSlip}
                  disabled={!cart.length}
                >
                  <span className="text-lg">🎫</span>
                  <span>{lang === 'ur' ? 'کاؤنٹر ٹوکن پرچی جاری کریں (F9)' : lang === 'ur-roman' ? 'Counter Token Parchee Jari Karein (F9)' : 'Issue Counter Slip / Token (F9)'}</span>
                </Button>
                <p className="text-[10px] text-center text-amber-400/80 font-medium">
                  {lang === 'ur' ? 'گاہک یہ پرچی لے کر مین کیشئر پر ادائیگی کرے گا' : lang === 'ur-roman' ? 'Gahak ye parchee le kar main cashier par adaiygi karega' : 'Customer pays at Cashier Desk with this token ticket'}
                </p>
              </div>
            ) : (
              <div className="space-y-1.5 pt-0.5">
                <div className="grid grid-cols-3 gap-1.5">
                  <Button className="!min-h-[44px] !text-sm font-bold" onClick={() => openPay('cash')} disabled={!cart.length}>
                    <IconCash className="w-4 h-4" /> {t('pos.cash')}
                  </Button>
                  <Button variant="secondary" className="!min-h-[44px] !text-sm font-bold" onClick={() => openPay('card')} disabled={!cart.length}>
                    <IconCard className="w-4 h-4" /> {t('pos.card')}
                  </Button>
                  <Button variant="secondary" className="!min-h-[44px] !text-sm font-bold" onClick={() => openPay('split')} disabled={!cart.length}>
                    <IconSplit className="w-4 h-4" /> {t('pos.split')}
                  </Button>
                </div>
                {selectedCustomer && (
                  <Button
                    variant="secondary"
                    className="w-full !min-h-[44px] !text-sm font-black !bg-amber-500/15 !border-amber-500/50 text-amber-700 dark:text-amber-300 hover:!bg-amber-500/25"
                    onClick={() => openPay('credit')}
                    disabled={!cart.length}
                  >
                    <IconReceipt className="w-4 h-4" />
                    <span className="truncate">
                      {lang === 'ur'
                        ? `ادھار کھاتہ — ${selectedCustomer.name}`
                        : lang === 'ur-roman'
                          ? `Khata / Udhar — ${selectedCustomer.name}`
                          : `Khata (Credit) — ${selectedCustomer.name}`}
                    </span>
                    <span className="font-mono text-xs shrink-0">{fmtRs(total)}</span>
                  </Button>
                )}
              </div>
            )}
            <div className="grid grid-cols-4 gap-1.5 pt-0.5">
              <Button variant="secondary" className="!min-h-[40px] !px-1.5 !text-xs font-semibold" onClick={holdCart} disabled={!cart.length}>
                <IconPause className="w-3.5 h-3.5" /> {t('pos.hold')}
              </Button>
              <Button variant="secondary" className="!min-h-[40px] !px-1.5 !text-xs font-semibold" onClick={() => setHeldOpen(true)}>
                {t('pos.held')}{held.length > 0 && ` (${held.length})`}
              </Button>
              <Button
                variant="secondary"
                className="!min-h-[40px] !px-1.5 !text-xs font-semibold"
                onClick={() => {
                  if (!cart.length) return;
                  const rows = cart.map((c) => `<tr><td style="padding:6px;border-bottom:1px solid #ddd">${c.name}${c.variant_name ? ` (${c.variant_name})` : ''}</td><td style="padding:6px;border-bottom:1px solid #ddd;text-align:center">${c.qty} ${c.unit || ''}</td><td style="padding:6px;border-bottom:1px solid #ddd;text-align:right">${fmtRs(c.rate)}</td><td style="padding:6px;border-bottom:1px solid #ddd;text-align:right">${fmtRs(c.rate * c.qty)}</td></tr>`).join('');
                  const html = `<!doctype html><html><head><title>Quotation - ${store.store_name || 'Shopigo'}</title></head><body style="font-family:sans-serif;padding:24px;color:#111"><h2>${store.store_name || 'Shopigo POS'} — Official Estimate / Quotation</h2><p style="font-size:12px;color:#555">Customer: ${customer || 'Walk-in Customer'} | Date: ${new Date().toLocaleDateString('en-GB')}</p><table style="width:100%;border-collapse:collapse;font-size:13px;margin-top:12px"><thead><tr style="background:#f3f4f6"><th style="padding:8px;text-align:left">Item</th><th style="padding:8px;text-align:center">Qty</th><th style="padding:8px;text-align:right">Rate</th><th style="padding:8px;text-align:right">Amount</th></tr></thead><tbody>${rows}</tbody></table><h3 style="text-align:right;margin-top:16px">Estimated Total: ${fmtRs(total)}</h3><script>window.print()</script></body></html>`;
                  const w = window.open('', '_blank', 'width=720,height=640');
                  if (w) { w.document.write(html); w.document.close(); }
                }}
                disabled={!cart.length}
                title="Print Material Quotation / Estimate"
              >
                🧾 {t('pos.quote')}
              </Button>
              <Button variant="ghost" className="!min-h-[40px] !px-1.5 !text-xs font-semibold text-rose-500 hover:text-rose-600 hover:bg-rose-500/10" onClick={handleRequestClearCart} disabled={!cart.length}>
                {t('pos.clearCart')}
              </Button>
            </div>
          </div>
        </aside>
        {/* Spacer so cart totals clear the mobile sticky checkout bar */}
        {cart.length > 0 && <div className="h-20 shrink-0 md:hidden" aria-hidden />}
      </div>

      {/* ===== Mobile sticky checkout bar: total + checkout always reachable ===== */}
      {cart.length > 0 && (
        <div
          data-testid="pos-mobile-checkout-bar"
          className="fixed inset-x-0 z-40 md:hidden bottom-[calc(3.5rem+env(safe-area-inset-bottom))]"
        >
          <div className="mx-2 mb-2 flex items-center gap-2 rounded-2xl border border-emerald-500/40 bg-slate-900/95 p-2 shadow-2xl backdrop-blur">
            <div className="min-w-0 px-1.5">
              <div className="text-[11px] font-bold text-slate-300 truncate">
                {cart.length} {cart.length === 1 ? 'item' : 'items'}
              </div>
              <div className="font-mono text-base font-black leading-tight text-emerald-300 truncate">
                {fmtRs(total)}
              </div>
            </div>
            <button
              type="button"
              onClick={() => document.getElementById('pos-cart')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="min-h-[48px] shrink-0 rounded-xl border border-white/20 px-3 text-xs font-bold text-white cursor-pointer"
            >
              {lang === 'ur' ? 'کارٹ' : lang === 'ur-roman' ? 'Cart (Tokri)' : 'Cart'}
            </button>
            {posStation === 'counter' ? (
              <button
                type="button"
                onClick={generateCounterSlip}
                className="min-h-[48px] flex-1 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-3 text-sm font-black text-slate-950 shadow-lg cursor-pointer"
              >
                🎫 {lang === 'ur' ? 'ٹوکن جاری کریں' : lang === 'ur-roman' ? 'Token Jari Karo' : 'Issue Slip'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => openPay('cash')}
                className="min-h-[48px] flex-1 rounded-xl bg-emerald-500 px-3 text-sm font-black text-slate-950 shadow-lg cursor-pointer"
              >
                {lang === 'ur' ? 'ادائیگی کریں' : lang === 'ur-roman' ? 'Checkout (Adaiygi)' : 'Checkout'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ===== Candela-Style Matrix & Variant Picker ===== */}
      <Modal open={!!variantFor} onClose={() => setVariantFor(null)} title={variantFor?.name} wide>
        <div className="space-y-4">
          <div className="flex items-center gap-4 p-3 rounded-2xl bg-gray-50 dark:bg-white/5 border border-line dark:border-white/10">
            <ProductImage product={variantFor} size={64} />
            <div className="flex-1 min-w-0">
              <h3 className="font-extrabold text-base text-[#111418] dark:text-gray-100 truncate">{variantFor?.name}</h3>
              {variantFor?.name_ur && (
                <p className="font-urdu text-xs text-muted">{variantFor.name_ur}</p>
              )}
              <div className="flex items-center gap-3 mt-1 text-xs text-muted">
                <span>Category: <strong className="text-gray-700 dark:text-gray-300">{variantFor?.category || 'General'}</strong></span>
                <span>•</span>
                <span>Base Rate: <strong className="font-mono text-accent-strong">{fmtRs(variantFor?.sale_rate)}</strong></span>
                <span>•</span>
                <span>Total Stock: <strong className="font-mono">{variantFor?.stock_qty || 0}</strong></span>
              </div>
            </div>
          </div>

          <div>
            <div className="text-xs font-bold text-muted uppercase tracking-wider mb-2">
              {lang === 'ur' ? 'دستیاب سائز و رنگ ورائٹی (Candela Matrix):' : lang === 'ur-roman' ? 'Size / Rang Variant chunein (Candela Matrix):' : 'Select Size / Color Variant:'}
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 max-h-[50vh] overflow-y-auto p-1">
              {(variantFor?.variants || []).map((v) => {
                const out = Number(v.stock_qty) <= 0;
                return (
                  <button
                    key={v.id}
                    disabled={out}
                    onClick={() => {
                      addToCart(variantFor, v);
                      setVariantFor(null);
                    }}
                    className={cx(
                      'p-3.5 rounded-2xl border text-start transition flex flex-col justify-between gap-2 cursor-pointer relative overflow-hidden',
                      out
                        ? 'opacity-40 cursor-not-allowed border-line dark:border-white/10 bg-gray-100 dark:bg-white/5'
                        : 'border-line dark:border-white/10 hover:border-accent hover:shadow-lg bg-surface dark:bg-[#151b22] hover:scale-[1.02]'
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-black text-sm text-[#111418] dark:text-gray-100 truncate">{v.variant_name}</span>
                        {v.barcode && (
                          <span className="font-mono text-[9px] text-muted truncate">{v.barcode}</span>
                        )}
                      </div>
                      <div className="font-mono text-accent-dark dark:text-accent-strong font-black text-base mt-1">
                        {fmtRs(v.price)}
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-line dark:border-white/10 text-[11px]">
                      <span className={cx('font-bold', out ? 'text-danger' : 'text-success')}>
                        {out ? t('pos.outOfStock') : `${v.stock_qty} in stock`}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-accent/10 text-accent-strong font-bold text-[10px]">
                        + Add
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </Modal>

      {/* ===== Payment modal ===== */}
      <Modal
        open={payOpen}
        onClose={() => setPayOpen(false)}
        title={t('pos.payment')}
        wide
        footer={
          <Button className="w-full !min-h-[56px] !text-lg" onClick={completeSale} disabled={!canComplete}>
            <IconCheck className="w-5 h-5" />
            {placing ? '…' : t('pos.complete')}
          </Button>
        }
      >
        <div className="grid sm:grid-cols-2 gap-6">
          <div>
            <div className="flex items-center justify-between mb-2">
              <div className="text-sm text-muted">{t('pos.total')}</div>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-mono font-black text-xs">
                {`${cart.length} ${cart.length === 1 ? 'item' : 'items'}`}
              </span>
            </div>
            <div className="font-mono font-extrabold text-4xl text-[#111418] dark:text-gray-100 mb-3">
              {fmtRs(total)}
            </div>

            {selectedCustomer ? (
              <div className="p-3 mb-3.5 rounded-xl bg-amber-50/70 dark:bg-slate-900 border border-amber-500/30 flex items-center justify-between text-xs">
                <div>
                  <span className="font-black text-amber-800 dark:text-amber-300 text-sm">{selectedCustomer.name}</span>
                  {selectedCustomer.phone && <span className="text-[11px] text-slate-500 dark:text-slate-400 block">{selectedCustomer.phone}</span>}
                </div>
                <div className="text-end">
                  <span className="text-[10px] text-slate-500 dark:text-slate-400 block">{lang === 'ur' ? 'سابقہ ادھار کھاتہ' : lang === 'ur-roman' ? 'Pichla Udhar Khata' : 'Previous Balance'}</span>
                  <span className={cx('font-mono font-black text-sm', Number(selectedCustomer.balance) > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400')}>
                    {fmtRs(selectedCustomer.balance || 0)}
                  </span>
                </div>
              </div>
            ) : customer.trim() ? (
              <div className="p-2 mb-3 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-slate-200 dark:border-white/10 text-xs flex justify-between">
                <span className="font-bold text-slate-800 dark:text-slate-300">{customer}</span>
                <span className="text-muted text-[11px]">{lang === 'ur' ? 'کسٹمر کھاتہ' : lang === 'ur-roman' ? 'Gahak Khata' : 'Customer Khata'}</span>
              </div>
            ) : null}

            {selectedCustomer && loyaltyEnabled && (
              <div className="p-2.5 mb-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-lg">🪙</span>
                  <div>
                    <span className="font-extrabold text-amber-700 dark:text-amber-300">
                      {`${custLoyaltyPoints} ${lang === 'ur' ? 'لائلٹی پوائنٹس دستیاب ہیں' : lang === 'ur-roman' ? 'Loyalty Points dastiyab hain' : 'Loyalty Points Available'}`}
                    </span>
                    <span className="text-[10px] text-slate-400 block">
                      {custLoyaltyPoints > 0 && redeemablePoints === 0
                        ? (lang === 'ur' ? `کم از کم ${loyaltyMinRedeem} پوائنٹس درکار ہیں` : lang === 'ur-roman' ? `Kam az kam ${loyaltyMinRedeem} points chahiyein` : `Minimum ${loyaltyMinRedeem} points needed to redeem`)
                        : `${lang === 'ur' ? 'رعایت مالیت' : lang === 'ur-roman' ? 'Riayat ki qeemat' : 'Discount value'}: ${fmtRs(maxLoyaltyDisc)}`}
                      {' · '}
                      {lang === 'ur'
                        ? `اس بل پر ${Math.floor(total / loyaltyRate)} پوائنٹس ملیں گے`
                        : lang === 'ur-roman'
                          ? `Is bill par ${Math.floor(total / loyaltyRate)} points milenge`
                          : `This bill earns ${Math.floor(total / loyaltyRate)} pts`}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={redeemablePoints === 0 && !redeemLoyalty}
                  onClick={() => setRedeemLoyalty(!redeemLoyalty)}
                  className={cx(
                    'px-3 py-1.5 rounded-lg text-xs font-bold transition shadow-sm cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                    redeemLoyalty
                      ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                      : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
                  )}
                >
                  {redeemLoyalty
                    ? (lang === 'ur' ? '✓ لاگو ہے (-' + fmtRs(loyaltyDisc) + ')' : lang === 'ur-roman' ? '✓ Lag gaya (-' + fmtRs(loyaltyDisc) + ')' : '✓ Redeemed (-' + fmtRs(loyaltyDisc) + ')')
                    : (lang === 'ur' ? 'پوائنٹس استعمال کریں' : lang === 'ur-roman' ? 'Points istemal karo' : 'Redeem Points')}
                </button>
              </div>
            )}


            <div className="grid grid-cols-4 gap-1.5 mb-3.5">
              {[
                { id: 'cash', label: t('pos.cash'), icon: IconCash },
                { id: 'card', label: t('pos.card'), icon: IconCard },
                { id: 'credit', label: lang === 'ur' ? 'ادھار کھاتہ' : lang === 'ur-roman' ? 'Khata (Udhar)' : 'Khata', icon: IconReceipt },
                { id: 'split', label: t('pos.split'), icon: IconSplit },
              ].map((m) => (
                <button
                  key={m.id}
                  onClick={() => {
                    setPayMethod(m.id);
                    const exactAmt = String(Math.round(total * 100) / 100);
                    if (m.id === 'credit') {
                      setPaidInput('0');
                      setTendered('0');
                      setKhataRemainder(true);
                    } else if (m.id === 'split') {
                      setPaidInput('');
                      setTendered('');
                      setKhataRemainder(false);
                    } else {
                      setPaidInput(exactAmt);
                      setTendered(exactAmt);
                      setKhataRemainder(false);
                    }
                  }}
                  className={cx(
                    'min-h-[46px] rounded-xl border font-bold text-xs flex flex-col items-center justify-center gap-1 transition cursor-pointer',
                    payMethod === m.id
                      ? 'border-accent bg-accent-light dark:bg-accent/15 text-accent-dark dark:text-accent-strong shadow-xs'
                      : 'border-line dark:border-white/10 text-gray-500 dark:text-gray-400 hover:border-gray-300'
                  )}
                >
                  <m.icon className="w-4 h-4" />
                  <span>{m.label}</span>
                </button>
              ))}
            </div>

            {/* Paid Amount vs Remaining Due Breakdown */}
            <div className="p-3 mb-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-200 dark:border-white/10 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className={cx('text-xs font-bold text-slate-700 dark:text-slate-300', fontCls)}>
                  {lang === 'ur' ? 'وصول رقم (Paid Amount):' : lang === 'ur-roman' ? 'Wasool Raqam (Paid):' : 'Amount Received (Paid):'}
                </label>
                <div className="flex gap-1.5">
                  {payMethod !== 'split' && (<>
                  <button
                    type="button"
                    onClick={() => {
                      const exactAmt = String(Math.round(total * 100) / 100);
                      setPaidInput(exactAmt);
                      setTendered(exactAmt);
                      setKhataRemainder(false);
                    }}
                    className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/30 cursor-pointer"
                  >
                    {lang === 'ur' ? 'مکمل وصول' : lang === 'ur-roman' ? 'Poora Wasool' : 'Full Paid'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPaidInput('0');
                      setTendered('0');
                      setKhataRemainder(true);
                    }}
                    className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-500/20 text-rose-700 dark:text-rose-300 hover:bg-rose-500/30 cursor-pointer"
                  >
                    {lang === 'ur' ? 'مکمل ادھار (Rs 0)' : lang === 'ur-roman' ? 'Poora Udhar (Rs 0)' : 'Full Udhar'}
                  </button>
                  </>)}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min="0"
                  max={total}
                  value={payMethod === 'split' ? String(Math.round(Math.min(splitNonCreditTotal, total) * 100) / 100) : paidInput}
                  disabled={payMethod === 'split'}
                  title={payMethod === 'split' ? 'Split rows se banta hai — neeche cash/card/credit rows bharein' : undefined}
                  onChange={(e) => {
                    // Received is the part of the tendered money applied to
                    // the bill: it can never exceed the total. Overpay is
                    // entered in the Tendered field below (change returns).
                    const raw = e.target.value;
                    const n = Number(raw) || 0;
                    const cap = Math.round(total * 100) / 100;
                    if (raw !== '' && n > cap) {
                      setPaidInput(String(cap));
                      setTendered(String(cap));
                      setKhataRemainder(false);
                    } else {
                      setPaidInput(raw);
                      setTendered(raw);
                      if (n >= total - 0.005 && total > 0) setKhataRemainder(false);
                    }
                  }}
                  placeholder="0"
                  className="input !min-h-[40px] text-lg font-mono font-black text-end flex-1 text-emerald-700 dark:text-emerald-300"
                />
                <span className="text-xs font-mono font-bold text-muted">/ {fmtRs(total)}</span>
              </div>

              {/* Remaining Due Box */}
              {dueAmount > 0 ? (
                <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 space-y-2">
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-bold text-rose-700 dark:text-rose-300">
                      {lang === 'ur' ? 'باقی ادھار رقم (Remaining Due):' : lang === 'ur-roman' ? 'Baqi Udhar Raqam (Khata):' : 'Remaining Due (Khata):'}
                    </span>
                    <span className="font-mono font-black text-base text-rose-700 dark:text-rose-200">
                      {fmtRs(dueAmount)}
                    </span>
                  </div>

                  {payMethod !== 'split' && payMethod !== 'credit' && (
                    <label className="flex items-center gap-2 text-[11px] font-bold text-rose-700 dark:text-rose-200 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={khataRemainder}
                        onChange={(e) => setKhataRemainder(e.target.checked)}
                        className="w-4 h-4 accent-rose-600 cursor-pointer"
                      />
                      <span>{lang === 'ur' ? 'باقی رقم کھاتے پر درج کریں' : lang === 'ur-roman' ? 'Baqi raqam khata par likh dein' : 'Put the remaining amount on Khata'}</span>
                    </label>
                  )}

                  {payMethod === 'split' && (
                    <p className="text-[11px] text-rose-700 dark:text-rose-200 font-bold">
                      {lang === 'ur' ? 'اسپلٹ کا مجموعہ بل کے برابر کریں (کھاتہ حصہ گاہک کے نام ہوگا)' : lang === 'ur-roman' ? 'Split ka total bill ke barabar karein (khata hissa gahak ke naam hoga)' : 'Make the split rows add up to the bill total (any Khata part needs a customer)'}
                    </p>
                  )}

                  {!hasCustomer && (payMethod === 'credit' || khataRemainder || splitCreditTotal > 0) && (
                    <p className="text-[11px] text-rose-700 dark:text-rose-200 font-bold">
                      ⚠ {lang === 'ur' ? 'ادھار درج کرنے کے لیے گاہک منتخب کریں یا نام درج کریں!' : lang === 'ur-roman' ? 'Udhar likhne ke liye gahak chunein ya naam likhein!' : 'Please select or enter customer name for Khata due!'}
                    </p>
                  )}

                  {payMethod !== 'split' && payMethod !== 'credit' && !khataRemainder && (
                    <p className="text-[11px] text-rose-700 dark:text-rose-200 font-bold">
                      {lang === 'ur' ? 'رقم کم ہے — مکمل رقم لیں یا باقی کھاتے پر درج کرنے کے لیے اوپر ٹک کریں' : lang === 'ur-roman' ? 'Raqam kam hai — poori raqam lein ya baqi khata par likhne ke liye upar tick karein' : 'Tendered is short — take the full amount, or tick above to put the rest on Khata'}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-2 pt-1.5 border-t border-rose-500/20 text-xs">
                    <div>
                      <span className="text-[10px] text-rose-700 dark:text-rose-300 block font-bold">{lang === 'ur' ? 'تاریخ ادائیگی' : lang === 'ur-roman' ? 'Adaiygi ki Tareekh' : 'Due Date'}</span>
                      <input
                        type="date"
                        value={dueDate}
                        onChange={(e) => setDueDate(e.target.value)}
                        className="w-full text-[11px] font-mono p-1 rounded bg-white dark:bg-black/40 border border-rose-500/30 text-rose-700 dark:text-rose-200"
                      />
                    </div>
                    {selectedCustomer && (
                      <div className="text-end">
                        <span className="text-[10px] text-rose-700 dark:text-rose-300 block font-bold">{lang === 'ur' ? 'نیا کل ادھار' : lang === 'ur-roman' ? 'Naya Kul Udhar' : 'New Balance'}</span>
                        <span className="font-mono font-black text-sm text-rose-700 dark:text-rose-100">
                          {fmtRs((Number(selectedCustomer.balance) || 0) + dueAmount)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              ) : paidInFull ? (
                <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-bold flex items-center justify-between">
                  <span>✓ {lang === 'ur' ? 'مکمل ادائیگی وصول' : lang === 'ur-roman' ? 'Poori Adaiygi Wasool' : 'Paid in Full'}</span>
                  <span className="text-muted">{lang === 'ur' ? 'کوئی ادھار باقی نہیں' : lang === 'ur-roman' ? 'Koi udhar baqi nahi' : 'No remaining due'}</span>
                </div>
              ) : null}
            </div>

            {/* If Card Payment: show POS Terminal machine, network and auth code */}
            {payMethod === 'card' && (
              <div className="p-3 mb-3.5 rounded-xl bg-blue-500/10 border border-blue-500/20 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-blue-400">💳 Card POS Terminal</span>
                  <span className="font-mono text-muted">{localStorage.getItem('shopigo_card_terminal_id') || 'POS-01'}</span>
                </div>
                <div className="flex gap-1.5">
                  {['Visa', 'Mastercard', 'PayPak', 'UnionPay'].map((net) => (
                    <button
                      key={net}
                      type="button"
                      onClick={() => setCardNetwork(net)}
                      className={cx(
                        'px-2 py-0.5 rounded text-[10px] font-bold font-mono transition',
                        cardNetwork === net ? 'bg-blue-600 text-white' : 'bg-slate-200/70 dark:bg-white/10 text-slate-700 dark:text-slate-300'
                      )}
                    >
                      {net}
                    </button>
                  ))}
                </div>
                <Field label={lang === 'ur' ? 'ٹرانزیکشن ریفرنس / آتھ کوڈ (اختیاری)' : lang === 'ur-roman' ? 'Card Ref / Auth Code (Ikhtiyari)' : 'Card Auth / Ref # (Optional)'}>
                  <Input
                    value={cardAuthCode}
                    onChange={(e) => setCardAuthCode(e.target.value)}
                    placeholder="e.g. AUTH-98214"
                    className="font-mono text-xs"
                  />
                </Field>
              </div>
            )}

            {/* Charge to table/room needs the live server — hidden offline. */}
            {online && (store.business_pack === 'restaurant' || store.business_pack === 'hotel' || store.business_pack === 'campus' || store.business_pack === 'all') && (
              <div className="mt-3 pt-3 border-t border-line dark:border-white/10">
                <div className={cx('text-sm font-bold text-muted mb-2', fontCls)}>{t('pos.postTo')}</div>
                <div className="grid grid-cols-2 gap-2">
                  {(store.business_pack === 'restaurant' || store.business_pack === 'campus' || store.business_pack === 'all') && (
                    <Button variant="secondary" className="!min-h-[44px] !text-xs font-bold" onClick={() => openCharge('table')}>
                      <IconReceipt className="w-4 h-4" /> {t('pos.chargeToTable')}
                    </Button>
                  )}
                  {(store.business_pack === 'hotel' || store.business_pack === 'campus' || store.business_pack === 'all') && (
                    <Button variant="secondary" className="!min-h-[44px] !text-xs font-bold" onClick={() => openCharge('room')}>
                      <IconBox className="w-4 h-4" /> {t('pos.chargeToRoom')}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {payMethod === 'split' ? (
              <div className="space-y-3">
                {splitRows.map((r, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <span className="w-16 text-sm font-bold capitalize">{r.method}</span>
                    <Input
                      type="number"
                      min="0"
                      value={r.amount}
                      onChange={(e) =>
                        setSplitRows((rows) =>
                          rows.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x))
                        )
                      }
                      placeholder="0"
                      className="font-mono text-end"
                    />
                  </div>
                ))}
              </div>
            ) : (
              <>
                <Field label={payMethod === 'card'
                  ? (lang === 'ur' ? 'کارڈ سے وصول رقم (Amount Charged):' : lang === 'ur-roman' ? 'Card se wasool raqam:' : 'Card Amount Charged (Tendered):')
                  : (lang === 'ur' ? 'کسٹمر نے کیش دیا (Tendered Note / Amount):' : lang === 'ur-roman' ? 'Gahak ne cash diya (Note / Raqam):' : 'Cash Given by Customer (Tendered):')}>
                  <Input
                    value={tendered}
                    onChange={(e) => applyTendered(e.target.value.replace(/[^\d.]/g, '').slice(0, 10))}
                    inputMode="decimal"
                    className="font-mono text-xl font-bold text-end"
                    autoFocus
                  />
                </Field>
                <div className="flex flex-wrap gap-1.5 mt-2">
                  <button
                    type="button"
                    onClick={() => applyTendered(String(Math.round(total * 100) / 100))}
                    className="chip bg-surface dark:bg-[#151b22] border-line dark:border-white/10 text-xs"
                  >
                    {t('pos.exact')} ({fmtRs(total)})
                  </button>
                  {[100, 500, 1000, 5000].map((a) => (
                    <button
                      key={a}
                      type="button"
                      onClick={() => applyTendered(String(a))}
                      className="chip bg-surface dark:bg-[#151b22] border-line dark:border-white/10 text-xs font-mono"
                    >
                      Rs {a.toLocaleString('en-PK')}
                    </button>
                  ))}
                </div>
              </>
            )}

            <div className="flex justify-between mt-3 text-base">
              <span className="font-semibold text-muted">{t('pos.change')}</span>
              <span className="font-mono font-extrabold text-success text-xl">{fmtRs(change)}</span>
            </div>
          </div>

          <div className="flex flex-col gap-3">
            {payMethod !== 'split' && <Numpad onKey={numKey} />}
          </div>
        </div>
      </Modal>

      {/* ===== Charge to table / room picker ===== */}
      <Modal
        open={!!chargeOpen}
        onClose={() => setChargeOpen(null)}
        title={chargeOpen === 'table' ? t('pos.selectTable') : t('pos.selectRoom')}
      >
        {chargeLoading ? (
          <Skeleton className="h-24" />
        ) : chargeTargets.length === 0 ? (
          <p className={cx('text-sm text-muted text-center py-6', fontCls)}>
            {t(chargeOpen === 'table' ? 'pos.noTables' : 'pos.noRooms')}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {chargeTargets.map((tg) => (
              <button
                key={tg.id}
                onClick={() => completeCharge(tg)}
                className="card p-4 text-start hover:border-accent transition active:scale-[.97]"
              >
                <div className="font-extrabold text-lg text-[#111418] dark:text-gray-100">
                  {tg.name || tg.room_no || tg.number || `#${tg.id}`}
                </div>
                {tg.status && <div className="text-xs text-muted capitalize">{tg.status}</div>}
              </button>
            ))}
          </div>
        )}
      </Modal>

      {/* ===== Held carts drawer ===== */}
      {heldOpen && (
        <div className="fixed inset-0 z-[120]">
          <div className="absolute inset-0 bg-black/45" onClick={() => setHeldOpen(false)} />
          <aside className="absolute end-0 top-0 bottom-0 w-full max-w-sm bg-white dark:bg-[#151b22] shadow-2xl flex flex-col drawer-in">
            <div className="flex items-center justify-between px-5 py-4 border-b border-line dark:border-white/10">
              <h2 className={cx('text-lg font-bold', fontCls)}>{t('pos.held')}</h2>
              <button onClick={() => setHeldOpen(false)} aria-label="Close" className="w-10 h-10 grid place-items-center rounded-[8px] text-muted hover:bg-gray-100 dark:hover:bg-white/10">
                <IconX className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {held.length === 0 ? (
                <div className="text-center py-16">
                  <IconPause className="w-10 h-10 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
                  <p className={cx('font-bold text-gray-500', fontCls)}>{t('pos.noHeld')}</p>
                  <p className="text-xs text-muted mt-1">{t('pos.noHeldHint')}</p>
                </div>
              ) : (
                held.map((h) => {
                  const hTotal = h.items.reduce((s, l) => s + l.qty * l.rate, 0);
                  return (
                    <div key={h.id} className="card p-4">
                      <div className="flex items-center justify-between text-sm mb-1">
                        <span className="font-bold">{h.customer || t('pos.walkin')}</span>
                        <span className="text-muted text-xs">
                          {new Date(h.at).toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <div className="text-xs text-muted mb-3">
                        {h.cashier} · {h.items.length} items · <span className="font-mono font-bold text-[#111418] dark:text-gray-100">{fmtRs(hTotal)}</span>
                      </div>
                      <div className="flex gap-2">
                        <Button className="flex-1 !min-h-[40px] !px-3" onClick={() => resumeHeld(h)}>
                          {t('pos.resume')}
                        </Button>
                        <Button variant="secondary" className="!min-h-[40px] !px-3" onClick={() => setHeldToDelete(h)}>
                          <IconTrash className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>
        </div>
      )}

      {/* ===== Receipt modal ===== */}
      <Modal
        open={!!receipt}
        onClose={() => setReceipt(null)}
        title={t('pos.receipt')}
        wide={receiptFormat === 'A4'}
        footer={
          <>
            <Button variant="secondary" onClick={() => window.print()}>
              <IconPrint className="w-5 h-5" /> {receiptFormat === 'A4' ? (lang === 'ur' ? 'کیش میمو پرنٹ کریں' : lang === 'ur-roman' ? 'Cash Memo Print Karo (A4)' : 'Print Cash Memo (A4)') : t('common.print')}
            </Button>
            {receipt?.sale_id && (
              <Button
                variant="secondary"
                onClick={() => window.open(`/print/invoice/${receipt.sale_id}`, '_blank', 'noopener')}
              >
                <IconPrint className="w-5 h-5" /> {t('pos.a4Invoice')}
              </Button>
            )}
            {receipt?.sale_id && (
              <Button variant="secondary" onClick={() => setWaShare({ open: true, phone: '', busy: false })}>
                {t('alerts.receiptSendWa')}
              </Button>
            )}
            <Button onClick={() => { setReceipt(null); searchRef.current?.focus(); }}>
              {t('common.newSale')}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {/* Format Switcher Pills */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-line dark:border-white/10">
            <div className="flex items-center gap-1.5 p-1 bg-slate-200 dark:bg-slate-800 rounded-xl">
              <button
                type="button"
                onClick={() => setReceiptFormat('80mm')}
                className={cx(
                  'px-3 py-2 min-h-[40px] text-[11px] sm:text-xs font-bold rounded-lg transition cursor-pointer whitespace-nowrap',
                  receiptFormat === '80mm'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-muted hover:text-slate-900 dark:hover:text-white'
                )}
              >
                🧾 80mm Thermal
              </button>
              <button
                type="button"
                onClick={() => setReceiptFormat('A4')}
                className={cx(
                  'px-3 py-2 min-h-[40px] text-[11px] sm:text-xs font-bold rounded-lg transition cursor-pointer whitespace-nowrap',
                  receiptFormat === 'A4'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-muted hover:text-slate-900 dark:hover:text-white'
                )}
              >
                📄 Cash Memo / A4
              </button>
            </div>
            <span className="text-[11px] font-mono text-muted shrink-0 ms-auto">
              #{receipt?.invoice_no}
            </span>
          </div>

          <div className={cx(
            'flex justify-center rounded-[12px] p-2 sm:p-4 overflow-x-auto',
            receiptFormat === 'A4' ? 'bg-white text-black' : 'bg-gray-100 dark:bg-white/5'
          )}>
            <Receipt sale={receipt} store={store} format={receiptFormat} />
          </div>
        </div>
      </Modal>

      {/* ===== WhatsApp receipt share ===== */}
      <Modal
        open={waShare.open}
        onClose={() => setWaShare((w) => ({ ...w, open: false }))}
        title={t('alerts.receiptSendWa')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setWaShare((w) => ({ ...w, open: false }))} disabled={waShare.busy}>
              {t('common.cancel')}
            </Button>
            <Button
              disabled={waShare.busy || !waShare.phone.trim()}
              onClick={async () => {
                setWaShare((w) => ({ ...w, busy: true }));
                try {
                  const itemsSummary = (receipt?.items || [])
                    .map((it, i) => `${i + 1}. ${it.name} x${it.qty} = ${fmtRs(Number(it.qty || 0) * Number(it.rate || 0))}`)
                    .join('\n');
                  const waMsg = `*${store?.shop_name || 'Shopigo Store'}*\nInvoice: #${receipt?.invoice_no || ''}\n${itemsSummary}\n*Total: ${fmtRs(receipt?.total || 0)}*\nThank you for shopping!`;
                  await api('/api/alerts/receipt-share', {
                    method: 'POST',
                    body: {
                      sale_id: receipt?.sale_id,
                      invoice_no: receipt?.invoice_no,
                      to: waShare.phone.trim(),
                      // sale_receipt template params (offline fallback
                      // has no backend sale row to read these from)
                      total: receipt?.total,
                      customer_name: receipt?.customer_name || '',
                    },
                  });
                  const url = waLink(waShare.phone.trim(), waMsg);
                  if (url) window.open(url, '_blank');
                  setWaShare({ open: false, phone: '', busy: false });
                  toast.success(t('alerts.shareQueued'));
                } catch (err) {
                  if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
                  setWaShare((w) => ({ ...w, busy: false }));
                }
              }}
            >
              {waShare.busy ? '…' : t('alerts.receiptSendWa')}
            </Button>
          </>
        }
      >
        <Field label={t('alerts.phoneAsk')}>
          <Input
            value={waShare.phone}
            onChange={(e) => setWaShare((w) => ({ ...w, phone: e.target.value }))}
            className="font-mono"
            dir="ltr"
            inputMode="tel"
            placeholder="03001234567"
            autoFocus
          />
        </Field>
      </Modal>

      {/* ===== TOKEN SLIP MODAL (COUNTER BILL) ===== */}
      <Modal
        open={!!tokenModal}
        onClose={() => setTokenModal(null)}
        title={lang === 'ur' ? 'کاؤنٹر ٹوکن پرچی (Counter Slip)' : lang === 'ur-roman' ? 'Counter Token Parchee' : 'Counter Token Ticket'}
        footer={
          <div className="flex items-center justify-between w-full">
            <Button variant="secondary" onClick={() => window.print()}>
              <IconPrint className="w-5 h-5" /> {t('common.print')}
            </Button>
            <Button onClick={() => { setTokenModal(null); searchRef.current?.focus(); }}>
              {lang === 'ur' ? 'اگلا کسٹمر (نیا بل) ←' : lang === 'ur-roman' ? 'Agla Gahak (Naya Bill) →' : 'Next Customer (New Bill) →'}
            </Button>
          </div>
        }
      >
        {tokenModal && (
          <div className="flex justify-center bg-gray-100 dark:bg-white/5 rounded-2xl p-4">
            <div id="receipt-print-area" className="receipt-80 bg-white text-slate-950 p-4 font-mono text-xs max-w-[320px] w-full rounded-lg shadow border border-dashed border-slate-300">
              <div className="text-center pb-2 border-b border-dashed border-slate-400">
                <div className="font-black text-sm uppercase tracking-wider">{store?.school_name || store?.store_name || 'SHOPIGO COMMERCIAL POS'}</div>
                <div className="text-[10px] font-bold tracking-widest mt-1 bg-slate-950 text-white py-0.5 px-2.5 inline-block rounded">
                  *** COUNTER TOKEN SLIP ***
                </div>
                <div className="text-3xl font-black mt-2 tracking-widest text-slate-950">
                  {tokenModal.tokenNo}
                </div>
                <div className="text-[10px] text-slate-600 mt-1">
                  {new Date(tokenModal.timestamp).toLocaleString('en-PK')}
                </div>
                <div className="text-[11px] font-bold mt-0.5 text-slate-800">
                  Counter: {tokenModal.counterName || 'Sales Counter 1'}
                </div>
                {tokenModal.customer && (
                  <div className="text-[11px] text-slate-700">Customer: {tokenModal.customer}</div>
                )}
              </div>

              <div className="py-2 border-b border-dashed border-slate-400 space-y-1.5">
                <div className="flex justify-between font-black border-b border-slate-300 pb-1 text-[11px]">
                  <span>Item Description</span>
                  <span className="text-right">Qty × Rate</span>
                </div>
                {tokenModal.items.map((it, idx) => (
                  <div key={idx} className="flex justify-between text-[11px] leading-tight">
                    <span className="truncate max-w-[170px] font-semibold">{it.name} {it.variant_name ? `(${it.variant_name})` : ''}</span>
                    <span className="text-right font-mono font-bold">{it.qty} × {fmtRs(it.rate)}</span>
                  </div>
                ))}
              </div>

              <div className="pt-2 text-right space-y-1 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Total Items / Qty:</span>
                  <span className="font-bold">{tokenModal.items.length} items ({tokenModal.items.reduce((s, x) => s + x.qty, 0)} pcs)</span>
                </div>
                {tokenModal.discount > 0 && (
                  <div className="flex justify-between text-emerald-600 font-bold">
                    <span>Discount:</span>
                    <span>− {fmtRs(tokenModal.discount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-base font-black pt-1.5 border-t border-slate-400 text-slate-950">
                  <span>NET PAYABLE:</span>
                  <span>{fmtRs(tokenModal.total)}</span>
                </div>
              </div>

              <div className="text-center pt-3 mt-2 border-t border-dashed border-slate-400 text-[10px] text-slate-600 font-bold leading-relaxed">
                <div>⚠️ PLEASE PAY AT MAIN CASHIER DESK</div>
                <div>Official Tax Invoice will be issued upon payment</div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ===== PENDING COUNTER TOKENS MODAL (CASHIER QUEUE) ===== */}
      <Modal
        open={pendingTokensOpen}
        onClose={() => setPendingTokensOpen(false)}
        title={lang === 'ur' ? 'پینڈنگ کاؤنٹر بلز قطار (Waiting Counter Bills)' : lang === 'ur-roman' ? 'Pending Counter Bills ki Qataar' : 'Pending Counter Bills Queue'}
        wide
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-muted">
              {lang === 'ur'
                ? 'کاؤنٹر ملازمین کی طرف سے جاری کردہ تمام بلز یہاں لائیو ظاہر ہوتے ہیں۔ ادائیگی وصول کرنے کے لیے "Load" پر کلک کریں۔'
                : lang === 'ur-roman'
                  ? 'Counter staff ke jari kiye tamam bills yahan live nazar ate hain. Adaiygi wasool karne ke liye "Load & Collect" dabayein.'
                  : 'All counter sales tickets issued by salesmen appear here in real-time. Click "Load & Collect" to process.'}
            </p>
            <span className="px-2.5 py-1 rounded-full bg-amber-500/20 text-amber-300 font-mono text-xs font-bold shrink-0">
              {pendingSlips.length} Waiting
            </span>
          </div>

          {pendingSlips.length === 0 ? (
            <div className="py-12 text-center text-muted">
              <div className="text-4xl mb-2">🎫</div>
              <div className="font-bold">{lang === 'ur' ? 'کوئی پینڈنگ کاؤنٹر بل نہیں ہے' : lang === 'ur-roman' ? 'Koi pending counter bill nahi hai' : 'No Pending Counter Bills'}</div>
              <div className="text-xs text-muted mt-1">{lang === 'ur' ? 'کاؤنٹر سے نیا ٹوکن جاری ہوتے ہی یہاں خودکار ظاہر ہوگا' : lang === 'ur-roman' ? 'Counter se naya token jari hote hi yahan khud nazar ayega' : 'New tickets issued at sales counters will automatically appear here'}</div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[60vh] overflow-y-auto p-1">
              {pendingSlips.map((slip) => (
                <div
                  key={slip.tokenNo}
                  className="p-4 rounded-2xl border border-slate-200 dark:border-slate-700/60 bg-white dark:bg-slate-900/60 hover:border-amber-500/60 transition space-y-3 flex flex-col justify-between shadow-sm dark:shadow-lg"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-black text-base text-amber-400 bg-amber-500/10 px-2.5 py-0.5 rounded-lg border border-amber-500/20">
                        {slip.tokenNo}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        {new Date(slip.timestamp).toLocaleTimeString('en-PK', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <div className="mt-2">
                      <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{slip.customer || 'Walk-in'}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">By: {slip.counterName || 'Counter 1'}</div>
                    </div>
                    <div className="mt-2 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                      {slip.items.map((x) => `${x.qty}x ${x.name}`).join(', ')}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-white/10 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] uppercase text-slate-400 font-bold block">Net Total</span>
                      <span className="font-mono font-black text-base text-emerald-400">{fmtRs(slip.total)}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        size="sm"
                        className="!min-h-[36px] !px-3 font-black text-xs bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer"
                        onClick={() => loadTokenToCashier(slip)}
                      >
                        ⚡ Load & Pay
                      </Button>
                      <button
                        onClick={() => deleteCounterSlip(slip.tokenNo)}
                        className="w-8 h-8 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 flex items-center justify-center transition cursor-pointer"
                        title="Delete ticket"
                      >
                        <IconTrash className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </Modal>

      {/* ===== Confirms ===== */}
      <ConfirmModal
        open={confirmClear}
        title={t('pos.clearCart')}
        message={t('pos.confirmClear')}
        confirmLabel={t('common.clear')}
        danger
        onClose={() => setConfirmClear(false)}
        onConfirm={() => {
          setCart([]);
          setDiscount(0);
          clearPromo();
          setConfirmClear(false);
          toast.success(t('pos.cleared'));
        }}
      />

      {/* Cashier Manager PIN Override Modal */}
      <ManagerPinModal
        open={!!managerPinModal}
        actionLabel={managerPinModal?.actionLabel}
        onSuccess={managerPinModal?.onSuccess}
        onClose={() => setManagerPinModal(null)}
      />
      <ConfirmModal
        open={!!heldToDelete}
        title={t('common.delete')}
        message={t('pos.heldDeleted')}
        confirmLabel={t('common.delete')}
        danger
        onClose={() => setHeldToDelete(null)}
        onConfirm={() => {
          const next = held.filter((x) => x.id !== heldToDelete.id);
          setHeld(next);
          saveHeld(next);
          setHeldToDelete(null);
          toast.success(t('pos.heldDeleted'));
        }}
      />

      {/* ===== 1-CLICK BUSINESS MODE SWITCHER MODAL ===== */}
      <Modal
        open={suiteModalOpen}
        onClose={() => setSuiteModalOpen(false)}
        title={lang === 'ur' ? 'کاروبار کا انتخاب کریں (1-Click Switch)' : lang === 'ur-roman' ? 'Karobar Chunein (1-Click Switch)' : 'Switch Business Suite (1-Click)'}
        wide
      >
        <div className="space-y-4">
          <p className="text-xs text-muted">
            {lang === 'ur'
              ? 'کسی بھی وقت بزنس ماڈل تبدیل کریں۔ پی او ایس کے ٹیبز، کارٹ کے فیچرز اور شارٹ کٹس خودکار لاگو ہو جائیں گے۔'
              : lang === 'ur-roman'
                ? 'Kisi bhi waqt business model badlein. POS tabs, cart features aur shortcuts khud lag jayenge.'
                : 'Switch business model at any time. POS tabs, cart features, and workflow shortcuts will immediately reconfigure.'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[60vh] overflow-y-auto p-1">
            {BUSINESS_SUITES.map((suite) => {
              const isAct = suite.pack === currentPackKey;
              return (
                <button
                  key={suite.id}
                  type="button"
                  onClick={async () => {
                    setActivePack(suite.pack);
                    localStorage.setItem('shopigo_active_pack', suite.pack);
                    localStorage.setItem('shopigo_business_model', suite.id);
                    setStore((prev) => ({ ...prev, business_pack: suite.pack, business_model: suite.id }));
                    try {
                      await api('/api/settings', {
                        method: 'PUT',
                        body: { business_pack: suite.pack, business_model: suite.id },
                      });
                    } catch {}
                    window.dispatchEvent(new CustomEvent('shopigo_pack_changed', { detail: { pack: suite.pack, suiteId: suite.id } }));
                    setSuiteModalOpen(false);
                    toast.success(lang === 'ur' ? `${suite.titleUr} لاگو ہو گیا` : lang === 'ur-roman' ? `${suite.titleRoman || suite.titleEn} lag gaya!` : `${suite.titleEn} Mode Activated!`);
                  }}
                  className={cx(
                    'p-3.5 rounded-2xl border text-start transition flex items-start gap-3 cursor-pointer',
                    isAct
                      ? 'border-emerald-500 bg-emerald-500/15 ring-2 ring-emerald-500/30 shadow-md'
                      : 'border-line dark:border-white/10 hover:border-accent hover:bg-surface dark:hover:bg-white/5'
                  )}
                >
                  <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 flex items-center justify-center text-2xl shrink-0">
                    {suite.icon}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-black text-sm text-slate-900 dark:text-white truncate">
                        {lang === 'ur' ? suite.titleUr : lang === 'ur-roman' ? (suite.titleRoman || suite.titleEn) : suite.titleEn}
                      </span>
                      {isAct && (
                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-700 text-white font-mono text-[9px] font-black">
                          Active
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-muted line-clamp-2 mt-0.5">
                      {lang === 'ur' ? suite.descUr : lang === 'ur-roman' ? (suite.descRoman || suite.descEn) : suite.descEn}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
          <div className="pt-2 border-t border-line dark:border-white/10 flex justify-between items-center text-xs">
            <span className="text-muted">Need custom settings, logo or receipt change?</span>
            <Link to="/settings" className="text-accent-strong hover:underline font-bold">
              Open Full Settings →
            </Link>
          </div>
        </div>
      </Modal>

      {/* ===== SUPERMARKET / GROCERY WEIGHT & VARIANT PICKER MODAL ===== */}
      <Modal
        open={!!groceryWeightModal}
        onClose={() => {
          setGroceryWeightModal(null);
          setSelectedSubVariant(null);
          setCustomGrams('');
          setCustomKg('');
          setCustomRs('');
        }}
        title={
          groceryWeightModal ? (
            <div className="flex items-center gap-2.5">
              <span className="text-2xl">{getProductEmoji(groceryWeightModal)}</span>
              <div>
                <div className="font-black text-base text-[#111418] dark:text-gray-100 flex items-center gap-2">
                  <span>{groceryWeightModal.name}</span>
                  <span className="px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 font-mono text-xs font-bold">
                    {fmtRs(unitPrice(groceryWeightModal, selectedSubVariant))} / {groceryWeightModal.unit || 'kg'}
                  </span>
                </div>
                {groceryWeightModal.name_ur && (
                  <div className="font-urdu text-xs text-muted -mt-0.5">{groceryWeightModal.name_ur}</div>
                )}
              </div>
            </div>
          ) : (
            <span>Weight & Scale Picker</span>
          )
        }
        wide
      >
        {groceryWeightModal && (() => {
          const isScaleItem = isGroceryScaleProduct(groceryWeightModal);
          const rawRate = unitPrice(groceryWeightModal, selectedSubVariant);
          const packKgMatch = isScaleItem && !selectedSubVariant && ['kg', 'kilogram', 'kgs'].includes((groceryWeightModal.unit || '').toLowerCase().trim())
            ? String(groceryWeightModal.name || '').match(/(\d+(?:\.\d+)?)\s*kg\b/i)
            : null;
          const explicitPackKg = packKgMatch && parseFloat(packKgMatch[1]) > 1 ? parseFloat(packKgMatch[1]) : 1;
          const targetRate = explicitPackKg > 1 ? Math.round((rawRate / explicitPackKg) * 100) / 100 : rawRate;
          const relatedDaals = isScaleItem ? (products || []).filter(
            (p) =>
              p &&
              p.id !== groceryWeightModal.id &&
              p.is_active !== false &&
              isGroceryScaleProduct(p) &&
              ((groceryWeightModal.category && p.category === groceryWeightModal.category) ||
                `${p.name || ''} ${p.name_ur || ''}`.toLowerCase().includes('daal') ||
                `${p.name || ''} ${p.name_ur || ''}`.toLowerCase().includes('دال') ||
                `${p.name || ''} ${p.name_ur || ''}`.toLowerCase().includes('chana') ||
                `${p.name || ''} ${p.name_ur || ''}`.toLowerCase().includes('چنا'))
          ) : [];

          let resolvedKg = 1;
          let weightLabel = lang === 'ur' ? '1 کلو' : lang === 'ur-roman' ? '1 kilo' : '1 kg';

          if (!isScaleItem) {
            resolvedKg = 1;
            weightLabel = selectedSubVariant?.variant_name || groceryWeightModal.unit || '1 pcs';
          } else if (weightPreset === '1kg') {
            resolvedKg = 1;
            weightLabel = lang === 'ur' ? '1 کلو' : lang === 'ur-roman' ? '1 kilo' : '1 kg';
          } else if (weightPreset === '500g') {
            resolvedKg = 0.5;
            weightLabel = lang === 'ur' ? '500 گرام (آدھا کلو)' : lang === 'ur-roman' ? '500 gram (aadha kilo)' : '500g (Half kg)';
          } else if (weightPreset === '250g') {
            resolvedKg = 0.25;
            weightLabel = lang === 'ur' ? '250 گرام (ایک پاؤ)' : lang === 'ur-roman' ? '250 gram (ek pao)' : '250g (Paw)';
          } else if (weightPreset === '125g') {
            resolvedKg = 0.125;
            weightLabel = lang === 'ur' ? '125 گرام (آدھا پاؤ)' : lang === 'ur-roman' ? '125 gram (aadha pao)' : '125g (Aadha Paw)';
          } else if (weightPreset === '2kg') {
            resolvedKg = 2;
            weightLabel = lang === 'ur' ? '2 کلو' : lang === 'ur-roman' ? '2 kilo' : '2 kg';
          } else if (weightPreset === '5kg') {
            resolvedKg = 5;
            weightLabel = lang === 'ur' ? '5 کلو بیگ' : lang === 'ur-roman' ? '5 kilo bag' : '5 kg Bag';
          } else if (weightPreset === '10kg') {
            resolvedKg = 10;
            weightLabel = lang === 'ur' ? '10 کلو بوری' : lang === 'ur-roman' ? '10 kilo bori' : '10 kg Bag';
          } else if (weightPreset === '20kg') {
            resolvedKg = 20;
            weightLabel = lang === 'ur' ? '20 کلو بوری' : lang === 'ur-roman' ? '20 kilo bori' : '20 kg Bag';
          } else if (weightPreset === 'custom') {
            if (customKg && Number(customKg) > 0) {
              resolvedKg = Math.round(Number(customKg) * 1000) / 1000;
              weightLabel = `${resolvedKg} kg (${Math.round(resolvedKg * 1000)}g)`;
            } else if (customGrams && Number(customGrams) > 0) {
              resolvedKg = Math.round((Number(customGrams) / 1000) * 1000) / 1000;
              weightLabel = `${customGrams}g (${resolvedKg} kg)`;
            } else if (customRs && Number(customRs) > 0) {
              const r = targetRate || 1;
              resolvedKg = Math.round((Number(customRs) / r) * 1000) / 1000;
              weightLabel = `Rs ${customRs} (${Math.round(resolvedKg * 1000)}g)`;
            }
          }

          const lineTotal = Math.round(resolvedKg * targetRate * 100) / 100;
          const currentStock = sellableStock(groceryWeightModal, selectedSubVariant);
          const cartCommitted = cartVariantQty(cart, groceryWeightModal.id, selectedSubVariant?.id || null);
          const overStock = isScaleItem ? (cartCommitted + resolvedKg > currentStock) : (cartCommitted + 1 > currentStock);

          return (
            <div className="space-y-4">
              {/* Variant / Daal Types Switcher */}
              {(relatedDaals.length > 0 || (groceryWeightModal.variants || []).length > 0) && (
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/20 space-y-2">
                  <div className="text-xs font-bold text-amber-900 dark:text-amber-200 flex items-center justify-between">
                    <span>
                      {isScaleItem
                        ? (groceryWeightModal.name?.toLowerCase().includes('daal') || groceryWeightModal.name?.toLowerCase().includes('grain') ? (lang === 'ur' ? 'دالیں و اجناس کی اقسام (Types of Daal / Grains):' : lang === 'ur-roman' ? 'Daal / Ajnaas ki qism chunein:' : 'Select Daal / Grain Type:') : (lang === 'ur' ? 'متعلقہ اقسام و ویریئنٹس:' : lang === 'ur-roman' ? 'Mutaliqa qismein aur variants:' : 'Related Variants / Items:'))
                        : (lang === 'ur' ? 'سائز، رنگ یا شیڈ منتخب کریں (Size / Color / Shade):' : lang === 'ur-roman' ? 'Size, rang ya shade chunein:' : 'Select Size / Color / Shade:')}
                    </span>
                    <span className="text-[11px] text-muted font-normal">
                      {lang === 'ur' ? 'انوینٹری میں موجود تمام اقسام' : lang === 'ur-roman' ? 'Stock me mojood tamam qismein' : 'All available types in inventory'}
                    </span>
                  </div>

                  {/* If item has internal variants */}
                  {(groceryWeightModal.variants || []).length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pb-1">
                      {groceryWeightModal.variants.map((v) => {
                        const isSel = selectedSubVariant?.id === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => setSelectedSubVariant(v)}
                            className={cx(
                              'px-3 py-2.5 min-h-[44px] rounded-xl border text-xs font-bold transition cursor-pointer',
                              isSel
                                ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-md font-black'
                                : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:bg-amber-50 dark:hover:bg-slate-700'
                            )}
                          >
                            <span>{v.variant_name}</span>
                            <span className="ms-1.5 font-mono opacity-80 font-normal">({fmtRs(v.price)})</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Sister Daal products in inventory */}
                  {relatedDaals.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1 border-t border-amber-500/20">
                      <button
                        type="button"
                        className="px-3 py-2.5 min-h-[44px] rounded-lg border text-xs font-bold bg-amber-600 text-white border-amber-500 shadow-xs"
                      >
                        ✓ {groceryWeightModal.name}
                      </button>
                      {relatedDaals.map((rd) => (
                        <button
                          key={rd.id}
                          type="button"
                          onClick={() => {
                            setGroceryWeightModal(rd);
                            setSelectedSubVariant(rd.variants?.[0] || null);
                          }}
                          className="px-3 py-2.5 min-h-[44px] rounded-lg border border-line dark:border-white/15 hover:border-amber-500 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-bold transition cursor-pointer"
                        >
                          <span>{getProductEmoji(rd)}</span>
                          <span className="ms-1">{rd.name}</span>
                          <span className="ms-1 font-mono text-[10px] text-muted">({fmtRs(rd.sale_rate)})</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Weight Presets Grid (Only for scale / weight items — never for Garments, Cosmetics, Electronics) */}
              {isScaleItem && (
              <>
              <div className="space-y-2">
                <div className="text-xs font-bold text-muted uppercase tracking-wider">
                  {lang === 'ur' ? 'وزن و پیکنگ منتخب کریں (Weight & Packaging):' : lang === 'ur-roman' ? 'Wazan aur packing chunein:' : 'Select Weight / Package Size:'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
                  {[
                    { id: '1kg', labelEn: '1 kg', labelUr: '1 کلو', labelRoman: '1 kilo', factor: 1, icon: '⚖️' },
                    { id: '500g', labelEn: '500g (Half)', labelUr: 'آدھا کلو (500g)', labelRoman: 'Aadha kilo (500g)', factor: 0.5, icon: '🥣' },
                    { id: '250g', labelEn: '250g (Paw)', labelUr: 'ایک پاؤ (250g)', labelRoman: 'Ek pao (250g)', factor: 0.25, icon: '🥄' },
                    { id: '125g', labelEn: '125g (Aadha Paw)', labelUr: 'آدھا پاؤ (125g)', labelRoman: 'Aadha pao (125g)', factor: 0.125, icon: '✨' },
                    { id: '2kg', labelEn: '2 kg', labelUr: '2 کلو', labelRoman: '2 kilo', factor: 2, icon: '🛍️' },
                    { id: '5kg', labelEn: '5 kg Bag', labelUr: '5 کلو بیگ', labelRoman: '5 kilo bag', factor: 5, icon: '🎒' },
                    { id: '10kg', labelEn: '10 kg Bag', labelUr: '10 کلو بوری', labelRoman: '10 kilo bori', factor: 10, icon: '🌾' },
                    { id: '20kg', labelEn: '20 kg Bag', labelUr: '20 کلو بوری', labelRoman: '20 kilo bori', factor: 20, icon: '🌾' },
                  ].map((preset) => {
                    const isSelected = weightPreset === preset.id;
                    const presetPrice = Math.round(preset.factor * targetRate * 100) / 100;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => {
                          setWeightPreset(preset.id);
                          setCustomGrams('');
                          setCustomKg('');
                          setCustomRs('');
                        }}
                        className={cx(
                          'p-3 rounded-2xl border text-center transition flex flex-col justify-between items-center gap-1 cursor-pointer',
                          isSelected
                            ? 'bg-emerald-600 text-white border-emerald-500 shadow-md ring-2 ring-emerald-500/30'
                            : 'bg-surface dark:bg-[#151b22] border-line dark:border-white/10 hover:border-emerald-500 hover:scale-[1.02]'
                        )}
                      >
                        <span className="text-xl">{preset.icon}</span>
                        <div className={cx('font-black text-xs leading-tight', fontCls)}>
                          {lang === 'ur' ? preset.labelUr : lang === 'ur-roman' ? (preset.labelRoman || preset.labelEn) : preset.labelEn}
                        </div>
                        <div className={cx('font-mono font-bold text-xs mt-1', isSelected ? 'text-white' : 'text-accent-dark dark:text-accent-strong')}>
                          {fmtRs(presetPrice)}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Digital Scale Loose Entry */}
              <div className="p-3.5 rounded-2xl bg-gray-50 dark:bg-white/5 border border-line dark:border-white/10 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                    <span>📟</span>
                    <span>{lang === 'ur' ? 'ڈجیٹل اسکیل / کھلا وزن (Loose / Scale Entry):' : lang === 'ur-roman' ? 'Digital scale / khula wazan entry:' : 'Digital Scale / Custom Loose Entry:'}</span>
                  </span>
                  <span className="text-[11px] text-muted">
                    {lang === 'ur' ? 'گرامز، کلو یا روپوں کی رقم درج کریں' : lang === 'ur-roman' ? 'Gram, kilo ya rupay ki raqam likhein' : 'Enter in Grams, Kg or Rupees Amount'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <Field label={lang === 'ur' ? 'گرامز (Grams):' : lang === 'ur-roman' ? 'Gram (masalan 750g):' : 'Grams (e.g. 750g):'}>
                    <Input
                      type="number"
                      min="1"
                      step="1"
                      value={customGrams}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomGrams(val);
                        setWeightPreset('custom');
                        if (val && Number(val) > 0) {
                          const kg = Number(val) / 1000;
                          setCustomKg(String(kg));
                          setCustomRs(String(Math.round(kg * targetRate)));
                        } else {
                          setCustomKg('');
                          setCustomRs('');
                        }
                      }}
                      placeholder="e.g. 750"
                      className="font-mono text-center font-bold"
                    />
                  </Field>

                  <Field label={lang === 'ur' ? 'کلو (Kilograms):' : lang === 'ur-roman' ? 'Kilo (masalan 1.25 kg):' : 'Kilograms (e.g. 1.25 kg):'}>
                    <Input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={customKg}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomKg(val);
                        setWeightPreset('custom');
                        if (val && Number(val) > 0) {
                          const kg = Number(val);
                          setCustomGrams(String(Math.round(kg * 1000)));
                          setCustomRs(String(Math.round(kg * targetRate)));
                        } else {
                          setCustomGrams('');
                          setCustomRs('');
                        }
                      }}
                      placeholder="e.g. 1.25"
                      className="font-mono text-center font-bold"
                    />
                  </Field>

                  <Field label={lang === 'ur' ? 'رقم روپئے (Rupees Amount):' : lang === 'ur-roman' ? 'Raqam Rupay (masalan Rs 150):' : 'Rupees (e.g. Rs 150):'}>
                    <Input
                      type="number"
                      min="1"
                      value={customRs}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomRs(val);
                        setWeightPreset('custom');
                        if (val && Number(val) > 0 && targetRate > 0) {
                          const kg = Math.round((Number(val) / targetRate) * 1000) / 1000;
                          setCustomKg(String(kg));
                          setCustomGrams(String(Math.round(kg * 1000)));
                        } else {
                          setCustomKg('');
                          setCustomGrams('');
                        }
                      }}
                      placeholder="e.g. 200"
                      className="font-mono text-center font-bold text-emerald-500"
                    />
                  </Field>
                </div>
              </div>
              </>
              )}

              {/* Real-time Financial Breakdown & Add Button */}
              <div className="sticky bottom-0 z-10 p-4 rounded-2xl bg-emerald-50 dark:bg-slate-900 border border-emerald-500/40 flex flex-wrap items-center justify-between gap-4 shadow-lg">
                <div>
                  <div className="text-xs text-slate-400">
                    {isScaleItem ? 'Selected Product & Weight:' : 'Selected Product & Variant:'}
                  </div>
                  <div className="font-extrabold text-base text-slate-900 dark:text-white flex items-center gap-2 mt-0.5">
                    <span>{groceryWeightModal.name}</span>
                    <span className="px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 font-mono text-xs">
                      [{weightLabel}]
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-3">
                    <span>Rate: <strong className="font-mono text-slate-900 dark:text-white">{fmtRs(targetRate)}/{explicitPackKg > 1 ? 'kg' : (groceryWeightModal.unit || 'pcs')}</strong>{explicitPackKg > 1 ? <em className="text-[10px] text-amber-700 dark:text-amber-300 ms-1">({explicitPackKg}kg pack {fmtRs(rawRate)})</em> : null}</span>
                    {isScaleItem && (
                      <>
                        <span>•</span>
                        <span>Weight Qty: <strong className="font-mono text-emerald-700 dark:text-emerald-400">{resolvedKg} kg</strong></span>
                      </>
                    )}
                    <span>•</span>
                    <span>Stock: <strong className="font-mono text-slate-900 dark:text-white">{currentStock}</strong></span>
                  </div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="text-end">
                    <span className="text-[10px] text-slate-400 uppercase font-bold block">Total Amount</span>
                    <span className="font-mono font-black text-2xl text-emerald-400 leading-none">
                      {fmtRs(lineTotal)}
                    </span>
                  </div>

                  <Button
                    className="!min-h-[50px] !px-6 !text-base bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black shadow-lg shadow-emerald-500/30 cursor-pointer"
                    onClick={() => {
                      if (!isScaleItem) {
                        addToCart(groceryWeightModal, selectedSubVariant);
                      } else {
                        addGroceryToCart(
                          groceryWeightModal,
                          selectedSubVariant,
                          resolvedKg,
                          `${selectedSubVariant?.variant_name ? `${selectedSubVariant.variant_name} ` : ''}[${weightLabel}]`,
                          targetRate
                        );
                      }
                      setGroceryWeightModal(null);
                      setSelectedSubVariant(null);
                      setCustomGrams('');
                      setCustomKg('');
                      setCustomRs('');
                    }}
                    disabled={currentStock <= 0 || resolvedKg <= 0 || overStock}
                  >
                    <IconCheck className="w-5 h-5" />
                    <span>{lang === 'ur' ? 'کارٹ میں شامل کریں' : lang === 'ur-roman' ? 'Cart me dalein' : 'Add to Cart'}</span>
                  </Button>
                </div>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* ===== POS CATEGORY MANAGEMENT MODAL ===== */}
      <Modal
        open={catModalOpen}
        onClose={() => {
          setCatModalOpen(false);
          setCatEditing(null);
        }}
        title={lang === 'ur' ? 'پی او ایس زمرہ جات مینجمنٹ (Category Manager)' : lang === 'ur-roman' ? 'POS Categories ki Tarteeb' : 'POS Category Management'}
        wide
      >
        <div className="space-y-5">
          <form onSubmit={saveCategory} className="p-4 rounded-2xl bg-gray-50 dark:bg-white/5 border border-line dark:border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-muted uppercase tracking-wider">
                {catEditing
                  ? (lang === 'ur' ? 'زمرہ میں تبدیلی (Edit Category):' : lang === 'ur-roman' ? 'Category badlein:' : 'Edit Category:')
                  : (lang === 'ur' ? 'نیا زمرہ بنائیں (Add New Category):' : lang === 'ur-roman' ? 'Nayi category banayein:' : 'Add New Category:')}
              </span>
              {catEditing && (
                <button
                  type="button"
                  onClick={() => {
                    setCatEditing(null);
                    setCatName('');
                    setCatNameUr('');
                    setCatIcon('📦');
                    setCatSort('0');
                  }}
                  className="text-xs text-danger font-bold hover:underline cursor-pointer"
                >
                  ✕ Cancel Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label={lang === 'ur' ? 'زمرہ کا نام (English):' : lang === 'ur-roman' ? 'Category ka naam (English):' : 'Category Name (English):'}>
                <Input
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="e.g. Pulses & Daal"
                  autoFocus
                />
              </Field>

              <Field label={lang === 'ur' ? 'زمرہ کا نام (اردو):' : lang === 'ur-roman' ? 'Category ka naam (Urdu):' : 'Category Name (Urdu):'}>
                <Input
                  value={catNameUr}
                  onChange={(e) => setCatNameUr(e.target.value)}
                  placeholder="مثال: دالیں و اناج"
                  className="font-urdu"
                />
              </Field>

              <Field label={lang === 'ur' ? 'ترتیب نمبر (Sort):' : lang === 'ur-roman' ? 'Tarteeb number (Sort):' : 'Sort Order:'}>
                <Input
                  type="number"
                  value={catSort}
                  onChange={(e) => setCatSort(e.target.value)}
                  placeholder="0"
                  className="font-mono"
                />
              </Field>
            </div>

            {/* Icon Picker with Emojis */}
            <div>
              <label className="text-xs text-muted block mb-1">
                {lang === 'ur' ? 'آئیکن منتخب کریں (Icon / Emoji):' : lang === 'ur-roman' ? 'Icon chunein (Emoji):' : 'Select Icon Preset:'}
              </label>
              <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto p-1 bg-white dark:bg-card rounded-xl border border-line dark:border-white/10">
                {['🥫', '🌾', '🍚', '🧂', '🫖', '🥛', '🧃', '🍪', '🧼', '🧴', '🌸', '💄', '👗', '🔧', '💊', '📦', '🥩', '🍗', '🍎', '🥦', '🍞', '🍫'].map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setCatIcon(em)}
                    className={cx(
                      'w-8 h-8 rounded-lg text-lg flex items-center justify-center transition cursor-pointer',
                      catIcon === em
                        ? 'bg-emerald-500/20 border-2 border-emerald-500 scale-110 shadow-xs'
                        : 'hover:bg-gray-100 dark:hover:bg-white/10 border border-transparent'
                    )}
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <Button type="submit" disabled={catSaving || !catName.trim()}>
                {catSaving ? '…' : (catEditing ? (lang === 'ur' ? 'تبدیلی محفوظ کریں' : lang === 'ur-roman' ? 'Tabdeeli save karein' : 'Update Category') : (lang === 'ur' ? '+ زمرہ شامل کریں' : lang === 'ur-roman' ? '+ Category add karein' : '+ Add Category'))}
              </Button>
            </div>
          </form>

          {/* List of current categories */}
          <div>
            <div className="text-xs font-bold text-muted uppercase tracking-wider mb-2">
              {lang === 'ur' ? 'موجودہ زمرہ جات کی فہرست (All Active Categories):' : lang === 'ur-roman' ? 'Mojooda categories ki list:' : 'Existing Categories in POS:'}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[45vh] overflow-y-auto p-1">
              {suiteCategories.map((c) => (
                <div
                  key={c.name}
                  className="p-3 rounded-xl border border-line dark:border-white/10 bg-surface dark:bg-card flex items-center justify-between gap-2 shadow-xs"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-2xl shrink-0">{c.icon || '📦'}</span>
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#111418] dark:text-gray-100 truncate">{c.name}</div>
                      {c.name_ur && <div className="font-urdu text-xs text-muted truncate">{c.name_ur}</div>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => editCategory(c)}
                      className="px-2 py-1 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-300 hover:bg-gray-100 dark:hover:bg-white/10 transition cursor-pointer"
                      title="Edit"
                    >
                      ✏️
                    </button>
                    {(c.id || c.name) && (
                      <button
                        type="button"
                        onClick={() => setCatToDelete(c)}
                        className="px-2 py-1 rounded-lg text-xs font-bold text-danger hover:bg-red-50 dark:hover:bg-red-500/10 transition cursor-pointer"
                        title="Delete"
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Modal>

      {/* ===== QUICK ADD CUSTOMER MODAL IN POS ===== */}
      <Modal
        open={newCustomerModal}
        onClose={() => setNewCustomerModal(false)}
        title={lang === 'ur' ? 'نیا گاہک کھاتہ شامل کریں (Quick Add Customer)' : lang === 'ur-roman' ? 'Naya Gahak Khata add karein' : 'Quick Add Customer Khata'}
      >
        <form onSubmit={saveQuickCustomer} className="space-y-3">
          <Field label={lang === 'ur' ? 'گاہک کا نام (Customer Name):' : lang === 'ur-roman' ? 'Gahak ka naam:' : 'Full Name:'}>
            <Input
              value={newCustForm.name}
              onChange={(e) => setNewCustForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Ali Traders / احمد خان"
              autoFocus
            />
          </Field>

          <Field label={lang === 'ur' ? 'موبائل نمبر (Phone Number):' : lang === 'ur-roman' ? 'Mobile number / WhatsApp:' : 'Phone / WhatsApp:'}>
            <Input
              value={newCustForm.phone}
              onChange={(e) => setNewCustForm((f) => ({ ...f, phone: e.target.value }))}
              placeholder="03001234567"
              className="font-mono"
            />
          </Field>

          <Field label={lang === 'ur' ? 'دکان یا گھر کا پتہ (Address):' : lang === 'ur-roman' ? 'Dukaan ya ghar ka pata:' : 'Address / Area:'}>
            <Input
              value={newCustForm.address}
              onChange={(e) => setNewCustForm((f) => ({ ...f, address: e.target.value }))}
              placeholder="e.g. Main Bazar, Shop # 12"
            />
          </Field>

          <Field label={lang === 'ur' ? 'ادھار کی حد (Credit Limit):' : lang === 'ur-roman' ? 'Udhar ki hadd (Rs):' : 'Credit Limit (Rs):'}>
            <Input
              type="number"
              value={newCustForm.credit_limit}
              onChange={(e) => setNewCustForm((f) => ({ ...f, credit_limit: e.target.value }))}
              placeholder="50000"
              className="font-mono"
            />
          </Field>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setNewCustomerModal(false)} disabled={savingCust}>
              {t('common.cancel')}
            </Button>
            <Button type="submit" disabled={savingCust || !newCustForm.name.trim()}>
              {savingCust ? '…' : (lang === 'ur' ? 'محفوظ کریں اور منتخب کریں' : lang === 'ur-roman' ? 'Save karke chunein' : 'Save & Select')}
            </Button>
          </div>
        </form>
      </Modal>

      <InlineAddModal
        open={newWarehouseModal}
        onClose={() => setNewWarehouseModal(false)}
        title={addNewLabel(lang, 'Godown', 'Godown', 'گودام')}
        lang={lang}
        fields={[{ key: 'name', label: lang === 'ur' ? 'گودام کا نام' : lang === 'ur-roman' ? 'Godown ka naam' : 'Godown name', required: true, placeholder: 'e.g. Main Godown / Store Room' }]}
        onSave={async (v) => api('/api/warehouses', { method: 'POST', body: { name: v.name.trim() } })}
        onCreated={(w) => {
          if (w?.id) {
            setWarehouses((prev) => (prev.some((x) => x.id === w.id) ? prev : [...prev, w]));
            setWarehouseId(w.id);
          }
          toast.success(lang === 'ur-roman' ? 'Godown add ho gaya' : 'Godown added');
        }}
      />

      {/* ===== DELETE CATEGORY CONFIRM MODAL ===== */}
      <ConfirmModal
        open={!!catToDelete}
        title={lang === 'ur' ? 'زمرہ حذف کریں' : lang === 'ur-roman' ? 'Category delete karein' : 'Delete Category'}
        message={lang === 'ur' ? `کیا آپ واقعی زمرہ "${catToDelete?.name}" کو حذف کرنا چاہتے ہیں؟` : lang === 'ur-roman' ? `Kya aap waqai category "${catToDelete?.name}" delete karna chahte hain?` : `Are you sure you want to delete category "${catToDelete?.name}"?`}
        confirmLabel={t('common.delete')}
        danger
        onClose={() => setCatToDelete(null)}
        onConfirm={() => deleteCategory(catToDelete)}
      />
    </div>
  );
}
