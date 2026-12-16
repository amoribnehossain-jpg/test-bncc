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
const emailjs = require('@emailjs/nodejs');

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
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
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

// Email sending via EmailJS (@emailjs/nodejs) — HTTPS only, no SMTP.
// Configure with EMAILJS_PUBLIC_KEY, EMAILJS_PRIVATE_KEY, EMAILJS_SERVICE_ID and
// EMAILJS_TEMPLATE_ID. The email content (subject, body, From) lives in the EmailJS
// template; the values below are passed to it as template variables.
async function sendPasswordResetConfirmationEmail({ to, fullName, cadetNo }) {
  const missing = [
    ['EMAILJS_PUBLIC_KEY', process.env.EMAILJS_PUBLIC_KEY],
    ['EMAILJS_SERVICE_ID', process.env.EMAILJS_SERVICE_ID],
    ['EMAILJS_TEMPLATE_ID', process.env.EMAILJS_TEMPLATE_ID]
  ].filter(([, value]) => !value).map(([name]) => name);
  if (missing.length > 0) {
    throw new Error('EmailJS not configured — missing environment variable(s): ' + missing.join(', '));
  }

  const resetTime = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' });

  const options = { publicKey: process.env.EMAILJS_PUBLIC_KEY };
  if (process.env.EMAILJS_PRIVATE_KEY) {
    options.privateKey = process.env.EMAILJS_PRIVATE_KEY;
  }

  let response;
  try {
    response = await emailjs.send(
      process.env.EMAILJS_SERVICE_ID,
      process.env.EMAILJS_TEMPLATE_ID,
      {
        to_email: to,
        cadet_name: fullName,
        cadet_no: cadetNo,
        reset_time: resetTime,
        login_url: 'https://bmarpc-bncc-air-wing.netlify.app/login.html'
      },
      options
    );
  } catch (err) {
    console.error("EmailJS send error status:", err?.status);
    console.error("EmailJS send error text:", err?.text);
    console.error("EmailJS send error object:", JSON.stringify(err, Object.getOwnPropertyNames(err || {})));
    console.error("EMAILJS env present:", {
      service: Boolean(process.env.EMAILJS_SERVICE_ID),
      template: Boolean(process.env.EMAILJS_TEMPLATE_ID),
      publicKey: Boolean(process.env.EMAILJS_PUBLIC_KEY),
      privateKey: Boolean(process.env.EMAILJS_PRIVATE_KEY)
    });
    throw err;
  }

  console.log('EmailJS confirmation sent ->', JSON.stringify({ to, status: response.status, text: response.text }));
  return response;
}

if (process.env.EMAILJS_PUBLIC_KEY && process.env.EMAILJS_PRIVATE_KEY &&
    process.env.EMAILJS_SERVICE_ID && process.env.EMAILJS_TEMPLATE_ID) {
  console.log('EmailJS configured (public key, private key, service ID and template ID present)');
} else {
  console.log('WARNING: EmailJS not fully configured — set EMAILJS_PUBLIC_KEY, EMAILJS_PRIVATE_KEY, EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID');
}

async function sendSelectionEmail({ to, cadetName, classSection, whatsapp }) {
  const missing = [
    ['EMAILJS_PUBLIC_KEY', process.env.EMAILJS_PUBLIC_KEY],
    ['EMAILJS_SERVICE_ID', process.env.EMAILJS_SERVICE_ID],
    ['EMAILJS_SELECTION_TEMPLATE_ID', process.env.EMAILJS_SELECTION_TEMPLATE_ID]
  ].filter(([, value]) => !value).map(([name]) => name);
  if (missing.length > 0) {
    throw new Error('EmailJS not configured — missing environment variable(s): ' + missing.join(', '));
  }

  const sentTime = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Dhaka' });

  const options = { publicKey: process.env.EMAILJS_PUBLIC_KEY };
  if (process.env.EMAILJS_PRIVATE_KEY) {
    options.privateKey = process.env.EMAILJS_PRIVATE_KEY;
  }

  let response;
  try {
    response = await emailjs.send(
      process.env.EMAILJS_SERVICE_ID,
      process.env.EMAILJS_SELECTION_TEMPLATE_ID,
      {
        to_email: to,
        cadet_name: cadetName,
        class_section: classSection,
        whatsapp: whatsapp,
        selection_time: sentTime
      },
      options
    );
  } catch (err) {
    console.error("EmailJS send error status:", err?.status);
    console.error("EmailJS send error text:", err?.text);
    console.error("EmailJS send error object:", JSON.stringify(err, Object.getOwnPropertyNames(err || {})));
    console.error("EMAILJS env present:", {
      service: Boolean(process.env.EMAILJS_SERVICE_ID),
      template: Boolean(process.env.EMAILJS_SELECTION_TEMPLATE_ID),
      publicKey: Boolean(process.env.EMAILJS_PUBLIC_KEY),
      privateKey: Boolean(process.env.EMAILJS_PRIVATE_KEY)
    });
    throw err;
  }

  console.log('EmailJS selection email sent ->', JSON.stringify({ to, status: response.status, text: response.text }));
  return response;
}

