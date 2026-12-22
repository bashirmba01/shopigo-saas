import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { api, productsApi, uploadsApi, importApi, assetUrl, fmtRs, fmtDate } from '../api';
import { useLang } from '../lang';
import { useToast } from '../toast';
import {
  Button, Input, Field, Select, Modal, ConfirmModal, Skeleton, TableSkeleton,
  EmptyState, Badge, StockDot, ProductImage, ImageUpload, cx,
} from '../components/ui';
import { useWindowedList } from '../utils/windowing';
import { ImportModal } from '../components/ImportModal';
import { IconPlus, IconSearch, IconBox, IconTrash, IconImage } from '../components/icons';
import { getProductPack, getCategoryPack, packMatches, normalizeShopigoPack } from '../utils/packFilter';
import {
  composeVariantName, variantSizeColor, variantStockTotal, effectiveStock,
  effectiveStockStatus, variantPriceRange, normalizeVariantInput,
  findDuplicateVariantNames, buildSizeColorVariants,
} from '../utils/variants';
import { code128Svg } from '../utils/code128';
import { InlineAddModal, ADD_NEW_VALUE, addNewLabel } from '../components/InlineAdd';

const EMPTY_FORM = {
  name: '', name_ur: '', sku: '', barcode: '', category: '',
  unit: 'pcs', secondary_unit: '', unit_conversion: '12',
  purchase_rate: '', sale_rate: '', wholesale_rate: '', distributor_rate: '', wholesale_min_qty: '6', mrp: '',
  stock_qty: '', min_stock: '5', image_url: '',
  generic_name: '', batch_no: '', expiry_date: '', rack_location: '',
  pack: 'all',
  commodity_type: 'flour', default_bag_kg: '20',
  brand: '', shade: '', volume: '',
  track_serial: false, warranty_months: '12',
};

