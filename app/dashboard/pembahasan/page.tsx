'use client'
export const dynamic = 'force-dynamic'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

export default function PembahasanPremium() {
  const router = useRouter()
  const [step, setStep] = useState(1) // 1: Preview, 2: Pilih, 3: Bayar, 4: Sukses

  return (
    <main className="p-6 max-w-4xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Pembahasan Soal Premium</h1>
        <button onClick={() => router.push('/dashboard')} className="bg-gray-200 px-4 py-2 rounded">← Kembali</button>
      </div>

      {step === 1 && (
        <div className="space-y-4">
          <div className="bg-yellow-50 border-l-4 border-yellow-500 p-4 mb-6">
            <p className="font-bold text-yellow-800">Pratinjau 5 Soal Pertama</p>
            <p className="text-sm">Akses penuh pembahasan (PDF) memerlukan biaya Rp 2.000/soal.</p>
          </div>
          {[1, 2, 3, 4, 5].map(i => (
            <div key={i} className="bg-white p-4 rounded shadow-sm border">
              <p className="font-bold mb-2">{i}. Soal Contoh Nomor {i}?</p>
              <p className="text-sm text-green-600 mb-1">Jawaban Benar: A</p>
              <p className="text-sm text-red-600">Jawaban Anda: B</p>
              <p className="mt-2 text-sm text-gray-700 bg-blue-50 p-2 rounded"><strong>Pembahasan:</strong> Ini adalah penjelasan sederhana untuk anak kelas 6 SD mengenai soal ini...</p>
            </div>
          ))}
          <div className="text-right mt-6">
            <button onClick={() => setStep(2)} className="bg-purple-600 text-white px-6 py-3 rounded font-bold shadow-lg">Buka Semua Pembahasan →</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="bg-white p-6 rounded shadow border text-center">
          <h2 className="text-xl font-bold mb-4">Pilih Soal yang Ingin Dibuka</h2>
          <p className="text-gray-600 mb-4">Harga: <strong>Rp 2.000 / Soal</strong></p>
          <div className="grid grid-cols-5 gap-4 mb-6">
            {[6, 7, 8, 9, 10].map(i => (
              <label key={i} className="border p-4 rounded cursor-pointer hover:bg-purple-50 flex flex-col items-center">
                <input type="checkbox" className="w-5 h-5 mb-2" />
                <span className="font-bold">Soal {i}</span>
              </label>
            ))}
          </div>
          <div className="text-lg font-bold mb-6">Total Tagihan: Rp 10.000</div>
          <button onClick={() => setStep(3)} className="bg-blue-600 text-white px-6 py-3 rounded font-bold">Lanjut ke Pembayaran</button>
        </div>
      )}

      {step === 3 && (
        <div className="bg-white p-6 rounded shadow border text-center">
          <h2 className="text-xl font-bold mb-4">Konfirmasi Pembayaran</h2>
          <p className="mb-4">Silakan transfer ke: <br/><strong>Bank BRI: 1234-5678-9012 (Panitia PAI)</strong></p>
          <p className="mb-4">Nominal tepat: <strong>Rp 10.000</strong></p>
          <div className="border-2 border-dashed p-8 rounded mb-4 text-gray-500">
            [ Area Upload Bukti Transfer ]
          </div>
          <button onClick={() => setStep(4)} className="bg-green-600 text-white px-6 py-3 rounded font-bold">Upload & Konfirmasi</button>
        </div>
      )}

      {step === 4 && (
        <div className="bg-green-50 p-8 rounded shadow border-2 border-green-500 text-center">
          <h2 className="text-2xl font-bold text-green-700 mb-4">Pembayaran Berhasil Diverifikasi!</h2>
          <p className="mb-6">File PDF pembahasan Anda sudah siap.</p>
          <button className="bg-green-600 text-white px-8 py-3 rounded font-bold shadow-lg">⬇️ Download Pembahasan (PDF)</button>
        </div>
      )}
    </main>
  )
}