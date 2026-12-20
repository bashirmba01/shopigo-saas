// Pure variant logic shared by Products, UniformMatrix, Alerts and Sales.
// A product variant is { id, variant_name, size, color, price,
// wholesale_price, stock_qty, barcode }. The cloud product_variants table
// persists variant_name/price/stock_qty/barcode, so size+color are encoded
// into variant_name ("M / Black") to survive a cloud round-trip; the
// structured size/color/wholesale_price fields are still sent for offline
// and future backends that store them.

const SIZE_CANON = {
  SMALL: 'S',
  MEDIUM: 'M',
  LARGE: 'L',
  'EXTRA SMALL': 'XS',
  XSMALL: 'XS',
  'EXTRA LARGE': 'XL',
  XXL: '2XL',
  XXXL: '3XL',
  XXXXL: '4XL',
  XXXXXL: '5XL',
};

const APPAREL_ORDER = ['XS', 'S', 'M', 'L', 'XL', '2XL', '3XL', '4XL', '5XL'];

export function normalizeSize(size) {
  const raw = String(size ?? '').trim().replace(/\s+/g, ' ');
  if (!raw) return '';
  const upper = raw.toUpperCase();
  if (SIZE_CANON[upper]) return SIZE_CANON[upper];
  // Apparel/numeric sizes canonicalise to upper case ("xl" -> "XL"); free
  // labels like grocery weights ("500g", "1 kg") keep their typed case.
  if (APPAREL_ORDER.includes(upper) || /^\d{1,3}$/.test(upper)) return upper;
  return raw;
}

export function normalizeColor(color) {
  const raw = String(color ?? '').trim().replace(/\s+/g, ' ');
  if (!raw) return '';
  return raw
    .split(' ')
    .map((w) => (w ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : w))
    .join(' ');
}

function isSizeLike(s) {
  const v = normalizeSize(s);
  if (!v) return false;
  if (APPAREL_ORDER.includes(v)) return true;
  if (/^\d{1,3}$/.test(v)) return true; // pants 28-40, shoes 38-45, uniform 24-38
  return false;
}

function isColorLike(s) {
  const v = String(s ?? '').trim();
  return /^[A-Za-z][A-Za-z ]*$/.test(v);
}

export function composeVariantName({ variant_name, size, color } = {}) {
  const s = normalizeSize(size);
  const c = normalizeColor(color);
  const n = String(variant_name ?? '').trim();
  if (s && c) return `${s} / ${c}`;
  if (s || c) return n || s || c;
  return n;
}

