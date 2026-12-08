import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { ModelAsset } from '../models/ModelAsset.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
const optionalUrl = z.union([z.string().url().max(2048), z.string().regex(/^\/api\/media\/[0-9a-f-]{36}$/), z.literal('')]).optional();
const patchSchema = z.object({
  avatarUrl: optionalUrl,
  bannerUrl: optionalUrl,
  background: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  modelId: z.union([z.string().uuid(), z.literal('')]).optional(),
  frame: z.enum(['none','cyan','gold','violet']).optional(),
  effect: z.enum(['none','glow','sparkle']).optional(),
}).strict();
router.get('/me', requireAuth, async (req,res,next) => {
  try {
    const user = await User.findById(req.auth.sub).select('nickname profile settings');
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ id:user.id, nickname:user.nickname, profile:user.profile, settings:user.settings });
  } catch(e) { next(e); }
});
router.patch('/me', requireAuth, async(req,res,next) => {
  try {
    const parsed = patchSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error:'Invalid profile fields' });
    const data = { ...parsed.data };
    if (data.modelId && !await ModelAsset.exists({ owner:req.auth.sub, modelId:data.modelId })) return res.status(404).json({ error:'Model not found in your Model Lab' });
    if (data.modelId === '') data.modelId = '';
    const updates = Object.fromEntries(Object.entries(data).map(([k,v]) => [`profile.${k}`,v]));
    const user = await User.findByIdAndUpdate(req.auth.sub, { $set:updates }, { new:true, runValidators:true }).select('nickname profile');
    if (!user) return res.status(404).json({ error:'User not found' });
    res.json({ id:user.id, nickname:user.nickname, profile:user.profile });
  } catch(e) { next(e); }
});
export default router;
