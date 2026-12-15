require('dotenv').config();
const express = require('express');
const bcrypt = require('bcrypt');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const jwt = require('jsonwebtoken');
const { createClient } = require('@supabase/supabase-js');
const { v2: cloudinary } = require('cloudinary');
const { CloudinaryStorage } = require('multer-storage-cloudinary');
const nodemailer = require('nodemailer');

const app = express();

const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5500';
const allowedOrigins = [
  frontendUrl,
  'http://localhost:5500',
  'https://bmarpc-bncc-air.netlify.app',
  'https://bmairpc.netlify.app',
];
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin) || origin.startsWith('http://localhost') || origin.startsWith('http://127.0.0.1')) {
      callback(null, true);
    } else {
      callback(null, true);
    }
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());

const BCRYPT_SALT_ROUNDS = 10;
const DEFAULT_PASSWORD = 'password';
const JWT_SECRET = process.env.JWT_SECRET || 'bmarpc-dev-secret-change-in-production';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SECRET_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.error('FATAL: SUPABASE_URL or SUPABASE_SECRET_KEY is not set');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseKey);

// Configure Cloudinary
// Supports either the combined CLOUDINARY_URL format
//   cloudinary://<api_key>:<api_secret>@<cloud_name>
// or the three separate env vars CLOUDINARY_CLOUD_NAME / _API_KEY / _API_SECRET
let cloudinaryConfig = {
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
};
if (process.env.CLOUDINARY_URL) {
  const url = new URL(process.env.CLOUDINARY_URL);
  cloudinaryConfig = {
    cloud_name: url.host,
    api_key: url.username,
    api_secret: url.password,
  };
}
cloudinary.config(cloudinaryConfig);
if (!cloudinaryConfig.cloud_name || !cloudinaryConfig.api_key || !cloudinaryConfig.api_secret) {
  console.error('WARNING: Cloudinary is not fully configured (check CLOUDINARY_URL or CLOUDINARY_CLOUD_NAME / _API_KEY / _API_SECRET env vars)');
}

// Email transporter setup (via nodemailer SMTP, or Resend / Brevo REST APIs)
// Configure via EMAIL_HOST/EMAIL_USER/EMAIL_PASS (SMTP), RESEND_API_KEY, or BREVO_API_KEY
let emailTransporter = null;
try {
  if (process.env.EMAIL_HOST && process.env.EMAIL_USER && process.env.EMAIL_PASS) {
    emailTransporter = nodemailer.createTransport({
      host: process.env.EMAIL_HOST,
      port: parseInt(process.env.EMAIL_PORT) || 587,
      secure: process.env.EMAIL_SECURE === 'true',
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
      }
    });
    console.log('Email transporter configured via SMTP');
  } else if (process.env.RESEND_API_KEY) {
    // Resend has no SMTP interface; use its REST API (HTTPS) via fetch.
    emailTransporter = {
      provider: 'resend',
      async sendMail(options) {
        const resp = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': 'Bearer ' + process.env.RESEND_API_KEY
          },
          body: JSON.stringify({
            from: options.from,
            to: Array.isArray(options.to) ? options.to : [options.to],
            subject: options.subject,
            html: options.html
          })
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          const detail = data.message || data.name || resp.statusText || 'unknown error';
          throw new Error('Resend API error ' + resp.status + ': ' + detail);
        }
        return { accepted: [options.to], rejected: [], messageId: data.id };
      }
    };
    console.log('Email transporter configured via Resend API');
  } else if (process.env.BREVO_API_KEY) {
    // Brevo REST API (HTTPS); works from Render where outbound SMTP is blocked.
    // The From address must be a sender verified in the Brevo dashboard.
    emailTransporter = {
      provider: 'brevo',
      async sendMail(options) {
        const fromMatch = /"?(.*?)"?\s*<([^>]+)>/.exec(options.from || '');
        const senderEmail = fromMatch ? fromMatch[2] : options.from;
        const senderName = fromMatch && fromMatch[1] ? fromMatch[1] : undefined;
        const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'api-key': process.env.BREVO_API_KEY
          },
          body: JSON.stringify({
            sender: { name: senderName, email: senderEmail },
            to: [].concat(options.to).map(address => ({ email: address })),
            subject: options.subject,
            htmlContent: options.html
          })
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          const detail = data.message || data.msg || resp.statusText || 'unknown error';
          throw new Error('Brevo API error ' + resp.status + ': ' + detail);
        }
        return { accepted: [options.to], rejected: [], messageId: data.messageId };
      }
    };
    console.log('Email transporter configured via Brevo API');
  }
} catch (e) {
  console.error('Failed to configure email transporter:', e.message);
}

// Multer config with CloudinaryStorage
const cloudinaryStorage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    folder: 'bmarpc-cadets',
    allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
    transformation: [{ width: 800, height: 800, crop: 'limit' }],
  },
});