export function parseVariantName(name) {
  const n = String(name ?? '').trim();
  if (!n) return { size: '', color: '' };
  // "M / Black"
  const slash = n.split(/\s*\/\s*/);
  if (slash.length === 2 && isSizeLike(slash[0]) && isColorLike(slash[1])) {
    return { size: normalizeSize(slash[0]), color: normalizeColor(slash[1]) };
  }
  // "Small (White)" — parenthetical colour only when it really looks like one
  // (grocery labels like "1 kg (ایک کلو)" must not parse as size/colour).
  const paren = n.match(/^(.+?)\s*\((.+)\)$/);
  if (paren && isSizeLike(paren[1]) && isColorLike(paren[2])) {
    return { size: normalizeSize(paren[1]), color: normalizeColor(paren[2]) };
  }
  // "Shade #01 — Ruby Red"
  const dash = n.split(/\s*[—–-]\s*/);
  if (dash.length === 2 && isColorLike(dash[1])) {
    const m = dash[0].match(/#?\s*(\d{1,3})\s*$/);
    if (m) return { size: m[1], color: normalizeColor(dash[1]) };
  }
  return { size: '', color: '' };
}

export function variantSizeColor(v) {
  const size = normalizeSize(v?.size);
  const color = normalizeColor(v?.color);
  if (size || color) return { size, color };
  return parseVariantName(v?.variant_name);
}

export function variantDisplayName(v) {
  const n = String(v?.variant_name ?? '').trim();
  if (n) return n;
  return composeVariantName(v || {});
}

const clampNonNeg = (x) => {
  const n = Number(x);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

export function variantStockTotal(variants) {
  return (Array.isArray(variants) ? variants : []).reduce(
    (sum, v) => sum + clampNonNeg(v?.stock_qty),
    0
  );
}

export function hasVariants(product) {
  return Array.isArray(product?.variants) && product.variants.length > 0;
}

// POS sales decrement variant stock only, so a variant product's own
// stock_qty goes stale; the honest product stock is the variant sum.
export function effectiveStock(product) {
  if (hasVariants(product)) return variantStockTotal(product.variants);
  return clampNonNeg(product?.stock_qty);
}

export function effectiveStockStatus(product) {
  const qty = effectiveStock(product);
  const min = Number(product?.min_stock) || 0;
  if (qty <= 0) return 'out';
  if (qty <= min) return 'low';
  return 'ok';
}

export function variantPriceRange(product) {
  if (!hasVariants(product)) return null;
  const base = clampNonNeg(product?.sale_rate);
  const prices = product.variants.map((v) => {
    const p = Number(v?.price);
    return Number.isFinite(p) && p > 0 ? p : base;
  });
  return { min: Math.min(...prices), max: Math.max(...prices) };
}

export function normalizeVariantInput(v) {
  const { size, color } = variantSizeColor(v || {});
  const out = {
    variant_name: composeVariantName({ variant_name: v?.variant_name, size, color }),
    size,
    color,
    price: clampNonNeg(v?.price),
    wholesale_price: clampNonNeg(v?.wholesale_price),
    stock_qty: clampNonNeg(v?.stock_qty),
  };
  if (v?.id) out.id = v.id;
  if (v?.barcode) out.barcode = String(v.barcode);
  return out;
}

export function findDuplicateVariantNames(variants) {
  const seen = new Map();
  const dups = [];
  (Array.isArray(variants) ? variants : []).forEach((v) => {
    const name = composeVariantName(v || {}).toLowerCase();
    if (!name) return;
    if (seen.has(name)) dups.push(name);
    else seen.set(name, true);
  });
  return [...new Set(dups)];
}

export function buildSizeColorVariants(sizes, colors, existing = []) {
  const taken = new Set(
    (Array.isArray(existing) ? existing : []).map((v) =>
      composeVariantName(v || {}).toLowerCase()
    )
  );
  const out = [];
  (sizes || []).forEach((s) => {
    (colors || []).forEach((c) => {
      const size = normalizeSize(s);
      const color = normalizeColor(c);
      if (!size || !color) return;
      const variant_name = composeVariantName({ size, color });
      if (taken.has(variant_name.toLowerCase())) return;
      taken.add(variant_name.toLowerCase());
      out.push({ variant_name, size, color, price: '', wholesale_price: '', stock_qty: '0' });
    });
  });
  return out;
}

// One row per low/out variant (variant name + its own stock), plus a
// product-level row for products without variants. A variant is flagged
// when its stock is at or below the product's min_stock threshold
// (min_stock 0 still flags out-of-stock variants at 0).
export function lowStockRows(products) {
  const rows = [];
  (Array.isArray(products) ? products : []).forEach((p) => {
    if (!p || p.is_active === false) return;
    const threshold = Number(p.min_stock) || 0;
    const total = effectiveStock(p);
    if (hasVariants(p)) {
      p.variants.forEach((v) => {
        const stock = clampNonNeg(v?.stock_qty);
        if (stock <= threshold) {
          const { size, color } = variantSizeColor(v);
          rows.push({
            product_id: p.id,
            product_name: p.name || '',
            variant_id: v?.id ?? null,
            variant_name: variantDisplayName(v),
            size,
            color,
            stock,
            threshold,
            status: stock <= 0 ? 'out' : 'low',
            product_total: total,
            has_variants: true,
          });
        }
      });
    } else {
      const stock = clampNonNeg(p.stock_qty);
      if (stock <= threshold) {
        rows.push({
          product_id: p.id,
          product_name: p.name || '',
          variant_id: null,
          variant_name: '',
          size: '',
          color: '',
          stock,
          threshold,
          status: stock <= 0 ? 'out' : 'low',
          product_total: total,
          has_variants: false,
        });
      }
    }
  });
  return rows.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'out' ? -1 : 1;
    if (a.stock !== b.stock) return a.stock - b.stock;
    return String(a.product_name).localeCompare(String(b.product_name));
  });
}

// ---- size x colour matrix ----

export function matrixKey(size, color) {
  return `${normalizeSize(size)}||${normalizeColor(color)}`;
}

export function parseMatrixKey(key) {
  const idx = String(key ?? '').indexOf('||');
  if (idx < 0) return { size: '', color: '' };
  return { size: String(key).slice(0, idx), color: String(key).slice(idx + 2) };
}

export function sortSizes(sizes) {
  const rank = (s) => {
    const v = normalizeSize(s);
    if (/^\d+$/.test(v)) return [0, Number(v), ''];
    const i = APPAREL_ORDER.indexOf(v);
    if (i >= 0) return [1, i, ''];
    return [2, 0, v];
  };
  return [...new Set((sizes || []).map(normalizeSize).filter(Boolean))].sort((a, b) => {
    const ra = rank(a);
    const rb = rank(b);
    if (ra[0] !== rb[0]) return ra[0] - rb[0];
    if (ra[1] !== rb[1]) return ra[1] - rb[1];
    return ra[2].localeCompare(rb[2]);
  });
}

