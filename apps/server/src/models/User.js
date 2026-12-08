import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  nickname: { type: String, required: true, unique: true, trim: true, minlength: 3, maxlength: 24 },
  passwordHash: { type: String, required: true, select: false },
  profile: {
    avatarUrl: { type: String, default: '' },
    bannerUrl: { type: String, default: '' },
    background: { type: String, default: '#101827' },
    modelId: { type: String, default: '' },
    frame: { type: String, enum: ['none','cyan','gold','violet'], default: 'none' },
    effect: { type: String, enum: ['none','glow','sparkle'], default: 'none' },
  },
  settings: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true });

export const User = mongoose.model('User', userSchema);