const upload = multer({
  storage: cloudinaryStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB limit
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

// Legacy local upload for backward compatibility (notices)
const uploadDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const localStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const localUpload = multer({
  storage: localStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Only image files are allowed!'), false);
    }
  }
});

// Seed default users on first deploy (only if table is empty)
async function seedDefaultUsers() {
  const { count } = await supabase
    .from('cadets')
    .select('*', { count: 'exact', head: true });

  if (count > 0) return;

  const defaultHash = await bcrypt.hash(DEFAULT_PASSWORD, BCRYPT_SALT_ROUNDS);

  const seedUsers = [
    { name: 'John Doe', cadet_no: '001', password_hash: defaultHash, roll_sec: '12A', batch: '02', rank: 'CUO', shift: 'EV', nationality: 'Bangladeshi', sex: 'Male', is_admin: false, present_address: '', permanent_address: '', fathers_name: '', mothers_name: '', mobile_whatsapp: '' },
    { name: 'Jane Smith', cadet_no: '002', password_hash: defaultHash, roll_sec: '11B', batch: '01', rank: 'SGT', shift: 'BV', nationality: 'Bangladeshi', sex: 'Female', is_admin: false, present_address: '', permanent_address: '', fathers_name: '', mothers_name: '', mobile_whatsapp: '' },
    { name: 'Amor Ibne Hossain', cadet_no: '25561220', password_hash: defaultHash, roll_sec: '3279 H', batch: '2027', rank: 'Cadet Lance Corporal', shift: 'BV', nationality: 'Bangladeshi', sex: 'Male', is_admin: true, present_address: '', permanent_address: '', fathers_name: '', mothers_name: '', mobile_whatsapp: '' },
  ];

  const { error } = await supabase.from('cadets').insert(seedUsers);
  if (error) console.error('Seed error:', error.message);
  else console.log('Seeded default users');
}

app.get('/', (req, res) => res.send('Server running'));
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Serve uploaded files (legacy)
app.use('/uploads', express.static(uploadDir));

// ---------- Cloudinary Upload ----------
app.post('/api/upload', upload.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image file provided' });
    }
    // CloudinaryStorage puts the result in req.file.path (secure URL)
    res.json({
      message: 'Image uploaded successfully',
      url: req.file.path,
      publicId: req.file.filename,
    });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: 'Upload failed' });
  }
});

// ---------- Auth / RBAC ----------

// Reads the JWT from the Authorization header, verifies it, and attaches the
// decoded payload to req. Sets req.user = null when the token is absent/invalid.
function attachUser(req, res, next) {
  req.user = null;
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return next();
  try {
    req.user = jwt.verify(header.slice(7), JWT_SECRET);
  } catch (e) {
    req.user = null;
  }
  next();
}

// Guards admin-only routes: a valid JWT whose is_admin flag is true.
function verifyAdmin(req, res, next) {
  if (!req.user || !req.user.is_admin) {
    return res.status(403).json({ error: 'Admin access required' });
  }
  next();
}

// Attach the decoded JWT (if any) to every request.
app.use(attachUser);

app.post('/login', async (req, res) => {
  const { name, cadetNo, password } = req.body;

  if (!name || !cadetNo || !password) {
    return res.status(400).json({ error: 'Name, Cadet No, and Password are required' });
  }

  const { data: rows, error } = await supabase
    .from('cadets')
    .select('*')
    .eq('cadet_no', cadetNo)
    .limit(1);

  if (error) return res.status(500).json({ error: error.message });
  if (!rows || rows.length === 0) return res.status(404).json({ error: 'Cadet not found' });

  const cadet = rows[0];
  if (cadet.name.toLowerCase() !== name.toLowerCase()) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  const isValid = await bcrypt.compare(password, cadet.password_hash);
  if (!isValid) return res.status(401).json({ error: 'Invalid password' });

  const { password_hash, ...safe } = cadet;

  const token = jwt.sign(
    {
      id: cadet.id,
      cadetNo: cadet.cadet_no,
      name: cadet.name,
      is_admin: Boolean(cadet.is_admin),
    },
    JWT_SECRET,
    { expiresIn: '12h' }
  );

  res.json({
    message: 'Login successful',
    token,
    cadet: {
      ...safe,
      cadetNo: safe.cadet_no,
      rollSec: safe.roll_sec,
      photoUrl: safe.photo_url || '',
      presentAddress: safe.present_address || '',
      permanentAddress: safe.permanent_address || '',
      fathersName: safe.fathers_name || '',
      mothersName: safe.mothers_name || '',
      mobileWhatsapp: safe.mobile_whatsapp || '',
      is_admin: Boolean(cadet.is_admin),
      attendance: safe.attendance || [],
      lastUpdated: safe.last_updated || safe.created_at
    }
  });
});

// ---------- Register ----------

