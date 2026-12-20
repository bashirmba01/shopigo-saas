import { useEffect, useState } from 'react';
import { api, settingsApi, fmtRs } from '../api';
import { useToast } from '../toast';
import { Button, Select, Input, Modal, cx } from '../components/ui';
import { IconBox, IconSearch, IconReceipt, IconPrint, IconPlus } from '../components/icons';
import { QRCodeSVG } from 'qrcode.react';
import { getProductPack, isForeignPack } from '../utils/packFilter';
import {
  matrixKey, parseMatrixKey, matrixRowsToMap, variantsToMatrixCells,
  buildMatrixSaveCells, matrixTotal, effectiveStock, normalizeSize, normalizeColor,
} from '../utils/variants';

const PRESETS = {
  apparel: {
    label: '👕 Shirts & Suits (S - XXL)',
    sizes: ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL'],
    colors: ['Black', 'White', 'Navy Blue', 'Maroon', 'Sky Blue', 'Grey', 'Beige'],
  },
  pants: {
    label: '👖 Pants & Trousers (28 - 40)',
    sizes: ['28', '30', '32', '34', '36', '38', '40'],
    colors: ['Black', 'Navy Blue', 'Khaki', 'Dark Grey', 'Olive', 'Charcoal'],
  },
  shoes: {
    label: '👞 Shoes & Footwear (38 - 45)',
    sizes: ['38', '39', '40', '41', '42', '43', '44', '45'],
    colors: ['Black', 'Brown', 'Tan', 'White', 'Navy Blue'],
  },
  uniform: {
    label: '🎓 School & University Uniform',
    sizes: ['24', '26', '28', '30', '32', '34', '36', '38', 'S', 'M', 'L'],
    colors: ['White', 'Navy Blue', 'Khaki', 'Sky Blue', 'Black', 'Grey'],
  },
};

