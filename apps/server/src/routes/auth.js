import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { User } from '../models/User.js';
import { config } from '../config.js';

const router = Router();
const credentials = z.object({ nickname: z.string().trim().min(3).max(24).regex(/^[\p{L}\p{N}_-]+$/u), password: z.string().min(8).max(128) });
const secret = () => config.jwtSecret || 'development-only-change-me';
const issueToken = (user) => jwt.sign({ sub: user.id, nickname: user.nickname }, secret(), { expiresIn: '7d' });

router.post('/register', async (req, res, next) => {
  try {
    const parsed = credentials.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid nickname or password' });
    const nickname = parsed.data.nickname;
    if (await User.exists({ nickname })) return res.status(409).json({ error: 'Nickname is already taken' });
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await User.create({ nickname, passwordHash });
    return res.status(201).json({ token: issueToken(user), user: { id: user.id, nickname: user.nickname, profile: user.profile } });
  } catch (error) { return next(error); }
});

router.post('/login', async (req, res, next) => {
  try {
    const parsed = credentials.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid nickname or password' });
    const user = await User.findOne({ nickname: parsed.data.nickname }).select('+passwordHash');
    if (!user || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) return res.status(401).json({ error: 'Incorrect nickname or password' });
    return res.json({ token: issueToken(user), user: { id: user.id, nickname: user.nickname, profile: user.profile } });
  } catch (error) { return next(error); }
});

export default router;
