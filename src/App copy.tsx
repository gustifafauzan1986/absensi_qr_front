import React, { useState, useEffect, useMemo, useRef } from 'react';
import { initializeApp } from 'firebase/app';
import { 
  getAuth, 
  signInAnonymously,
  onAuthStateChanged
} from 'firebase/auth';
import { 
  getFirestore, 
  collection, 
  doc, 
  setDoc, 
  deleteDoc,
  onSnapshot, 
  query, 
  writeBatch,
  serverTimestamp
} from 'firebase/firestore';
import { 
  Clock, 
  RefreshCw, 
  Search,
  LayoutDashboard,
  CheckCircle,
  XCircle,
  QrCode,
  Scan,
  Camera,
  Monitor,
  Activity,
  Tv,
  User, // Ikon User dari Lucide
  LogOut,
  UserPlus,
  Trash2,
  Briefcase,
  GraduationCap,
  X,
  Cctv,
  AlertTriangle,
  ChevronRight,
  ShieldCheck
} from 'lucide-react';

// --- Konfigurasi Firebase ---
// Menggunakan konfigurasi asli Anda
const firebaseConfig = {
  apiKey: "AIzaSyA5H00a8J59UBa2HCuwLvPrYjnMQl1cku0",
  authDomain: "absensi-353fa.firebaseapp.com",
  projectId: "absensi-353fa",
  storageBucket: "absensi-353fa.firebasestorage.app",
  messagingSenderId: "350718705284",
  appId: "1:350718705284:web:17381d4ee600cdafe18cd1",
  measurementId: "G-QDFFC6N4LT"
};

// --- Inisialisasi Firebase ---
let app: any = null;
let auth: any = null;
let db: any = null;
let globalInitError: string | null = null;

try {
  // Cek sederhana untuk memastikan config valid
  if (firebaseConfig.apiKey) {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);
  }
} catch (e: any) {
  console.error("Firebase Init Error:", e);
  globalInitError = e.message;
}

const appId = 'absensi-sekolah-clean';

// --- Types ---
interface UserData {
  id: string;
  name: string;
  nisn?: string;
  nip?: string;
  role?: string;
  status?: string;
  time_in?: string | null;
  method?: string;
  [key: string]: any;
}

interface FormData {
  name: string;
  id_number: string;
  role: string;
}

