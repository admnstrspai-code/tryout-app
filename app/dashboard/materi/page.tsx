'use client'
export const dynamic = 'force-dynamic'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

export default function KelolaMateri() {
  const router = useRouter()
  const [aiMode, setAiMode] = useState('default')
  const [materiContent, setMateriContent] = useState('')
  const [materiFilename, setMateriFilename] = useState('')
  const [materiUpdated, setMateriUpdated] = useState<string | null>(null)
  const [uploading, setUploading] = useState(false)
  const [msg, setMsg] = useState('')
  const [loading, setLoading] = useState(true)

  const stripHtml = (html: string) => {
    return html
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
      .replace(/<head[^>]*>[\s\S]*?<\/head>/gi, '')
      .replace(/<nav[^>]*>[\s\S]*?<\/nav>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ')
      .trim()
  }

  useEffect(() => {
    const initData = async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return router.push('/')
      const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).single()
      if (!prof || prof.role !== 'admin') {
        alert('Hanya Super Admin yang bisa mengakses halaman ini.')
        return router.push('/dashboard')
      }

      const { data: sett } = await supabase.from('settings').select('ai_mode, materi_content, materi_filename, materi_updated_at').eq('id', 1).single()
      if (sett) {
        setAiMode(sett.ai_mode || 'default')
        setMateriContent(sett.materi_content || '')
        setMateriFilename(sett.materi_filename || '')
        setMateriUpdated(sett.materi_updated_at)
      }
      setLoading(false)
    }
    initData()
  }, [router])

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    
    // Reset input value agar bisa upload file yang sama 2x
    e.target.value = ''
    
    if (!file.name.toLowerCase().endsWith('.html') && !file.name.toLowerCase().endsWith('.htm')) {
      return alert('File harus berformat HTML (.html atau .htm)')
    }

    // === LOGIKA VERSIONING BY FILENAME ===
    if (materiFilename) {
      if (file.name === materiFilename) {
        // Nama SAMA → konfirmasi, lalu timpa
        const tglLama = materiUpdated ? new Date(materiUpdated).toLocaleString('id-ID') : '-'
        if (!confirm(
          `⚠️ KONFIRMASI UPDATE MATERI\n\n` +
          `Anda akan menimpa materi:\n` +
          `📄 ${materiFilename}\n` +
          `📅 Versi lama: ${tglLama}\n\n` +
          `File baru akan menggantikan sepenuhnya. Lanjutkan?`
        )) return
      } else {
        // Nama BEDA → tolak
        alert(
          `❌ NAMA FILE BERBEDA\n\n` +
          `Materi saat ini: "${materiFilename}"\n` +
          `File yang Anda upload: "${file.name}"\n\n` +
          `Sistem hanya mengizinkan update dengan nama file yang SAMA.\n\n` +
          `Pilihan Anda:\n` +
          `1. Rename file Anda menjadi "${materiFilename}" lalu upload ulang, ATAU\n` +
          `2. Klik tombol "🗑️ Hapus Materi" di bawah untuk mengganti dengan file baru.`
        )
        return
      }
    }

    setUploading(true)
    try {
      const htmlContent = await file.text()
      const plainText = stripHtml(htmlContent)

      if (plainText.length < 100) {
        alert('File HTML terlalu kecil atau tidak mengandung teks yang cukup.')
        setUploading(false)
        return
      }

      const { error } = await supabase.from('settings').update({
        materi_content: plainText,
        materi_filename: file.name,
        materi_updated_at: new Date().toISOString()
      }).eq('id', 1)

      if (error) throw error

      setMateriContent(plainText)
      setMateriFilename(file.name)
      setMateriUpdated(new Date().toISOString())
      setMsg(`✅ Materi "${file.name}" berhasil ${materiFilename ? 'diperbarui' : 'diupload'} (${plainText.length.toLocaleString()} karakter)`)
    } catch (err: any) {
      alert('Gagal upload: ' + err.message)
    }
    setUploading(false)
  }

  const handleSaveMode = async (mode: string) => {
    setAiMode(mode)
    const { error } = await supabase.from('settings').update({ ai_mode: mode }).eq('id', 1)
    if (error) alert('Gagal: ' + error.message)
    else {
      const modeText = mode === 'default' ? 'Default' : mode === 'materi_strict' ? 'Pembahasan Berdasar Materi' : 'Perluas Rujukan Materi'
      setMsg(`✅ Mode AI diubah menjadi: ${modeText}`)
    }
  }

  const handleDeleteMateri = async () => {
    if (!confirm(`Hapus materi "${materiFilename}"?\n\nAI akan kembali ke mode default. Anda bisa upload materi baru dengan nama apapun.`)) return
    await supabase.from('settings').update({ 
      materi_content: null, 
      materi_filename: null, 
      materi_updated_at: null, 
      ai_mode: 'default' 
    }).eq('id', 1)
    setMateriContent('')
    setMateriFilename('')
    setMateriUpdated(null)
    setAiMode('default')
    setMsg('✅ Materi dihapus, mode kembali ke default')
  }

  const handleClearCache = async () => {
    if (!confirm('Hapus semua cache pembahasan? Generate berikutnya akan memanggil AI ulang.')) return
    const { error } = await supabase.from('pembahasan').delete().neq('id', '00000000-0000-0000-0000-000000000000')
    if (error) alert('Gagal: ' + error.message)
    else setMsg('✅ Semua cache pembahasan dihapus.')
  }

  const isOverLimit = materiContent.length > 200000

  if (loading) return <p className="p-6 text-center">Memuat...</p>

  return (
    <main className="p-6 max-w-4xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-2xl font-bold">📚 Kelola Materi & Mode AI</h1>
          <p className="text-gray-500 text-sm">Atur sumber referensi untuk pembahasan AI</p>
        </div>
        <button onClick={() => router.push('/dashboard')} className="bg-gray-200 hover:bg-gray-300 px-4 py-2 rounded font-medium">← Kembali</button>
      </div>

      {msg && <div className="p-3 mb-4 bg-green-100 text-green-800 rounded border border-green-300">{msg}</div>}

      {/* PETUNJUK SISTEM VERSIONING */}
      <div className="bg-blue-50 border border-blue-200 p-4 rounded-lg mb-6 text-sm text-blue-900">
        <h3 className="font-bold mb-2">💡 Cara Update Materi:</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li>Upload file dengan <strong>nama file yang SAMA PERSIS</strong> → sistem akan otomatis menimpa versi lama.</li>
          <li>Jika nama file berbeda → upload akan <strong>ditolak</strong> (untuk mencegah salah ganti sumber).</li>
          <li>Untuk mengganti dengan nama file berbeda, klik <strong>"🗑️ Hapus Materi"</strong> dulu, baru upload file baru.</li>
        </ul>
      </div>

      {/* STEP 1: Upload Materi */}
      <div className="bg-white p-6 rounded-lg border shadow-sm mb-6">
        <h2 className="font-bold text-lg mb-3">1. Upload Materi PAI Kelas 1-6 (HTML)</h2>
        
        {materiFilename && (
          <div className="bg-blue-50 p-4 rounded mb-4 border border-blue-200">
            <p className="text-sm font-medium">📄 <strong>File aktif:</strong> <code className="bg-white px-2 py-0.5 rounded border">{materiFilename}</code></p>
            <p className="text-xs text-gray-600 mt-1">
              {materiContent.length.toLocaleString()} karakter
              {materiUpdated && ` · Diupdate: ${new Date(materiUpdated).toLocaleString('id-ID')}`}
            </p>
            {isOverLimit && (
              <p className="text-xs text-red-600 mt-2">⚠️ Materi melebihi 200.000 karakter. Akan dipotong otomatis saat generate AI.</p>
            )}
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="bg-yellow-100 text-yellow-800 text-xs font-bold px-3 py-1 rounded">🔒 Nama terkunci: harus "{materiFilename}" untuk update</span>
              <button onClick={handleDeleteMateri} className="text-red-600 text-xs font-bold underline hover:text-red-800">
                🗑️ Hapus Materi
              </button>
            </div>
          </div>
        )}

        <label className="block">
          <span className="text-sm font-medium text-gray-700 block mb-2">
            {materiFilename ? `Upload ulang "${materiFilename}" untuk update:` : 'Pilih file HTML materi:'}
          </span>
          <input 
            type="file" 
            accept=".html,.htm" 
            onChange={handleFileUpload} 
            disabled={uploading}
            className="block w-full text-sm text-gray-600 file:mr-4 file:py-2 file:px-4 file:rounded file:border-0 file:bg-blue-600 file:text-white file:font-bold hover:file:bg-blue-700 file:cursor-pointer cursor-pointer"
          />
        </label>
        {uploading && <p className="text-sm text-blue-600 mt-2">⏳ Memproses file...</p>}
        <p className="text-xs text-gray-500 mt-2">💡 Format: <code className="bg-gray-100 px-1 rounded">.html</code> atau <code className="bg-gray-100 px-1 rounded">.htm</code>. Tag script/style akan dihapus otomatis.</p>
      </div>

      {/* STEP 2: Pilih Mode AI */}
      <div className="bg-white p-6 rounded-lg border shadow-sm mb-6">
        <h2 className="font-bold text-lg mb-3">2. Pilih Mode AI</h2>
        <p className="text-sm text-gray-600 mb-4">Tentukan bagaimana AI menggunakan materi yang diupload.</p>

        <div className="space-y-3">
          <label className={`block p-4 border-2 rounded-lg cursor-pointer transition ${aiMode === 'default' ? 'border-blue-500 bg-blue-50' : 'border-gray-200 hover:border-gray-400'}`}>
            <div className="flex items-start gap-3">
              <input type="radio" name="ai_mode" value="default" checked={aiMode === 'default'} onChange={() => handleSaveMode('default')} className="mt-1" />
              <div className="flex-1">
                <strong className="block">Default (Tanpa Materi)</strong>
                <span className="text-sm text-gray-600">AI menggunakan pengetahuan umum PAI Kelas 1-6 SD. Materi yang diupload diabaikan.</span>
              </div>
            </div>
          </label>

          <label className={`block p-4 border-2 rounded-lg cursor-pointer transition ${aiMode === 'materi_strict' ? 'border-purple-500 bg-purple-50' : 'border-gray-200 hover:border-gray-400'} ${!materiContent ? 'opacity-50 cursor-not-allowed' : ''}`}>
            <div className="flex items-start gap-3">
              <input 
                type="radio" 
                name="ai_mode" 
                value="materi_strict" 
                checked={aiMode === 'materi_strict'} 
                onChange={() => materiContent ? handleSaveMode('materi_strict') : alert('Upload materi dulu')} 
                disabled={!materiContent} 
                className="mt-1" 
              />
              <div className="flex-1">
                <strong className="block">🔒 Pembahasan Berdasar Materi (Strict)</strong>
                <span className="text-sm text-gray-600">AI <strong>HANYA</strong> boleh menggunakan materi yang diupload. DILARANG mencari sumber lain.</span>
              </div>
            </div>
          </label>

          <label className={`block p-4 border-2 rounded-lg cursor-pointer transition ${aiMode === 'materi_expand' ? 'border-green-500 bg-green-50' : 'border-gray-200 hover:border-gray-400'} ${!materiContent ? 'opacity-50 cursor-not-allowed' : ''}`}>
            <div className="flex items-start gap-3">
              <input 
                type="radio" 
                name="ai_mode" 
                value="materi_expand" 
                checked={aiMode === 'materi_expand'} 
                onChange={() => materiContent ? handleSaveMode('materi_expand') : alert('Upload materi dulu')} 
                disabled={!materiContent} 
                className="mt-1" 
              />
              <div className="flex-1">
                <strong className="block">🔓 Perluas Rujukan Materi (Expand)</strong>
                <span className="text-sm text-gray-600">AI menggunakan materi utama. Jika kurang, boleh merujuk ke <strong>Muhammadiyah</strong> atau <strong>NU</strong>. Sumber lain DILARANG.</span>
              </div>
            </div>
          </label>
        </div>
      </div>

      {/* STEP 3: Cache Management */}
      <div className="bg-white p-6 rounded-lg border shadow-sm mb-6">
        <h2 className="font-bold text-lg mb-3">3. Manajemen Cache</h2>
        <p className="text-sm text-gray-600 mb-4">Setelah update materi atau ganti mode AI, hapus cache agar pembahasan lama di-generate ulang.</p>
        <button onClick={handleClearCache} className="bg-red-600 hover:bg-red-700 text-white px-6 py-2 rounded font-bold">
          🗑️ Hapus Semua Cache Pembahasan
        </button>
      </div>

      {/* STEP 4: Preview */}
      {materiContent && (
        <div className="bg-white p-6 rounded-lg border shadow-sm mb-6">
          <h2 className="font-bold text-lg mb-3">Preview Materi (Plain Text)</h2>
          <div className="bg-gray-50 p-4 rounded border max-h-64 overflow-y-auto text-sm text-gray-700 font-mono leading-relaxed">
            {materiContent.substring(0, 5000)}
            {materiContent.length > 5000 && (
              <p className="mt-3 text-gray-400 italic">
                ... (dan {(materiContent.length - 5000).toLocaleString()} karakter lagi)
              </p>
            )}
          </div>
        </div>
      )}
    </main>
  )
}