export function sortColors(colors) {
  return [...new Set((colors || []).map(normalizeColor).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b)
  );
}

// Normalise raw matrix rows ({size,color,stock_qty,additional_price,
// barcode,sku}) into a keyed map; duplicate size/colour rows (e.g. "xl" vs
// "XL", "navy blue" vs "Navy Blue") merge by summing stock.
export function matrixRowsToMap(rows) {
  const map = {};
  const sizeSet = new Set();
  const colorSet = new Set();
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    const size = normalizeSize(row?.size);
    const color = normalizeColor(row?.color);
    if (!size || !color) return;
    const key = matrixKey(size, color);
    const prev = map[key];
    map[key] = {
      stock_qty: clampNonNeg(prev?.stock_qty) + clampNonNeg(row?.stock_qty),
      additional_price: row?.additional_price ?? prev?.additional_price ?? 0,
      barcode: row?.barcode || prev?.barcode || '',
      sku: row?.sku || prev?.sku || '',
    };
    sizeSet.add(size);
    colorSet.add(color);
  });
  return { map, sizes: sortSizes([...sizeSet]), colors: sortColors([...colorSet]) };
}

// Products created in the Products screen carry "Size / Colour" variants but
// no matrix rows; derive matrix cells from them so the grid is not empty.
export function variantsToMatrixCells(product) {
  const base = clampNonNeg(product?.sale_rate);
  const cells = [];
  (Array.isArray(product?.variants) ? product.variants : []).forEach((v) => {
    const { size, color } = variantSizeColor(v);
    if (!size || !color) return;
    const price = Number(v?.price);
    cells.push({
      size,
      color,
      stock_qty: clampNonNeg(v?.stock_qty),
      additional_price: Number.isFinite(price) && price > base ? price - base : 0,
      barcode: v?.barcode || '',
      sku: v?.sku || '',
    });
  });
  return cells;
}

export function matrixTotal(matrixData) {
  return Object.values(matrixData || {}).reduce(
    (sum, cell) => sum + clampNonNeg(cell?.stock_qty),
    0
  );
}

// Every known cell is sent on save — including explicit zeros — so clearing
// a cell (or removing a size/colour axis, which zeroes its cells) persists
// instead of the old stock reappearing on reload.
export function buildMatrixSaveCells(matrixData, productId) {
  return Object.entries(matrixData || {}).map(([key, cell]) => {
    const { size, color } = parseMatrixKey(key);
    const stock = clampNonNeg(cell?.stock_qty);
    return {
      size,
      color,
      stock_qty: stock,
      additional_price: clampNonNeg(cell?.additional_price),
      barcode:
        cell?.barcode ||
        (stock > 0 ? `${productId}-${size}-${color.slice(0, 3).toUpperCase()}` : ''),
      sku: cell?.sku || `SKU-${size}-${color.slice(0, 3)}`,
    };
  });
}

// ---- sales returns ----

// Refund per unit must reflect what the customer actually paid: line
// discounts spread over the sold qty, not the gross rate.
export function effectiveReturnRate(line) {
  const qty = Number(line?.qty) || 0;
  const amount = line?.amount;
  let rate;
  if (amount !== undefined && amount !== null && qty > 0) {
    rate = Number(amount) / qty;
  } else {
    rate = (Number(line?.rate) || 0) - (qty > 0 ? (Number(line?.line_discount) || 0) / qty : 0);
  }
  if (!Number.isFinite(rate) || rate < 0) rate = 0;
  return Math.round(rate * 100) / 100;
}

export function returnLineFromSaleItem(it, idx) {
  const soldQty = Number(it?.qty) || 0;
  const alreadyReturned = Number(it?.returned_qty) || 0;
  const { size, color } = variantSizeColor(it || {});
  return {
    line_index: idx,
    product_id: it?.product_id,
    variant_id: it?.variant_id || null,
    picked_variant_id: it?.variant_id || '',
    variant_name: it?.variant_name || composeVariantName({ size, color }),
    size,
    color,
    name: it?.name || it?.product_name || 'Item',
    sold_qty: soldQty,
    returned_qty: alreadyReturned,
    max_qty: Math.max(0, soldQty - alreadyReturned),
    qty: 0,
    rate: Number(it?.rate) || 0,
    refund_rate: effectiveReturnRate(it || {}),
    serial_no: it?.serial_no || '',
    condition: 'good',
    exchange_variant_id: '',
  };
}
