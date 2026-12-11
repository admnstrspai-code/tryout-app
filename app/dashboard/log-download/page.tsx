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
      // 1. Cek siapa yang sedang login
      const { data: { user } } = await supabase.auth.getUser()
      if (user && user.email) {
        setUserEmail(user.email)
      }

      // 2. Ambil data log download
      const { data } = await supabase
        .from('download_logs')
        .select('id, created_at, sekolah, total_soal, profiles(full_name), exams(title)')
        .order('created_at', { ascending: false })
      
      if (data) setLogs(data as any)
      setLoading(false)
    }
    fetchData()
  }, [])

  // Fungsi untuk menghapus log satu per satu
  const handleDelete = async (id: string) => {
    if (!confirm('Apakah Anda yakin ingin menghapus data log ini? Tindakan ini tidak dapat dibatalkan.')) return
    
    const { error } = await supabase
      .from('download_logs')
      .delete()
      .eq('id', id)

    if (error) {
      alert('Gagal menghapus log: ' + error.message)
    } else {
      // Hapus dari tampilan tanpa perlu me-refresh halaman
      setLogs(prevLogs => prevLogs.filter(log => log.id !== id))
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
                      {/* Hanya tampilkan tombol hapus jika email adalah admin@admin.com */}
                      {userEmail === 'admin@admin.com' ? (
                        <button 
                          onClick={() => handleDelete(log.id)}
                          className="text-red-600 hover:text-red-800 bg-red-50 hover:bg-red-100 border border-red-200 px-3 py-1.5 rounded text-xs font-bold transition"
                          title="Hapus Log"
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