app.post('/register', verifyAdmin, upload.single('photo'), async (req, res) => {
  const { name, cadetNo, password, rollSec, batch, rank, shift, nationality, sex, photoUrl, presentAddress, permanentAddress, fathersName, mothersName, mobileWhatsapp } = req.body;

  if (!name || !cadetNo || !password) {
    return res.status(400).json({ error: 'Name, Cadet No, and Password are required' });
  }

  const { data: existing } = await supabase
    .from('cadets')
    .select('id')
    .eq('cadet_no', cadetNo)
    .limit(1);

  if (existing && existing.length > 0) {
    return res.status(409).json({ error: 'Cadet No already exists' });
  }

  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

  let finalPhotoUrl = '';
  if (req.file) {
    finalPhotoUrl = req.file.path;
  }
  if (photoUrl) {
    finalPhotoUrl = photoUrl;
  }

  const { error } = await supabase.from('cadets').insert({
    name,
    cadet_no: cadetNo,
    password_hash: passwordHash,
    roll_sec: rollSec || '',
    batch: batch || '',
    rank: rank || 'Cadet',
    shift: shift || 'EV',
    nationality: nationality || 'Bangladeshi',
    sex: sex || 'Male',
    photo_url: finalPhotoUrl,
    present_address: presentAddress || '',
    permanent_address: permanentAddress || '',
    fathers_name: fathersName || '',
    mothers_name: mothersName || '',
    mobile_whatsapp: mobileWhatsapp || '',
  });

  if (error) return res.status(500).json({ error: error.message });

  res.status(201).json({ message: 'User registered successfully', cadetNo, photoUrl: finalPhotoUrl });
});

// ---------- Notices ----------

app.get('/notices', async (req, res) => {
  const { data, error } = await supabase
    .from('notices')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });

  const mapped = (data || []).map((n, i) => ({
    _id: i + 1,
    id: n.id,
    title: n.title,
    content: n.content,
    type: n.type || 'info',
    imageUrl: n.image_url || '',
    createdAt: n.created_at,
  }));

  res.json({ notices: mapped });
});

// POST to add a new notice (with optional image - stored on Cloudinary)
app.post('/notices', verifyAdmin, upload.single('image'), async (req, res) => {
  const { title, content, type } = req.body;
  if (!title || !content) {
    return res.status(400).json({ error: 'Title and content are required' });
  }

  let imageUrl = '';
  if (req.file) {
    imageUrl = req.file.path;
  }

  const { data, error } = await supabase
    .from('notices')
    .insert({ title, content, type: type || 'info', image_url: imageUrl })
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });

  res.status(201).json({
    message: 'Notice added successfully',
    notice: {
      _id: 1,
      id: data.id,
      title: data.title,
      content: data.content,
      type: data.type,
      imageUrl: data.image_url || '',
      createdAt: data.created_at,
    },
  });
});

// PUT to update an existing notice (preserves the image unless a new one is uploaded)
app.put('/notices/:id', verifyAdmin, upload.single('image'), async (req, res) => {
  const { title, content, type } = req.body;
  if (!title || !content) {
    return res.status(400).json({ error: 'Title and content are required' });
  }

  let imageUrl;
  if (req.file) {
    imageUrl = req.file.path;
  } else {
    const { data: existing } = await supabase
      .from('notices')
      .select('image_url')
      .eq('id', req.params.id)
      .single();
    imageUrl = existing?.image_url || '';
  }

  const { data, error } = await supabase
    .from('notices')
    .update({ title, content, type: type || 'info', image_url: imageUrl })
    .eq('id', req.params.id)
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Notice not found' });

  res.json({
    message: 'Notice updated successfully',
    notice: {
      id: data.id,
      title: data.title,
      content: data.content,
      type: data.type,
      imageUrl: data.image_url || '',
      createdAt: data.created_at,
    },
  });
});

app.delete('/notices/:id', verifyAdmin, async (req, res) => {
  const { data: deleted, error } = await supabase
    .from('notices')
    .delete()
    .eq('id', req.params.id)
    .select();

  if (error) return res.status(500).json({ error: error.message });
  if (deleted.length === 0) return res.status(404).json({ error: 'Notice not found' });

  res.json({ message: 'Notice deleted successfully', notice: deleted[0] });
});

// ---------- Students / Cadets ----------

app.get('/students', async (req, res) => {
  const { data, error } = await supabase.from('cadets').select('*');
  if (error) return res.status(500).json({ error: error.message });

  const students = (data || []).map(({ password_hash, ...safe }) => ({
    ...safe,
    cadetNo: safe.cadet_no,
    rollSec: safe.roll_sec,
    photoUrl: safe.photo_url,
    presentAddress: safe.present_address || '',
    permanentAddress: safe.permanent_address || '',
    fathersName: safe.fathers_name || '',
    mothersName: safe.mothers_name || '',
    mobileWhatsapp: safe.mobile_whatsapp || '',
    lastUpdated: safe.last_updated,
  }));

  res.json({ students });
});