if (process.env.EMAILJS_PUBLIC_KEY && process.env.EMAILJS_PRIVATE_KEY &&
    process.env.EMAILJS_SERVICE_ID && process.env.EMAILJS_SELECTION_TEMPLATE_ID) {
  console.log('EmailJS Selection Template configured');
} else {
  console.log('WARNING: EmailJS Selection Template not configured — set EMAILJS_SELECTION_TEMPLATE_ID');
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
    { name: 'John Doe', full_name_bn: 'জন ডো', cadet_no: '001', password_hash: defaultHash, roll_sec: '12A', batch: '02', rank: 'CUO', shift: 'EV', nationality: 'Bangladeshi', sex: 'Male', is_admin: false, present_address: 'Dhaka', permanent_address: 'Dhaka', fathers_name: 'Father Doe', mothers_name: 'Mother Doe', father_mobile: '01712345678', mother_mobile: '01812345678', mobile_whatsapp: '01912345678', personal_email: 'john@example.com' },
    { name: 'Jane Smith', full_name_bn: 'জেন স্মিথ', cadet_no: '002', password_hash: defaultHash, roll_sec: '11B', batch: '01', rank: 'SGT', shift: 'BV', nationality: 'Bangladeshi', sex: 'Female', is_admin: false, present_address: 'Chittagong', permanent_address: 'Chittagong', fathers_name: 'Father Smith', mothers_name: 'Mother Smith', father_mobile: '01712345679', mother_mobile: '01812345679', mobile_whatsapp: '01912345679', personal_email: 'jane@example.com' },
    { name: 'Amor Ibne Hossain', full_name_bn: 'আমর ইবনে হোসেন', cadet_no: '25561220', password_hash: defaultHash, roll_sec: '3279 H', batch: '2027', rank: 'Cadet Lance Corporal', shift: 'BV', nationality: 'Bangladeshi', sex: 'Male', is_admin: true, present_address: 'Dhaka', permanent_address: 'Comilla', fathers_name: 'Father Hossain', mothers_name: 'Mother Hossain', father_mobile: '01712345670', mother_mobile: '01812345670', mobile_whatsapp: '01912345670', personal_email: 'amor@example.com' },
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

  try {
    const result = await sendPasswordResetConfirmationEmail({
      to: request.contact_email,
      fullName: request.full_name,
      cadetNo: request.cadet_no,
    });
    console.log('EmailJS confirmation sent ->', JSON.stringify({
      to: request.contact_email,
      status: result.status,
      text: result.text,
    }));
    res.json({
      message: 'Confirmation email sent successfully',
      emailjsStatus: result.status,
    });
  } catch (emailError) {
    console.error('EmailJS send error:', emailError.message);
    res.status(500).json({ error: 'Failed to send email: ' + emailError.message });
  }
});

//
// ============================================================================
// CADET ENLISTMENT INQUIRIES ENDPOINTS
// ============================================================================

// Public: Submit an enlistment inquiry
app.post('/api/enlistment-inquiries', async (req, res) => {
  const { full_name, class_section, email, whatsapp, motivation } = req.body;

  if (!full_name || !class_section || !email || !whatsapp || !motivation) {
    return res.status(400).json({ error: 'All fields are required' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Invalid email format' });
  }

  const { data, error } = await supabase
    .from('enlistment_inquiries')
    .insert({ full_name, class_section, email, whatsapp, motivation, status: 'pending' })
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });

  res.status(201).json({ message: 'Enlistment inquiry submitted successfully', inquiry: data });
});

// Admin: Get all enlistment inquiries
app.get('/api/enlistment-inquiries', verifyAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from('enlistment_inquiries')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });

  res.json({ inquiries: data || [] });
});

