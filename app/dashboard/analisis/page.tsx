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
  image_url?: string; 
  pembahasan_text?: string 
}

export default function AnalisisPembahasan() {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'analisis' | 'premium'>('analisis')
  
  // State Analisis
  const [data, setData] = useState<Analisis[]>([])
  const [loading, setLoading] = useState(true)
  const [role, setRole] = useState('')
  const [isGenerating, setIsGenerating] = useState<string | null>(null)

  // State Premium & Request
  const [isPremiumLocked, setIsPremiumLocked] = useState(true)
  const [exams, setExams] = useState<Exam[]>([])
  const [selectedExam, setSelectedExam] = useState<string>('')
  const [step, setStep] = useState(1)
  const [selectedQuestions, setSelectedQuestions] = useState<number[]>([])
  const [approvedQuestions, setApprovedQuestions] = useState<number[]>([])
  const [isRequesting, setIsRequesting] = useState(false)
  
  // State Data Soal Asli
  const [realQuestions, setRealQuestions] = useState<RealQuestion[]>([])
  const [loadingQuestions, setLoadingQuestions] = useState(false)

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

      const { data: prof } = await supabase.from('profiles').select('school, role').eq('id', user.id).single()
      if (!prof) return
      setRole(prof.role)

      let query;
      if (prof.role === 'pengawas' || prof.role === 'guru') {
        query = supabase.from('analisis_per_sekolah').select('*').eq('school', prof.school).order('nomor_soal')
      } else {
        query = supabase.from('analisis_butir_soal').select('*').order('nomor_soal')
      }
      
      const { data: aData } = await query
      if (aData) setData(aData)
      setLoading(false)
    }
    initData()
  }, [])

  // Fetch Soal Asli & Data Request ketika Paket TO berubah
  useEffect(() => {
    const fetchRealQuestionsAndRequests = async () => {
      if (!selectedExam) return
      setLoadingQuestions(true)
      
      const { data: { user } } = await supabase.auth.getUser()
      
      // Ambil soal
      const { data: qData } = await supabase.from('questions').select('*').eq('exam_id', selectedExam).order('number')
      const { data: pData } = await supabase.from('pembahasan').select('question_id, text')
      
      if (qData) {
        const mapped = qData.map(q => {
          const p = pData?.find(x => x.question_id === q.id)
          return { ...q, pembahasan_text: p ? p.text : null }
        })
        setRealQuestions(mapped)
      }

      // Ambil data request yang sudah di-approve oleh admin
      if (user) {
        const { data: reqData } = await supabase
          .from('premium_requests')
          .select('question_numbers, status')
          .eq('user_id', user.id)
          .eq('exam_id', selectedExam)
          .eq('status', 'approved')

        if (reqData) {
          // Gabungkan semua nomor soal yang sudah di-approve
          const allApproved = reqData.flatMap(r => r.question_numbers)
          setApprovedQuestions(allApproved)
        }
      }
      
      setLoadingQuestions(false)
      setSelectedQuestions([])
    }
    fetchRealQuestionsAndRequests()
  }, [selectedExam])

  const handleGenerateAI = async (q: RealQuestion) => {
    if (!confirm('Generate pembahasan menggunakan AI untuk soal ini?')) return
    setIsGenerating(q.id)
    try {
      await new Promise(resolve => setTimeout(resolve, 2000)) 
      const aiText = `Ini adalah teks pembahasan hasil AI untuk soal nomor ${q.number}.`
      const { error } = await supabase.from('pembahasan').upsert({ question_id: q.id, text: aiText }, { onConflict: 'question_id' })
      if (error) throw error
      setRealQuestions(prev => prev.map(item => item.id === q.id ? { ...item, pembahasan_text: aiText } : item))
    } catch (err: any) {
      alert('Gagal generate: ' + err.message)
    } finally {
      setIsGenerating(null)
    }
  }

  const handleAjukanPermintaan = async () => {
    if (selectedQuestions.length === 0) return
    setIsRequesting(true)
    
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    const { error } = await supabase.from('premium_requests').insert({
      user_id: user.id,
      exam_id: selectedExam,
      question_numbers: selectedQuestions,
      status: 'pending'
    })

    if (error) {
      alert('Gagal mengajukan permintaan: ' + error.message)
    } else {
      alert('Permintaan berhasil dikirim ke Admin. Silakan tunggu persetujuan.')
      setStep(3) // Lanjut ke halaman status
    }
    setIsRequesting(false)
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
    <main className="flex flex-col md:flex-row min-h-screen bg-gray-50">
      <aside className="w-full md:w-64 bg-white border-r shadow-sm p-4 flex flex-col gap-2 md:sticky md:top-0 md:h-screen z-10">
        <h2 className="font-bold text-xl mb-4 text-gray-800 border-b pb-2">Menu Analisis</h2>
        <button onClick={() => setActiveTab('analisis')} className={`text-left px-4 py-3 rounded-lg font-bold transition ${activeTab === 'analisis' ? 'bg-blue-600 text-white shadow-md' : 'hover:bg-gray-100 text-gray-700'}`}>📊 Analisis Soal</button>
        <button onClick={() => setActiveTab('premium')} className={`text-left px-4 py-3 rounded-lg font-bold transition ${activeTab === 'premium' ? 'bg-purple-600 text-white shadow-md' : 'hover:bg-gray-100 text-gray-700'}`}>✨ Pembahasan Premium</button>
        <div className="mt-auto pt-6 border-t mt-4">
          <button onClick={() => router.push('/dashboard')} className="w-full bg-gray-200 hover:bg-gray-300 px-4 py-2 rounded font-bold text-gray-700 transition">← Kembali</button>
        </div>
      </aside>

      <section className="flex-1 p-4 md:p-8">
        {activeTab === 'analisis' && (
          <div className="animate-fade-in">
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
            <h1 className="text-2xl font-bold mb-2 text-purple-800">Pembahasan Soal Premium</h1>
            <p className="text-gray-600 mb-6">Ajukan permintaan akses pembahasan kepada Admin.</p>
            
            {isPremiumLocked ? (
              <div className="bg-gray-100 border-2 border-dashed border-gray-400 p-12 rounded-xl text-center mt-8">
                <div className="text-6xl mb-4">🚧</div>
                <h2 className="text-2xl font-bold text-gray-700 mb-2">Dalam Pengembangan</h2>
                <p className="text-gray-500">Fitur Pembahasan Premium sedang disiapkan.</p>
              </div>
            ) : (
              <>
                <div className="bg-purple-50 p-5 rounded-xl border border-purple-200 mb-8 shadow-sm flex flex-col md:flex-row items-center justify-between">
                  <div>
                    <h3 className="font-bold text-purple-900 mb-1">Pilih Paket Try Out</h3>
                    <p className="text-sm text-purple-700">Pastikan Anda memilih paket yang benar.</p>
                  </div>
                  <select className="mt-3 md:mt-0 border-purple-400 border-2 p-3 rounded-lg font-bold text-purple-900 bg-white w-full md:w-auto" value={selectedExam} onChange={(e) => setSelectedExam(e.target.value)}>
                    {exams.map(ex => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
                  </select>
                </div>

                {loadingQuestions ? <p className="text-center text-gray-500 py-10">Memuat data soal...</p> : realQuestions.length === 0 ? <p className="text-center text-gray-500 py-10">Belum ada soal di paket ini.</p> : (
                  <>
                    {/* STEP 1: PREVIEW 5 SOAL ASLI */}
                    {step === 1 && (
                      <div className="space-y-4">
                        <div className="bg-yellow-50 border-l-4 border-yellow-500 p-4 mb-6 rounded">
                          <p className="font-bold text-yellow-800">Pratinjau 5 Soal Pertama</p>
                          <p className="text-sm text-yellow-700">Untuk melihat pembahasan soal lainnya, Anda harus mengajukan permintaan ke Admin.</p>
                        </div>
                        
                        {previewQuestions.map((q) => (
                          <div key={q.id} className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 hover:border-purple-300 transition">
                            <p className="font-bold text-lg text-gray-800 mb-3">{q.number}. {q.question}</p>
                            {q.image_url && <img src={q.image_url} alt={`Gambar ${q.number}`} className="max-w-full h-auto max-h-[300px] object-contain rounded-lg mb-4 mx-auto border" />}
                            <div className="mb-4"><p className="text-sm text-green-700 font-bold mb-1">✅ Kunci Jawaban: {q.correct_option}</p></div>
                            <div className="text-sm text-gray-700 bg-purple-50 p-4 rounded-lg leading-relaxed border border-purple-100">
                              <strong className="text-purple-800 block mb-1">Pembahasan:</strong> 
                              {q.pembahasan_text ? q.pembahasan_text : (
                                <div>
                                  <span className="text-red-500 italic">Pembahasan belum tersedia.</span>
                                  {(role === 'admin' || role === 'guru') && (
                                    <button onClick={() => handleGenerateAI(q)} disabled={isGenerating === q.id} className="ml-2 bg-purple-600 text-white px-2 py-1 rounded text-xs hover:bg-purple-700 disabled:opacity-50">
                                      {isGenerating === q.id ? 'Memproses...' : '✨ Generate AI'}
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        ))}
                        <div className="text-right mt-8">
                          <button onClick={() => setStep(2)} className="bg-purple-600 hover:bg-purple-700 text-white px-8 py-3 rounded-lg font-bold shadow-lg transition">Lanjut Pilih Soal →</button>
                        </div>
                      </div>
                    )}

                    {/* STEP 2: PILIH SOAL PREMIUM */}
                    {step === 2 && (
                      <div className="bg-white p-8 rounded-xl shadow-md border text-center">
                        <h2 className="text-2xl font-bold mb-2">Pilih Soal yang Ingin Dibuka</h2>
                        <p className="text-gray-600 mb-6">Pilih soal yang ingin Anda ajukan ke Admin.</p>
                        
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                          {premiumQuestions.map((q) => {
                            const isApproved = approvedQuestions.includes(q.number)
                            return (
                              <label key={q.id} className={`border-2 p-4 rounded-xl cursor-pointer flex flex-col items-center transition ${isApproved ? 'border-green-500 bg-green-50' : selectedQuestions.includes(q.number) ? 'border-purple-500 bg-purple-50' : 'border-gray-200 hover:border-purple-300'}`}>
                                <input type="checkbox" className="w-5 h-5 mb-2 accent-purple-600" checked={selectedQuestions.includes(q.number) || isApproved} disabled={isApproved} onChange={() => handleCheckboxChange(q.number)} />
                                <span className="font-bold text-gray-700">Soal {q.number}</span>
                                {isApproved && <span className="text-xs text-green-600 font-bold mt-1">✓ Disetujui</span>}
                              </label>
                            )
                          })}
                        </div>

                        <div className="bg-gray-50 p-6 rounded-xl border mb-8 flex flex-col md:flex-row justify-between items-center">
                          <span className="text-gray-600 font-bold text-lg mb-2 md:mb-0">Total Soal Dipilih:</span>
                          <span className="text-3xl font-bold text-purple-700">{selectedQuestions.length} Soal</span>
                        </div>

                        <div className="flex gap-3 justify-center">
                          <button onClick={() => setStep(1)} className="bg-gray-200 hover:bg-gray-300 px-6 py-3 rounded-lg font-bold text-gray-700 transition">Kembali</button>
                          <button onClick={handleAjukanPermintaan} disabled={selectedQuestions.length === 0 || isRequesting} className="bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white px-8 py-3 rounded-lg font-bold shadow-lg transition">
                            {isRequesting ? 'Mengirim...' : 'Ajukan Permintaan Akses'}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* STEP 3: HASIL PEMBAHASAN / STATUS */}
                    {step === 3 && (
                      <div className="animate-fade-in">
                        <div className="bg-blue-50 p-6 rounded-xl shadow-md border-2 border-blue-500 text-center mb-8">
                          <div className="text-4xl mb-2">⏳</div>
                          <h2 className="text-2xl font-bold text-blue-700 mb-2">Permintaan Terkirim</h2>
                          <p className="text-gray-600">Permintaan Anda sedang diproses oleh Admin. Halaman ini akan otomatis menampilkan pembahasan jika sudah disetujui.</p>
                          <button onClick={() => setStep(2)} className="mt-4 bg-blue-600 text-white px-6 py-2 rounded font-bold">Cek Status / Pilih Soal Lain</button>
                        </div>

                        <div className="space-y-4">
                          {premiumQuestions.filter(q => selectedQuestions.includes(q.number) || approvedQuestions.includes(q.number)).map(q => {
                            const isApproved = approvedQuestions.includes(q.number)
                            return (
                              <div key={q.id} className={`p-6 rounded-xl shadow-sm border ${isApproved ? 'border-green-300 bg-white' : 'border-gray-300 bg-gray-50 opacity-70'}`}>
                                <p className="font-bold text-lg text-gray-800 mb-3">{q.number}. {q.question}</p>
                                
                                {q.image_url && <img src={q.image_url} alt={`Gambar ${q.number}`} className="max-w-full h-auto max-h-[300px] object-contain rounded-lg mb-4 mx-auto border" />}

                                {isApproved ? (
                                  <>
                                    <div className="mb-4"><p className="text-sm text-green-700 font-bold mb-1">✅ Kunci Jawaban: {q.correct_option}</p></div>
                                    <div className="text-sm text-gray-700 bg-purple-50 p-4 rounded-lg leading-relaxed border border-purple-100">
                                      <strong className="text-purple-800 block mb-1">Pembahasan:</strong> 
                                      {q.pembahasan_text || "Pembahasan belum tersedia."}
                                    </div>
                                  </>
                                ) : (
                                  <div className="text-center py-4 bg-gray-200 rounded text-gray-500 font-bold">
                                    🔒 Menunggu Persetujuan Admin
                                  </div>
                                )}
                              </div>
                            )
                          })}
                        </div>
                      </div>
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