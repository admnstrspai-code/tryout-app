'use client'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

type RequestData = {
  id: string
  question_numbers: number[]
  created_at: string
  profiles: { full_name: string, school: string }
  exams: { title: string }
}

export default function AdminApproval() {
  const router = useRouter()
  const [requests, setRequests] = useState<RequestData[]>([])
  const [loading, setLoading] = useState(true)

  const fetchRequests = async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from('premium_requests')
      .select(`
        id, 
        question_numbers, 
        created_at,
        profiles (full_name, school),
        exams (title)
      `)
      .eq('status', 'pending')
      .order('created_at', { ascending: true })

    if (!error && data) {
      setRequests(data as any)
    }
    setLoading(false)
  }

  useEffect(() => {
    fetchRequests()
  }, [])

  const handleApprove = async (id: string) => {
    if (!confirm('Setujui permintaan ini?')) return
    const { error } = await supabase
      .from('premium_requests')
      .update({ status: 'approved', approved_at: new Date().toISOString() })
      .eq('id', id)

    if (error) alert('Gagal menyetujui: ' + error.message)
    else fetchRequests() // Refresh list
  }

  const handleReject = async (id: string) => {
    if (!confirm('Tolak permintaan ini?')) return
    const { error } = await supabase
      .from('premium_requests')
      .update({ status: 'rejected' })
      .eq('id', id)

    if (error) alert('Gagal menolak: ' + error.message)
    else fetchRequests() // Refresh list
  }

  return (
    <main className="p-6 max-w-5xl mx-auto">
      <div className="flex justify-between items-center mb-6 border-b pb-4">
        <h1 className="text-2xl font-bold">Persetujuan Premium</h1>
        <button onClick={() => router.push('/dashboard')} className="bg-gray-200 px-4 py-2 rounded font-bold hover:bg-gray-300">
          ← Kembali
        </button>
      </div>

      {loading ? <p>Memuat data...</p> : requests.length === 0 ? (
        <div className="text-center p-10 bg-gray-50 border rounded">
          <p className="text-gray-500 font-bold text-lg">Tidak ada permintaan baru.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((req) => (
            <div key={req.id} className="bg-white border p-5 rounded-lg shadow-sm">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <h3 className="font-bold text-lg">{req.profiles?.full_name || 'Siswa'}</h3>
                  <p className="text-sm text-gray-500">{req.profiles?.school}</p>
                  <p className="text-sm font-bold text-blue-600 mt-1">Paket: {req.exams?.title}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-gray-400">Diminta pada: {new Date(req.created_at).toLocaleString('id-ID')}</p>
                </div>
              </div>
              
              <div className="bg-gray-50 p-3 rounded mb-4">
                <span className="text-sm font-bold text-gray-700 block mb-2">Soal yang diminta:</span>
                <div className="flex gap-2 flex-wrap">
                  {req.question_numbers.map(num => (
                    <span key={num} className="bg-purple-100 text-purple-800 px-3 py-1 rounded text-sm font-bold border border-purple-200">
                      No. {num}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex gap-3">
                <button onClick={() => handleApprove(req.id)} className="bg-green-600 text-white px-4 py-2 rounded font-bold hover:bg-green-700">
                  ✓ Setujui (Approve)
                </button>
                <button onClick={() => handleReject(req.id)} className="bg-red-600 text-white px-4 py-2 rounded font-bold hover:bg-red-700">
                  ✕ Tolak
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  )
}