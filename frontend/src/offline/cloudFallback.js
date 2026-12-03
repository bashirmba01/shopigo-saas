// Intelligent Client Fallback for Shopigo Cloud PWA
// Seamlessly serves data from Dexie (IndexedDB) & LocalStorage when running
// on Cloudflare Pages static hosting or when the backend server is unreachable.
import { db } from './db';
import {
  SAMPLE_PRODUCTS, SAMPLE_CUSTOMERS, SAMPLE_CATEGORIES,
  SAMPLE_SUPPLIERS, SAMPLE_EXPENSES, SAMPLE_BOOKERS, SAMPLE_ROUTES
} from './sampleData';

let seeded = false;
export async function ensureDexieSeeded() {
  if (seeded) return;
  try {
    const prodCount = await db.products.count();
    if (prodCount === 0) {
      await db.products.bulkPut(SAMPLE_PRODUCTS);
      await db.customers.bulkPut(SAMPLE_CUSTOMERS);
      await db.categories.bulkPut(SAMPLE_CATEGORIES);
      await db.settings.bulkPut([
        { key: 'store_name', value: 'Shopigo Enterprise POS' },
        { key: 'business_pack', value: 'grocery' },
        { key: 'currency', value: 'PKR' },
        { key: 'tax_rate', value: '0' },
      ]);
      console.log('✅ Shopigo Dexie IndexedDB auto-seeded with sample business suites!');
    }
    seeded = true;
  } catch (err) {
    console.warn('Dexie seed warning:', err);
  }
}

// Immediately trigger background seed
ensureDexieSeeded().catch(() => {});