app.get('/students/:cadetNo', async (req, res) => {
  const key = req.params.cadetNo;
  const numericId = /^\d+$/.test(key) && key.length < 10 ? Number(key) : null;

  let { data, error } = await supabase
    .from('cadets')
    .select('*')
    .eq('cadet_no', key)
    .limit(1);

  if (!error && (!data || data.length === 0) && numericId !== null) {
    ({ data, error } = await supabase
      .from('cadets')
      .select('*')
      .eq('id', numericId)
      .limit(1));
  }

  if (error) return res.status(500).json({ error: error.message });
  if (!data || data.length === 0) return res.status(404).json({ error: 'Cadet not found' });

  const { password_hash, ...safe } = data[0];
  res.json({
    cadet: {
      ...safe,
      cadetNo: safe.cadet_no,
      rollSec: safe.roll_sec,
      photoUrl: safe.photo_url,
      presentAddress: safe.present_address || '',
      permanentAddress: safe.permanent_address || '',
      fathersName: safe.fathers_name || '',
      mothersName: safe.mothers_name || '',
      mobileWhatsapp: safe.mobile_whatsapp || '',
      lastUpdated: safe.last_updated,
    },
  });
});

app.put('/students/:cadetNo', verifyAdmin, upload.single('photo'), async (req, res) => {
  const { name, rollSec, batch, rank, shift, nationality, sex, photoUrl, password, presentAddress, permanentAddress, fathersName, mothersName, mobileWhatsapp } = req.body;

  const updatePayload = {};
  if (name) updatePayload.name = name;
  if (rollSec) updatePayload.roll_sec = rollSec;
  if (batch) updatePayload.batch = batch;
  if (rank) updatePayload.rank = rank;
  if (shift) updatePayload.shift = shift;
  if (nationality) updatePayload.nationality = nationality;
  if (sex) updatePayload.sex = sex;
  if (req.file) updatePayload.photo_url = req.file.path;
  if (photoUrl) updatePayload.photo_url = photoUrl;
  if (presentAddress) updatePayload.present_address = presentAddress;
  if (permanentAddress) updatePayload.permanent_address = permanentAddress;
  if (fathersName) updatePayload.fathers_name = fathersName;
  if (mothersName) updatePayload.mothers_name = mothersName;
  if (mobileWhatsapp) updatePayload.mobile_whatsapp = mobileWhatsapp;
  if (password) updatePayload.password_hash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

  updatePayload.last_updated = new Date().toISOString();

  const { data, error } = await supabase
    .from('cadets')
    .update(updatePayload)
    .eq('cadet_no', req.params.cadetNo)
    .select();

  if (error) return res.status(500).json({ error: error.message });
  if (data.length === 0) return res.status(404).json({ error: 'Cadet not found' });

  const { password_hash, ...safe } = data[0];
  res.json({
    message: 'Cadet updated successfully',
    cadet: {
      ...safe,
      cadetNo: safe.cadet_no,
      rollSec: safe.roll_sec,
      photoUrl: safe.photo_url,
      presentAddress: safe.present_address || '',
      permanentAddress: safe.permanent_address || '',
      fathersName: safe.fathers_name || '',
      mothersName: safe.mothers_name || '',
      mobileWhatsapp: safe.mobile_whatsapp || '',
      lastUpdated: safe.last_updated,
    },
  });
});

// Alias routes matching spec: /api/cadets
const apiCadetsHandler = async (req, res) => {
  const cadetNo = req.params.cadet_no;
  const { data, error } = await supabase.from('cadets').select('*').eq('cadet_no', cadetNo).limit(1);
  if (error) return res.status(500).json({ error: error.message });
  if (!data || data.length === 0) return res.status(404).json({ error: 'Cadet not found' });
  const { password_hash, ...safe } = data[0];
  res.json({
    cadet: {
      ...safe,
      cadetNo: safe.cadet_no,
      rollSec: safe.roll_sec,
      photoUrl: safe.photo_url,
      presentAddress: safe.present_address || '',
      permanentAddress: safe.permanent_address || '',
      fathersName: safe.fathers_name || '',
      mothersName: safe.mothers_name || '',
      mobileWhatsapp: safe.mobile_whatsapp || '',
      lastUpdated: safe.last_updated,
    },
  });
};

app.get('/api/cadets', async (req, res) => {
  const { data, error } = await supabase.from('cadets').select('*');
  if (error) return res.status(500).json({ error: error.message });
  const students = (data || []).map(({ password_hash, ...safe }) => ({
    ...safe,
    cadetNo: safe.cadet_no,
    rollSec: safe.roll_sec,
    photoUrl: safe.photo_url,
    presentAddress: safe.present_address || '',
    permanentAddress: safe.permanent_address || '',
    fathersName: safe.fathers_name || '',
    mothersName: safe.mothers_name || '',
    mobileWhatsapp: safe.mobile_whatsapp || '',
    lastUpdated: safe.last_updated,
  }));
  res.json({ students });
});

