// GMI Language Mode (ID default = original mixed content untouched, EN = English mode)

const STORAGE_KEY = 'gmi_lang';
const SUPPORTED_LANGS = ['id', 'en'];

const originalTextNodes = new WeakMap();
const originalAttrs = new WeakMap();
let originalTitle = null;
let originalMetaDesc = null;
let observer = null;
let isApplying = false;

const TRANSLATABLE_ATTRS = ['placeholder', 'aria-label', 'title'];

// Decode common HTML entities when dictionary keys come from raw text comparison
function normalizeKey(str) {
  return String(str)
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Dictionary: exact normalized source text -> English translation
// Keys are the exact existing site strings (mixed ID/EN left untouched when lang === 'id')
const EN_DICT = {
  // === SHARED: NAV, DRAWER, FOOTER, BUTTONS, MODALS, ARIA ===
  'Beranda': 'Home',
  'Tentang Kami': 'About Us',
  'Layanan Kami': 'Our Services',
  'LAYANAN KAMI': 'OUR SERVICES',
  'Karir': 'Careers',
  'Hubungi kami': 'Contact Us',
  'Hubungi Kami': 'Contact Us',
  'Kontak Kami': 'Contact Us',
  'Klien Kami': 'Our Clients',
  'KLIEN KAMI': 'OUR CLIENTS',
  'SOLUSI KAMI': 'OUR SOLUTIONS',
  'CARA KAMI BEKERJA': 'HOW WE WORK',
  'Tautan Cepat': 'Quick Links',
  'Karir & Rekrutmen': 'Careers & Recruitment',
  'Solusi & Layanan': 'Solutions & Services',
  'Media Sosial Resmi': 'Official Social Media',
  '© 2026 PT Grup Mitra Indonesia. Seluruh hak cipta dilindungi.': '© 2026 PT Grup Mitra Indonesia. All rights reserved.',
  '© PT Grup Mitra Indonesia • Hak Cipta Dilindungi': '© PT Grup Mitra Indonesia • All Rights Reserved',
  'Akses Portal (Backend)': 'Portal Access (Backend)',
  'Dashboard Admin': 'Admin Dashboard',
  'Admin →': 'Admin →',
  'Tutup': 'Close',
  'Tutup Menu': 'Close Menu',
  'Tutup Menu Navigasi': 'Close Navigation Menu',
  'Tutup Portal': 'Close Portal',
  'Tutup Formulir': 'Close Form',
  'Tutup Dialog': 'Close Dialog',
  'Tutup Form Konsultasi': 'Close Consultation Form',
  'Tutup Detail Layanan': 'Close Service Details',
  'Tutup Preview': 'Close Preview',
  'Navigasi Utama': 'Main Navigation',
  'Buka Menu Navigasi': 'Open Navigation Menu',
  'Menu Navigasi Mobile': 'Mobile Navigation Menu',
  'Navigasi Mobile': 'Mobile Navigation',
  'Menu Mobile': 'Mobile Menu',
  'Navigasi Section Beranda': 'Home Section Navigation',
  'Section Sebelumnya': 'Previous Section',
  'Kembali ke Beranda': 'Back to Home',
  'Section Berikutnya': 'Next Section',
  'Navigasi Rekrutmen': 'Recruitment Navigation',
  'Kontak Langsung WhatsApp': 'Direct WhatsApp Contact',
  'Hubungi kami via WhatsApp': 'Contact us via WhatsApp',
  'Konsultasi WhatsApp GMI': 'GMI WhatsApp Consultation',
  'Konsultasi WhatsApp 24 Jam: 0811-1400-59': '24-Hour WhatsApp Consultation: 0811-1400-59',
  'GMI adalah mitra layanan profesional yang berkomitmen menyediakan solusi terintegrasi untuk mendukung kebutuhan operasional, keamanan, konsultasi, dan investigasi perusahaan.': 'GMI is a professional services partner committed to delivering integrated solutions to support corporate operational, security, consulting, and investigation needs.',
  'Didukung sertifikasi yang relevan dan standar kerja profesional.': 'Backed by relevant certifications and professional work standards.',
  'Setiap layanan direncanakan, dijalankan, dan dievaluasi dengan koordinasi yang jelas.': 'Every service is planned, executed, and evaluated with clear coordination.',
  'Berpengalaman lebih dari satu dekade, dalam memberikan dukungan layanan yang optimal.': 'Over a decade of experience in delivering optimal service support.',
  'Mari diskusikan solusi yang tepat': 'Let’s discuss the right solution',
  'untuk kebutuhan Anda': 'for your needs',
  'Konsultasi Kebutuhan': 'Consult Your Needs',
  'Konsultasi Langsung': 'Direct Consultation',
  'Konsultasi Operasional': 'Operational Consultation',
  'Hubungi Tim Ahli GMI': 'Contact GMI Expert Team',
  'Diskusikan Kebutuhan Bisnis Anda': 'Discuss Your Business Needs',
  'Terintegrasi': 'Integrated',
  'Pengalaman': 'Experience',
  'Portofolio': 'Portfolio',
  'Selesai': 'Done',
  'Selesai & Tutup': 'Done & Close',
  'Layanan': 'Services',
  'Proses': 'Process',
  'Terstruktur': 'Structured',
  'Belasan Tahun': 'Over a Decade',
  'Saat perkara membutuhkan perhatian lebih, banyak hal perlu berjalan beriringan. Kami membantu perusahaan menghadapi proses tersebut dengan dukungan yang cermat, agar klien dapat lebih fokus pada langkah yang perlu diambil.': 'When a matter requires closer attention, many moving parts need to align. We support companies through the process with careful assistance, so clients can stay focused on the next steps that matter.',

  // === SHARED: PORTAL & MODALS ===
  'GMI Portal & Gateway': 'GMI Portal & Gateway',
  'GMI Portal & Backend Gateway': 'GMI Portal & Backend Gateway',
  'Pilih Portal Akses': 'Select Access Portal',
  'Portal Client': 'Client Portal',
  'Masuk →': 'Sign In →',
  'Akses Portal Klien GMI:': 'GMI Client Portal Access:',
  'Portal terintegrasi database untuk mitra memantau presensi personel harian, laporan patroli keamanan (guard tour), pengajuan tiket operasional, dan invoice penagihan.': 'Database-integrated portal for partners to monitor daily personnel attendance, security patrol (guard tour) reports, operational tickets, and billing invoices.',
  'Buka Portal Klien (Live View)': 'Open Client Portal (Live View)',
  'Buka Langsung →': 'Open Directly →',
  'Atau Masuk dengan Akun': 'Or Sign In with Account',
  'ID Klien / Email Perusahaan': 'Client ID / Company Email',
  'Ingat sesi saya': 'Remember my session',
  'Masuk ke Portal Klien': 'Sign In to Client Portal',
  'Klien Terdaftar: PT Indosat Ooredoo Hutchison, MRT Jakarta, Honda, dll.': 'Registered Clients: PT Indosat Ooredoo Hutchison, MRT Jakarta, Honda, etc.',
  'Dashboard Admin HR & Rekrutmen:': 'HR & Recruitment Admin Dashboard:',
  'Pusat kendali internal untuk manajemen database 2.500+ personel, penetapan shift & penempatan di 100+ lokasi, seleksi kandidat rekrutmen, dan audit kredensial.': 'Internal control center for managing 2,500+ personnel records, shift scheduling & placement across 100+ locations, recruitment screening, and credential audits.',
  'Pusat kendali internal untuk manajemen database 2.500+ personel, penetapan shift & penempatan di 100+ lokasi.': 'Internal control center for managing 2,500+ personnel records, shift scheduling & placement across 100+ locations.',
  'Buka Dashboard Admin HR': 'Open HR Admin Dashboard',
  'Otorisasi Manajemen HR:': 'HR Management Authorization:',
  'Akses dibatasi untuk staf Human Capital dan Administrator resmi PT Grup Mitra Indonesia.': 'Access is restricted to authorized Human Capital staff and Administrators of PT Grup Mitra Indonesia.',
  'Masuk ke Workspace Admin': 'Sign In to Admin Workspace',
  'Manajemen operasional & verifikasi': 'Operational management & verification',
  'Kredensial Keamanan': 'Security Credentials',
  'Status Kesiapan Backend:': 'Backend Readiness Status:',
  '• Skema Database: Clients, Personnel, Attendance, Contracts, Invoices': '• Database Schema: Clients, Personnel, Attendance, Contracts, Invoices',
  '• Endpoint API: REST / JSON siap dihubungkan ke Express / FastAPI / Supabase': '• API Endpoints: REST / JSON ready to connect to Express / FastAPI / Supabase',

  // === SHARED: FORMS ===
  'Nama Lengkap *': 'Full Name *',
  'Nama Perusahaan / Organisasi *': 'Company / Organization Name *',
  'Perusahaan / Instansi *': 'Company / Institution *',
  'Email Bisnis *': 'Business Email *',
  'Nomor WhatsApp / Telp *': 'WhatsApp / Phone Number *',
  'Nomor WhatsApp *': 'WhatsApp Number *',
  'Pilihan Layanan': 'Service Selection',
  'Layanan yang Dibutuhkan *': 'Required Service *',
  'Layanan yang Dibutuhkan': 'Required Service',
  'Pilih salah satu layanan...': 'Select a service...',
  'Manpower Outsourcing (Penyedia Tenaga Kerja)': 'Manpower Outsourcing (Workforce Provision)',
  'Security Services (Pengamanan Terintegrasi)': 'Security Services (Integrated Security)',
  'Security Services (Layanan Pengamanan Terpadu)': 'Security Services (Integrated Security Services)',
  'Corporate Investigation (Audit & Investigasi)': 'Corporate Investigation (Audit & Investigation)',
  'Corporate Investigation (Layanan Investigasi)': 'Corporate Investigation (Investigation Services)',
  'Corporate Investigation (Layanan Investigasi Forensik & Audit)': 'Corporate Investigation (Forensic Investigation & Audit)',
  'Litigation Support (Dukungan Litigasi Legal)': 'Litigation Support (Legal Litigation Assistance)',
  'Litigation Support (Bantuan Litigasi)': 'Litigation Support (Litigation Assistance)',
  'Konsultasi Terpadu Seluruh Layanan': 'Integrated Consultation for All Services',
  'Deskripsi Kebutuhan': 'Requirement Description',
  'Deskripsi Singkat Kebutuhan': 'Brief Description of Needs',
  'Rincian Kebutuhan / Lokasi / Personel': 'Requirement Details / Location / Personnel',
  'Rincian Kebutuhan / Lokasi / Jumlah Personel': 'Requirement Details / Location / Number of Personnel',
  'Kirim Permintaan Konsultasi': 'Send Consultation Request',
  'Kirimkan Permintaan Konsultasi →': 'Submit Consultation Request →',
  'Permintaan Berhasil Terkirim!': 'Request Sent Successfully!',
  'Terima kasih telah mempercayakan kebutuhan Anda kepada Grup Mitra Indonesia. Tim konsultan operasional kami akan segera menghubungi Anda.': 'Thank you for trusting Grup Mitra Indonesia with your needs. Our operational consulting team will contact you shortly.',
  'Nama Anda': 'Your Name',
  'PT / Instansi Anda': 'Your Company / Institution',
  'PT / Instansi / Kantor Anda': 'Your Company / Institution / Office',
  'Contoh: Budi Santoso': 'e.g., John Doe',
  'Contoh: PT Sumber Makmur': 'e.g., PT Sumber Makmur',
  'budi@perusahaan.com': 'name@company.com',
  'budi@perusahaan.co.id': 'name@company.co.id',
  'nama@perusahaan.com': 'name@company.com',
  'nama@perusahaan.co.id': 'name@company.co.id',
  'pic@perusahaan.co.id': 'pic@company.co.id',
  'Jelaskan kebutuhan operasional perusahaan Anda...': 'Describe your company’s operational needs...',
  'Jelaskan kebutuhan operasional perusahaan Anda (e.g. kebutuhan 20 personel satpam di kawasan Cikarang)...': 'Describe your company’s operational needs (e.g., 20 security personnel in Cikarang area)...',
  'Mengirim Permintaan...': 'Sending Request...',

  // === INDEX.HTML ===
  'Grup Mitra Indonesia (GMI) - Your Professional Services Partner': 'Grup Mitra Indonesia (GMI) - Your Professional Services Partner',
  'Solusi profesional dan terintegrasi untuk mendukung kebutuhan operasional, keamanan, konsultasi, dan investigasi setiap mitra.': 'Professional and integrated solutions to support every partner’s operational, security, consulting, and investigation needs.',
  'Kenal Kami Lebih Jauh': 'Get to Know Us Better',
  'Kelola Bisnis Anda Lebih': 'Manage Your Business',
  'Mudah Bersama Kami': 'More Easily With Us',
  'Konsultasi Masalah Anda': 'Consult Your Challenges',
  'Layanan Terintegrasi': 'Integrated Services',
  'Proses Terstruktur': 'Structured Process',
  'Belasan Tahun Pengalaman': 'Over a Decade of Experience',
  'Dirancang Sesuai Kebutuhan': 'Tailored to Your Needs',
  'Pendekatan dan dukungan disesuaikan dengan kebutuhan serta karakteristik setiap klien.': 'Our approach and support are tailored to the needs and characteristics of each client.',
  'Solusi Terintegrasi untuk Mendukung Bisnis Anda': 'Integrated Solutions to Support Your Business',
  'Penyediaan tenaga kerja terlatih untuk mendukung kebutuhan dan kelancaran operasional perusahaan.': 'Trained workforce provision to support your company’s operational needs and continuity.',
  'Cari Tahu Lebih Lanjut': 'Learn More',
  'Layanan keamanan terintegrasi untuk melindungi aset, individu, dan aktivitas operasional perusahaan.': 'Integrated security services to protect your company’s assets, people, and operational activities.',
  'Investigasi profesional untuk memperoleh informasi yang akurat, objektif, dan relevan bagi pengambilan keputusan.': 'Professional investigations to deliver accurate, objective, and relevant information for decision-making.',
  'Jasa dukungan litigasi untuk mendukung pengumpulan informasi, dokumentasi, dan koordinasi administratif.': 'Litigation support services covering information gathering, documentation, and administrative coordination.',
  'Berizin dan Tersertifikasi untuk': 'Licensed and Certified to',
  'Memberikan Layanan yang Terpercaya': 'Deliver Trusted Services',
  'GMI menjalankan setiap layanan sesuai ketentuan yang berlaku serta didukung oleh perizinan dan sertifikasi yang relevan. Komitmen ini menjadi landasan bagi kami untuk menjaga standar kerja, profesionalisme, dan kepercayaan dalam setiap kemitraan.': 'GMI delivers every service in compliance with applicable regulations and backed by relevant licenses and certifications. This commitment underpins our work standards, professionalism, and trust in every partnership.',
  'Sertifikasi': 'Certifications',
  'Asosiasi': 'Associations',
  'Asosiasi Badan Usaha Jasa Pengamanan Indonesia': 'Indonesian Security Services Business Association',
  'Asosiasi Pengusaha Indonesia': 'Indonesian Employers Association',
  'Asosiasi Profesi Sekuriti Indonesia': 'Indonesian Security Professionals Association',
  'Kamar Dagang & Industri Indonesia': 'Indonesian Chamber of Commerce and Industry',
  'Sejak 2009, GMI telah di percaya oleh berbagai': 'Since 2009, GMI has been trusted by numerous',
  'perusahaan dari beragam sektor industri.': 'companies across diverse industry sectors.',
  'Bagi GMI, kemitraan bukan sekadar hubungan kerja, melainkan fondasi untuk tumbuh dan mencapai keberhasilan bersama. Karena itu, kami berupaya hadir di setiap langkah, mendengarkan kebutuhan klien, dan menyesuaikan dukungan seiring perkembangan mereka.': 'For GMI, partnership is more than a working relationship—it is the foundation for shared growth and success. That is why we strive to be present at every step, listening to client needs and adapting our support as they grow.',
  'Deskripsi Layanan': 'Service Description',
  'Keunggulan & Standar Kerja': 'Strengths & Work Standards',
  'Cakupan Posisi & Penempatan': 'Role Coverage & Placement',
  'Ajukan Penawaran & Konsultasi →': 'Request Proposal & Consultation →',

  // === TENTANG-KAMI.HTML ===
  'Tentang Kami - PT Grup Mitra Indonesia (GMI)': 'About Us - PT Grup Mitra Indonesia (GMI)',
  'Lebih Dekat': 'Getting Closer',
  'Dengan Kami': 'With Us',
  'Bagi GMI, setiap layanan merupakan awal dari sebuah kemitraan. Kami bekerja dengan memahami kebutuhan, menjaga standar profesional, dan memberikan dukungan yang konsisten untuk membangun kepercayaan dalam setiap kolaborasi.': 'For GMI, every service marks the beginning of a partnership. We work by understanding needs, upholding professional standards, and providing consistent support to build trust in every collaboration.',
  'Unduh Company Profile Kami': 'Download Our Company Profile',
  'PERJALANAN KAMI': 'OUR JOURNEY',
  'Bertumbuh Bersama': 'Growing Together',
  'Sejak 2009': 'Since 2009',
  'Sejak 2009, para mitra telah menjadi bagian penting dalam perjalanan GMI. Kepercayaan yang diberikan menjadi dasar bagi kami untuk terus bertumbuh dan meningkatkan kualitas layanan.': 'Since 2009, our partners have been a vital part of GMI’s journey. The trust placed in us forms the foundation for our continuous growth and service improvement.',
  'GMI bermula dari satu bidang layanan. Seiring berjalannya waktu, kami terus mengembangkan kemampuan dan memperluas cakupan layanan untuk mendampingi kebutuhan para mitra yang semakin beragam.': 'GMI started in a single service area. Over time, we have continued to build capabilities and expand our service scope to support the increasingly diverse needs of our partners.',
  'Kami menjunjung tinggi kemitraan jangka panjang. Setiap hubungan kami jaga dengan rasa saling menghargai dan komitmen untuk memberikan pengalaman kerja sama yang baik.': 'We value long-term partnerships. Every relationship is nurtured with mutual respect and a commitment to delivering a positive collaboration experience.',
  'Bagi GMI, keberhasilan tidak hanya dilihat dari layanan yang terlaksana. Kepercayaan yang terus terjaga dan kemitraan yang berkembang dari waktu ke waktu juga menjadi bagian penting dari perjalanan kami.': 'For GMI, success is not measured solely by services delivered. Enduring trust and partnerships that grow over time are equally important parts of our journey.',
  'KOMITMEN KAMI': 'OUR COMMITMENT',
  'Nilai-Nilai Yang Kami Jaga dalam Setiap Layanan': 'The Values We Uphold in Every Service',
  'Kami sangat menghargai perjalanan yang membentuk kami melalui pengalaman dan pembelajaran untuk meningkatkan kualitas kami.': 'We deeply value the journey that shapes us through experience and continuous learning to improve our quality.',
  'Kami sangat menghargai para mitra, kepuasan setiap mitra adalah tujuan utama kami untuk menciptakan hubungan baik dan kemitraan jangka panjang.': 'We deeply value our partners—every partner’s satisfaction is our primary goal in fostering strong relationships and long-term partnerships.',
  'Kami menjalankan setiap layanan dengan kejujuran, transparansi, dan tanggung jawab untuk menjaga kepercayaan mitra kami.': 'We carry out every service with honesty, transparency, and accountability to safeguard our partners’ trust.',
  'Proses Terstruktur untuk Hasil yang Terukur': 'A Structured Process for Measurable Results',
  'Setiap layanan GMI dijalankan melalui proses yang terstruktur. Mulai dari memahami kondisi di lapangan hingga melakukan evaluasi berkala, setiap tahap dirancang agar pelaksanaan layanan tetap terarah dan sesuai dengan kebutuhan mitra.': 'Every GMI service follows a structured process. From understanding field conditions to conducting periodic evaluations, each stage is designed to keep service execution focused and aligned with partner needs.',
  'Kami memulai dengan memahami kebutuhan, tujuan, dan kondisi operasional mitra. Tim GMI melakukan diskusi serta peninjauan lapangan untuk mengenali ruang lingkup pekerjaan dan potensi risiko. Hasil analisis ini menjadi dasar dalam menentukan layanan yang diperlukan.': 'We begin by understanding the partner’s needs, objectives, and operational conditions. The GMI team conducts discussions and site assessments to identify scope of work and potential risks. This analysis forms the basis for defining the required services.',
  'Berdasarkan hasil analisis, kami menyusun rencana pelaksanaan yang sesuai. Tahap ini mencakup penentuan metode kerja, kebutuhan personel, prosedur, jadwal, serta standar kinerja. Seluruh rencana dibahas bersama mitra sebelum layanan dijalankan.': 'Based on the analysis, we develop a tailored execution plan covering work methods, staffing requirements, procedures, schedules, and performance standards. The full plan is reviewed with the partner prior to deployment.',
  'Layanan dijalankan berdasarkan rencana dan prosedur yang telah disepakati. GMI menyiapkan personel, memberikan pembekalan, dan memastikan setiap pihak memahami tanggung jawabnya. Pelaksanaan didukung oleh koordinasi dan pengawasan yang terarah.': 'Services are executed according to the agreed plan and procedures. GMI prepares personnel, conducts briefings, and ensures everyone understands their responsibilities, backed by focused coordination and supervision.',
  'Kami melakukan pemantauan untuk memastikan kualitas layanan tetap terjaga. Hasil pelaksanaan ditinjau melalui evaluasi kinerja dan masukan dari mitra. Temuan dari proses tersebut digunakan untuk melakukan perbaikan serta meningkatkan efektivitas layanan secara berkelanjutan.': 'We continuously monitor performance to uphold service quality. Results are reviewed through performance evaluations and partner feedback, driving ongoing improvements and greater service effectiveness.',
  'REKAM JEJAK': 'TRACK RECORD',
  'Pengalaman Kami Bersama Para Mitra': 'Our Experience With Our Partners',
  'Bersama para mitra, kami telah menjalani berbagai proyek di beragam sektor industri. Setiap pengalaman mencerminkan komitmen kami dalam memahami kebutuhan, menjawab tantangan, dan memberikan layanan yang dapat diandalkan.': 'Alongside our partners, we have delivered diverse projects across multiple industries. Every engagement reflects our commitment to understanding needs, solving challenges, and providing dependable services.',
  'Pelatihan sertifikasi Gada Pratama': 'Gada Pratama certification training',
  'Anggota keamanan di PT Papertech Indonesia': 'Security personnel at PT Papertech Indonesia',
  'Anggota keamanan di PT Prima Makmur Rotokemindo': 'Security personnel at PT Prima Makmur Rotokemindo',
  'Pelatihan pemadam kebakaran di PT. Papertech Indonesia': 'Firefighting drill at PT Papertech Indonesia',

  // === LAYANAN-KAMI.HTML (MANPOWER) ===
  'Layanan Manpower Outsourcing | PT Grup Mitra Indonesia (GMI)': 'Manpower Outsourcing Services | PT Grup Mitra Indonesia (GMI)',
  'Dukungan Untuk': 'Support For',
  'Operasional Anda': 'Your Operations',
  'Kami hadir untuk memudahkan aktivitas operasional perusahaan Anda. Dengan tenaga kerja yang kompeten dan layanan yang sesuai dengan kebutuhan bisnis Anda, kami membantu menjaga keamanan, kenyamanan, serta kelancaran setiap aktivitas di lingkungan kerja.': 'We are here to simplify your company’s operational activities. With competent personnel and services tailored to your business needs, we help maintain safety, comfort, and smooth day-to-day workplace operations.',
  'Menciptakan lingkungan kerja yang': 'Creating a workplace that is',
  'lebih aman, dan nyaman': 'safer and more comfortable',
  'Kami percaya bahwa lingkungan kerja yang baik dimulai dari orang-orang yang tepat. Melalui tenaga kerja yang kompeten dan berbagai layanan yang disesuaikan dengan kebutuhan Anda, kami membantu menjaga kelancaran operasional perusahaan, sehingga Anda dapat lebih fokus pada pengembangan bisnis Anda.': 'We believe a great workplace starts with the right people. Through competent personnel and services tailored to your needs, we keep your operations running smoothly so you can focus on growing your business.',
  'Personel pengamanan terlatih dan tersertifikasi Gada Pratama untuk menjaga ketertiban, keamanan aset, serta kelancaran aktivitas di lingkungan perusahaan.': 'Trained and Gada Pratama-certified security personnel to maintain order, asset protection, and smooth operations across company premises.',
  'Tenaga operator lini produksi yang terampil, disiplin, dan siap mengikuti standar keselamatan kerja (K3) guna menjaga target serta kualitas output pabrik.': 'Skilled, disciplined production line operators ready to follow occupational safety (K3) standards to sustain factory targets and output quality.',
  'Tim operasional gudang dan distribusi yang sigap menangani penerimaan barang, penataan stok, pengemasan, hingga pengiriman secara akurat dan tepat waktu.': 'Agile warehouse and distribution teams handling goods receiving, stock arrangement, packing, and shipping accurately and on time.',
  'Staf resepsionis dan layanan tamu yang ramah, komunikatif, serta berpenampilan profesional untuk menghadirkan kesan pertama terbaik bagi klien dan pengunjung.': 'Friendly, communicative, and professionally presented receptionists and guest service staff delivering the best first impression for clients and visitors.',
  'Teknisi pemeliharaan gedung dan fasilitas (ME) yang andal dalam melakukan inspeksi rutin, perawatan berkala, serta penanganan gangguan teknis secara cepat.': 'Reliable building and facility maintenance (ME) technicians skilled in routine inspections, preventive maintenance, and rapid technical troubleshooting.',
  'Petugas kebersihan dan housekeeping profesional yang menjaga higienitas, kerapian, serta kenyamanan area kerja, fasilitas umum, dan ruang operasional.': 'Professional cleaning and housekeeping staff maintaining hygiene, tidiness, and comfort across workspaces, public facilities, and operational areas.',
  'Menghubungkan bisnis dengan': 'Connecting businesses with',
  'orang-orang yang tepat': 'the right people',
  'Kami menyediakan dan mengelola tenaga kerja di berbagai wilayah, membantu setiap mitra mendapatkan sumber daya manusia yang sesuai dengan kebutuhan dan karakteristik bisnis mereka.': 'We provide and manage personnel across multiple regions, helping every partner access human resources suited to their business needs and characteristics.',
  'Wilayah Layanan': 'Service Regions',
  'Cakupan Operasional GMI': 'GMI Operational Coverage',
  'Tenaga Kerja & Pengamanan Terpadu': 'Integrated Workforce & Security',
  'personel dikelola': 'personnel managed',
  'lokasi operasional': 'operational locations',
  'mitra perusahaan': 'corporate partners',
  'Lebih dari sekadar penyedia tenaga kerja': 'More than just a manpower provider',
  'Kami memahami pentingnya memiliki mitra yang dapat diandalkan. Dengan pengalaman, tenaga kerja yang kompeten, dan pengelolaan yang profesional, kami berkomitmen memberikan layanan yang sesuai dengan kebutuhan dan standar operasional bisnis Anda.': 'We understand the importance of a dependable partner. With experience, competent personnel, and professional management, we are committed to delivering services that meet your operational standards.',
  'Menganalisis posisi, jumlah personel, kompetensi, dan lingkungan kerja untuk merumuskan kebutuhan tenaga kerja.': 'Analyzing positions, headcount, competencies, and work environment to define workforce requirements.',
  'Tim kami melakukan diskusi mendalam bersama manajemen mitra dan peninjauan langsung ke lokasi operasional untuk memahami alur kerja, jam shift, potensi risiko, serta target produktivitas sehingga rancangan penempatan tenaga kerja benar-benar tepat sasaran.': 'Our team holds in-depth discussions with partner management and conducts on-site reviews to understand workflows, shift hours, potential risks, and productivity targets so staffing plans hit the mark.',
  'Merekrut, menyeleksi, dan membekali personel sesuai kriteria serta standar kerja yang disepakati.': 'Recruiting, selecting, and equipping personnel according to agreed criteria and work standards.',
  'Setiap kandidat melewati tahap verifikasi latar belakang, asesmen kompetensi, serta pelatihan teknis dan kedisiplinan kerja sebelum diterjunkan, memastikan personel memahami SOP perusahaan mitra dan siap beradaptasi sejak hari pertama.': 'Every candidate completes background verification, competency assessments, and technical and discipline training before deployment, ensuring they understand partner SOPs and adapt from day one.',
  'Menempatkan personel pada peran dan lokasi yang sesuai agar siap mendukung operasional perusahaan.': 'Deploying personnel to the right roles and locations ready to support company operations.',
  'Proses mobilisasi dan serah terima dilakukan secara terkoordinasi bersama pengawas lapangan GMI, lengkap dengan pengaturan jadwal kerja, administrasi kepersonaliaan, dan dukungan logistik agar transisi operasional berjalan mulus tanpa gangguan.': 'Mobilization and handover are coordinated with GMI field supervisors, complete with shift scheduling, HR administration, and logistical support for a seamless operational transition.',
  'Memantau kinerja secara berkala dan mengevaluasi kesesuaian layanan dengan kebutuhan perusahaan.': 'Regularly monitoring performance and evaluating service alignment with company needs.',
  'Kami melakukan supervisi rutin, penilaian KPI bulanan, serta forum evaluasi bersama mitra untuk menindaklanjuti masukan di lapangan dan memastikan kualitas, kedisiplinan, serta efektivitas tenaga kerja terus meningkat secara berkelanjutan.': 'We conduct routine supervision, monthly KPI reviews, and joint evaluation forums with partners to act on field feedback and drive continuous improvements in quality, discipline, and workforce effectiveness.',
  'MENGAPA MEMILIH KAMI?': 'WHY CHOOSE US?',
  'Tenaga Kerja Berkualitas': 'Qualified Workforce',
  'Proses rekrutmen dan seleksi yang terarah untuk menghadirkan tenaga kerja dengan kompetensi, kualifikasi, dan karakter yang sesuai dengan kebutuhan perusahaan Anda.': 'Targeted recruitment and selection processes to deliver personnel with the competencies, qualifications, and character your company needs.',
  'Pengalaman Lintas Industri': 'Cross-Industry Experience',
  'Pengalaman dalam melayani berbagai sektor industri memungkinkan kami memahami karakteristik, kebutuhan, dan tantangan operasional yang berbeda.': 'Experience serving diverse industries enables us to understand distinct operational characteristics, needs, and challenges.',
  'Pengelolaan yang Terstruktur': 'Structured Management',
  'Pengelolaan tenaga kerja yang mencakup administrasi, penempatan, pengawasan, dan evaluasi untuk membantu menjaga konsistensi kualitas layanan.': 'Comprehensive workforce management covering administration, placement, supervision, and evaluation to maintain consistent service quality.',
  'Layanan Responsif': 'Responsive Service',
  'Kami mengutamakan komunikasi dan respons terhadap kebutuhan mitra, serta menyesuaikan layanan dengan dinamika operasional perusahaan Anda.': 'We prioritize clear communication and timely responses to partner needs, adapting our services to your operational dynamics.',
  'Ikhtisar Layanan': 'Service Overview',
  'Keunggulan & Standar Operasional': 'Strengths & Operational Standards',
  'Spesialisasi & Posisi Terkait': 'Specializations & Related Roles',
  'Ajukan Konsultasi Layanan Ini →': 'Request Consultation for This Service →',
  'Sampaikan estimasi lokasi, jumlah personel, posisi yang dibutuhkan, atau durasi layanan...': 'Share estimated location, headcount, required roles, or service duration...',

  // === LAYANAN-KEAMANAN.HTML ===
  'Security Services - Solusi Keamanan Terintegrasi | PT Grup Mitra Indonesia': 'Security Services - Integrated Security Solutions | PT Grup Mitra Indonesia',
  'Solusi Keamanan': 'Security Solutions',
  'Setiap lingkungan memiliki risiko yang berbeda. GMI membantu Anda memahami tantangan keamanan yang dihadapi dan merancang dukungan yang tepat untuk melindungi individu, aset, serta kelancaran operasional.': 'Every environment carries different risks. GMI helps you understand your security challenges and design the right support to protect people, assets, and operational continuity.',
  'Perlindungan': 'Comprehensive',
  'yang Menyeluruh': 'Protection',
  'Setiap situasi memiliki membutuhkan pendekatan yang berbeda. Kami memahami risiko dan prioritas Anda, lalu merancang dukungan yang tepat agar perlindungan terasa lebih terarah dan aktivitas sehari-hari dapat berjalan dengan tenang.': 'Every situation calls for a tailored approach. We understand your risks and priorities, then design focused protection so daily operations run with peace of mind.',
  'Individu': 'Individuals',
  'Fasilitas': 'Facilities',
  'Operasional': 'Operations',
  'Dukungan Keamanan Untuk Setiap Kebutuhan Anda': 'Security Support for Every Need',
  'Kebutuhan keamanan bisa berawal dari banyak hal, mencari arahan yang tepat, memastikan perjalanan terlindungi, atau menyiapkan tim menghadapi situasi tertentu. Kami menyediakan beragam dukungan yang dapat dipilih sesuai kebutuhan Anda.': 'Security needs can start anywhere—seeking clear guidance, protecting travel, or preparing teams for specific scenarios. We offer a range of support tailored to your needs.',
  'Layanan konsultasi dan perancangan sistem keamanan yang sesuai dengan profil risiko dan kebutuhan operasional perusahaan.': 'Consulting and security system design tailored to your company’s risk profile and operational requirements.',
  'Analisis risiko keamanan': 'Security risk analysis',
  'Evaluasi sistem keamanan yang berjalan': 'Evaluation of existing security systems',
  'Rekomendasi dan prosedur keamanan': 'Security recommendations and procedures',
  'Layanan pendampingan keamanan untuk individu, pimpinan, tamu penting, dan pengiriman barang bernilai dengan perencanaan yang matang.': 'Carefully planned security escort services for individuals, executives, VIP guests, and high-value shipments.',
  'Pengawalan individu secara profesional': 'Professional personal escort',
  'Pengamanan dokumen dan barang bernilai': 'Protection of documents and valuables',
  'Perencanaan rute yang aman dan efisien': 'Safe and efficient route planning',
  'Layanan penyediaan dan pengelolaan perangkat sistem keamanan untuk mendukung pengawasan, kontrol akses, dan respons yang cepat.': 'Provision and management of security system devices supporting surveillance, access control, and rapid response.',
  'Analisis kebutuhan sistem keamanan': 'Security system needs assessment',
  'CCTV dan pemantauan area secara real-time': 'CCTV and real-time area monitoring',
  'Kontrol akses dan sistem alarm': 'Access control and alarm systems',
  'Layanan pengambilan dan pengantaran dokumen, uang, atau barang bernilai dengan prosedur keamanan yang ketat dan terkoordinasi.': 'Secure collection and delivery of documents, cash, or valuables under strict, coordinated security protocols.',
  'Pendampingan collection secara profesional': 'Professional collection escort',
  'Koordinasi dan dokumentasi setiap proses': 'Coordination and documentation of every step',
  'Pengamanan proses dari awal hingga selesai': 'End-to-end process security',
  'Unit keamanan dengan anjing pelacak terlatih untuk mendukung deteksi dini, pencegahan, dan pengawasan area strategis.': 'Trained detection dog security units supporting early detection, deterrence, and strategic area monitoring.',
  'Patroli dan pemeriksaan area secara berkala': 'Scheduled area patrols and inspections',
  'Dukungan deteksi sesuai kebutuhan keamanan': 'Detection support tailored to security needs',
  'Pengamanan area khusus, seperti area terbatas dan bernilai tinggi.': 'Protection for specialized, restricted, and high-value zones.',
  'Layanan pelatihan keamanan bagi personel untuk meningkatkan kesiapsiagaan, disiplin, dan kepatuhan terhadap prosedur operasional perusahaan.': 'Security training services for personnel to strengthen readiness, discipline, and compliance with corporate SOPs.',
  'Prosedur keamanan sesuai standar operasional': 'Security procedures aligned with SOPs',
  'Penanganan insiden secara tepat dan terukur': 'Appropriate and measured incident handling',
  'Komunikasi efektif dan kedisiplinan kerja': 'Effective communication and work discipline',
  'Mewujudkan Rasa Aman melalui': 'Creating Peace of Mind Through',
  'Perlindungan yang Tepat': 'The Right Protection',
  'Risiko Lebih Terpetakan': 'Better-Mapped Risks',
  'Memahami potensi ancaman dan kebutuhan keamanan membantu menentukan langkah perlindungan yang tepat.': 'Understanding potential threats and security needs helps determine the right protective measures.',
  'Perlindungan Sesuai Kebutuhan': 'Tailored Protection',
  'Dukungan keamanan disesuaikan dengan individu, aset, lingkungan, dan aktivitas yang perlu dilindungi.': 'Security support is adapted to the individuals, assets, environments, and activities being protected.',
  'Kesiapan yang Lebih Baik': 'Stronger Readiness',
  'Konsultasi, perangkat, dan pelatihan membantu klien lebih siap menghadapi situasi keamanan.': 'Consulting, devices, and training help clients stay better prepared for security situations.',
  'Respons yang Terkoordinasi': 'Coordinated Response',
  'Perencanaan dan koordinasi yang jelas mendukung penanganan situasi secara lebih terarah.': 'Clear planning and coordination enable more focused incident handling.',
  'Jelaskan kebutuhan pengamanan, jumlah personel, atau lokasi fasilitas...': 'Describe security requirements, headcount, or facility locations...',

  // === INVESTIGASI.HTML ===
  'Corporate Investigation: Fakta Akurat untuk Keputusan yang Lebih Tepat | PT Grup Mitra Indonesia': 'Corporate Investigation: Accurate Facts for Better Decisions | PT Grup Mitra Indonesia',
  'Menelusuri Fakta melalui Investigasi Korporat': 'Uncovering Facts Through Corporate Investigation',
  'Ketika indikasi tertentu memerlukan perhatian, proses investigasi yang terarah dapat membantu menjelaskan situasi. Kami mendukung penelusuran fakta secara cermat dan menjaga kerahasiaan proses.': 'When specific concerns require attention, a focused investigation helps clarify the situation. We support thorough fact-finding while maintaining strict confidentiality.',
  'Investigasi Profesional,': 'Professional, Objective,',
  'Objektif, dan Rahasia': 'and Confidential Investigations',
  'Setiap permasalahan korporat memerlukan penanganan yang cermat, berbasis fakta, dan sesuai dengan ruang lingkup yang disepakati. GMI melaksanakan investigasi secara profesional dengan menjaga kerahasiaan informasi serta memastikan proses yang terukur dan terdokumentasi.': 'Every corporate matter requires careful, fact-based handling within an agreed scope. GMI conducts investigations professionally, safeguarding confidentiality while ensuring a measurable and documented process.',
  'Objektif': 'Objective',
  'Berbasis fakta tanpa bias': 'Fact-based and unbiased',
  'Rahasia': 'Confidential',
  'Kerahasiaan ketat & terjamin': 'Strict & assured confidentiality',
  'Terukur': 'Measurable',
  'Sesuai ruang lingkup jelas': 'Within a clear scope',
  'Terdokumentasi': 'Documented',
  'Laporan berkas akuntabel': 'Accountable case reports',
  'Layanan Corporate Investigation GMI': 'GMI Corporate Investigation Services',
  'Enam layanan investigasi yang dirancang untuk membantu perusahaan memahami situasi, mengidentifikasi fakta, dan memperoleh informasi yang relevan.': 'Six investigative services designed to help companies understand situations, identify facts, and obtain relevant information.',
  'Layanan pemeriksaan atas data, dokumen, dan informasi terkait untuk mengidentifikasi fakta dan memahami suatu permasalahan secara menyeluruh.': 'Examination of data, documents, and related information to identify facts and understand issues thoroughly.',
  'Pemeriksaan data dan dokumen': 'Data and document examination',
  'Identifikasi indikasi dan pola': 'Identification of indicators and patterns',
  'Penyusunan kronologi dan temuan.': 'Chronology and findings compilation.',
  'Layanan pemantauan yang dirancang secara sah dan sesuai ruang lingkup untuk memperoleh informasi yang relevan dengan kebutuhan perusahaan.': 'Lawful, scope-defined monitoring services to gather information relevant to corporate needs.',
  'Perencanaan pemantauan': 'Surveillance planning',
  'Observasi aktivitas relevan': 'Observation of relevant activities',
  'Dokumentasi hasil pemantauan.': 'Documentation of monitoring results.',
  'Layanan pengumpulan informasi melalui penugasan khusus yang dilakukan secara terencana, sesuai ruang lingkup, dan dengan memperhatikan ketentuan yang berlaku.': 'Planned information-gathering assignments conducted within scope and in compliance with applicable regulations.',
  'Penugasan sesuai ruang lingkup': 'Scope-defined assignments',
  'Observasi situasi operasional': 'Observation of operational conditions',
  'Pengumpulan informasi relevan.': 'Collection of relevant information.',
  'Layanan pemeriksaan latar belakang secara menyeluruh untuk mendapatkan informasi yang relevan dengan kebutuhan perusahaan.': 'Comprehensive background verification services to obtain information relevant to corporate needs.',
  'Verifikasi identitas dan dokumen': 'Identity and document verification',
  'Pemeriksaan riwayat profesional': 'Professional history screening',
  'Laporan hasil pemeriksaan.': 'Verification report.',
  'Layanan penelusuran dan identifikasi informasi terkait aset perusahaan untuk memperoleh gambaran yang jelas dan terkini.': 'Tracing and identification of corporate asset information to provide clear, up-to-date visibility.',
  'Identifikasi informasi aset': 'Asset information identification',
  'Penelusuran data terkait': 'Related data tracing',
  'Verifikasi keberadaan atau status.': 'Verification of existence or status.',
  'Layanan investigasi atas dugaan kehilangan aset atau barang perusahaan untuk mengidentifikasi fakta, pihak terkait, dan kronologi kejadian.': 'Investigation of suspected loss of company assets or goods to identify facts, involved parties, and incident timelines.',
  'Pemeriksaan kronologi': 'Timeline examination',
  'Pengumpulan data terkait': 'Relevant data collection',
  'Dokumentasi hasil investigasi.': 'Investigation documentation.',
  'Sertifikasi dan Kompetensi Profesional': 'Professional Certifications and Competencies',
  'Pelaksanaan layanan Corporate Investigation GMI didukung oleh tenaga profesional dengan kompetensi dan sertifikasi yang relevan untuk menjaga objektivitas, kerahasiaan, serta kualitas proses investigasi.': 'GMI’s Corporate Investigation services are backed by professionals holding relevant certifications to uphold objectivity, confidentiality, and investigative quality.',
  'SERTIFIKASI PROFESIONAL PERSONEL': 'PERSONNEL PROFESSIONAL CERTIFICATIONS',
  'Hasil Investigasi yang Jelas dan Terstruktur': 'Clear and Structured Investigation Outcomes',
  'Setiap penugasan menghasilkan informasi yang disusun secara sistematis untuk membantu perusahaan memahami situasi secara menyeluruh serta mendukung proses evaluasi dan pengambilan keputusan.': 'Every engagement produces systematically organized findings to help companies understand the full picture and support evaluation and decision-making.',
  'Fakta dan Temuan': 'Facts and Findings',
  'Informasi relevan yang diperoleh melalui pemeriksaan, observasi, dan verifikasi sesuai ruang lingkup penugasan agar hasil tetap berfokus pada fakta.': 'Relevant information gathered through examination, observation, and verification within scope so outcomes remain strictly fact-based.',
  'Kronologi Kejadian': 'Incident Chronology',
  'Rangkaian peristiwa disusun berdasarkan waktu, aktivitas, pihak terkait, dan informasi pendukung untuk memberikan gambaran yang lebih jelas.': 'Sequence of events organized by time, activity, involved parties, and supporting data for greater clarity.',
  'Dokumentasi Pendukung': 'Supporting Documentation',
  'Data, dokumen, catatan, rekaman visual, dan informasi terkait yang digunakan untuk mendukung temuan dengan tetap menjaga kerahasiaan.': 'Data, documents, notes, visual records, and related materials substantiating findings while maintaining confidentiality.',
  'Laporan Investigasi': 'Investigation Report',
  'Hasil investigasi disusun secara objektif dan terstruktur, memuat ruang lingkup, kronologi, temuan, serta dokumentasi sebagai bahan evaluasi.': 'Objectively structured report detailing scope, chronology, findings, and supporting documentation for evaluation.',
  'Audit & Pemulihan Piutang': 'Audit & Receivables Recovery',
  'Permintaan Terkirim!': 'Request Sent!',
  'Terima kasih. Tim konsultan GMI akan segera menghubungi Anda dalam kurun waktu 1x24 jam kerja secara konfidensial.': 'Thank you. GMI’s consulting team will contact you confidentially within 1 business day.',
  'Jelaskan kebutuhan investigasi atau ruang lingkup yang ingin didiskusikan secara konfidensial...': 'Describe your investigation needs or scope to discuss confidentially...',

  // === AUDIT-PEMULIHAN-PIUTANG.HTML (LITIGATION SUPPORT) ===
  'Audit Investigasi & Solusi Pemulihan Piutang Bisnis | PT Grup Mitra Indonesia': 'Investigative Audit & Business Receivables Recovery | PT Grup Mitra Indonesia',
  'Dukungan yang Tepat di Setiap Tahap Perkara': 'The Right Support at Every Stage of a Case',
  'Membantu Proses': 'Keeping the Process',
  'Tetap Tertata': 'Well-Organized',
  'Penanganan perkara sering melibatkan informasi, dokumen, dan pihak-pihak yang perlu dipersiapkan dengan cermat. GMI membantu mendukung kebutuhan tersebut melalui peninjauan awal, pengelolaan dokumentasi, serta koordinasi sesuai ruang lingkup yang disepakati.': 'Case handling often involves information, documents, and parties requiring careful preparation. GMI supports these needs through preliminary review, documentation management, and coordination within an agreed scope.',
  'Dukungan juga dapat mencakup kebutuhan due diligence dan program perlindungan saksi. Dengan proses yang terarah dan kerahasiaan yang dijaga, klien memiliki dukungan untuk menghadapi setiap tahap perkara dengan lebih siap.': 'Support may also include due diligence and witness protection programs. With a focused process and protected confidentiality, clients are better prepared for every stage of a case.',
  'Ruang Lingkup Dukungan Kami': 'Our Scope of Support',
  'Membantu klien meninjau dan memverifikasi informasi yang relevan sebelum mengambil keputusan atau melangkah lebih jauh dalam suatu perkara. Proses dilakukan secara cermat dan sesuai ruang lingkup yang disepakati, sehingga klien memperoleh gambaran yang lebih utuh sebagai bahan pertimbangan.': 'Helping clients review and verify relevant information before making decisions or proceeding further in a matter. Conducted carefully within an agreed scope for a clearer picture.',
  'Mendukung kebutuhan perlindungan saksi dengan memperhatikan situasi, tingkat risiko, dan kebutuhan setiap individu. Dukungan direncanakan secara hati-hati dan terkoordinasi, dengan mengutamakan keselamatan serta menjaga kerahasiaan informasi.': 'Supporting witness protection needs based on individual situations, risk levels, and requirements. Planned carefully and coordinated with safety and confidentiality as top priorities.',
  'Mendukung kebutuhan nonhukum dalam penanganan perkara, seperti pengelolaan informasi dan dokumentasi serta koordinasi dengan pihak terkait. Setiap dukungan disesuaikan dengan kebutuhan klien dan ruang lingkup yang disepakati agar proses dapat berjalan lebih tertata.': 'Supporting non-legal aspects of case handling, including information and documentation management and coordination with relevant parties, tailored to client needs and agreed scope.',
  'Konsultasi Resmi • Strict NDA': 'Official Consultation • Strict NDA',
  'Konsultasi Audit & Pemulihan Piutang': 'Audit & Receivables Recovery Consultation',
  'Sampaikan kebutuhan atau kendala finansial perusahaan Anda. Tim ahli GMI akan menghubungi dalam 1x24 jam dengan jaminan kerahasiaan penuh.': 'Share your company’s needs or financial challenges. GMI’s expert team will respond within 24 hours with full confidentiality.',
  'Nama Perusahaan *': 'Company Name *',
  'Kategori Layanan *': 'Service Category *',
  'Solusi Pemulihan Piutang Bisnis': 'Business Receivables Recovery Solutions',
  'Audit Investigasi & Pemeriksaan Forensik': 'Investigative Audit & Forensic Examination',
  'Integrasi Audit Forensik & Pemulihan Piutang': 'Integrated Forensic Audit & Receivables Recovery',
  'Konsultasi Manajemen Risiko Keuangan': 'Financial Risk Management Consulting',
  'Ringkasan Masalah / Nilai Piutang (Opsional)': 'Issue Summary / Receivables Value (Optional)',
  'Kirim Permohonan Konsultasi': 'Submit Consultation Request',
  'Contoh: Bpk. Hendra Wijaya': 'e.g., Mr. John Carter',
  'Contoh: PT Sumber Artha Mandiri': 'e.g., PT Sumber Artha Mandiri',
  'Contoh: 081234567890': 'e.g., 081234567890',
  'Jelaskan secara singkat jenis piutang, estimasi lama tunggakan, atau dugaan fraud yang perlu diinvestigasi...': 'Briefly describe the type of receivables, estimated overdue period, or suspected fraud to investigate...',

  // === GALERI.HTML ===
  'Galeri Dokumentasi & Kegiatan Operasional - PT Grup Mitra Indonesia (GMI)': 'Documentation Gallery & Operational Activities - PT Grup Mitra Indonesia (GMI)',
  'Galeri': 'Gallery',
  'Dokumentasi Resmi & Rekam Jejak Lapangan GMI': 'GMI Official Documentation & Field Track Record',
  'Galeri Dokumentasi &': 'Documentation Gallery &',
  'Dedikasi Operasional': 'Operational Dedication',
  'Rekam jejak visual dedikasi 2.500+ personel profesional PT Grup Mitra Indonesia dalam pelatihan intensif K3, pengamanan perimeter, simulasi penyelamatan darurat, pemeliharaan fasilitas, dan kebersamaan korporasi.': 'A visual record of 2,500+ PT Grup Mitra Indonesia professionals in intensive K3 training, perimeter security, emergency drills, facility maintenance, and corporate camaraderie.',
  'Jelajahi Dokumentasi': 'Explore Documentation',
  'Diskusikan Kebutuhan': 'Discuss Your Needs',
  'PORTOFOLIO KEGIATAN': 'ACTIVITY PORTFOLIO',
  'Aktivitas & Pembinaan Terstandarisasi': 'Standardized Activities & Training',
  'Semua': 'All',
  'Pelatihan & K3': 'Training & K3',
  'Operasional Satpam': 'Security Operations',
  'Manpower & Teknis': 'Manpower & Technical',
  'Internal & Budaya': 'Internal & Culture',
  'Perbesar Foto': 'Zoom Photo',
  'Dokumentasi Resmi': 'Official Documentation',
  'Dokumentasi': 'Documentation',
  'Simulasi Pemadaman Kebakaran & Penanganan APAR': 'Firefighting Drill & Fire Extinguisher Handling',
  'Pembekalan rutin tim tanggap darurat dalam memitigasi bahaya kebakaran di area fasilitas komersial dan manufaktur.': 'Routine emergency response briefings on mitigating fire hazards in commercial and manufacturing facilities.',
  'Sertifikasi Disnaker & K3': 'Manpower Ministry & K3 Certified',
  'Pengarahan K3 & Standarisasi Alat Pelindung Diri': 'K3 Briefing & PPE Standardization',
  'Pelatihan intensif pemahaman regulasi K3 dan kesiapan penanganan korban kecelakaan (P3K) di area kerja.': 'Intensive training on K3 regulations and workplace first aid (P3K) readiness.',
  'Apel Pagi Gabungan & Briefing SOP Serah Terima Shift': 'Joint Morning Roll Call & Shift Handover SOP Briefing',
  'Pemeriksaan kerapian seragam, kelengkapan atribut garda pratama/madya, serta penugasan titik pengawasan perimeter.': 'Uniform inspection, Gada Pratama/Madya attribute checks, and perimeter post assignments.',
  'Rotasi 24/7 Siaga': '24/7 Standby Rotation',
  'Kesiagaan Personel Satpam Korporasi & Industri': 'Corporate & Industrial Security Personnel Readiness',
  'Personel berdedikasi tinggi dengan integritas moral, fisik terlatih, serta keahlian bela diri dan manajemen konflik.': 'Highly dedicated personnel with moral integrity, physical fitness, martial arts, and conflict management skills.',
  'Izin Operasional Mabes Polri': 'Licensed by Indonesian National Police HQ',
  'Pemeriksaan Kendaraan Tamu & Akses Logistik Masuk': 'Visitor Vehicle Inspection & Inbound Logistics Access',
  'Penjagaan ketat di gerbang utama kawasan perkantoran, pergudangan logistik, dan pabrik manufaktur multinasional.': 'Strict gate control at corporate offices, logistics warehouses, and multinational manufacturing plants.',
  'Unit Satwa K-9 & Deteksi Area Berbahaya': 'K-9 Unit & Hazardous Area Detection',
  'Penyisiran perimeter gudang logistik, bandara, pelabuhan, dan venue konser berkapasitas puluhan ribu penonton.': 'Perimeter sweeps of logistics warehouses, airports, ports, and large-scale concert venues.',
  'Pelatihan Teknis Manpower & Operator Fasilitas': 'Technical Manpower & Facility Operator Training',
  'Pelatihan chemical handling, sanitasi gedung berskala besar, serta perawatan utilitas gedung sesuai standar internasional.': 'Training in chemical handling, large-scale building sanitation, and utility maintenance to international standards.',
  'Orientasi & Pengarahan Seleksi Calon Personel': 'Candidate Orientation & Selection Briefing',
  'Penerimaan kandidat tenaga kerja transparan dan bebas biaya pungutan (Zero Fee Placement Policy).': 'Transparent recruitment with zero placement fees (Zero Fee Placement Policy).',
  'Pengawalan Personal VVIP & Proteksi Aset Bernilai Tinggi': 'VVIP Personal Escort & High-Value Asset Protection',
  'Penyediaan close protection officer (CPO) berlisensi dengan keahlian defensive driving dan respons krisis taktis.': 'Licensed close protection officers (CPO) skilled in defensive driving and tactical crisis response.',
  'Taktis & Diskrit': 'Tactical & Discreet',
  'Analisis Forensik & Investigasi Lapangan Korporasi': 'Forensic Analysis & Corporate Field Investigation',
  'Penyelidikan mendalam guna membongkar kerugian bisnis tersembunyi dengan dukungan tim ahli hukum litigasi.': 'In-depth investigations to uncover hidden business losses supported by litigation specialists.',
  'Upacara Peringatan HUT RI & Apel Kebangsaan': 'Indonesian Independence Day Ceremony & National Roll Call',
  'Penyemangat dedikasi putra-putri bangsa dalam berkontribusi menjaga stabilitas keamanan dan pertumbuhan industri Indonesia.': 'Celebrating the dedication of personnel contributing to security stability and industrial growth in Indonesia.',
  'Solidaritas Korporasi': 'Corporate Solidarity',
  'Penghargaan Karyawan Teladan & Anniversary GMI': 'Best Employee Awards & GMI Anniversary',
  'Pemberian piagam kehormatan, beasiswa putra-putri personel, dan kenaikan jenjang karir bagi personel operasional berintegritas tinggi.': 'Honors, scholarships for personnel children, and career advancement for high-integrity operational staff.',
  'Apresiasi Integritas': 'Integrity Appreciation',

  // === KLIEN.HTML ===
  'Klien Kami & Portofolio Mitra - PT Grup Mitra Indonesia (GMI)': 'Our Clients & Partner Portfolio - PT Grup Mitra Indonesia (GMI)',
  'Kemitraan Korporasi Terpercaya Sejak 2009': 'Trusted Corporate Partnerships Since 2009',
  'Dipercaya Oleh Berbagai': 'Trusted By Leading',
  'Perusahaan Terkemuka': 'Companies',
  'Nasional & Global': 'National & Global',
  'Sejak tahun 2009, PT Grup Mitra Indonesia telah menjadi mitra strategis bagi BUMN, konglomerasi industri, transportasi publik, sektor manufaktur, perbankan, dan properti komersial di seluruh wilayah Indonesia.': 'Since 2009, PT Grup Mitra Indonesia has been a strategic partner for state-owned enterprises, industrial conglomerates, public transit, manufacturing, banking, and commercial properties across Indonesia.',
  'Klien Korporasi': 'Corporate Clients',
  'Tahun Pengalaman': 'Years of Experience',
  'Tingkat Retensi Kontrak': 'Contract Retention Rate',
  'Kota & Kawasan Industri': 'Cities & Industrial Zones',
  'DAFTAR KLIEN KAMI': 'OUR CLIENT LIST',
  'Portofolio Kemitraan Strategis Lintas Sektor': 'Cross-Sector Strategic Partnership Portfolio',
  'Berikut adalah beberapa perusahaan terkemuka yang telah mempercayakan pengamanan fasilitas, alih daya tenaga kerja, dan operasional bisnisnya kepada GMI.': 'Below are some of the leading companies that entrust their facility security, workforce outsourcing, and business operations to GMI.',
  'Telekomunikasi': 'Telecommunications',
  'Transportasi Publik': 'Public Transportation',
  'BUMN & Properti': 'SOE & Property',
  'Manufaktur Plastik': 'Plastics Manufacturing',
  'Tekstil Industri': 'Industrial Textiles',
  'Energi & Logistik': 'Energy & Logistics',
  'Rantai Pasok Global': 'Global Supply Chain',
  'Industri Baja': 'Steel Industry',
  'Komersial & Interior': 'Commercial & Interiors',
  'Agroindustri': 'Agro-Industry',
  'Manufaktur Komersial': 'Commercial Manufacturing',
  'Residensial Mewah': 'Luxury Residential',
  'Otomotif Global': 'Global Automotive',
  'Pengembang Properti': 'Property Developer',
  'BUMN & Konstruksi': 'SOE & Construction',
  'Alat Berat & Energi': 'Heavy Equipment & Energy',
  'Logistik Terintegrasi': 'Integrated Logistics',
  'Rekayasa Industri': 'Industrial Engineering',
  'Otomotif': 'Automotive',
  'Korporasi & Industri': 'Corporate & Industrial',
  'Manufaktur Kertas': 'Paper Manufacturing',
  'Manufaktur Kemasan': 'Packaging Manufacturing',
  'Mitra Korporasi': 'Corporate Partner',
  'Mitra Industri': 'Industrial Partner',

  // === CONTACT-US.HTML ===
  'Hubungi Kami (Contact Us) - PT Grup Mitra Indonesia (GMI)': 'Contact Us - PT Grup Mitra Indonesia (GMI)',
  'Portal Login (Client / HR)': 'Login Portal (Client / HR)',
  'Chat WhatsApp Resmi': 'Official WhatsApp Chat',
  'Mari Diskusikan': 'Let’s Discuss',
  'Kebutuhan Bisnis Anda': 'Your Business Needs',
  'Kontak Group Mitra Indonesia': 'Contact Group Mitra Indonesia',
  'Hubungi kami melalui saluran resmi berikut untuk konsultasi kebutuhan perusahaan, kerja sama kemitraan, atau kunjungan ke kantor pusat kami.': 'Reach out through the official channels below for corporate consultations, partnership inquiries, or a visit to our head office.',
  'Kantor Pusat': 'Head Office',
  'Senin - Jumat:': 'Monday - Friday:',
  'Sabtu:': 'Saturday:',
  'Lihat Peta Lokasi': 'View Location Map',
  'Telepon Hunting': 'Main Phone Line',
  'Hubungi bagian penerimaan tamu dan saluran operasional kantor resmi kami:': 'Contact our reception and official office operational lines:',
  'Panggil Nomor Telepon': 'Call Phone Number',
  'Konsultasi instan bersama konsultan perwakilan bisnis PT Grup Mitra Indonesia:': 'Instant consultation with PT Grup Mitra Indonesia business representatives:',
  'Respon cepat hari kerja 08.30 - 17.30': 'Fast response on weekdays 08:30 - 17:30',
  'Buka Chat WhatsApp': 'Open WhatsApp Chat',
  'Email Bisnis Resmi': 'Official Business Email',
  'Kirimkan dokumen TOR, RFI/RFP, atau undangan tender langsung ke divisi terkait:': 'Send TOR documents, RFI/RFP, or tender invitations directly to the relevant division:',
  'Bisnis:': 'Business:',
  'Umum:': 'General:',
  'Kirim Pesan Email': 'Send Email',
  'Formulir Resmi': 'Official Form',
  'Ajukan Permintaan Proposal, company profile & Konsultasi': 'Request a Proposal, Company Profile & Consultation',
  'Terima kasih telah menghubungi PT Grup Mitra Indonesia. Data dan permohonan proposal / download company profile Anda telah kami catat dalam sistem. Salinan profil dan penawaran resmi akan dikirimkan ke email tertera, dan konsultan kami akan segera menghubungi Anda.': 'Thank you for contacting PT Grup Mitra Indonesia. Your proposal / company profile request has been recorded. A digital copy and official quotation will be sent to your email, and our consultant will follow up shortly.',
  'Nama Lengkap PIC *': 'PIC Full Name *',
  'Email Bisnis / Kantor *': 'Business / Office Email *',
  'Nomor WhatsApp / Telepon *': 'WhatsApp / Phone Number *',
  'Pilih Layanan Utama...': 'Select Primary Service...',
  'Pengajuan Download & Permintaan Dokumen Company Profile Resmi GMI': 'Official GMI Company Profile Download & Request',
  'Manpower Outsourcing (Pabrik, Gudang, Logistik, Front Office, Admin)': 'Manpower Outsourcing (Factory, Warehouse, Logistics, Front Office, Admin)',
  'Layanan Pengamanan Komprehensif (Satpam Berstandar Polri, K9, Patroli)': 'Comprehensive Security Services (Polri-Standard Guards, K9, Patrol)',
  'Corporate Investigation (Audit Kecurangan, Investigasi Aset, Due Diligence)': 'Corporate Investigation (Fraud Audit, Asset Investigation, Due Diligence)',
  'Audit & Pemulihan Piutang (Mediasi, Restrukturisasi, Litigasi)': 'Audit & Receivables Recovery (Mediation, Restructuring, Litigation)',
  'Konsultasi Manajemen & Permintaan Proposal Khusus': 'Management Consulting & Custom Proposal Request',
  'Kirimkan juga salinan digital': 'Also send a digital copy of the',
  'Company Profile Resmi PT Grup Mitra Indonesia (PDF)': 'Official PT Grup Mitra Indonesia Company Profile (PDF)',
  'ke email PIC di atas.': 'to the PIC email above.',
  'Subjek Permintaan *': 'Request Subject *',
  'Rincian Kebutuhan & Spesifikasi Proyek *': 'Requirement Details & Project Specifications *',
  'Saya menyetujui bahwa data ini akan digunakan oleh PT Grup Mitra Indonesia untuk keperluan korespondensi bisnis resmi.': 'I agree that this data will be used by PT Grup Mitra Indonesia for official business correspondence.',
  'Kirimkan Permintaan & Download Company Profile': 'Submit Request & Download Company Profile',
  'Peta & Aksesibilitas': 'Map & Accessibility',
  'Lokasi Kantor Pusat GMI': 'GMI Head Office Location',
  'Alamat:': 'Address:',
  'Akses Kendaraan:': 'Vehicle Access:',
  '10 menit dari Pintu Tol Serpong / Tangerang (Tol Jakarta - Merak). Sangat dekat dengan Summarecon Mall Serpong (SMS) & Paramount Plaza.': '10 minutes from Serpong / Tangerang Toll Gate (Jakarta - Merak Toll). Very close to Summarecon Mall Serpong (SMS) & Paramount Plaza.',
  'Fasilitas Tamu:': 'Guest Facilities:',
  'Area parkir luas, lobby representatif ber-AC, dan ruang meeting korporasi untuk sesi presentasi & wawancara kerja.': 'Spacious parking area, air-conditioned lobby, and corporate meeting rooms for presentations & interviews.',
  'Buka Petunjuk Arah di Google Maps App': 'Open Directions in Google Maps',
  'Pertanyaan Umum': 'Frequently Asked Questions',
  'Seputar Layanan & Konsultasi GMI': 'About GMI Services & Consultations',
  'Berapa lama waktu yang dibutuhkan GMI untuk menindaklanjuti permintaan penawaran?': 'How long does GMI take to follow up on a proposal request?',
  'Tim Business Development kami menindaklanjuti setiap formulir kontak atau email yang masuk dalam waktu 1-2 jam kerja pada hari Senin – Jumat (08.30 – 17.30 WIB). Untuk kebutuhan darurat atau pengamanan mendesak, Anda dapat langsung menghubungi Hotline Darurat di 0811140059.': 'Our Business Development team follows up on every inquiry within 1–2 business hours, Monday to Friday (08:30–17:30 WIB). For urgent security needs, call our 24/7 Emergency Hotline at 0811140059.',
  'Apakah ada biaya untuk sesi konsultasi awal atau survei lapangan ke lokasi kami?': 'Is there any fee for an initial consultation or on-site survey?',
  'Tidak ada. Sesi konsultasi kebutuhan awal, preliminary risk assessment, serta survei lokasi (di area Jabodetabek dan Banten) diberikan secara bebas biaya tanpa komitmen awal untuk memastikan solusi yang kami tawarkan tepat sasaran dan efisien bagi perusahaan Anda.': 'No. Initial needs consultations, preliminary risk assessments, and site surveys (across Greater Jakarta and Banten) are completely free with no upfront commitment.',
  'Bagaimana jaminan legalitas dan kepatuhan tenaga kerja di bawah naungan GMI?': 'How does GMI guarantee labor legality and regulatory compliance?',
  'GMI memegang 100% komitmen kepatuhan hukum ketenagakerjaan: seluruh personel resmi terdaftar dalam BPJS Ketenagakerjaan (JKK, JKM, JHT, JP) & BPJS Kesehatan, gaji sesuai/melampaui ketetapan UMP/UMK tahun berjalan, serta anggota satuan pengamanan mengantongi sertifikasi resmi Gada Pratama/Madya/Utama berstandar Mabes Polri.': 'GMI maintains 100% labor law compliance: all personnel are enrolled in BPJS Employment and BPJS Health, paid at or above prevailing regional minimum wages, and security personnel hold official Gada Pratama/Madya/Utama certifications recognized by Indonesian National Police HQ.',
  'Apakah GMI melayani penempatan dan pengamanan di luar Pulau Jawa?': 'Does GMI provide staffing and security outside Java?',
  'Ya, kami memiliki jangkauan operasional di lebih dari 100 lokasi di seluruh Indonesia, termasuk Sumatera, Kalimantan, Sulawesi, dan Indonesia Timur untuk sektor telekomunikasi, ritel modern, perkebunan, dan fasilitas industri nasional.': 'Yes, we operate in over 100 locations across Indonesia, including Sumatra, Kalimantan, Sulawesi, and Eastern Indonesia for telecom, modern retail, plantations, and industrial facilities.',
  'Gerbang Akses Portal Terpadu': 'Integrated Portal Access Gateway',
  'Pusat otorisasi terintegrasi untuk Manajemen Internal Human Capital PT Grup Mitra Indonesia.': 'Integrated authorization center for PT Grup Mitra Indonesia internal Human Capital Management.',
  'Login Portal Manajemen HR': 'HR Management Portal Login',
  'Divisi Human Capital, Database & Rekrutmen': 'Human Capital, Database & Recruitment Division',
  'Kredensial HR tidak sesuai. Akses manajemen internal dilindungi otorisasi GMI.': 'Invalid HR credentials. Internal management access is protected by GMI authorization.',
  'Autentikasi HR Berhasil! Membuka Workspace Admin...': 'HR Authentication Successful! Opening Admin Workspace...',
  'Email Administrator HR / NIK *': 'HR Administrator Email / Employee ID *',
  'Kata Sandi (Password) *': 'Password *',
  'Lupa Kata Sandi?': 'Forgot Password?',
  'Ingat sesi di perangkat ini': 'Remember session on this device',
  'Audit Log Aktif': 'Audit Log Active',
  'Masuk ke HR Management Portal': 'Sign In to HR Management Portal',
  'Staf atau Administrator Baru?': 'New Staff or Administrator?',
  'Registrasi Akun Karyawan': 'Employee Account Registration',
  'Protokol Keamanan Akses Portal': 'Portal Access Security Protocol',
  'Verifikasi & Kebijakan IT Security GMI': 'GMI Verification & IT Security Policy',
  'Demi menjaga kerahasiaan dan integritas data operasional perusahaan, proses pengaturan ulang kata sandi maupun pendaftaran akun divalidasi langsung oleh Divisi IT Security & PIC Resmi GMI.': 'To safeguard operational data confidentiality and integrity, password resets and account registrations are validated directly by GMI IT Security and authorized PICs.',
  'Saluran Bantuan Resmi:': 'Official Support Channels:',
  'Saya Mengerti': 'I Understand',
  'Contoh: Permintaan Penawaran Jasa Pengamanan 20 Personel Wilayah Tangerang': 'e.g., Request for Quotation for 20 Security Personnel in Tangerang',
  'Sampaikan informasi estimasi lokasi penempatan, jumlah tenaga kerja yang dibutuhkan, durasi kontrak yang direncanakan, atau rincian masalah yang ingin diselesaikan...': 'Share estimated placement locations, required headcount, planned contract duration, or details of the issue to resolve...',
  'Peta Lokasi PT Grup Mitra Indonesia': 'PT Grup Mitra Indonesia Location Map',

  // === KARIR.HTML ===
  'Karir & Rekrutmen Operasional - PT Grup Mitra Indonesia (GMI)': 'Careers & Operational Recruitment - PT Grup Mitra Indonesia (GMI)',
  'Mengapa Bergabung': 'Why Join',
  'dengan kami?': 'Us?',
  'GMI membuka kesempatan bagi Anda untuk mengembangkan kemampuan dan memperoleh pengalaman kerja di berbagai bidang. Dengan persiapan yang sesuai dan dukungan selama penempatan, kami mengajak Anda membangun perjalanan profesional bersama GMI.': 'GMI opens opportunities for you to develop skills and gain experience across various fields. With proper preparation and ongoing support during placement, we invite you to build your professional journey with GMI.',
  'Lihat Lowongan Kerja': 'View Job Openings',
  'Kehidupan di GMI': 'Life at GMI',
  'Pekerjaan tidak hanya tentang menjalankan tugas, tetapi juga tentang belajar dan bekerja sama. Lihat berbagai kegiatan GMI melalui dokumentasi pelatihan, briefing, aktivitas lapangan, dan kebersamaan tim.': 'Work is not just about completing tasks, but also about learning and collaborating. Explore GMI activities through training, briefings, field operations, and team moments.',
  'POSISI TERSEDIA': 'OPEN POSITIONS',
  'Pilih Bidang & Minat Karir Anda': 'Choose Your Field & Career Interest',
  'Lamaran dibuka untuk penempatan area Jabodetabek, Jawa Barat, dan Jawa Timur.': 'Applications are open for placements in Greater Jakarta, West Java, and East Java.',
  'Lamar Posisi Ini': 'Apply for This Position',
  'Menjaga keamanan, ketertiban, serta melakukan patroli area dan pemeriksaan akses keluar-masuk di lingkungan perusahaan mitra sesuai SOP.': 'Maintain security and order, conduct area patrols, and inspect access control at partner premises per SOP.',
  'Memiliki sertifikat & KTA Gada Pratama aktif': 'Active Gada Pratama certificate & security ID card',
  'Sehat jasmani & rohani, siap bekerja sistem shift': 'Physically and mentally fit, willing to work shifts',
  'Disiplin, jujur, dan komunikatif': 'Disciplined, honest, and communicative',
  'Mengoperasikan mesin dan lini produksi pabrik, memantau kualitas output, serta mematuhi standar keselamatan kerja (K3).': 'Operate factory machines and production lines, monitor output quality, and follow K3 safety standards.',
  'Pendidikan minimal SMA/SMK sederajat': 'Minimum high school / vocational school (SMA/SMK)',
  'Teliti, cekatan, dan terbiasa dengan target produksi': 'Detail-oriented, agile, and accustomed to production targets',
  'Siap bekerja dalam sistem shift pabrik': 'Willing to work factory shifts',
  'Menangani penerimaan barang, penataan stok gudang, scanning barcode, pengemasan, serta persiapan pengiriman secara akurat.': 'Handle goods receiving, stock organization, barcode scanning, packing, and shipping preparation accurately.',
  'Memahami alur gudang / stock opname menjadi nilai tambah': 'Familiarity with warehouse flow / stock-taking is a plus',
  'Teliti, rapi, dan mampu bekerja sama dalam tim': 'Detail-oriented, organized, and a team player',
  'Menyambut tamu dan klien perusahaan, mengelola registrasi pengunjung, serta menangani korespondensi resepsionis secara profesional.': 'Welcome guests and clients, manage visitor registration, and handle reception correspondence professionally.',
  'Berpenampilan rapi, ramah, dan komunikatif': 'Neat appearance, friendly, and communicative',
  'Menguasai dasar komputer & administrasi kantor': 'Proficient in basic computer & office administration',
  'Pendidikan minimal SMA/SMK atau D3/S1': 'Minimum SMA/SMK or Diploma/Bachelor’s degree',
  'Melakukan inspeksi rutin, perawatan berkala, serta perbaikan fasilitas mekanikal, elektrikal (ME), dan unit HVAC gedung.': 'Perform routine inspections, preventive maintenance, and repairs on mechanical, electrical (ME), and HVAC building systems.',
  'Lulusan SMK Teknik Listrik / Mesin / Pendingin': 'Vocational graduate in Electrical / Mechanical / HVAC Engineering',
  'Berpengalaman perawatan kelistrikan, AC, dan utilitas gedung': 'Experienced in electrical, AC, and building utility maintenance',
  'Responsif dalam penanganan gangguan teknis': 'Responsive in resolving technical issues',
  'Menjaga kebersihan, higienitas, dan kerapian area kerja, ruang pertemuan, lobi, serta fasilitas umum di lingkungan klien.': 'Maintain cleanliness, hygiene, and tidiness of workspaces, meeting rooms, lobbies, and public areas at client sites.',
  'Rajin, teliti, dan menjaga kebersihan diri & seragam': 'Diligent, detail-oriented, and maintains personal & uniform hygiene',
  'Memahami penggunaan alat & chemical kebersihan dasar': 'Understands basic cleaning tools & chemicals',
  'Jujur, sopan, dan siap ditempatkan sesuai jadwal': 'Honest, polite, and ready for scheduled placement',
  'Belum Ada Lowongan Tersedia': 'No Open Positions Available Yet',
  'Saat ini belum ada posisi lowongan yang tersedia. Silakan periksa kembali secara berkala untuk informasi rekrutmen terbaru.': 'There are currently no open positions available. Please check back periodically for the latest recruitment updates.',
  'FORMULIR KANDIDAT OPERASIONAL • e-RECRUITMENT RESMI': 'OPERATIONAL CANDIDATE FORM • OFFICIAL e-RECRUITMENT',
  'Pengajuan Berkas Lamaran Resmi & Verifikasi Personel': 'Official Job Application & Personnel Verification',
  'Portal pendaftaran dan verifikasi berkas terintegrasi PT Grup Mitra Indonesia. Data Anda diproses secara transparan, akurat, dan terenkripsi aman oleh Tim HRD Rekrutmen tanpa dipungut biaya apapun.': 'Integrated registration and document verification portal of PT Grup Mitra Indonesia. Your data is processed transparently, accurately, and securely encrypted by our HR Recruitment Team free of charge.',
  '100% Bebas Biaya (Anti-Pungli)': '100% Free of Charge (No Fees)',
  'Kerahasiaan Data Terenkripsi': 'Encrypted Data Confidentiality',
  'Estimasi Waktu: 5 - 8 Menit': 'Estimated Time: 5 - 8 Minutes',
  'STATUS REKRUTMEN': 'RECRUITMENT STATUS',
  'Penerimaan Aktif': 'Actively Hiring',
  'Tahapan Formulir:': 'Form Stages:',
  '8 Bagian Terstruktur': '8 Structured Sections',
  'Verifikasi Dokumen:': 'Document Verification:',
  'Maks. 2x24 Jam Kerja': 'Max. 2 Business Days',
  'Kode Penerimaan:': 'Recruitment Code:',
  'Wajib diisi lengkap': 'Must be completed in full',
  'Data Diri': 'Personal Info',
  'Pendidikan': 'Education',
  'Kompetensi': 'Competencies',
  'Keluarga': 'Family',
  'Kesiapan Fisik': 'Physical Readiness',
  'Lain-lain': 'Others',
  'Dokumen': 'Documents',
  'Bagian 01': 'Section 01',
  'Bagian 02': 'Section 02',
  'Bagian 03': 'Section 03',
  'Bagian 04': 'Section 04',
  'Bagian 05': 'Section 05',
  'Bagian 06': 'Section 06',
  'Bagian 07': 'Section 07',
  'Bagian 08': 'Section 08',
  'Posisi & Identitas Data Diri': 'Position & Personal Identity',
  'Pilih jabatan, area penempatan, dan identitas kependudukan resmi sesuai KTP & KK.': 'Select position, placement area, and official identity matching your ID card (KTP) & Family Card (KK).',
  'Langkah 1 dari 8': 'Step 1 of 8',
  'Langkah 2 dari 8': 'Step 2 of 8',
  'Langkah 3 dari 8': 'Step 3 of 8',
  'Langkah 4 dari 8': 'Step 4 of 8',
  'Langkah 5 dari 8': 'Step 5 of 8',
  'Langkah 6 dari 8': 'Step 6 of 8',
  'Langkah 7 dari 8': 'Step 7 of 8',
  'Langkah 8 dari 8': 'Step 8 of 8',
  'Bagian 1 dari 8': 'Section 1 of 8',
  'Pilihan Jabatan & Lokasi Penempatan': 'Position & Placement Location',
  'Wajib Diisi': 'Required',
  'Wajib Diisi Lengkap': 'Required in Full',
  'Posisi Jabatan yang Dilamar': 'Position Applied For',
  'Pilihan Area Penempatan Kerja': 'Preferred Placement Area',
  'Pilih Area / Kota Penempatan...': 'Select Placement Area / City...',
  'Bersedia Ditempatkan di Seluruh Unit Operasional GMI': 'Willing to be placed at any GMI operational unit',
  'Identitas Personal Kependudukan (Sesuai KTP & KK)': 'Personal Identity (Per KTP & KK)',
  'Data Kependudukan': 'Civil Identity',
  'Nama Lengkap (Sesuai KTP)': 'Full Name (Per ID Card)',
  'Nama Panggilan': 'Nickname',
  'Jenis Kelamin': 'Gender',
  'Pilih Jenis Kelamin': 'Select Gender',
  'Laki-laki': 'Male',
  'Perempuan': 'Female',
  'Tempat Lahir': 'Place of Birth',
  'Tanggal Lahir': 'Date of Birth',
  'Agama': 'Religion',
  'Pilih Agama': 'Select Religion',
  'Lainnya': 'Other',
  'Kewarganegaraan': 'Nationality',
  'Nomor KTP / NIK (16 Digit)': 'National ID / NIK (16 Digits)',
  'Nomor Kartu Keluarga (KK)': 'Family Card Number (KK)',
  'Status Pernikahan': 'Marital Status',
  'Pilih Status Pernikahan': 'Select Marital Status',
  'Belum Menikah': 'Single',
  'Menikah': 'Married',
  'Cerai Hidup': 'Divorced',
  'Cerai Mati': 'Widowed',
  'Kontak Komunikasi & Alamat Domisili': 'Contact Details & Residential Address',
  'Kontak & Alamat': 'Contact & Address',
  'Email Aktif': 'Active Email',
  'Nomor Telepon / HP': 'Phone / Mobile Number',
  'Nomor WhatsApp Aktif': 'Active WhatsApp Number',
  'Provinsi Sesuai KTP': 'Province (Per ID Card)',
  'Kabupaten / Kota Sesuai KTP': 'Regency / City (Per ID Card)',
  'Kecamatan': 'District',
  'Kelurahan / Desa': 'Sub-district / Village',
  'Kode Pos': 'Postal Code',
  'Alamat Lengkap Sesuai KTP': 'Full Address (Per ID Card)',
  'Alamat Domisili Saat Ini': 'Current Residential Address',
  'Riwayat Pendidikan & Pelatihan': 'Education & Training History',
  'Pendidikan formal terakhir dan sertifikasi kursus keahlian teknis yang pernah diikuti.': 'Latest formal education and technical certifications completed.',
  'Pendidikan Formal Terakhir': 'Latest Formal Education',
  'Pendidikan Terakhir': 'Highest Education',
  'Pilih Jenjang Terakhir...': 'Select Education Level...',
  'Nama Sekolah / Universitas': 'School / University Name',
  'Jurusan / Program Studi': 'Major / Field of Study',
  'Kota Pendidikan': 'City of Institution',
  'Tahun Kelulusan': 'Graduation Year',
  'Nilai Akhir / IPK Rata-Rata': 'Final Grade / GPA',
  'Pelatihan, Kursus & Sertifikasi Keahlian (Non-Formal)': 'Training, Courses & Certifications (Non-Formal)',
  'Pengembangan Diri': 'Self Development',
  'Pelatihan, Kursus, atau Sertifikasi Lain yang Pernah Diikuti': 'Other Training, Courses, or Certifications',
  'Riwayat Pengalaman Kerja': 'Work Experience History',
  'Riwayat pekerjaan terdahulu atau pengalaman magang/PKL bagi lulusan baru.': 'Previous employment history or internship experience for fresh graduates.',
  'Pengalaman Kerja Terakhir / Saat Ini': 'Latest / Current Work Experience',
  'Riwayat Terakhir': 'Latest History',
  'Nama Perusahaan Terakhir': 'Last Company Name',
  'Jabatan / Posisi Kerja': 'Job Title / Position',
  'Lokasi / Kota Penempatan': 'Location / City',
  'Bulan & Tahun Mulai Bekerja': 'Start Month & Year',
  'Bulan & Tahun Selesai Bekerja': 'End Month & Year',
  'Gaji / Upah Terakhir (Rp)': 'Last Salary (IDR)',
  'Uraian Tanggung Jawab & Tugas Utama': 'Key Responsibilities & Main Duties',
  'Alasan Berhenti / Selesai Kontrak': 'Reason for Leaving / End of Contract',
  'Pengalaman Kerja Sebelumnya': 'Previous Work Experience',
  '(opsional)': '(optional)',
  'Opsional': 'Optional',
  'Riwayat Tambahan': 'Additional History',
  'Nama Perusahaan Sebelumnya': 'Previous Company Name',
  'Jabatan / Posisi': 'Job Title / Position',
  'Periode Bekerja': 'Employment Period',
  'Ringkasan Tugas & Alasan Berhenti': 'Summary of Duties & Reason for Leaving',
  'Kompetensi Security & Keahlian Teknis': 'Security Competencies & Technical Skills',
  'Sertifikasi kepolisian, nomor registrasi KTA Satpam, SKCK, dan lisensi mengemudi.': 'Police certifications, security ID registration, SKCK, and driving licenses.',
  'Kualifikasi Sertifikasi Satpam Polri & SKCK (Khusus Security)': 'Police Security Certification & SKCK (Security Only)',
  'Legalitas Satpam': 'Security Credentials',
  'Sertifikat Security Polri': 'Police Security Certificate',
  'Pilih Jenjang Sertifikat...': 'Select Certificate Level...',
  'Belum Memiliki (Siap Mengikuti Diklat GMI)': 'Not Yet Certified (Ready for GMI Training)',
  'Nomor Sertifikat / Ijazah Security': 'Security Certificate Number',
  'Lembaga Penyelenggara Pelatihan': 'Training Institution',
  'Total Pengalaman Security (Tahun)': 'Total Security Experience (Years)',
  'Nomor KTA Satpam Aktif': 'Active Security ID (KTA) Number',
  'Masa Berlaku KTA Satpam': 'Security ID (KTA) Expiry Date',
  'Nomor SKCK Kepolisian': 'Police Clearance (SKCK) Number',
  'Masa Berlaku SKCK': 'SKCK Expiry Date',
  'Keahlian Bela Diri': 'Martial Arts Skills',
  'Lisensi Mengemudi (SIM)': 'Driving License (SIM)',
  'Kualifikasi Berkendara': 'Driving Qualifications',
  'Kepemilikan SIM A (Mobil)': 'Car License (SIM A)',
  'Kepemilikan SIM B1 / B2 (Truk/Bus)': 'Truck/Bus License (SIM B1 / B2)',
  'Kepemilikan SIM C (Motor)': 'Motorcycle License (SIM C)',
  'Keterampilan Teknis, Komputer & Bahasa': 'Technical, Computer & Language Skills',
  'Kemampuan Khusus': 'Special Skills',
  'Penguasaan Bahasa Asing': 'Foreign Language Proficiency',
  'Kemampuan Komputer / IT': 'Computer / IT Skills',
  'Keahlian Teknis / Sertifikasi Khusus Lain': 'Other Technical Skills / Certifications',
  'Susunan Keluarga & Kontak Darurat': 'Family Details & Emergency Contact',
  'Susunan data keluarga inti serta kontak darurat yang dapat dihubungi 24 jam.': 'Immediate family information and a 24-hour emergency contact.',
  'Data Keluarga Inti (Orang Tua & Pasangan)': 'Immediate Family (Parents & Spouse)',
  'Nama Ayah Kandung': 'Father’s Full Name',
  'Pekerjaan Ayah': 'Father’s Occupation',
  'Nomor Telepon Ayah': 'Father’s Phone Number',
  'Nama Ibu Kandung': 'Mother’s Full Name',
  'Pekerjaan Ibu': 'Mother’s Occupation',
  'Nomor Telepon Ibu': 'Mother’s Phone Number',
  'Nama Pasangan (Suami / Istri)': 'Spouse’s Name',
  'Pekerjaan Pasangan': 'Spouse’s Occupation',
  'Jumlah Tanggungan Anak': 'Number of Dependent Children',
  'Kontak Keadaan Darurat (Emergency Contact)': 'Emergency Contact',
  'Orang terdekat yang dapat dihubungi oleh perusahaan saat kondisi darurat atau membutuhkan konfirmasi segera.': 'Closest contact the company can reach during an emergency or urgent verification.',
  'Nama Kontak Darurat': 'Emergency Contact Name',
  'Hubungan Kekerabatan': 'Relationship',
  'Nomor Telepon Darurat': 'Emergency Phone Number',
  'Kesiapan Fisik, Ukuran Perlengkapan & Shift': 'Physical Readiness, Uniform Sizes & Shifts',
  'Kondisi fisik antropometri, kesiapan shift kerja, dan estimasi seragam dinas.': 'Physical measurements, shift readiness, and uniform size estimates.',
  'Antropometri & Kondisi Kesehatan': 'Measurements & Health Condition',
  'Fisik & Kesehatan': 'Physical & Health',
  'Tinggi Badan (cm)': 'Height (cm)',
  'Berat Badan (kg)': 'Weight (kg)',
  'Golongan Darah': 'Blood Type',
  'Pilih Golongan Darah': 'Select Blood Type',
  'Tidak tahu': 'Unknown',
  'Kondisi Penglihatan': 'Vision Condition',
  'Pilih Kondisi Mata': 'Select Vision Condition',
  'Kacamata': 'Glasses',
  'Lensa kontak': 'Contact lenses',
  'Buta warna parsial': 'Partial color blindness',
  'Buta warna total': 'Total color blindness',
  'Tanggal Medical Check-Up (MCU) Terakhir': 'Last Medical Check-Up (MCU) Date',
  'Jenis Kendaraan yang Dikuasai': 'Types of Vehicles Operated',
  'Catatan Kondisi Kesehatan, Alergi, atau Kebutuhan Khusus': 'Health Notes, Allergies, or Special Needs',
  'Kesiapan Jadwal Kerja & Komitmen Dinas': 'Schedule Readiness & Work Commitment',
  'Kesiapan Kerja': 'Work Readiness',
  'Tanggal Siap Mulai Bekerja': 'Earliest Start Date',
  'Ekspektasi Gaji Bersih / Bulan': 'Expected Net Monthly Salary',
  'Status Hubungan Kerja yang Diminati': 'Preferred Employment Status',
  'Pilih Preferensi': 'Select Preference',
  'Kontrak (PKWT)': 'Contract (Fixed-Term)',
  'Karyawan Tetap': 'Permanent Employee',
  'Harian / Pengganti (Casual)': 'Daily / Relief (Casual)',
  'Bersedia Semua Sistem': 'Open to All Systems',
  'Bersedia Bekerja Sistem Shift (24/7) *': 'Willing to Work Shifts (24/7) *',
  'Termasuk jadwal giliran malam, akhir pekan, dan hari libur nasional sesuai roster operasional.': 'Including night shifts, weekends, and public holidays per operational roster.',
  'Bersedia Ditempatkan Sesuai Kesepakatan *': 'Willing to Be Placed as Agreed *',
  'Siap ditempatkan di unit / lokasi proyek mitra GMI sesuai kesepakatan penugasan.': 'Ready to be placed at GMI partner units/sites per assignment agreement.',
  'Estimasi Ukuran Seragam & Sepatu Dinas': 'Estimated Uniform & Duty Shoe Sizes',
  'Perlengkapan Kerja': 'Work Gear',
  'Digunakan untuk estimasi kesiapan logistik seragam dan sepatu dinas saat diterima bertugas.': 'Used to estimate uniform and duty shoe logistics upon onboarding.',
  'Ukuran Baju / Kemeja': 'Shirt Size',
  'Pilih Ukuran Baju': 'Select Shirt Size',
  'Ukuran Celana Dinas': 'Duty Pants Size',
  'Pilih Ukuran Celana': 'Select Pants Size',
  'Ukuran Sepatu PDL / Dinas': 'Duty Shoe Size',
  'Pilih Ukuran Sepatu': 'Select Shoe Size',
  'Informasi Legalitas, Referensi & Sosial': 'Legal, Reference & Social Media Info',
  'Administrasi perpajakan NPWP, BPJS, referensi kerja, dan akun media sosial.': 'Tax (NPWP), BPJS, work references, and social media accounts.',
  'Administrasi Perpajakan & Jaminan Sosial': 'Tax & Social Security Administration',
  'Legalitas & Pajak': 'Legal & Tax',
  'Nomor Pokok Wajib Pajak (NPWP)': 'Tax ID Number (NPWP)',
  'Nomor BPJS Kesehatan': 'BPJS Health Number',
  'Nomor BPJS Ketenagakerjaan': 'BPJS Employment Number',
  'Referensi Kerja / Rekomendasi Profesional': 'Work Reference / Professional Recommendation',
  'Verifikasi': 'Verification',
  'Nama Pemberi Referensi': 'Reference Name',
  'Hubungan & Instansi Referensi': 'Reference Relationship & Organization',
  'Nomor Telepon Referensi': 'Reference Phone Number',
  'Jejak Akun Media Sosial Pelamar': 'Applicant Social Media Accounts',
  'Media Sosial Lainnya / LinkedIn': 'Other Social Media / LinkedIn',
  'Sumber Informasi Lowongan & Catatan Tambahan': 'Job Source & Additional Notes',
  'Catatan': 'Notes',
  'Sumber Informasi Lowongan Pekerjaan': 'Where Did You Hear About This Job?',
  'Pilih Sumber Informasi...': 'Select Source...',
  'Catatan Tambahan, Prestasi & Pengalaman Organisasi': 'Additional Notes, Achievements & Organizational Experience',
  'Upload Berkas Dokumen & Pernyataan Resmi': 'Upload Documents & Official Declaration',
  'Unggah dokumen persyaratan format PDF/JPG maks. 5 MB dan lembar pernyataan.': 'Upload required documents in PDF/JPG format (max. 5 MB) and sign the declaration.',
  'Panduan Berkas:': 'File Guide:',
  'Berkas bertanda': 'Files marked',
  'Wajib *': 'Required *',
  '(Pas Foto, CV, e-KTP) wajib dilampirkan format PDF/JPG maks. 5 MB.': '(Photo, CV, e-KTP) must be attached in PDF/JPG format, max. 5 MB.',
  'Pas Foto Berwarna Terbaru': 'Recent Color Passport Photo',
  'Pilih file gambar (3x4 / 4x6)': 'Select image file (3x4 / 4x6)',
  'Pilih file PDF atau Word': 'Select PDF or Word file',
  'Scan e-KTP Asli': 'Original e-KTP Scan',
  'Pilih file gambar atau PDF': 'Select image or PDF file',
  'Kartu Keluarga (KK)': 'Family Card (KK)',
  'Pilih file PDF atau gambar': 'Select PDF or image file',
  'Lampiran': 'Attachment',
  'Ijazah Pendidikan Terakhir': 'Latest Education Diploma',
  'SKCK Kepolisian Aktif': 'Active Police Clearance (SKCK)',
  'Pilih file PDF atau scan foto': 'Select PDF or photo scan',
  'Khusus Satpam': 'Security Only',
  'KTA Satpam (Jika Ada)': 'Security ID / KTA (If Any)',
  'Pilih file PDF atau foto KTA': 'Select PDF or KTA photo',
  'Sertifikat Diklat / SIO / K3': 'Training / SIO / K3 Certificate',
  'Pilih file PDF atau sertifikat': 'Select PDF or certificate',
  'SIM Kendaraan': 'Driving License',
  'SIM (Surat Izin Mengemudi)': 'Driving License (SIM)',
  'Pilih file foto SIM A / B / C': 'Select SIM A / B / C photo',
  'Pernyataan Kebenaran Data *': 'Accuracy Declaration *',
  'Saya menyatakan dengan sesungguhnya bahwa seluruh data, informasi, dan dokumen yang saya sampaikan dalam formulir ini adalah benar, lengkap, dan sah. Apabila di kemudian hari ditemukan ketidakbenaran atau pemalsuan data, saya bersedia menerima sanksi pembatalan proses seleksi maupun pemutusan hubungan kerja.': 'I truthfully declare that all data, information, and documents submitted in this form are accurate, complete, and valid. Should any inaccuracy or falsification be discovered later, I accept disqualification or termination of employment.',
  'Persetujuan Pemrosesan Data & Verifikasi *': 'Data Processing & Verification Consent *',
  'Saya menyetujui pemrosesan data pribadi dan dokumen untuk keperluan proses rekrutmen, background check, verifikasi berkas, komunikasi seleksi melalui WhatsApp/Email, serta penyimpanan sesuai kebijakan retensi data PT Grup Mitra Indonesia.': 'I consent to the processing of my personal data and documents for recruitment, background checks, document verification, selection communications via WhatsApp/Email, and retention per PT Grup Mitra Indonesia’s data policy.',
  'Kembali': 'Back',
  'Lanjut': 'Next',
  'Kirim Berkas Lamaran': 'Submit Application',
  'Lamaran Berhasil Diterima': 'Application Received Successfully',
  'Terima Kasih Telah Melamar di GMI!': 'Thank You for Applying to GMI!',
  'Berkas Anda telah terdaftar dalam sistem database rekrutmen kami. Tim HR recruitment GMI akan melakukan verifikasi berkas dan menghubungi Anda melalui WhatsApp untuk jadwal seleksi wawancara.': 'Your application has been registered in our recruitment database. GMI’s HR recruitment team will review your documents and contact you via WhatsApp for interview scheduling.',
  'Nomor Registrasi Lamaran Anda:': 'Your Application Registration Number:',
  'Simpan nomor ini untuk pengecekan status lamaran.': 'Save this number to check your application status.',
  'Kirim Lamaran Lain': 'Submit Another Application',
  'Kembali ke Beranda GMI': 'Back to GMI Home',
  'Kembali ke Halaman Karir': 'Back to Careers Page',
  'Dashboard Manajemen Pelamar': 'Applicant Management Dashboard',
  'Review kandidat personel operasional, seleksi berkas, dan handoff ke Employee Draft.': 'Review operational candidates, screen documents, and hand off to Employee Draft.',
  '← Halaman Karir': '← Careers Page',
  'Kunci Sesi': 'Lock Session',
  'Total Pelamar': 'Total Applicants',
  'Kandidat terdaftar aktif': 'Active registered candidates',
  'Lamaran Baru': 'New Applications',
  'Menunggu review awal': 'Awaiting initial review',
  'Dalam Proses': 'In Progress',
  'Wawancara & Shortlist': 'Interview & Shortlist',
  'Diterima / Hired': 'Hired',
  'Masuk draft penempatan': 'Added to placement draft',
  'Semua Status Pelamar': 'All Applicant Statuses',
  'Baru (Submitted)': 'New (Submitted)',
  'Dalam Review': 'In Review',
  'Diterima (Hired)': 'Hired',
  'Kandidat': 'Candidate',
  'Posisi': 'Position',
  'Lokasi': 'Location',
  'Sertifikasi & Exp': 'Certification & Exp',
  'Tanggal Masuk': 'Submitted Date',
  'Aksi': 'Action',
  'Autentikasi Administrator HR': 'HR Administrator Authentication',
  'Autentikasi Internal Human Capital GMI': 'GMI Internal Human Capital Authentication',
  'Portal internal dilindungi otorisasi SSO korporat. Seluruh aktivitas audit terpantau oleh IT Security.': 'Internal portal protected by corporate SSO authorization. All audit activities are monitored by IT Security.',
  'Autentikasi Gagal: Kredensial tidak cocok. Silakan coba kembali.': 'Authentication Failed: Invalid credentials. Please try again.',
  'Verifikasi Kunci Keamanan Berhasil. Membuka Workspace HR...': 'Security Key Verified. Opening HR Workspace...',
  'Email Administrator HR': 'HR Administrator Email',
  'Verifikasi & Masuk Workspace': 'Verify & Enter Workspace',
  'Profil Pelamar': 'Applicant Profile',
  'Posisi:': 'Position:',
  'Lokasi Penempatan:': 'Placement Location:',
  'Pendidikan:': 'Education:',
  'Sertifikasi:': 'Certification:',
  'Pengalaman:': 'Experience:',
  'Kontak Kandidat': 'Candidate Contact',
  'Aksi Status Seleksi:': 'Selection Status Actions:',
  'Terima (Hired)': 'Accept (Hired)',
  'Tolak': 'Reject',
  'Tim representatif GMI akan merespons dalam 1x24 jam kerja.': 'GMI’s representative team will respond within 1 business day.',
  'Otorisasi Akses Internal': 'Internal Access Authorization',
  'Cari nama, no. registrasi, posisi...': 'Search name, registration no., position...',

  // === DYNAMIC JS (serviceDetails in main.js) ===
  'Solusi Tenaga Kerja Terintegrasi': 'Integrated Workforce Solutions',
  'Kami menyediakan tenaga kerja terlatih yang disesuaikan dengan kebutuhan, standar kerja, dan lingkungan operasional perusahaan. GMI membantu perusahaan memenuhi kebutuhan tenaga kerja melalui proses rekrutmen, seleksi, pelatihan, penempatan, dan pengelolaan yang terstruktur.': 'We provide trained personnel tailored to your company’s needs, work standards, and operational environment through structured recruitment, selection, training, placement, and management.',
  'Proses rekrutmen dan asesmen kompetensi yang ketat': 'Rigorous recruitment and competency assessment process',
  'Pelatihan berstandar industri dan sertifikasi keahlian': 'Industry-standard training and skill certification',
  'Manajemen payroll, BPJS Ketenagakerjaan & Kesehatan terpadu': 'Integrated payroll, BPJS Employment & Health management',
  'Pengawasan operasional berkala dan Key Performance Indicator (KPI)': 'Periodic operational supervision and Key Performance Indicators (KPI)',
  'Mitigasi risiko ketenagakerjaan secara patuh hukum (compliance)': 'Legally compliant labor risk mitigation',
  'Keamanan Komprehensif Berstandar Polri': 'Polri-Standard Comprehensive Security',
  'Layanan pengamanan fisik dan teknologi terintegrasi untuk melindungi aset properti, personel, dan aktivitas operasional perusahaan. Personel GMI dibekali pelatihan Gada Pratama, Gada Madya, hingga Gada Utama dengan supervisi kepolisian.': 'Integrated physical and technology-backed security services protecting property assets, personnel, and corporate operations. GMI personnel complete Gada Pratama, Madya, and Utama training under police supervision.',
  'Personel tersertifikasi resmi Mabes Polri (Gada Pratama/Madya)': 'Officially certified personnel by Indonesian National Police HQ (Gada Pratama/Madya)',
  'Integrasi sistem pengamanan modern (CCTV, Access Control, Patrol Guard Tour)': 'Modern security system integration (CCTV, Access Control, Patrol Guard Tour)',
  'Security Risk Assessment dan audit celah kerentanan berkala': 'Security Risk Assessment and periodic vulnerability audits',
  'K-9 Unit (anjing pelacak) untuk area khusus dan event VIP': 'K-9 Unit (detection dogs) for specialized areas and VIP events',
  'Protokol tanggap darurat 24/7 dan koordinasi aparat penegak hukum': '24/7 emergency response protocols and law enforcement coordination',
  'Intelijen & Audit Investigasi Bisnis': 'Business Intelligence & Investigative Audit',
  'Investigasi independen dan profesional untuk mengungkap fakta, memperoleh informasi yang akurat, objektif, dan relevan demi memitigasi kerugian serta mendukung pengambilan keputusan strategis manajemen perusahaan.': 'Independent, professional investigations to uncover facts and deliver accurate, objective, and relevant information to mitigate losses and support strategic management decisions.',
  'Investigasi fraud internal, penggelapan aset, dan manipulasi data': 'Internal fraud, asset misappropriation, and data manipulation investigations',
  'Background check mendalam calon eksekutif & mitra bisnis strategis': 'In-depth background checks for executive candidates & strategic partners',
  'Pelacakan aset (Asset Tracing & Recovery support)': 'Asset tracing & recovery support',
  'Forensik dokumen dan analisis integritas rantai pasok (Supply Chain)': 'Document forensics and supply chain integrity analysis',
  'Laporan komprehensif berlandaskan bukti yuridis yang dapat dipertanggungjawabkan': 'Comprehensive reports grounded in accountable evidentiary standards',
  'Dukungan Teknis & Administratif Hukum': 'Technical & Legal Administrative Support',
  'Jasa dukungan litigasi untuk mendukung tim legal perusahaan dalam pengumpulan bukti faktual, dokumentasi berkas perkara, riset lapangan, serta koordinasi administratif guna memperkuat posisi hukum perusahaan.': 'Litigation support assisting corporate legal teams with factual evidence gathering, case file documentation, field research, and administrative coordination to strengthen legal positions.',
  'Penyusunan berkas bukti dan kronologis fakta lapangan secara sistematis': 'Systematic compilation of evidence files and field chronologies',
  'Wawancara saksi dan verifikasi kesaksian independen': 'Witness interviews and independent testimony verification',
  'Dukungan koordinasi dengan instansi penegak hukum dan instansi terkait': 'Coordination support with law enforcement and relevant agencies',
  'Monitoring jalannya proses persidangan dan eksekusi putusan': 'Monitoring court proceedings and enforcement of rulings',
  'Menjaga kerahasiaan tinggi (Strict Non-Disclosure Agreement)': 'Strict confidentiality (Strict Non-Disclosure Agreement)',
};

// Dynamic pattern rules for strings like "Bagian 2 dari 8", "Langkah 3 dari 8"
const PATTERN_RULES = [
  [/^Bagian\s+(\d+)\s+dari\s+(\d+)$/i, 'Section $1 of $2'],
  [/^Langkah\s+(\d+)\s+dari\s+(\d+)$/i, 'Step $1 of $2'],
  [/^Bagian\s+(\d+)$/i, 'Section $1'],
  [/^(\d+)\s+Lowongan\s+Tersedia$/i, '$1 Open Positions'],
];

export function getCurrentLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (SUPPORTED_LANGS.includes(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return 'id';
}

export function t(text) {
  if (getCurrentLang() !== 'en' || text == null) return text;
  const key = normalizeKey(text);
  if (!key) return text;
  if (EN_DICT[key]) return EN_DICT[key];
  for (const [regex, replacement] of PATTERN_RULES) {
    if (regex.test(key)) return key.replace(regex, replacement);
  }
  return text;
}

function shouldSkipElement(el) {
  if (!el) return true;
  if (el.closest('[data-no-i18n]')) return true;
  const tag = el.tagName;
  if (!tag) return false;
  return tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'SVG' || tag === 'PATH' || tag === 'CODE' || tag === 'PRE';
}

function translateTextNode(node, lang) {
  const parent = node.parentElement;
  if (!parent || shouldSkipElement(parent)) return;

  if (!originalTextNodes.has(node)) {
    const raw = node.nodeValue;
    if (!raw || !raw.trim()) return;
    originalTextNodes.set(node, raw);
  }

  const orig = originalTextNodes.get(node);
  if (lang === 'id') {
    if (node.nodeValue !== orig) node.nodeValue = orig;
    return;
  }

  const key = normalizeKey(orig);
  let translated = EN_DICT[key];
  if (!translated) {
    for (const [regex, replacement] of PATTERN_RULES) {
      if (regex.test(key)) {
        translated = key.replace(regex, replacement);
        break;
      }
    }
  }
  if (translated) {
    const leading = orig.match(/^\s*/)?.[0] || '';
    const trailing = orig.match(/\s*$/)?.[0] || '';
    const next = leading + translated + trailing;
    if (node.nodeValue !== next) node.nodeValue = next;
  }
}

function translateElementAttrs(el, lang) {
  if (shouldSkipElement(el)) return;
  let saved = originalAttrs.get(el);
  if (!saved) {
    saved = {};
    for (const attr of TRANSLATABLE_ATTRS) {
      if (el.hasAttribute(attr)) {
        saved[attr] = el.getAttribute(attr);
      }
    }
    if (Object.keys(saved).length === 0) return;
    originalAttrs.set(el, saved);
  }

  for (const [attr, origVal] of Object.entries(saved)) {
    if (lang === 'id') {
      if (el.getAttribute(attr) !== origVal) el.setAttribute(attr, origVal);
    } else {
      const key = normalizeKey(origVal);
      const translated = EN_DICT[key];
      if (translated && el.getAttribute(attr) !== translated) {
        el.setAttribute(attr, translated);
      }
    }
  }
}

function applyToSubtree(root, lang) {
  if (!root) return;
  if (root.nodeType === Node.TEXT_NODE) {
    translateTextNode(root, lang);
    return;
  }
  if (root.nodeType !== Node.ELEMENT_NODE && root.nodeType !== Node.DOCUMENT_NODE) return;

  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    translateTextNode(node, lang);
  }

  if (root.querySelectorAll) {
    if (root.nodeType === Node.ELEMENT_NODE) {
      translateElementAttrs(root, lang);
    }
    root.querySelectorAll('[placeholder], [aria-label], [title]').forEach(el => {
      translateElementAttrs(el, lang);
    });
  }
}

function updateToggleUI(lang) {
  document.querySelectorAll('[data-lang-toggle] [data-lang-btn]').forEach(btn => {
    const btnLang = btn.getAttribute('data-lang-btn');
    const isActive = btnLang === lang;
    btn.setAttribute('aria-pressed', String(isActive));
    if (isActive) {
      btn.classList.add('bg-[#061e43]', 'text-white', 'shadow-sm');
      btn.classList.remove('text-slate-600', 'hover:text-[#061e43]');
    } else {
      btn.classList.remove('bg-[#061e43]', 'text-white', 'shadow-sm');
      btn.classList.add('text-slate-600', 'hover:text-[#061e43]');
    }
  });
}

export function applyLanguage(lang) {
  const safeLang = SUPPORTED_LANGS.includes(lang) ? lang : 'id';
  isApplying = true;

  try {
    document.documentElement.lang = safeLang;

    if (originalTitle === null) originalTitle = document.title;
    const metaDescEl = document.querySelector('meta[name="description"]');
    if (originalMetaDesc === null && metaDescEl) {
      originalMetaDesc = metaDescEl.getAttribute('content') || '';
    }

    if (safeLang === 'en') {
      const titleKey = normalizeKey(originalTitle);
      if (EN_DICT[titleKey]) document.title = EN_DICT[titleKey];
      if (metaDescEl && originalMetaDesc) {
        const descKey = normalizeKey(originalMetaDesc);
        if (EN_DICT[descKey]) metaDescEl.setAttribute('content', EN_DICT[descKey]);
      }
    } else {
      document.title = originalTitle;
      if (metaDescEl && originalMetaDesc !== null) {
        metaDescEl.setAttribute('content', originalMetaDesc);
      }
    }

    applyToSubtree(document.body, safeLang);
    updateToggleUI(safeLang);
  } finally {
    isApplying = false;
  }
}

export function setLanguage(lang) {
  const safeLang = SUPPORTED_LANGS.includes(lang) ? lang : 'id';
  try {
    localStorage.setItem(STORAGE_KEY, safeLang);
  } catch {
    // ignore storage errors
  }
  applyLanguage(safeLang);
  window.dispatchEvent(new CustomEvent('gmi:langchange', { detail: { lang: safeLang } }));
}

function bindToggleHandlers() {
  document.querySelectorAll('[data-lang-toggle] [data-lang-btn]').forEach(btn => {
    if (btn.dataset.langBound === '1') return;
    btn.dataset.langBound = '1';
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-lang-btn');
      if (next && next !== getCurrentLang()) {
        setLanguage(next);
      }
    });
  });
}

function startObserver() {
  if (observer || !document.body) return;
  observer = new MutationObserver(mutations => {
    if (isApplying || getCurrentLang() !== 'en') return;
    isApplying = true;
    try {
      for (const m of mutations) {
        if (m.type === 'childList') {
          m.addedNodes.forEach(node => applyToSubtree(node, 'en'));
        } else if (m.type === 'characterData') {
          translateTextNode(m.target, 'en');
        }
      }
    } finally {
      isApplying = false;
    }
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true,
  });
}

export function initI18n() {
  bindToggleHandlers();
  const current = getCurrentLang();
  applyLanguage(current);
  startObserver();
}

// Expose globally for other scripts
window.GMI_I18N = {
  getCurrentLang,
  setLanguage,
  applyLanguage,
  t,
};
