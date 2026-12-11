'use client'
export const dynamic = 'force-dynamic'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

type SessionData = {
  id: string
  user_id: string
  status: 'active' | 'locked' | 'finished'
  started_at: string
  score: number | null
  profiles?: {
    full_name: string
    sekolah: string
  }
}

export default function DashboardPengawas() {
  const router = useRouter()
  const [sessions, setSessions] = useState<SessionData[]>([])
  const [loading, setLoading] = useState(true)
  const [actionId, setActionId] = useState<string | null>(null)

  // Fungsi untuk mengambil data siswa yang sedang ujian
  const fetchSessions = async () => {
    // Mengambil semua sesi ujian (bisa difilter berdasarkan exam_id jika perlu)
    const { data, error } = await supabase
      .from('sessions')
      .select(`
        id, user_id, status, started_at, score,
        profiles:user_id (full_name, sekolah)
      `)
      .order('started_at', { ascending: false })

    if (!error && data) {
      setSessions(data as any)
    }
    setLoading(false)
  }

  // Auto-refresh setiap 5 detik (agar pengawas tahu langsung jika ada yang terkunci)
  useEffect(() => {
    fetchSessions()
    const interval = setInterval(fetchSessions, 5000)
    return () => clearInterval(interval)
  }, [])

  // Fungsi untuk membuka kunci (unlock)
  const handleUnlock = async (sessionId: string) => {
    if (!confirm('Buka kunci ujian siswa ini?')) return
    setActionId(sessionId)
    
    const { error } = await supabase
      .from('sessions')
      .update({ status: 'active' })
      .eq('id', sessionId)

    if (error) {
      alert('Gagal membuka kunci: ' + error.message)
    } else {
      // Refresh data setelah unlock
      fetchSessions()
    }
    setActionId(null)
  }

  return (
    <main className="p-6 max-w-5xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Monitor Ujian Siswa</h1>
          <p className="text-gray-500 text-sm mt-1">Halaman ini memantau aktivitas siswa secara otomatis setiap 5 detik.</p>
        </div>
        <button onClick={() => router.push('/dashboard')} className="bg-gray-200 hover:bg-gray-300 px-4 py-2 rounded font-medium">← Kembali</button>
      </div>

      <div className="bg-white rounded-lg border overflow-hidden shadow-sm">
        <table className="w-full text-left text-sm">
          <thead className="bg-gray-100 border-b">
            <tr>
              <th className="p-4 font-semibold w-16 text-center">No</th>
              <th className="p-4 font-semibold">Nama Siswa</th>
              <th className="p-4 font-semibold">Asal Sekolah</th>
              <th className="p-4 font-semibold text-center">Status</th>
              <th className="p-4 font-semibold text-center w-40">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {loading && sessions.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-gray-500">Memuat data...</td>
              </tr>
            ) : sessions.length === 0 ? (
              <tr>
                <td colSpan={5} className="p-8 text-center text-gray-500">Belum ada siswa yang memulai ujian.</td>
              </tr>
            ) : (
              sessions.map((s, index) => {
                const isLocked = s.status === 'locked'
                const isFinished = s.status === 'finished'
                
                return (
                  <tr key={s.id} className="border-b hover:bg-gray-50">
                    <td className="p-4 text-center text-gray-500">{index + 1}</td>
                    <td className="p-4 font-medium">{s.profiles?.full_name || 'Nama tidak ditemukan'}</td>
                    <td className="p-4 text-gray-600">{s.profiles?.sekolah || '-'}</td>
                    <td className="p-4 text-center">
                      {s.status === 'active' && <span className="bg-green-100 text-green-700 px-3 py-1 rounded-full font-bold text-xs">🟢 Mengerjakan</span>}
                      {s.status === 'locked' && <span className="bg-red-100 text-red-700 px-3 py-1 rounded-full font-bold text-xs animate-pulse">🔴 TERKUNCI</span>}
                      {s.status === 'finished' && <span className="bg-blue-100 text-blue-700 px-3 py-1 rounded-full font-bold text-xs">✔️ Selesai</span>}
                    </td>
                    <td className="p-4 text-center">
                      {isLocked ? (
                        <button 
                          onClick={() => handleUnlock(s.id)}
                          disabled={actionId === s.id}
                          className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded font-bold text-xs shadow transition disabled:opacity-50"
                        >
                          {actionId === s.id ? 'Membuka...' : '🔓 Buka Kunci'}
                        </button>
                      ) : isFinished ? (
                        <span className="text-gray-400 text-xs font-medium">Nilai: {s.score ?? '-'}</span>
                      ) : (
                        <span className="text-gray-400 text-xs">-</span>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </main>
  )
}