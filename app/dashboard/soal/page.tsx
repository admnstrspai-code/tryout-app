'use client'
export const dynamic = 'force-dynamic'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import * as XLSX from 'xlsx' // Import library Excel

type Soal = { id: string; number: number; question: string; option_a: string; option_b: string; option_c: string; option_d: string; correct_option: string; image_url?: string | null }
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
  const [uploading, setUploading] = useState(false)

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

  const handleSaveManual = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!selectedExamId) return alert('Pilih ujian')
    setLoading(true); setMsg('')

    let finalImageUrl = imageUrl

    if (imageFile) {
      setUploading(true)
      const compressed = await compressImage(imageFile)
      const fileName = `soal-${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`
      const { error: upError } = await supabase.storage.from('soal-images').upload(fileName, compressed)
      if (upError) { setMsg('Gagal upload: ' + upError.message); setLoading(false); setUploading(false); return }
      const { data: pubUrl } = supabase.storage.from('soal-images').getPublicUrl(fileName)
      finalImageUrl = pubUrl.publicUrl
      setUploading(false)
    }

    const payload = {
      exam_id: selectedExamId, number, question,
      option_a: optionA, option_b: optionB, option_c: optionC, option_d: optionD,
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

  // FUNGSI 1: UNTUK DOWNLOAD TEMPLATE EXCEL
  const downloadTemplate = () => {
    const ws = XLSX.utils.aoa_to_sheet([
      ["No", "Pertanyaan", "Pilihan A", "Pilihan B", "Pilihan C", "Pilihan D", "Kunci Jawaban"],
      [1, "Siapa presiden pertama Indonesia?", "Soekarno", "Soeharto", "Habibie", "Gus Dur", "A"],
      [2, "Ibu kota Jawa Barat adalah?", "Bandung", "Semarang", "Surabaya", "Jakarta", "A"]
    ])
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, "Template Soal")
    XLSX.writeFile(wb, "Template_Import_Soal.xlsx")
  }

  // FUNGSI 2: UNTUK MEMBACA FILE EXCEL YANG DIUPLOAD
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file || !selectedExamId) return
    
    setLoading(true)
    setMsg('Membaca file Excel...')

    const reader = new FileReader()
    reader.onload = async (evt) => {
      try {
        const buffer = evt.target?.result
        const wb = XLSX.read(buffer, { type: 'array' })
        const wsname = wb.SheetNames[0]
        const ws = wb.Sheets[wsname]
        
        // Mengubah Excel menjadi Array
        const data = XLSX.utils.sheet_to_json(ws, { header: 1 }) as any[][]

        // Proses data (lewati baris pertama karena itu header)
        const payloads = data.slice(1).flatMap((row) => {
          // Pastikan baris tidak kosong dan memiliki minimal 7 kolom
          if (row.length >= 7 && row[1]) {
            return [{
              exam_id: selectedExamId, 
              number: parseInt(row[0]) || 0,
              question: String(row[1]).trim(), 
              option_a: String(row[2] || '').trim(), 
              option_b: String(row[3] || '').trim(),
              option_c: String(row[4] || '').trim(), 
              option_d: String(row[5] || '').trim(), 
              correct_option: String(row[6] || '').trim().toUpperCase()
            }]
          }
          return []
        })

        if (payloads.length === 0) {
          setMsg('Gagal: Format Excel tidak sesuai atau data kosong.')
          setLoading(false)
          return
        }

        // Simpan ke Database
        const { error } = await supabase.from('questions').insert(payloads)
        
        if (error) {
          setMsg('Gagal import: ' + error.message)
        } else {
          setMsg(`Berhasil import ${payloads.length} soal dari Excel!`)
          loadData()
        }
      } catch (err) {
        console.error(err)
        setMsg('Gagal membaca file. Pastikan file berformat .xlsx atau .xls')
      } finally {
        setLoading(false)
        e.target.value = '' // Reset input file agar bisa upload file yang sama lagi
      }
    }
    reader.readAsArrayBuffer(file)
  }

  const handleGenerateAllPembahasan = async () => {
    if (role !== 'admin') return alert('Hanya Super Admin yang bisa generate massal.')
    if (!confirm('Generate pembahasan AI untuk SEMUA soal di paket ini? Proses ini mungkin memakan waktu.')) return

    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) {
      alert('Sesi login habis. Silakan login ulang.')
      return
    }

    setLoading(true); setMsg('Memproses AI... (jangan tutup halaman)')
    
    let successCount = 0
    let failCount = 0

    for (const q of questions) {
      try {
        const res = await fetch('/api/ai/pembahasan', { 
          method: 'POST', 
          headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${session.access_token}` 
          }, 
          body: JSON.stringify({ question_id: q.id }) 
        })
        if (res.ok) successCount++
        else failCount++
      } catch (e) { 
        console.error(e) 
        failCount++
      }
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
    setCorrectOption(q.correct_option); setImageUrl(q.image_url || ''); setImageFile(null)
    window.scrollTo(0, 0)
  }

  const resetForm = () => {
    setEditId(null); setQuestion(''); setOptionA(''); setOptionB(''); setOptionC(''); setOptionD(''); setCorrectOption('A')
    setImageUrl(''); setImageFile(null)
    if (questions.length > 0) setNumber(Math.max(...questions.map(q => q.number)) + 1)
  }

  return (
    <main className="p-6 max-w-5xl mx-auto">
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

      {msg && <div className="p-3 mb-4 bg-green-100 text-green-800 rounded font-medium border border-green-300">{msg}</div>}

      <div className="flex gap-2 mb-4">
        <button onClick={() => setActiveTab('manual')} className={`px-4 py-2 rounded font-medium ${activeTab === 'manual' ? 'bg-blue-600 text-white' : 'bg-gray-200'}`}>Input Manual</button>
        <button onClick={() => setActiveTab('excel')} className={`px-4 py-2 rounded font-medium ${activeTab === 'excel' ? 'bg-green-600 text-white' : 'bg-gray-200'}`}>Upload Excel</button>
      </div>

      {activeTab === 'manual' && (
        <form onSubmit={handleSaveManual} className="bg-white p-6 rounded-lg border space-y-4 mb-8">
          <h2 className="font-bold border-b pb-2">{editId ? '✏️ Edit Soal' : '➕ Tambah Soal'}</h2>
          <div className="grid grid-cols-2 gap-4">
            <div><label className="text-sm font-medium">No. Soal</label><input type="number" className="w-full border p-2 rounded" value={number} onChange={e => setNumber(parseInt(e.target.value))} required /></div>
            <div><label className="text-sm font-medium">Kunci</label><select className="w-full border p-2 rounded" value={correctOption} onChange={e => setCorrectOption(e.target.value)}><option>A</option><option>B</option><option>C</option><option>D</option></select></div>
          </div>
          <div><label className="text-sm font-medium">Pertanyaan</label><textarea className="w-full border p-2 rounded h-20" value={question} onChange={e => setQuestion(e.target.value)} required /></div>

          <div>
            <label className="text-sm font-medium block mb-1">Gambar Soal (Opsional, otomatis dikompres &lt;200KB)</label>
            <input type="file" accept="image/*" onChange={e => setImageFile(e.target.files?.[0] || null)} className="text-sm" />
            {imageUrl && <p className="text-xs text-green-600 mt-1">✅ Gambar sudah ada (biarkan kosong jika tidak ingin ganti)</p>}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <input className="border p-2 rounded" placeholder="Pilihan A" value={optionA} onChange={e => setOptionA(e.target.value)} required />
            <input className="border p-2 rounded" placeholder="Pilihan B" value={optionB} onChange={e => setOptionB(e.target.value)} required />
            <input className="border p-2 rounded" placeholder="Pilihan C" value={optionC} onChange={e => setOptionC(e.target.value)} required />
            <input className="border p-2 rounded" placeholder="Pilihan D" value={optionD} onChange={e => setOptionD(e.target.value)} required />
          </div>

          <div className="flex gap-2">
            <button type="submit" disabled={loading} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-3 rounded">{loading ? 'Menyimpan...' : (editId ? 'Simpan Perubahan' : 'Simpan Soal')}</button>
            {editId && <button type="button" onClick={resetForm} className="bg-gray-500 hover:bg-gray-600 text-white px-6 rounded">Batal</button>}
          </div>
        </form>
      )}

      {/* UI BARU UNTUK UPLOAD EXCEL & DOWNLOAD TEMPLATE */}
      {activeTab === 'excel' && (
        <div className="bg-white p-6 rounded-lg border mb-8 space-y-4">
          <div>
            <h3 className="font-bold text-lg mb-2">1. Download Template</h3>
            <p className="text-sm text-gray-600 mb-3">Gunakan template ini agar format Excel Anda sesuai dengan sistem.</p>
            <button onClick={downloadTemplate} className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded font-bold text-sm">
              ⬇️ Download Template Excel
            </button>
          </div>

          <hr className="my-4" />

          <div>
            <h3 className="font-bold text-lg mb-2">2. Upload File Excel</h3>
            <p className="text-sm text-gray-600 mb-3">Pilih file Excel (.xlsx / .xls) yang sudah diisi sesuai template.</p>
            <input 
              type="file" 
              accept=".xlsx, .xls" 
              onChange={handleFileUpload} 
              disabled={loading}
              className="block w-full text-sm text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:text-sm file:font-semibold file:bg-green-50 file:text-green-700 hover:file:bg-green-100 border p-2 rounded" 
            />
            {loading && <p className="text-sm text-blue-600 mt-2">Sedang memproses file, mohon tunggu...</p>}
          </div>
        </div>
      )}

      <div className="bg-white rounded-lg border overflow-hidden">
        <div className="p-4 bg-gray-50 border-b"><h2 className="font-bold">Daftar Soal ({questions.length})</h2></div>
        <table className="w-full text-left text-sm">
          <thead><tr className="bg-gray-100"><th className="p-3 w-12 text-center">No</th><th className="p-3">Pertanyaan</th><th className="p-3 w-16 text-center">Kunci</th><th className="p-3 w-16 text-center">Gambar</th><th className="p-3 w-32 text-center">Aksi</th></tr></thead>
          <tbody>
            {questions.map(q => (
              <tr key={q.id} className="border-b hover:bg-gray-50">
                <td className="p-3 text-center font-bold">{q.number}</td>
                <td className="p-3 truncate max-w-md">{q.question}</td>
                <td className="p-3 text-center font-bold text-blue-600">{q.correct_option}</td>
                <td className="p-3 text-center">{q.image_url ? '🖼️' : '-'}</td>
                <td className="p-3 text-center space-x-2">
                  <button onClick={() => handleEdit(q)} className="text-blue-600 font-medium hover:underline">Edit</button>
                  <button onClick={() => handleDelete(q.id)} className="text-red-600 font-medium hover:underline">Hapus</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  )
}