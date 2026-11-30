'use client'
export const dynamic = 'force-dynamic'

import { useEffect, useState, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

type Row = { id: string; status: string; locked_at: string|null; user_id: string; profiles: { full_name: string; sekolah: string }; score: number|null }
type Exam = { id: string; title: string; is_open: boolean; minimum_minutes: number; token: string }
type Siswa = { id: string; full_name: string }

export default function Dashboard() {
  const router = useRouter()
  const [rows, setRows] = useState<Row[]>([])
  const [exams, setExams] = useState<Exam[]>([])
  const [siswaSekolah, setSiswaSekolah] = useState<Siswa[]>([])
  const [role, setRole] = useState<string>('')
  const [sekolah, setSekolah] = useState<string>('')
  const [isLocked, setIsLocked] = useState(false)

  const loadData = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser()
    let currentRole = ''
    let currentSekolah = ''

    if (user) {
      const { data: prof } = await supabase.from('profiles').select('role, sekolah').eq('id', user.id).single()
      if (prof) {
        setRole(prof.role); setSekolah(prof.sekolah || '')
        currentRole = prof.role; currentSekolah = prof.sekolah || ''
      }
    }

    // Ambil status kunci
    const { data: sett } = await supabase.from('settings').select('is_locked').eq('id', 1).single()
    if (sett) setIsLocked(sett.is_locked)

    const { data: sData } = await supabase
      .from('sessions').select('id, status, locked_at, user_id, score, profiles!inner(full_name, sekolah, role)')
      .eq('profiles.role', 'siswa').order('locked_at', { ascending: false, nullsFirst: false })
    setRows((sData as any) || [])

    const { data: eData } = await supabase.from('exams').select('*').order('title')
    if (eData) setExams(eData)

    if (currentRole === 'pengawas' && currentSekolah) {
      const { data: siswaData } = await supabase
        .from('profiles').select('id, full_name').eq('role', 'siswa')
        .ilike('sekolah', currentSekolah.trim()).order('full_name')
      if (siswaData) setSiswaSekolah(siswaData as Siswa[])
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

  const toggleLock = async () => {
    const newState = !isLocked
    if (!confirm(newState ? 'Kunci akses Panitia? Mereka tidak bisa entri soal/siswa selama ujian.' : 'Buka kunci akses Panitia?')) return
    await supabase.from('settings').update({ is_locked: newState }).eq('id', 1)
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
      if (error) alert(error.message); else loadData()
    }
  }

  const handleMenuClick = (path: string) => {
    if (isLocked && role === 'panitia') {
      alert('⛔ Ujian berlangsung. Anda tidak bisa entri soal dan siswa saat ini.')
      return
    }
    router.push(path)
  }

  const locked = rows.filter(r => r.status === 'locked')
  const done = rows.filter(r => r.status === 'finished')
  const isSuperAdmin = role === 'admin'
  const isPanitia = role === 'admin' || role === 'panitia'
  const isPengawas = role === 'pengawas'
  const lockActive = isLocked && role === 'panitia'

  return (
    <main className="p-6 max-w-6xl mx-auto">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-bold">Dashboard Pengawas</h1>
          <p className="text-sm text-gray-600">Login: <strong className="uppercase text-blue-600">{role}</strong> {sekolah && `| Sekolah: ${sekolah}`}</p>
        </div>
        
        <div className="flex flex-wrap gap-2 items-center">
          {isPanitia && (
            <>
              <button onClick={() => handleMenuClick('/dashboard/soal')} className={`px-4 py-2 rounded shadow text-sm font-medium ${lockActive ? 'bg-gray-400 text-gray-200 cursor-not-allowed' : 'bg-purple-600 text-white'}`}>📝 Input Soal</button>
              <button onClick={() => handleMenuClick('/dashboard/siswa')} className={`px-4 py-2 rounded shadow text-sm font-medium ${lockActive ? 'bg-gray-400 text-gray-200 cursor-not-allowed' : 'bg-green-600 text-white'}`}>👥 Import Siswa</button>
            </>
          )}
          
          <button onClick={() => router.push('/dashboard/rekap')} className="bg-orange-500 text-white px-4 py-2 rounded shadow text-sm font-medium">🏆 Rekap Nilai</button>
          
          {isPanitia && (
            <>
              <button onClick={() => router.push('/dashboard/statistik')} className="bg-teal-500 text-white px-4 py-2 rounded shadow text-sm font-medium">🏫 Statistik</button>
              <button onClick={() => router.push('/dashboard/analisis')} className="bg-blue-600 text-white px-4 py-2 rounded shadow text-sm font-medium">📊 Analisis</button>
            </>
          )}
          
          {isSuperAdmin && (
            <button onClick={toggleLock} className={`px-4 py-2 rounded shadow text-sm font-bold ${isLocked ? 'bg-red-600 text-white animate-pulse' : 'bg-green-700 text-white'}`}>
              {isLocked ? '🔒 Buka Kunci Panitia' : '🔓 Kunci Panitia'}
            </button>
          )}
          
          <button onClick={() => { supabase.auth.signOut(); router.push('/') }} className="bg-red-600 text-white px-4 py-2 rounded shadow text-sm font-medium">Logout</button>
        </div>
      </div>

      {isLocked && (
        <div className="bg-red-100 border-l-4 border-red-600 text-red-800 p-4 mb-6 rounded shadow-sm">
          <p className="font-bold">🔒 MODE UJIAN AKTIF</p>
          <p className="text-sm">Akses entri soal & import siswa oleh Panitia saat ini dikunci oleh Super Admin.</p>
        </div>
      )}

      {isSuperAdmin && (
        <section className="mb-8 p-4 bg-yellow-50 border border-yellow-300 rounded-lg">
          <h2 className="font-bold text-lg mb-4 text-yellow-800">👑 Kontrol Status Ujian (Super Admin Only)</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {exams.map(ex => (
              <div key={ex.id} className={`p-4 rounded border-2 bg-white ${ex.is_open ? 'border-green-500' : 'border-gray-300'}`}>
                <h3 className="font-bold text-lg mb-2">{ex.title}</h3>
                <p className="text-sm mb-2">Status: <strong className={ex.is_open ? 'text-green-600' : 'text-red-600'}>{ex.is_open ? 'TERBUKA' : 'TERTUTUP'}</strong></p>
                <div className="grid grid-cols-2 gap-2 mb-4">
                  <div className="p-2 bg-yellow-100 rounded border border-yellow-200">
                    <label className="text-[10px] font-bold text-yellow-800 block mb-1">Min. Waktu (Menit)</label>
                    <input type="number" defaultValue={ex.minimum_minutes || 60} onBlur={(e) => updateExamSetting(ex.id, 'minimum_minutes', e.target.value)} className="w-full border p-1 rounded text-sm" />
                  </div>
                  <div className="p-2 bg-blue-100 rounded border border-blue-200">
                    <label className="text-[10px] font-bold text-blue-800 block mb-1">Token Ujian</label>
                    <input type="text" defaultValue={ex.token || 'TOKEN123'} onBlur={(e) => updateExamSetting(ex.id, 'token', e.target.value)} className="w-full border p-1 rounded text-sm text-center font-mono font-bold uppercase" />
                  </div>
                </div>
                <button onClick={() => toggleExam(ex.id, ex.is_open)} className={`w-full py-2 rounded font-bold text-white ${ex.is_open ? 'bg-red-500 hover:bg-red-600' : 'bg-green-600 hover:bg-green-700'}`}>
                  {ex.is_open ? 'Tutup Ujian Ini' : 'Buka Ujian Ini'}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mb-6">
        <h2 className="text-red-700 font-semibold mb-2">🔴 Siswa Terkunci ({locked.length})</h2>
        <table className="w-full border">
          <thead><tr className="bg-red-50"><th className="text-left p-2">Siswa</th><th className="text-left p-2">Sekolah</th><th className="text-left p-2">Waktu</th><th className="text-left p-2">Aksi</th></tr></thead>
          <tbody>
            {locked.map(r => (
              <tr key={r.id} className="border-t bg-white">
                <td className="p-2">{r.profiles?.full_name || r.user_id.slice(0,8)}</td>
                <td className="p-2 text-sm text-gray-600">{r.profiles?.sekolah || '-'}</td>
                <td className="p-2 text-sm">{r.locked_at ? new Date(r.locked_at).toLocaleTimeString() : '-'}</td>
                <td className="p-2"><button onClick={()=>unlock(r.id)} className="bg-red-600 text-white px-3 py-1 rounded text-sm">Buka Kunci</button></td>
              </tr>
            ))}
            {locked.length===0 && <tr className="bg-white"><td colSpan={4} className="p-4 text-gray-500 text-center">Tidak ada siswa terkunci.</td></tr>}
          </tbody>
        </table>
      </section>

      {isPengawas && (
        <section className="mb-6 mt-10">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-4 gap-2">
            <div>
              <h2 className="text-xl font-bold text-blue-700">📡 Monitoring Siswa {sekolah}</h2>
              <div className="flex flex-wrap gap-4 mt-2 text-sm bg-gray-50 p-2 rounded border">
                <span className="flex items-center gap-1"><span className="w-3 h-3 bg-gray-300 rounded-full inline-block"></span> Belum Login</span>
                <span className="flex items-center gap-1"><span className="w-3 h-3 bg-green-500 rounded-full inline-block"></span> Mengerjakan</span>
                <span className="flex items-center gap-1"><span className="w-3 h-3 bg-red-500 rounded-full inline-block animate-pulse"></span> Melanggar</span>
                <span className="flex items-center gap-1"><span className="w-3 h-3 bg-blue-500 rounded-full inline-block"></span> Selesai</span>
              </div>
            </div>
            <span className="text-sm font-bold text-gray-600 bg-gray-200 px-3 py-1 rounded">Total: {siswaSekolah.length} Siswa</span>
          </div>
          <div className="bg-white rounded-lg shadow-sm border overflow-hidden">
            <table className="w-full text-left border-collapse">
              <thead><tr className="bg-gray-100 text-sm"><th className="p-3 border-b">Nama Siswa</th><th className="p-3 border-b">ID</th><th className="p-3 border-b text-center w-40">Status</th></tr></thead>
              <tbody>
                {siswaSekolah.map((siswa) => {
                  const sesiSiswa = rows.find(r => r.user_id === siswa.id)
                  let statusLabel = 'Belum Login', statusColor = 'bg-gray-200 text-gray-700'
                  if (sesiSiswa) {
                    if (sesiSiswa.status === 'active') { statusLabel = 'Mengerjakan'; statusColor = 'bg-green-100 text-green-700 font-bold border border-green-300' }
                    else if (sesiSiswa.status === 'locked') { statusLabel = 'Melanggar'; statusColor = 'bg-red-100 text-red-700 font-bold border border-red-300 animate-pulse' }
                    else if (sesiSiswa.status === 'finished') { statusLabel = 'Selesai'; statusColor = 'bg-blue-100 text-blue-700 font-bold border border-blue-300' }
                  }
                  return (
                    <tr key={siswa.id} className="border-b hover:bg-gray-50 text-sm">
                      <td className="p-3 font-medium">{siswa.full_name}</td>
                      <td className="p-3 text-gray-500 font-mono text-xs">{siswa.id.slice(0,8)}...</td>
                      <td className="p-3 text-center"><span className={`px-3 py-1 rounded-full text-xs ${statusColor}`}>{statusLabel}</span></td>
                    </tr>
                  )
                })}
                {siswaSekolah.length === 0 && <tr><td colSpan={3} className="p-4 text-center text-gray-500">Belum ada data siswa.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {isPanitia && (
        <section className="mb-6 mt-10">
          <h2 className="text-blue-700 font-semibold mb-2">📊 Rekap Nilai Siswa</h2>
          <table className="w-full border">
            <thead><tr className="bg-blue-50"><th className="text-left p-2">Nama</th><th className="text-left p-2">Sekolah</th><th className="text-left p-2">Status</th><th className="text-left p-2">Nilai</th></tr></thead>
            <tbody>
              {done.map(r => (
                <tr key={r.id} className="border-t bg-white">
                  <td className="p-2">{r.profiles?.full_name || r.user_id.slice(0,8)}</td>
                  <td className="p-2 text-sm text-gray-600">{r.profiles?.sekolah || '-'}</td>
                  <td className="p-2 text-green-600 font-medium text-sm">Selesai</td>
                  <td className="p-2 font-bold text-lg">{r.score !== null ? r.score : '-'}</td>
                </tr>
              ))}
              {done.length===0 && <tr className="bg-white"><td colSpan={4} className="p-4 text-gray-500 text-center">Belum ada siswa selesai.</td></tr>}
            </tbody>
          </table>
        </section>
      )}
    </main>
  )
}