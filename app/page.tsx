'use client'
export const dynamic = 'force-dynamic'

import { useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'

export default function Home() {
  const [email, setEmail] = useState('')
  const [pass, setPass] = useState('')
  const [msg, setMsg] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const router = useRouter()

  async function submit(e: any) {
    e.preventDefault()
    setMsg('')
    setLoading(true)
    
    // 1. Proses Login
    const { error } = await supabase.auth.signInWithPassword({ email, password: pass })
    if (error) {
      setMsg(error.message)
      setLoading(false)
      return
    }
    
    try {
      // 2. PERBAIKAN DARURAT: Gunakan getSession (Baca cache lokal, tidak gampang timeout)
      const { data: { session } } = await supabase.auth.getSession()
      
      if (!session) {
        setMsg('Gagal mendapatkan sesi login. Koneksi terputus. Silakan klik Login lagi.')
        setLoading(false)
        return
      }
      
      // 3. Cek Role
      const { data: prof } = await supabase.from('profiles').select('role').eq('id', session.user.id).single()
      
      // 4. Pengalihan Halaman
      if (prof?.role && prof.role !== 'siswa') {
        router.push('/dashboard')
      } else {
        // Jika prof gagal dimuat (misal jaringan putus), tetap arahkan ke /exam.
        // (Halaman /exam punya pengecekan sendiri yang akan menendang admin/guru ke dashboard)
        router.push('/exam')
      }
    } catch (err) {
      // Fallback jika jaringan putus total saat mengecek profil
      router.push('/exam')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="max-w-sm mx-auto p-6 mt-20">
      <h1 className="text-2xl font-bold mb-6 text-center text-gray-800">Tryout PAI</h1>
      
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium mb-1 text-gray-700">Email</label>
          <input 
            className="border p-2 w-full rounded text-gray-900" 
            type="email" 
            placeholder="Masukkan email" 
            value={email} 
            onChange={e=>setEmail(e.target.value)} 
            required
            disabled={loading}
          />
        </div>
        
        <div>
          <label className="block text-sm font-medium mb-1 text-gray-700">Password</label>
          <div className="relative">
            <input 
              className="border p-2 w-full rounded pr-10 text-gray-900" 
              type={showPassword ? "text" : "password"}
              placeholder="Masukkan password" 
              value={pass} 
              onChange={e=>setPass(e.target.value)} 
              required
              disabled={loading}
            />
            <button 
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-2 top-1/2 transform -translate-y-1/2 text-gray-500 hover:text-gray-800 focus:outline-none"
            >
              {showPassword ? (
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-6 h-6">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
                </svg>
              )}
            </button>
          </div>
        </div>

        <button disabled={loading} className="bg-black hover:bg-gray-800 disabled:bg-gray-500 text-white p-2 w-full rounded font-bold mt-2 transition">
          {loading ? 'Memproses...' : 'Login'}
        </button>
      </form>

      {msg && <p className="text-red-600 mt-4 text-sm text-center bg-red-50 p-2 rounded">{msg}</p>}
      
      <p className="mt-8 text-center text-xs text-gray-500">
        Akun dibuat oleh panitia/guru. Hubungi pengawas jika Anda belum memiliki akun.
      </p>
    </main>
  )
}