// Admin: Update inquiry status
app.patch('/api/enlistment-inquiries/:id/status', verifyAdmin, async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  if (!['pending', 'selected', 'rejected'].includes(status)) {
    return res.status(400).json({ error: 'Invalid status value' });
  }

  const { data, error } = await supabase
    .from('enlistment_inquiries')
    .update({ status })
    .eq('id', id)
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Inquiry not found' });

  res.json({ message: 'Status updated successfully', inquiry: data });
});

// Admin: Delete an enlistment inquiry
app.delete('/api/enlistment-inquiries/:id', verifyAdmin, async (req, res) => {
  const { id } = req.params;

  const { data, error } = await supabase
    .from('enlistment_inquiries')
    .delete()
    .eq('id', id)
    .select();

  if (error) return res.status(500).json({ error: error.message });
  if (!data || data.length === 0) return res.status(404).json({ error: 'Inquiry not found' });

  res.json({ message: 'Inquiry deleted successfully' });
});

// Admin: Send selection email to a cadet
app.post('/api/enlistment-inquiries/:id/send-selection-email', verifyAdmin, async (req, res) => {
  const { id } = req.params;

  // Fetch the inquiry
  const { data: inquiry, error: fetchError } = await supabase
    .from('enlistment_inquiries')
    .select('*')
    .eq('id', id)
    .single();

  if (fetchError || !inquiry) {
    return res.status(404).json({ error: 'Enlistment inquiry not found' });
  }

  // Only allow sending for pending or selected inquiries
  if (inquiry.status === 'rejected') {
    return res.status(400).json({ error: 'Cannot send selection email for rejected inquiry' });
  }

  try {
    const result = await sendSelectionEmail({
      to: inquiry.email,
      cadetName: inquiry.full_name,
      classSection: inquiry.class_section,
      whatsapp: inquiry.whatsapp,
    });

    // On success, update status to 'selected' and set emailed_at
    const { data: updated, error: updError } = await supabase
      .from('enlistment_inquiries')
      .update({ status: 'selected', emailed_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();

    if (updError) return res.status(500).json({ error: updError.message });

    console.log('EmailJS selection sent ->', JSON.stringify({
      to: inquiry.email,
      status: result.status,
      text: result.text,
    }));

    res.json({
      message: 'Selection email sent successfully',
      inquiry: updated,
      emailjsStatus: result.status,
    });
  } catch (emailError) {
    console.error('EmailJS send error:', emailError.message);
    res.status(500).json({ error: 'Failed to send email: ' + emailError.message });
  }
});

//
// ============================================================================
// CADET REGISTRATION REQUESTS ENDPOINTS
// ============================================================================

// Public: Submit a cadet registration request
app.post('/api/cadet-registration-requests', async (req, res) => {
  const {
    full_name_en,
    full_name_bn,
    cadet_no,
    roll_sec,
    batch,
    rank,
    shift,
    nationality,
    sex,
    father_name,
    mother_name,
    father_mobile,
    mother_mobile,
    present_address,
    permanent_address,
    mobile_whatsapp,
    personal_email,
    password
  } = req.body;

  // Validate required fields
  if (!full_name_en || !cadet_no || !password || !roll_sec || !batch || !rank || !shift || !nationality || !sex || !father_name || !mother_name || !father_mobile || !mother_mobile || !present_address || !permanent_address || !mobile_whatsapp || !personal_email) {
    return res.status(400).json({ error: 'All required fields must be provided' });
  }

  // Check if cadet_no already exists in cadets table
  const { data: existingCadet } = await supabase
    .from('cadets')
    .select('id')
    .eq('cadet_no', cadet_no)
    .limit(1);

  if (existingCadet && existingCadet.length > 0) {
    return res.status(409).json({ error: 'Cadet No already exists' });
  }

  // Check if cadet_no already has a pending request
  const { data: existingRequest } = await supabase
    .from('cadet_registration_requests')
    .select('id')
    .eq('cadet_no', cadet_no)
    .eq('status', 'pending')
    .limit(1);

  if (existingRequest && existingRequest.length > 0) {
    return res.status(409).json({ error: 'A pending registration request already exists for this Cadet No' });
  }

  // Hash password with bcrypt (10 rounds)
  const passwordHash = await bcrypt.hash(password, BCRYPT_SALT_ROUNDS);

  const { data, error } = await supabase
    .from('cadet_registration_requests')
    .insert({
      full_name_en,
      full_name_bn: full_name_bn || null,
      cadet_no,
      roll_sec,
      batch,
      rank,
      shift,
      nationality,
      sex,
      father_name,
      mother_name,
      father_mobile,
      mother_mobile,
      present_address,
      permanent_address,
      mobile_whatsapp,
      personal_email,
      password_hash: passwordHash,
      status: 'pending'
    })
    .select()
    .single();

  if (error) return res.status(500).json({ error: error.message });

  res.status(201).json({ message: 'Registration request submitted successfully', request: data });
});

// Admin: Get all cadet registration requests
app.get('/api/admin/cadet-registration-requests', verifyAdmin, async (req, res) => {
  const { data, error } = await supabase
    .from('cadet_registration_requests')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) return res.status(500).json({ error: error.message });
  res.json({ requests: data || [] });
});

// Admin: Approve a cadet registration request - creates cadet in cadets table
app.post('/api/admin/cadet-registration-requests/:id/approve', verifyAdmin, async (req, res) => {
  const { id } = req.params;

  // Fetch the request
  const { data: request, error: fetchError } = await supabase
    .from('cadet_registration_requests')
    .select('*')
    .eq('id', id)
    .single();

  if (fetchError || !request) {
    return res.status(404).json({ error: 'Registration request not found' });
  }

  if (request.status !== 'pending') {
    return res.status(400).json({ error: 'Only pending requests can be approved' });
  }

  // Check if cadet_no already exists in cadets table
  const { data: existingCadet } = await supabase
    .from('cadets')
    .select('id')
    .eq('cadet_no', request.cadet_no)
    .limit(1);

  if (existingCadet && existingCadet.length > 0) {
    return res.status(409).json({ error: 'Cadet No already exists in cadets table' });
  }

  // Create cadet in cadets table with exact column mapping
  // Note: cadets table uses `name`, `fathers_name`, `mothers_name`
  // cadet_registration_requests uses `full_name_en`, `father_name`, `mother_name`
  const { data: cadet, error: insertError } = await supabase
    .from('cadets')
    .insert({
      name: request.full_name_en,
      cadet_no: request.cadet_no,
      password_hash: request.password_hash,
      roll_sec: request.roll_sec,
      batch: request.batch,
      rank: request.rank,
      shift: request.shift,
      nationality: request.nationality,
      sex: request.sex,
      photo_url: request.photo_url || '',
      present_address: request.present_address,
      permanent_address: request.permanent_address,
      fathers_name: request.father_name,
      mothers_name: request.mother_name,
      mobile_whatsapp: request.mobile_whatsapp,
      is_admin: false
    })
    .select()
    .single();

  if (insertError) return res.status(500).json({ error: insertError.message });

  // Update request status to approved
  const { data: updatedRequest, error: updateError } = await supabase
    .from('cadet_registration_requests')
    .update({
      status: 'approved',
      reviewed_at: new Date().toISOString(),
      reviewed_by: req.user.id
    })
    .eq('id', id)
    .select()
    .single();

  if (updateError) return res.status(500).json({ error: updateError.message });

  res.json({
    message: 'Registration request approved and cadet created',
    cadet,
    request: updatedRequest
  });
});

// Admin: Reject a cadet registration request
app.post('/api/admin/cadet-registration-requests/:id/reject', verifyAdmin, async (req, res) => {
  const { id } = req.params;
  const { rejection_reason } = req.body;

  const { data: request, error: fetchError } = await supabase
    .from('cadet_registration_requests')
    .select('*')
    .eq('id', id)
    .single();

  if (fetchError || !request) {
    return res.status(404).json({ error: 'Registration request not found' });
  }

  if (request.status !== 'pending') {
    return res.status(400).json({ error: 'Only pending requests can be rejected' });
  }

  const { data: updatedRequest, error: updateError } = await supabase
    .from('cadet_registration_requests')
    .update({
      status: 'rejected',
      reviewed_at: new Date().toISOString(),
      reviewed_by: req.user.id,
      rejection_reason: rejection_reason || ''
    })
    .eq('id', id)
    .select()
    .single();

  if (updateError) return res.status(500).json({ error: updateError.message });

  res.json({ message: 'Registration request rejected', request: updatedRequest });
});

// Admin: Delete a cadet registration request
app.delete('/api/admin/cadet-registration-requests/:id', verifyAdmin, async (req, res) => {
  const { id } = req.params;

  const { data: deleted, error } = await supabase
    .from('cadet_registration_requests')
    .delete()
    .eq('id', id)
    .select();

  if (error) return res.status(500).json({ error: error.message });
  if (!deleted || deleted.length === 0) return res.status(404).json({ error: 'Registration request not found' });

  res.json({ message: 'Registration request deleted successfully' });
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