import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
const patchSchema = z.object({
  avatarUrl: z.string().url().max(2048).optional(),
  bannerUrl: z.string().url().max(2048).optional(),
  background: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  modelId: z.string().max(120).optional(),
}).strict();

router.get('/me', requireAuth, async (req, res, next) => {
  try {
    const user = await User.findById(req.auth.sub).select('nickname profile settings');
    if (!user) return res.status(404).json({ error: 'User not found' });
    return res.json({ id: user.id, nickname: user.nickname, profile: user.profile, settings: user.settings });
  } catch (error) { return next(error); }
});

router.patch('/me', requireAuth, async (req, res, next) => {
  try {
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid profile fields' });
    const updates = Object.fromEntries(Object.entries(parsed.data).map(([key, value]) => [`profile.${key}`, value]));
    const user = await User.findByIdAndUpdate(req.auth.sub, { $set: updates }, { new: true, runValidators: true }).select('nickname profile');
    if (!user) return res.status(404).json({ error: 'User not found' });
    return res.json({ id: user.id, nickname: user.nickname, profile: user.profile });
  } catch (error) { return next(error); }
});

export default router;
