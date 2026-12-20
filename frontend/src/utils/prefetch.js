// Route-chunk prefetch: hovering/focusing a nav item warms its lazy chunk
// so the click feels instant. Import() of an already-loaded module is a
// no-op, and failures are swallowed (the route load will retry on click).

const LOADERS = {
  '/pos': () => import('../pages/POS'),
  '/products': () => import('../pages/Products'),
  '/sales': () => import('../pages/Sales'),
  '/settings': () => import('../pages/Settings'),
  '/suppliers': () => import('../pages/Suppliers'),
  '/purchase-orders': () => import('../pages/PurchaseOrders'),
  '/customers': () => import('../pages/Customers'),
  '/staff': () => import('../pages/Staff'),
  '/reports': () => import('../pages/Reports'),
  '/day-close': () => import('../pages/DayClose'),
  '/expenses': () => import('../pages/Expenses'),
  '/expiry': () => import('../pages/Expiry'),
  '/alerts': () => import('../pages/Alerts'),
  '/chakki': () => import('../pages/Chakki'),
  '/uniform-matrix': () => import('../pages/UniformMatrix'),
  '/order-booker': () => import('../pages/FieldOrderBooker'),
  '/distribution': () => import('../pages/DistributionManager'),
  '/tables': () => import('../pages/Tables'),
  '/kds': () => import('../pages/KDS'),
  '/rooms': () => import('../pages/Rooms'),
  '/appointments': () => import('../pages/Appointments'),
  '/id-cards': () => import('../pages/IdCards'),
  '/classes': () => import('../pages/Classrooms'),
  '/timetable': () => import('../pages/Timetable'),
  '/students': () => import('../pages/Students'),
  '/attendance': () => import('../pages/Attendance'),
  '/exams': () => import('../pages/Exams'),
  '/fees': () => import('../pages/Fees'),
  '/hifz-diary': () => import('../pages/HifzDiary'),
  '/teacher-portal': () => import('../pages/TeacherPortal'),
  '/license': () => import('../pages/License'),
  '/editions': () => import('../pages/Editions'),
};

const warmed = new Set();

export function prefetchRoute(path) {
  const loader = LOADERS[path];
  if (!loader || warmed.has(path)) return;
  warmed.add(path);
  try {
    loader().catch(() => warmed.delete(path));
  } catch {
    warmed.delete(path);
  }
}

export function prefetchProps(path) {
  return {
    onMouseEnter: () => prefetchRoute(path),
    onFocus: () => prefetchRoute(path),
    onTouchStart: () => prefetchRoute(path),
  };
}
