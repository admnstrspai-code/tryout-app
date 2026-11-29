'use client'
export const dynamic = 'force-dynamic'

import { useEffect, useState, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

type SchoolStat = {
  nama: string;
  total: number;
  selesai: number;
  proses: number;
  belum: number;
  pelanggaran: number;
}

export default function StatistikSekolah() {
  const router = useRouter()
  const [schoolStats, setSchoolStats] = useState<SchoolStat[]>([])
  const [loading, setLoading] = useState(true)

  const loadData = useCallback(async () => {
    // 1. Ambil semua siswa
    const { data: allSiswa } = await supabase.from('profiles').select('id, sekolah').eq('role', 'siswa')
    // 2. Ambil semua sesi ujian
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
    setLoading(false)
  }, [])

    useEffect(() => {
    loadData()
    
    // 1. Realtime Listener (Instan jika koneksi bagus)
    const ch = supabase.channel('statistik')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sessions' }, loadData)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, loadData)
      .subscribe()

    // 2. Auto-Refresh setiap 10 detik (Sebagai pengaman)
    const intervalId = setInterval(() => {
      loadData()
    }, 10000)

    return () => { 
      supabase.removeChannel(ch) 
      clearInterval(intervalId)
    }
  }, [loadData])

  if (loading) return <p className="p-6 text-center text-gray-500">Memuat data statistik...</p>

  return (
    <main className="p-6 max-w-7xl mx-auto">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-8 gap-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-800">🏫 Statistik Ujian Per Sekolah</h1>
          <p className="text-gray-500 mt-1">Pantauan status pengerjaan siswa secara <strong>Real-time</strong>.</p>
        </div>
        <button 
          onClick={() => router.push('/dashboard')} 
          className="bg-gray-200 hover:bg-gray-300 text-black px-6 py-2 rounded-lg font-bold shadow-sm transition"
        >
          ← Kembali ke Dashboard
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {schoolStats.map((sch, idx) => {
          // Logika Warna Kotak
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

          return (
            <div key={idx} className={`p-5 rounded-xl border-2 shadow-sm transition-all hover:scale-[1.02] ${cardColor}`}>
              <div className="flex justify-between items-start mb-4">
                <h3 className="font-bold text-lg leading-tight flex-1 pr-2 text-gray-800">{sch.nama}</h3>
                <span className={`text-[10px] px-2 py-1 rounded-full font-bold uppercase tracking-wider ${badgeColor}`}>
                  {statusText}
                </span>
              </div>
              
              <div className="bg-white rounded-lg p-4 text-sm space-y-2 border shadow-inner">
                <div className="flex justify-between font-bold border-b pb-2 mb-2 text-base text-gray-700">
                  <span>Total Peserta</span>
                  <span>{sch.total}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-blue-600 font-medium">✅ Selesai</span>
                  <span className="font-bold">{sch.selesai}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-green-600 font-medium">⏳ Mengerjakan</span>
                  <span className="font-bold">{sch.proses}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-500 font-medium">💤 Belum Mulai</span>
                  <span className="font-bold">{sch.belum}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-red-600 font-medium">⚠️ Pelanggaran</span>
                  <span className="font-bold">{sch.pelanggaran}</span>
                </div>
              </div>
            </div>
          )
        })}
        {schoolStats.length === 0 && <p className="text-gray-500 col-span-full text-center py-10">Belum ada data siswa yang terdaftar di sistem.</p>}
      </div>
    </main>
  )
}