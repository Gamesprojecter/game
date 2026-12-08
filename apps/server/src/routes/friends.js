import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { User } from '../models/User.js';
import { FriendRequest } from '../models/Social.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

router.get('/', async (req, res, next) => {
  try {
    const id = new mongoose.Types.ObjectId(req.auth.sub);
    const rows = await FriendRequest.find({ $or: [{ from: id, status: 'accepted' }, { to: id, status: 'accepted' }] })
      .populate('from', 'nickname profile.avatarUrl').populate('to', 'nickname profile.avatarUrl').sort({ updatedAt: -1 }).lean();
    res.json(rows.map((r) => ({ id: r._id, user: String(r.from._id) === String(id) ? r.to : r.from, since: r.updatedAt })));
  } catch (e) { next(e); }
});

router.get('/requests', async (req, res, next) => {
  try {
    const rows = await FriendRequest.find({ to: req.auth.sub, status: 'pending' }).populate('from', 'nickname profile.avatarUrl').sort({ createdAt: -1 }).lean();
    res.json(rows);
  } catch (e) { next(e); }
});

router.post('/requests', async (req, res, next) => {
  try {
    const parsed = z.object({ nickname: z.string().trim().min(3).max(24) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter a valid nickname' });
    const target = await User.findOne({ nickname: parsed.data.nickname });
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (String(target._id) === req.auth.sub) return res.status(400).json({ error: 'You cannot add yourself' });
    const existing = await FriendRequest.findOne({ $or: [{ from: req.auth.sub, to: target._id }, { from: target._id, to: req.auth.sub }] });
    if (existing?.status === 'accepted') return res.status(409).json({ error: 'Already friends' });
    if (existing?.status === 'pending' && String(existing.to) === req.auth.sub) {
      existing.status = 'accepted'; await existing.save();
      return res.json({ request: existing, acceptedIncoming: true });
    }
    if (existing) return res.status(409).json({ error: 'A request already exists' });
    const request = await FriendRequest.create({ from: req.auth.sub, to: target._id });
    res.status(201).json({ request });
  } catch (e) { if (e.code === 11000) return res.status(409).json({ error: 'Request already exists' }); next(e); }
});

router.patch('/requests/:id', async (req, res, next) => {
  try {
    const parsed = z.object({ action: z.enum(['accept', 'decline']) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Action must be accept or decline' });
    const request = await FriendRequest.findOne({ _id: req.params.id, to: req.auth.sub, status: 'pending' });
    if (!request) return res.status(404).json({ error: 'Pending request not found' });
    request.status = parsed.data.action === 'accept' ? 'accepted' : 'declined';
    await request.save();
    res.json({ request });
  } catch (e) { next(e); }
});

router.delete('/:userId', async (req, res, next) => {
  try {
    const result = await FriendRequest.deleteMany({ status: 'accepted', $or: [{ from: req.auth.sub, to: req.params.userId }, { from: req.params.userId, to: req.auth.sub }] });
    res.json({ removed: result.deletedCount > 0 });
  } catch (e) { next(e); }
});

export default router;
