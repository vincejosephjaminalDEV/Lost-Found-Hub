const multer = require('multer');

const MAX_MB = Number(process.env.MAX_MESSAGE_IMAGE_MB) || 5;
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp'];
const ALLOWED_EXT = /\.(jpe?g|png|webp)$/i;
const TYPE_ERROR = 'Only JPG, JPEG, PNG or WEBP images are allowed.';

// Files are held in memory (max MAX_MB) until the controller has validated the request
// and checked the real file signature. Nothing touches the disk before that, so a rejected
// upload can never leave a stray file behind.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 1, fields: 5 },
  fileFilter: (req, file, cb) =>
    ALLOWED_MIME.includes(file.mimetype) && ALLOWED_EXT.test(file.originalname)
      ? cb(null, true)
      : cb(new Error(TYPE_ERROR)),
});

// Accepts multipart (text + optional "image") AND plain JSON (text only) requests.
module.exports = (req, res, next) =>
  upload.single('image')(req, res, (err) => {
    if (!err) return next();
    let error = err.message;
    if (err.code === 'LIMIT_FILE_SIZE') error = `Image must be ${MAX_MB}MB or smaller.`;
    else if (err.code === 'LIMIT_UNEXPECTED_FILE') error = 'Attach one image using the "image" field.';
    else if (err instanceof multer.MulterError) error = 'Upload failed. Please try a different image.';
    res.status(400).json({ error });
  });
module.exports.MAX_MB = MAX_MB;
