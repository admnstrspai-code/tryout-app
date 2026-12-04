'use client'
export const dynamic = 'force-dynamic'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

type Request = {
  id: string
  created_at: string
  question_numbers: number[]
  status: string
  profiles: { full_name: string; sekolah: string }
  exams: { title: string }
}

export default function PersetujuanPremium() {
  const router = useRouter()
  const [requests, setRequests] = useState<Request[]>([])
  const [loading, setLoading] = useState(true)

  const fetchRequests = async () => {
    const { data } = await supabase
      .from('premium_requests')
      .select('*, profiles(full_name, sekolah), exams(title)')
      .eq('status', 'pending')
      .order('created_at', { ascending: false })
    
    if (data) setRequests(data as any)
    setLoading(false)
  }

  useEffect(() => { fetchRequests() }, [])

  const handleApprove = async (id: string) => {
    if (!confirm('Setujui permintaan download pembahasan ini?')) return
    const { error } = await supabase.from('premium_requests').update({ status: 'approved' }).eq('id', id)
    if (error) alert(error.message)
    else fetchRequests()
  }

  const handleReject = async (id: string) => {
    if (!confirm('Tolak permintaan ini?')) return
    const { error } = await supabase.from('premium_requests').update({ status: 'rejected' }).eq('id', id)
    if (error) alert(error.message)
    else fetchRequests()
  }

  return (
    <main className="p-6 max-w-5xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold">Persetujuan Pembahasan Premium</h1>
          <p className="text-gray-500">Daftar permintaan akses dari Pengawas Sekolah.</p>
        </div>
        <button onClick={() => router.push('/dashboard')} className="bg-gray-200 px-4 py-2 rounded font-medium">← Kembali</button>
      </div>

      {loading ? <p>Memuat data...</p> : (
        <div className="bg-white border rounded-lg overflow-hidden">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-gray-100 text-sm">
                <th className="p-4 border-b">Waktu</th>
                <th className="p-4 border-b">Nama Pengawas</th>
                <th className="p-4 border-b">Sekolah</th>
                <th className="p-4 border-b">Paket TO</th>
                <th className="p-4 border-b">Soal yang Diminta</th>
                <th className="p-4 border-b text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {requests.map(req => (
                <tr key={req.id} className="border-b hover:bg-gray-50 text-sm">
                  <td className="p-4">{new Date(req.created_at).toLocaleDateString('id-ID')}</td>
                  <td className="p-4 font-medium">{req.profiles?.full_name}</td>
                  <td className="p-4 text-blue-600 font-bold">{req.profiles?.sekolah}</td>
                  <td className="p-4">{req.exams?.title}</td>
                  <td className="p-4 font-mono font-bold">{req.question_numbers.join(', ')}</td>
                  <td className="p-4 text-center space-x-2">
                    <button onClick={() => handleApprove(req.id)} className="bg-green-600 text-white px-3 py-1 rounded text-xs font-bold">Setujui</button>
                    <button onClick={() => handleReject(req.id)} className="bg-red-600 text-white px-3 py-1 rounded text-xs font-bold">Tolak</button>
                  </td>
                </tr>
              ))}
              {requests.length === 0 && (
                <tr><td colSpan={6} className="p-8 text-center text-gray-500">Belum ada permintaan baru.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </main>
  )
}