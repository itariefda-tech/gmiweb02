<?php
declare(strict_types=1);

// GMI HR & Recruitment Backend (PHP 8.0+ / SQLite / LiteSpeed cPanel)
// Mirrors server/index.mjs API contract for shared hosting deployment.

header('X-Content-Type-Options: nosniff');

const SESSION_TTL_SECONDS = 8 * 60 * 60;
const DOWNLOAD_TTL_SECONDS = 24 * 60 * 60;
const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_VACANCIES = 18;
const ALLOWED_STATUSES = ['SUBMITTED', 'IN_REVIEW', 'SHORTLISTED', 'HIRED', 'REJECTED'];
const ALLOWED_CONTACT_STATUSES = ['NEW', 'CONTACTED', 'ARCHIVED'];

$publicRoot = dirname(__DIR__);
$homeParent = dirname($publicRoot);
$dataDir = is_writable($homeParent)
    ? $homeParent . DIRECTORY_SEPARATOR . 'gmi_runtime_data'
    : __DIR__ . DIRECTORY_SEPARATOR . 'data';
$uploadDir = $dataDir . DIRECTORY_SEPARATOR . 'applications';
$vacancyUploadDir = $dataDir . DIRECTORY_SEPARATOR . 'vacancies';
$companyProfilePath = $publicRoot . DIRECTORY_SEPARATOR . 'assets' . DIRECTORY_SEPARATOR . 'downloads' . DIRECTORY_SEPARATOR . 'company-profile.pdf';

foreach ([$dataDir, $uploadDir, $vacancyUploadDir] as $dir) {
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
}

$htaccessData = __DIR__ . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . '.htaccess';
if (is_dir(dirname($htaccessData)) && !file_exists($htaccessData)) {
    @file_put_contents($htaccessData, "Require all denied\n");
}

