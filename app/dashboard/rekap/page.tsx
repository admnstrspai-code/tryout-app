'use client'
export const dynamic = 'force-dynamic'
import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

type Rekap = { id: string; full_name: string; sekolah: string; status: string; score: number|null }

export default function RekapNilai() {
  const router = useRouter()
  const [data, setData] = useState<Rekap[]>([])
  const [loading, setLoading] = useState(true)
  const [filterSekolah, setFilterSekolah] = useState('SEMUA')
  const [role, setRole] = useState('')
  const [mySekolah, setMySekolah] = useState('')

  const loadData = async () => {
    const { data: { user } } = await supabase.auth.getUser()
    let currentRole = '', currentSekolah = ''
    if (user) {
      const { data: prof } = await supabase.from('profiles').select('role, sekolah').eq('id', user.id).single()
      if (prof) {
        setRole(prof.role); setMySekolah(prof.sekolah || ''); currentRole = prof.role; currentSekolah = prof.sekolah || ''
      }
    }

    // Ambil semua siswa
    const { data: students } = await supabase.from('profiles').select('id, full_name, sekolah').eq('role', 'siswa').order('full_name')
    // Ambil semua sesi
    const { data: sessions } = await supabase.from('sessions').select('user_id, status, score')

    if (students) {
      const merged: Rekap[] = students.map(s => {
        const sesi = sessions?.find(x => x.user_id === s.id)
        return {
          id: s.id, full_name: s.full_name, sekolah: s.sekolah,
          status: sesi ? sesi.status : 'belum',
          score: sesi ? sesi.score : null
        }
      })
      setData(merged)
    }
    if (currentRole === 'pengawas' || currentRole === 'guru') setFilterSekolah(currentSekolah)
    setLoading(false)
  }

  useEffect(() => {
    loadData()
    // Realtime listener agar update langsung
    const ch = supabase.channel('rekap').on('postgres_changes', { event: '*', schema: 'public', table: 'sessions' }, loadData).subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [])

  const daftarSekolah = ['SEMUA', ...Array.from(new Set(data.map(d => d.sekolah).filter(Boolean)))]
  const filteredData = filterSekolah === 'SEMUA' ? data : data.filter(d => d.sekolah === filterSekolah)
  const isAdminOrPanitia = role === 'admin' || role === 'panitia'

  if (loading) return <p className="p-6 text-center">Memuat...</p>

  return (
    <main className="p-6 max-w-5xl mx-auto">
      <div className="hidden print:block text-center mb-8">
        <h1 className="text-2xl font-bold">LAPORAN HASIL TRY OUT PAI</h1>
        <h2 className="text-xl mt-2">{filterSekolah === 'SEMUA' ? 'Semua Sekolah' : `Sekolah: ${filterSekolah}`}</h2>
        <hr className="my-4 border-black" />
      </div>

      <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4 print:hidden">
        <div><h1 className="text-2xl font-bold">Rekapitulasi Nilai</h1></div>
        <div className="flex flex-wrap gap-2 items-center">
          {isAdminOrPanitia ? (
            <select className="border p-2 rounded font-medium" value={filterSekolah} onChange={(e) => setFilterSekolah(e.target.value)}>
              {daftarSekolah.map((sek, i) => <option key={i} value={sek}>{sek}</option>)}
            </select>
          ) : (
            <div className="bg-blue-100 text-blue-800 px-4 py-2 rounded font-bold border border-blue-300">Sekolah: {mySekolah}</div>
          )}
          <button onClick={() => window.print()} className="bg-green-600 text-white px-4 py-2 rounded text-sm font-bold shadow ml-2">🖨️ Cetak PDF</button>
          <button onClick={() => router.push('/dashboard')} className="bg-gray-200 px-4 py-2 rounded text-sm font-medium">Kembali</button>
        </div>
      </div>

      <div className="bg-white rounded-lg shadow-sm border overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-gray-100 text-sm">
              <th className="p-4 border-b">Nama Siswa</th>
              <th className="p-4 border-b">Asal Sekolah</th>
              <th className="p-4 text-center w-40 border-b">Status</th>
              <th className="p-4 text-center w-32 border-b">Nilai</th>
            </tr>
          </thead>
          <tbody>
            {filteredData.map((row) => (
              <tr key={row.id} className="border-b hover:bg-gray-50">
                <td className="p-4 font-medium">{row.full_name}</td>
                <td className="p-4 text-sm text-gray-600">{row.sekolah}</td>
                <td className="p-4 text-center">
                  {row.status === 'finished' && <span className="bg-red-100 text-red-700 px-3 py-1 rounded font-bold text-xs">Selesai</span>}
                  {row.status === 'active' && <span className="bg-green-100 text-green-700 px-3 py-1 rounded font-bold text-xs">Mengerjakan</span>}
                  {row.status === 'belum' && <span className="bg-gray-200 text-gray-600 px-3 py-1 rounded font-bold text-xs">Belum Ujian</span>}
                  {row.status === 'locked' && <span className="bg-orange-100 text-orange-700 px-3 py-1 rounded font-bold text-xs">Terkunci</span>}
                </td>
                <td className="p-4 text-center">
                  <span className={`px-3 py-1 rounded font-bold ${row.score !== null && row.score >= 70 ? 'bg-green-100 text-green-700' : row.score !== null ? 'bg-red-100 text-red-700' : 'text-gray-400'}`}>
                    {row.score !== null ? row.score : '-'}
                  </span>
                </td>
              </tr>
            ))}
            {filteredData.length === 0 && <tr><td colSpan={4} className="p-8 text-center text-gray-500">Tidak ada data siswa.</td></tr>}
          </tbody>
        </table>
      </div>
    </main>
  )
}