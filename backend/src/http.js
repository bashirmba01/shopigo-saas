// Async-safe Express router factory.
//
// Express 4 does not catch rejections from async route handlers / middleware,
// so every async function passed to the router is wrapped to forward errors to
// `next(err)` (the central error handler in index.js). Sync functions pass
// through unchanged in behavior.
//
// Usage:  import { newRouter } from '../http.js';
//         const router = newRouter();
//         router.get('/', async (req, res) => { ... });
import { Router as ExpressRouter } from 'express';

export function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function newRouter() {
  const router = ExpressRouter();
  for (const method of ['get', 'post', 'put', 'patch', 'delete', 'options', 'head', 'all', 'use']) {
    const original = router[method].bind(router);
    router[method] = (...args) =>
      original(
        ...args.map((a) => (typeof a === 'function' ? asyncHandler(a) : a))
      );
  }
  return router;
}
