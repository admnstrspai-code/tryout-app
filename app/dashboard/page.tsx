'use client'
export const dynamic = 'force-dynamic'

import { useEffect, useState, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

type Row = { id: string; status: string; locked_at: string|null; user_id: string; score: number|null; profiles: { full_name: string; sekolah: string } }
type Exam = { id: string; title: string; is_open: boolean; minimum_minutes: number; token: string }
type Siswa = { id: string; full_name: string }
type SchoolStat = { nama: string; total: number; selesai: number; proses: number; belum: number; pelanggaran: number }

export default function Dashboard() {
  const router = useRouter()
  const [rows, setRows] = useState<Row[]>([])
  const [exams, setExams] = useState<Exam[]>([])
  const [siswaSekolah, setSiswaSekolah] = useState<Siswa[]>([])
  const [schoolStats, setSchoolStats] = useState<SchoolStat[]>([])
  const [role, setRole] = useState<string>('')
  const [sekolah, setSekolah] = useState<string>('')

  const [lockMode, setLockMode] = useState<string>('none')
  const [isPremiumLocked, setIsPremiumLocked] = useState<boolean>(true)
  const [loadingReset, setLoadingReset] = useState(false)

  const [showAddForm, setShowAddForm] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newDuration, setNewDuration] = useState(80)
  const [newMinDuration, setNewMinDuration] = useState(60)
  const [newToken, setNewToken] = useState('TOKEN123')

  const [filterStatus, setFilterStatus] = useState<'SEMUA' | 'TUNTAS' | 'BERJALAN' | 'BELUM'>('SEMUA')
  const [expandedSchool, setExpandedSchool] = useState<string | null>(null)

  const [activeSession, setActiveSession] = useState<number>(0)
  const [schoolSessions, setSchoolSessions] = useState<Record<string, number>>({})
  const [schoolSearch, setSchoolSearch] = useState('')
  const [savingGate, setSavingGate] = useState(false)

  const loadData = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser()
    let currentRole = '', currentSekolah = ''
    if (user) {
      const { data: prof } = await supabase.from('profiles').select('role, sekolah').eq('id', user.id).single()
      if (prof) { setRole(prof.role); setSekolah(prof.sekolah || ''); currentRole = prof.role; currentSekolah = prof.sekolah || '' }
    }

    const { data: sett } = await supabase.from('settings').select('*').eq('id', 1).single()
    if (sett) {
      if (sett.lock_soal && sett.lock_siswa) setLockMode('both')
      else if (sett.lock_soal) setLockMode('soal')
      else if (sett.lock_siswa) setLockMode('siswa')
      else setLockMode('none')
      setIsPremiumLocked(sett.is_premium_locked)
      setActiveSession(sett.active_session ?? 0)
      setSchoolSessions(sett.school_sessions && typeof sett.school_sessions === 'object' ? sett.school_sessions : {})
    }

    const { data: sData } = await supabase.from('sessions').select('id, status, locked_at, user_id, score, profiles!inner(full_name, sekolah, role)').eq('profiles.role', 'siswa').order('locked_at', { ascending: false, nullsFirst: false })
    setRows((sData as any) || [])

    const { data: eData } = await supabase.from('exams').select('*').order('title')
    if (eData) setExams(eData)

    if (currentRole === 'pengawas' && currentSekolah) {
      const { data: siswaData } = await supabase.from('profiles').select('id, full_name').eq('role', 'siswa').ilike('sekolah', currentSekolah.trim()).order('full_name')
      if (siswaData) setSiswaSekolah(siswaData as Siswa[])
    }

    if (currentRole === 'admin' || currentRole === 'panitia') {
      const { data: allSiswa } = await supabase.from('profiles').select('id, sekolah').eq('role', 'siswa')
      const { data: allSessions } = await supabase.from('sessions').select('user_id, status')

      if (allSiswa) {
        const stats: Record<string, SchoolStat> = {}
        allSiswa.forEach(siswa => {
          const sch = siswa.sekolah || 'Tanpa Sekolah'
          if (!stats[sch]) stats[sch] = { nama: sch, total: 0, selesai: 0, proses: 0, belum: 0, pelanggaran: 0 }
          stats[sch].total++
          const sesi = allSessions?.find(s => s.user_id === siswa.id)
          if (!sesi) stats[sch].belum++
          else if (sesi.status === 'finished') stats[sch].selesai++
          else if (sesi.status === 'locked') stats[sch].pelanggaran++
          else if (sesi.status === 'active') stats[sch].proses++
        })
        setSchoolStats(Object.values(stats).sort((a, b) => a.nama.localeCompare(b.nama)))
      }
    }
  }, [])

  useEffect(() => {
    loadData()
    const ch = supabase.channel('guru')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sessions' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'settings' }, loadData)
      .subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [loadData])

  const handleAddPackage = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newTitle.trim()) return alert('Judul paket harus diisi!')

    const { error } = await supabase.from('exams').insert({
      title: newTitle,
      duration_minutes: newDuration,
      minimum_minutes: newMinDuration,
      token: newToken.toUpperCase(),
      is_open: false
    })

    if (error) {
      alert('Gagal menambah paket: ' + error.message)
    } else {
      alert('✅ Paket ujian baru berhasil ditambahkan!')
      setShowAddForm(false)
      setNewTitle('')
      setNewDuration(80)
      setNewMinDuration(60)
      setNewToken('TOKEN123')
      loadData()
    }
  }

  const handleResetSchool = async (schoolName: string) => {
    if (!confirm(`⚠️ PERINGATAN!\n\nReset semua data ujian untuk sekolah:\n\n"${schoolName}"\n\nLanjutkan?`)) return
    setLoadingReset(true)
    try {
      const { data: siswaData } = await supabase.from('profiles').select('id').eq('sekolah', schoolName).eq('role', 'siswa')
      if (!siswaData || siswaData.length === 0) throw new Error('Tidak ada siswa di sekolah ini.')
      const userIds = siswaData.map(s => s.id)
      const { error } = await supabase.from('sessions').delete().in('user_id', userIds)
      if (error) throw error
      alert(`✅ Data ujian ${schoolName} berhasil direset.`)
      loadData()
    } catch (err: any) { alert('Gagal reset sekolah: ' + err.message) }
    setLoadingReset(false)
  }

  const handleResetGlobal = async () => {
    if (!confirm(`🚨 PERINGATAN SANGAT KERAS! 🚨\n\nReset SELURUH data ujian di SEMUA SEKOLAH?\n\nAksi ini tidak bisa dibatalkan!`)) return
    if (!confirm(`Konfirmasi Terakhir:\n\nHapus semua data ujian?`)) return
    setLoadingReset(true)
    try {
      const { error } = await supabase.from('sessions').delete().neq('id', '00000000-0000-0000-0000-000000000000')
      if (error) throw error
      alert('✅ Seluruh data ujian berhasil direset.')
      loadData()
    } catch (err: any) { alert('Gagal reset global: ' + err.message) }
    setLoadingReset(false)
  }

  const handleLockChange = async (mode: string) => {
    setLockMode(mode)
    await supabase.from('settings').update({ lock_soal: mode === 'soal' || mode === 'both', lock_siswa: mode === 'siswa' || mode === 'both' }).eq('id', 1)
    loadData()
  }

  const togglePremiumLock = async () => {
    const newState = !isPremiumLocked
    await supabase.from('settings').update({ is_premium_locked: newState }).eq('id', 1)
    loadData()
  }

  const toggleExam = async (id: string, currentStatus: boolean) => {
    if (currentStatus && !confirm('Tutup ujian ini?')) return
    if (!currentStatus) await supabase.from('exams').update({ is_open: false }).neq('id', '00000000-0000-0000-0000-000000000000')
    await supabase.from('exams').update({ is_open: !currentStatus }).eq('id', id)
    loadData()
  }

  const updateExamSetting = async (id: string, field: string, value: string) => {
    const payload: any = {}
    if (field === 'minimum_minutes') {
      const val = parseInt(value); if (isNaN(val) || val < 0) return alert('Angka tidak valid'); payload[field] = val
    } else { payload[field] = value.toUpperCase() }
    await supabase.from('exams').update(payload).eq('id', id); loadData()
  }

  const unlock = async (id: string) => {
    if (confirm('Buka kunci siswa ini?')) {
      const { error } = await supabase.rpc('unlock_session', { p_session_id: id })
      if (error) alert('Gagal unlock: ' + error.message)
      else loadData()
    }
  }

  const handleSetSchoolSession = (nama: string, value: string) => {
    const val = value === '' ? undefined : parseInt(value)
    setSchoolSessions(prev => {
      const copy = { ...prev }
      if (val === undefined) delete copy[nama]
      else copy[nama] = val
      return copy
    })
  }

  const handleSaveLoginGate = async () => {
    setSavingGate(true)
    const clean: Record<string, number> = {}
    Object.entries(schoolSessions).forEach(([k, v]) => {
      if (v >= 1 && v <= 5) clean[k] = v
    })
    const { error } = await supabase.from('settings').update({
      active_session: activeSession,
      school_sessions: clean,
    }).eq('id', 1)
    setSavingGate(false)
    if (error) alert('Gagal menyimpan: ' + error.message)
    else alert('✅ Pengaturan sesi login sekolah berhasil disimpan!')
    loadData()
  }

  const locked = rows.filter(r => r.status === 'locked')
  const done = rows.filter(r => r.status === 'finished')
  const isSuperAdmin = role === 'admin'
  const isPanitia = role === 'admin' || role === 'panitia'
  const isPengawas = role === 'pengawas'
  const lockSoalActive = (lockMode === 'soal' || lockMode === 'both') && role === 'panitia'
  const lockSiswaActive = (lockMode === 'siswa' || lockMode === 'both') && role === 'panitia'

  const filteredStats = schoolStats.filter(sch => {
    if (filterStatus === 'SEMUA') return true;
    const isTuntas = sch.selesai === sch.total && sch.total > 0;
    const isBerjalan = sch.selesai > 0 || sch.proses > 0 || sch.pelanggaran > 0;
    if (filterStatus === 'TUNTAS') return isTuntas;
    if (filterStatus === 'BERJALAN') return isBerjalan && !isTuntas;
    if (filterStatus === 'BELUM') return !isTuntas && !isBerjalan;
    return true;
  });

  const globalRanking = [...done]
    .sort((a, b) => {
      if ((b.score ?? 0) !== (a.score ?? 0)) {
        return (b.score ?? 0) - (a.score ?? 0);
      }
      return (a.profiles?.full_name || '').localeCompare(b.profiles?.full_name || '');
    });

  const allSchoolNames = schoolStats.map(s => s.nama).sort((a, b) => a.localeCompare(b))
  const filteredSchoolNamesForGate = allSchoolNames.filter(n => n.toLowerCase().includes(schoolSearch.toLowerCase()))

  return (
    <main className="p-3 md:p-6 max-w-7xl mx-auto overflow-hidden">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-sm text-gray-600">Login: <strong className="uppercase text-blue-600">{role}</strong> {sekolah && `| ${sekolah}`}</p>
        </div>

        <div className="flex flex-wrap gap-2 items-center">
          {isPanitia && (
            <>
              <button onClick={() => lockSoalActive ? alert('⛔ Ujian berlangsung, entri soal dikunci!') : router.push('/dashboard/soal')} className={`px-4 py-2 rounded shadow text-sm font-medium ${lockSoalActive ? 'bg-gray-400 text-gray-200' : 'bg-purple-600 text-white'}`}>📝 Input Soal</button>
              <button onClick={() => lockSiswaActive ? alert('⛔ Ujian berlangsung, import siswa dikunci!') : router.push('/dashboard/siswa')} className={`px-4 py-2 rounded shadow text-sm font-medium ${lockSiswaActive ? 'bg-gray-400 text-gray-200' : 'bg-green-600 text-white'}`}>👥 Import Siswa</button>
            </>
          )}

          <button onClick={() => router.push('/dashboard/rekap')} className="bg-orange-500 text-white px-4 py-2 rounded shadow text-sm font-medium">🏆 Rekap Nilai</button>

          <button onClick={() => router.push('/dashboard/analisis')} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded shadow text-sm font-medium transition">
            📊 Analisis & Premium
          </button>

          {isSuperAdmin && (
            <button onClick={() => router.push('/dashboard/materi')} className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2 rounded shadow text-sm font-medium transition">
              📚 Kelola Materi AI
            </button>
          )}

          {isPanitia && (
            <button onClick={() => router.push('/dashboard/log-download')} className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded shadow text-sm font-medium transition">
              📥 Log Download
            </button>
          )}

          {isSuperAdmin && (
            <>
              <select value={lockMode} onChange={(e) => handleLockChange(e.target.value)} className="px-4 py-2 rounded shadow text-sm font-bold bg-red-600 text-white cursor-pointer">
                <option value="none">🔓 Buka Semua</option>
                <option value="soal">🔒 Kunci Soal</option>
                <option value="siswa">🔒 Kunci Siswa</option>
                <option value="both">🔒 Kunci Keduanya</option>
              </select>

              <button onClick={togglePremiumLock} className={`px-4 py-2 rounded shadow text-sm font-bold ${isPremiumLocked ? 'bg-gray-600 text-white' : 'bg-purple-600 text-white'}`}>
                {isPremiumLocked ? '🔒 Premium Terkunci' : '🔓 Premium Aktif'}
              </button>
            </>
          )}

          <button onClick={() => { supabase.auth.signOut(); router.push('/') }} className="bg-gray-800 text-white px-4 py-2 rounded shadow text-sm font-medium">Logout</button>
        </div>
      </div>

      {isSuperAdmin && (
        <section className="mb-8 p-4 bg-yellow-50 border border-yellow-300 rounded-lg">
          <div className="flex justify-between items-center mb-4">
            <h2 className="font-bold text-lg text-yellow-800">👑 Kontrol Ujian</h2>
            <button onClick={() => setShowAddForm(!showAddForm)} className="bg-yellow-600 hover:bg-yellow-700 text-white px-4 py-2 rounded font-bold text-sm shadow transition">
              {showAddForm ? 'Tutup Form' : '➕ Tambah Paket Ujian'}
            </button>
          </div>

          {showAddForm && (
            <form onSubmit={handleAddPackage} className="bg-white p-4 rounded-lg border border-yellow-300 mb-6 shadow-sm">
              <h3 className="font-bold mb-3 text-gray-700">Form Paket Ujian Baru</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 mb-3">
                <div className="md:col-span-2">
                  <label className="text-xs font-bold text-gray-600 block mb-1">Nama Paket (Wajib)</label>
                  <input type="text" value={newTitle} onChange={e => setNewTitle(e.target.value)} placeholder="Contoh: UAS Semester Ganjil" className="w-full border p-2 rounded text-sm" required />
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-600 block mb-1">Durasi Maks (menit)</label>
                  <input type="number" value={newDuration} onChange={e => setNewDuration(parseInt(e.target.value))} className="w-full border p-2 rounded text-sm" required />
                </div>
                <div>
                  <label className="text-xs font-bold text-gray-600 block mb-1">Durasi Min (menit)</label>
                  <input type="number" value={newMinDuration} onChange={e => setNewMinDuration(parseInt(e.target.value))} className="w-full border p-2 rounded text-sm" required />
                </div>
              </div>
              <div className="flex gap-3 items-end">
                <div className="flex-1">
                  <label className="text-xs font-bold text-gray-600 block mb-1">Token</label>
                  <input type="text" value={newToken} onChange={e => setNewToken(e.target.value)} className="w-full border p-2 rounded text-sm uppercase font-mono" required />
                </div>
                <button type="submit" className="bg-green-600 hover:bg-green-700 text-white px-6 py-2 rounded font-bold text-sm shadow">Simpan Paket</button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
            {exams.map(ex => (
              <div key={ex.id} className={`p-4 rounded border-2 bg-white ${ex.is_open ? 'border-green-500' : 'border-gray-300'}`}>
                <h3 className="font-bold text-lg mb-2">{ex.title}</h3>
                <div className="grid grid-cols-2 gap-2 mb-4">
                  <div className="p-2 bg-yellow-100 rounded">
                    <label className="text-[10px] font-bold text-yellow-800 block mb-1">Min. Waktu</label>
                    <input type="number" defaultValue={ex.minimum_minutes || 60} onBlur={(e) => updateExamSetting(ex.id, 'minimum_minutes', e.target.value)} className="w-full border p-1 rounded text-sm" />
                  </div>
                  <div className="p-2 bg-blue-100 rounded">
                    <label className="text-[10px] font-bold text-blue-800 block mb-1">Token</label>
                    <input type="text" defaultValue={ex.token || 'TOKEN123'} onBlur={(e) => updateExamSetting(ex.id, 'token', e.target.value)} className="w-full border p-1 rounded text-sm text-center font-mono font-bold uppercase" />
                  </div>
                </div>
                <button onClick={() => toggleExam(ex.id, ex.is_open)} className={`w-full py-2 rounded font-bold text-white ${ex.is_open ? 'bg-red-500' : 'bg-green-600'}`}>
                  {ex.is_open ? 'Tutup Ujian' : 'Buka Ujian'}
                </button>
              </div>
            ))}
          </div>

          <div className="bg-white p-4 rounded-lg border-2 border-blue-300 shadow-sm">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2 mb-3">
              <div>
                <h3 className="font-bold text-lg text-blue-800">🚦 Kontrol Sesi Login Sekolah (1–5)</h3>
                <p className="text-xs text-gray-600">Pilih sesi aktif dan beri label Sesi 1–5 untuk setiap sekolah.</p>
              </div>
              <div className="flex items-center gap-2 bg-blue-50 px-3 py-2 rounded border border-blue-200">
                <span className="text-sm font-bold text-blue-900">Sesi Aktif:</span>
                <select
                  value={activeSession}
                  onChange={e => setActiveSession(parseInt(e.target.value))}
                  className="border p-1.5 rounded text-sm font-bold"
                >
                  <option value={0}>Nonaktif</option>
                  {[1,2,3,4,5].map(n => (
                    <option key={n} value={n}>Sesi {n}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="bg-gray-50 p-3 rounded border mb-3">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-2 mb-2">
                <span className="text-sm font-bold text-gray-700">
                  Status: {activeSession === 0 ? 'Nonaktif (semua sekolah boleh login)' : `Sesi ${activeSession} AKTIF`}
                </span>
                <input
                  type="text"
                  value={schoolSearch}
                  onChange={e => setSchoolSearch(e.target.value)}
                  placeholder="Cari sekolah..."
                  className="border p-1.5 rounded text-sm"
                />
              </div>

              <div className="max-h-64 overflow-y-auto border rounded bg-white p-2 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
                {filteredSchoolNamesForGate.map(nama => (
                  <div key={nama} className="flex items-center justify-between gap-2 p-2 rounded border text-sm">
                    <span className="truncate flex-1" title={nama}>{nama}</span>
                    <select
                      value={schoolSessions[nama] ?? ''}
                      onChange={e => handleSetSchoolSession(nama, e.target.value)}
                      className="border p-1 rounded text-xs"
                    >
                      <option value="">-</option>
                      {[1,2,3,4,5].map(n => (
                        <option key={n} value={n}>Sesi {n}</option>
                      ))}
                    </select>
                  </div>
                ))}
                {filteredSchoolNamesForGate.length === 0 && (
                  <p className="text-xs text-gray-500 col-span-full">Tidak ada sekolah yang cocok.</p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={handleSaveLoginGate}
                disabled={savingGate}
                className="bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 rounded font-bold shadow transition disabled:opacity-50"
              >
                {savingGate ? 'Menyimpan...' : '💾 Simpan Pengaturan Sesi'}
              </button>
              <span className="text-xs text-gray-600">
                {activeSession === 0
                  ? 'Pembatasan NONAKTIF — semua sekolah bisa login.'
                  : `Pembatasan AKTIF — hanya sekolah berlabel Sesi ${activeSession} yang bisa login.`}
              </span>
            </div>
          </div>
        </section>
      )}

      <section className="mb-6">
        <h2 className="text-red-700 font-semibold mb-2">🔴 Siswa Terkunci ({locked.length})</h2>
        <table className="w-full border">
          <thead>
            <tr className="bg-red-50">
              <th className="text-left p-2">Siswa</th>
              <th className="text-left p-2">Sekolah</th>
              <th className="text-left p-2">Waktu</th>
              <th className="text-left p-2">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {locked.map(r => (
              <tr key={r.id} className="border-t bg-white">
                <td className="p-2">{r.profiles?.full_name}</td>
                <td className="p-2">{r.profiles?.sekolah}</td>
                <td className="p-2">{r.locked_at ? new Date(r.locked_at).toLocaleTimeString() : '-'}</td>
                <td className="p-2"><button onClick={()=>unlock(r.id)} className="bg-red-600 text-white px-3 py-1 rounded text-sm">Buka Kunci</button></td>
              </tr>
            ))}
            {locked.length===0 && <tr className="bg-white"><td colSpan={4} className="p-4 text-gray-500 text-center">Aman.</td></tr>}
          </tbody>
        </table>
      </section>

      {isPengawas && (
        <section className="mb-6 mt-10">
          <h2 className="text-xl font-bold text-blue-700 mb-4">📡 Monitoring Siswa {sekolah}</h2>
          <div className="bg-white rounded-lg shadow-sm border overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-100 text-sm">
                  <th className="p-3">Nama</th>
                  <th className="p-3">ID</th>
                  <th className="p-3 text-center">Status</th>
                  <th className="p-3 text-center">Nilai</th>
                </tr>
              </thead>
              <tbody>
                {siswaSekolah.map((siswa) => {
                  const sesiSiswa = rows.find(r => r.user_id === siswa.id)
                  let statusLabel = 'Belum Login', statusColor = 'bg-gray-200 text-gray-700'
                  if (sesiSiswa) {
                    if (sesiSiswa.status === 'active') { statusLabel = 'Mengerjakan'; statusColor = 'bg-green-100 text-green-700' }
                    else if (sesiSiswa.status === 'locked') { statusLabel = 'Melanggar'; statusColor = 'bg-red-100 text-red-700 animate-pulse' }
                    else if (sesiSiswa.status === 'finished') { statusLabel = 'Selesai'; statusColor = 'bg-blue-100 text-blue-700' }
                  }
                  return (
                    <tr key={siswa.id} className="border-b text-sm">
                      <td className="p-3">{siswa.full_name}</td>
                      <td className="p-3">{siswa.id.slice(0,8)}...</td>
                      <td className="p-3 text-center"><span className={`px-3 py-1 rounded-full text-xs ${statusColor}`}>{statusLabel}</span></td>
                      <td className="p-3 text-center font-bold text-blue-700">
                        {sesiSiswa?.status === 'finished' && sesiSiswa.score !== null ? sesiSiswa.score : '-'}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-gray-500 mt-2">Nilai juga dapat dilihat di menu 🏆 Rekap Nilai (khusus sekolah Anda).</p>
        </section>
      )}

      {isPanitia && (
        <section className="mt-12 mb-10 bg-white rounded-xl shadow-sm border overflow-hidden">
          <div className="p-4 bg-gradient-to-r from-blue-600 to-indigo-600 border-b flex flex-col md:flex-row justify-between items-start md:items-center gap-2">
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              🏆 Papan Peringkat Global Kapanewon
            </h2>
            <span className="text-sm font-bold bg-white/20 text-white px-3 py-1 rounded-full border border-white/30">
              Top {Math.min(globalRanking.length, 50)} Siswa Lintas Sekolah
            </span>
          </div>
          <div className="max-h-[500px] overflow-y-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-gray-100 sticky top-0 text-sm z-10">
                <tr>
                  <th className="p-3 w-16 text-center font-bold">Rank</th>
                  <th className="p-3 font-bold">Nama Siswa</th>
                  <th className="p-3 font-bold">Asal Sekolah</th>
                  <th className="p-3 text-center w-24 font-bold">Nilai</th>
                </tr>
              </thead>
              <tbody>
                {globalRanking.slice(0, 50).map((r, index) => (
                  <tr key={r.id} className="border-b hover:bg-blue-50 transition text-sm">
                    <td className="p-3 text-center font-bold text-gray-500 text-lg">
                      {index === 0 ? '🥇' : index === 1 ? '🥈' : index === 2 ? '🥉' : index + 1}
                    </td>
                    <td className="p-3 font-medium text-gray-800">{r.profiles?.full_name}</td>
                    <td className="p-3 text-gray-600">{r.profiles?.sekolah}</td>
                    <td className="p-3 text-center">
                      <span className={`px-3 py-1 rounded font-bold ${(r.score ?? 0) >= 70 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
                        {r.score ?? 0}
                      </span>
                    </td>
                  </tr>
                ))}
                {globalRanking.length === 0 && (
                  <tr><td colSpan={4} className="p-8 text-center text-gray-500">Belum ada siswa yang menyelesaikan ujian.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {isPanitia && (
        <section className="mt-12 mb-10">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-4 border-b pb-2 gap-2">
            <h2 className="text-2xl font-bold text-gray-800">🏫 Statistik Ujian Per Sekolah (Realtime)</h2>

            <div className="flex flex-wrap gap-2 items-center">
              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value as any)}
                className="border-2 border-blue-500 p-2 rounded-lg bg-white text-sm font-bold text-gray-700 shadow-sm focus:outline-none"
              >
                <option value="SEMUA">Tampilkan Semua Sekolah</option>
                <option value="TUNTAS">Hanya Tuntas (Hijau)</option>
                <option value="BERJALAN">Hanya Berjalan (Kuning)</option>
                <option value="BELUM">Hanya Belum Mulai (Abu-abu)</option>
              </select>

              {role === 'admin' && (
                <button onClick={handleResetGlobal} disabled={loadingReset} className="bg-red-600 hover:bg-red-700 text-white px-5 py-2 rounded-lg font-bold shadow transition disabled:opacity-50 text-sm">
                  🚨 {loadingReset ? 'Memproses...' : 'RESET GLOBAL'}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 items-start">
            {filteredStats.map((sch) => {
              let cardColor = 'bg-gray-50 border-gray-300'
              let badgeColor = 'bg-gray-200 text-gray-700'
              let statusText = 'Belum Mulai'

              if (sch.selesai === sch.total && sch.total > 0) {
                cardColor = 'bg-green-50 border-green-400 shadow-green-100'
                badgeColor = 'bg-green-500 text-white'
                statusText = 'Tuntas'
              } else if (sch.selesai > 0 || sch.proses > 0 || sch.pelanggaran > 0) {
                cardColor = 'bg-yellow-50 border-yellow-400 shadow-yellow-100'
                badgeColor = 'bg-yellow-500 text-white'
                statusText = 'Berjalan'
              }

              const isExpanded = expandedSchool === sch.nama;
              const siswaLulus = done.filter(r => r.profiles?.sekolah === sch.nama);

              return (
                <div key={sch.nama} className={`rounded-xl border-2 shadow-sm transition-all ${cardColor} flex flex-col`}>
                  <div className="p-4">
                    <div className="flex justify-between items-start mb-3">
                      <h3 className="font-bold text-lg leading-tight flex-1 pr-2 text-gray-800">{sch.nama}</h3>
                      <span className={`text-[10px] px-2 py-1 rounded-full font-bold uppercase tracking-wider ${badgeColor}`}>{statusText}</span>
                    </div>
                    <div className="bg-white rounded-lg p-3 text-sm space-y-1.5 border shadow-inner mb-3">
                      <div className="flex justify-between font-bold border-b pb-2 mb-2 text-base text-gray-700">
                        <span>Total Peserta</span><span>{sch.total}</span>
                      </div>
                      <div className="flex justify-between"><span className="text-blue-600 font-medium">✅ Selesai</span><span className="font-bold">{sch.selesai}</span></div>
                      <div className="flex justify-between"><span className="text-green-600 font-medium">⏳ Mengerjakan</span><span className="font-bold">{sch.proses}</span></div>
                      <div className="flex justify-between"><span className="text-gray-500 font-medium">💤 Belum Mulai</span><span className="font-bold">{sch.belum}</span></div>
                      <div className="flex justify-between"><span className="text-red-600 font-medium">⚠️ Pelanggaran</span><span className="font-bold">{sch.pelanggaran}</span></div>
                    </div>

                    <div className="flex flex-col gap-2">
                      {sch.selesai > 0 && (
                        <button
                          onClick={() => setExpandedSchool(isExpanded ? null : sch.nama)}
                          className={`w-full font-bold py-2 rounded text-xs transition border shadow-sm flex items-center justify-center gap-1 ${isExpanded ? 'bg-blue-600 text-white border-blue-700' : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'}`}
                        >
                          {isExpanded ? '🔼 Tutup Nilai' : `📄 Lihat Nilai (${sch.selesai})`}
                        </button>
                      )}

                      {role === 'admin' && (
                        <button
                          onClick={() => handleResetSchool(sch.nama)}
                          disabled={loadingReset || sch.total === 0}
                          className="w-full bg-white border border-red-300 text-red-600 hover:bg-red-50 font-bold py-2 rounded text-xs transition disabled:opacity-50"
                        >
                          🔄 Reset Sekolah
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t-2 border-dashed border-blue-300 bg-white p-3 rounded-b-xl animate-fade-in">
                      <div className="max-h-60 overflow-y-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-gray-100 sticky top-0">
                            <tr><th className="p-2">Nama</th><th className="p-2 text-center">Nilai</th></tr>
                          </thead>
                          <tbody>
                            {[...siswaLulus].sort((a,b) => (b.score || 0) - (a.score || 0)).map(s => (
                              <tr key={s.id} className="border-b">
                                <td className="p-2">{s.profiles?.full_name}</td>
                                <td className="p-2 text-center font-bold text-blue-700">{s.score}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
            {filteredStats.length === 0 && <p className="text-gray-500 col-span-full text-center py-10">Tidak ada sekolah dengan status ini.</p>}
          </div>
        </section>
      )}
    </main>
  )
}