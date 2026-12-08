import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { ModelAsset } from '../models/ModelAsset.js';

const router = Router();
router.use(requireAuth);

const {
  R2_ACCOUNT_ID,
  R2_ACCESS_KEY_ID,
  R2_SECRET_ACCESS_KEY,
  R2_BUCKET_NAME,
} = process.env;

const r2Configured = Boolean(
  R2_ACCOUNT_ID && R2_ACCESS_KEY_ID && R2_SECRET_ACCESS_KEY && R2_BUCKET_NAME
);

const r2 = r2Configured ? new S3Client({
  region: 'auto',
  endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
  credentials: {
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
  },
}) : null;

const tempRoot = path.join(os.tmpdir(), 'fly-world-model-uploads');
fs.mkdirSync(tempRoot, { recursive: true });

const upload = multer({
  storage: multer.diskStorage({
    destination: tempRoot,
    filename: (_req, _file, cb) => cb(null, `${crypto.randomUUID()}.glb`),
  }),
  limits: { fileSize: 100 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (path.extname(file.originalname).toLowerCase() !== '.glb') {
      return cb(new Error('Only .glb files are accepted'));
    }
    return cb(null, true);
  },
});

router.post('/upload', (req, res, next) => {
  if (!r2) {
    return res.status(503).json({
      error: 'Model storage is not configured. Set the Cloudflare R2 environment variables.',
    });
  }
  return next();
}, upload.single('model'), async (req, res, next) => {
  let storageKey;
  let uploadedToR2 = false;

  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Upload one binary .glb file (max 100 MB)' });
    }

    const fd = await fs.promises.open(req.file.path, 'r');
    const header = Buffer.alloc(12);
    try {
      const { bytesRead } = await fd.read(header, 0, 12, 0);
      if (bytesRead !== 12 ||
          header.toString('ascii', 0, 4) !== 'glTF' ||
          header.readUInt32LE(4) !== 2 ||
          header.readUInt32LE(8) !== req.file.size) {
        return res.status(400).json({ error: 'File is not a valid GLB 2.0 binary' });
      }
    } finally {
      await fd.close();
    }

    const modelId = crypto.randomUUID();
    storageKey = `${String(req.auth.sub)}/${modelId}.glb`;

    await r2.send(new PutObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: storageKey,
      Body: fs.createReadStream(req.file.path),
      ContentLength: req.file.size,
      ContentType: 'model/gltf-binary',
    }));
    uploadedToR2 = true;

    const asset = await ModelAsset.create({
      owner: req.auth.sub,
      modelId,
      originalName: req.file.originalname.slice(0, 180),
      fileName: storageKey,
      format: 'glb',
      size: req.file.size,
    });

    return res.status(201).json({
      modelId,
      originalName: asset.originalName,
      format: asset.format,
      size: asset.size,
    });
  } catch (error) {
    if (uploadedToR2 && storageKey) {
      await r2.send(new DeleteObjectCommand({
        Bucket: R2_BUCKET_NAME,
        Key: storageKey,
      })).catch(() => {});
    }
    return next(error);
  } finally {
    if (req.file?.path) {
      await fs.promises.unlink(req.file.path).catch(() => {});
    }
  }
});

router.get('/', async (req, res, next) => {
  try {
    const rows = await ModelAsset.find({ owner: req.auth.sub })
      .select('-fileName -owner')
      .sort({ createdAt: -1 })
      .lean();
    return res.json(rows);
  } catch (error) {
    return next(error);
  }
});

router.get('/:modelId/file', async (req, res, next) => {
  try {
    if (!r2) return res.status(503).json({ error: 'Model storage is not configured' });

    const parsed = z.string().uuid().safeParse(req.params.modelId);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid model ID' });

    const asset = await ModelAsset.findOne({
      owner: req.auth.sub,
      modelId: parsed.data,
    });
    if (!asset) return res.status(404).json({ error: 'Model not found' });

    // Legacy records point to files on Render's ephemeral filesystem.
    if (!asset.fileName || !asset.fileName.includes('/')) {
      return res.status(410).json({
        error: 'This model is not in cloud storage. Please upload the GLB file again.',
      });
    }

    const object = await r2.send(new GetObjectCommand({
      Bucket: R2_BUCKET_NAME,
      Key: asset.fileName,
    }));

    res.setHeader('Content-Type', 'model/gltf-binary');
    res.setHeader('Content-Length', String(asset.size));
    res.setHeader('Cache-Control', 'private, no-store');

    object.Body.on('error', (error) => {
      if (res.headersSent) res.destroy(error);
      else next(error);
    });
    return object.Body.pipe(res);
  } catch (error) {
    return next(error);
  }
});

router.delete('/:modelId', async (req, res, next) => {
  try {
    if (!r2) return res.status(503).json({ error: 'Model storage is not configured' });

    const asset = await ModelAsset.findOne({
      owner: req.auth.sub,
      modelId: req.params.modelId,
    });
    if (!asset) return res.status(404).json({ error: 'Model not found' });

    if (asset.fileName && asset.fileName.includes('/')) {
      await r2.send(new DeleteObjectCommand({
        Bucket: R2_BUCKET_NAME,
        Key: asset.fileName,
      }));
    }

    await ModelAsset.deleteOne({ _id: asset._id });
    return res.json({ deleted: true });
  } catch (error) {
    return next(error);
  }
});

export default router;