app.get('/api/cadets/:cadet_no', apiCadetsHandler);

app.put('/api/cadets/:cadet_no', verifyAdmin, upload.single('photo'), async (req, res) => {
  const { name, rollSec, batch, rank, shift, nationality, sex, photoUrl, password, presentAddress, permanentAddress, fathersName, mothersName, mobileWhatsapp } = req.body;
  const updatePayload = {};
  if (name) updatePayload.name = name;
  if (rollSec) updatePayload.roll_sec = rollSec;
  if (batch) updatePayload.batch = batch;
  if (rank) updatePayload.rank = rank;
  if (shift) updatePayload.shift = shift;
  if (nationality) updatePayload.nationality = nationality;
  if (sex) updatePayload.sex = sex;
  if (req.file) updatePayload.photo_url = req.file.path;
  if (photoUrl) updatePayload.photo_url = photoUrl;
  if (presentAddress) updatePayload.present_address = presentAddress;
  if (permanentAddress) updatePayload.permanent_address = permanentAddress;
  if (fathersName) updatePayload.fathers_name = fathersName;
  if (mothersName) updatePayload.mothers_name = mothersName;
  if (mobileWhatsapp) updatePayload.mobile_whatsapp = mobileWhatsapp;
  if (password) updatePayload.password_hash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);
  updatePayload.last_updated = new Date().toISOString();

  const { data, error } = await supabase
    .from('cadets')
    .update(updatePayload)
    .eq('cadet_no', req.params.cadet_no)
    .select();

  if (error) return res.status(500).json({ error: error.message });
  if (data.length === 0) return res.status(404).json({ error: 'Cadet not found' });
  const { password_hash, ...safe } = data[0];
  res.json({ message: 'Cadet updated successfully', cadet: { ...safe, cadetNo: safe.cadet_no, rollSec: safe.roll_sec, photoUrl: safe.photo_url, presentAddress: safe.present_address || '', permanentAddress: safe.permanent_address || '', fathersName: safe.fathers_name || '', mothersName: safe.mothers_name || '', mobileWhatsapp: safe.mobile_whatsapp || '', lastUpdated: safe.last_updated } });
});

app.post('/api/cadets/:cadet_no/change-password', async (req, res) => {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required' });
    if (req.user.cadetNo !== req.params.cadet_no) return res.status(403).json({ error: 'You can only change your own password' });

    const { currentPassword, newPassword } = req.body;
    if (!newPassword || typeof newPassword !== 'string') {
      return res.status(400).json({ error: 'New password required' });
    }

    const { data: cadet, error: fetchErr } = await supabase
      .from('cadets')
      .select('password_hash')
      .eq('cadet_no', req.params.cadet_no)
      .single();

    if (fetchErr || !cadet) return res.status(404).json({ error: 'Cadet not found' });

    if (!currentPassword || typeof currentPassword !== 'string') {
      return res.status(401).json({ error: 'Current password is incorrect' });
    }
    const isCorrect = await bcrypt.compare(currentPassword, cadet.password_hash);
    if (!isCorrect) return res.status(401).json({ error: 'Current password is incorrect' });

    const newHash = await bcrypt.hash(newPassword, BCRYPT_SALT_ROUNDS);
    const { error: updateErr } = await supabase
      .from('cadets')
      .update({ password_hash: newHash, last_updated: new Date().toISOString() })
      .eq('cadet_no', req.params.cadet_no);

    if (updateErr) return res.status(500).json({ error: updateErr.message });

    res.json({ message: 'Password updated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/cadets/:cadet_no', verifyAdmin, async (req, res) => {
  const { data: deleted, error } = await supabase
    .from('cadets')
    .delete({ eq: 'cadet_no', value: req.params.cadet_no })
    .select();
  if (error) return res.status(500).json({ error: error.message });
  if (!deleted || deleted.length === 0) return res.status(404).json({ error: 'Cadet not found' });
  res.json({ message: 'Cadet deleted successfully' });
});

// ---------- Password Reset Requests ----------

app.post('/api/password-reset-requests', async (req, res) => {
  const { full_name, contact_email, cadet_no, description } = req.body;

  if (!full_name || !contact_email || !cadet_no || !description) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(contact_email)) {
    return res.status(400).json({ error: 'Invalid email format' });
  }

  const { data, error } = await supabase
    .from('password_reset_requests')
    .insert({
      full_name,
      contact_email,
      cadet_no,
      description,
      status: 'pending'
    })
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });

  res.status(201).json({ message: 'Password reset request submitted', request: data });
});