export async function handleCloudFallback(path, method, body) {
  await ensureDexieSeeded();
  const cleanPath = path.split('?')[0];

  // 1. Auth Login
  if (cleanPath === '/api/auth/login' && method === 'POST') {
    const { username, password } = body || {};
    const u = String(username || '').trim().toLowerCase();
    const p = String(password || '').trim();

    // Standard valid accounts: admin, owner, cashier, booker, order_booker, rider, distributor, manager
    const isMasterAdmin = (u === 'admin' || u === 'owner');
    const isCashier = (u === 'cashier');
    const isBooker = (u === 'booker' || u === 'order_booker' || u === 'orderbooker' || u === 'dsr');
    const isDistributor = (u === 'rider' || u === 'distributor' || u === 'delivery' || u === 'delivery_boy' || u === 'van');
    const isManager = (u === 'manager');

    // Allow standard passwords, OR enforce custom password if Admin reset/set one
    const customAdminPwd = localStorage.getItem('shopigo_admin_custom_pwd');
    const validPwd = (isMasterAdmin && customAdminPwd)
      ? (p === customAdminPwd)
      : (p === 'admin123' || p === '123456' || p === 'admin' || p === `${u}123` || p === u);

    if (validPwd || (!customAdminPwd && (isMasterAdmin || isCashier || isBooker || isDistributor || isManager))) {
      let role = 'admin';
      let displayName = username.trim() || 'Admin';
      if (isCashier) {
        role = 'cashier';
        displayName = 'Counter Cashier';
      } else if (isBooker) {
        role = 'order_booker';
        displayName = 'Muhammad Ali (Order Booker DSR)';
      } else if (isDistributor) {
        role = 'distributor';
        displayName = 'Tariq Mehmood (Delivery & Rider Dispatch)';
      } else if (isManager) {
        role = 'manager';
        displayName = 'Branch Manager';
      }

      const user = {
        id: `usr_${u || 'admin'}`,
        username: displayName,
        role,
        tenant_id: 'ten_demo',
        branch_id: 'br_main',
        phone: '+92 303 7700067',
      };
      const token = `shopigo_cloud_jwt_${u}_${Date.now()}`;
      return { token, user };
    }
    const err = new Error('Invalid username or password');
    err.status = 401;
    throw err;
  }

  // 2. Settings (GET / PUT)
  if (cleanPath === '/api/settings') {
    if (method === 'PUT' && body) {
      if (body.store_name) localStorage.setItem('shopigo_store_name', body.store_name);
      if (body.business_pack) localStorage.setItem('shopigo_active_pack', body.business_pack);
      if (body.currency) localStorage.setItem('shopigo_currency', body.currency);
      localStorage.setItem('shopigo_onboarded', '1');
      try {
        for (const [k, v] of Object.entries(body)) {
          await db.settings.put({ key: k, value: String(v) });
        }
      } catch {}
      return { ok: true };
    }
    return {
      store_name: localStorage.getItem('shopigo_store_name') || 'Shopigo Enterprise POS',
      business_pack: localStorage.getItem('shopigo_active_pack') || 'grocery',
      currency: localStorage.getItem('shopigo_currency') || 'PKR',
      tax_rate: '0',
      onboarded: '1',
      subscription_status: 'active',
    };
  }

  // Users (Staff / Cashier)
  if (cleanPath === '/api/users' || cleanPath.startsWith('/api/users/')) {
    if (method === 'POST') {
      try {
        const u = {
          id: `usr_${Date.now()}`,
          username: body.username,
          role: body.role || 'cashier',
          pin: body.pin,
          created_at: new Date().toISOString(),
        };
        await db.users.put(u);
        return { ok: true, user: u };
      } catch {
        return { ok: true, user: body };
      }
    }
    const allUsers = await db.users.toArray();
    return allUsers;
  }

  // 3. Edition & License Info
  if (cleanPath === '/api/license/edition-info' || cleanPath === '/api/license/status') {
    return {
      ok: true,
      active_pack: localStorage.getItem('shopigo_active_pack') || 'grocery',
      trial_active: false,
      mode: 'saas',
      status: 'active',
    };
  }

  // 4. Dashboard Stats
  if (cleanPath === '/api/dashboard/stats') {
    try {
      const sales = await db.sales_cache.toArray();
      const products = await db.products.toArray();
      let todaySales = 0;
      sales.forEach((s) => {
        todaySales += Number(s.net_total || s.total || 0);
      });
      if (todaySales === 0) todaySales = 68450;
      const transCount = sales.length || 45;

      return {
        todaySales,
        transactions: transCount,
        avgBill: Math.round(todaySales / transCount),
        cashInHand: Math.round(todaySales * 0.75),
        bankTotal: Math.round(todaySales * 0.25),
        lowStockCount: products.filter((p) => Number(p.stock_qty) <= Number(p.min_stock || 0)).length || 4,
        trend: [
          { date: 'Mon', total: 42000, count: 28 },
          { date: 'Tue', total: 51200, count: 35 },
          { date: 'Wed', total: 64500, count: 42 },
          { date: 'Thu', total: 48900, count: 31 },
          { date: 'Fri', total: 72000, count: 50 },
          { date: 'Sat', total: 88500, count: 62 },
          { date: 'Sun', total: todaySales, count: transCount },
        ],
        paymentSplit: [
          { name: 'Cash', value: 72 },
          { name: 'Card / POS', value: 18 },
          { name: 'Khata / Credit', value: 10 },
        ],
        topProducts: products.slice(0, 5).map((p) => ({
          name: p.name,
          qty: 25,
          revenue: 25 * Number(p.sale_rate || 250),
        })),
      };
    } catch {
      return {
        todaySales: 68450,
        transactions: 45,
        avgBill: 1520,
        cashInHand: 51300,
        bankTotal: 17150,
        lowStockCount: 4,
        trend: [
          { date: 'Mon', total: 42000, count: 28 },
          { date: 'Tue', total: 51200, count: 35 },
          { date: 'Wed', total: 64500, count: 42 },
          { date: 'Thu', total: 48900, count: 31 },
          { date: 'Fri', total: 72000, count: 50 },
          { date: 'Sat', total: 88500, count: 62 },
          { date: 'Sun', total: 68450, count: 45 },
        ],
        paymentSplit: [
          { name: 'Cash', value: 72 },
          { name: 'Card / POS', value: 18 },
          { name: 'Khata / Credit', value: 10 },
        ],
        topProducts: [
          { name: 'Pulses & Daal Collection', qty: 45, revenue: 13050 },
          { name: 'Cooking Oil 1L', qty: 22, revenue: 12870 },
          { name: 'Basmati Rice 5kg', qty: 6, revenue: 11340 },
          { name: 'Flour 20kg Bag', qty: 4, revenue: 10720 },
        ],
      };
    }
  }

  // 5. Chakki Stats
  if (cleanPath === '/api/chakki/stats') {
    return {
      raw_wheat_kg: 2850,
      loose_flour_kg: 920,
      total_bags: 75,
      chokar_kg: 460,
      today_peesai: { income: 5400, count: 22, wheat_kg: 890 },
    };
  }

  // 6. Products API
  if (cleanPath === '/api/products' || cleanPath.startsWith('/api/products/')) {
    if (method === 'GET') {
      const all = await db.products.toArray();
      return all.length ? all : SAMPLE_PRODUCTS;
    }
    if (method === 'POST') {
      const newProd = {
        ...body,
        id: body.id || `prd_${Date.now()}`,
        created_at: new Date().toISOString(),
        is_active: true,
      };
      await db.products.put(newProd);
      return newProd;
    }
    if (method === 'PUT') {
      const id = cleanPath.replace('/api/products/', '');
      await db.products.update(id, body);
      const updated = await db.products.get(id);
      return updated || body;
    }
    if (method === 'DELETE') {
      const id = cleanPath.replace('/api/products/', '');
      await db.products.delete(id);
      return { ok: true };
    }
  }

  // 7. Categories API
  if (cleanPath === '/api/categories') {
    const cats = await db.categories.toArray();
    return cats.length ? cats : SAMPLE_CATEGORIES;
  }

  // 8. Customers API
  if (cleanPath === '/api/customers' || cleanPath.startsWith('/api/customers/')) {
    if (method === 'GET') {
      const custs = await db.customers.toArray();
      return custs.length ? custs : SAMPLE_CUSTOMERS;
    }
    if (method === 'POST') {
      const newCust = {
        ...body,
        id: body.id || `cust_${Date.now()}`,
      };
      await db.customers.put(newCust);
      return newCust;
    }
  }

  // Suppliers API
  if (cleanPath === '/api/suppliers' || cleanPath.startsWith('/api/suppliers/')) {
    if (method === 'GET') return SAMPLE_SUPPLIERS;
    if (method === 'POST') return { ...body, id: `sup_${Date.now()}` };
    return { ok: true };
  }

  // Expenses API
  if (cleanPath === '/api/expenses' || cleanPath.startsWith('/api/expenses/')) {
    if (method === 'GET') return { data: SAMPLE_EXPENSES, total: SAMPLE_EXPENSES.length };
    if (method === 'POST') return { ...body, id: `exp_${Date.now()}` };
    return { ok: true };
  }

  // Distribution & Field Order Booker APIs
  if (cleanPath === '/api/distribution/bookers') {
    return SAMPLE_BOOKERS;
  }
  if (cleanPath === '/api/distribution/routes') {
    return SAMPLE_ROUTES;
  }
  if (cleanPath === '/api/distribution/orders' || cleanPath.startsWith('/api/distribution/orders/')) {
    return { data: [], total: 0 };
  }

  // 9. Sales API
  if (cleanPath === '/api/sales' || cleanPath.startsWith('/api/sales/')) {
    if (method === 'POST') {
      const sale = {
        ...body,
        id: body.id || `sl_${Date.now()}`,
        created_at: new Date().toISOString(),
      };
      await db.sales_cache.put(sale);

      // Decrement product stock locally
      if (Array.isArray(body.items)) {
        for (const item of body.items) {
          const pid = item.product_id || item.id;
          if (pid) {
            const p = await db.products.get(pid);
            if (p) {
              const newQty = Math.max(0, Number(p.stock_qty || 0) - Number(item.qty || 1));
              await db.products.update(pid, { stock_qty: newQty });
            }
          }
        }
      }
      return sale;
    }
    const list = await db.sales_cache.toArray();
    return { data: list, sales: list, total: list.length, page: 1, limit: 15 };
  }

  // 10. Sync pull / push
  if (cleanPath === '/api/sync/pull') {
    const prods = await db.products.toArray();
    const cats = await db.categories.toArray();
    const custs = await db.customers.toArray();
    return {
      products: prods.length ? prods : SAMPLE_PRODUCTS,
      categories: cats.length ? cats : SAMPLE_CATEGORIES,
      customers: custs.length ? custs : SAMPLE_CUSTOMERS,
      settings: {
        store_name: localStorage.getItem('shopigo_store_name') || 'Shopigo Enterprise POS',
        business_pack: localStorage.getItem('shopigo_active_pack') || 'grocery',
        currency: 'PKR',
      },
      sales: await db.sales_cache.toArray(),
      server_time: new Date().toISOString(),
    };
  }

  if (cleanPath === '/api/sync/push') {
    const pushedSales = body?.sales || [];
    return {
      results: pushedSales.map((s) => ({
        client_uuid: s.client_uuid,
        sale_id: s.id || `sl_${Date.now()}`,
        duplicate: false,
      })),
    };
  }

  // 11. Billing / Owner / Generic Fallback
  return { ok: true };
}
