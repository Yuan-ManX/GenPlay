// No raw URLs, request bodies, addresses, session identifiers or headers.
export function requestLogger(req, res, next) {
  const start = Date.now();
  res.on('finish', () => {
    console.log(`[request] ${req.method} ${res.statusCode} ${Date.now() - start}ms`);
  });
  next();
}