app.get('/api/password-reset-requests', verifyAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from('password_reset_requests')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  res.json({ requests: data || [] });
});

app.put('/api/password-reset-requests/:id', verifyAdmin, async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  const { data, error } = await supabase
    .from('password_reset_requests')
    .update({ status })
    .eq('id', id)
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Request not found' });

  res.json({ message: 'Request updated', request: data });
});

app.delete('/api/password-reset-requests/:id', verifyAdmin, async (req, res) => {
  const { id } = req.params;

  const { data: deleted, error } = await supabase
    .from('password_reset_requests')
    .delete()
    .eq('id', id)
    .select();

  if (error) return res.status(500).json({ error: error.message });
  if (!deleted || deleted.length === 0) return res.status(404).json({ error: 'Request not found' });

  res.json({ message: 'Request deleted successfully' });
});

// Send confirmation email for password reset request
app.post('/api/password-reset-requests/:id/send-confirmation-email', verifyAdmin, async (req, res) => {
  const { id } = req.params;

  // Fetch the request
  const { data: request, error: fetchError } = await supabase
    .from('password_reset_requests')
    .select('*')
    .eq('id', id)
    .single();

  if (fetchError || !request) {
    return res.status(404).json({ error: 'Password reset request not found' });
  }

  // Check if request is resolved or password has been reset
  if (request.status !== 'resolved') {
    return res.status(400).json({ error: 'Password reset request must be resolved before sending confirmation email' });
  }

  if (!emailTransporter) {
    return res.status(500).json({ error: 'Email service not configured. Set EMAIL_HOST/EMAIL_USER/EMAIL_PASS (SMTP), RESEND_API_KEY, or BREVO_API_KEY environment variables.' });
  }

  // Build the HTML email
  const timestamp = new Date().toLocaleString('en-GB', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  });

  // Build URLs from environment or use default
  const loginUrl = process.env.FRONTEND_URL || 'https://bmarpc-bncc-air-wing.netlify.app';
  const logoUrl = 'https://bncc-782p.netlify.app/images/bncc-logo.jpg';

  const htmlEmail = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Password Reset Confirmation</title>
</head>
<body style="margin:0; padding:0; background-color:#f1f5f9; font-family:Arial, Helvetica, sans-serif; color:#334155;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f1f5f9; padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="max-width:600px; width:100%; background-color:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 4px 18px rgba(15,23,42,0.08);">
          <!-- Header -->
          <tr>
            <td align="center" style="background-color:#2c5282; padding:28px 24px; color:#ffffff;">
              <img src="${logoUrl}" alt="BNCC Logo" width="68" height="68" style="display:block; border-radius:50%; margin-bottom:12px; border:2px solid rgba(255,255,255,0.35);" />
              <h1 style="margin:0; font-size:20px; letter-spacing:1px; font-weight:800; color:#ffffff;">BMARPC BNCC AIR WING</h1>
              <p style="margin:6px 0 0; font-size:13px; color:#cbd5e1;">12 No. Flight &bull; 56 BNCC Squadron (Dhaka Sqn)</p>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:32px 32px 24px;">
              <h2 style="margin:0 0 16px; font-size:20px; color:#1e293b;">Password Reset Confirmation</h2>
              <p style="margin:0 0 14px; font-size:15px; line-height:1.6;">Dear Cadet <strong>${request.full_name}</strong>,</p>
              <p style="margin:0 0 18px; font-size:15px; line-height:1.6;">
                This is to confirm that your password for the <strong>BMARPC BNCC Air Wing Cadet Portal</strong> has been successfully reset following Admin verification.
              </p>

              <!-- Details box -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f8fafc; border:1px solid #e2e8f0; border-radius:8px; margin-bottom:22px;">
                <tr>
                  <td style="padding:14px 18px; font-size:14px; line-height:1.8; color:#475569;">
                    <strong>Cadet No.:</strong> ${request.cadet_no}<br />
                    <strong>Status:</strong> Password Reset Completed<br />
                    <strong>Time:</strong> ${timestamp}
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 22px; font-size:15px; line-height:1.6;">
                You may now access your profile, training details, and attendance records using your updated credentials.
              </p>

              <!-- CTA -->
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:0 auto 26px;">
                <tr>
                  <td align="center" bgcolor="#ff6b35" style="border-radius:8px;">
                    <a href="${loginUrl}/login.html" target="_blank" style="display:inline-block; padding:14px 30px; font-size:15px; font-weight:700; color:#ffffff; text-decoration:none; border-radius:8px;">Login to Cadet Portal</a>
                  </td>
                </tr>
              </table>

              <!-- Security warning -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#fff7ed; border-left:4px solid #f97316; border-radius:6px; margin-bottom:22px;">
                <tr>
                  <td style="padding:14px 16px; font-size:14px; line-height:1.6; color:#7c2d12;">
                    <strong>Important Security Notice:</strong><br />
                    &bull; If the Admin provided a temporary password, change it immediately via <strong>Cadet Portal &rarr; Change Password</strong>.<br />
                    &bull; Never share your password with anyone.<br />
                    &bull; If you did not request this reset, contact Admin immediately at <strong>01897268303</strong>.
                  </td>
                </tr>
              </table>

              <p style="margin:0 0 8px; font-size:14px; line-height:1.6;">
                Need assistance? Contact the Admin Panel:<br />
                <strong>In-Charge:</strong> Abrar Ahnaf Rhyme<br />
                <strong>Phone:</strong> <a href="tel:01897268303" style="color:#0ea5e9;">01897268303</a> / +880 1640-610887<br />
                <strong>Email:</strong> <a href="mailto:info@abdurroufcollege.ac.bd" style="color:#0ea5e9;">info@abdurroufcollege.ac.bd</a>
              </p>

              <p style="margin:18px 0 0; font-size:15px; line-height:1.6;">
                Regards,<br />
                <strong>Admin Panel</strong><br />
                BMARPC BNCC Air Wing
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td align="center" style="background-color:#1e293b; padding:20px 24px; color:#94a3b8; font-size:12px; line-height:1.6;">
              Birsreshtha Munshi Abdur Rouf Public College<br />
              Peelkhana, BGB Headquarters, Dhaka-1205, Bangladesh<br />
              <span style="color:#38bdf8;">বাংলার আকাশ রাঙিবে মুক্ত</span> &bull; &copy; 2026 BMARPC BNCC Air Wing
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const mailOptions = {
    from: process.env.EMAIL_FROM || '"BMARPC BNCC Air Wing — Cadet Portal" <noreply@bmarpc-bncc-air.org>',
    to: request.contact_email,
    subject: 'Password Reset Confirmation — BMARPC BNCC Air Wing Cadet Portal',
    html: htmlEmail
  };

  let result;
  try {
    result = await emailTransporter.sendMail(mailOptions);
  } catch (emailError) {
    console.error('Email send error:', emailError);
    res.status(500).json({ error: 'Failed to send email: ' + emailError.message });
    return;
  }
  const accepted = result.accepted || [];
  const rejected = result.rejected || [];
  console.log('Email sent ->', JSON.stringify({
    to: request.contact_email,
    accepted,
    rejected,
    messageId: result.messageId
  }));
  if (rejected.length > 0) {
    res.status(500).json({
      error: 'Mail provider rejected the recipient ' + rejected.join(', ') + '. Check the from-address / sending-domain configuration.',
      rejected
    });
    return;
  }
  res.json({
    message: 'Confirmation email sent successfully',
    accepted,
    messageId: result.messageId
  });
});

