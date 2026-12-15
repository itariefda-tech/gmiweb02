import 'dotenv/config';

import Busboy from 'busboy';
import ExcelJS from 'exceljs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

import express from 'express';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 8787);
const DATA_DIR = path.resolve(process.env.GMI_DATA_DIR || path.join(ROOT, 'data'));
const UPLOAD_DIR = path.join(DATA_DIR, 'applications');
const VACANCY_UPLOAD_DIR = path.join(DATA_DIR, 'vacancies');
const COMPANY_PROFILE_PATH = path.join(ROOT, 'public', 'assets', 'downloads', 'company-profile.pdf');
const SESSION_TTL_SECONDS = 8 * 60 * 60;
const DOWNLOAD_TTL_SECONDS = 24 * 60 * 60;
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_STATUSES = new Set(['SUBMITTED', 'IN_REVIEW', 'SHORTLISTED', 'HIRED', 'REJECTED']);

await fsp.mkdir(UPLOAD_DIR, { recursive: true });
await fsp.mkdir(VACANCY_UPLOAD_DIR, { recursive: true });
const db = new DatabaseSync(path.join(DATA_DIR, 'gmi.sqlite'));
db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS contact_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    public_id TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    company TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    service TEXT NOT NULL,
    download_compro INTEGER NOT NULL DEFAULT 0,
    subject TEXT NOT NULL,
    message TEXT NOT NULL,
    consent INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'NEW',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_contact_requests_created_at ON contact_requests(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_contact_requests_email ON contact_requests(email);

  CREATE TABLE IF NOT EXISTS download_grants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    contact_request_id INTEGER NOT NULL REFERENCES contact_requests(id) ON DELETE CASCADE,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at TEXT NOT NULL,
    download_count INTEGER NOT NULL DEFAULT 0,
    last_downloaded_at TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS applicants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    application_number TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    nickname TEXT,
    position TEXT NOT NULL,
    preferred_location TEXT NOT NULL,
    gender TEXT NOT NULL,
    birth_place TEXT NOT NULL,
    birth_date TEXT NOT NULL,
    nik TEXT NOT NULL,
    family_card_number TEXT,
    marital_status TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    whatsapp TEXT NOT NULL,
    province TEXT NOT NULL,
    city TEXT NOT NULL,
    district TEXT,
    village TEXT,
    postal_code TEXT,
    address_id TEXT NOT NULL,
    domicile_address TEXT,
    last_education TEXT NOT NULL,
    education_institution TEXT NOT NULL,
    education_major TEXT,
    education_city TEXT,
    graduation_year INTEGER NOT NULL,
    final_score TEXT,
    security_certificate_level TEXT NOT NULL,
    security_experience_years REAL NOT NULL DEFAULT 0,
    emergency_name TEXT NOT NULL,
    emergency_relationship TEXT NOT NULL,
    emergency_phone TEXT NOT NULL,
    available_start_date TEXT NOT NULL,
    salary_expectation TEXT,
    employment_preference TEXT,
    status TEXT NOT NULL DEFAULT 'SUBMITTED',
    payload_json TEXT NOT NULL,
    submitted_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_applicants_status ON applicants(status);
  CREATE INDEX IF NOT EXISTS idx_applicants_submitted_at ON applicants(submitted_at DESC);
  CREATE INDEX IF NOT EXISTS idx_applicants_search ON applicants(full_name, application_number, position);

  CREATE TABLE IF NOT EXISTS applicant_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    applicant_id INTEGER NOT NULL REFERENCES applicants(id) ON DELETE CASCADE,
    document_type TEXT NOT NULL,
    original_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    storage_path TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    sha256 TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(applicant_id, document_type)
  );

  CREATE TABLE IF NOT EXISTS admin_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    username TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS audit_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    metadata_json TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS vacancies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    requirements_json TEXT NOT NULL,
    image_url TEXT NOT NULL,
    is_blocked INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
