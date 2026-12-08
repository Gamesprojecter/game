import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    req.auth = jwt.verify(token, config.jwtSecret || 'development-only-change-me');
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
}