export default function App() {
  // Menggunakan 'any' untuk user auth agar menghindari konflik tipe
  const [user, setUser] = useState<any>(null);
  const [students, setStudents] = useState<UserData[]>([]);
  const [staff, setStaff] = useState<UserData[]>([]); 
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null); 
  const [viewMode, setViewMode] = useState<string>('admin');
  const [currentTime, setCurrentTime] = useState<Date>(new Date());

  // Admin State
  const [adminTab, setAdminTab] = useState<string>('students');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [formData, setFormData] = useState<FormData>({ name: '', id_number: '', role: 'siswa' });

  // Kiosk State
  const [kioskMode, setKioskMode] = useState<string>('qr');
  const [scanStatus, setScanStatus] = useState<string>('idle');
  const [scanInput, setScanInput] = useState<string>('');
  const [scannedStudent, setScannedStudent] = useState<UserData | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // CCTV State
  const rtspUrl = "rtsp://admin:640078Talu*@192.168.18.43/V_ENC_001";
  const [isCctvActive, setIsCctvActive] = useState<boolean>(false);
  const [detectedFace, setDetectedFace] = useState<UserData | null>(null); 

  // Portal State
  const [portalStudentId, setPortalStudentId] = useState<string | null>(null);

  // --- Effects ---
  useEffect(() => {
    if (globalInitError) {
      setErrorMsg(`Gagal Inisialisasi Firebase: ${globalInitError}`);
      setLoading(false);
      return;
    }
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!auth) return;
    const initAuth = async () => {
      try { await signInAnonymously(auth); } 
      catch (err: any) { console.error("Auth Error", err); setLoading(false); }
    };
    initAuth();
    return onAuthStateChanged(auth, (u) => { setUser(u); if (!u) setLoading(false); });
  }, []);

  useEffect(() => {
    if (!user || !db) return;
    try {
      const qStudents = query(collection(db, 'artifacts', appId, 'public', 'data', 'attendance_students'));
      const unsubStudents = onSnapshot(qStudents, (snap) => {
        const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as UserData));
        if (data.length === 0) seedInitialData(); 
        else setStudents(data);
        setLoading(false);
      }, (error) => {
        console.error("Firestore Error:", error);
        setLoading(false);
      });

      const qStaff = query(collection(db, 'artifacts', appId, 'public', 'data', 'school_staff'));
      const unsubStaff = onSnapshot(qStaff, (snap) => {
        const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() } as UserData));
        setStaff(data);
      });
      return () => { unsubStudents(); unsubStaff(); };
    } catch (err) { setLoading(false); }
  }, [user]);

  // CCTV Simulation
  useEffect(() => {
    let cctvInterval: any;
    if (viewMode === 'user' && kioskMode === 'cctv' && isCctvActive && students.length > 0) {
      cctvInterval = setInterval(() => {
        const pendingStudents = students.filter(s => s.status !== 'present');
        if (pendingStudents.length > 0 && Math.random() > 0.7) {
          const randomStudent = pendingStudents[Math.floor(Math.random() * pendingStudents.length)];
          setDetectedFace(randomStudent);
          handleAutoAttendance(randomStudent);
          setTimeout(() => setDetectedFace(null), 2000);
        }
      }, 3000);
    }
    return () => clearInterval(cctvInterval);
  }, [viewMode, kioskMode, isCctvActive, students]);

  const handleAutoAttendance = async (student: UserData) => {
    if (!db) return;
    try {
      const ref = doc(db, 'artifacts', appId, 'public', 'data', 'attendance_students', student.id);
      await setDoc(ref, {
        status: 'present',
        time_in: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
        updated_at: serverTimestamp(),
        method: 'face_scan'
      }, { merge: true });
    } catch (e) { console.error(e); }
  };

  const seedInitialData = async () => { /* Dummy Data Seed Logic */ };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !db) return;
    try {
      const isStudent = formData.role === 'siswa';
      const collectionName = isStudent ? 'attendance_students' : 'school_staff';
      const newDocRef = doc(collection(db, 'artifacts', appId, 'public', 'data', collectionName));
      const payload: any = {
        id: newDocRef.id,
        name: formData.name,
        created_at: serverTimestamp(),
      };
      if (isStudent) {
        payload.nisn = formData.id_number;
        payload.status = 'pending';
        payload.role = 'siswa';
      } else {
        payload.nip = formData.id_number;
        payload.role = formData.role;
      }
      await setDoc(newDocRef, payload);
      setIsModalOpen(false);
      setFormData({ name: '', id_number: '', role: 'siswa' });
      alert(`Berhasil menambahkan user!`);
    } catch (err: any) { alert("Gagal: " + err.message); }
  };

  const handleDeleteUser = async (id: string, isStudent: boolean) => {
    if(!window.confirm("Hapus user ini?") || !db) return;
    const collectionName = isStudent ? 'attendance_students' : 'school_staff';
    await deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', collectionName, id));
  };

  const handleScanSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scanInput.trim()) return;
    setScanStatus('scanning');
    setTimeout(async () => {
      const targetStudent = students.find(s => s.nisn === scanInput);
      if (!targetStudent) { setScanStatus('error'); setScannedStudent(null); return; }
      if (targetStudent.status === 'present') { setScanStatus('already'); setScannedStudent(targetStudent); return; }
      if (!db) return;
      try {
        const ref = doc(db, 'artifacts', appId, 'public', 'data', 'attendance_students', targetStudent.id);
        await setDoc(ref, {
          status: 'present',
          time_in: currentTime.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
          updated_at: serverTimestamp(),
          method: 'qr_scan'
        }, { merge: true });
        setScannedStudent(targetStudent); setScanStatus('success'); setScanInput('');
      } catch (e) { setScanStatus('error'); }
    }, 500);
  };

  const handleManualReset = async (id: string) => {
    if (!db) return;
    const ref = doc(db, 'artifacts', appId, 'public', 'data', 'attendance_students', id);
    await setDoc(ref, { status: 'pending', time_in: null }, { merge: true });
  }

  const filteredList = useMemo(() => {
    const source = adminTab === 'students' ? students : staff;
    if (!searchTerm) return source;
    const lower = searchTerm.toLowerCase();
    return source.filter(item => 
      item.name.toLowerCase().includes(lower) || 
      (item.nisn && item.nisn.includes(lower)) || 
      (item.nip && item.nip.includes(lower))
    );
  }, [students, staff, searchTerm, adminTab]);

  const formatTime = (d: Date) => d.toLocaleTimeString('id-ID', {hour:'2-digit', minute:'2-digit'});

  // --- RENDER ---
  if (errorMsg) return (
    <div className="min-h-screen flex flex-col items-center justify-center p-8 bg-slate-50 text-center">
      <div className="bg-red-100 p-6 rounded-full mb-6 text-red-600 animate-pulse shadow-lg">
        <AlertTriangle className="w-16 h-16" />
      </div>
      <h2 className="text-3xl font-bold text-slate-800 mb-3">Error Sistem</h2>
      <p className="text-slate-600 max-w-md mb-8 leading-relaxed">
        {errorMsg}
      </p>
    </div>
  );

  if (loading) return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50">
      <div className="relative">
        <div className="w-16 h-16 border-4 border-slate-200 border-t-indigo-600 rounded-full animate-spin"></div>
        <div className="absolute inset-0 flex items-center justify-center font-bold text-indigo-600 text-xs">APP</div>
      </div>
      <p className="mt-4 text-slate-500 font-medium animate-pulse">Memuat Sistem...</p>
    </div>
  );

  return (
    <div className={`min-h-screen font-sans transition-colors duration-500 ${viewMode === 'monitor' ? 'bg-slate-950 text-white' : 'bg-slate-50 text-slate-800'}`}>
      
      {/* --- MODERN HEADER --- */}
      <div className={`sticky top-0 z-50 backdrop-blur-md border-b transition-all duration-300 ${viewMode === 'monitor' ? 'bg-slate-900/80 border-slate-800' : 'bg-white/80 border-slate-200'}`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-gradient-to-br from-indigo-600 to-violet-600 rounded-xl flex items-center justify-center text-white shadow-lg shadow-indigo-200">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <h1 className={`font-bold text-xl leading-none ${viewMode === 'monitor' ? 'text-white' : 'text-slate-800'}`}>Absensi<span className="text-indigo-500">Pintar</span></h1>
              <p className={`text-[10px] tracking-wider uppercase font-semibold mt-1 ${viewMode === 'monitor' ? 'text-slate-400' : 'text-slate-500'}`}>SMK Teknologi</p>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 p-1.5 rounded-full bg-slate-100/50 border border-slate-200 backdrop-blur-sm">
            {[
              { id: 'admin', icon: LayoutDashboard, label: 'Admin' },
              { id: 'user', icon: Scan, label: 'Kiosk' },
              { id: 'student_portal', icon: User, label: 'Siswa' },
              { id: 'monitor', icon: Tv, label: 'Monitor' }
            ].map((menu) => (
              <button 
                key={menu.id} 
                onClick={() => setViewMode(menu.id)}
                className={`flex items-center gap-2 px-4 py-2 rounded-full text-xs font-bold transition-all duration-300 ${viewMode === menu.id 
                  ? 'bg-white text-indigo-600 shadow-md transform scale-105' 
                  : 'text-slate-500 hover:text-slate-700 hover:bg-white/50'}`}
              >
                <menu.icon className="w-3.5 h-3.5" />
                {menu.label}
              </button>
            ))}
          </div>

          <div className={`flex items-center gap-3 px-4 py-2 rounded-xl border ${viewMode === 'monitor' ? 'bg-slate-800 border-slate-700 text-indigo-300' : 'bg-white border-slate-200 text-indigo-600'} shadow-sm`}>
            <Clock className="w-4 h-4 animate-pulse" />
            <span className="font-mono font-bold text-sm">{formatTime(currentTime)}</span>
          </div>
        </div>
      </div>

      {/* --- CONTENT AREA --- */}
      <main className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">
        
        {/* === VIEW: ADMIN === */}
        {viewMode === 'admin' && (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500 space-y-8">
            
            {/* Stats Cards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-gradient-to-br from-indigo-500 to-violet-600 rounded-2xl p-6 text-white shadow-xl shadow-indigo-200 relative overflow-hidden group">
                <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full -mr-16 -mt-16 transition-transform group-hover:scale-150"></div>
                <div className="relative z-10">
                  <p className="text-indigo-100 text-sm font-medium mb-1">Total Siswa</p>
                  <h3 className="text-4xl font-bold">{students.length}</h3>
                  <div className="mt-4 flex items-center text-xs bg-white/20 w-fit px-2 py-1 rounded-lg backdrop-blur-sm">
                    <GraduationCap className="w-3 h-3 mr-1" /> Data Aktif
                  </div>
                </div>
              </div>
              <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-lg relative overflow-hidden group hover:border-indigo-100 transition-colors">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <p className="text-slate-500 text-sm font-medium">Hadir Hari Ini</p>
                    <h3 className="text-3xl font-bold text-slate-800 mt-1">{students.filter(s => s.status === 'present').length}</h3>
                  </div>
                  <div className="p-3 bg-emerald-100 text-emerald-600 rounded-xl group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                    <CheckCircle className="w-6 h-6" />
                  </div>
                </div>
                <div className="w-full bg-slate-100 h-1.5 rounded-full overflow-hidden">
                  <div 
                    className="bg-emerald-500 h-full rounded-full" 
                    style={{ width: `${(students.length > 0 ? (students.filter(s => s.status === 'present').length / students.length) * 100 : 0)}%` }}
                  ></div>
                </div>
              </div>
              <div className="bg-white rounded-2xl p-6 border border-slate-100 shadow-lg relative overflow-hidden group hover:border-indigo-100 transition-colors">
                <div className="flex justify-between items-start mb-4">
                  <div>
                    <p className="text-slate-500 text-sm font-medium">Total Pegawai</p>
                    <h3 className="text-3xl font-bold text-slate-800 mt-1">{staff.length}</h3>
                  </div>
                  <div className="p-3 bg-blue-100 text-blue-600 rounded-xl group-hover:bg-blue-600 group-hover:text-white transition-colors">
                    <Briefcase className="w-6 h-6" />
                  </div>
                </div>
                <button onClick={() => setAdminTab('staff')} className="text-xs text-blue-600 font-bold hover:underline flex items-center">
                  Lihat Detail <ChevronRight className="w-3 h-3 ml-1" />
                </button>
              </div>
            </div>

            {/* Data Management */}
            <div className="bg-white rounded-3xl shadow-xl border border-slate-100 overflow-hidden">
              <div className="p-6 border-b border-slate-100 flex flex-col md:flex-row justify-between items-center gap-4 bg-slate-50/50">
                <div className="flex bg-slate-200/50 p-1 rounded-xl">
                  <button 
                    onClick={() => setAdminTab('students')}
                    className={`px-6 py-2 rounded-lg text-sm font-bold transition-all ${adminTab === 'students' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    Siswa
                  </button>
                  <button 
                    onClick={() => setAdminTab('staff')}
                    className={`px-6 py-2 rounded-lg text-sm font-bold transition-all ${adminTab === 'staff' ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}
                  >
                    Pegawai
                  </button>
                </div>

                <div className="flex gap-3 w-full md:w-auto">
                  <div className="relative flex-1 md:w-64">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input 
                      type="text" 
                      placeholder="Cari data..." 
                      className="w-full pl-10 pr-4 py-2.5 bg-white border border-slate-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all"
                      value={searchTerm}
                      onChange={e => setSearchTerm(e.target.value)}
                    />
                  </div>
                  <button 
                    onClick={() => setIsModalOpen(true)}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl text-sm font-bold shadow-lg shadow-indigo-200 transition-transform active:scale-95 flex items-center gap-2 whitespace-nowrap"
                  >
                    <UserPlus className="w-4 h-4" /> <span className="hidden sm:inline">Baru</span>
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-100">
                    <tr>
                      <th className="px-6 py-4">Nama Lengkap</th>
                      <th className="px-6 py-4">{adminTab === 'students' ? 'NISN / ID' : 'NIP / ID'}</th>
                      <th className="px-6 py-4">Peran</th>
                      {adminTab === 'students' && <th className="px-6 py-4">Status Kehadiran</th>}
                      <th className="px-6 py-4 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredList.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/80 transition-colors group">
                        <td className="px-6 py-4 font-bold text-slate-800">{item.name}</td>
                        <td className="px-6 py-4 font-mono text-slate-500 bg-slate-50 rounded w-fit px-2 py-1 mx-6">{item.role === 'siswa' ? item.nisn : item.nip}</td>
                        <td className="px-6 py-4">
                          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                            item.role === 'admin' ? 'bg-purple-50 text-purple-700 border-purple-100' :
                            item.role === 'guru' ? 'bg-blue-50 text-blue-700 border-blue-100' :
                            'bg-emerald-50 text-emerald-700 border-emerald-100'
                          }`}>
                            {item.role || 'Siswa'}
                          </span>
                        </td>
                        {adminTab === 'students' && (
                          <td className="px-6 py-4">
                            {item.status === 'present' ? (
                              <div className="flex items-center gap-2 text-emerald-600 bg-emerald-50 w-fit px-3 py-1 rounded-full border border-emerald-100">
                                <CheckCircle className="w-3.5 h-3.5" />
                                <span className="font-bold text-xs">{item.time_in}</span>
                                {item.method === 'face_scan' && <Cctv className="w-3 h-3 ml-1" />}
                              </div>
                            ) : (
                              <span className="text-slate-400 italic text-xs">Belum hadir</span>
                            )}
                          </td>
                        )}
                        <td className="px-6 py-4 text-right">
                          <div className="flex justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                            {adminTab === 'students' && (
                              <button onClick={() => handleManualReset(item.id)} className="p-2 bg-white border border-slate-200 rounded-lg text-slate-500 hover:text-blue-600 hover:border-blue-200 shadow-sm transition">
                                <RefreshCw className="w-4 h-4" />
                              </button>
                            )}
                            <button onClick={() => handleDeleteUser(item.id, adminTab === 'students')} className="p-2 bg-white border border-slate-200 rounded-lg text-slate-500 hover:text-red-600 hover:border-red-200 shadow-sm transition">
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredList.length === 0 && (
                      <tr><td colSpan={5} className="px-6 py-12 text-center text-slate-400">Data tidak ditemukan.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* === VIEW: KIOSK === */}
        {viewMode === 'user' && (
          <div className="flex flex-col items-center justify-center min-h-[80vh] animate-in zoom-in-95 duration-500">
            <div className="w-full max-w-md">
              <div className="flex bg-white p-1.5 rounded-2xl shadow-sm border border-slate-200 mb-6">
                {['qr', 'cctv'].map(mode => (
                  <button 
                    key={mode}
                    onClick={() => { setKioskMode(mode); setIsCctvActive(false); }}
                    className={`flex-1 py-3 text-sm font-bold rounded-xl flex items-center justify-center gap-2 transition-all ${kioskMode === mode ? 'bg-indigo-600 text-white shadow-lg shadow-indigo-200' : 'text-slate-500 hover:bg-slate-50'}`}
                  >
                    {mode === 'qr' ? <QrCode className="w-4 h-4" /> : <Cctv className="w-4 h-4" />}
                    {mode === 'qr' ? 'Scan QR' : 'Face ID'}
                  </button>
                ))}
              </div>

              <div className="bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-100 relative">
                {/* Decorative Elements */}
                <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500"></div>
                
                <div className="p-8 text-center">
                  <h2 className="text-2xl font-bold text-slate-800 mb-1">
                    {kioskMode === 'qr' ? 'Silakan Scan QR' : 'Deteksi Wajah'}
                  </h2>
                  <p className="text-slate-500 text-sm mb-6">
                    {kioskMode === 'qr' ? 'Arahkan kartu pelajar ke kamera' : 'Berdiri tegak di depan kamera'}
                  </p>

                  <div className="relative bg-slate-900 rounded-2xl aspect-square flex items-center justify-center overflow-hidden mb-6 shadow-inner border-4 border-slate-100 group">
                    {/* Scanner UI */}
                    {kioskMode === 'qr' ? (
                      <>
                        {/* Menggunakan animasi scan yang ada di App.css */}
                        <div className="absolute inset-x-0 h-1 bg-indigo-500 shadow-[0_0_15px_rgba(99,102,241,0.6)] animate-[scan_2s_infinite]"></div>
                        {scanStatus === 'success' ? (
                          <div className="bg-emerald-500/20 w-full h-full flex flex-col items-center justify-center animate-in zoom-in">
                            <CheckCircle className="w-20 h-20 text-emerald-500 drop-shadow-lg" />
                            <p className="text-emerald-400 font-bold mt-2">SUKSES</p>
                          </div>
                        ) : scanStatus === 'error' ? (
                          <div className="bg-red-500/20 w-full h-full flex items-center justify-center animate-in zoom-in">
                            <XCircle className="w-20 h-20 text-red-500 drop-shadow-lg" />
                          </div>
                        ) : (
                          <Camera className="w-16 h-16 text-slate-700 opacity-50" />
                        )}
                        {/* Frame Corners */}
                        <div className="absolute top-4 left-4 w-8 h-8 border-t-4 border-l-4 border-white/50 rounded-tl-lg"></div>
                        <div className="absolute top-4 right-4 w-8 h-8 border-t-4 border-r-4 border-white/50 rounded-tr-lg"></div>
                        <div className="absolute bottom-4 left-4 w-8 h-8 border-b-4 border-l-4 border-white/50 rounded-bl-lg"></div>
                        <div className="absolute bottom-4 right-4 w-8 h-8 border-b-4 border-r-4 border-white/50 rounded-br-lg"></div>
                      </>
                    ) : (
                      <div className="w-full h-full relative">
                        {isCctvActive ? (
                          <>
                            <div className="absolute inset-0 bg-[url('https://media.istockphoto.com/id/1322205588/photo/cctv-security-camera-monitor-in-office-building.jpg?s=612x612&w=0&k=20&c=Xp6lQhXlXXyYyXyYyXyYyXyYyXyYyXyYyXyYyXyYyXy=')] bg-cover opacity-60"></div>
                            {detectedFace && (
                              <div className="absolute inset-0 flex items-center justify-center">
                                <div className="border-2 border-green-400 w-40 h-40 rounded-lg relative shadow-[0_0_20px_rgba(74,222,128,0.5)]">
                                  <div className="absolute -bottom-8 left-1/2 -translate-x-1/2 bg-green-500 text-white text-xs font-bold px-3 py-1 rounded-full shadow-lg">
                                    {detectedFace.name}
                                  </div>
                                </div>
                              </div>
                            )}
                            <div className="absolute top-3 left-3 flex items-center gap-1.5">
                              <span className="w-2 h-2 bg-red-500 rounded-full animate-ping"></span>
                              <span className="text-[10px] text-red-400 font-mono font-bold">REC</span>
                            </div>
                          </>
                        ) : (
                          <div className="flex flex-col items-center justify-center h-full text-slate-500">
                            <Cctv className="w-12 h-12 mb-2 opacity-20" />
                            <p className="text-xs">Kamera Offline</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {kioskMode === 'qr' ? (
                    <form onSubmit={handleScanSubmit} className="relative">
                      <input 
                        ref={inputRef}
                        type="text" 
                        value={scanInput}
                        onChange={e => { setScanInput(e.target.value); setScanStatus('idle'); }}
                        className="w-full p-4 pl-12 bg-slate-50 border border-slate-200 rounded-xl text-center font-mono text-lg tracking-widest focus:outline-none focus:ring-2 focus:ring-indigo-500 transition-all placeholder:text-slate-400 placeholder:text-sm placeholder:font-sans"
                        placeholder="Ketikan NISN..."
                        autoFocus
                      />
                      <QrCode className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400" />
                    </form>
                  ) : (
                    <button 
                      onClick={() => setIsCctvActive(!isCctvActive)}
                      className={`w-full py-4 rounded-xl font-bold transition-all shadow-lg active:scale-95 ${isCctvActive ? 'bg-red-50 text-red-600 hover:bg-red-100' : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-200'}`}
                    >
                      {isCctvActive ? 'Matikan Kamera' : 'Aktifkan Kamera'}
                    </button>
                  )}

                  {/* Feedback Card */}
                  {(scannedStudent || detectedFace) && (
                    <div className="mt-6 p-4 bg-emerald-50/80 border border-emerald-100 rounded-2xl flex items-center gap-4 animate-in slide-in-from-bottom-2 shadow-sm backdrop-blur-sm">
                      <div className="w-12 h-12 bg-emerald-100 rounded-full flex items-center justify-center shrink-0">
                        <User className="w-6 h-6 text-emerald-600" />
                      </div>
                      <div className="text-left">
                        <h3 className="font-bold text-emerald-900 line-clamp-1">{scannedStudent?.name || detectedFace?.name}</h3>
                        <p className="text-xs text-emerald-600 font-medium mt-0.5">
                          Berhasil Masuk • {new Date().toLocaleTimeString()}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* === VIEW: MONITOR (Cyberpunk / Dark Mode) === */}
        {viewMode === 'monitor' && (
          <div className="animate-in fade-in duration-700">
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
              {/* Main Stats */}
              <div className="lg:col-span-2 grid grid-cols-2 gap-6">
                <div className="bg-slate-800/50 border border-emerald-500/30 rounded-3xl p-8 relative overflow-hidden backdrop-blur-md group">
                  <div className="absolute inset-0 bg-emerald-500/10 blur-3xl -translate-y-full group-hover:translate-y-0 transition-transform duration-700"></div>
                  <h2 className="text-emerald-400 uppercase tracking-widest text-xs font-bold mb-2">Hadir Saat Ini</h2>
                  <div className="text-7xl font-black text-white tracking-tighter">
                    {students.filter(s => s.status === 'present').length}
                    <span className="text-2xl text-emerald-500/50 font-medium ml-2">/ {students.length}</span>
                  </div>
                </div>
                <div className="bg-slate-800/50 border border-slate-700 rounded-3xl p-8 relative overflow-hidden backdrop-blur-md">
                  <h2 className="text-slate-400 uppercase tracking-widest text-xs font-bold mb-2">Belum Hadir</h2>
                  <div className="text-7xl font-black text-slate-500 tracking-tighter">
                    {students.filter(s => s.status === 'pending').length}
                  </div>
                </div>
              </div>

              {/* Clock Widget */}
              <div className="bg-gradient-to-b from-indigo-600 to-violet-900 rounded-3xl p-8 flex flex-col justify-center items-center text-center shadow-2xl shadow-indigo-900/50 border border-white/10 relative overflow-hidden">
                <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/carbon-fibre.png')] opacity-20 mix-blend-overlay"></div>
                <h3 className="text-indigo-200 font-medium text-lg mb-2">{currentTime.toLocaleDateString('id-ID', { weekday: 'long' })}</h3>
                <div className="text-5xl font-mono font-bold text-white tracking-widest tabular-nums">
                  {formatTime(currentTime)}
                </div>
                <p className="text-indigo-300 text-sm mt-4">{currentTime.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
              </div>
            </div>

            {/* Live Log */}
            <div className="bg-slate-800/50 border border-slate-700 rounded-3xl overflow-hidden backdrop-blur-md">
              <div className="p-6 border-b border-slate-700 flex justify-between items-center bg-slate-800/80">
                <h3 className="font-bold text-lg text-white flex items-center gap-2">
                  <Activity className="w-5 h-5 text-indigo-400" /> Live Feed
                </h3>
                <span className="flex h-3 w-3 relative">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-emerald-500"></span>
                </span>
              </div>
              <div className="p-4 space-y-3">
                {students.filter(s => s.status === 'present').length > 0 ? 
                  students.filter(s => s.status === 'present')
                  .sort((a,b) => (a.time_in || '') < (b.time_in || '') ? 1 : -1)
                  .slice(0, 5)
                  .map((s, idx) => (
                    <div key={s.id} className="flex items-center justify-between p-4 bg-slate-700/30 border border-slate-600/50 rounded-2xl hover:bg-slate-700/50 transition animate-in slide-in-from-left-4" style={{animationDelay: `${idx * 100}ms`}}>
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 rounded-full bg-slate-600 flex items-center justify-center font-bold text-slate-300 text-lg">
                          {s.name.charAt(0)}
                        </div>
                        <div>
                          <h4 className="font-bold text-white text-lg">{s.name}</h4>
                          <p className="text-slate-400 text-xs font-mono tracking-wide">{s.nisn}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-mono text-2xl font-bold text-emerald-400">{s.time_in}</div>
                        {s.method === 'face_scan' && <div className="text-[10px] bg-indigo-500/20 text-indigo-300 px-2 py-0.5 rounded uppercase tracking-wider inline-block mt-1">Face ID</div>}
                      </div>
                    </div>
                  )) : (
                    <div className="text-center py-12 text-slate-500">Belum ada aktivitas absensi hari ini.</div>
                  )
                }
              </div>
            </div>
          </div>
        )}

        {/* === VIEW: STUDENT PORTAL (ID CARD STYLE) === */}
        {viewMode === 'student_portal' && (
          <div className="flex items-center justify-center min-h-[80vh] animate-in fade-in zoom-in-95">
            {!portalStudentId ? (
              <div className="bg-white p-8 rounded-3xl shadow-xl text-center border border-slate-100 max-w-sm w-full">
                <div className="w-20 h-20 mx-auto bg-indigo-50 rounded-full flex items-center justify-center mb-6 shadow-inner">
                  <User className="w-10 h-10 text-indigo-600" />
                </div>
                <h2 className="text-2xl font-bold text-slate-800 mb-2">Login Siswa</h2>
                <p className="text-slate-500 mb-8 text-sm">Pilih nama Anda untuk melihat Kartu Pelajar Digital</p>
                <div className="relative">
                  <select 
                    className="w-full p-4 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500 appearance-none bg-slate-50 font-bold text-slate-700"
                    onChange={e => setPortalStudentId(e.target.value)} 
                    defaultValue=""
                  >
                    <option value="" disabled>-- Pilih Nama --</option>
                    {students.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                  <div className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">▼</div>
                </div>
              </div>
            ) : (
              (() => {
                const s = students.find(x => x.id === portalStudentId);
                if(!s) return null;
                return (
                  <div className="bg-white rounded-3xl shadow-2xl overflow-hidden w-full max-w-sm border border-slate-200 relative group perspective-1000">
                    {/* ID Card Header */}
                    <div className="h-32 bg-gradient-to-r from-indigo-600 via-purple-600 to-pink-600 relative">
                      <div className="absolute inset-0 bg-[url('https://www.transparenttextures.com/patterns/cubes.png')] opacity-20"></div>
                      <button onClick={() => setPortalStudentId(null)} className="absolute top-4 right-4 bg-black/20 hover:bg-black/40 text-white p-2 rounded-full backdrop-blur-sm transition">
                        <LogOut className="w-4 h-4" />
                      </button>
                    </div>
                    
                    {/* Avatar & Info */}
                    <div className="px-8 pb-8 text-center -mt-12 relative z-10">
                      <div className="w-24 h-24 mx-auto bg-white p-1.5 rounded-full shadow-lg mb-4">
                        <div className="w-full h-full bg-slate-100 rounded-full flex items-center justify-center overflow-hidden">
                          <User className="w-10 h-10 text-slate-300" />
                        </div>
                      </div>
                      <h2 className="text-2xl font-bold text-slate-800 mb-1">{s.name}</h2>
                      <p className="text-slate-500 font-mono text-sm tracking-wider mb-6">{s.nisn}</p>

                      <div className="bg-slate-50 p-6 rounded-2xl border border-slate-100 shadow-inner mb-6">
                        <img 
                          src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${s.nisn}`} 
                          alt="QR" 
                          className="w-32 h-32 mx-auto mix-blend-multiply opacity-90"
                        />
                      </div>

                      <div className={`py-3 px-4 rounded-xl text-sm font-bold flex items-center justify-center gap-2 ${s.status === 'present' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                        {s.status === 'present' ? <CheckCircle className="w-4 h-4"/> : <Clock className="w-4 h-4"/>}
                        {s.status === 'present' ? `HADIR JAM ${s.time_in}` : 'BELUM ABSEN'}
                      </div>
                    </div>
                  </div>
                );
              })()
            )}
          </div>
        )}

      </main>

      {/* --- MODAL (Reused) --- */}
      {isModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden animate-in zoom-in-95 duration-300">
            <div className="px-8 py-6 border-b bg-slate-50 flex justify-between items-center">
              <h3 className="font-bold text-lg text-slate-800">Tambah Data Baru</h3>
              <button onClick={() => setIsModalOpen(false)} className="bg-white p-2 rounded-full shadow-sm text-slate-400 hover:text-red-500 transition">
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <form onSubmit={handleAddUser} className="p-8 space-y-5">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Role / Peran</label>
                <div className="grid grid-cols-2 gap-2">
                  {['siswa', 'guru', 'admin', 'piket'].map(r => (
                    <button 
                      key={r}
                      type="button"
                      onClick={() => setFormData({...formData, role: r})}
                      className={`py-2 px-3 rounded-lg text-sm font-bold capitalize transition-all ${formData.role === r ? 'bg-indigo-600 text-white shadow-md' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Nama Lengkap</label>
                <input 
                  type="text" 
                  required
                  value={formData.name}
                  onChange={(e) => setFormData({...formData, name: e.target.value})}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-bold text-slate-700"
                  placeholder="Nama User..."
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">
                  {formData.role === 'siswa' ? 'NISN' : 'NIP / ID'}
                </label>
                <input 
                  type="text" 
                  required
                  value={formData.id_number}
                  onChange={(e) => setFormData({...formData, id_number: e.target.value})}
                  className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-indigo-500 outline-none font-mono text-slate-700"
                  placeholder="Nomor Identitas..."
                />
              </div>

              <button 
                type="submit" 
                className="w-full py-4 bg-indigo-600 rounded-xl hover:bg-indigo-700 text-white font-bold shadow-lg shadow-indigo-200 transition-transform active:scale-95 mt-4"
              >
                Simpan Data
              </button>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}