'use client'
export const dynamic = 'force-dynamic'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

type Profil = { id: string; full_name: string; sekolah: string; role: string; }

export default function ManajemenUser() {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'siswa' | 'pengawas'>('siswa')
  const [users, setUsers] = useState<Profil[]>([])
  const [sessions, setSessions] = useState<any[]>([])
  const [filterSekolah, setFilterSekolah] = useState('SEMUA')
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState('')
  const [text, setText] = useState('')
  const [editId, setEditId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editSchool, setEditSchool] = useState('')

  const loadData = useCallback(async () => {
    const roleFilter = activeTab === 'siswa' ? 'siswa' : 'pengawas'
    const { data: uData } = await supabase.from('profiles').select('*').eq('role', roleFilter).order('full_name')
    if (uData) setUsers(uData)
    
    const { data: sData } = await supabase.from('sessions').select('user_id, status')
    if (sData) setSessions(sData)
  }, [activeTab])

  useEffect(() => { loadData() }, [loadData])

  const handleImport = async () => {
    if (!text.trim()) return alert('Data kosong!')
    setLoading(true)

    // AMBIL TOKEN KEAMANAN
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) {
      alert('Sesi login habis. Silakan login ulang.')
      setLoading(false)
      return
    }

    const lines = text.trim().split('\n')
    const payload = lines.map(line => {
      const [full_name, sekolah, email, password] = line.split(',').map(s => s.trim())
      return { full_name, sekolah, email, password, role: activeTab }
    }).filter(u => u.email && u.password)

    try {
      const res = await fetch('/api/admin/create-users', {
        method: 'POST', 
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}` 
        }, 
        body: JSON.stringify({ users: payload })
      })
      const result = await res.json()
      alert(result.success ? `Berhasil: ${result.successCount} akun.` : `Gagal: ${result.error}`)
      setText('')
    } catch (err: any) {
      alert('Error sistem: ' + err.message)
    } finally {
      setLoading(false)
      loadData()
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Hapus akun ini permanen? Siswa tidak akan bisa login lagi.')) return
    setLoading(true)

    // AMBIL TOKEN KEAMANAN
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.access_token) {
      alert('Sesi login habis. Silakan login ulang.')
      setLoading(false)
      return
    }

    try {
      const res = await fetch('/api/admin/create-users', { 
        method: 'DELETE', 
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${session.access_token}` 
        }, 
        body: JSON.stringify({ userId: id, type: 'hapus' }) 
      })
      const result = await res.json()
      alert(result.success ? 'Akun berhasil dihapus permanen.' : `Gagal hapus: ${result.error}`)
    } catch (err: any) {
      alert('Error sistem: ' + err.message)
    }
    setLoading(false); loadData()
  }

  const handleResetSession = async (userId: string) => {
    const hasSession = sessions.some(s => s.user_id === userId)
    if (!hasSession) return alert('Tidak bisa reset karena siswa belum melakukan ujian.')
    if (!confirm('Reset sesi ujian? Siswa harus mengerjakan dari awal.')) return
    
    setLoading(true)
    const { error } = await supabase.from('sessions').delete().eq('user_id', userId)
    
    if (error) {
      alert(`Gagal reset: ${error.message}`)
    } else {
      alert('Sesi ujian berhasil direset.')
    }
    setLoading(false); loadData()
  }

  const saveEdit = async () => {
    await supabase.from('profiles').update({ full_name: editName, sekolah: editSchool }).eq('id', editId)
    setEditId(null); loadData()
  }

  const sortSchools = (a: string, b: string) => {
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
  }

  const uniqueSchools = Array.from(new Set(users.map(u => u.sekolah).filter(Boolean)))
  const daftarSekolah = ['SEMUA', ...uniqueSchools.sort(sortSchools)]
  const filteredUsers = filterSekolah === 'SEMUA' ? users : users.filter(u => u.sekolah === filterSekolah)

  return (
    <main className="p-6 max-w-6xl mx-auto">
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Manajemen Akun</h1>
        <button onClick={() => router.push('/dashboard')} className="bg-gray-200 hover:bg-gray-300 px-4 py-2 rounded font-medium">← Kembali ke Dashboard</button>
      </div>
      
      <div className="bg-blue-50 border border-blue-200 p-4 rounded-lg mb-6 text-sm text-blue-900">
        <h3 className="font-bold mb-2">💡 Panduan Tombol Aksi:</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong className="text-orange-600">Reset:</strong> Menghapus riwayat ujian siswa (nilai lama hilang, siswa bisa mengulang dari awal).</li>
          <li><strong className="text-blue-600">Edit:</strong> Memperbaiki salah ketik nama atau asal sekolah siswa.</li>
          <li><strong className="text-red-600">Hapus:</strong> Menghapus akun siswa secara permanen dari sistem.</li>
        </ul>
      </div>

      {editId && (
        <div className="bg-yellow-50 p-4 mb-6 rounded border border-yellow-300 shadow-sm">
          <h3 className="font-bold mb-2">Edit Akun</h3>
          <div className="flex flex-wrap gap-2">
            <input className="border p-2 rounded flex-1" value={editName} onChange={e => setEditName(e.target.value)} placeholder="Nama Lengkap" />
            <input className="border p-2 rounded flex-1" value={editSchool} onChange={e => setEditSchool(e.target.value)} placeholder="Asal Sekolah" />
            <button onClick={saveEdit} className="bg-blue-600 text-white px-6 py-2 rounded font-bold">Simpan</button>
            <button onClick={() => setEditId(null)} className="bg-gray-400 text-white px-4 py-2 rounded font-bold">Batal</button>
          </div>
        </div>
      )}

      <div className="flex border-b mb-6">
        <button 
          onClick={() => { setActiveTab('siswa'); setFilterSekolah('SEMUA'); }} 
          className={`px-6 py-3 font-bold text-lg transition ${activeTab === 'siswa' ? 'border-b-4 border-blue-600 text-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
        >
          Data Siswa ({activeTab === 'siswa' ? users.length : '...'})
        </button>
        <button 
          onClick={() => { setActiveTab('pengawas'); setFilterSekolah('SEMUA'); }} 
          className={`px-6 py-3 font-bold text-lg transition ${activeTab === 'pengawas' ? 'border-b-4 border-blue-600 text-blue-600' : 'text-gray-500 hover:text-gray-700'}`}
        >
          Data Pengawas ({activeTab === 'pengawas' ? users.length : '...'})
        </button>
      </div>

      <div className="bg-gray-50 p-6 rounded-lg border mb-6 shadow-sm">
        <h2 className="font-bold text-lg mb-2">Import Massal {activeTab === 'siswa' ? 'Siswa' : 'Pengawas'}</h2>
        <p className="text-sm text-gray-600 mb-3">Format: <strong>Nama Lengkap, Sekolah, Email, Password</strong> (Pisahkan dengan koma).</p>
        <textarea 
          className="w-full h-32 p-3 border rounded font-mono text-sm mb-3 focus:outline-none focus:border-blue-500" 
          value={text} 
          onChange={e => setText(e.target.value)} 
          placeholder="Contoh:&#10;Ahmad Fauzi, SDN 1 Wates, ahmad@test.com, rahasia123&#10;Budi Santoso, SDN 2 Wates, budi@test.com, rahasia123" 
        />
        <button 
          onClick={handleImport} 
          disabled={loading} 
          className="w-full md:w-64 bg-green-600 hover:bg-green-700 text-white py-3 rounded font-bold shadow transition"
        >
          {loading ? 'Memproses...' : 'Mulai Import'}
        </button>
      </div>

      <div>
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center mb-3 gap-2">
          <h2 className="font-bold text-lg">Daftar {activeTab === 'siswa' ? 'Siswa' : 'Pengawas'} Terdaftar</h2>
          {activeTab === 'siswa' && (
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium">Filter Sekolah:</label>
              <select className="border p-2 text-sm rounded bg-white" value={filterSekolah} onChange={e => setFilterSekolah(e.target.value)}>
                {daftarSekolah.map((s, i) => <option key={i} value={s}>{s}</option>)}
              </select>
            </div>
          )}
        </div>
        
        <div className="bg-white border rounded-lg shadow-sm overflow-hidden">
          <div className="max-h-[600px] overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-100 sticky top-0 shadow-sm z-10">
                <tr>
                  <th className="p-3 font-semibold w-12 text-center">No</th>
                  <th className="p-3 font-semibold">Nama Lengkap</th>
                  <th className="p-3 font-semibold">Asal Sekolah</th>
                  <th className="p-3 font-semibold text-center w-64">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u, index) => {
                  const hasSession = sessions.some(s => s.user_id === u.id)
                  return (
                    <tr key={u.id} className="border-b hover:bg-gray-50">
                      <td className="p-3 text-center text-gray-500">{index + 1}</td>
                      <td className="p-3 font-medium">{u.full_name}</td>
                      <td className="p-3 text-gray-600">{u.sekolah}</td>
                      <td className="p-3 text-center space-x-2">
                        {activeTab === 'siswa' && (
                          <button 
                            onClick={() => handleResetSession(u.id)} 
                            className={`font-medium text-xs px-3 py-1.5 rounded transition ${hasSession ? 'text-orange-700 bg-orange-100 hover:bg-orange-200' : 'text-gray-400 bg-gray-100 cursor-not-allowed'}`}
                            title={!hasSession ? "Siswa belum ujian" : "Reset ujian siswa"}
                          >
                            Reset
                          </button>
                        )}
                        <button 
                          onClick={() => { setEditId(u.id); setEditName(u.full_name); setEditSchool(u.sekolah); }} 
                          className="text-blue-700 font-medium text-xs bg-blue-100 hover:bg-blue-200 px-3 py-1.5 rounded transition"
                        >
                          Edit
                        </button>
                        <button 
                          onClick={() => handleDelete(u.id)} 
                          className="text-red-700 font-medium text-xs bg-red-100 hover:bg-red-200 px-3 py-1.5 rounded transition"
                        >
                          Hapus
                        </button>
                      </td>
                    </tr>
                  )
                })}
                {filteredUsers.length === 0 && (
                  <tr>
                    <td colSpan={4} className="p-8 text-center text-gray-500">
                      Belum ada data {activeTab} untuk ditampilkan.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </main>
  )
}