`);

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  const origin = process.env.CORS_ORIGIN;
  if (origin && req.headers.origin === origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});
app.use(express.json({ limit: '1mb' }));

const nowIso = () => new Date().toISOString();
const hash = (value) => crypto.createHash('sha256').update(value).digest('hex');
const token = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');
const clean = (value, max = 1000) => String(value ?? '').trim().slice(0, max);
const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
const isPhone = (value) => /^[+0-9()\-\s]{8,25}$/.test(value);
const asBool = (value) => ['1', 'true', 'on', 'yes'].includes(String(value ?? '').toLowerCase());
const json = (res, status, body) => res.status(status).json(body);

function parseCookies(req) {
  return Object.fromEntries((req.headers.cookie || '').split(';').filter(Boolean).map((part) => {
    const index = part.indexOf('=');
    return [part.slice(0, index).trim(), decodeURIComponent(part.slice(index + 1).trim())];
  }));
}

function sessionToken(req) {
  const cookies = parseCookies(req);
  return cookies.gmi_hr_session || (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || '';
}

function requireAdmin(req, res, next) {
  const raw = sessionToken(req);
  if (!raw) return json(res, 401, { error: 'AUTH_REQUIRED', message: 'Sesi Admin HR diperlukan.' });
  const session = db.prepare('SELECT * FROM admin_sessions WHERE token_hash = ? AND expires_at > ?').get(hash(raw), nowIso());
  if (!session) return json(res, 401, { error: 'AUTH_REQUIRED', message: 'Sesi Admin HR sudah berakhir.' });
  db.prepare('UPDATE admin_sessions SET last_seen_at = ? WHERE id = ?').run(nowIso(), session.id);
  req.admin = session;
  next();
}

function audit(actor, action, entityType, entityId, metadata = {}) {
  db.prepare('INSERT INTO audit_events (actor, action, entity_type, entity_id, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(actor, action, entityType, String(entityId), JSON.stringify(metadata), nowIso());
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(input, storedHash) {
  const [salt, keyHex] = String(storedHash || '').split(':');
  if (!salt || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = crypto.scryptSync(String(input || ''), salt, 64);
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function ensureDefaultAdminUser() {
  const configuredUsername = clean(process.env.AUTH_HR_USERNAME, 180).toLowerCase();
  const configuredPassword = process.env.AUTH_HR_PASSWORD || '';
  if (!configuredUsername || !configuredPassword) return;
  const existing = db.prepare('SELECT id FROM admin_users WHERE username = ?').get(configuredUsername);
  if (!existing) {
    const ts = nowIso();
    db.prepare('INSERT INTO admin_users (username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(configuredUsername, hashPassword(configuredPassword), ts, ts);
  }
}

ensureDefaultAdminUser();

const DEFAULT_VACANCIES = [
  {
    title: 'Security Guard',
    description: 'Menjaga keamanan, ketertiban, serta melakukan patroli area dan pemeriksaan akses keluar-masuk di lingkungan perusahaan mitra sesuai SOP.',
    requirements: [
      'Memiliki sertifikat & KTA Gada Pratama aktif',
      'Sehat jasmani & rohani, siap bekerja sistem shift',
      'Disiplin, jujur, dan komunikatif',
    ],
    image_url: '/assets/images/services/solusi-security-guard.jpg',
    is_blocked: 1,
  },
  {
    title: 'Production Operator',
    description: 'Mengoperasikan mesin dan lini produksi pabrik, memantau kualitas output, serta mematuhi standar keselamatan kerja (K3).',
    requirements: [
      'Pendidikan minimal SMA/SMK sederajat',
      'Teliti, cekatan, dan terbiasa dengan target produksi',
      'Siap bekerja dalam sistem shift pabrik',
    ],
    image_url: '/assets/images/services/solusi-production-operator.jpg',
    is_blocked: 1,
  },
  {
    title: 'Logistic',
    description: 'Menangani penerimaan barang, penataan stok gudang, scanning barcode, pengemasan, serta persiapan pengiriman secara akurat.',
    requirements: [
      'Pendidikan minimal SMA/SMK sederajat',
      'Memahami alur gudang / stock opname menjadi nilai tambah',
      'Teliti, rapi, dan mampu bekerja sama dalam tim',
    ],
    image_url: '/assets/images/services/solusi-logistic.jpg',
    is_blocked: 1,
  },
  {
    title: 'Front Office',
    description: 'Menyambut tamu dan klien perusahaan, mengelola registrasi pengunjung, serta menangani korespondensi resepsionis secara profesional.',
    requirements: [
      'Berpenampilan rapi, ramah, dan komunikatif',
      'Menguasai dasar komputer & administrasi kantor',
      'Pendidikan minimal SMA/SMK atau D3/S1',
    ],
    image_url: '/assets/images/services/solusi-front-office.jpg',
    is_blocked: 1,
  },
  {
    title: 'Maintenance Technician',
    description: 'Melakukan inspeksi rutin, perawatan berkala, serta perbaikan fasilitas mekanikal, elektrikal (ME), dan unit HVAC gedung.',
    requirements: [
      'Lulusan SMK Teknik Listrik / Mesin / Pendingin',
      'Berpengalaman perawatan kelistrikan, AC, dan utilitas gedung',
      'Responsif dalam penanganan gangguan teknis',
    ],
    image_url: '/assets/images/services/solusi-maintenance-technician.jpg',
    is_blocked: 1,
  },
  {
    title: 'Cleaning Service',
    description: 'Menjaga kebersihan, higienitas, dan kerapian area kerja, ruang pertemuan, lobi, serta fasilitas umum di lingkungan klien.',
    requirements: [
      'Rajin, teliti, dan menjaga kebersihan diri & seragam',
      'Memahami penggunaan alat & chemical kebersihan dasar',
      'Jujur, sopan, dan siap ditempatkan sesuai jadwal',
    ],
    image_url: '/assets/images/services/solusi-cleaning-services.jpg',
    is_blocked: 1,
  },
];

function ensureDefaultVacancies() {
  const count = db.prepare('SELECT COUNT(*) AS count FROM vacancies').get().count;
  if (count > 0) return;
  const ts = nowIso();
  const stmt = db.prepare('INSERT INTO vacancies (title, description, requirements_json, image_url, is_blocked, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  DEFAULT_VACANCIES.forEach((item, index) => {
    stmt.run(item.title, item.description, JSON.stringify(item.requirements), item.image_url, item.is_blocked, index + 1, ts, ts);
  });
}

ensureDefaultVacancies();

function mapVacancyRow(row) {
  let requirements = [];
  try { requirements = JSON.parse(row.requirements_json || '[]'); } catch {}
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    requirements: Array.isArray(requirements) ? requirements : [],
    imageUrl: row.image_url,
    isBlocked: Boolean(row.is_blocked),
    sortOrder: row.sort_order,
    updatedAt: row.updated_at,
  };
}

function verifyAdminCredentials(username, password) {
  const normalized = clean(username, 180).toLowerCase();
  if (!normalized) return false;
  const user = db.prepare('SELECT username, password_hash FROM admin_users WHERE username = ?').get(normalized);
  if (user) return verifyPasswordHash(password, user.password_hash);
  const configuredUsername = clean(process.env.AUTH_HR_USERNAME, 180).toLowerCase();
  const configuredPassword = process.env.AUTH_HR_PASSWORD || '';
  if (!configuredUsername || !configuredPassword || normalized !== configuredUsername) return false;
  const expected = Buffer.from(configuredPassword);
  const actual = Buffer.from(String(password || ''));
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

function applicationNumber() {
  for (;;) {
    const value = `GMI-REC-${new Date().getFullYear()}-${Math.floor(10000 + Math.random() * 90000)}`;
    if (!db.prepare('SELECT 1 FROM applicants WHERE application_number = ?').get(value)) return value;
  }
}

function validateContact(body) {
  const service = clean(body.service, 80);
  const data = {
    name: clean(body.name, 150), company: clean(body.company, 180), email: clean(body.email, 180).toLowerCase(),
    phone: clean(body.phone, 40), service, subject: clean(body.subject, 250),
    message: clean(body.message, 4000), download_compro: asBool(body.download_compro) || service === 'company-profile', consent: asBool(body.consent),
  };
  const errors = {};
  for (const field of ['name', 'company', 'email', 'phone', 'service', 'subject', 'message']) if (!data[field]) errors[field] = 'Wajib diisi.';
  if (data.email && !isEmail(data.email)) errors.email = 'Email tidak valid.';
  if (data.phone && !isPhone(data.phone)) errors.phone = 'Nomor telepon tidak valid.';
  if (!data.consent) errors.consent = 'Persetujuan wajib diberikan.';
  return { data, errors };
}

function parseMultipart(req) {
  return new Promise((resolve, reject) => {
    const fields = {};
    const files = [];
    let rejected = false;
    let bb;
    try {
      bb = Busboy({ headers: req.headers, limits: { files: 10, fields: 120, fileSize: MAX_FILE_SIZE } });
    } catch (error) {
      reject(error);
      return;
    }
    bb.on('field', (name, value) => { fields[name] = value; });
    bb.on('file', (fieldName, stream, info) => {
      const chunks = [];
      let size = 0;
      stream.on('data', (chunk) => { size += chunk.length; chunks.push(chunk); });
      stream.on('limit', () => { rejected = true; });
      stream.on('end', () => files.push({ fieldName, ...info, size, buffer: Buffer.concat(chunks) }));
    });
    bb.on('filesLimit', () => { rejected = true; });
    bb.on('error', reject);
    bb.on('finish', () => rejected ? reject(new Error('Ukuran atau jumlah file melebihi batas.')) : resolve({ fields, files }));
    req.pipe(bb);
  });
}

const requiredApplicationFields = [
  'position', 'preferred_location', 'full_name', 'gender', 'birth_place', 'birth_date', 'nik', 'marital_status',
  'email', 'phone', 'whatsapp', 'province', 'city', 'address_id', 'last_education', 'education_institution',
  'graduation_year', 'security_certificate_level', 'security_experience_years', 'emergency_name',
  'emergency_relationship', 'emergency_phone', 'height_cm', 'weight_kg', 'available_start_date',
  'ready_for_shift', 'ready_for_placement', 'shirt_size', 'pants_size', 'shoe_size', 'data_accuracy', 'privacy_consent',
];

function validateApplication(fields, files) {
  const data = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, clean(value, 4000)]));
  const errors = {};
  for (const field of requiredApplicationFields) if (!data[field]) errors[field] = 'Wajib diisi.';
  if (data.email && !isEmail(data.email)) errors.email = 'Email tidak valid.';
  if (data.phone && !isPhone(data.phone)) errors.phone = 'Nomor telepon tidak valid.';
  if (data.whatsapp && !isPhone(data.whatsapp)) errors.whatsapp = 'Nomor WhatsApp tidak valid.';
  if (data.nik && !/^\d{16}$/.test(data.nik)) errors.nik = 'NIK harus 16 digit.';
  if (!files.some((file) => file.fieldName === 'profile_photo')) errors.profile_photo = 'Pas foto wajib diunggah.';
  if (!files.some((file) => file.fieldName === 'cv')) errors.cv = 'CV wajib diunggah.';
  if (!files.some((file) => file.fieldName === 'ktp')) errors.ktp = 'KTP wajib diunggah.';
  return { data, errors };
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'gmi-hr-backend', time: nowIso() }));

const MAX_VACANCIES = 18;

app.use('/api/vacancies/images', express.static(VACANCY_UPLOAD_DIR, { maxAge: '7d' }));

app.get('/api/vacancies', (_req, res) => {
  const rows = db.prepare('SELECT * FROM vacancies ORDER BY sort_order ASC, id ASC').all();
  res.json({ items: rows.map(mapVacancyRow), total: rows.length, maxItems: MAX_VACANCIES });
});

app.get('/api/admin/vacancies', requireAdmin, (_req, res) => {
  const rows = db.prepare('SELECT * FROM vacancies ORDER BY sort_order ASC, id ASC').all();
  res.json({ items: rows.map(mapVacancyRow), total: rows.length, maxItems: MAX_VACANCIES });
});

app.post('/api/admin/vacancies/upload-image', requireAdmin, async (req, res) => {
  try {
    const { files } = await parseMultipart(req);
    const file = files.find((f) => f.fieldName === 'image');
    if (!file || !file.size) {
      return json(res, 422, { error: 'VALIDATION_ERROR', message: 'File gambar wajib dipilih.' });
    }
    const allowedMimes = new Map([
      ['image/jpeg', '.jpg'],
      ['image/jpg', '.jpg'],
      ['image/png', '.png'],
      ['image/webp', '.webp'],
    ]);
    const ext = allowedMimes.get(String(file.mimeType || '').toLowerCase());
    if (!ext) {
      return json(res, 422, { error: 'INVALID_FILE_TYPE', message: 'Format gambar harus JPG, PNG, atau WebP.' });
    }
    const filename = `vacancy-${Date.now()}-${token(4)}${ext}`;
    const targetPath = path.join(VACANCY_UPLOAD_DIR, filename);
    await fsp.writeFile(targetPath, file.buffer, { flag: 'wx' });
    const imageUrl = `/api/vacancies/images/${filename}`;
    audit(req.admin.username, 'VACANCY_IMAGE_UPLOADED', 'vacancy_image', filename);
    res.status(201).json({ ok: true, imageUrl });
  } catch (error) {
    json(res, 400, { error: 'UPLOAD_FAILED', message: error.message || 'Gagal mengunggah gambar kartu.' });
  }
});

app.post('/api/admin/vacancies', requireAdmin, (req, res) => {
  const count = db.prepare('SELECT COUNT(*) AS count FROM vacancies').get().count;
  if (count >= MAX_VACANCIES) {
    return json(res, 422, { error: 'MAX_VACANCIES_REACHED', message: `Maksimal ${MAX_VACANCIES} kartu posisi lamaran.` });
  }
  const title = clean(req.body?.title, 120);
  const description = clean(req.body?.description, 600);
  const imageUrl = clean(req.body?.imageUrl || '/assets/images/services/solusi-security-guard.jpg', 300);
  const requirements = (Array.isArray(req.body?.requirements) ? req.body.requirements : String(req.body?.requirements || '').split('\n'))
    .map(item => clean(item, 200))
    .filter(Boolean)
    .slice(0, 6);
  const isBlocked = req.body?.isBlocked === undefined ? true : asBool(req.body.isBlocked);
  if (!title || !description) {
    return json(res, 422, { error: 'VALIDATION_ERROR', message: 'Judul posisi dan deskripsi wajib diisi.' });
  }
  const ts = nowIso();
  const maxOrder = db.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM vacancies').get().m;
  const result = db.prepare('INSERT INTO vacancies (title, description, requirements_json, image_url, is_blocked, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(title, description, JSON.stringify(requirements), imageUrl, isBlocked ? 1 : 0, maxOrder + 1, ts, ts);
  const created = db.prepare('SELECT * FROM vacancies WHERE id = ?').get(result.lastInsertRowid);
  audit(req.admin.username, 'VACANCY_CREATED', 'vacancy', created.id, { title });
  res.status(201).json({ ok: true, item: mapVacancyRow(created) });
});

app.patch('/api/admin/vacancies/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM vacancies WHERE id = ?').get(req.params.id);
  if (!existing) return json(res, 404, { error: 'NOT_FOUND', message: 'Kartu posisi tidak ditemukan.' });
  const title = req.body?.title !== undefined ? clean(req.body.title, 120) : existing.title;
  const description = req.body?.description !== undefined ? clean(req.body.description, 600) : existing.description;
  const imageUrl = req.body?.imageUrl !== undefined ? clean(req.body.imageUrl, 300) : existing.image_url;
  let requirementsJson = existing.requirements_json;
  if (req.body?.requirements !== undefined) {
    const reqs = (Array.isArray(req.body.requirements) ? req.body.requirements : String(req.body.requirements || '').split('\n'))
      .map(item => clean(item, 200))
      .filter(Boolean)
      .slice(0, 6);
    requirementsJson = JSON.stringify(reqs);
  }
  const isBlocked = req.body?.isBlocked !== undefined ? (asBool(req.body.isBlocked) ? 1 : 0) : existing.is_blocked;
  if (!title || !description) {
    return json(res, 422, { error: 'VALIDATION_ERROR', message: 'Judul posisi dan deskripsi wajib diisi.' });
  }
  const ts = nowIso();
  db.prepare('UPDATE vacancies SET title = ?, description = ?, requirements_json = ?, image_url = ?, is_blocked = ?, updated_at = ? WHERE id = ?')
    .run(title, description, requirementsJson, imageUrl, isBlocked, ts, existing.id);
  const updated = db.prepare('SELECT * FROM vacancies WHERE id = ?').get(existing.id);
  audit(req.admin.username, 'VACANCY_UPDATED', 'vacancy', existing.id, { title, isBlocked: Boolean(isBlocked) });
  res.json({ ok: true, item: mapVacancyRow(updated) });
});

app.delete('/api/admin/vacancies/:id', requireAdmin, (req, res) => {
  const existing = db.prepare('SELECT * FROM vacancies WHERE id = ?').get(req.params.id);
  if (!existing) return json(res, 404, { error: 'NOT_FOUND', message: 'Kartu posisi tidak ditemukan.' });
  db.prepare('DELETE FROM vacancies WHERE id = ?').run(existing.id);
  audit(req.admin.username, 'VACANCY_DELETED', 'vacancy', existing.id, { title: existing.title });
  res.json({ ok: true, deletedId: existing.id });
});

app.post('/api/auth/login', (req, res) => {
  ensureDefaultAdminUser();

const DEFAULT_VACANCIES = [
  {
    title: 'Security Guard',
    description: 'Menjaga keamanan, ketertiban, serta melakukan patroli area dan pemeriksaan akses keluar-masuk di lingkungan perusahaan mitra sesuai SOP.',
    requirements: [
      'Memiliki sertifikat & KTA Gada Pratama aktif',
      'Sehat jasmani & rohani, siap bekerja sistem shift',
      'Disiplin, jujur, dan komunikatif',
    ],
    image_url: '/assets/images/services/solusi-security-guard.jpg',
    is_blocked: 1,
  },
  {
    title: 'Production Operator',
    description: 'Mengoperasikan mesin dan lini produksi pabrik, memantau kualitas output, serta mematuhi standar keselamatan kerja (K3).',
    requirements: [
      'Pendidikan minimal SMA/SMK sederajat',
      'Teliti, cekatan, dan terbiasa dengan target produksi',
      'Siap bekerja dalam sistem shift pabrik',
    ],
    image_url: '/assets/images/services/solusi-production-operator.jpg',
    is_blocked: 1,
  },
  {
    title: 'Logistic',
    description: 'Menangani penerimaan barang, penataan stok gudang, scanning barcode, pengemasan, serta persiapan pengiriman secara akurat.',
    requirements: [
      'Pendidikan minimal SMA/SMK sederajat',
      'Memahami alur gudang / stock opname menjadi nilai tambah',
      'Teliti, rapi, dan mampu bekerja sama dalam tim',
    ],
    image_url: '/assets/images/services/solusi-logistic.jpg',
    is_blocked: 1,
  },
  {
    title: 'Front Office',
    description: 'Menyambut tamu dan klien perusahaan, mengelola registrasi pengunjung, serta menangani korespondensi resepsionis secara profesional.',
    requirements: [
      'Berpenampilan rapi, ramah, dan komunikatif',
      'Menguasai dasar komputer & administrasi kantor',
      'Pendidikan minimal SMA/SMK atau D3/S1',
    ],
    image_url: '/assets/images/services/solusi-front-office.jpg',
    is_blocked: 1,
  },
  {
    title: 'Maintenance Technician',
    description: 'Melakukan inspeksi rutin, perawatan berkala, serta perbaikan fasilitas mekanikal, elektrikal (ME), dan unit HVAC gedung.',
    requirements: [
      'Lulusan SMK Teknik Listrik / Mesin / Pendingin',
      'Berpengalaman perawatan kelistrikan, AC, dan utilitas gedung',
      'Responsif dalam penanganan gangguan teknis',
    ],
    image_url: '/assets/images/services/solusi-maintenance-technician.jpg',
    is_blocked: 1,
  },
  {
    title: 'Cleaning Service',
    description: 'Menjaga kebersihan, higienitas, dan kerapian area kerja, ruang pertemuan, lobi, serta fasilitas umum di lingkungan klien.',
    requirements: [
      'Rajin, teliti, dan menjaga kebersihan diri & seragam',
      'Memahami penggunaan alat & chemical kebersihan dasar',
      'Jujur, sopan, dan siap ditempatkan sesuai jadwal',
    ],
    image_url: '/assets/images/services/solusi-cleaning-services.jpg',
    is_blocked: 1,
  },
];

function ensureDefaultVacancies() {
  const count = db.prepare('SELECT COUNT(*) AS count FROM vacancies').get().count;
  if (count > 0) return;
  const ts = nowIso();
  const stmt = db.prepare('INSERT INTO vacancies (title, description, requirements_json, image_url, is_blocked, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  DEFAULT_VACANCIES.forEach((item, index) => {
    stmt.run(item.title, item.description, JSON.stringify(item.requirements), item.image_url, item.is_blocked, index + 1, ts, ts);
  });
}

ensureDefaultVacancies();

function mapVacancyRow(row) {
  let requirements = [];
  try { requirements = JSON.parse(row.requirements_json || '[]'); } catch {}
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    requirements: Array.isArray(requirements) ? requirements : [],
    imageUrl: row.image_url,
    isBlocked: Boolean(row.is_blocked),
    sortOrder: row.sort_order,
    updatedAt: row.updated_at,
  };
}
  const username = clean(req.body?.username, 180).toLowerCase();
  const configuredUsername = clean(process.env.AUTH_HR_USERNAME, 180).toLowerCase();
  if (!configuredUsername && !db.prepare('SELECT 1 FROM admin_users LIMIT 1').get()) {
    return json(res, 503, { error: 'AUTH_NOT_CONFIGURED', message: 'Kredensial Admin HR belum dikonfigurasi di server.' });
  }
  if (!verifyAdminCredentials(username, req.body?.password)) {
    return json(res, 401, { error: 'INVALID_CREDENTIALS', message: 'Email atau password tidak sesuai.' });
  }
  const raw = token();
  const created = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
  db.prepare('INSERT INTO admin_sessions (token_hash, username, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?)')
    .run(hash(raw), username, created, nowIso(), nowIso());
  audit(username, 'LOGIN', 'admin_session', username);
  res.setHeader('Set-Cookie', `gmi_hr_session=${encodeURIComponent(raw)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_SECONDS}`);
  res.json({ ok: true, user: { username, role: 'HR_ADMIN' }, expiresAt: created });
});

app.post('/api/auth/change-password', requireAdmin, (req, res) => {
  const currentPassword = String(req.body?.currentPassword || '');
  const newPassword = String(req.body?.newPassword || '');
  const confirmPassword = String(req.body?.confirmPassword || '');
  if (!currentPassword || !newPassword) {
    return json(res, 422, { error: 'VALIDATION_ERROR', message: 'Password saat ini dan password baru wajib diisi.' });
  }
  if (newPassword.length < 8) {
    return json(res, 422, { error: 'VALIDATION_ERROR', message: 'Password baru minimal 8 karakter.' });
  }
  if (confirmPassword && newPassword !== confirmPassword) {
    return json(res, 422, { error: 'VALIDATION_ERROR', message: 'Konfirmasi password baru tidak cocok.' });
  }
  if (!verifyAdminCredentials(req.admin.username, currentPassword)) {
    return json(res, 401, { error: 'INVALID_CREDENTIALS', message: 'Password saat ini tidak sesuai.' });
  }
  const ts = nowIso();
  const newHash = hashPassword(newPassword);
  const existing = db.prepare('SELECT id FROM admin_users WHERE username = ?').get(req.admin.username);
  if (existing) {
    db.prepare('UPDATE admin_users SET password_hash = ?, updated_at = ? WHERE id = ?').run(newHash, ts, existing.id);
  } else {
    db.prepare('INSERT INTO admin_users (username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(req.admin.username, newHash, ts, ts);
  }
  audit(req.admin.username, 'PASSWORD_CHANGED', 'admin_user', req.admin.username);
  res.json({ ok: true, message: 'Password berhasil diperbarui.' });
});

app.post('/api/auth/logout', (req, res) => {
  const raw = sessionToken(req);
  if (raw) db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').run(hash(raw));
  res.setHeader('Set-Cookie', 'gmi_hr_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAdmin, (req, res) => res.json({ ok: true, user: { username: req.admin.username, role: 'HR_ADMIN' }, expiresAt: req.admin.expires_at }));

app.post('/api/contact-requests', (req, res) => {
  const { data, errors } = validateContact(req.body || {});
  if (Object.keys(errors).length) return json(res, 422, { error: 'VALIDATION_ERROR', fields: errors });
  const createdAt = nowIso();
  const publicId = `GMI-CON-${new Date().getFullYear()}-${token(6).toUpperCase()}`;
  const result = db.prepare(`INSERT INTO contact_requests (public_id, name, company, email, phone, service, download_compro, subject, message, consent, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'NEW', ?, ?)`).run(publicId, data.name, data.company, data.email, data.phone, data.service, data.download_compro ? 1 : 0, data.subject, data.message, 1, createdAt, createdAt);
  let downloadUrl = null;
  if (data.download_compro) {
    const rawGrant = token(32);
    const expiresAt = new Date(Date.now() + DOWNLOAD_TTL_SECONDS * 1000).toISOString();
    db.prepare('INSERT INTO download_grants (contact_request_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)').run(result.lastInsertRowid, hash(rawGrant), expiresAt, createdAt);
    downloadUrl = `/api/company-profile/download?token=${encodeURIComponent(rawGrant)}`;
  }
  res.status(201).json({ ok: true, requestId: publicId, downloadUrl, downloadExpiresAt: downloadUrl ? new Date(Date.now() + DOWNLOAD_TTL_SECONDS * 1000).toISOString() : null });
});

app.get('/api/company-profile/download', (req, res) => {
  const raw = clean(req.query.token, 100);
  const grant = db.prepare('SELECT * FROM download_grants WHERE token_hash = ? AND expires_at > ?').get(hash(raw), nowIso());
  if (!grant || grant.download_count >= 3) return json(res, 403, { error: 'DOWNLOAD_NOT_ALLOWED', message: 'Link download tidak valid atau sudah kedaluwarsa.' });
  if (!fs.existsSync(COMPANY_PROFILE_PATH)) return json(res, 404, { error: 'FILE_NOT_FOUND', message: 'Company profile belum tersedia.' });
  db.prepare('UPDATE download_grants SET download_count = download_count + 1, last_downloaded_at = ? WHERE id = ?').run(nowIso(), grant.id);
  res.download(COMPANY_PROFILE_PATH, 'company-profile.pdf');
});

app.post('/api/applications', async (req, res) => {
  try {
    const { fields, files } = await parseMultipart(req);
    const { data, errors } = validateApplication(fields, files);
    if (Object.keys(errors).length) return json(res, 422, { error: 'VALIDATION_ERROR', fields: errors });
    const createdAt = nowIso();
    const appNo = applicationNumber();
    const result = db.prepare(`INSERT INTO applicants (
      application_number, full_name, nickname, position, preferred_location, gender, birth_place, birth_date, nik, family_card_number,
      marital_status, email, phone, whatsapp, province, city, district, village, postal_code, address_id, domicile_address,
      last_education, education_institution, education_major, education_city, graduation_year, final_score,
      security_certificate_level, security_experience_years, emergency_name, emergency_relationship, emergency_phone,
      available_start_date, salary_expectation, employment_preference, status, payload_json, submitted_at, updated_at
    ) VALUES (${Array.from({ length: 35 }, () => '?').join(', ')}, 'SUBMITTED', ?, ?, ?)`)
      .run(appNo, data.full_name, data.nickname || null, data.position, data.preferred_location, data.gender, data.birth_place, data.birth_date, data.nik, data.family_card_number || null,
        data.marital_status, data.email.toLowerCase(), data.phone, data.whatsapp, data.province, data.city, data.district || null, data.village || null, data.postal_code || null, data.address_id, data.domicile_address || null,
        data.last_education, data.education_institution, data.education_major || null, data.education_city || null, Number(data.graduation_year), data.final_score || null,
        data.security_certificate_level, Number(data.security_experience_years || 0), data.emergency_name, data.emergency_relationship, data.emergency_phone,
        data.available_start_date, data.salary_expectation || null, data.employment_preference || null, JSON.stringify(data), createdAt, createdAt);
    const applicantId = Number(result.lastInsertRowid);
    const applicantDir = path.join(UPLOAD_DIR, appNo);
    await fsp.mkdir(applicantDir, { recursive: true });
    for (const file of files) {
      const extension = path.extname(file.filename || '').toLowerCase().replace(/[^a-z0-9.]/g, '') || '.bin';
      const storedName = `${file.fieldName}${extension}`;
      const storedPath = path.join(applicantDir, storedName);
      await fsp.writeFile(storedPath, file.buffer, { flag: 'wx' });
      db.prepare('INSERT INTO applicant_documents (applicant_id, document_type, original_name, stored_name, storage_path, mime_type, size_bytes, sha256, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(applicantId, file.fieldName, clean(file.filename, 200), storedName, path.relative(DATA_DIR, storedPath), file.mimeType || 'application/octet-stream', file.size, crypto.createHash('sha256').update(file.buffer).digest('hex'), createdAt);
    }
    res.status(201).json({ ok: true, applicationNumber: appNo, status: 'SUBMITTED' });
  } catch (error) {
    console.error('[applications]', error);
    json(res, 400, { error: 'APPLICATION_FAILED', message: error.message || 'Lamaran tidak dapat disimpan.' });
  }
});

app.get('/api/admin/summary', requireAdmin, (_req, res) => {
  const total = db.prepare('SELECT COUNT(*) AS count FROM applicants').get().count;
  const submitted = db.prepare("SELECT COUNT(*) AS count FROM applicants WHERE status = 'SUBMITTED'").get().count;
  const inProcess = db.prepare("SELECT COUNT(*) AS count FROM applicants WHERE status IN ('IN_REVIEW', 'SHORTLISTED')").get().count;
  const hired = db.prepare("SELECT COUNT(*) AS count FROM applicants WHERE status = 'HIRED'").get().count;
  const contacts = db.prepare('SELECT COUNT(*) AS count FROM contact_requests').get().count;
  res.json({ total, submitted, inProcess, hired, contacts });
});

app.get('/api/admin/applications', requireAdmin, (req, res) => {
  const q = clean(req.query.search, 120).toLowerCase();
  const status = clean(req.query.status, 30);
  const rows = db.prepare(`SELECT id, application_number AS appNo, full_name AS name, nickname, position, preferred_location AS location,
    nik, family_card_number AS familyCardNumber, gender, birth_place AS birthPlace, birth_date AS birthDate, marital_status AS maritalStatus,
    last_education AS education, education_institution AS educationInstitution, education_major AS educationMajor, graduation_year AS graduationYear,
    security_certificate_level AS cert, security_experience_years AS experienceYears,
    province, city, address_id AS addressId, domicile_address AS domicileAddress,
    emergency_name AS emergencyName, emergency_relationship AS emergencyRelationship, emergency_phone AS emergencyPhone,
    available_start_date AS availableStartDate, salary_expectation AS salaryExpectation,
    submitted_at AS submitted, status, phone, whatsapp, email, payload_json
    FROM applicants
    WHERE (? = '' OR lower(full_name) LIKE '%' || ? || '%' OR lower(application_number) LIKE '%' || ? || '%' OR lower(position) LIKE '%' || ? || '%')
      AND (? = '' OR status = ?) ORDER BY submitted_at DESC`).all(q, q, q, q, status, status)
    .map(({ payload_json, ...row }) => {
      let extra = {};
      try { extra = JSON.parse(payload_json || '{}'); } catch {}
      return {
        ...row,
        heightCm: extra.height_cm || '',
        weightKg: extra.weight_kg || '',
        shirtSize: extra.shirt_size || '',
        pantsSize: extra.pants_size || '',
        shoeSize: extra.shoe_size || '',
      };
    });
  res.json({ items: rows, total: rows.length });
});

app.get('/api/admin/applications/export.xlsx', requireAdmin, async (req, res) => {
  try {
    const q = clean(req.query.search, 120).toLowerCase();
    const status = clean(req.query.status, 30);
    const rows = db.prepare(`SELECT a.*, GROUP_CONCAT(d.document_type || ': ' || d.original_name, '; ') AS doc_list
      FROM applicants a
      LEFT JOIN applicant_documents d ON d.applicant_id = a.id
      WHERE (? = '' OR lower(a.full_name) LIKE '%' || ? || '%' OR lower(a.application_number) LIKE '%' || ? || '%' OR lower(a.position) LIKE '%' || ? || '%')
        AND (? = '' OR a.status = ?)
      GROUP BY a.id
      ORDER BY a.submitted_at DESC`).all(q, q, q, q, status, status);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'PT Group Mitra Indonesia - HRIS';
    workbook.created = new Date();
    const sheet = workbook.addWorksheet('Database Pelamar GMI', { views: [{ state: 'frozen', ySplit: 1 }] });

    const columns = [
      { header: 'No. Registrasi', key: 'application_number', width: 20 },
      { header: 'Tanggal Daftar', key: 'submitted_at', width: 22 },
      { header: 'Status Seleksi', key: 'status', width: 15 },
      { header: 'Posisi Dilamar', key: 'position', width: 28 },
      { header: 'Lokasi Penempatan', key: 'preferred_location', width: 24 },
      { header: 'Nama Lengkap', key: 'full_name', width: 26 },
      { header: 'Nama Panggilan', key: 'nickname', width: 16 },
      { header: 'NIK (16 Digit)', key: 'nik', width: 20 },
      { header: 'No. Kartu Keluarga', key: 'family_card_number', width: 20 },
      { header: 'Jenis Kelamin', key: 'gender', width: 14 },
      { header: 'Tempat Lahir', key: 'birth_place', width: 16 },
      { header: 'Tanggal Lahir', key: 'birth_date', width: 14 },
      { header: 'Status Pernikahan', key: 'marital_status', width: 18 },
      { header: 'Email', key: 'email', width: 28 },
      { header: 'Telepon', key: 'phone', width: 16 },
      { header: 'WhatsApp', key: 'whatsapp', width: 16 },
      { header: 'Provinsi', key: 'province', width: 18 },
      { header: 'Kota / Kabupaten', key: 'city', width: 20 },
      { header: 'Kecamatan', key: 'district', width: 18 },
      { header: 'Kelurahan', key: 'village', width: 18 },
      { header: 'Kode Pos', key: 'postal_code', width: 10 },
      { header: 'Alamat KTP', key: 'address_id', width: 38 },
      { header: 'Alamat Domisili', key: 'domicile_address', width: 38 },
      { header: 'Pendidikan Terakhir', key: 'last_education', width: 20 },
      { header: 'Institusi Pendidikan', key: 'education_institution', width: 26 },
      { header: 'Jurusan', key: 'education_major', width: 20 },
      { header: 'Kota Institusi', key: 'education_city', width: 18 },
      { header: 'Tahun Lulus', key: 'graduation_year', width: 12 },
      { header: 'Nilai / IPK', key: 'final_score', width: 12 },
      { header: 'Sertifikasi Security', key: 'security_certificate_level', width: 22 },
      { header: 'Pengalaman (Tahun)', key: 'security_experience_years', width: 18 },
      { header: 'Tinggi (cm)', key: 'height_cm', width: 12 },
      { header: 'Berat (kg)', key: 'weight_kg', width: 12 },
      { header: 'Ukuran Baju', key: 'shirt_size', width: 12 },
      { header: 'Ukuran Celana', key: 'pants_size', width: 14 },
      { header: 'Ukuran Sepatu', key: 'shoe_size', width: 14 },
      { header: 'Siap Shift', key: 'ready_for_shift', width: 12 },
      { header: 'Siap Penempatan', key: 'ready_for_placement', width: 16 },
      { header: 'Kontak Darurat', key: 'emergency_name', width: 22 },
      { header: 'Hubungan Darurat', key: 'emergency_relationship', width: 18 },
      { header: 'Telepon Darurat', key: 'emergency_phone', width: 16 },
      { header: 'Mulai Tersedia', key: 'available_start_date', width: 16 },
      { header: 'Ekspektasi Gaji', key: 'salary_expectation', width: 18 },
      { header: 'Preferensi Kerja', key: 'employment_preference', width: 20 },
      { header: 'Dokumen Terlampir', key: 'doc_list', width: 42 },
    ];
    sheet.columns = columns;

    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
    headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF061E43' } };
    headerRow.alignment = { vertical: 'middle', horizontal: 'left' };
    headerRow.height = 24;

    rows.forEach((row, index) => {
      let extra = {};
      try { extra = JSON.parse(row.payload_json || '{}'); } catch {}
      const excelRow = sheet.addRow({
        ...row,
        submitted_at: row.submitted_at ? new Date(row.submitted_at).toLocaleString('id-ID') : '',
        height_cm: extra.height_cm || '',
        weight_kg: extra.weight_kg || '',
        shirt_size: extra.shirt_size || '',
        pants_size: extra.pants_size || '',
        shoe_size: extra.shoe_size || '',
        ready_for_shift: extra.ready_for_shift || '',
        ready_for_placement: extra.ready_for_placement || '',
        doc_list: row.doc_list || '-',
      });
      if (index % 2 === 1) {
        excelRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      excelRow.alignment = { vertical: 'top', wrapText: true };
    });

    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(rows.length + 1, 1), column: columns.length } };

    const buffer = await workbook.xlsx.writeBuffer();
    const filename = `gmi-database-pelamar-${new Date().toISOString().slice(0, 10)}.xlsx`;
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(Buffer.from(buffer));
  } catch (error) {
    console.error('[export.xlsx]', error);
    json(res, 500, { error: 'EXPORT_FAILED', message: 'Gagal membuat file Excel (.xlsx).' });
  }
});

app.get('/api/admin/applications/:id', requireAdmin, (req, res) => {
  const row = db.prepare('SELECT * FROM applicants WHERE id = ? OR application_number = ?').get(req.params.id, req.params.id);
  if (!row) return json(res, 404, { error: 'NOT_FOUND', message: 'Pelamar tidak ditemukan.' });
  const documents = db.prepare('SELECT document_type AS type, original_name AS name, mime_type AS mimeType, size_bytes AS sizeBytes, created_at AS createdAt FROM applicant_documents WHERE applicant_id = ?').all(row.id);
  const payload = JSON.parse(row.payload_json || '{}');
  delete row.payload_json;
  res.json({ ...row, documents, payload });
});

app.get('/api/admin/applications/:id/documents/:docType', requireAdmin, (req, res) => {
  const applicant = db.prepare('SELECT id FROM applicants WHERE id = ? OR application_number = ?').get(req.params.id, req.params.id);
  if (!applicant) return json(res, 404, { error: 'NOT_FOUND', message: 'Pelamar tidak ditemukan.' });
  const doc = db.prepare('SELECT * FROM applicant_documents WHERE applicant_id = ? AND document_type = ?').get(applicant.id, clean(req.params.docType, 60));
  if (!doc) return json(res, 404, { error: 'NOT_FOUND', message: 'Dokumen tidak ditemukan.' });
  const fullPath = path.resolve(DATA_DIR, doc.storage_path);
  if (!fullPath.startsWith(UPLOAD_DIR) || !fs.existsSync(fullPath)) {
    return json(res, 404, { error: 'FILE_NOT_FOUND', message: 'Berkas fisik tidak ditemukan.' });
  }
  res.download(fullPath, doc.original_name || doc.stored_name);
});

app.patch('/api/admin/applications/:id/status', requireAdmin, (req, res) => {
  const nextStatus = clean(req.body?.status, 30);
  if (!ALLOWED_STATUSES.has(nextStatus)) return json(res, 422, { error: 'INVALID_STATUS', message: 'Status seleksi tidak valid.' });
  const row = db.prepare('SELECT id, application_number FROM applicants WHERE id = ? OR application_number = ?').get(req.params.id, req.params.id);
  if (!row) return json(res, 404, { error: 'NOT_FOUND', message: 'Pelamar tidak ditemukan.' });
  db.prepare('UPDATE applicants SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, nowIso(), row.id);
  audit(req.admin.username, 'STATUS_CHANGED', 'applicant', row.id, { applicationNumber: row.application_number, status: nextStatus });
  res.json({ ok: true, id: row.id, status: nextStatus });
});

const ALLOWED_CONTACT_STATUSES = new Set(['NEW', 'CONTACTED', 'ARCHIVED']);

app.get('/api/admin/contact-requests', requireAdmin, (req, res) => {
  const q = clean(req.query.search, 120).toLowerCase();
  const status = clean(req.query.status, 30);
  const rows = db.prepare(`SELECT cr.public_id AS id, cr.name, cr.company, cr.email, cr.phone, cr.service,
    cr.download_compro AS downloadCompro, cr.subject, cr.message, cr.status, cr.created_at AS createdAt,
    COALESCE(MAX(dg.download_count), 0) AS downloadCount
    FROM contact_requests cr
    LEFT JOIN download_grants dg ON dg.contact_request_id = cr.id
    WHERE (? = '' OR lower(cr.name) LIKE '%' || ? || '%' OR lower(cr.company) LIKE '%' || ? || '%' OR lower(cr.email) LIKE '%' || ? || '%' OR lower(cr.subject) LIKE '%' || ? || '%')
      AND (? = '' OR cr.status = ?)
    GROUP BY cr.id
    ORDER BY cr.created_at DESC`).all(q, q, q, q, q, status, status);
  res.json({ items: rows, total: rows.length });
});

app.patch('/api/admin/contact-requests/:id/status', requireAdmin, (req, res) => {
  const nextStatus = clean(req.body?.status, 30);
  if (!ALLOWED_CONTACT_STATUSES.has(nextStatus)) {
    return json(res, 422, { error: 'INVALID_STATUS', message: 'Status permintaan tamu tidak valid.' });
  }
  const row = db.prepare('SELECT id, public_id FROM contact_requests WHERE public_id = ? OR id = ?').get(req.params.id, req.params.id);
  if (!row) return json(res, 404, { error: 'NOT_FOUND', message: 'Data tamu tidak ditemukan.' });
  db.prepare('UPDATE contact_requests SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, nowIso(), row.id);
  audit(req.admin.username, 'CONTACT_STATUS_CHANGED', 'contact_request', row.public_id, { status: nextStatus });
  res.json({ ok: true, id: row.public_id, status: nextStatus });
});

const distDir = path.join(ROOT, 'dist');
if (fs.existsSync(distDir)) app.use(express.static(distDir));
app.listen(PORT, () => console.log(`[gmi-backend] listening on http://localhost:${PORT}`));
