import mongoose from 'mongoose';
const modelAssetSchema = new mongoose.Schema({
  owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  modelId: { type: String, required: true, unique: true, index: true },
  originalName: { type: String, required: true, maxlength: 180 },
  fileName: { type: String, required: true, unique: true },
  format: { type: String, enum: ['glb'], default: 'glb' },
  size: { type: Number, required: true, max: 104857600 },
}, { timestamps: true });
export const ModelAsset = mongoose.models.ModelAsset || mongoose.model('ModelAsset', modelAssetSchema);
