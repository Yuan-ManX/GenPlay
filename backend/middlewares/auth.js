// The studio is a single trusted workspace. Apply the same access checks to
// HTTP and socket handshakes. The development proxy must also stay local.
import config from '../config/index.js';

export function accessStatus(headers, key = process.env.API_KEY || '', origin = config.frontendOrigin) {
  const host = headers.host?.toLowerCase() || '';
  const local = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host);
  if (!key && !local) return 403;
  const studio = headers.origin === origin || (origin === 'http://localhost:4399' &&
    headers.origin === 'http://127.0.0.1:4399');
  if (headers.origin && !studio &&
      !(local && ['http://'+host,'https://'+host].includes(headers.origin))) return 403;
  if (headers['sec-fetch-site'] === 'cross-site' && !studio) return 403;
  if (key && headers.authorization !== 'Bearer ' + key) return 401;
  return 0;
}

export function authGuard(req, res, next) {
  const status = accessStatus(req.headers);
  if (status) return res.status(status).json({ok:false,error:'未授权访问'});
  next();
}
