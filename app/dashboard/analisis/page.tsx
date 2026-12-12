'use client'
export const dynamic = 'force-dynamic'

import { useState, useEffect, useMemo } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

type Analisis = {
  question_id: string
  nomor_soal: number
  pertanyaan: string
  total_dijawab: number
  total_benar: number
  persentase_benar: number
  tingkat_kesulitan: string
}

type Exam = { id: string; title: string }
type RealQuestion = { 
  id: string; 
  number: number; 
  question: string; 
  correct_option: string; 
  option_a: string; 
  option_b: string; 
  option_c: string; 
  option_d: string; 
  option_image_a?: string | null;
  option_image_b?: string | null;
  option_image_c?: string | null;
  option_image_d?: string | null;
  image_url?: string | null; 
  pembahasan_text?: string | null 
}

export default function AnalisisPembahasan() {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'analisis' | 'premium'>('analisis')
  
  // State Analisis
  const [data, setData] = useState<Analisis[]>([])
  const [loading, setLoading] = useState(true)
  const [role, setRole] = useState('')
  const [schoolName, setSchoolName] = useState('')
  const [isGenerating, setIsGenerating] = useState<string | null>(null)

  // State Premium
  const [isPremiumLocked, setIsPremiumLocked] = useState(true)
  const [exams, setExams] = useState<Exam[]>([])
  const [selectedExam, setSelectedExam] = useState<string>('')
  const [step, setStep] = useState(1)
  const [selectedQuestions, setSelectedQuestions] = useState<number[]>([])
  const [isDownloading, setIsDownloading] = useState(false)
  
  // State Data Soal Asli
  const [realQuestions, setRealQuestions] = useState<RealQuestion[]>([])
  const [loadingQuestions, setLoadingQuestions] = useState(false)
  
  // State Khusus Admin
  const [showAdminDownload, setShowAdminDownload] = useState(false)

  useEffect(() => {
    const initData = async () => {
      const { data: sett } = await supabase.from('settings').select('is_premium_locked').eq('id', 1).single()
      if (sett) setIsPremiumLocked(sett.is_premium_locked)

      const { data: eData } = await supabase.from('exams').select('id, title').order('title')
      if (eData && eData.length > 0) {
        setExams(eData)
        setSelectedExam(eData[0].id)
      }

      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      const { data: prof } = await supabase.from('profiles').select('sekolah, role').eq('id', user.id).single()
      if (!prof) return
      setRole(prof.role)
      setSchoolName(prof.sekolah || '')

      let query;
      if (prof.role === 'pengawas' || prof.role === 'guru') {
        query = supabase.from('analisis_per_sekolah').select('*').eq('sekolah', prof.sekolah).order('nomor_soal')
      } else {
        query = supabase.from('analisis_butir_soal').select('*').order('nomor_soal')
      }
      
      const { data: aData } = await query
      if (aData) setData(aData)
      setLoading(false)
    }
    initData()
  }, [])

  useEffect(() => {
    const fetchRealQuestions = async () => {
      if (!selectedExam) return
      setLoadingQuestions(true)
      
      const { data: qData } = await supabase.from('questions').select('*').eq('exam_id', selectedExam).order('number')
      const { data: pData } = await supabase.from('pembahasan').select('question_id, text')
      
      if (qData) {
        const mapped = qData.map(q => {
          const p = pData?.find(x => x.question_id === q.id)
          return { ...q, pembahasan_text: p ? p.text : null }
        })
        setRealQuestions(mapped)
      }
      
      setLoadingQuestions(false)
      setSelectedQuestions([])
    }
    fetchRealQuestions()
  }, [selectedExam])

  const handleGenerateAI = async (q: RealQuestion, force = false) => {
    if (force && !confirm('Generate ulang pembahasan ini? (Teks lama akan ditimpa)')) return
    setIsGenerating(q.id)
    
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session?.access_token) {
        alert('Sesi login habis. Silakan login ulang.')
        setIsGenerating(null)
        return
      }

      const res = await fetch('/api/ai/pembahasan', { 
        method: 'POST', 
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}` 
        }, 
        body: JSON.stringify({ 
          question_id: q.id, 
          force_regenerate: force
        }) 
      })
      const result = await res.json()
      
      if (result.success) {
        setRealQuestions(prev => prev.map(item => item.id === q.id ? { ...item, pembahasan_text: result.text } : item))
      } else {
        alert('Gagal: ' + result.error)
      }
    } catch (err: any) { 
      alert('Error: ' + err.message) 
    } finally { 
      setIsGenerating(null) 
    }
  }

  const handleDownload = async () => {
    if (role !== 'pengawas') {
      alert('⚠️ Hanya akun Pengawas (@pengawas.com) yang diizinkan untuk mendownload pembahasan.')
      return
    }

    if (selectedQuestions.length === 0) return
    setIsDownloading(true)
    
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    const { error } = await supabase.from('download_logs').insert({
      user_id: user.id,
      sekolah: schoolName,
      exam_id: selectedExam,
      total_soal: selectedQuestions.length
    })

    if (error) {
      alert('Gagal mencatat log download: ' + error.message)
      setIsDownloading(false)
      return
    }

    setStep(3)
    setIsDownloading(false)
    setTimeout(() => { window.print() }, 500)
  }

  const handleAdminDownloadAll = () => {
    if (role !== 'admin') {
      alert('⚠️ Hanya Super Admin yang bisa mengakses fitur ini.')
      return
    }
    if (realQuestions.length === 0) {
      alert('Belum ada soal di paket ini.')
      return
    }
    setShowAdminDownload(true)
    setTimeout(() => { window.print() }, 500)
  }

  const previewQuestions = useMemo(() => realQuestions.slice(0, 5), [realQuestions])
  const premiumQuestions = useMemo(() => realQuestions.slice(5), [realQuestions])

  const handleCheckboxChange = (num: number) => {
    if (selectedQuestions.includes(num)) {
      setSelectedQuestions(selectedQuestions.filter(n => n !== num))
    } else {
      setSelectedQuestions([...selectedQuestions, num])
    }
  }

  return (
    <main className="flex flex-col md:flex-row min-h-screen bg-gray-50 print:bg-white">
      {/* SIDEBAR KIRI */}
      <aside className="w-full md:w-64 bg-white border-r shadow-sm p-4 flex flex-col gap-2 md:sticky md:top-0 md:h-screen z-10 print:hidden">
        <h2 className="font-bold text-xl mb-4 text-gray-800 border-b pb-2">Menu Analisis</h2>
        <button onClick={() => setActiveTab('analisis')} className={`text-left px-4 py-3 rounded-lg font-bold transition ${activeTab === 'analisis' ? 'bg-blue-600 text-white shadow-md' : 'hover:bg-gray-100 text-gray-700'}`}>📊 Analisis Soal</button>
        <button onClick={() => setActiveTab('premium')} className={`text-left px-4 py-3 rounded-lg font-bold transition ${activeTab === 'premium' ? 'bg-purple-600 text-white shadow-md' : 'hover:bg-gray-100 text-gray-700'}`}>✨ Pembahasan Soal</button>
        <div className="mt-auto pt-6 border-t mt-4">
          <button onClick={() => router.push('/dashboard')} className="w-full bg-gray-200 hover:bg-gray-300 px-4 py-2 rounded font-bold text-gray-700 transition">← Kembali</button>
        </div>
      </aside>

      {/* KONTEN UTAMA */}
      <section className="flex-1 p-4 md:p-8">
        {activeTab === 'analisis' && (
          <div className="animate-fade-in print:hidden">
            <h1 className="text-2xl font-bold mb-2">Analisis Butir Soal</h1>
            <p className="text-gray-500 mb-6">Evaluasi tingkat kesulitan soal berdasarkan jawaban siswa {role === 'pengawas' || role === 'guru' ? 'di sekolah Anda' : 'seluruh sekolah'}.</p>
            
            {loading ? <p className="text-gray-500">Memuat data analisis...</p> : (
              <div className="bg-white rounded-lg shadow-sm border overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-gray-100 text-sm">
                      <th className="p-4 font-semibold w-16 text-center">No</th>
                      <th className="p-4 font-semibold">Pertanyaan</th>
                      <th className="p-4 font-semibold text-center">Dijawab</th>
                      <th className="p-4 font-semibold text-center">Benar</th>
                      <th className="p-4 font-semibold text-center">% Benar</th>
                      <th className="p-4 font-semibold text-center w-32">Kesimpulan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.map((row) => (
                      <tr key={row.question_id} className="border-b hover:bg-gray-50">
                        <td className="p-4 text-center font-bold text-gray-700">{row.nomor_soal}</td>
                        <td className="p-4 text-sm">{row.pertanyaan}</td>
                        <td className="p-4 text-center text-sm">{row.total_dijawab}</td>
                        <td className="p-4 text-center text-sm font-medium text-green-600">{row.total_benar}</td>
                        <td className="p-4 text-center text-sm font-bold">{row.persentase_benar}%</td>
                        <td className="p-4 text-center">
                          <span className={`px-3 py-1 rounded-full text-xs font-bold border ${
                            row.tingkat_kesulitan === 'Mudah' ? 'bg-green-100 text-green-700 border-green-300' :
                            row.tingkat_kesulitan === 'Sedang' ? 'bg-yellow-100 text-yellow-700 border-yellow-300' :
                            row.tingkat_kesulitan === 'Susah' ? 'bg-red-100 text-red-700 border-red-300' : 'bg-gray-100 text-gray-700 border-gray-300'
                          }`}>{row.tingkat_kesulitan}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {activeTab === 'premium' && (
          <div className="animate-fade-in max-w-4xl">
            {/* HEADER PRINT */}
            <div className="hidden print:block mb-8 text-center">
              <h1 className="text-2xl font-bold">PEMBAHASAN SOAL TRY OUT PAI</h1>
              <p className="text-lg">Sekolah: {showAdminDownload ? 'Semua Sekolah (Admin)' : schoolName}</p>
              <hr className="my-4 border-black" />
            </div>

            <div className="print:hidden">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-6 gap-4">
                <div>
                  <h1 className="text-2xl font-bold mb-2 text-purple-800">Pembahasan Soal</h1>
                  <p className="text-gray-600">Silakan pilih dan unduh pembahasan soal untuk keperluan evaluasi pembelajaran.</p>
                </div>
                
                {role === 'admin' && (
                  <button 
                    onClick={handleAdminDownloadAll}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white px-6 py-3 rounded-lg font-bold shadow-lg transition flex items-center gap-2"
                  >
                    ⬇️ Download Semua Pembahasan
                  </button>
                )}
              </div>
            </div>
            
            {(isPremiumLocked && role !== 'admin') ? (
              <div className="bg-gray-100 border-2 border-dashed border-gray-400 p-12 rounded-xl text-center mt-8 print:hidden">
                <div className="text-6xl mb-4">🚧</div>
                <h2 className="text-2xl font-bold text-gray-700 mb-2">Dalam Pengembangan</h2>
                <p className="text-gray-500">Fitur Pembahasan sedang disiapkan.</p>
              </div>
            ) : (
              <>
                <div className="bg-purple-50 p-5 rounded-xl border border-purple-200 mb-8 shadow-sm flex flex-col md:flex-row items-center justify-between print:hidden">
                  <div>
                    <h3 className="font-bold text-purple-900 mb-1">Pilih Paket Try Out</h3>
                    <p className="text-sm text-purple-700">Pastikan Anda memilih paket yang benar.</p>
                  </div>
                  <select className="mt-3 md:mt-0 border-purple-400 border-2 p-3 rounded-lg font-bold text-purple-900 bg-white w-full md:w-auto" value={selectedExam} onChange={(e) => setSelectedExam(e.target.value)}>
                    {exams.map(ex => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
                  </select>
                </div>

                {loadingQuestions ? <p className="text-center text-gray-500 py-10 print:hidden">Memuat data soal...</p> : realQuestions.length === 0 ? <p className="text-center text-gray-500 py-10 print:hidden">Belum ada soal di paket ini.</p> : (
                  <>
                    {/* TAMPILAN KHUSUS ADMIN DOWNLOAD SEMUA */}
                    {showAdminDownload ? (
                      <div className="animate-fade-in">
                        <div className="bg-indigo-50 p-6 rounded-xl shadow-md border-2 border-indigo-500 text-center mb-8 print:hidden">
                          <div className="text-4xl mb-2">📄</div>
                          <h2 className="text-2xl font-bold text-indigo-700 mb-2">Mode Arsip Admin</h2>
                          <p className="text-gray-600">Semua soal & pembahasan siap dicetak. Pilih "Save as PDF".</p>
                          <button onClick={() => window.print()} className="mt-4 bg-indigo-600 text-white px-6 py-2 rounded font-bold">Buka Print Lagi</button>
                          <button onClick={() => setShowAdminDownload(false)} className="mt-4 ml-2 bg-gray-500 text-white px-6 py-2 rounded font-bold">Kembali</button>
                        </div>

                        <div className="space-y-6">
                          {realQuestions.map((q) => (
                            <div key={q.id} className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 print:border-b print:shadow-none print:rounded-none">
                              <p className="font-bold text-lg text-gray-800 mb-3">{q.number}. {q.question}</p>
                              {q.image_url && <img src={q.image_url} alt={`Gambar ${q.number}`} className="max-w-full h-auto max-h-[300px] object-contain rounded-lg mb-4 mx-auto border" />}
                              
                              {/* TAMPILAN PILIHAN A-D (HANYA DI SINI) */}
                              <div className="mb-4 text-sm text-gray-700 space-y-2">
                                <div className="flex items-start gap-2"><strong>A.</strong> <div>{q.option_a} {q.option_image_a && <img src={q.option_image_a} className="max-h-20 mt-1 rounded border"/>}</div></div>
                                <div className="flex items-start gap-2"><strong>B.</strong> <div>{q.option_b} {q.option_image_b && <img src={q.option_image_b} className="max-h-20 mt-1 rounded border"/>}</div></div>
                                <div className="flex items-start gap-2"><strong>C.</strong> <div>{q.option_c} {q.option_image_c && <img src={q.option_image_c} className="max-h-20 mt-1 rounded border"/>}</div></div>
                                <div className="flex items-start gap-2"><strong>D.</strong> <div>{q.option_d} {q.option_image_d && <img src={q.option_image_d} className="max-h-20 mt-1 rounded border"/>}</div></div>
                              </div>

                              <div className="mb-4"><p className="text-sm text-green-700 font-bold mb-1">✅ Kunci Jawaban: {q.correct_option}</p></div>
                              <div className="text-sm text-gray-700 bg-purple-50 p-4 rounded-lg leading-relaxed border border-purple-100 print:bg-white print:border-none print:p-0">
                                <strong className="text-purple-800 block mb-1">Pembahasan:</strong> 
                                {q.pembahasan_text || "Pembahasan belum tersedia."}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* STEP 1: PREVIEW SOAL (ADMIN BISA LIHAT SEMUA) */}
                        {step === 1 && (
                          <div className="space-y-6 print:hidden">
                            <div className="bg-yellow-50 border-l-4 border-yellow-500 p-4 mb-6 rounded">
                              <p className="font-bold text-yellow-800">{role === 'admin' ? 'Semua Soal (Mode Admin)' : 'Pratinjau 5 Soal Pertama'}</p>
                              <p className="text-sm text-yellow-700">{role === 'admin' ? 'Anda dapat melihat dan meng-generate pembahasan untuk semua soal di sini. Scroll ke bawah untuk melihat semua soal.' : 'Untuk mendownload pembahasan soal nomor 6 dan seterusnya, silakan klik tombol di bawah.'}</p>
                            </div>
                            
                            {(role === 'admin' ? realQuestions : previewQuestions).map((q) => (
                              <div key={q.id} className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 hover:border-purple-300 transition">
                                <p className="font-bold text-lg text-gray-800 mb-3">{q.number}. {q.question}</p>
                                {q.image_url && <img src={q.image_url} alt={`Gambar ${q.number}`} className="max-w-full h-auto max-h-[300px] object-contain rounded-lg mb-4 mx-auto border" />}
                                
                                {/* TAMPILAN PILIHAN A-D (HANYA DI SINI) */}
                                <div className="mb-4 text-sm text-gray-700 space-y-2">
                                  <div className="flex items-start gap-2"><strong>A.</strong> <div>{q.option_a} {q.option_image_a && <img src={q.option_image_a} className="max-h-20 mt-1 rounded border"/>}</div></div>
                                  <div className="flex items-start gap-2"><strong>B.</strong> <div>{q.option_b} {q.option_image_b && <img src={q.option_image_b} className="max-h-20 mt-1 rounded border"/>}</div></div>
                                  <div className="flex items-start gap-2"><strong>C.</strong> <div>{q.option_c} {q.option_image_c && <img src={q.option_image_c} className="max-h-20 mt-1 rounded border"/>}</div></div>
                                  <div className="flex items-start gap-2"><strong>D.</strong> <div>{q.option_d} {q.option_image_d && <img src={q.option_image_d} className="max-h-20 mt-1 rounded border"/>}</div></div>
                                </div>

                                <div className="mb-4"><p className="text-sm text-green-700 font-bold mb-1">✅ Kunci Jawaban: {q.correct_option}</p></div>
                                
                                <div className="text-sm bg-purple-50 p-4 rounded-lg border">
                                  <div className="flex justify-between items-start mb-2">
                                    <strong className="text-purple-800">Pembahasan:</strong>
                                    {role === 'admin' && q.pembahasan_text && (
                                      <button 
                                        onClick={() => handleGenerateAI(q, true)} 
                                        disabled={isGenerating === q.id} 
                                        className="text-[10px] bg-purple-200 text-purple-800 px-2 py-1 rounded hover:bg-purple-300 disabled:opacity-50 transition font-bold"
                                      >
                                        {isGenerating === q.id ? 'Memproses...' : '🔄 Generate Ulang'}
                                      </button>
                                    )}
                                  </div>
                                  
                                  {q.pembahasan_text ? (
                                    <span>{q.pembahasan_text}</span>
                                  ) : (
                                    <div>
                                      <span className="text-red-500 italic">Belum ada pembahasan.</span>
                                      {role === 'admin' && (
                                        <button onClick={() => handleGenerateAI(q)} disabled={isGenerating === q.id} className="ml-2 bg-purple-600 text-white px-2 py-1 rounded text-xs hover:bg-purple-700 transition">
                                          {isGenerating === q.id ? 'Memproses...' : '✨ Generate AI'}
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}
                            
                            {role !== 'admin' && (
                              <div className="text-right mt-8">
                                <button onClick={() => setStep(2)} className="bg-purple-600 hover:bg-purple-700 text-white px-8 py-3 rounded-lg font-bold shadow-lg transition">Lanjut Pilih Soal →</button>
                              </div>
                            )}
                          </div>
                        )}

                        {/* STEP 2: PILIH SOAL UNTUK DIDOWNLOAD (HANYA TAMPIL JIKA ROLE BUKAN ADMIN) */}
                        {step === 2 && role !== 'admin' && (
                          <div className="bg-white p-8 rounded-xl shadow-md border text-center print:hidden">
                            <h2 className="text-2xl font-bold mb-2">Pilih Soal yang Ingin Didownload</h2>
                            <p className="text-gray-600 mb-6">Pilih soal (nomor 6 dan seterusnya) untuk didownload pembahasannya.</p>
                            
                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                              {premiumQuestions.map((q) => (
                                <label key={q.id} className={`border-2 p-4 rounded-xl cursor-pointer flex flex-col items-center transition ${selectedQuestions.includes(q.number) ? 'border-purple-500 bg-purple-50' : 'border-gray-200 hover:border-purple-300'}`}>
                                  <input type="checkbox" className="w-5 h-5 mb-2 accent-purple-600" checked={selectedQuestions.includes(q.number)} onChange={() => handleCheckboxChange(q.number)} />
                                  <span className="font-bold text-gray-700">Soal {q.number}</span>
                                </label>
                              ))}
                            </div>

                            <div className="bg-gray-50 p-6 rounded-xl border mb-8 flex flex-col md:flex-row justify-between items-center">
                              <span className="text-gray-600 font-bold text-lg mb-2 md:mb-0">Total Soal Dipilih:</span>
                              <span className="text-3xl font-bold text-purple-700">{selectedQuestions.length} Soal</span>
                            </div>

                            <div className="flex flex-col md:flex-row gap-3 justify-center items-center">
                              <button onClick={() => setStep(1)} className="bg-gray-200 hover:bg-gray-300 px-6 py-3 rounded-lg font-bold text-gray-700 transition w-full md:w-auto">Kembali</button>
                              
                              {role === 'pengawas' ? (
                                <button onClick={handleDownload} disabled={selectedQuestions.length === 0 || isDownloading} className="bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white px-8 py-3 rounded-lg font-bold shadow-lg transition w-full md:w-auto">
                                  {isDownloading ? 'Memproses...' : '⬇️ Download Pembahasan Terpilih'}
                                </button>
                              ) : (
                                <div className="bg-red-50 border border-red-200 text-red-600 px-6 py-3 rounded-lg font-bold flex items-center gap-2 w-full md:w-auto justify-center">
                                  ⚠️ Hanya Akun Pengawas yang dapat mendownload
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* STEP 3: HASIL DOWNLOAD (HANYA UNTUK NON-ADMIN) */}
                        {step === 3 && role !== 'admin' && (
                          <div className="animate-fade-in">
                            <div className="bg-green-50 p-6 rounded-xl shadow-md border-2 border-green-500 text-center mb-8 print:hidden">
                              <div className="text-4xl mb-2">✅</div>
                              <h2 className="text-2xl font-bold text-green-700 mb-2">Berhasil!</h2>
                              <p className="text-gray-600">Pembahasan siap. Jendela print akan terbuka otomatis. Pilih "Save as PDF" untuk menyimpannya.</p>
                              <button onClick={() => window.print()} className="mt-4 bg-green-600 text-white px-6 py-2 rounded font-bold">Buka Print Lagi</button>
                              <button onClick={() => { setStep(1); setSelectedQuestions([]); }} className="mt-4 ml-2 bg-gray-500 text-white px-6 py-2 rounded font-bold print:hidden">Kembali ke Pratinjau</button>
                            </div>

                            <div className="space-y-6">
                              {realQuestions.filter((q, idx) => idx < 5 || selectedQuestions.includes(q.number)).map(q => (
                                <div key={q.id} className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 print:border-b print:shadow-none print:rounded-none">
                                  <p className="font-bold text-lg text-gray-800 mb-3">{q.number}. {q.question}</p>
                                  {q.image_url && <img src={q.image_url} alt={`Gambar ${q.number}`} className="max-w-full h-auto max-h-[300px] object-contain rounded-lg mb-4 mx-auto border" />}
                                  
                                  {/* TAMPILAN PILIHAN A-D (HANYA DI SINI) */}
                                  <div className="mb-4 text-sm text-gray-700 space-y-2">
                                    <div className="flex items-start gap-2"><strong>A.</strong> <div>{q.option_a} {q.option_image_a && <img src={q.option_image_a} className="max-h-20 mt-1 rounded border"/>}</div></div>
                                    <div className="flex items-start gap-2"><strong>B.</strong> <div>{q.option_b} {q.option_image_b && <img src={q.option_image_b} className="max-h-20 mt-1 rounded border"/>}</div></div>
                                    <div className="flex items-start gap-2"><strong>C.</strong> <div>{q.option_c} {q.option_image_c && <img src={q.option_image_c} className="max-h-20 mt-1 rounded border"/>}</div></div>
                                    <div className="flex items-start gap-2"><strong>D.</strong> <div>{q.option_d} {q.option_image_d && <img src={q.option_image_d} className="max-h-20 mt-1 rounded border"/>}</div></div>
                                  </div>

                                  <div className="mb-4"><p className="text-sm text-green-700 font-bold mb-1">✅ Kunci Jawaban: {q.correct_option}</p></div>
                                  <div className="text-sm text-gray-700 bg-purple-50 p-4 rounded-lg leading-relaxed border border-purple-100 print:bg-white print:border-none print:p-0">
                                    <strong className="text-purple-800 block mb-1">Pembahasan:</strong> 
                                    {q.pembahasan_text || "Pembahasan belum tersedia."}
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}
              </>
            )}
          </div>
        )}
      </section>
    </main>
  )
}