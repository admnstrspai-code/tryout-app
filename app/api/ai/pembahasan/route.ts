import { NextResponse } from 'next/server'
import { supabase } from '@/lib/supabase'

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { question_id } = body

    if (!question_id) {
      return NextResponse.json({ success: false, error: 'ID Soal tidak ditemukan' }, { status: 400 })
    }

    // 1. Ambil soal dari database
    const { data: soal, error: errFetch } = await supabase
      .from('questions')
      .select('question, option_a, option_b, option_c, option_d, correct_option')
      .eq('id', question_id)
      .single()

    if (errFetch || !soal) {
      return NextResponse.json({ success: false, error: 'Soal tidak ditemukan di database' }, { status: 404 })
    }

    // 2. Siapkan prompt
    const prompt = `Berikan pembahasan singkat dan mudah dipahami untuk anak SD dari soal berikut:
    Soal: ${soal.question}
    A: ${soal.option_a}
    B: ${soal.option_b}
    C: ${soal.option_c}
    D: ${soal.option_d}
    Kunci Jawaban: ${soal.correct_option}
    Jelaskan mengapa jawaban tersebut benar dan mengapa yang lain salah.`

    // 3. Ambil API Key dari .env.local
    const apiKey = process.env.GEMINI_API_KEY
    
    if (!apiKey) {
       throw new Error('GEMINI_API_KEY tidak ditemukan di .env.local')
    }

    // 4. Panggil Google Gemini API (MENGGUNAKAN MODEL YANG DISARANKAN)
    const aiResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        contents: [{
          parts: [{ text: prompt }]
        }]
      })
    })

    const aiData = await aiResponse.json()
    
    if (aiData.error) {
        throw new Error(aiData.error.message || 'Gagal dari server Gemini')
    }

    // Ambil teks hasil dari format JSON Gemini
    const hasilPembahasan = aiData.candidates?.[0]?.content?.parts?.[0]?.text

    if (!hasilPembahasan) {
        throw new Error('Format respon AI tidak valid atau kosong')
    }

    // 5. Simpan ke tabel pembahasan
    const { error: errInsert } = await supabase
      .from('pembahasan')
      .upsert(
        { question_id: question_id, text: hasilPembahasan },
        { onConflict: 'question_id' } 
      )

    if (errInsert) {
      throw new Error('Gagal simpan ke database: ' + errInsert.message)
    }

    return NextResponse.json({ success: true, message: 'Pembahasan berhasil dibuat' })

  } catch (error: any) {
    console.error("Error API Pembahasan:", error.message)
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}