// Toggle a cadet's admin flag. Only admins may promote/demote.
// Pass { is_admin: true/false }, or omit to toggle the current value.
async function toggleAdminStatus(cadetNo, req, res) {
  const { data: rows, error } = await supabase
    .from('cadets')
    .select('is_admin')
    .eq('cadet_no', cadetNo)
    .limit(1);

  if (error) return res.status(500).json({ error: error.message });
  if (!rows || rows.length === 0) return res.status(404).json({ error: 'Cadet not found' });

  const current = Boolean(rows[0].is_admin);
  const target = typeof req.body.is_admin === 'boolean' ? req.body.is_admin : !current;

  const { data, error: updErr } = await supabase
    .from('cadets')
    .update({ is_admin: target, last_updated: new Date().toISOString() })
    .eq('cadet_no', cadetNo)
    .select()
    .limit(1);

  if (updErr) return res.status(500).json({ error: updErr.message });
  if (!data || data.length === 0) return res.status(404).json({ error: 'Cadet not found' });

  const { password_hash, ...safe } = data[0];
  res.json({
    message: target ? 'Cadet promoted to admin' : 'Cadet demoted from admin',
    cadet: { ...safe, cadetNo: safe.cadet_no, is_admin: target },
  });
}

app.put('/students/:cadetNo/promote', verifyAdmin, (req, res) => {
  toggleAdminStatus(req.params.cadetNo, req, res);
});

// Alias route matching spec: /api/cadets/:cadet_no/promote
app.put('/api/cadets/:cadet_no/promote', verifyAdmin, (req, res) => {
  toggleAdminStatus(req.params.cadet_no, req, res);
});

app.delete('/students/:cadetNo', verifyAdmin, async (req, res) => {
  const { data: deleted, error } = await supabase
    .from('cadets')
    .delete({ eq: 'cadet_no', value: req.params.cadetNo })
    .select();

  if (error) return res.status(500).json({ error: error.message });
  if (!deleted || deleted.length === 0) return res.status(404).json({ error: 'Cadet not found' });

  res.json({ message: 'Cadet deleted successfully' });
});

