'use client'
export const dynamic = 'force-dynamic'

import { useState, useEffect, useCallback } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

type Profil = { id: string; full_name: string; sekolah: string; role: string; email?: string }

export default function ManajemenUser() {
  const router = useRouter()
  const [activeTab, setActiveTab] = useState<'siswa' | 'pengawas'>('siswa')
  const [users, setUsers] = useState<Profil[]>([])
  const [filterSekolah, setFilterSekolah] = useState('SEMUA')
  const [loading, setLoading] = useState(false)
  const [msg, setMsg] = useState('')
  
  const [text, setText] = useState('')
  const [editId, setEditId] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editSchool, setEditSchool] = useState('')

  const loadData = useCallback(async () => {
    const roleFilter = activeTab === 'siswa' ? 'siswa' : 'pengawas'
    const { data } = await supabase.from('profiles').select('*').eq('role', roleFilter).order('full_name')
    if (data) setUsers(data)
  }, [activeTab])

  useEffect(() => { loadData() }, [loadData])

    const handleImport = async () => {
    if (!text.trim()) return alert('Data kosong!')
    setLoading(true)
    const lines = text.trim().split('\n')
    const payload = lines.map(line => {
      const [full_name, sekolah, email, password] = line.split(',').map(s => s.trim())
      return { full_name, sekolah, email, password }
    }).filter(u => u.email && u.password)

    const res = await fetch('/api/admin/create-users', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ users: payload })
    })
    const result = await res.json()
    
    if (result.success) {
      if (result.errors && result.errors.length > 0) {
        alert(`Berhasil: ${result.successCount} akun. Gagal: ${result.errors.length}.\n\nError:\n${result.errors.join('\n')}`)
        setMsg(`Berhasil: ${result.successCount}, Gagal: ${result.errors.length}`)
      } else {
        setMsg(`Berhasil membuat ${result.successCount} akun.`)
      }
    } else {
      setMsg(`Gagal: ${result.error}`)
    }
    
    setText('')
    setLoading(false)
    loadData()
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Hapus akun ini permanen? Siswa tidak akan bisa login lagi.')) return
    setLoading(true)
    await fetch('/api/admin/create-users', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: id }) })
    setLoading(false)
    loadData()
  }

  const handleResetSession = async (userId: string) => {
    if (!confirm('Reset sesi ujian user ini? Dia harus mengerjakan dari awal dan nilai lamanya akan hilang.')) return
    await supabase.from('sessions').delete().eq('user_id', userId)
    alert('Sesi berhasil direset.')
  }

  const handleEdit = (u: Profil) => {
    setEditId(u.id)
    setEditName(u.full_name)
    setEditSchool(u.sekolah)
  }

  const saveEdit = async () => {
    await supabase.from('profiles').update({ full_name: editName, sekolah: editSchool }).eq('id', editId)
    setEditId(null)
    loadData()
  }

  const daftarSekolah = ['SEMUA', ...Array.from(new Set(users.map(u => u.sekolah).filter(Boolean)))]
  const filteredUsers = filterSekolah === 'SEMUA' ? users : users.filter(u => u.sekolah === filterSekolah)

  return (
    <main className="p-6 max-w-6xl mx-auto">
      <div className="flex justify-between items-center mb-4">
        <h1 className="text-2xl font-bold">Manajemen Akun</h1>
        <button onClick={() => router.push('/dashboard')} className="bg-gray-200 hover:bg-gray-300 px-4 py-2 rounded font-medium">← Kembali ke Dashboard</button>
      </div>

      {/* KOTAK PANDUAN TOMBOL */}
      <div className="bg-blue-50 border border-blue-200 p-4 rounded-lg mb-6 text-sm text-blue-900">
        <h3 className="font-bold mb-2">💡 Panduan Tombol Aksi:</h3>
        <ul className="list-disc pl-5 space-y-1">
          <li><strong className="text-orange-600">Reset:</strong> Menghapus riwayat ujian siswa. Gunakan jika siswa ingin mengulang ujian dari awal (nilai lama akan hilang).</li>
          <li><strong className="text-blue-600">Edit:</strong> Memperbaiki salah ketik nama atau asal sekolah siswa.</li>
          <li><strong className="text-red-600">Hapus:</strong> Menghapus akun siswa secara permanen dari sistem. Gunakan untuk akun ganda atau batal ikut ujian.</li>
        </ul>
      </div>

      {msg && <div className="p-3 mb-4 bg-green-100 text-green-800 rounded">{msg}</div>}

      {editId && (
        <div className="bg-yellow-50 p-4 mb-4 rounded border border-yellow-300">
          <h3 className="font-bold mb-2">Edit Akun</h3>
          <input className="border p-2 rounded mr-2" value={editName} onChange={e => setEditName(e.target.value)} placeholder="Nama" />
          <input className="border p-2 rounded mr-2" value={editSchool} onChange={e => setEditSchool(e.target.value)} placeholder="Sekolah" />
          <button onClick={saveEdit} className="bg-blue-600 text-white px-4 py-2 rounded">Simpan</button>
          <button onClick={() => setEditId(null)} className="ml-2 text-red-600 font-medium">Batal</button>
        </div>
      )}

      <div className="flex border-b mb-4">
        <button onClick={() => setActiveTab('siswa')} className={`px-4 py-2 font-bold ${activeTab === 'siswa' ? 'border-b-4 border-blue-600 text-blue-600' : 'text-gray-500'}`}>Data Siswa</button>
        <button onClick={() => setActiveTab('pengawas')} className={`px-4 py-2 font-bold ${activeTab === 'pengawas' ? 'border-b-4 border-blue-600 text-blue-600' : 'text-gray-500'}`}>Data Pengawas</button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* KIRI: FORM IMPORT */}
        <div className="bg-gray-50 p-4 rounded border h-fit">
          <h2 className="font-bold mb-2">Import Massal {activeTab === 'siswa' ? 'Siswa' : 'Pengawas'}</h2>
          <p className="text-xs text-gray-600 mb-2">Format: Nama, Sekolah, Email, Password</p>
          <textarea className="w-full h-40 p-2 border rounded font-mono text-sm mb-2" value={text} onChange={e => setText(e.target.value)} placeholder="Ahmad, SDN 1, ahmad@test.com, rahasia123" />
          <button onClick={handleImport} disabled={loading} className="w-full bg-green-600 text-white py-2 rounded font-bold">{loading ? 'Memproses...' : 'Mulai Import'}</button>
        </div>

        {/* KANAN: TABEL DATA */}
        <div>
          <div className="flex justify-between items-center mb-2">
            <h2 className="font-bold">Daftar {activeTab === 'siswa' ? 'Siswa' : 'Pengawas'}</h2>
            {activeTab === 'siswa' && (
              <select className="border p-1 text-sm rounded" value={filterSekolah} onChange={e => setFilterSekolah(e.target.value)}>
                {daftarSekolah.map((s, i) => <option key={i} value={s}>{s}</option>)}
              </select>
            )}
          </div>
          <div className="bg-white border rounded max-h-96 overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-100 sticky top-0">
                <tr><th className="p-2">Nama</th><th className="p-2">Sekolah</th><th className="p-2 text-center">Aksi</th></tr>
              </thead>
              <tbody>
                {filteredUsers.map(u => (
                  <tr key={u.id} className="border-b">
                    <td className="p-2">{u.full_name}</td>
                    <td className="p-2">{u.sekolah}</td>
                    <td className="p-2 text-center space-x-1">
                      {activeTab === 'siswa' && <button onClick={() => handleResetSession(u.id)} className="text-orange-600 font-medium text-xs bg-orange-100 px-2 py-1 rounded">Reset</button>}
                      <button onClick={() => handleEdit(u)} className="text-blue-600 font-medium text-xs bg-blue-100 px-2 py-1 rounded">Edit</button>
                      <button onClick={() => handleDelete(u.id)} className="text-red-600 font-medium text-xs bg-red-100 px-2 py-1 rounded">Hapus</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </main>
  )
}