function jsonResponse(int $status, array $body): never
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($body, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function nowIso(): string
{
    return gmdate('Y-m-d\TH:i:s\Z');
}

function cleanStr(mixed $value, int $max = 1000): string
{
    $str = trim((string)($value ?? ''));
    return mb_substr($str, 0, $max, 'UTF-8');
}

function asBool(mixed $value): bool
{
    if (is_bool($value)) return $value;
    return in_array(strtolower((string)($value ?? '')), ['1', 'true', 'on', 'yes'], true);
}

function hashToken(string $value): string
{
    return hash('sha256', $value);
}

function randomToken(int $bytes = 32): string
{
    return bin2hex(random_bytes($bytes));
}

function isValidEmail(string $email): bool
{
    return (bool)filter_var($email, FILTER_VALIDATE_EMAIL);
}

function isValidPhone(string $phone): bool
{
    return (bool)preg_match('/^[+0-9()\-\s]{8,25}$/', $phone);
}

try {
    $db = new PDO('sqlite:' . $dataDir . DIRECTORY_SEPARATOR . 'gmi.sqlite');
    $db->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $db->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $db->exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;');
} catch (Throwable $e) {
    jsonResponse(500, ['error' => 'DB_ERROR', 'message' => 'Koneksi database gagal: ' . $e->getMessage()]);
}

$db->exec("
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
");

function ensureDefaultAdminUser(PDO $db): void
{
    $user = strtolower(cleanStr(getenv('AUTH_HR_USERNAME') ?: 'kahfi@gmi.com', 180));
    $pass = getenv('AUTH_HR_PASSWORD') ?: 'trial1234';
    $stmt = $db->prepare('SELECT id FROM admin_users WHERE username = ?');
    $stmt->execute([$user]);
    if (!$stmt->fetch()) {
        $ts = nowIso();
        $db->prepare('INSERT INTO admin_users (username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)')
            ->execute([$user, password_hash($pass, PASSWORD_DEFAULT), $ts, $ts]);
    }
}

function ensureDefaultVacancies(PDO $db): void
{
    $count = (int)$db->query('SELECT COUNT(*) FROM vacancies')->fetchColumn();
    if ($count > 0) return;
    $defaults = [
        [
            'title' => 'Security Guard',
            'description' => 'Menjaga keamanan, ketertiban, serta melakukan patroli area dan pemeriksaan akses keluar-masuk di lingkungan perusahaan mitra sesuai SOP.',
            'requirements' => ['Memiliki sertifikat & KTA Gada Pratama aktif', 'Sehat jasmani & rohani, siap bekerja sistem shift', 'Disiplin, jujur, dan komunikatif'],
            'image_url' => '/assets/images/services/solusi-security-guard.jpg',
        ],
        [
            'title' => 'Production Operator',
            'description' => 'Mengoperasikan mesin dan lini produksi pabrik, memantau kualitas output, serta mematuhi standar keselamatan kerja (K3).',
            'requirements' => ['Pendidikan minimal SMA/SMK sederajat', 'Teliti, cekatan, dan terbiasa dengan target produksi', 'Siap bekerja dalam sistem shift pabrik'],
            'image_url' => '/assets/images/services/solusi-production-operator.jpg',
        ],
        [
            'title' => 'Logistic',
            'description' => 'Menangani penerimaan barang, penataan stok gudang, scanning barcode, pengemasan, serta persiapan pengiriman secara akurat.',
            'requirements' => ['Pendidikan minimal SMA/SMK sederajat', 'Memahami alur gudang / stock opname menjadi nilai tambah', 'Teliti, rapi, dan mampu bekerja sama dalam tim'],
            'image_url' => '/assets/images/services/solusi-logistic.jpg',
        ],
        [
            'title' => 'Front Office',
            'description' => 'Menyambut tamu dan klien perusahaan, mengelola registrasi pengunjung, serta menangani korespondensi resepsionis secara profesional.',
            'requirements' => ['Berpenampilan rapi, ramah, dan komunikatif', 'Menguasai dasar komputer & administrasi kantor', 'Pendidikan minimal SMA/SMK atau D3/S1'],
            'image_url' => '/assets/images/services/solusi-front-office.jpg',
        ],
        [
            'title' => 'Maintenance Technician',
            'description' => 'Melakukan inspeksi rutin, perawatan berkala, serta perbaikan fasilitas mekanikal, elektrikal (ME), dan unit HVAC gedung.',
            'requirements' => ['Lulusan SMK Teknik Listrik / Mesin / Pendingin', 'Berpengalaman perawatan kelistrikan, AC, dan utilitas gedung', 'Responsif dalam penanganan gangguan teknis'],
            'image_url' => '/assets/images/services/solusi-maintenance-technician.jpg',
        ],
        [
            'title' => 'Cleaning Service',
            'description' => 'Menjaga kebersihan, higienitas, dan kerapian area kerja, ruang pertemuan, lobi, serta fasilitas umum di lingkungan klien.',
            'requirements' => ['Rajin, teliti, dan menjaga kebersihan diri & seragam', 'Memahami penggunaan alat & chemical kebersihan dasar', 'Jujur, sopan, dan siap ditempatkan sesuai jadwal'],
            'image_url' => '/assets/images/services/solusi-cleaning-services.jpg',
        ],
    ];
    $ts = nowIso();
    $stmt = $db->prepare('INSERT INTO vacancies (title, description, requirements_json, image_url, is_blocked, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, 1, ?, ?, ?)');
    foreach ($defaults as $i => $item) {
        $stmt->execute([$item['title'], $item['description'], json_encode($item['requirements'], JSON_UNESCAPED_UNICODE), $item['image_url'], $i + 1, $ts, $ts]);
    }
}

ensureDefaultAdminUser($db);
ensureDefaultVacancies($db);

function audit(PDO $db, string $actor, string $action, string $entityType, string $entityId, array $metadata = []): void
{
    $db->prepare('INSERT INTO audit_events (actor, action, entity_type, entity_id, metadata_json, created_at) VALUES (?, ?, ?, ?, ?, ?)')
        ->execute([$actor, $action, $entityType, $entityId, json_encode($metadata, JSON_UNESCAPED_UNICODE), nowIso()]);
}

function getSessionToken(): string
{
    if (!empty($_COOKIE['gmi_hr_session'])) {
        return (string)$_COOKIE['gmi_hr_session'];
    }
    $auth = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    return preg_replace('/^Bearer\s+/i', '', $auth);
}

function requireAdmin(PDO $db): array
{
    $raw = getSessionToken();
    if ($raw === '') {
        jsonResponse(401, ['error' => 'AUTH_REQUIRED', 'message' => 'Sesi Admin HR diperlukan.']);
    }
    $stmt = $db->prepare('SELECT * FROM admin_sessions WHERE token_hash = ? AND expires_at > ?');
    $stmt->execute([hashToken($raw), nowIso()]);
    $session = $stmt->fetch();
    if (!$session) {
        jsonResponse(401, ['error' => 'AUTH_REQUIRED', 'message' => 'Sesi Admin HR sudah berakhir.']);
    }
    $db->prepare('UPDATE admin_sessions SET last_seen_at = ? WHERE id = ?')->execute([nowIso(), $session['id']]);
    return $session;
}

function readJsonBody(): array
{
    $raw = file_get_contents('php://input');
    $decoded = json_decode($raw ?: '{}', true);
    return is_array($decoded) ? $decoded : [];
}

function mapVacancyRow(array $row): array
{
    $reqs = json_decode($row['requirements_json'] ?? '[]', true);
    return [
        'id' => (int)$row['id'],
        'title' => $row['title'],
        'description' => $row['description'],
        'requirements' => is_array($reqs) ? $reqs : [],
        'imageUrl' => $row['image_url'],
        'isBlocked' => (bool)$row['is_blocked'],
        'sortOrder' => (int)$row['sort_order'],
        'updatedAt' => $row['updated_at'],
    ];
}

function buildXlsx(array $headers, array $rows): string
{
    $colName = static function (int $idx): string {
        $name = '';
        $idx++;
        while ($idx > 0) {
            $rem = ($idx - 1) % 26;
            $name = chr(65 + $rem) . $name;
            $idx = intdiv($idx - 1, 26);
        }
        return $name;
    };
    $xmlEsc = static fn(string $v): string => htmlspecialchars($v, ENT_XML1 | ENT_QUOTES, 'UTF-8');

    $sheetRows = '<row r="1" ht="24" customHeight="1">';
    foreach ($headers as $cIdx => $h) {
        $ref = $colName($cIdx) . '1';
        $sheetRows .= '<c r="' . $ref . '" t="inlineStr" s="1"><is><t>' . $xmlEsc((string)$h) . '</t></is></c>';
    }
    $sheetRows .= '</row>';

    foreach ($rows as $rIdx => $row) {
        $rNum = $rIdx + 2;
        $sheetRows .= '<row r="' . $rNum . '">';
        foreach ($row as $cIdx => $val) {
            $ref = $colName($cIdx) . $rNum;
            $sheetRows .= '<c r="' . $ref . '" t="inlineStr"><is><t>' . $xmlEsc((string)($val ?? '')) . '</t></is></c>';
        }
        $sheetRows .= '</row>';
    }

    $tmp = tempnam(sys_get_temp_dir(), 'gmi_xlsx_');
    $zip = new ZipArchive();
    $zip->open($tmp, ZipArchive::CREATE | ZipArchive::OVERWRITE);
    $zip->addFromString('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-officedocument.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
    $zip->addFromString('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    $zip->addFromString('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    $zip->addFromString('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Database Pelamar GMI" sheetId="1" r:id="rId1"/></sheets></workbook>');
    $zip->addFromString('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF061E43"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs></styleSheet>');
    $zip->addFromString('xl/worksheets/sheet1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>' . $sheetRows . '</sheetData></worksheet>');
    $zip->close();
    $binary = file_get_contents($tmp);
    @unlink($tmp);
    return $binary ?: '';
}

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$uriPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$route = preg_replace('#^/api#', '', $uriPath);
if ($route === '') $route = '/';

// Serve uploaded vacancy images: GET /api/vacancies/images/<filename>
if ($method === 'GET' && preg_match('#^/vacancies/images/([A-Za-z0-9._-]+)$#', $route, $m)) {
    $filePath = $vacancyUploadDir . DIRECTORY_SEPARATOR . $m[1];
    if (!is_file($filePath)) {
        jsonResponse(404, ['error' => 'NOT_FOUND', 'message' => 'Gambar tidak ditemukan.']);
    }
    $mime = mime_content_type($filePath) ?: 'image/jpeg';
    header('Content-Type: ' . $mime);
    header('Cache-Control: public, max-age=604800');
    readfile($filePath);
    exit;
}

if ($method === 'GET' && $route === '/health') {
    jsonResponse(200, [
        'ok' => true,
        'service' => 'gmi-hr-backend-php',
        'time' => nowIso(),
        'sqlite' => class_exists('PDO'),
        'zip' => class_exists('ZipArchive'),
    ]);
}

if ($method === 'POST' && $route === '/auth/login') {
    $body = readJsonBody();
    $username = strtolower(cleanStr($body['username'] ?? '', 180));
    $password = (string)($body['password'] ?? '');
    $stmt = $db->prepare('SELECT username, password_hash FROM admin_users WHERE username = ?');
    $stmt->execute([$username]);
    $user = $stmt->fetch();
    if (!$user || !password_verify($password, $user['password_hash'])) {
        jsonResponse(401, ['error' => 'INVALID_CREDENTIALS', 'message' => 'Email atau password tidak sesuai.']);
    }
    $raw = randomToken();
    $expiresAt = gmdate('Y-m-d\TH:i:s\Z', time() + SESSION_TTL_SECONDS);
    $ts = nowIso();
    $db->prepare('INSERT INTO admin_sessions (token_hash, username, expires_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?)')
        ->execute([hashToken($raw), $username, $expiresAt, $ts, $ts]);
    audit($db, $username, 'LOGIN', 'admin_session', $username);
    setcookie('gmi_hr_session', $raw, [
        'expires' => time() + SESSION_TTL_SECONDS,
        'path' => '/',
        'httponly' => true,
        'samesite' => 'Lax',
        'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off'),
    ]);
    jsonResponse(200, ['ok' => true, 'user' => ['username' => $username, 'role' => 'HR_ADMIN'], 'expiresAt' => $expiresAt]);
}

if ($method === 'POST' && $route === '/auth/logout') {
    $raw = getSessionToken();
    if ($raw !== '') {
        $db->prepare('DELETE FROM admin_sessions WHERE token_hash = ?')->execute([hashToken($raw)]);
    }
    setcookie('gmi_hr_session', '', ['expires' => time() - 3600, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax']);
    jsonResponse(200, ['ok' => true]);
}

if ($method === 'GET' && $route === '/auth/me') {
    $session = requireAdmin($db);
    jsonResponse(200, ['ok' => true, 'user' => ['username' => $session['username'], 'role' => 'HR_ADMIN'], 'expiresAt' => $session['expires_at']]);
}

if ($method === 'POST' && $route === '/auth/change-password') {
    $session = requireAdmin($db);
    $body = readJsonBody();
    $currentPassword = (string)($body['currentPassword'] ?? '');
    $newPassword = (string)($body['newPassword'] ?? '');
    $confirmPassword = (string)($body['confirmPassword'] ?? '');
    if ($currentPassword === '' || $newPassword === '') {
        jsonResponse(422, ['error' => 'VALIDATION_ERROR', 'message' => 'Password saat ini dan password baru wajib diisi.']);
    }
    if (strlen($newPassword) < 8) {
        jsonResponse(422, ['error' => 'VALIDATION_ERROR', 'message' => 'Password baru minimal 8 karakter.']);
    }
    if ($confirmPassword !== '' && $newPassword !== $confirmPassword) {
        jsonResponse(422, ['error' => 'VALIDATION_ERROR', 'message' => 'Konfirmasi password baru tidak cocok.']);
    }
    $stmt = $db->prepare('SELECT id, password_hash FROM admin_users WHERE username = ?');
    $stmt->execute([$session['username']]);
    $user = $stmt->fetch();
    if (!$user || !password_verify($currentPassword, $user['password_hash'])) {
        jsonResponse(401, ['error' => 'INVALID_CREDENTIALS', 'message' => 'Password saat ini tidak sesuai.']);
    }
    $db->prepare('UPDATE admin_users SET password_hash = ?, updated_at = ? WHERE id = ?')
        ->execute([password_hash($newPassword, PASSWORD_DEFAULT), nowIso(), $user['id']]);
    audit($db, $session['username'], 'PASSWORD_CHANGED', 'admin_user', $session['username']);
    jsonResponse(200, ['ok' => true, 'message' => 'Password berhasil diperbarui.']);
}

// Public vacancies
if ($method === 'GET' && $route === '/vacancies') {
    $rows = $db->query('SELECT * FROM vacancies ORDER BY sort_order ASC, id ASC')->fetchAll();
    jsonResponse(200, ['items' => array_map('mapVacancyRow', $rows), 'total' => count($rows), 'maxItems' => MAX_VACANCIES]);
}

// Admin vacancies CRUD + upload
if ($method === 'GET' && $route === '/admin/vacancies') {
    requireAdmin($db);
    $rows = $db->query('SELECT * FROM vacancies ORDER BY sort_order ASC, id ASC')->fetchAll();
    jsonResponse(200, ['items' => array_map('mapVacancyRow', $rows), 'total' => count($rows), 'maxItems' => MAX_VACANCIES]);
}

if ($method === 'POST' && $route === '/admin/vacancies/upload-image') {
    $session = requireAdmin($db);
    $file = $_FILES['image'] ?? null;
    if (!$file || ($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || ($file['size'] ?? 0) > MAX_FILE_SIZE) {
        jsonResponse(422, ['error' => 'VALIDATION_ERROR', 'message' => 'File gambar wajib dipilih (maks. 5 MB).']);
    }
    $mime = mime_content_type($file['tmp_name']) ?: ($file['type'] ?? '');
    $extMap = ['image/jpeg' => '.jpg', 'image/jpg' => '.jpg', 'image/png' => '.png', 'image/webp' => '.webp'];
    $ext = $extMap[strtolower($mime)] ?? null;
    if (!$ext) {
        jsonResponse(422, ['error' => 'INVALID_FILE_TYPE', 'message' => 'Format gambar harus JPG, PNG, atau WebP.']);
    }
    $filename = 'vacancy-' . (int)(microtime(true) * 1000) . '-' . randomToken(4) . $ext;
    move_uploaded_file($file['tmp_name'], $vacancyUploadDir . DIRECTORY_SEPARATOR . $filename);
    audit($db, $session['username'], 'VACANCY_IMAGE_UPLOADED', 'vacancy_image', $filename);
    jsonResponse(201, ['ok' => true, 'imageUrl' => '/api/vacancies/images/' . $filename]);
}

if ($method === 'POST' && $route === '/admin/vacancies') {
    $session = requireAdmin($db);
    $count = (int)$db->query('SELECT COUNT(*) FROM vacancies')->fetchColumn();
    if ($count >= MAX_VACANCIES) {
        jsonResponse(422, ['error' => 'MAX_VACANCIES_REACHED', 'message' => 'Maksimal ' . MAX_VACANCIES . ' kartu posisi lamaran.']);
    }
    $body = readJsonBody();
    $title = cleanStr($body['title'] ?? '', 120);
    $description = cleanStr($body['description'] ?? '', 600);
    $imageUrl = cleanStr($body['imageUrl'] ?? '/assets/images/services/solusi-security-guard.jpg', 300);
    $rawReqs = is_array($body['requirements'] ?? null) ? $body['requirements'] : explode("\n", (string)($body['requirements'] ?? ''));
    $reqs = array_slice(array_values(array_filter(array_map(static fn($r) => cleanStr($r, 200), $rawReqs))), 0, 6);
    $isBlocked = array_key_exists('isBlocked', $body) ? (asBool($body['isBlocked']) ? 1 : 0) : 1;
    if ($title === '' || $description === '') {
        jsonResponse(422, ['error' => 'VALIDATION_ERROR', 'message' => 'Judul posisi dan deskripsi wajib diisi.']);
    }
    $maxOrder = (int)$db->query('SELECT COALESCE(MAX(sort_order), 0) FROM vacancies')->fetchColumn();
    $ts = nowIso();
    $db->prepare('INSERT INTO vacancies (title, description, requirements_json, image_url, is_blocked, sort_order, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        ->execute([$title, $description, json_encode($reqs, JSON_UNESCAPED_UNICODE), $imageUrl, $isBlocked, $maxOrder + 1, $ts, $ts]);
    $id = (int)$db->lastInsertId();
    $stmt = $db->prepare('SELECT * FROM vacancies WHERE id = ?');
    $stmt->execute([$id]);
    audit($db, $session['username'], 'VACANCY_CREATED', 'vacancy', (string)$id, ['title' => $title]);
    jsonResponse(201, ['ok' => true, 'item' => mapVacancyRow($stmt->fetch())]);
}

if ($method === 'PATCH' && preg_match('#^/admin/vacancies/(\d+)$#', $route, $m)) {
    $session = requireAdmin($db);
    $stmt = $db->prepare('SELECT * FROM vacancies WHERE id = ?');
    $stmt->execute([(int)$m[1]]);
    $existing = $stmt->fetch();
    if (!$existing) jsonResponse(404, ['error' => 'NOT_FOUND', 'message' => 'Kartu posisi tidak ditemukan.']);
    $body = readJsonBody();
    $title = array_key_exists('title', $body) ? cleanStr($body['title'], 120) : $existing['title'];
    $description = array_key_exists('description', $body) ? cleanStr($body['description'], 600) : $existing['description'];
    $imageUrl = array_key_exists('imageUrl', $body) ? cleanStr($body['imageUrl'], 300) : $existing['image_url'];
    $reqsJson = $existing['requirements_json'];
    if (array_key_exists('requirements', $body)) {
        $rawReqs = is_array($body['requirements']) ? $body['requirements'] : explode("\n", (string)$body['requirements']);
        $reqs = array_slice(array_values(array_filter(array_map(static fn($r) => cleanStr($r, 200), $rawReqs))), 0, 6);
        $reqsJson = json_encode($reqs, JSON_UNESCAPED_UNICODE);
    }
    $isBlocked = array_key_exists('isBlocked', $body) ? (asBool($body['isBlocked']) ? 1 : 0) : (int)$existing['is_blocked'];
    if ($title === '' || $description === '') {
        jsonResponse(422, ['error' => 'VALIDATION_ERROR', 'message' => 'Judul posisi dan deskripsi wajib diisi.']);
    }
    $db->prepare('UPDATE vacancies SET title = ?, description = ?, requirements_json = ?, image_url = ?, is_blocked = ?, updated_at = ? WHERE id = ?')
        ->execute([$title, $description, $reqsJson, $imageUrl, $isBlocked, nowIso(), $existing['id']]);
    $stmt->execute([$existing['id']]);
    audit($db, $session['username'], 'VACANCY_UPDATED', 'vacancy', (string)$existing['id'], ['title' => $title, 'isBlocked' => (bool)$isBlocked]);
    jsonResponse(200, ['ok' => true, 'item' => mapVacancyRow($stmt->fetch())]);
}

if ($method === 'DELETE' && preg_match('#^/admin/vacancies/(\d+)$#', $route, $m)) {
    $session = requireAdmin($db);
    $stmt = $db->prepare('SELECT * FROM vacancies WHERE id = ?');
    $stmt->execute([(int)$m[1]]);
    $existing = $stmt->fetch();
    if (!$existing) jsonResponse(404, ['error' => 'NOT_FOUND', 'message' => 'Kartu posisi tidak ditemukan.']);
    $db->prepare('DELETE FROM vacancies WHERE id = ?')->execute([$existing['id']]);
    audit($db, $session['username'], 'VACANCY_DELETED', 'vacancy', (string)$existing['id'], ['title' => $existing['title']]);
    jsonResponse(200, ['ok' => true, 'deletedId' => (int)$existing['id']]);
}

// Contact requests + Company Profile download
if ($method === 'POST' && $route === '/contact-requests') {
    $body = readJsonBody();
    $service = cleanStr($body['service'] ?? '', 80);
    $data = [
        'name' => cleanStr($body['name'] ?? '', 150),
        'company' => cleanStr($body['company'] ?? '', 180),
        'email' => strtolower(cleanStr($body['email'] ?? '', 180)),
        'phone' => cleanStr($body['phone'] ?? '', 40),
        'service' => $service,
        'subject' => cleanStr($body['subject'] ?? '', 250),
        'message' => cleanStr($body['message'] ?? '', 4000),
        'download_compro' => asBool($body['download_compro'] ?? false) || $service === 'company-profile',
        'consent' => asBool($body['consent'] ?? false),
    ];
    $errors = [];
    foreach (['name', 'company', 'email', 'phone', 'service', 'subject', 'message'] as $f) {
        if ($data[$f] === '') $errors[$f] = 'Wajib diisi.';
    }
    if ($data['email'] !== '' && !isValidEmail($data['email'])) $errors['email'] = 'Email tidak valid.';
    if ($data['phone'] !== '' && !isValidPhone($data['phone'])) $errors['phone'] = 'Nomor telepon tidak valid.';
    if (!$data['consent']) $errors['consent'] = 'Persetujuan wajib diberikan.';
    if ($errors) jsonResponse(422, ['error' => 'VALIDATION_ERROR', 'fields' => $errors, 'message' => 'Lengkapi seluruh data wajib terlebih dahulu.']);

    $ts = nowIso();
    $publicId = 'GMI-CON-' . gmdate('Y') . '-' . strtoupper(randomToken(6));
    $db->prepare("INSERT INTO contact_requests (public_id, name, company, email, phone, service, download_compro, subject, message, consent, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 'NEW', ?, ?)")
        ->execute([$publicId, $data['name'], $data['company'], $data['email'], $data['phone'], $data['service'], $data['download_compro'] ? 1 : 0, $data['subject'], $data['message'], $ts, $ts]);
    $crId = (int)$db->lastInsertId();
    $downloadUrl = null;
    $expiresAt = null;
    if ($data['download_compro']) {
        $rawGrant = randomToken(32);
        $expiresAt = gmdate('Y-m-d\TH:i:s\Z', time() + DOWNLOAD_TTL_SECONDS);
        $db->prepare('INSERT INTO download_grants (contact_request_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?)')
            ->execute([$crId, hashToken($rawGrant), $expiresAt, $ts]);
        $downloadUrl = '/api/company-profile/download?token=' . rawurlencode($rawGrant);
    }
    jsonResponse(201, ['ok' => true, 'requestId' => $publicId, 'downloadUrl' => $downloadUrl, 'downloadExpiresAt' => $expiresAt]);
}

if ($method === 'GET' && $route === '/company-profile/download') {
    $raw = cleanStr($_GET['token'] ?? '', 100);
    $stmt = $db->prepare('SELECT * FROM download_grants WHERE token_hash = ? AND expires_at > ?');
    $stmt->execute([hashToken($raw), nowIso()]);
    $grant = $stmt->fetch();
    if (!$grant || (int)$grant['download_count'] >= 3) {
        jsonResponse(403, ['error' => 'DOWNLOAD_NOT_ALLOWED', 'message' => 'Link download tidak valid atau sudah kedaluwarsa.']);
    }
    if (!is_file($companyProfilePath)) {
        jsonResponse(404, ['error' => 'FILE_NOT_FOUND', 'message' => 'Company profile belum tersedia.']);
    }
    $db->prepare('UPDATE download_grants SET download_count = download_count + 1, last_downloaded_at = ? WHERE id = ?')
        ->execute([nowIso(), $grant['id']]);
    header('Content-Type: application/pdf');
    header('Content-Disposition: attachment; filename="company-profile.pdf"');
    header('Content-Length: ' . filesize($companyProfilePath));
    readfile($companyProfilePath);
    exit;
}

// Job applications submit
if ($method === 'POST' && $route === '/applications') {
    $required = [
        'position', 'preferred_location', 'full_name', 'gender', 'birth_place', 'birth_date', 'nik', 'marital_status',
        'email', 'phone', 'whatsapp', 'province', 'city', 'address_id', 'last_education', 'education_institution',
        'graduation_year', 'security_certificate_level', 'security_experience_years', 'emergency_name',
        'emergency_relationship', 'emergency_phone', 'height_cm', 'weight_kg', 'available_start_date',
        'ready_for_shift', 'ready_for_placement', 'shirt_size', 'pants_size', 'shoe_size', 'data_accuracy', 'privacy_consent',
    ];
    $data = [];
    foreach ($_POST as $k => $v) $data[$k] = cleanStr($v, 4000);
    $errors = [];
    foreach ($required as $f) if (($data[$f] ?? '') === '') $errors[$f] = 'Wajib diisi.';
    if (!empty($data['email']) && !isValidEmail($data['email'])) $errors['email'] = 'Email tidak valid.';
    if (!empty($data['phone']) && !isValidPhone($data['phone'])) $errors['phone'] = 'Nomor telepon tidak valid.';
    if (!empty($data['whatsapp']) && !isValidPhone($data['whatsapp'])) $errors['whatsapp'] = 'Nomor WhatsApp tidak valid.';
    if (!empty($data['nik']) && !preg_match('/^\d{16}$/', $data['nik'])) $errors['nik'] = 'NIK harus 16 digit.';
    foreach (['profile_photo' => 'Pas foto wajib diunggah.', 'cv' => 'CV wajib diunggah.', 'ktp' => 'KTP wajib diunggah.'] as $docKey => $msg) {
        if (empty($_FILES[$docKey]) || ($_FILES[$docKey]['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) $errors[$docKey] = $msg;
    }
    if ($errors) jsonResponse(422, ['error' => 'VALIDATION_ERROR', 'fields' => $errors, 'message' => 'Periksa kembali data dan dokumen wajib.']);

    $ts = nowIso();
    do {
        $appNo = 'GMI-REC-' . gmdate('Y') . '-' . random_int(10000, 99999);
        $chk = $db->prepare('SELECT 1 FROM applicants WHERE application_number = ?');
        $chk->execute([$appNo]);
    } while ($chk->fetch());

    $db->prepare("INSERT INTO applicants (
        application_number, full_name, nickname, position, preferred_location, gender, birth_place, birth_date, nik, family_card_number,
        marital_status, email, phone, whatsapp, province, city, district, village, postal_code, address_id, domicile_address,
        last_education, education_institution, education_major, education_city, graduation_year, final_score,
        security_certificate_level, security_experience_years, emergency_name, emergency_relationship, emergency_phone,
        available_start_date, salary_expectation, employment_preference, status, payload_json, submitted_at, updated_at
      ) VALUES (" . implode(', ', array_fill(0, 35, '?')) . ", 'SUBMITTED', ?, ?, ?)")
        ->execute([
            $appNo, $data['full_name'], $data['nickname'] ?? null, $data['position'], $data['preferred_location'],
            $data['gender'], $data['birth_place'], $data['birth_date'], $data['nik'], $data['family_card_number'] ?? null,
            $data['marital_status'], strtolower($data['email']), $data['phone'], $data['whatsapp'], $data['province'],
            $data['city'], $data['district'] ?? null, $data['village'] ?? null, $data['postal_code'] ?? null,
            $data['address_id'], $data['domicile_address'] ?? null, $data['last_education'], $data['education_institution'],
            $data['education_major'] ?? null, $data['education_city'] ?? null, (int)$data['graduation_year'],
            $data['final_score'] ?? null, $data['security_certificate_level'], (float)($data['security_experience_years'] ?? 0),
            $data['emergency_name'], $data['emergency_relationship'], $data['emergency_phone'], $data['available_start_date'],
            $data['salary_expectation'] ?? null, $data['employment_preference'] ?? null,
            json_encode($data, JSON_UNESCAPED_UNICODE), $ts, $ts
        ]);
    $applicantId = (int)$db->lastInsertId();
    $appDir = $uploadDir . DIRECTORY_SEPARATOR . $appNo;
    @mkdir($appDir, 0755, true);
    foreach ($_FILES as $fieldName => $file) {
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK || ($file['size'] ?? 0) > MAX_FILE_SIZE) continue;
        $ext = strtolower(preg_replace('/[^a-zA-Z0-9.]/', '', pathinfo($file['name'] ?? '', PATHINFO_EXTENSION)));
        $storedName = $fieldName . ($ext ? '.' . $ext : '.bin');
        $storedPath = $appDir . DIRECTORY_SEPARATOR . $storedName;
        move_uploaded_file($file['tmp_name'], $storedPath);
        $relPath = 'applications/' . $appNo . '/' . $storedName;
        $db->prepare('INSERT INTO applicant_documents (applicant_id, document_type, original_name, stored_name, storage_path, mime_type, size_bytes, sha256, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute([$applicantId, $fieldName, cleanStr($file['name'] ?? $storedName, 200), $storedName, $relPath, $file['type'] ?: 'application/octet-stream', (int)$file['size'], hash_file('sha256', $storedPath), $ts]);
    }
    jsonResponse(201, ['ok' => true, 'applicationNumber' => $appNo, 'status' => 'SUBMITTED']);
}

if ($method === 'GET' && $route === '/admin/summary') {
    requireAdmin($db);
    jsonResponse(200, [
        'total' => (int)$db->query('SELECT COUNT(*) FROM applicants')->fetchColumn(),
        'submitted' => (int)$db->query("SELECT COUNT(*) FROM applicants WHERE status = 'SUBMITTED'")->fetchColumn(),
        'inProcess' => (int)$db->query("SELECT COUNT(*) FROM applicants WHERE status IN ('IN_REVIEW', 'SHORTLISTED')")->fetchColumn(),
        'hired' => (int)$db->query("SELECT COUNT(*) FROM applicants WHERE status = 'HIRED'")->fetchColumn(),
        'contacts' => (int)$db->query('SELECT COUNT(*) FROM contact_requests')->fetchColumn(),
    ]);
}

if ($method === 'GET' && $route === '/admin/applications') {
    requireAdmin($db);
    $q = strtolower(cleanStr($_GET['search'] ?? '', 120));
    $status = cleanStr($_GET['status'] ?? '', 30);
    $stmt = $db->prepare("SELECT id, application_number AS appNo, full_name AS name, nickname, position, preferred_location AS location,
      nik, family_card_number AS familyCardNumber, gender, birth_place AS birthPlace, birth_date AS birthDate, marital_status AS maritalStatus,
      last_education AS education, education_institution AS educationInstitution, education_major AS educationMajor, graduation_year AS graduationYear,
      security_certificate_level AS cert, security_experience_years AS experienceYears,
      province, city, address_id AS addressId, domicile_address AS domicileAddress,
      emergency_name AS emergencyName, emergency_relationship AS emergencyRelationship, emergency_phone AS emergencyPhone,
      available_start_date AS availableStartDate, salary_expectation AS salaryExpectation,
      submitted_at AS submitted, status, phone, whatsapp, email, payload_json
      FROM applicants
      WHERE (? = '' OR lower(full_name) LIKE '%' || ? || '%' OR lower(application_number) LIKE '%' || ? || '%' OR lower(position) LIKE '%' || ? || '%')
        AND (? = '' OR status = ?) ORDER BY submitted_at DESC");
    $stmt->execute([$q, $q, $q, $q, $status, $status]);
    $items = array_map(static function ($row) {
        $extra = json_decode($row['payload_json'] ?? '{}', true) ?: [];
        unset($row['payload_json']);
        return $row + [
            'heightCm' => $extra['height_cm'] ?? '',
            'weightKg' => $extra['weight_kg'] ?? '',
            'shirtSize' => $extra['shirt_size'] ?? '',
            'pantsSize' => $extra['pants_size'] ?? '',
            'shoeSize' => $extra['shoe_size'] ?? '',
        ];
    }, $stmt->fetchAll());
    jsonResponse(200, ['items' => $items, 'total' => count($items)]);
}

if ($method === 'GET' && $route === '/admin/applications/export.xlsx') {
    requireAdmin($db);
    $q = strtolower(cleanStr($_GET['search'] ?? '', 120));
    $status = cleanStr($_GET['status'] ?? '', 30);
    $stmt = $db->prepare("SELECT a.*, GROUP_CONCAT(d.document_type || ': ' || d.original_name, '; ') AS doc_list
      FROM applicants a LEFT JOIN applicant_documents d ON d.applicant_id = a.id
      WHERE (? = '' OR lower(a.full_name) LIKE '%' || ? || '%' OR lower(a.application_number) LIKE '%' || ? || '%' OR lower(a.position) LIKE '%' || ? || '%')
        AND (? = '' OR a.status = ?)
      GROUP BY a.id ORDER BY a.submitted_at DESC");
    $stmt->execute([$q, $q, $q, $q, $status, $status]);
    $headers = [
        'No. Registrasi', 'Tanggal Daftar', 'Status Seleksi', 'Posisi Dilamar', 'Lokasi Penempatan',
        'Nama Lengkap', 'Nama Panggilan', 'NIK (16 Digit)', 'No. Kartu Keluarga', 'Jenis Kelamin',
        'Tempat Lahir', 'Tanggal Lahir', 'Status Pernikahan', 'Email', 'Telepon', 'WhatsApp',
        'Provinsi', 'Kota / Kabupaten', 'Kecamatan', 'Kelurahan', 'Kode Pos', 'Alamat KTP', 'Alamat Domisili',
        'Pendidikan Terakhir', 'Institusi Pendidikan', 'Jurusan', 'Kota Institusi', 'Tahun Lulus', 'Nilai / IPK',
        'Sertifikasi Security', 'Pengalaman (Tahun)', 'Tinggi (cm)', 'Berat (kg)', 'Ukuran Baju', 'Ukuran Celana', 'Ukuran Sepatu',
        'Kontak Darurat', 'Hubungan Darurat', 'Telepon Darurat', 'Mulai Tersedia', 'Ekspektasi Gaji', 'Preferensi Kerja', 'Dokumen Terlampir',
    ];
    $excelRows = [];
    foreach ($stmt->fetchAll() as $row) {
        $extra = json_decode($row['payload_json'] ?? '{}', true) ?: [];
        $excelRows[] = [
            $row['application_number'], $row['submitted_at'], $row['status'], $row['position'], $row['preferred_location'],
            $row['full_name'], $row['nickname'] ?? '', $row['nik'], $row['family_card_number'] ?? '', $row['gender'],
            $row['birth_place'], $row['birth_date'], $row['marital_status'], $row['email'], $row['phone'], $row['whatsapp'],
            $row['province'], $row['city'], $row['district'] ?? '', $row['village'] ?? '', $row['postal_code'] ?? '', $row['address_id'], $row['domicile_address'] ?? '',
            $row['last_education'], $row['education_institution'], $row['education_major'] ?? '', $row['education_city'] ?? '', $row['graduation_year'], $row['final_score'] ?? '',
            $row['security_certificate_level'], $row['security_experience_years'], $extra['height_cm'] ?? '', $extra['weight_kg'] ?? '', $extra['shirt_size'] ?? '', $extra['pants_size'] ?? '', $extra['shoe_size'] ?? '',
            $row['emergency_name'], $row['emergency_relationship'], $row['emergency_phone'], $row['available_start_date'], $row['salary_expectation'] ?? '', $row['employment_preference'] ?? '', $row['doc_list'] ?? '-',
        ];
    }
    $bin = buildXlsx($headers, $excelRows);
    $fname = 'gmi-database-pelamar-' . gmdate('Y-m-d') . '.xlsx';
    header('Content-Type: application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    header('Content-Disposition: attachment; filename="' . $fname . '"');
    header('Content-Length: ' . strlen($bin));
    echo $bin;
    exit;
}

if ($method === 'GET' && preg_match('#^/admin/applications/([^/]+)/documents/([^/]+)$#', $route, $m)) {
    requireAdmin($db);
    $stmt = $db->prepare('SELECT id FROM applicants WHERE id = ? OR application_number = ?');
    $stmt->execute([$m[1], $m[1]]);
    $appRow = $stmt->fetch();
    if (!$appRow) jsonResponse(404, ['error' => 'NOT_FOUND', 'message' => 'Pelamar tidak ditemukan.']);
    $dStmt = $db->prepare('SELECT * FROM applicant_documents WHERE applicant_id = ? AND document_type = ?');
    $dStmt->execute([$appRow['id'], cleanStr($m[2], 60)]);
    $doc = $dStmt->fetch();
    if (!$doc) jsonResponse(404, ['error' => 'NOT_FOUND', 'message' => 'Dokumen tidak ditemukan.']);
    $full = realpath($dataDir . DIRECTORY_SEPARATOR . $doc['storage_path']);
    if (!$full || !str_starts_with($full, realpath($uploadDir) ?: $uploadDir) || !is_file($full)) {
        jsonResponse(404, ['error' => 'FILE_NOT_FOUND', 'message' => 'Berkas fisik tidak ditemukan.']);
    }
    header('Content-Type: ' . ($doc['mime_type'] ?: 'application/octet-stream'));
    header('Content-Disposition: attachment; filename="' . basename($doc['original_name'] ?: $doc['stored_name']) . '"');
    readfile($full);
    exit;
}

if ($method === 'GET' && preg_match('#^/admin/applications/([^/]+)$#', $route, $m)) {
    requireAdmin($db);
    $stmt = $db->prepare('SELECT * FROM applicants WHERE id = ? OR application_number = ?');
    $stmt->execute([$m[1], $m[1]]);
    $row = $stmt->fetch();
    if (!$row) jsonResponse(404, ['error' => 'NOT_FOUND', 'message' => 'Pelamar tidak ditemukan.']);
    $dStmt = $db->prepare('SELECT document_type AS type, original_name AS name, mime_type AS mimeType, size_bytes AS sizeBytes, created_at AS createdAt FROM applicant_documents WHERE applicant_id = ?');
    $dStmt->execute([$row['id']]);
    $payload = json_decode($row['payload_json'] ?? '{}', true) ?: [];
    unset($row['payload_json']);
    jsonResponse(200, $row + ['documents' => $dStmt->fetchAll(), 'payload' => $payload]);
}

if ($method === 'PATCH' && preg_match('#^/admin/applications/([^/]+)/status$#', $route, $m)) {
    $session = requireAdmin($db);
    $body = readJsonBody();
    $next = cleanStr($body['status'] ?? '', 30);
    if (!in_array($next, ALLOWED_STATUSES, true)) jsonResponse(422, ['error' => 'INVALID_STATUS', 'message' => 'Status seleksi tidak valid.']);
    $stmt = $db->prepare('SELECT id, application_number FROM applicants WHERE id = ? OR application_number = ?');
    $stmt->execute([$m[1], $m[1]]);
    $row = $stmt->fetch();
    if (!$row) jsonResponse(404, ['error' => 'NOT_FOUND', 'message' => 'Pelamar tidak ditemukan.']);
    $db->prepare('UPDATE applicants SET status = ?, updated_at = ? WHERE id = ?')->execute([$next, nowIso(), $row['id']]);
    audit($db, $session['username'], 'STATUS_CHANGED', 'applicant', (string)$row['id'], ['applicationNumber' => $row['application_number'], 'status' => $next]);
    jsonResponse(200, ['ok' => true, 'id' => (int)$row['id'], 'status' => $next]);
}

if ($method === 'GET' && $route === '/admin/contact-requests') {
    requireAdmin($db);
    $q = strtolower(cleanStr($_GET['search'] ?? '', 120));
    $status = cleanStr($_GET['status'] ?? '', 30);
    $stmt = $db->prepare("SELECT cr.public_id AS id, cr.name, cr.company, cr.email, cr.phone, cr.service,
      cr.download_compro AS downloadCompro, cr.subject, cr.message, cr.status, cr.created_at AS createdAt,
      COALESCE(MAX(dg.download_count), 0) AS downloadCount
      FROM contact_requests cr
      LEFT JOIN download_grants dg ON dg.contact_request_id = cr.id
      WHERE (? = '' OR lower(cr.name) LIKE '%' || ? || '%' OR lower(cr.company) LIKE '%' || ? || '%' OR lower(cr.email) LIKE '%' || ? || '%' OR lower(cr.subject) LIKE '%' || ? || '%')
        AND (? = '' OR cr.status = ?)
      GROUP BY cr.id ORDER BY cr.created_at DESC");
    $stmt->execute([$q, $q, $q, $q, $q, $status, $status]);
    $items = $stmt->fetchAll();
    jsonResponse(200, ['items' => $items, 'total' => count($items)]);
}

if ($method === 'PATCH' && preg_match('#^/admin/contact-requests/([^/]+)/status$#', $route, $m)) {
    $session = requireAdmin($db);
    $body = readJsonBody();
    $next = cleanStr($body['status'] ?? '', 30);
    if (!in_array($next, ALLOWED_CONTACT_STATUSES, true)) jsonResponse(422, ['error' => 'INVALID_STATUS', 'message' => 'Status permintaan tamu tidak valid.']);
    $stmt = $db->prepare('SELECT id, public_id FROM contact_requests WHERE public_id = ? OR id = ?');
    $stmt->execute([$m[1], $m[1]]);
    $row = $stmt->fetch();
    if (!$row) jsonResponse(404, ['error' => 'NOT_FOUND', 'message' => 'Data tamu tidak ditemukan.']);
    $db->prepare('UPDATE contact_requests SET status = ?, updated_at = ? WHERE id = ?')->execute([$next, nowIso(), $row['id']]);
    audit($db, $session['username'], 'CONTACT_STATUS_CHANGED', 'contact_request', $row['public_id'], ['status' => $next]);
    jsonResponse(200, ['ok' => true, 'id' => $row['public_id'], 'status' => $next]);
}

jsonResponse(404, ['error' => 'NOT_FOUND', 'message' => 'Endpoint API tidak ditemukan.']);