export default function UniformMatrix() {
  const toast = useToast();
  const [products, setProducts] = useState([]);
  const [selectedProduct, setSelectedProduct] = useState('');
  const [matrixData, setMatrixData] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [storeCfg, setStoreCfg] = useState({});

  const [sizes, setSizes] = useState(PRESETS.apparel.sizes);
  const [colors, setColors] = useState(PRESETS.apparel.colors);

  const [newSize, setNewSize] = useState('');
  const [newColor, setNewColor] = useState('');

  // Barcode Print Modal State
  const [labelModalOpen, setLabelModalOpen] = useState(false);
  const [labelQty, setLabelQty] = useState(1);
  const [labelSelection, setLabelSelection] = useState('with_stock'); // 'all' | 'with_stock'

  const loadProducts = async () => {
    try {
      setLoading(true);
      const [pRes, cfg] = await Promise.all([
        api('/api/products'),
        settingsApi.get().catch(() => ({})),
      ]);
      const rawList = Array.isArray(pRes) ? pRes : pRes.products || [];
      const activePack = String(localStorage.getItem('shopigo_active_pack') || cfg?.business_pack || 'garments').toLowerCase();
      const garmentItems = rawList.filter((p) => {
        const rp = getProductPack(p);
        if (isForeignPack(rp)) return false;
        if (rp === 'garments') return true;
        // Products saved with pack 'all' (or a variant-bearing retail item)
        // still belong in the size x colour matrix.
        return Array.isArray(p.variants) && p.variants.length > 0 && !['grocery', 'chakki', 'cosmetics'].includes(rp);
      });
      const list = garmentItems.length > 0 ? garmentItems : rawList.filter((p) => !isForeignPack(getProductPack(p)));
      setProducts(list);
      setStoreCfg(cfg || {});
      if (list.length > 0 && (!selectedProduct || !list.some((x) => String(x.id) === String(selectedProduct)))) {
        setSelectedProduct(String(list[0].id));
      }
    } catch (err) {
      toast.error(err.message || 'Failed to load products');
    } finally {
      setLoading(false);
    }
  };

  const loadMatrix = async () => {
    if (!selectedProduct) return;
    try {
      setLoading(true);
      let matrixRows = [];
      try {
        const res = await api(`/api/school/matrix/${selectedProduct}`);
        matrixRows = res.matrix || [];
      } catch {
        matrixRows = [];
      }
      const { map, sizes: foundSizes, colors: foundColors } = matrixRowsToMap(matrixRows);
      // Products created in the Products screen have "Size / Colour"
      // variants but no matrix rows yet — seed those cells so their stock
      // is visible (and editable) here instead of an empty grid.
      const prod = products.find((p) => String(p.id) === String(selectedProduct));
      variantsToMatrixCells(prod).forEach((cell) => {
        const key = matrixKey(cell.size, cell.color);
        if (!map[key]) {
          map[key] = {
            stock_qty: cell.stock_qty,
            additional_price: cell.additional_price,
            barcode: cell.barcode,
            sku: cell.sku,
          };
          if (!foundSizes.includes(cell.size)) foundSizes.push(cell.size);
          if (!foundColors.includes(cell.color)) foundColors.push(cell.color);
        }
      });
      setMatrixData(map);
      // Axes come from this product's own data only; a product with no
      // matrix data keeps the current preset axes instead of inheriting
      // the previous product's sizes/colours.
      if (foundSizes.length > 0) setSizes(foundSizes);
      if (foundColors.length > 0) setColors(foundColors);
    } catch (err) {
      toast.error(err.message || 'Failed to load matrix');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProducts();
  }, []);

  useEffect(() => {
    loadMatrix();
  }, [selectedProduct]);

  const updateCell = (size, color, field, val) => {
    const key = matrixKey(size, color);
    const clean = (field === 'stock_qty' || field === 'additional_price') && Number(val) < 0 ? '0' : val;
    setMatrixData((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || { stock_qty: 0, additional_price: 0, barcode: '', sku: '' }),
        [field]: clean,
      },
    }));
  };

  const applyPreset = (presetKey) => {
    const p = PRESETS[presetKey];
    if (!p) return;
    // Preserve any existing sizes/colors that hold non-zero stock so switching presets never hides or zeroes live inventory
    const activeSizes = new Set(p.sizes);
    const activeColors = new Set(p.colors);
    Object.entries(matrixData).forEach(([k, cell]) => {
      if (Number(cell?.stock_qty || 0) > 0) {
        const { size, color } = parseMatrixKey(k);
        if (size) activeSizes.add(size);
        if (color) activeColors.add(color);
      }
    });
    setSizes(Array.from(activeSizes));
    setColors(Array.from(activeColors));
    toast.success(`Applied ${p.label} (stocked sizes/colors preserved)`);
  };

  const handleAddSize = (e) => {
    e.preventDefault();
    const s = normalizeSize(newSize);
    if (!s) return;
    if (sizes.includes(s)) {
      toast.error('Size already exists');
      return;
    }
    setSizes([...sizes, s]);
    setNewSize('');
  };

  // Removing an axis zeroes its cells (kept in matrixData) so Save persists
  // the zeroing instead of the old stock silently surviving on the server.
  const zeroAxis = (match) => {
    setMatrixData((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => {
        const { size, color } = parseMatrixKey(k);
        if (match(size, color)) next[k] = { ...next[k], stock_qty: 0 };
      });
      return next;
    });
  };

  const handleRemoveSize = (s) => {
    zeroAxis((size) => size === s);
    setSizes(sizes.filter((x) => x !== s));
    toast.success(`Size ${s} removed — its stock is zeroed on Save`);
  };

  const handleAddColor = (e) => {
    e.preventDefault();
    const c = normalizeColor(newColor);
    if (!c) return;
    if (colors.some((x) => x.toLowerCase() === c.toLowerCase())) {
      toast.error('Color already exists');
      return;
    }
    setColors([...colors, c]);
    setNewColor('');
  };

  const handleRemoveColor = (c) => {
    zeroAxis((size, color) => color === c);
    setColors(colors.filter((x) => x !== c));
    toast.success(`Color ${c} removed — its stock is zeroed on Save`);
  };

  const handleSaveMatrix = async () => {
    try {
      setSaving(true);
      // All known cells are sent, including explicit zeros, so clearing a
      // cell or removing an axis actually persists on the server.
      const cells = buildMatrixSaveCells(matrixData, selectedProduct);
      if (cells.length === 0) {
        toast.error('Enter stock in at least one cell before saving');
        return;
      }
      await api('/api/school/matrix', {
        method: 'POST',
        body: {
          product_id: selectedProduct,
          cells,
        },
      });
      toast.success('Apparel & Cloth matrix inventory saved successfully');
      await loadProducts();
      loadMatrix();
    } catch (err) {
      toast.error(err.message || 'Failed to save matrix');
    } finally {
      setSaving(false);
    }
  };

  const autoGenerateBarcodes = () => {
    const next = { ...matrixData };
    colors.forEach((c) => {
      sizes.forEach((s) => {
        const key = matrixKey(s, c);
        const item = next[key] || { stock_qty: 0, additional_price: 0, barcode: '', sku: '' };
        // Never overwrite a barcode the shop already printed/uses.
        if (!item.barcode) {
          next[key] = {
            ...item,
            barcode: `CLOTH-${selectedProduct}-${s}-${c.slice(0, 3).toUpperCase()}`,
          };
        }
      });
    });
    setMatrixData(next);
    toast.success('Barcodes generated for combinations without one');
  };

  const curProduct = products.find((p) => String(p.id) === String(selectedProduct));

  // Collect items for Barcode Sticker printing
  const printItems = [];
  if (curProduct) {
    const baseRate = Number(curProduct.sale_rate) || 0;
    colors.forEach((c) => {
      sizes.forEach((s) => {
        const key = matrixKey(s, c);
        const item = matrixData[key];
        const stock = Number(item?.stock_qty) || 0;
        if (labelSelection === 'all' || stock > 0) {
          const price = baseRate + (Number(item?.additional_price) || 0);
          const barcode = item?.barcode || `CLOTH-${curProduct.id}-${s}-${c.slice(0, 3).toUpperCase()}`;
          const copies = labelSelection === 'with_stock' ? Math.max(1, stock) : labelQty;
          for (let i = 0; i < copies; i++) {
            printItems.push({
              productName: curProduct.name,
              size: s,
              color: c,
              price,
              barcode,
            });
          }
        }
      });
    });
  }

  return (
    <div className="p-6 max-w-7xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2.5 text-gray-900 dark:text-gray-100">
            <span className="w-9 h-9 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 grid place-items-center">
              <IconBox className="w-5 h-5" />
            </span>
            Apparel, Cloth & Footwear 2D Matrix (Candela Retail)
          </h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
            2-Dimensional Size × Color inventory matrix, sub-SKU generation & thermal barcode sticker printer
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <Button variant="secondary" onClick={autoGenerateBarcodes}>
            Generate Barcodes
          </Button>
          <Button
            variant="secondary"
            onClick={() => setLabelModalOpen(true)}
            disabled={!curProduct}
            className="flex items-center gap-1.5"
          >
            <IconPrint className="w-4 h-4" /> Print Barcode Stickers
          </Button>
          <Button
            onClick={handleSaveMatrix}
            disabled={saving || loading}
            className="bg-indigo-600 hover:bg-indigo-700 text-white"
          >
            {saving ? 'Saving Matrix...' : 'Save Matrix Grid'}
          </Button>
        </div>
      </div>

      {/* Preset Pickers */}
      <div className="card p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2">
          <span className="font-bold text-gray-700 dark:text-gray-300">Industry Presets:</span>
          {Object.entries(PRESETS).map(([key, p]) => (
            <button
              key={key}
              type="button"
              onClick={() => applyPreset(key)}
              className="px-2.5 py-1.5 rounded-lg border border-gray-200 dark:border-white/10 hover:bg-gray-100 dark:hover:bg-white/5 font-medium transition"
            >
              {p.label}
            </button>
          ))}
        </div>

        {/* Quick Add Custom Size & Color */}
        <div className="flex items-center gap-3">
          <form onSubmit={handleAddSize} className="flex items-center gap-1">
            <Input
              value={newSize}
              onChange={(e) => setNewSize(e.target.value)}
              placeholder="+ Size (e.g. 42)"
              className="!w-24 !h-8 !text-xs"
            />
            <Button type="submit" variant="secondary" className="!h-8 !px-2 text-xs">
              <IconPlus className="w-3.5 h-3.5" />
            </Button>
          </form>
          <form onSubmit={handleAddColor} className="flex items-center gap-1">
            <Input
              value={newColor}
              onChange={(e) => setNewColor(e.target.value)}
              placeholder="+ Color (e.g. Maroon)"
              className="!w-32 !h-8 !text-xs"
            />
            <Button type="submit" variant="secondary" className="!h-8 !px-2 text-xs">
              <IconPlus className="w-3.5 h-3.5" />
            </Button>
          </form>
        </div>
      </div>

      {/* Select Product */}
      <div className="bg-white dark:bg-neutral-800 p-4 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm flex flex-wrap items-center gap-4">
        <div className="w-80">
          <label className="block text-xs font-semibold text-gray-500 dark:text-gray-400 mb-1">
            Select Product (Shirt, Suit, Pant, Abaya, Kurta, Shoes):
          </label>
          <Select value={selectedProduct} onChange={(e) => setSelectedProduct(e.target.value)}>
            {products.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} {p.category ? `(${p.category})` : ''} - Base: {fmtRs(p.sale_rate)}
              </option>
            ))}
          </Select>
        </div>
        {curProduct && (
          <div className="flex items-center gap-4 text-xs text-gray-600 dark:text-gray-300 bg-gray-50 dark:bg-neutral-700/50 p-2.5 rounded-lg flex-1">
            <span>Category: <strong>{curProduct.category || 'Apparel'}</strong></span>
            <span>Base Sale Price: <strong>{fmtRs(curProduct.sale_rate)}</strong></span>
            <span>Matrix Total (live): <strong>{matrixTotal(matrixData)} pcs</strong></span>
            <span>Saved Product Stock: <strong>{effectiveStock(curProduct)} pcs</strong></span>
          </div>
        )}
      </div>

      {/* 2D Matrix Table */}
      <div className="bg-white dark:bg-neutral-800 rounded-xl border border-gray-200 dark:border-neutral-700 shadow-sm overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="bg-gray-50 dark:bg-neutral-900 border-b border-gray-200 dark:border-neutral-700">
              <th className="p-3 font-bold text-gray-700 dark:text-gray-300 w-36 border-r border-gray-200 dark:border-neutral-700">
                Color \ Size
              </th>
              {sizes.map((s) => (
                <th
                  key={s}
                  className="p-3 font-bold text-center border-r border-gray-200 dark:border-neutral-700 min-w-[125px]"
                >
                  <div className="flex items-center justify-center gap-1">
                    <span>Size {s}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveSize(s)}
                      className="text-gray-400 hover:text-red-600 text-[10px] font-bold px-1"
                      title="Remove size"
                    >
                      ×
                    </button>
                  </div>
                </th>
              ))}
              <th className="p-3 font-bold text-center min-w-[70px] bg-indigo-50/60 dark:bg-indigo-950/30">
                Row Total
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-neutral-700">
            {colors.map((color) => (
              <tr key={color} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/50">
                <td className="p-3 font-bold text-gray-900 dark:text-white bg-gray-50/50 dark:bg-neutral-900/50 border-r border-gray-200 dark:border-neutral-700">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-gray-300 shadow-xs"
                        style={{
                          backgroundColor:
                            color.toLowerCase().includes('white') ? '#FFFFFF'
                            : color.toLowerCase().includes('navy') ? '#000080'
                            : color.toLowerCase().includes('khaki') ? '#F0E68C'
                            : color.toLowerCase().includes('sky') ? '#87CEEB'
                            : color.toLowerCase().includes('black') ? '#111111'
                            : color.toLowerCase().includes('red') ? '#DC2626'
                            : color.toLowerCase().includes('green') ? '#16A34A'
                            : color.toLowerCase().includes('maroon') ? '#800000'
                            : color.toLowerCase().includes('beige') ? '#F5F5DC'
                            : color.toLowerCase().includes('brown') ? '#8B4513'
                            : '#808080',
                        }}
                      />
                      <span>{color}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveColor(color)}
                      className="text-gray-400 hover:text-red-600 text-[11px] font-bold px-1"
                      title="Remove color"
                    >
                      ×
                    </button>
                  </div>
                </td>

                {sizes.map((size) => {
                  const key = matrixKey(size, color);
                  const cell = matrixData[key] || { stock_qty: '', additional_price: '', barcode: '' };
                  const hasStock = Number(cell.stock_qty) > 0;
                  return (
                    <td
                      key={size}
                      className={cx(
                        'p-2 border-r border-gray-200 dark:border-neutral-700 last:border-r-0',
                        hasStock ? 'bg-indigo-50/30 dark:bg-indigo-950/20' : ''
                      )}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-gray-400 w-7">Qty:</span>
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={cell.stock_qty}
                            onChange={(e) => updateCell(size, color, 'stock_qty', e.target.value)}
                            className="w-full px-1.5 py-0.5 text-center font-bold border border-gray-200 dark:border-neutral-700 rounded bg-white dark:bg-neutral-800 focus:ring-1 focus:ring-indigo-500"
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <span className="text-[10px] text-gray-400 w-7">+Rs:</span>
                          <input
                            type="number"
                            min="0"
                            placeholder="0"
                            value={cell.additional_price}
                            onChange={(e) => updateCell(size, color, 'additional_price', e.target.value)}
                            className="w-full px-1.5 py-0.5 text-center text-[10px] border border-gray-200 dark:border-neutral-700 rounded bg-white dark:bg-neutral-800"
                          />
                        </div>
                        <input
                          type="text"
                          placeholder="Barcode"
                          value={cell.barcode}
                          onChange={(e) => updateCell(size, color, 'barcode', e.target.value)}
                          className="w-full px-1 py-0.5 text-[9px] font-mono text-center border border-dashed border-gray-200 dark:border-neutral-700 rounded bg-transparent"
                        />
                      </div>
                    </td>
                  );
                })}
                <td className="p-2 text-center font-black font-mono bg-indigo-50/60 dark:bg-indigo-950/30">
                  {sizes.reduce((sum, s) => sum + (Number(matrixData[matrixKey(s, color)]?.stock_qty) || 0), 0)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-gray-50 dark:bg-neutral-900 border-t border-gray-200 dark:border-neutral-700">
              <td className="p-3 font-bold border-r border-gray-200 dark:border-neutral-700">Size Total</td>
              {sizes.map((s) => (
                <td key={s} className="p-2 text-center font-black font-mono border-r border-gray-200 dark:border-neutral-700">
                  {colors.reduce((sum, c) => sum + (Number(matrixData[matrixKey(s, c)]?.stock_qty) || 0), 0)}
                </td>
              ))}
              <td className="p-2 text-center font-black font-mono bg-indigo-100/70 dark:bg-indigo-900/40">
                {matrixTotal(matrixData)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {/* Barcode Sticker Generator Modal */}
      <Modal
        open={labelModalOpen}
        onClose={() => setLabelModalOpen(false)}
        title="Print Garment / Shoe Barcode Stickers (Candela Style)"
        wide
      >
        <div className="space-y-4">
          <style>{`
            @media print {
              body * { visibility: hidden !important; }
              #barcode-sticker-sheet, #barcode-sticker-sheet * { visibility: visible !important; }
              #barcode-sticker-sheet {
                position: fixed !important;
                left: 0 !important;
                top: 0 !important;
                width: 100vw !important;
                margin: 0 !important;
                padding: 5mm !important;
                background: white !important;
                color: black !important;
                display: flex !important;
                flex-wrap: wrap !important;
                gap: 4mm !important;
              }
            }
          `}</style>

          <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-gray-50 dark:bg-neutral-800 rounded-xl text-xs">
            <div className="flex items-center gap-3">
              <label className="font-semibold text-gray-700 dark:text-gray-300">Stickers to Print:</label>
              <select
                value={labelSelection}
                onChange={(e) => setLabelSelection(e.target.value)}
                className="px-2 py-1 border rounded bg-white dark:bg-neutral-700"
              >
                <option value="with_stock">Print as per Stock Quantity ({printItems.length} labels)</option>
                <option value="all">Fixed copies for all variants</option>
              </select>
              {labelSelection === 'all' && (
                <div className="flex items-center gap-1">
                  <span>Qty each:</span>
                  <input
                    type="number"
                    min="1"
                    value={labelQty}
                    onChange={(e) => setLabelQty(Math.max(1, Number(e.target.value)))}
                    className="w-14 px-1.5 py-0.5 border rounded text-center"
                  />
                </div>
              )}
            </div>

            <div className="font-bold text-gray-900 dark:text-gray-100">
              Total Labels: {printItems.length}
            </div>
          </div>

          {/* Sticker Preview Sheet */}
          <div
            id="barcode-sticker-sheet"
            className="max-h-[500px] overflow-y-auto p-4 bg-gray-100 dark:bg-neutral-900 rounded-xl border flex flex-wrap gap-3 justify-center"
          >
            {printItems.length === 0 ? (
              <div className="p-8 text-center text-gray-500">
                No items with stock found to print stickers. Enter stock in the grid first or select "Fixed copies for all variants".
              </div>
            ) : (
              printItems.map((item, idx) => (
                <div
                  key={idx}
                  className="w-[185px] h-[105px] p-2 bg-white text-gray-950 border border-gray-400 rounded shadow-xs flex flex-col justify-between text-center select-none"
                  style={{ pageBreakInside: 'avoid' }}
                >
                  <div>
                    <div className="font-black text-[9px] uppercase tracking-wide truncate">
                      {storeCfg.school_name || storeCfg.store_name || 'RETAIL APPAREL'}
                    </div>
                    <div className="font-bold text-[10px] text-gray-900 truncate leading-tight">
                      {item.productName}
                    </div>
                    <div className="flex justify-between items-center text-[9px] font-bold px-1 mt-0.5">
                      <span className="bg-gray-100 px-1 rounded border border-gray-200">Size: {item.size}</span>
                      <span className="bg-gray-100 px-1 rounded border border-gray-200">{item.color}</span>
                    </div>
                  </div>

                  {/* Pseudo Barcode Lines */}
                  <div className="my-1 flex flex-col items-center">
                    <div className="flex items-center justify-center gap-0.5 h-6 w-36 overflow-hidden">
                      {Array.from({ length: 34 }).map((_, i) => (
                        <div
                          key={i}
                          className="bg-black"
                          style={{
                            width: (i % 3 === 0 || i % 5 === 0) ? 2.5 : 1,
                            height: '100%',
                          }}
                        />
                      ))}
                    </div>
                    <div className="font-mono text-[8px] tracking-wider text-gray-800">
                      {item.barcode}
                    </div>
                  </div>

                  <div className="font-black text-[11px] text-gray-950 border-t border-dashed border-gray-300 pt-0.5">
                    {fmtRs(item.price)}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setLabelModalOpen(false)}>
              Close
            </Button>
            <Button
              onClick={() => window.print()}
              disabled={printItems.length === 0}
              className="bg-indigo-600 hover:bg-indigo-700 text-white flex items-center gap-1.5"
            >
              <IconPrint className="w-4 h-4" /> Print {printItems.length} Stickers
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
