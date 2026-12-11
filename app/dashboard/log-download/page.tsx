'use client'
export const dynamic = 'force-dynamic'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

type Log = {
  id: string
  created_at: string
  sekolah: string
  total_soal: number
  profiles: { full_name: string }
  exams: { title: string }
}

export default function LogDownload() {
  const router = useRouter()
  const [logs, setLogs] = useState<Log[]>([])
  const [loading, setLoading] = useState(true)
  const [userEmail, setUserEmail] = useState<string>('')

  useEffect(() => {
    const fetchData = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (user && user.email) setUserEmail(user.email)

      const { data } = await supabase
        .from('download_logs')
        .select('id, created_at, sekolah, total_soal, profiles(full_name), exams(title)')
        .order('created_at', { ascending: false })
      
      if (data) setLogs(data as any)
      setLoading(false)
    }
    fetchData()
  }, [])

  const handleDelete = async (id: string) => {
    if (!confirm('Apakah Anda yakin ingin menghapus data log ini?')) return
    
    try {
      // Ambil token login untuk dikirim ke API
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return alert('Sesi login habis.')

      // Panggil API Backend yang baru kita buat
      const res = await fetch('/api/admin/delete-log', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}`
        },
        body: JSON.stringify({ id })
      })

      const result = await res.json()

      if (res.ok) {
        // Hapus dari tampilan jika sukses
        setLogs(prevLogs => prevLogs.filter(log => log.id !== id))
      } else {
        alert('Gagal menghapus: ' + result.error)
      }
    } catch (err: any) {
      alert('Error sistem: ' + err.message)
    }
  }

  return (
    <main className="p-4 md:p-6 max-w-6xl mx-auto">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
        <div>
          <h1 className="text-2xl font-bold">Log Download Pembahasan</h1>
          <p className="text-gray-500 text-sm">Rekap aktivitas download pembahasan oleh pengawas.</p>
        </div>
        <button 
          onClick={() => router.push('/dashboard')} 
          className="bg-gray-200 hover:bg-gray-300 px-4 py-2 rounded font-medium transition"
        >
          ← Kembali ke Dashboard
        </button>
      </div>

      {loading ? (
        <p className="text-gray-500">Memuat data log...</p>
      ) : (
        <div className="bg-white border rounded-lg overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm whitespace-nowrap">
              <thead className="bg-gray-100">
                <tr>
                  <th className="p-4 font-semibold">Waktu</th>
                  <th className="p-4 font-semibold">Nama Pengawas</th>
                  <th className="p-4 font-semibold">Sekolah</th>
                  <th className="p-4 font-semibold">Paket TO</th>
                  <th className="p-4 text-center font-semibold">Jumlah Soal</th>
                  <th className="p-4 text-center font-semibold">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {logs.map(log => (
                  <tr key={log.id} className="border-b hover:bg-gray-50">
                    <td className="p-4 text-gray-600">
                      {new Date(log.created_at).toLocaleString('id-ID', {
                        dateStyle: 'medium',
                        timeStyle: 'short'
                      })}
                    </td>
                    <td className="p-4 font-medium">{log.profiles?.full_name || '-'}</td>
                    <td className="p-4 text-blue-600 font-bold">{log.sekolah}</td>
                    <td className="p-4">{log.exams?.title || '-'}</td>
                    <td className="p-4 text-center font-bold text-lg">{log.total_soal}</td>
                    <td className="p-4 text-center">
                      {userEmail === 'admin@admin.com' ? (
                        <button 
                          onClick={() => handleDelete(log.id)}
                          className="text-red-600 hover:text-red-800 bg-red-50 hover:bg-red-100 border border-red-200 px-3 py-1.5 rounded text-xs font-bold transition"
                        >
                          Hapus
                        </button>
                      ) : (
                        <span className="text-gray-400">-</span>
                      )}
                    </td>
                  </tr>
                ))}
                {logs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-gray-500">
                      Belum ada aktivitas download.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </main>
  )
}