// ---------- Flight Days & Attendance ----------

app.post('/api/flight-days', async (req, res) => {
  const { date } = req.body;
  if (!date) return res.status(400).json({ error: 'date is required' });

  const { data, error } = await supabase
    .from('flight_days')
    .insert({ date })
    .select();

  if (error) return res.status(500).json({ error: error.message });
  res.status(201).json({ message: 'Flight day added', flightDay: data[0] });
});

app.get('/api/flight-days', async (req, res) => {
  const { data, error } = await supabase
    .from('flight_days')
    .select('*')
    .order('date', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  res.json({ flightDays: data || [] });
});

app.delete('/api/flight-days/:id', verifyAdmin, async (req, res) => {
  const { data: row } = await supabase
    .from('flight_days')
    .select('id, date')
    .eq('id', req.params.id)
    .maybeSingle();

  if (!row) return res.status(404).json({ error: 'Flight day not found' });

  const { error } = await supabase
    .from('flight_days')
    .delete()
    .eq('id', req.params.id);

  if (error) return res.status(500).json({ error: error.message });
  res.json({ message: 'Flight day deleted', deleted: true, date: row.date });
});

app.post('/api/attendance', async (req, res) => {
  const records = req.body;
  if (!Array.isArray(records) || records.length === 0) {
    return res.status(400).json({ error: 'Expected a non-empty array of attendance records' });
  }

  const { data, error } = await supabase
    .from('attendance')
    .upsert(records, { onConflict: 'cadet_id,flight_day_id' })
    .select();

  if (error) return res.status(500).json({ error: error.message });
  res.json({ message: `${data.length} attendance record(s) upserted`, records: data });
});

app.get('/api/attendance/flight-day/:flight_day_id', async (req, res) => {
  const { data, error } = await supabase
    .from('attendance')
    .select('*')
    .eq('flight_day_id', req.params.flight_day_id)
    .order('id');

  if (error) return res.status(500).json({ error: error.message });
  res.json({ attendance: data || [] });
});

app.get('/api/attendance/:cadet_id', async (req, res) => {
  const { data, error } = await supabase
    .from('attendance')
    .select('*, flight_days(*)')
    .eq('cadet_id', req.params.cadet_id)
    .order('id');

  if (error) return res.status(500).json({ error: error.message });

  const records = (data || []).map(r => ({
    ...r,
    date: r.flight_days ? r.flight_days.date : null,
  }));

  res.json({ attendance: records });
});

app.get('/api/admin/attendance-summary', verifyAdmin, async (req, res) => {
  const [cadetsRes, flightDaysRes, attendanceRes] = await Promise.all([
    supabase.from('cadets').select('id, name, cadet_no, roll_sec, batch, rank, shift, nationality, sex, photo_url, is_admin'),
    supabase.from('flight_days').select('id'),
    supabase.from('attendance').select('*'),
  ]);

  if (cadetsRes.error) return res.status(500).json({ error: cadetsRes.error.message });
  if (flightDaysRes.error) return res.status(500).json({ error: flightDaysRes.error.message });
  if (attendanceRes.error) return res.status(500).json({ error: attendanceRes.error.message });

  const totalFlightDays = (flightDaysRes.data || []).length;
  const allAttendance = attendanceRes.data || [];

  const summary = (cadetsRes.data || []).map(cadet => {
    const cadetRecords = allAttendance.filter(a => a.cadet_id === cadet.id);
    const present = cadetRecords.filter(a => a.status === 'Present').length;
    const absent = cadetRecords.filter(a => a.status === 'Absent').length;
    const suspended = cadetRecords.filter(a => a.status === 'Suspended').length;
    const attendancePct = totalFlightDays > 0 ? Math.round((present / totalFlightDays) * 100) : 0;

    return {
      cadetId: cadet.id,
      name: cadet.name,
      cadetNo: cadet.cadet_no,
      rollSec: cadet.roll_sec,
      batch: cadet.batch,
      rank: cadet.rank,
      shift: cadet.shift,
      present,
      absent,
      suspended,
      totalMarked: cadetRecords.length,
      totalFlightDays,
      attendancePercentage: attendancePct,
    };
  });

  res.json({ totalFlightDays, summary });
});

// ---------- Boot ----------

// JSON error handler so upload/multer errors return readable JSON instead of HTML
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  console.error('Request error:', err.message);
  if (err.name === 'MulterError') {
    return res.status(400).json({ error: 'File upload error: ' + err.message });
  }
  if (err.message === 'Only image files are allowed!') {
    return res.status(400).json({ error: 'Only image files are allowed!' });
  }
  res.status(500).json({ error: err.message || 'Internal server error' });
});

seedDefaultUsers().catch(err => console.error('Seed failed:', err.message));

const PORT = process.env.PORT || 3000;
if (require.main === module) {
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

module.exports = app;