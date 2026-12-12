'use client'
export const dynamic = 'force-dynamic'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

type Rekap = { id: string; full_name: string; sekolah: string; status: string; score: number|null }
type DetailJawaban = {
  number: number
  question: string
  correct_option: string
  choice: string | null
  isCorrect: boolean
}

export default function RekapNilai() {
  const router = useRouter()
  const [data, setData] = useState<Rekap[]>([])
  const [loading, setLoading] = useState(true)
  const [filterSekolah, setFilterSekolah] = useState('SEMUA')
  const [role, setRole] = useState('')
  const [mySekolah, setMySekolah] = useState('')

  // State untuk Modal Detail Jawaban
  const [showModal, setShowModal] = useState(false)
  const [selectedStudent, setSelectedStudent] = useState<Rekap | null>(null)
  const [details, setDetails] = useState<DetailJawaban[]>([])
  const [loadingDetails, setLoadingDetails] = useState(false)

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

  // Fungsi untuk mengambil detail jawaban
    // Fungsi untuk mengambil detail jawaban
  const handleViewDetails = async (student: Rekap) => {
    setSelectedStudent(student)
    setShowModal(true)
    setLoadingDetails(true)
    setDetails([])

    try {
      // 1. Cari sesi ujian siswa ini (ambil yang paling terakhir jika ada riwayat reset)
      const { data: sessionData } = await supabase
        .from('sessions')
        .select('id, exam_id')
        .eq('user_id', student.id)
        .order('started_at', { ascending: false }) // Ambil yang terbaru
        .limit(1)
        .maybeSingle()

      if (!sessionData) {
        alert('Siswa ini belum memiliki riwayat sesi ujian.')
        setShowModal(false)
        setLoadingDetails(false)
        return
      }

      // 2. Ambil semua soal dari paket ujian tersebut
      const { data: qData } = await supabase
        .from('questions')
        .select('id, number, question, correct_option')
        .eq('exam_id', sessionData.exam_id)
        .order('number')

      // 3. Ambil semua jawaban siswa dari sesi tersebut
      const { data: aData, error: ansError } = await supabase
        .from('answers')
        .select('question_id, choice')
        .eq('session_id', sessionData.id)

      if (ansError) {
        console.error("Gagal mengambil jawaban:", ansError.message)
        alert("Gagal mengambil data jawaban. Pastikan izin (RLS) database sudah dibuka.")
      }

      // 4. Gabungkan data soal dan jawaban
      if (qData) {
        const merged: DetailJawaban[] = qData.map(q => {
          const ans = aData?.find(a => a.question_id === q.id)
          const choice = ans ? ans.choice : null
          return {
            number: q.number,
            question: q.question,
            correct_option: q.correct_option,
            choice: choice,
            isCorrect: choice === q.correct_option
          }
        })
        setDetails(merged)
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoadingDetails(false)
    }
  }

      // 2. Ambil semua soal dari paket ujian tersebut
      const { data: qData } = await supabase
        .from('questions')
        .select('id, number, question, correct_option')
        .eq('exam_id', sessionData.exam_id)
        .order('number')

      // 3. Ambil semua jawaban siswa dari sesi tersebut
      const { data: aData } = await supabase
        .from('answers')
        .select('question_id, choice')
        .eq('session_id', sessionData.id)

      // 4. Gabungkan data soal dan jawaban
      if (qData) {
        const merged: DetailJawaban[] = qData.map(q => {
          const ans = aData?.find(a => a.question_id === q.id)
          const choice = ans ? ans.choice : null
          return {
            number: q.number,
            question: q.question,
            correct_option: q.correct_option,
            choice: choice,
            isCorrect: choice === q.correct_option
          }
        })
        setDetails(merged)
      }
    } catch (err) {
      console.error(err)
    } finally {
      setLoadingDetails(false)
    }
  }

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
              <th className="p-4 text-center w-32 border-b print:hidden">Aksi</th>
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
                <td className="p-4 text-center print:hidden">
                  {row.status === 'finished' && (
                    <button 
                      onClick={() => handleViewDetails(row)}
                      className="bg-blue-600 hover:bg-blue-700 text-white text-xs px-3 py-1.5 rounded font-bold transition"
                    >
                      🔍 Detail
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {filteredData.length === 0 && <tr><td colSpan={5} className="p-8 text-center text-gray-500">Tidak ada data siswa.</td></tr>}
          </tbody>
        </table>
      </div>

      {/* MODAL DETAIL JAWABAN */}
      {showModal && selectedStudent && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 print:hidden">
          <div className="bg-white rounded-xl shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col">
            {/* Header Modal */}
            <div className="p-4 border-b flex justify-between items-center bg-gray-50 rounded-t-xl">
              <div>
                <h2 className="font-bold text-xl text-gray-800">Detail Jawaban</h2>
                <p className="text-sm text-gray-600">{selectedStudent.full_name} - {selectedStudent.sekolah}</p>
              </div>
              <button onClick={() => setShowModal(false)} className="text-gray-500 hover:text-red-600 font-bold text-2xl px-3 transition">✕</button>
            </div>

            {/* Body Modal */}
            <div className="p-4 overflow-y-auto flex-1">
              {loadingDetails ? (
                <p className="text-center py-10 text-gray-500">Memuat detail jawaban...</p>
              ) : details.length === 0 ? (
                <p className="text-center py-10 text-gray-500">Tidak ada data jawaban.</p>
              ) : (
                <table className="w-full text-left text-sm border">
                  <thead className="bg-gray-100 sticky top-0 shadow-sm z-10">
                    <tr>
                      <th className="p-2 border-b w-12 text-center">No</th>
                      <th className="p-2 border-b">Pertanyaan</th>
                      <th className="p-2 border-b w-24 text-center">Jawaban</th>
                      <th className="p-2 border-b w-24 text-center">Kunci</th>
                      <th className="p-2 border-b w-24 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {details.map(d => (
                      <tr key={d.number} className="border-b hover:bg-gray-50">
                        <td className="p-2 text-center font-bold text-gray-700">{d.number}</td>
                        <td className="p-2 truncate max-w-xs" title={d.question}>{d.question}</td>
                        <td className="p-2 text-center font-bold text-blue-700">{d.choice || '-'}</td>
                        <td className="p-2 text-center font-bold text-green-700">{d.correct_option}</td>
                        <td className="p-2 text-center">
                          {d.choice === null ? (
                            <span className="bg-gray-100 text-gray-500 px-2 py-1 rounded text-xs font-bold">Kosong</span>
                          ) : d.isCorrect ? (
                            <span className="bg-green-100 text-green-700 px-2 py-1 rounded text-xs font-bold">Benar</span>
                          ) : (
                            <span className="bg-red-100 text-red-700 px-2 py-1 rounded text-xs font-bold">Salah</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* Footer Modal */}
            <div className="p-4 border-t bg-gray-50 text-right rounded-b-xl">
              <button onClick={() => setShowModal(false)} className="bg-gray-600 hover:bg-gray-700 text-white px-6 py-2 rounded font-bold transition">
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}