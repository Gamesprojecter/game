import { Router } from 'express';
import { z } from 'zod';
import { User } from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);
const settingsSchema = z.object({
  earth: z.object({
    imagery: z.enum(['ion', 'osm', 'satellite', 'street']).optional(),
    terrain: z.boolean().optional(),
    weatherLayer: z.enum(['none', 'clouds', 'precipitation', 'pressure', 'temperature', 'wind']).optional(),
    weatherOpacity: z.number().min(0).max(1).optional(),
    saturation: z.number().min(0).max(2).optional(),
    localTimeOffset: z.number().min(-12).max(14).optional(),
    maxSpeed: z.number().min(1).max(500).optional(),
    spawn: z.object({ lat: z.number().min(-90).max(90), lon: z.number().min(-180).max(180), height: z.number().min(0).max(100000) }).optional(),
  }).optional(),
}).strict();

router.patch('/', async (req, res, next) => {
  try {
    const parsed = settingsSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid settings' });
    const user = await User.findByIdAndUpdate(req.auth.sub, { $set: Object.fromEntries(Object.entries(parsed.data).map(([k, v]) => [`settings.${k}`, v])) }, { new: true, runValidators: true }).select('settings');
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json({ settings: user.settings });
  } catch (e) { next(e); }
});

export default router;
