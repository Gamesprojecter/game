import mongoose from 'mongoose';

const friendSchema = new mongoose.Schema({
  from: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  to: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  status: { type: String, enum: ['pending', 'accepted', 'declined'], default: 'pending', index: true },
}, { timestamps: true });
friendSchema.index({ from: 1, to: 1 }, { unique: true });

const messageSchema = new mongoose.Schema({
  from: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  to: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  body: { type: String, required: true, maxlength: 4000, trim: true },
  readAt: { type: Date, default: null },
}, { timestamps: true });
messageSchema.index({ from: 1, to: 1, createdAt: -1 });

export const FriendRequest = mongoose.models.FriendRequest || mongoose.model('FriendRequest', friendSchema);
export const DirectMessage = mongoose.models.DirectMessage || mongoose.model('DirectMessage', messageSchema);
