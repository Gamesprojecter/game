import jwt from 'jsonwebtoken';
import { config } from '../config.js';

function bearer(req) {
  const header = req.headers.authorization || '';
  return header.startsWith('Bearer ') ? header.slice(7) : '';
}
export function requireAuth(req, res, next) {
  const token = bearer(req);
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try { req.auth = jwt.verify(token, config.jwtSecret); return next(); }
  catch { return res.status(401).json({ error: 'Invalid or expired session' }); }
}
export function requireBridgeAuth(req,res,next) {
  const token=bearer(req);
  if(!token)return res.status(401).json({error:'Bridge authorization required'});
  try {
    const claims=jwt.verify(token,config.jwtSecret);
    if(claims.purpose!=='model-bridge-upload'||!claims.sub) return res.status(403).json({error:'This token cannot upload bridge imports'});
    req.auth=claims;return next();
  } catch { return res.status(401).json({error:'Bridge token expired; reconnect from Fly World'}); }
}
