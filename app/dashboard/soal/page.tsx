'use client'
export const dynamic = 'force-dynamic'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

type Soal = { 
  id: string; 
  number: number; 
  question: string; 
  option_a: string; 
  option_b: string; 
  option_c: string; 
  option_d: string; 
  option_image_a?: string | null;
  option_image_b?: string | null;
  option_image_c?: string | null;
  option_image_d?: string | null;
  correct_option: string; 
  image_url?: string | null 
}
type Exam = { id: string; title: string }

const compressImage = async (file: File): Promise<File> => {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.readAsDataURL(file)
    reader.onload = (event) => {
      const img = new Image()
      img.src = event.target?.result as string
      img.onload = () => {
        const canvas = document.createElement('canvas')
        const MAX_WIDTH = 800
        const scaleSize = Math.min(1, MAX_WIDTH / img.width)
        canvas.width = img.width * scaleSize
        canvas.height = img.height * scaleSize
        const ctx = canvas.getContext('2d')
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height)
        canvas.toBlob((blob) => {
          if (blob) resolve(new File([blob], file.name, { type: 'image/jpeg' }))
        }, 'image/jpeg', 0.7)
      }
    }
  })
}

export default function ManajemenSoal() {
  const router = useRouter()
  const [exams, setExams] = useState<Exam[]>([])
  const [selectedExamId, setSelectedExamId] = useState<string>('')
  const [questions, setQuestions] = useState<Soal[]>([])
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState('')
  const [activeTab, setActiveTab] = useState<'manual' | 'excel'>('manual')
  
  const [role, setRole] = useState('')

  const [editId, setEditId] = useState<string | null>(null)
  const [number, setNumber] = useState(1)
  const [question, setQuestion] = useState('')
  const [optionA, setOptionA] = useState('')
  const [optionB, setOptionB] = useState('')
  const [optionC, setOptionC] = useState('')
  const [optionD, setOptionD] = useState('')
  const [correctOption, setCorrectOption] = useState('A')
  
  const [imageUrl, setImageUrl] = useState<string>('')
  const [imageFile, setImageFile] = useState<File | null>(null)
  
  // State Gambar Pilihan
  const [optImgA, setOptImgA] = useState<string>('')
  const [optImgB, setOptImgB] = useState<string>('')
  const [optImgC, setOptImgC] = useState<string>('')
  const [optImgD, setOptImgD] = useState<string>('')
  
  const [optFileA, setOptFileA] = useState<File | null>(null)
  const [optFileB, setOptFileB] = useState<File | null>(null)
  const [optFileC, setOptFileC] = useState<File | null>(null)
  const [optFileD, setOptFileD] = useState<File | null>(null)

  const [uploading, setUploading] = useState(false)
  const [excelText, setExcelText] = useState('')

  useEffect(() => {
    const fetchExamsAndRole = async () => {
      const { data } = await supabase.from('exams').select('id, title').order('title')
      if (data && data.length > 0) { setExams(data); setSelectedExamId(data[0].id) }
      
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).single()
        if (prof) setRole(prof.role)
      }
    }
    fetchExamsAndRole()
  }, [])

  const loadData = useCallback(async () => {
    if (!selectedExamId) return
    const { data: qs } = await supabase.from('questions').select('*').eq('exam_id', selectedExamId).order('number')
    if (qs) {
      setQuestions(qs)
      if (qs.length > 0 && !editId) setNumber(Math.max(...qs.map(q => q.number)) + 1)
      else if (qs.length === 0) setNumber(1)
    }
  }, [selectedExamId, editId])

  useEffect(() => { loadData() }, [loadData])

  const handleSaveManual = async (e: any) => {
    e.preventDefault()
    if (!selectedExamId) return alert('Pilih ujian')
    setLoading(true); setMsg('')

    let finalImageUrl = imageUrl
    let finalOptImgA = optImgA
    let finalOptImgB = optImgB
    let finalOptImgC = optImgC
    let finalOptImgD = optImgD

    // Upload Gambar Utama Soal
    if (imageFile) {
      setUploading(true)
      const compressed = await compressImage(imageFile)
      const fileName = `soal-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`
      const { error: upError } = await supabase.storage.from('soal-images').upload(fileName, compressed)
      if (upError) { setMsg('Gagal upload gambar soal: ' + upError.message); setLoading(false); setUploading(false); return }
      const { data: pubUrl } = supabase.storage.from('soal-images').getPublicUrl(fileName)
      finalImageUrl = pubUrl.publicUrl
      setUploading(false)
    }

    // Upload Gambar Pilihan A, B, C, D (jika ada)
    const uploadOptionImg = async (file: File | null, prefix: string) => {
      if (!file) return null
      const compressed = await compressImage(file)
      const fileName = `opt-${prefix}-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`
      const { error } = await supabase.storage.from('soal-images').upload(fileName, compressed)
      if (error) return null
      const { data } = supabase.storage.from('soal-images').getPublicUrl(fileName)
      return data.publicUrl
    }

    if (optFileA) { const url = await uploadOptionImg(optFileA, 'A'); if (url) finalOptImgA = url }
    if (optFileB) { const url = await uploadOptionImg(optFileB, 'B'); if (url) finalOptImgB = url }
    if (optFileC) { const url = await uploadOptionImg(optFileC, 'C'); if (url) finalOptImgC = url }
    if (optFileD) { const url = await uploadOptionImg(optFileD, 'D'); if (url) finalOptImgD = url }

    const payload = {
      exam_id: selectedExamId, number, question,
      option_a: optionA, option_b: optionB, option_c: optionC, option_d: optionD,
      option_image_a: finalOptImgA || null,
      option_image_b: finalOptImgB || null,
      option_image_c: finalOptImgC || null,
      option_image_d: finalOptImgD || null,
      correct_option: correctOption, image_url: finalImageUrl || null
    }

    let errorObj = null
    if (editId) {
      const { error } = await supabase.from('questions').update(payload).eq('id', editId)
      errorObj = error
    } else {
      const { error } = await supabase.from('questions').insert(payload)
      errorObj = error
    }

    if (errorObj) {
      setMsg(`Gagal menyimpan: ${errorObj.message}`)
    } else {
      setMsg(editId ? 'Soal diperbarui!' : 'Soal disimpan!')
      resetForm(); loadData()
    }
    setLoading(false)
  }

  const handleSaveExcel = async () => {
    if (!selectedExamId || !excelText.trim()) return
    setLoading(true)
    const lines = excelText.trim().split('\n')
    
    // PERBAIKAN TYPESCRIPT DI SINI
    const payloads = lines.map(line => {
      const cols = line.split('\t')
      if (cols.length >= 7) {
        return {
          exam_id: selectedExamId, 
          number: parseInt(cols[0].trim()),
          question: cols[1].trim(), 
          option_a: cols[2].trim(), 
          option_b: cols[3].trim(),
          option_c: cols[4].trim(), 
          option_d: cols[5].trim(), 
          correct_option: cols[6].trim().toUpperCase()
        }
      }
      return null // Kembalikan null jika format salah
    }).filter((item): item is NonNullable<typeof item> => item !== null)

    if (payloads.length === 0) { 
      setMsg('Format salah atau tidak ada data valid'); 
      setLoading(false); 
      return 
    }
    
    const { error } = await supabase.from('questions').insert(payloads)
    setMsg(error ? error.message : `Berhasil import ${payloads.length} soal!`)
    setExcelText(''); 
    loadData(); 
    setLoading(false)
  }

  const handleGenerateAllPembahasan = async () => {
    if (role !== 'admin') return alert('Hanya Super Admin yang bisa generate massal.')
    if (!confirm('Generate pembahasan AI untuk SEMUA soal di paket ini? Proses ini mungkin memakan waktu.')) return

    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) { alert('Sesi login habis.'); return }

    setLoading(true); setMsg('Memproses AI... (jangan tutup halaman)')
    let successCount = 0, failCount = 0

    for (const q of questions) {
      try {
        const res = await fetch('/api/ai/pembahasan', { 
          method: 'POST', 
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${session.access_token}` }, 
          body: JSON.stringify({ question_id: q.id }) 
        })
        if (res.ok) successCount++; else failCount++
      } catch (e) { console.error(e); failCount++ }
    }
    setMsg(`Selesai! ${successCount} berhasil, ${failCount} gagal.`)
    setLoading(false)
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Hapus soal?')) return
    await supabase.from('questions').delete().eq('id', id); loadData()
  }

  const handleEdit = (q: Soal) => {
    setActiveTab('manual'); setEditId(q.id); setNumber(q.number); setQuestion(q.question)
    setOptionA(q.option_a); setOptionB(q.option_b); setOptionC(q.option_c); setOptionD(q.option_d)
    setCorrectOption(q.correct_option); setImageUrl(q.image_url || '')
    
    setOptImgA(q.option_image_a || ''); setOptImgB(q.option_image_b || '')
    setOptImgC(q.option_image_c || ''); setOptImgD(q.option_image_d || '')
    
    setImageFile(null); setOptFileA(null); setOptFileB(null); setOptFileC(null); setOptFileD(null)
    window.scrollTo(0, 0)
  }

  const resetForm = () => {
    setEditId(null); setQuestion(''); setOptionA(''); setOptionB(''); setOptionC(''); setOptionD(''); setCorrectOption('A')
    setImageUrl(''); setImageFile(null)
    setOptImgA(''); setOptImgB(''); setOptImgC(''); setOptImgD('')
    setOptFileA(null); setOptFileB(null); setOptFileC(null); setOptFileD(null)
    if (questions.length > 0) setNumber(Math.max(...questions.map(q => q.number)) + 1)
  }

  return (
    <main className="p-3 md:p-6 max-w-5xl mx-auto">
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Manajemen Soal</h1>
        <button onClick={() => router.push('/dashboard')} className="bg-gray-200 hover:bg-gray-300 px-4 py-2 rounded font-medium">← Kembali</button>
      </div>

      <div className="bg-white p-4 rounded-lg shadow-sm border mb-6 flex flex-col md:flex-row gap-3 items-center">
        <label className="font-bold text-sm">Pilih Paket Ujian:</label>
        <select className="flex-1 border-2 border-blue-500 p-2 rounded font-medium" value={selectedExamId} onChange={e => setSelectedExamId(e.target.value)}>
          {exams.map(ex => <option key={ex.id} value={ex.id}>{ex.title}</option>)}
        </select>
        
        {role === 'admin' && (
          <button onClick={handleGenerateAllPembahasan} disabled={loading || questions.length === 0} className="bg-purple-600 hover:bg-purple-700 text-white px-4 py-2 rounded font-bold text-sm disabled:opacity-50">
            ✨ Generate Semua Pembahasan
          </button>
        )}
      </div>

      {msg && <div className="p-3 mb-4 bg-green-100 text-green-800 rounded">{msg}</div>}

      <div className="flex gap-2 mb-4">
        <button onClick={() => setActiveTab('manual')} className={`px-4 py-2 rounded font-medium ${activeTab === 'manual' ? 'bg-blue-600 text-white' : 'bg-gray-200'}`}>Input Manual</button>
        <button onClick={() => setActiveTab('excel')} className={`px-4 py-2 rounded font-medium ${activeTab === 'excel' ? 'bg-green-600 text-white' : 'bg-gray-200'}`}>Import Excel</button>
      </div>

      {activeTab === 'manual' && (
        <form onSubmit={handleSaveManual} className="bg-white p-6 rounded-lg border space-y-4 mb-8">
          <h2 className="font-bold border-b pb-2">{editId ? '✏️ Edit Soal' : '➕ Tambah Soal'}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label className="text-sm font-medium">No. Soal</label><input type="number" className="w-full border p-2 rounded" value={number} onChange={e => setNumber(parseInt(e.target.value))} required /></div>
            <div><label className="text-sm font-medium">Kunci</label><select className="w-full border p-2 rounded" value={correctOption} onChange={e => setCorrectOption(e.target.value)}><option>A</option><option>B</option><option>C</option><option>D</option></select></div>
          </div>
          <div><label className="text-sm font-medium">Pertanyaan</label><textarea className="w-full border p-2 rounded h-20" value={question} onChange={e => setQuestion(e.target.value)} required /></div>

          <div>
            <label className="text-sm font-medium block mb-1">Gambar Utama Soal (Opsional)</label>
            <input type="file" accept="image/*" onChange={e => setImageFile(e.target.files?.[0] || null)} className="text-sm" />
            {imageUrl && <p className="text-xs text-green-600 mt-1">✅ Gambar sudah ada</p>}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border p-4 rounded bg-gray-50">
            {/* Pilihan A */}
            <div className="space-y-1">
              <input className="border p-2 rounded w-full" placeholder="Teks Pilihan A (opsional jika ada gambar)" value={optionA} onChange={e => setOptionA(e.target.value)} />
              <input type="file" accept="image/*" onChange={e => setOptFileA(e.target.files?.[0] || null)} className="text-xs w-full" />
              {optImgA && <img src={optImgA} alt="Opsi A" className="h-10 object-contain mt-1" />}
            </div>
            {/* Pilihan B */}
            <div className="space-y-1">
              <input className="border p-2 rounded w-full" placeholder="Teks Pilihan B" value={optionB} onChange={e => setOptionB(e.target.value)} />
              <input type="file" accept="image/*" onChange={e => setOptFileB(e.target.files?.[0] || null)} className="text-xs w-full" />
              {optImgB && <img src={optImgB} alt="Opsi B" className="h-10 object-contain mt-1" />}
            </div>
            {/* Pilihan C */}
            <div className="space-y-1">
              <input className="border p-2 rounded w-full" placeholder="Teks Pilihan C" value={optionC} onChange={e => setOptionC(e.target.value)} />
              <input type="file" accept="image/*" onChange={e => setOptFileC(e.target.files?.[0] || null)} className="text-xs w-full" />
              {optImgC && <img src={optImgC} alt="Opsi C" className="h-10 object-contain mt-1" />}
            </div>
            {/* Pilihan D */}
            <div className="space-y-1">
              <input className="border p-2 rounded w-full" placeholder="Teks Pilihan D" value={optionD} onChange={e => setOptionD(e.target.value)} />
              <input type="file" accept="image/*" onChange={e => setOptFileD(e.target.files?.[0] || null)} className="text-xs w-full" />
              {optImgD && <img src={optImgD} alt="Opsi D" className="h-10 object-contain mt-1" />}
            </div>
          </div>
          <p className="text-xs text-gray-500">*Catatan: Jika Bapak/Ibu hanya mengunggah gambar tanpa teks pada pilihan, siswa tetap bisa memilih gambar tersebut.</p>

          <div className="flex gap-2">
            <button type="submit" disabled={loading || uploading} className="flex-1 bg-blue-600 text-white font-bold py-3 rounded">{loading || uploading ? 'Menyimpan...' : (editId ? 'Simpan Perubahan' : 'Simpan Soal')}</button>
            {editId && <button type="button" onClick={resetForm} className="bg-gray-500 text-white px-6 rounded">Batal</button>}
          </div>
        </form>
      )}

      {activeTab === 'excel' && (
        <div className="bg-white p-6 rounded-lg border mb-8">
          <p className="text-sm mb-2">Format: No | Pertanyaan | A | B | C | D | Kunci (Pisahkan dengan Tab, copy dari Excel)</p>
          <textarea className="w-full border p-3 rounded h-48 font-mono text-sm mb-3" value={excelText} onChange={e => setExcelText(e.target.value)} placeholder="5&#9;Sifat wajib...&#9;A&#9;B&#9;C&#9;D&#9;C" />
          <button onClick={handleSaveExcel} disabled={loading} className="w-full bg-green-600 text-white font-bold py-3 rounded">Mulai Import</button>
        </div>
      )}

      <div className="bg-white rounded-lg border overflow-hidden">
        <div className="p-4 bg-gray-50 border-b"><h2 className="font-bold">Daftar Soal ({questions.length})</h2></div>
        <table className="w-full text-left text-sm">
          <thead><tr className="bg-gray-100"><th className="p-3 w-12 text-center">No</th><th className="p-3">Pertanyaan</th><th className="p-3 w-16 text-center">Kunci</th><th className="p-3 w-16 text-center">Gambar</th><th className="p-3 w-32 text-center">Aksi</th></tr></thead>
          <tbody>
            {questions.map(q => (
              <tr key={q.id} className="border-b">
                <td className="p-3 text-center font-bold">{q.number}</td>
                <td className="p-3 truncate max-w-md">{q.question}</td>
                <td className="p-3 text-center font-bold text-blue-600">{q.correct_option}</td>
                <td className="p-3 text-center">{q.image_url ? '🖼️' : '-'}</td>
                <td className="p-3 text-center space-x-2">
                  <button onClick={() => handleEdit(q)} className="text-blue-600 font-medium">Edit</button>
                  <button onClick={() => handleDelete(q.id)} className="text-red-600 font-medium">Hapus</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  )
}