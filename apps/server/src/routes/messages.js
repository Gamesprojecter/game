import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { DirectMessage, FriendRequest } from '../models/Social.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

async function areFriends(a, b) {
  return FriendRequest.exists({ status: 'accepted', $or: [{ from: a, to: b }, { from: b, to: a }] });
}

router.get('/:userId', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.userId)) return res.status(400).json({ error: 'Invalid user id' });
    if (!(await areFriends(req.auth.sub, req.params.userId))) return res.status(403).json({ error: 'Messaging is available between friends' });
    const rows = await DirectMessage.find({ $or: [{ from: req.auth.sub, to: req.params.userId }, { from: req.params.userId, to: req.auth.sub }] }).sort({ createdAt: 1 }).limit(300).lean();
    await DirectMessage.updateMany({ from: req.params.userId, to: req.auth.sub, readAt: null }, { $set: { readAt: new Date() } });
    res.json(rows);
  } catch (e) { next(e); }
});

router.post('/:userId', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.userId)) return res.status(400).json({ error: 'Invalid user id' });
    const parsed = z.object({ body: z.string().trim().min(1).max(4000) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Message must contain 1–4000 characters' });
    if (!(await areFriends(req.auth.sub, req.params.userId))) return res.status(403).json({ error: 'Messaging is available between friends' });
    const message = await DirectMessage.create({ from: req.auth.sub, to: req.params.userId, body: parsed.data.body });
    res.status(201).json(message);
  } catch (e) { next(e); }
});

export default router;
