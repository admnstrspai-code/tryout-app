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

  useEffect(() => {
    const fetchLogs = async () => {
      const { data } = await supabase
        .from('download_logs')
        .select('id, created_at, sekolah, total_soal, profiles(full_name), exams(title)')
        .order('created_at', { ascending: false })
      
      if (data) setLogs(data as any)
      setLoading(false)
    }
    fetchLogs()
  }, [])

  return (
    <main className="p-6 max-w-6xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold">Log Download Pembahasan</h1>
          <p className="text-gray-500 text-sm">Rekap aktivitas download pembahasan oleh pengawas.</p>
        </div>
        <button onClick={() => router.push('/dashboard')} className="bg-gray-200 hover:bg-gray-300 px-4 py-2 rounded font-medium">← Kembali</button>
      </div>

      {loading ? <p>Memuat data log...</p> : (
        <div className="bg-white border rounded-lg overflow-hidden shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-gray-100">
              <tr>
                <th className="p-4">Waktu</th>
                <th className="p-4">Nama Pengawas</th>
                <th className="p-4">Sekolah</th>
                <th className="p-4">Paket TO</th>
                <th className="p-4 text-center">Jumlah Soal</th>
              </tr>
            </thead>
            <tbody>
              {logs.map(log => (
                <tr key={log.id} className="border-b hover:bg-gray-50">
                  <td className="p-4">{new Date(log.created_at).toLocaleString('id-ID')}</td>
                  <td className="p-4 font-medium">{log.profiles?.full_name || '-'}</td>
                  <td className="p-4 text-blue-600 font-bold">{log.sekolah}</td>
                  <td className="p-4">{log.exams?.title || '-'}</td>
                  <td className="p-4 text-center font-bold text-lg">{log.total_soal}</td>
                </tr>
              ))}
              {logs.length === 0 && (
                <tr><td colSpan={5} className="p-8 text-center text-gray-500">Belum ada aktivitas download.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </main>
  )
}