function VariantsEditor({ variants, setVariants, t, pack, lang }) {
  const update = (i, patch) =>
    setVariants((vs) => vs.map((v, j) => (j === i ? { ...v, ...patch } : v)));

  const addPreset = (names) => {
    const newItems = names.map((n) => ({ variant_name: n, size: '', color: '', price: '', wholesale_price: '', stock_qty: '0' }));
    setVariants((vs) => [...vs, ...newItems]);
  };
  const addSizePreset = (sizes) => {
    const newItems = sizes.map((s) => ({ variant_name: '', size: s, color: '', price: '', wholesale_price: '', stock_qty: '0' }));
    setVariants((vs) => [...vs, ...newItems]);
  };
  const addColorPreset = (colors) => {
    const newItems = colors.map((c) => ({ variant_name: '', size: '', color: c, price: '', wholesale_price: '', stock_qty: '0' }));
    setVariants((vs) => [...vs, ...newItems]);
  };
  const addMatrixPreset = () => {
    setVariants((vs) => [...vs, ...buildSizeColorVariants(['S', 'M', 'L', 'XL'], ['Black', 'White', 'Navy Blue', 'Grey'], vs)]);
  };
  const dupNames = findDuplicateVariantNames(variants);
  const totalStock = variantStockTotal(variants);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">{t('prod.variants')}</span>
        <div className="flex items-center gap-1.5 flex-wrap">
          {['garments', 'all'].includes(pack) && (
            <>
              <button
                type="button"
                onClick={() => addSizePreset(['S', 'M', 'L', 'XL', '2XL'])}
                className="text-[11px] px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold hover:bg-blue-100"
              >
                + Sizes (S-2XL)
              </button>
              <button
                type="button"
                onClick={() => addSizePreset(['30', '32', '34', '36', '38'])}
                className="text-[11px] px-2 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 font-bold hover:bg-indigo-100"
              >
                + Sizes (30-38)
              </button>
              <button
                type="button"
                onClick={() => addSizePreset(['38', '39', '40', '41', '42', '43', '44', '45'])}
                className="text-[11px] px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 font-bold hover:bg-amber-100"
              >
                + Footwear (38-45)
              </button>
              <button
                type="button"
                onClick={() => addColorPreset(['Black', 'White', 'Navy Blue', 'Maroon', 'Grey'])}
                className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-200"
              >
                + Colors
              </button>
              <button
                type="button"
                onClick={addMatrixPreset}
                className="text-[11px] px-2 py-0.5 rounded bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 font-bold hover:bg-violet-100"
              >
                + Sizes × Colors
              </button>
            </>
          )}
          {['cosmetics', 'all'].includes(pack) && (
            <button
              type="button"
              onClick={() => addPreset(['01 Porcelain', '02 Warm Ivory', '03 Sand Beige', '04 Golden Caramel'])}
              className="text-[11px] px-2 py-0.5 rounded bg-pink-50 dark:bg-pink-950/50 text-pink-700 dark:text-pink-300 font-bold hover:bg-pink-100"
            >
              + Beauty Shades
            </button>
          )}
          {['grocery', 'chakki', 'all'].includes(pack) && (
            <>
              <button
                type="button"
                onClick={() => addPreset(['Daal Chana (دال چنا)', 'Daal Moong (دال مونگ)', 'Daal Masoor (دال مسور)', 'Daal Maash (دال ماش)', 'Daal Arhar (دال ارہر)', 'Kala Chana (کالا چنا)', 'White Chana (سفید چنا)'])}
                className="text-[11px] px-2 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 font-bold hover:bg-amber-100"
              >
                + Daal Types (دالیں)
              </button>
              <button
                type="button"
                onClick={() => addPreset(['1 kg (ایک کلو)', '500g (آدھا کلو)', '250g (پاؤ)', '125g (آدھا پاؤ)', '5 kg Bag (5 کلو)', '10 kg Bag (10 کلو)'])}
                className="text-[11px] px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold hover:bg-emerald-100"
              >
                + Packaging / Weights
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setVariants((vs) => [...vs, { variant_name: '', size: '', color: '', price: '', wholesale_price: '', stock_qty: '' }])}
            className="text-xs font-bold text-accent-strong hover:underline"
          >
            + {t('prod.addVariant')}
          </button>
        </div>
      </div>
      {variants.map((v, i) => (
        <div key={i} className="rounded-xl border border-line dark:border-white/10 p-2.5 space-y-2">
          <div className="grid grid-cols-[1fr_36px] gap-2 items-center">
            <Input
              value={v.variant_name}
              onChange={(e) => update(i, { variant_name: e.target.value })}
              placeholder={composeVariantName(v) || t('prod.variantName')}
            />
            <button
              type="button"
              onClick={() => setVariants((vs) => vs.filter((_, j) => j !== i))}
              aria-label="Remove variant"
              className="w-9 h-9 grid place-items-center rounded-[8px] text-muted hover:text-danger hover:bg-red-50 dark:hover:bg-red-500/10"
            >
              <IconTrash className="w-4 h-4" />
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <Input
              value={v.size || ''}
              onChange={(e) => update(i, { size: e.target.value })}
              placeholder={lang === 'ur' ? 'سائز (M / 42 / 1kg)' : 'Size (M / 42 / 1kg)'}
            />
            <Input
              value={v.color || ''}
              onChange={(e) => update(i, { color: e.target.value })}
              placeholder={lang === 'ur' ? 'رنگ (Black)' : 'Color (Black)'}
            />
            <Input
              type="number" min="0" value={v.price}
              onChange={(e) => update(i, { price: e.target.value })}
              placeholder={t('prod.price')} className="font-mono"
            />
            <Input
              type="number" min="0" value={v.wholesale_price ?? ''}
              onChange={(e) => update(i, { wholesale_price: e.target.value })}
              placeholder={lang === 'ur' ? 'ہول سیل' : 'Wholesale'} className="font-mono"
            />
            <Input
              type="number" min="0" value={v.stock_qty}
              onChange={(e) => update(i, { stock_qty: e.target.value })}
              placeholder={t('prod.stock')} className="font-mono"
            />
          </div>
        </div>
      ))}
      {variants.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-muted">
            {lang === 'ur' ? 'کل ویرینٹ اسٹاک:' : 'Total variant stock:'}{' '}
            <span className="font-mono text-foreground">{totalStock}</span>
            {' '}({lang === 'ur' ? 'پروڈکٹ اسٹاک یہی مجموعہ ہوگا' : 'product stock will be this sum'})
          </span>
          {dupNames.length > 0 && (
            <span className="font-bold text-danger">
              ⚠️ {lang === 'ur' ? 'دہرائے گئے ویرینٹ:' : 'Duplicate variants:'} {dupNames.join(', ')}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export default function Products() {
  const { t, lang } = useLang();
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [category, setCategory] = useState('');
  const [stockFilter, setStockFilter] = useState('all');
  const [pack, setPack] = useState(() => normalizeShopigoPack(localStorage.getItem('shopigo_active_pack') || 'grocery'));
  const { search: routerSearch } = useLocation();
  const isBarcodeAction = useMemo(() => new URLSearchParams(routerSearch || '').get('action') === 'barcodes', [routerSearch]);
  const [storeScope, setStoreScope] = useState('current');

  // Category Manager State
  const [catList, setCatList] = useState([]);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [catEditing, setCatEditing] = useState(null);
  const [catName, setCatName] = useState('');
  const [catNameUr, setCatNameUr] = useState('');
  const [catIcon, setCatIcon] = useState('📦');
  const [catPack, setCatPack] = useState('all');
  const [catSort, setCatSort] = useState('0');
  const [catSaving, setCatSaving] = useState(false);
  const [catToDelete, setCatToDelete] = useState(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [priceHistory, setPriceHistory] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [variants, setVariants] = useState([]);
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  // All-in-One ERP Tabs: 'catalog' | 'godowns' | 'serials'
  const [prodTab, setProdTab] = useState('catalog');
  const [warehouses, setWarehouses] = useState([]);
  const [transfers, setTransfers] = useState([]);
  const [trfForm, setTrfForm] = useState({ product_id: '', from_warehouse: 'wh_godown', to_warehouse: 'wh_shop', qty: '1', note: '' });
  const [trfBusy, setTrfBusy] = useState(false);
  const [serials, setSerials] = useState([]);
  const [serialSearch, setSerialSearch] = useState('');
  const [serialForm, setSerialForm] = useState({ product_id: '', serial_no: '', warehouse_id: 'wh_shop', warranty_months: '12' });
  const [inlineAdd, setInlineAdd] = useState(null);
  const [serialBusy, setSerialBusy] = useState(false);

  const loadLogistics = async () => {
    try {
      const [whs, trfs, sers] = await Promise.all([
        api('/api/warehouses').catch(() => []),
        api('/api/stock-transfers').catch(() => []),
        api('/api/serials').catch(() => []),
      ]);
      setWarehouses(Array.isArray(whs) ? whs : []);
      setTransfers(Array.isArray(trfs) ? trfs : []);
      setSerials(Array.isArray(sers) ? sers : []);
    } catch {}
  };

  useEffect(() => {
    if (prodTab === 'godowns' || prodTab === 'serials') loadLogistics();
  }, [prodTab]);

  const fontCls = lang === 'ur' ? 'font-urdu' : '';

  const loadCategories = async () => {
    try {
      const res = await api('/api/categories');
      if (Array.isArray(res)) setCatList(res);
    } catch {}
  };

  useEffect(() => {
    let alive = true;
    api('/api/settings')
      .then((s) => {
        if (alive && s?.business_pack) {
          const stored = localStorage.getItem('shopigo_active_pack');
          if (!stored) setPack(normalizeShopigoPack(s.business_pack));
        }
      })
      .catch(() => {});
    loadCategories();

    const handlePackChange = (e) => {
      const np = typeof e?.detail === 'string'
        ? e.detail
        : (e?.detail?.pack || localStorage.getItem('shopigo_active_pack'));
      if (np) {
        setPack(normalizeShopigoPack(np));
        setCategory('');
      }
    };
    window.addEventListener('shopigo_pack_changed', handlePackChange);
    return () => {
      alive = false;
      window.removeEventListener('shopigo_pack_changed', handlePackChange);
    };
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(search.trim()), 300);
    return () => window.clearTimeout(id);
  }, [search]);

  const load = async () => {
    setLoading(true);
    try {
      const res = await productsApi.list({ q: debounced, category });
      setProducts(Array.isArray(res) ? res : res?.data || []);
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, [debounced, category]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const handleProductsUpdated = () => {
      load();
      loadCategories();
    };
    window.addEventListener('shopigo_products_updated', handleProductsUpdated);
    return () => window.removeEventListener('shopigo_products_updated', handleProductsUpdated);
  }, [debounced, category]); // eslint-disable-line react-hooks/exhaustive-deps

  const suiteCategories = useMemo(() => {
    const out = [];
    const seen = new Set();
    catList.forEach((c) => {
      if (!c?.name) return;
      const cp = getCategoryPack(c);
      if (storeScope === 'current' && !packMatches(cp, pack)) return;
      const key = String(c.name).trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(c);
      }
    });
    return out.sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0));
  }, [catList, storeScope, pack]);

  const categories = useMemo(() => {
    const set = new Set();
    suiteCategories.forEach((c) => c.name && set.add(c.name));
    products.forEach((p) => {
      if (!p?.category || p.is_active === false) return;
      const rp = getProductPack(p);
      if (storeScope === 'current' && !packMatches(rp, pack)) return;
      set.add(p.category);
    });
    return [...set].sort();
  }, [suiteCategories, products, storeScope, pack]);

  const visible = useMemo(() => {
    const needle = (debounced || search).trim().toLowerCase();
    return products.filter((p) => {
      if (p.is_active === false) return false;
      const rp = getProductPack(p);
      if (rp === 'hotel' || rp === 'pharmacy' || rp === 'campus' || rp === 'restaurant') return false;
      if (storeScope === 'current' && !packMatches(rp, pack)) return false;
      if (category && p.category !== category) return false;
      if (needle && ![
        p.name, p.name_ur, p.sku, p.barcode, p.category, p.brand,
        ...(p.variants || []).flatMap((v) => [v.variant_name, v.size, v.color, v.barcode]),
      ].filter(Boolean).some((v) => String(v).toLowerCase().includes(needle))) {
        return false;
      }
      if (stockFilter === 'low') return effectiveStockStatus(p) === 'low';
      if (stockFilter === 'out') return effectiveStockStatus(p) === 'out';
      return true;
    });
  }, [products, storeScope, pack, stockFilter, category, debounced, search]);

  // Windowed rows: big catalogs render 50 rows at a time, growing on scroll.
  const {
    visible: windowedProducts,
    hasMore: productsHasMore,
    loadMore: loadMoreProducts,
    sentinelRef: productsSentinelRef,
  } = useWindowedList(visible, { step: 50, resetKey: `${debounced}|${category}|${stockFilter}|${storeScope}|${pack}` });

  const scopeProducts = useMemo(() => {
    return products.filter((p) => {
      if (p.is_active === false) return false;
      const rp = getProductPack(p);
      if (['hotel', 'pharmacy', 'campus', 'restaurant'].includes(rp)) return false;
      return storeScope === 'all' || packMatches(rp, pack);
    });
  }, [products, storeScope, pack]);

  const openAdd = () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      pack: pack || 'all',
    });
    setVariants([]);
    setFormOpen(true);
  };

  const openEdit = (p) => {
    setEditing(p);
    const attrs = p.attributes && typeof p.attributes === 'object' ? p.attributes : {};
    setForm({
      name: p.name || '', name_ur: p.name_ur || '', sku: p.sku || '',
      barcode: p.barcode || '', category: p.category || '', unit: p.unit || 'pcs',
      secondary_unit: p.secondary_unit || '', unit_conversion: p.unit_conversion ?? '12',
      purchase_rate: p.purchase_rate ?? '', sale_rate: p.sale_rate ?? '',
      wholesale_rate: p.wholesale_rate ?? '', distributor_rate: p.distributor_rate ?? '',
      wholesale_min_qty: p.wholesale_min_qty ?? '6',
      mrp: p.mrp ?? '', stock_qty: p.stock_qty ?? '', min_stock: p.min_stock ?? '5',
      image_url: p.image_url || '',
      generic_name: p.generic_name || '',
      batch_no: p.batch_no || '',
      expiry_date: p.expiry_date || '',
      rack_location: p.rack_location || '',
      pack: p.pack || getProductPack(p) || pack || 'all',
      commodity_type: attrs.commodity_type || p.commodity_type || 'flour',
      default_bag_kg: attrs.default_bag_kg || p.default_bag_kg || '20',
      brand: attrs.brand || '',
      shade: attrs.shade || '',
      volume: attrs.volume || '',
      track_serial: Boolean(p.track_serial),
      warranty_months: p.warranty_months ?? '12',
    });
    setVariants((p.variants || []).map((v) => {
      const { size, color } = variantSizeColor(v);
      return {
        id: v.id, variant_name: v.variant_name || '', size, color,
        price: v.price ?? '', wholesale_price: v.wholesale_price ?? '',
        stock_qty: v.stock_qty ?? '', barcode: v.barcode || '',
      };
    }));
    setPriceHistory([]);
    api(`/api/products/${p.id}/price-history`).then((r) => setPriceHistory(r?.data || [])).catch(() => setPriceHistory([]));
    setFormOpen(true);
  };

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // --- Category Manager Handlers ---
  const openCatModal = () => {
    loadCategories();
    resetCatForm();
    setCatModalOpen(true);
  };

  const resetCatForm = () => {
    setCatEditing(null);
    setCatName('');
    setCatNameUr('');
    setCatIcon('📦');
    setCatPack(pack || 'all');
    setCatSort('0');
  };

  const editCategory = (c) => {
    setCatEditing(c);
    setCatName(c.name || '');
    setCatNameUr(c.name_ur || '');
    setCatIcon(c.icon || '📦');
    setCatPack(c.pack || 'all');
    setCatSort(String(c.sort_order || 0));
  };

  const saveCategory = async (e) => {
    e.preventDefault();
    if (!catName.trim()) return;
    setCatSaving(true);
    try {
      if (catEditing) {
        const key = encodeURIComponent(catEditing.id || catEditing.name);
        await api(`/api/categories/${key}`, {
          method: 'PUT',
          body: {
            name: catName.trim(),
            name_ur: catNameUr.trim() || null,
            icon: catIcon,
            pack: catPack,
            sort_order: Number(catSort) || 0,
          },
        });
        toast.success(lang === 'ur' ? 'زمرہ تبدیل ہو گیا' : 'Category updated');
      } else {
        await api('/api/categories', {
          method: 'POST',
          body: {
            name: catName.trim(),
            name_ur: catNameUr.trim() || null,
            icon: catIcon,
            pack: catPack,
            sort_order: Number(catSort) || 0,
          },
        });
        toast.success(lang === 'ur' ? 'نیا زمرہ شامل ہو گیا' : 'Category added');
      }
      resetCatForm();
      await loadCategories();
      await load();
    } catch (err) {
      toast.error(err.message || 'Error saving category');
    } finally {
      setCatSaving(false);
    }
  };

  const deleteCategory = async () => {
    if (!catToDelete) return;
    try {
      const key = encodeURIComponent(catToDelete.id || catToDelete.name);
      await api(`/api/categories/${key}`, { method: 'DELETE' });
      toast.success(lang === 'ur' ? 'زمرہ حذف کر دیا گیا' : 'Category deleted');
      setCatToDelete(null);
      await loadCategories();
      await load();
    } catch (err) {
      toast.error(err.message || 'Error deleting category');
    }
  };

  const save = async (e) => {
    e.preventDefault();
    const dupNames = findDuplicateVariantNames(variants);
    if (dupNames.length > 0) {
      toast.error(lang === 'ur' ? `دہرائے گئے ویرینٹ درست کریں: ${dupNames.join(', ')}` : `Fix duplicate variants: ${dupNames.join(', ')}`);
      return;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        pack: form.pack || pack || 'all',
        attributes: {
          brand: form.brand || '',
          shade: form.shade || '',
          volume: form.volume || '',
          commodity_type: form.commodity_type || '',
          default_bag_kg: form.default_bag_kg || '',
        },
        purchase_rate: Number(form.purchase_rate) || 0,
        sale_rate: Number(form.sale_rate) || 0,
        wholesale_rate: Number(form.wholesale_rate) || 0,
        distributor_rate: Number(form.distributor_rate) || 0,
        wholesale_min_qty: Number(form.wholesale_min_qty) || 0,
        secondary_unit: String(form.secondary_unit || '').trim(),
        unit_conversion: Math.max(1, Number(form.unit_conversion) || 1),
        track_serial: Boolean(form.track_serial),
        warranty_months: Number(form.warranty_months) || 0,
        mrp: Number(form.mrp) || 0,
        // With variants, product stock is the sum of variant stocks (POS
        // decrements variants only, so a hand-typed total would drift).
        stock_qty: variants.some((v) => composeVariantName(v))
          ? variantStockTotal(variants)
          : Number(form.stock_qty) || 0,
        min_stock: Number(form.min_stock) || 0,
        variants: variants
          .filter((v) => composeVariantName(v))
          .map((v) => normalizeVariantInput(v)),
      };
      if (editing) await productsApi.update(editing.id, payload);
      else await productsApi.create(payload);
      setFormOpen(false);
      toast.success(t('prod.saved'));
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const doDelete = async () => {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await productsApi.remove(toDelete.id);
      setToDelete(null);
      toast.success(t('prod.deleted'));
      load();
    } catch (err) {
      if (err?.message !== 'UNAUTHORIZED') toast.error(err.message);
    } finally {
      setDeleting(false);
    }
  };

  const activeFormPack = form.pack || pack || 'retail';

  return (
    <div className="space-y-4 pb-16">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className={cx('text-2xl font-extrabold text-[#111418] dark:text-gray-100', fontCls)}>{t('prod.title')}</h1>
        <div className="flex gap-2 flex-wrap">
          <Button variant="secondary" onClick={openCatModal} className="flex items-center gap-1.5">
            <span>📂</span>
            <span className={fontCls}>{lang === 'ur' ? 'زمرہ جات (Categories)' : 'Manage Categories'}</span>
          </Button>
          <Button
            variant={isBarcodeAction ? 'primary' : 'secondary'}
            onClick={() => {
              const esc = (v) => String(v || '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
              // Real Code128 labels; variant products get one label per
              // variant (its own barcode/SKU + price) so size/color stickers
              // scan straight to the right variant at POS.
              const labelDiv = (title, code, price) => `<div style="border:1px dashed #666;padding:8px;text-align:center;width:168px;border-radius:6px;background:#fff;color:#000"><div style="font-weight:800;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(title)}</div>${code128Svg(code)}<div style="font-family:monospace;font-size:10px;letter-spacing:1.2px">${esc(code)}</div><div style="font-weight:800;font-size:12px;margin-top:2px">${esc(fmtRs(price))}</div></div>`;
              const labels = visible.slice(0, 60).flatMap((p) => {
                const vars = Array.isArray(p.variants) ? p.variants.filter((v) => v && (v.barcode || v.sku || v.variant_name)) : [];
                if (vars.length > 0) {
                  return vars.map((v) => labelDiv(
                    `${p.name} — ${v.variant_name || [v.size, v.color].filter(Boolean).join(' ')}`,
                    v.barcode || v.sku || `${p.sku || p.id}-${v.size || ''}${v.color ? `-${String(v.color).slice(0, 3).toUpperCase()}` : ''}`,
                    Number(v.price) || p.sale_rate,
                  ));
                }
                return [labelDiv(p.name, p.barcode || p.sku || `SKU-${p.id}`, p.sale_rate)];
              }).join('');
              const iframe = document.createElement('iframe');
              iframe.style.position = 'fixed';
              iframe.style.right = '0';
              iframe.style.bottom = '0';
              iframe.style.width = '0';
              iframe.style.height = '0';
              iframe.style.border = '0';
              document.body.appendChild(iframe);
              const doc = iframe.contentWindow?.document;
              if (doc) {
                doc.open();
                doc.write(`<!doctype html><html><head><title>Barcode Labels</title></head><body style="font-family:sans-serif;padding:12px"><div style="display:flex;flex-wrap:wrap;gap:10px">${labels}</div></body></html>`);
                doc.close();
                setTimeout(() => {
                  try { iframe.contentWindow?.focus(); iframe.contentWindow?.print(); } catch {}
                  setTimeout(() => { try { document.body.removeChild(iframe); } catch {} }, 1500);
                }, 150);
              } else {
                toast.error('Popup/print frame blocked. Please allow printing.');
              }
            }}
            className="flex items-center gap-1.5"
          >
            <span>🏷️</span>
            <span>{lang === 'ur' ? 'بارکوڈ لیبلز پرنٹ' : 'Print Barcodes'}</span>
          </Button>
          <Button variant="secondary" onClick={() => setImportOpen(true)} className="flex items-center gap-1.5">
            <span>📥</span>
            <span>{lang === 'ur' ? 'امپورٹ ایکسل' : 'Import Excel'}</span>
          </Button>
          <Button
            variant="secondary"
            onClick={async () => {
              try {
                toast.success(lang === 'ur' ? 'ایکسل فائل ڈاؤنلوڈ ہو رہی ہے...' : 'Downloading Excel export...');
                await importApi.export('products', { format: 'xlsx' });
              } catch (err) {
                toast.error(err.message || 'Export failed');
              }
            }}
            className="flex items-center gap-1.5"
          >
            <span>📤</span>
            <span>{lang === 'ur' ? 'ایکسپورٹ ایکسل' : 'Export Excel'}</span>
          </Button>
          <Button onClick={openAdd}>
            <IconPlus className="w-5 h-5" /> {t('prod.add')}
          </Button>
        </div>
      </div>

      {/* Business Suite Context & Scope Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-500/20">
        <div className="flex items-center gap-3">
          <span className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-600 dark:text-amber-400 flex items-center justify-center text-xl shadow-sm">
            {pack === 'chakki' ? '🌾' : pack === 'cosmetics' ? '💄' : pack === 'grocery' ? '🛒' : pack === 'distribution' ? '🚚' : pack === 'garments' ? '👗' : pack === 'hardware' ? '🔧' : '⚡'}
          </span>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-black text-[#111418] dark:text-gray-100">
                {pack === 'chakki'
                  ? (lang === 'ur' ? 'آٹا چکی و ملنگ اسٹور انوینٹری' : 'Atta Chakki & Flour Mills Inventory')
                  : pack === 'cosmetics'
                  ? (lang === 'ur' ? 'کاسمیٹکس و بیوٹی اسٹور انوینٹری' : 'Cosmetics & Beauty Store Inventory')
                  : pack === 'grocery'
                  ? (lang === 'ur' ? 'سپر کریانہ و گروسری انوینٹری' : 'Grocery & Mart Inventory')
                  : pack === 'distribution'
                  ? (lang === 'ur' ? 'ایف ایم سی جی ڈسٹری بیوشن و ہول سیل انوینٹری' : 'FMCG Distribution & Wholesale Inventory')
                  : pack === 'garments'
                  ? (lang === 'ur' ? 'گارمنٹس و کلوتھنگ انوینٹری' : 'Garments & Apparel Inventory')
                  : pack === 'hardware'
                  ? (lang === 'ur' ? 'ہارڈویئر و سینیٹری انوینٹری' : 'Hardware & Sanitary Inventory')
                  : (lang === 'ur' ? 'جنرل ریٹیل و سپر اسٹور انوینٹری' : 'General Retail & Superstore Inventory')}
              </span>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                {visible.length} {lang === 'ur' ? 'آئٹمز' : 'items'}
              </span>
            </div>
            <p className="text-xs text-muted">
              {storeScope === 'current'
                ? (lang === 'ur' ? 'صرف منتخب کاروباری ماڈیول کی متعلقہ مصنوعات دکھائی جا رہی ہیں' : 'Showing products isolated exclusively for the active business suite')
                : (lang === 'ur' ? 'تمام کاروباری ماڈیولز کی مشترکہ مصنوعات دکھائی جا رہی ہیں' : 'Showing combined inventory across all suites')}
            </p>
          </div>
        </div>

        {/* Scope Pill Toggle */}
        <div className="flex items-center p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-sm text-xs font-bold shrink-0">
          <button
            type="button"
            onClick={() => setStoreScope('current')}
            className={cx(
              'px-3 py-2.5 min-h-[40px] rounded-lg transition whitespace-nowrap cursor-pointer',
              storeScope === 'current'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            {lang === 'ur' ? '🌾 صرف موجودہ اسٹور' : '🎯 Current Store Only'}
          </button>
          <button
            type="button"
            onClick={() => setStoreScope('all')}
            className={cx(
              'px-3 py-2.5 min-h-[40px] rounded-lg transition whitespace-nowrap cursor-pointer',
              storeScope === 'all'
                ? 'bg-amber-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            )}
          >
            {lang === 'ur' ? '🌐 تمام اسٹورز' : '🌐 All Stores'}
          </button>
        </div>
      </div>

      {/* Workspace Tabs */}
      <div className="flex flex-wrap gap-2">
        {[
          ['catalog', lang === 'ur' ? '📦 اسٹاک و قیمتیں (Catalog)' : '📦 Inventory & Multi-Unit Catalog'],
          ['godowns', lang === 'ur' ? '🏭 گودام و ٹرانسفر (Godowns)' : '🏭 Godowns & Stock Transfers'],
          ['serials', lang === 'ur' ? '📱 IMEI / سیریل و وارنٹی' : '📱 IMEI / Serial & Warranty'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setProdTab(id)}
            className={cx(
              'px-4 py-2 min-h-[40px] rounded-2xl text-xs border transition cursor-pointer',
              prodTab === id
                ? 'bg-gradient-to-r from-lime-400 to-emerald-400 text-slate-950 border-transparent font-black shadow-md shadow-emerald-500/20'
                : 'bg-white dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100 font-bold hover:border-emerald-500'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {prodTab === 'godowns' && (
        <div className="space-y-4">
          <div className="grid sm:grid-cols-3 gap-3">
            {warehouses.map((w) => {
              const totalQty = scopeProducts.reduce((s, p) => s + Number(p.warehouse_stocks?.[w.id] ?? (w.id === 'wh_shop' ? effectiveStock(p) : 0)), 0);
              return (
                <div key={w.id} className="card p-4">
                  <div className="text-xs font-bold text-muted uppercase">{w.type}</div>
                  <div className="text-base font-extrabold mt-0.5">{lang === 'ur' && w.name_ur ? w.name_ur : w.name}</div>
                  <div className="text-xs text-muted">{w.location}</div>
                  <div className="text-xl font-black font-mono text-accent-strong mt-2">{Math.round(totalQty)} units</div>
                </div>
              );
            })}
          </div>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!trfForm.product_id || !(Number(trfForm.qty) > 0)) return;
              setTrfBusy(true);
              try {
                await api('/api/stock-transfers', { method: 'POST', body: { ...trfForm, qty: Number(trfForm.qty) } });
                toast.success(lang === 'ur' ? 'اسٹاک کامیابی سے ٹرانسفر ہو گیا' : 'Stock transferred between godowns');
                setTrfForm((f) => ({ ...f, qty: '1', note: '' }));
                await Promise.all([load(), loadLogistics()]);
              } catch (err) {
                toast.error(err.message || 'Transfer failed');
              } finally {
                setTrfBusy(false);
              }
            }}
            className="card p-4 grid sm:grid-cols-5 gap-3 items-end"
          >
            <Field label={lang === 'ur' ? 'پروڈکٹ' : 'Product'} className="sm:col-span-2">
              <Select value={trfForm.product_id} onChange={(e) => {
                  if (e.target.value === ADD_NEW_VALUE) setInlineAdd({ kind: 'product', target: 'trf' });
                  else setTrfForm((f) => ({ ...f, product_id: e.target.value }));
                }} required>
                <option value="">{lang === 'ur' ? 'پروڈکٹ منتخب کریں' : 'Select Product...'}</option>
                {scopeProducts.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} (Shop:{p.warehouse_stocks?.wh_shop ?? p.stock_qty ?? 0} | Godown:{p.warehouse_stocks?.wh_godown ?? 0})
                  </option>
                ))}
                <option value={ADD_NEW_VALUE}>{addNewLabel(lang, 'Product', 'Product', 'پروڈکٹ')}</option>
              </Select>
            </Field>
            <Field label={lang === 'ur' ? 'کہاں سے' : 'From'}>
              <Select value={trfForm.from_warehouse} onChange={(e) => {
                  if (e.target.value === ADD_NEW_VALUE) setInlineAdd({ kind: 'warehouse', target: 'from' });
                  else setTrfForm((f) => ({ ...f, from_warehouse: e.target.value }));
                }}>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                <option value={ADD_NEW_VALUE}>{addNewLabel(lang, 'Godown', 'Godown', 'گودام')}</option>
              </Select>
            </Field>
            <Field label={lang === 'ur' ? 'کہاں' : 'To'}>
              <Select value={trfForm.to_warehouse} onChange={(e) => {
                  if (e.target.value === ADD_NEW_VALUE) setInlineAdd({ kind: 'warehouse', target: 'to' });
                  else setTrfForm((f) => ({ ...f, to_warehouse: e.target.value }));
                }}>
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                <option value={ADD_NEW_VALUE}>{addNewLabel(lang, 'Godown', 'Godown', 'گودام')}</option>
              </Select>
            </Field>
            <div className="flex gap-2">
              <Input type="number" min="1" value={trfForm.qty} onChange={(e) => setTrfForm((f) => ({ ...f, qty: e.target.value }))} className="font-mono w-20 shrink-0" placeholder="Qty" />
              <Button type="submit" disabled={trfBusy} className="flex-1 sm:flex-none">{trfBusy ? '…' : 'Transfer'}</Button>
            </div>
          </form>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[560px] table-sticky-first">
              <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                <tr>
                  <th className="th">Product</th>
                  <th className="th">From</th>
                  <th className="th">To</th>
                  <th className="th text-end">Qty</th>
                  <th className="th">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-white/10">
                {transfers.length === 0 ? (
                  <tr><td colSpan={5} className="td text-center text-muted py-6">No stock transfers yet. Move inventory between Central Godown, Shop Counter & Van above.</td></tr>
                ) : transfers.map((tr) => (
                  <tr key={tr.id}>
                    <td className="td font-bold">{tr.product_name}</td>
                    <td className="td font-mono text-xs">{warehouses.find((w) => w.id === tr.from_warehouse)?.name || tr.from_warehouse}</td>
                    <td className="td font-mono text-xs">{warehouses.find((w) => w.id === tr.to_warehouse)?.name || tr.to_warehouse}</td>
                    <td className="td text-end font-mono font-bold text-accent-strong">{tr.qty}</td>
                    <td className="td text-xs text-muted">{new Date(tr.created_at).toLocaleString('en-PK')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {prodTab === 'serials' && (
        <div className="space-y-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!serialForm.product_id || !serialForm.serial_no.trim()) return;
              setSerialBusy(true);
              try {
                await api('/api/serials', { method: 'POST', body: serialForm });
                toast.success(lang === 'ur' ? 'IMEI / سیریل نمبر محفوظ ہو گیا' : 'IMEI / Serial registered');
                setSerialForm((f) => ({ ...f, serial_no: '' }));
                loadLogistics();
              } catch (err) {
                toast.error(err.message || 'Failed');
              } finally {
                setSerialBusy(false);
              }
            }}
            className="card p-4 grid sm:grid-cols-4 gap-3 items-end"
          >
            <Field label={lang === 'ur' ? 'پروڈکٹ' : 'Serial/Warranty Product'}>
              <Select value={serialForm.product_id} onChange={(e) => {
                  if (e.target.value === ADD_NEW_VALUE) setInlineAdd({ kind: 'product', target: 'serial' });
                  else setSerialForm((f) => ({ ...f, product_id: e.target.value }));
                }} required>
                <option value="">Select Product...</option>
                {scopeProducts.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                <option value={ADD_NEW_VALUE}>{addNewLabel(lang, 'Product', 'Product', 'پروڈکٹ')}</option>
              </Select>
            </Field>
            <Field label="IMEI / Serial No.">
              <Input value={serialForm.serial_no} onChange={(e) => setSerialForm((f) => ({ ...f, serial_no: e.target.value }))} placeholder="35849209..." className="font-mono" required />
            </Field>
            <Field label="Warranty (Months)">
              <Input type="number" min="0" value={serialForm.warranty_months} onChange={(e) => setSerialForm((f) => ({ ...f, warranty_months: e.target.value }))} className="font-mono" />
            </Field>
            <Button type="submit" disabled={serialBusy}>{serialBusy ? '…' : '+ Add Serial / IMEI'}</Button>
          </form>
          <div className="card p-3">
            <Input value={serialSearch} onChange={(e) => setSerialSearch(e.target.value)} placeholder="Search IMEI, serial number, product, or invoice..." />
          </div>
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[600px] table-sticky-first">
              <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                <tr>
                  <th className="th">IMEI / Serial</th>
                  <th className="th">Product</th>
                  <th className="th">Status</th>
                  <th className="th">Warranty</th>
                  <th className="th">Invoice / Customer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-white/10">
                {serials
                  .filter((s) => !serialSearch.trim() || `${s.serial_no} ${s.product_name} ${s.invoice_no || ''} ${s.customer_name || ''}`.toLowerCase().includes(serialSearch.trim().toLowerCase()))
                  .map((s) => (
                    <tr key={s.id}>
                      <td className="td font-mono font-bold">{s.serial_no}</td>
                      <td className="td">{s.product_name}</td>
                      <td className="td"><Badge tone={s.status === 'sold' ? 'amber' : 'green'}>{s.status === 'sold' ? 'Sold' : 'In Stock'}</Badge></td>
                      <td className="td font-mono text-xs">{s.warranty_months || 0} mo</td>
                      <td className="td text-xs text-muted">{s.invoice_no ? `${s.invoice_no} · ${s.customer_name || ''}` : 'Available'}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {prodTab === 'catalog' && (<>
      {/* Toolbar */}
      <div className="card p-3 flex flex-wrap gap-3 items-center">
        <div className="relative flex-1 min-w-[220px]">
          <IconSearch className="w-5 h-5 absolute start-3 top-1/2 -translate-y-1/2 text-muted pointer-events-none" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t('prod.search')} className="ps-10" />
        </div>
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="!w-auto">
          <option value="">{t('prod.category')}: {t('common.all')}</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
        <div className="flex rounded-[8px] border border-line dark:border-white/10 overflow-hidden">
          {['all', 'low', 'out'].map((f) => (
            <button
              key={f}
              onClick={() => setStockFilter(f)}
              className={cx(
                'px-4 min-h-[44px] text-sm font-bold transition',
                stockFilter === f
                  ? 'bg-accent text-white'
                  : 'bg-white dark:bg-white/5 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/10'
              )}
            >
              {t(`prod.${f}`)}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="card overflow-hidden">
        {loading ? (
          <TableSkeleton rows={6} cols={6} className="border-0 shadow-none" />
        ) : visible.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<IconBox className="w-7 h-7" />}
              title={t('prod.noProducts')}
              message={t('prod.noProductsHint')}
              actionLabel={t('prod.add')}
              onAction={openAdd}
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] table-sticky-first">
              <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                <tr>
                  <th className="th">{t('prod.name')}</th>
                  <th className="th">{t('prod.skuBarcode')}</th>
                  <th className="th">{t('prod.category')}</th>
                  <th className="th text-end">{t('prod.price')}</th>
                  <th className="th text-end">{t('prod.stock')}</th>
                  <th className="th text-end">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line dark:divide-white/10">
                {windowedProducts.map((p) => {
                  const st = effectiveStockStatus(p);
                  const effStock = effectiveStock(p);
                  const priceRange = variantPriceRange(p);
                  const outVariants = (p.variants || []).filter((v) => !(Number(v.stock_qty) > 0)).length;
                  return (
                    <tr key={p.id} className="hover:bg-gray-50/70 dark:hover:bg-white/5 transition">
                      <td className="td">
                        <div className="flex items-center gap-3">
                          <ProductImage product={p} size={40} />
                          <div className="min-w-0">
                            <div className="font-bold text-[#111418] dark:text-gray-100 truncate">{p.name}</div>
                            {p.generic_name && (
                              <div className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">{p.generic_name}</div>
                            )}
                            {p.name_ur && <div className="text-xs text-muted font-urdu">{p.name_ur}</div>}
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              {(p.variants || []).length > 0 && (
                                <Badge tone="accent">{p.variants.length} variants</Badge>
                              )}
                              {outVariants > 0 && (
                                <Badge tone="red">{outVariants} {lang === 'ur' ? 'ویرینٹ ختم' : 'variant out'}</Badge>
                              )}
                              {(p.batch_no || p.expiry_date) && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-gray-100 dark:bg-white/10 text-muted">
                                  {p.batch_no ? `B:${p.batch_no} ` : ''}{p.expiry_date ? `Exp:${p.expiry_date}` : ''}
                                </span>
                              )}
                              {p.rack_location && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-300">
                                  {p.rack_location}
                                </span>
                              )}
                              {p.secondary_unit && Number(p.unit_conversion) > 1 && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                                  1 {p.secondary_unit} = {p.unit_conversion} {p.unit || 'pcs'}
                                </span>
                              )}
                              {Number(p.wholesale_rate) > 0 && (
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300">
                                  WS: {fmtRs(p.wholesale_rate)}
                                </span>
                              )}
                              {p.track_serial && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-600 dark:text-purple-300">
                                  📱 IMEI/Serial
                                </span>
                              )}
                              {p.attributes?.brand && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded bg-pink-500/10 text-pink-700 dark:text-pink-300 font-bold">
                                  💄 {p.attributes.brand}{p.attributes.shade ? ` · ${p.attributes.shade}` : ''}
                                </span>
                              )}
                              {storeScope === 'all' && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 uppercase tracking-wider">
                                  {getProductPack(p)}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="td text-sm text-muted font-mono">{p.sku || p.barcode || '—'}</td>
                      <td className="td"><Badge>{p.category || '—'}</Badge></td>
                      <td className="td text-end font-mono font-bold">
                        {priceRange && priceRange.min !== priceRange.max
                          ? `${fmtRs(priceRange.min)} – ${fmtRs(priceRange.max)}`
                          : fmtRs(priceRange ? priceRange.min : p.sale_rate)}
                      </td>
                      <td className="td text-end">
                        <span className="inline-flex items-center gap-2 font-mono font-bold">
                          <StockDot product={{ ...p, stock_qty: effStock }} />
                          <span className={st === 'out' ? 'text-danger' : st === 'low' ? 'text-warn' : ''}>
                            {effStock}
                          </span>
                        </span>
                      </td>
                      <td className="td text-end whitespace-nowrap">
                        <button onClick={() => openEdit(p)} className="min-h-[40px] px-3 text-sm font-bold text-accent-strong hover:underline">
                          {t('common.edit')}
                        </button>
                        <button onClick={() => setToDelete(p)} className="min-h-[40px] px-3 text-sm font-bold text-danger hover:underline">
                          {t('common.delete')}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {productsHasMore && (
              <div ref={productsSentinelRef} className="flex justify-center py-3 border-t border-line dark:border-white/10">
                <Button variant="secondary" className="!min-h-[40px]" onClick={loadMoreProducts}>
                  {t('pos.showMore')} ({windowedProducts.length}/{visible.length})
                </Button>
              </div>
            )}
          </div>
        )}
      </div>
      </>)}

      {/* Add/Edit modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? t('prod.edit') : t('prod.add')}
        wide
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={saving}>{t('common.cancel')}</Button>
            <Button onClick={save} disabled={saving || !form.name.trim()}>
              {saving ? '…' : t('common.save')}
            </Button>
          </>
        }
      >
        <form onSubmit={save} className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <Field label={t('prod.image')}>
              <ImageUpload value={form.image_url} onChange={(url) => setForm((f) => ({ ...f, image_url: url }))} />
            </Field>
          </div>

          <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/20">
            <div>
              <div className="text-xs font-bold text-amber-800 dark:text-amber-300">
                {lang === 'ur' ? '🏢 کاروباری شعبہ / بزنس پیک (Business Module)' : '🏢 Target Business Suite / Store Module'}
              </div>
              <div className="text-[11px] text-muted">
                {lang === 'ur' ? 'یہ پروڈکٹ صرف منتخب کاروبار کے پی او ایس اور انوینٹری میں ظاہر ہوگی' : 'This item will appear exclusively in this suite POS & inventory'}
              </div>
            </div>
            <select
              value={form.pack || pack || 'all'}
              onChange={set('pack')}
              className="text-xs font-bold px-3 py-1.5 rounded-lg border border-line dark:border-white/10 bg-white dark:bg-card text-foreground"
            >
              <option value="grocery">🛒 گروسری و کریانہ (Grocery)</option>
              <option value="distribution">🚚 ڈسٹری بیوشن و ہول سیل (Distribution)</option>
              <option value="garments">👗 گارمنٹس و کپڑے (Garments)</option>
              <option value="hardware">🔧 ہارڈویئر و سینیٹری (Hardware)</option>
              <option value="chakki">🌾 آٹا چکی و فلور ملز (Atta Chakki)</option>
              <option value="cosmetics">💄 کاسمیٹکس و بیوٹی (Cosmetics)</option>
              <option value="electronics">📱 الیکٹرانکس و سولر (Electronics)</option>
              <option value="services">💇 سروسز و سیلون (Services)</option>
              <option value="all">🌐 تمام شعبہ جات (All Suites)</option>
            </select>
          </div>

          <Field label={t('prod.name')}>
            <Input value={form.name} onChange={set('name')} required autoFocus />
          </Field>
          <Field label={t('prod.nameUr')}>
            <Input value={form.name_ur} onChange={set('name_ur')} className="font-urdu" />
          </Field>
          <Field label={t('prod.sku')}>
            <Input value={form.sku} onChange={set('sku')} className="font-mono" />
          </Field>
          <Field label={t('prod.barcode')}>
            <Input value={form.barcode} onChange={set('barcode')} className="font-mono" />
          </Field>
          <Field label={t('prod.category')}>
            <Input value={form.category} onChange={set('category')} list="cat-list" placeholder="Select or type category" />
            <datalist id="cat-list">
              {suiteCategories.map((c) => (
                <option key={c.id || c.name} value={c.name}>
                  {c.icon} {c.name} {c.name_ur ? `(${c.name_ur})` : ''}
                </option>
              ))}
              {categories.map((c) => <option key={c} value={c} />)}
            </datalist>
          </Field>
          <Field label={t('prod.unit')}>
            <Input value={form.unit} onChange={set('unit')} placeholder="pcs / kg / box" />
            <div className="flex gap-1 flex-wrap mt-1">
              {activeFormPack === 'chakki' && ['kg', 'من (40kg)', '5kg bag', '10kg bag', '20kg bag', '50kg bag'].map((u) => (
                <button key={u} type="button" onClick={() => setForm((f) => ({ ...f, unit: u }))} className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 font-bold hover:bg-amber-100">{u}</button>
              ))}
              {activeFormPack === 'cosmetics' && ['pcs', 'bottle', 'tube', 'kit', 'set', 'pack'].map((u) => (
                <button key={u} type="button" onClick={() => setForm((f) => ({ ...f, unit: u }))} className="text-[10px] px-1.5 py-0.5 rounded bg-pink-50 dark:bg-pink-950/50 text-pink-700 dark:text-pink-300 font-bold hover:bg-pink-100">{u}</button>
              ))}
              {activeFormPack === 'garments' && ['pcs', 'suit', 'meter', 'pair'].map((u) => (
                <button key={u} type="button" onClick={() => setForm((f) => ({ ...f, unit: u }))} className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-bold hover:bg-blue-100">{u}</button>
              ))}
              {activeFormPack === 'grocery' && ['pcs', 'kg', 'ltr', 'pack', 'bottle', 'box', 'gram'].map((u) => (
                <button key={u} type="button" onClick={() => setForm((f) => ({ ...f, unit: u }))} className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 font-bold hover:bg-emerald-100">{u}</button>
              ))}
              {activeFormPack === 'distribution' && ['carton', 'bale', 'box', 'pcs', 'dozen', 'pack'].map((u) => (
                <button key={u} type="button" onClick={() => setForm((f) => ({ ...f, unit: u }))} className="text-[10px] px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/50 text-sky-700 dark:text-sky-300 font-bold hover:bg-sky-100">{u}</button>
              ))}
              {(activeFormPack === 'hardware' || activeFormPack === 'retail' || activeFormPack === 'electronics') && ['pcs', 'length', 'bucket', 'meter', 'feet', 'unit', 'box'].map((u) => (
                <button key={u} type="button" onClick={() => setForm((f) => ({ ...f, unit: u }))} className="text-[10px] px-1.5 py-0.5 rounded bg-orange-50 dark:bg-orange-950/50 text-orange-700 dark:text-orange-300 font-bold hover:bg-orange-100">{u}</button>
              ))}
              {activeFormPack === 'all' && ['pcs', 'kg', 'carton', 'suit', 'pack', 'box'].map((u) => (
                <button key={u} type="button" onClick={() => setForm((f) => ({ ...f, unit: u }))} className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold hover:bg-slate-200">{u}</button>
              ))}
            </div>
          </Field>
          <Field label={t('prod.purchaseRate')}>
            <Input type="number" min="0" value={form.purchase_rate} onChange={set('purchase_rate')} className="font-mono" />
          </Field>
          <Field label={t('prod.saleRate')}>
            <Input type="number" min="0" value={form.sale_rate} onChange={set('sale_rate')} className="font-mono" required />
          </Field>
          <Field label={t('prod.mrp')}>
            <Input type="number" min="0" value={form.mrp} onChange={set('mrp')} className="font-mono" />
          </Field>
          <Field label={t('prod.stockQty')}>
            {variants.some((v) => composeVariantName(v)) ? (
              <>
                <Input type="number" value={variantStockTotal(variants)} readOnly className="font-mono opacity-70" />
                <p className="text-[11px] text-muted mt-1">
                  {lang === 'ur' ? 'ویرینٹ اسٹاک کا مجموعہ (خودکار)' : 'Sum of variant stocks (automatic)'}
                </p>
              </>
            ) : (
              <Input type="number" min="0" value={form.stock_qty} onChange={set('stock_qty')} className="font-mono" />
            )}
          </Field>
          <div className="sm:col-span-2">
            <Field label={t('prod.minStock')}>
              <Input type="number" min="0" value={form.min_stock} onChange={set('min_stock')} className="font-mono sm:max-w-[220px]" />
            </Field>
          </div>

          {/* Wholesale Price Tiers & Multi-Unit Conversion (Carton <-> Pcs) */}
          <div className="sm:col-span-2 border-t border-line dark:border-white/10 pt-3">
            <div className="text-xs font-bold text-sky-600 dark:text-sky-400 uppercase tracking-wide mb-2 flex items-center justify-between">
              <span>📦 {lang === 'ur' ? 'ہول سیل ریٹ، ڈسٹریبیوشن اور کارٹن یونٹ تبدیلی' : 'Wholesale Price Tiers & Multi-Unit (Carton ↔ Pcs)'}</span>
              <span className="text-[10px] font-normal text-muted">{lang === 'ur' ? 'ملٹی یونٹ اور تھوک قیمت' : 'Auto POS rate + bulk pack conversion'}</span>
            </div>
            <div className="grid sm:grid-cols-5 gap-2.5">
              <Field label={lang === 'ur' ? 'ہول سیل ریٹ' : 'Wholesale Rate'}>
                <Input type="number" min="0" value={form.wholesale_rate} onChange={set('wholesale_rate')} placeholder="e.g. 555" className="font-mono" />
              </Field>
              <Field label={lang === 'ur' ? 'ڈسٹریبیوٹر ریٹ' : 'Distributor Rate'}>
                <Input type="number" min="0" value={form.distributor_rate} onChange={set('distributor_rate')} placeholder="e.g. 540" className="font-mono" />
              </Field>
              <Field label={lang === 'ur' ? 'کم از کم تھوک تعداد' : 'Wholesale Min Qty'}>
                <Input type="number" min="0" value={form.wholesale_min_qty} onChange={set('wholesale_min_qty')} className="font-mono" />
              </Field>
              <Field label={lang === 'ur' ? 'بڑا پیک / کارٹن نام' : 'Bulk Unit (Carton/Box)'}>
                <Input value={form.secondary_unit} onChange={set('secondary_unit')} placeholder="e.g. Carton" />
              </Field>
              <Field label={lang === 'ur' ? 'پیک میں تعداد' : 'Pcs Per Bulk Unit'}>
                <Input type="number" min="1" value={form.unit_conversion} onChange={set('unit_conversion')} className="font-mono" />
              </Field>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.track_serial)}
                  onChange={(e) => setForm((f) => ({ ...f, track_serial: e.target.checked }))}
                  className="w-4 h-4 accent-[#0ea5e9]"
                />
                <span>📱 {lang === 'ur' ? 'IMEI / سیریل نمبر اور وارنٹی ٹریک کریں' : 'Track IMEI / Serial No. & Warranty'}</span>
              </label>
              {form.track_serial && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted">Warranty (Months):</span>
                  <Input
                    type="number"
                    min="0"
                    value={form.warranty_months}
                    onChange={set('warranty_months')}
                    className="!w-20 font-mono !min-h-[34px]"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Grocery, Cosmetics & Distribution: Batch & Expiry */}
          {['grocery', 'cosmetics', 'distribution', 'pharmacy', 'all'].includes(activeFormPack) && (
            <div className="sm:col-span-2 border-t border-line dark:border-white/10 pt-3">
              <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wide mb-2 flex items-center justify-between">
                <span>
                  {activeFormPack === 'pharmacy'
                    ? (lang === 'ur' ? 'فارمیسی و بیچ معلومات' : 'Pharmacy & Batch Expiry')
                    : activeFormPack === 'cosmetics'
                    ? (lang === 'ur' ? 'کاسمیٹکس بیچ و ایکسپائری ٹریکنگ' : 'Cosmetics Batch & Expiry Tracking')
                    : activeFormPack === 'distribution'
                    ? (lang === 'ur' ? 'ڈسٹری بیوشن بیچ و ایکسپائری ٹریکنگ' : 'Distribution Lot & Expiry Tracking')
                    : (lang === 'ur' ? 'گروسری بیچ و ایکسپائری معلومات' : 'Grocery Batch & Expiry Tracking')}
                </span>
                <span className="text-[10px] font-normal text-muted">{lang === 'ur' ? 'ایکسپائری الرٹس کے لیے' : 'For expiry alerts'}</span>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                {activeFormPack === 'pharmacy' && (
                  <Field label={lang === 'ur' ? 'فارمولہ / Generic Name' : 'Generic Formula / Salt'}>
                    <Input value={form.generic_name || ''} onChange={set('generic_name')} placeholder="e.g. Paracetamol / Cefixime" />
                  </Field>
                )}
                <Field label={lang === 'ur' ? 'بیچ نمبر' : 'Batch No'}>
                  <Input value={form.batch_no || ''} onChange={set('batch_no')} placeholder="e.g. B-9421" className="font-mono" />
                </Field>
                <Field label={lang === 'ur' ? 'تاریخ میعاد (Expiry)' : 'Expiry Date'}>
                  <Input type="month" value={form.expiry_date || ''} onChange={set('expiry_date')} className="font-mono" />
                </Field>
                <Field label={lang === 'ur' ? 'ریک / الماری لوکیشن' : 'Rack / Shelf Location'}>
                  <Input value={form.rack_location || ''} onChange={set('rack_location')} placeholder="e.g. Rack A-3 / Shelf 2" />
                </Field>
              </div>
            </div>
          )}

          {/* Cosmetics: Brand, Shade & Volume */}
          {['cosmetics', 'all'].includes(activeFormPack) && (
            <div className="sm:col-span-2 border-t border-line dark:border-white/10 pt-3">
              <div className="text-xs font-bold text-pink-600 dark:text-pink-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                <span>💄</span>
                <span>{lang === 'ur' ? 'کاسمیٹکس و میک اپ تفصیلات (Cosmetics Details)' : 'Cosmetics & Beauty Attributes'}</span>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <Field label={lang === 'ur' ? 'برانڈ / میک اپ کمپنی' : 'Brand Name'}>
                  <Input value={form.brand || ''} onChange={set('brand')} placeholder="e.g. Maybelline / Huda / Medora" />
                </Field>
                <Field label={lang === 'ur' ? 'شیڈ نمبر / رنگ' : 'Shade / Color Code'}>
                  <Input value={form.shade || ''} onChange={set('shade')} placeholder="e.g. #210 Warm Nude" />
                </Field>
                <Field label={lang === 'ur' ? 'حجم / وزن' : 'Volume / Net Weight'}>
                  <Input value={form.volume || ''} onChange={set('volume')} placeholder="e.g. 50ml / 100g" />
                </Field>
              </div>
            </div>
          )}

          {/* Chakki: Commodity Type & Bagging */}
          {['chakki', 'all'].includes(activeFormPack) && (
            <div className="sm:col-span-2 border-t border-line dark:border-white/10 pt-3">
              <div className="text-xs font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wide mb-2 flex items-center gap-1.5">
                <span>🌾</span>
                <span>{lang === 'ur' ? 'چکی و ملنگ کی قسم (Atta Chakki Commodity)' : 'Atta Chakki & Milling Commodity'}</span>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <Field label={lang === 'ur' ? 'جنس کی قسم' : 'Commodity Type'}>
                  <Select value={form.commodity_type || 'flour'} onChange={set('commodity_type')}>
                    <option value="wheat">Wheat / گندم (Raw Material)</option>
                    <option value="flour">Atta / آٹا (Finished Flour)</option>
                    <option value="chokar">Chokar / چوکر (Byproduct Bran)</option>
                    <option value="maida">Maida / معدہ (Fine Flour)</option>
                    <option value="suji">Suji / سوجی (Semolina)</option>
                    <option value="service">Grinding Service / چکی پسائی</option>
                  </Select>
                </Field>
                <Field label={lang === 'ur' ? 'تھیلا پیکنگ سائز' : 'Default Bag Packing'}>
                  <Select value={form.default_bag_kg || '20'} onChange={set('default_bag_kg')}>
                    <option value="0">Loose Weight (کھلا تول بحساب کلو)</option>
                    <option value="5">5 KG Small Bag (چھوٹا تھیلا)</option>
                    <option value="10">10 KG Bag (درمیانہ تھیلا)</option>
                    <option value="20">20 KG Standard Bag (معیاری تھیلا)</option>
                    <option value="40">40 KG Maund (ایک من)</option>
                    <option value="50">50 KG Large Bag (بڑا تھیلا)</option>
                  </Select>
                </Field>
              </div>
            </div>
          )}

          <div className="sm:col-span-2">
            <VariantsEditor variants={variants} setVariants={setVariants} t={t} pack={activeFormPack} lang={lang} />
          </div>

          {editing && (
            <div className="sm:col-span-2 border-t border-line dark:border-white/10 pt-3">
              <div className="text-xs font-bold text-muted uppercase tracking-wide mb-2">
                {lang === 'ur' ? 'قیمت کی تبدیلی کی ہسٹری' : 'Price change history'}
              </div>
              {priceHistory.length === 0 ? (
                <p className="text-sm text-muted">{lang === 'ur' ? 'کوئی تبدیلی ریکارڈ نہیں۔' : 'No price changes recorded.'}</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[420px]">
                    <thead className="bg-gray-50 dark:bg-white/5 border-b border-line dark:border-white/10">
                      <tr>
                        <th className="th">{lang === 'ur' ? 'تاریخ' : 'Date'}</th>
                        <th className="th">{lang === 'ur' ? 'فیلڈ' : 'Field'}</th>
                        <th className="th text-end">{lang === 'ur' ? 'پرانی' : 'Old'}</th>
                        <th className="th text-end">{lang === 'ur' ? 'نئی' : 'New'}</th>
                        <th className="th">{lang === 'ur' ? 'کس نے' : 'By'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line dark:divide-white/10">
                      {priceHistory.map((h, i) => (
                        <tr key={h.id || i}>
                          <td className="td text-sm text-muted whitespace-nowrap">{fmtDate(h.created_at)}</td>
                          <td className="td font-semibold">{h.field === 'sale_rate' ? (lang === 'ur' ? 'فروخت قیمت' : 'Sale rate') : h.field === 'purchase_rate' ? (lang === 'ur' ? 'خرید قیمت' : 'Purchase rate') : 'MRP'}</td>
                          <td className="td text-end font-mono whitespace-nowrap">{h.old_value === null || h.old_value === undefined ? '—' : fmtRs(h.old_value)}</td>
                          <td className="td text-end font-mono font-bold whitespace-nowrap">{fmtRs(h.new_value)}</td>
                          <td className="td text-sm">{h.changed_by_name || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </form>
      </Modal>

      {/* Category Manager Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={lang === 'ur' ? '📂 زمرہ جات مینجمنٹ (Manage Categories)' : '📂 Manage Categories & Departments'}
      >
        <div className="space-y-5">
          {/* Add / Edit Form */}
          <form onSubmit={saveCategory} className="p-4 rounded-xl border border-line dark:border-white/10 bg-gray-50/70 dark:bg-white/[0.02] space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-gray-700 dark:text-gray-300 uppercase tracking-wider">
                {catEditing ? (lang === 'ur' ? '✏️ زمرہ ترمیم کریں' : '✏️ Edit Category') : (lang === 'ur' ? '➕ نیا زمرہ شامل کریں' : '➕ Add New Category')}
              </span>
              {catEditing && (
                <button
                  type="button"
                  onClick={resetCatForm}
                  className="text-xs text-muted hover:text-accent-strong font-bold cursor-pointer"
                >
                  {lang === 'ur' ? 'منسوخ' : 'Cancel'}
                </button>
              )}
            </div>
            <div className="grid sm:grid-cols-2 gap-3">
              <Field label={lang === 'ur' ? 'زمرہ کا نام (English)' : 'Category Name (English)'}>
                <Input
                  value={catName}
                  onChange={(e) => setCatName(e.target.value)}
                  placeholder="e.g. Raw Wheat / Lipsticks"
                  required
                />
              </Field>
              <Field label={lang === 'ur' ? 'زمرہ کا نام (اردو)' : 'Category Name (Urdu)'}>
                <Input
                  value={catNameUr}
                  onChange={(e) => setCatNameUr(e.target.value)}
                  placeholder="مثلاً گندم خام / لپ اسٹک"
                  className="font-urdu"
                />
              </Field>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <Field label={lang === 'ur' ? 'آئیکن / ایموجی' : 'Icon / Emoji'}>
                <div className="flex gap-1.5 items-center">
                  <Input
                    value={catIcon}
                    onChange={(e) => setCatIcon(e.target.value)}
                    className="w-16 text-center text-lg shrink-0"
                  />
                  <div className="flex gap-1 overflow-x-auto py-1">
                    {['🌾', '🍚', '💄', '🧴', '🌸', '💇‍♀️', '💅', '👗', '👔', '👖', '👞', '🔧', '🚿', '🎨', '🔩', '🥫', '🧃', '🧼', '💊', '🧪', '💉', '🩹', '📚', '👕', '🎒', '📦'].map((ico) => (
                      <button
                        key={ico}
                        type="button"
                        onClick={() => setCatIcon(ico)}
                        className="w-7 h-7 rounded hover:bg-gray-200 dark:hover:bg-white/10 text-sm grid place-items-center shrink-0 cursor-pointer"
                      >
                        {ico}
                      </button>
                    ))}
                  </div>
                </div>
              </Field>
              <Field label={lang === 'ur' ? 'کاروباری ماڈل' : 'Business Suite'}>
                <Select value={catPack} onChange={(e) => setCatPack(e.target.value)}>
                  <option value="all">{lang === 'ur' ? 'تمام (All Suites)' : 'All Suites'}</option>
                  <option value="grocery">🛒 Supermarket & Grocery (گروسری)</option>
                  <option value="distribution">🚚 FMCG Distribution (ڈسٹری بیوشن)</option>
                  <option value="garments">👗 Garments & Footwear (گارمنٹس)</option>
                  <option value="hardware">🔧 Hardware & Sanitary (ہارڈویئر)</option>
                  <option value="chakki">🌾 Atta Chakki (آٹا چکی)</option>
                  <option value="cosmetics">💄 Cosmetics & Beauty (کاسمیٹکس)</option>
                  <option value="electronics">📱 Electronics & Solar (الیکٹرانکس)</option>
                </Select>
              </Field>
              <Field label={lang === 'ur' ? 'ترتیب نمبر' : 'Sort Order'}>
                <Input
                  type="number"
                  min="0"
                  value={catSort}
                  onChange={(e) => setCatSort(e.target.value)}
                  className="font-mono"
                />
              </Field>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Button type="submit" disabled={catSaving || !catName.trim()} size="sm">
                {catSaving ? '…' : catEditing ? (lang === 'ur' ? 'تبدیل کریں' : 'Update Category') : (lang === 'ur' ? 'شامل کریں' : 'Add Category')}
              </Button>
            </div>
          </form>

          {/* Categories List */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-muted px-1">
              <span>{lang === 'ur' ? `متعلقہ زمرہ جات (${suiteCategories.length})` : `Active Suite Categories (${suiteCategories.length})`}</span>
              <span>{lang === 'ur' ? 'ایکشنز' : 'Actions'}</span>
            </div>
            <div className="max-h-[300px] overflow-y-auto space-y-1.5 custom-scrollbar pr-1">
              {suiteCategories.length === 0 ? (
                <div className="p-4 text-center text-xs text-muted">
                  {lang === 'ur' ? 'کوئی زمرہ نہیں ملا' : 'No categories found for this suite. Add one above.'}
                </div>
              ) : (
                suiteCategories.map((c) => (
                  <div
                    key={c.id || c.name}
                    className="flex items-center justify-between p-2.5 rounded-lg border border-line dark:border-white/10 bg-white dark:bg-white/[0.01] hover:bg-gray-50 dark:hover:bg-white/[0.03] transition"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="text-xl w-7 text-center shrink-0">{c.icon || '📦'}</span>
                      <div>
                        <div className="text-sm font-bold text-gray-800 dark:text-gray-200">
                          {c.name} {c.name_ur && <span className="text-xs text-muted font-urdu">({c.name_ur})</span>}
                        </div>
                        <div className="flex items-center gap-2 text-[10px] text-muted">
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 dark:bg-slate-800 font-mono font-bold uppercase">{c.pack || 'all'}</span>
                          <span>•</span>
                          <span>{c.product_count || 0} {lang === 'ur' ? 'پروڈکٹس' : 'products'}</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => editCategory(c)}
                        className="px-2 py-1 rounded text-xs font-bold text-accent-strong hover:bg-accent/10 transition cursor-pointer"
                      >
                        {lang === 'ur' ? 'ترمیم' : 'Edit'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCatToDelete(c)}
                        className="p-1.5 rounded text-muted hover:text-danger hover:bg-red-50 dark:hover:bg-red-500/10 transition cursor-pointer"
                      >
                        <IconTrash className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </Modal>

      {/* Delete Category Confirm Modal */}
      <ConfirmModal
        open={!!catToDelete}
        title={lang === 'ur' ? 'کیا آپ یہ زمرہ حذف کرنا چاہتے ہیں؟' : 'Delete Category?'}
        message={catToDelete ? `${catToDelete.icon || '📦'} ${catToDelete.name}` : ''}
        confirmLabel={t('common.delete')}
        danger
        onClose={() => setCatToDelete(null)}
        onConfirm={deleteCategory}
      />

      <ConfirmModal
        open={!!toDelete}
        title={t('prod.confirmDelete')}
        message={t('prod.confirmDeleteMsg')}
        confirmLabel={t('common.delete')}
        danger
        busy={deleting}
        onClose={() => setToDelete(null)}
        onConfirm={doDelete}
      />

      <InlineAddModal
        open={inlineAdd?.kind === 'product'}
        onClose={() => setInlineAdd(null)}
        title={addNewLabel(lang, 'Product', 'Product', 'پروڈکٹ')}
        lang={lang}
        fields={[
          { key: 'name', label: lang === 'ur-roman' ? 'Product ka naam' : 'Product name', required: true },
          { key: 'sale_rate', label: lang === 'ur-roman' ? 'Farokht rate (Rs)' : 'Sale rate (Rs)', type: 'number', inputMode: 'decimal' },
        ]}
        onSave={async (v) => productsApi.create({ name: v.name.trim(), sale_rate: Number(v.sale_rate) || 0, purchase_rate: 0, stock_qty: 0 })}
        onCreated={(p) => {
          if (!p?.id) return;
          setProducts((prev) => [p, ...prev]);
          if (inlineAdd?.target === 'serial') setSerialForm((f) => ({ ...f, product_id: p.id }));
          else setTrfForm((f) => ({ ...f, product_id: p.id }));
          toast.success(lang === 'ur-roman' ? 'Product add ho gaya' : 'Product added');
        }}
      />
      <InlineAddModal
        open={inlineAdd?.kind === 'warehouse'}
        onClose={() => setInlineAdd(null)}
        title={addNewLabel(lang, 'Godown', 'Godown', 'گودام')}
        lang={lang}
        fields={[{ key: 'name', label: lang === 'ur-roman' ? 'Godown ka naam' : 'Godown name', required: true }]}
        onSave={async (v) => api('/api/warehouses', { method: 'POST', body: { name: v.name.trim() } })}
        onCreated={(w) => {
          if (!w?.id) return;
          setWarehouses((prev) => (prev.some((x) => x.id === w.id) ? prev : [...prev, w]));
          setTrfForm((f) => ({ ...f, [inlineAdd?.target === 'to' ? 'to_warehouse' : 'from_warehouse']: w.id }));
          toast.success(lang === 'ur-roman' ? 'Godown add ho gaya' : 'Godown added');
        }}
      />

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        type="products"
        onDone={load}
      />
    </div>
  );
}
