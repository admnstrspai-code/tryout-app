import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { GoogleGenAI } from '@google/genai'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// Inisialisasi dengan library baru
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' })

const MAX_MATERI_CHARS = 200000

export async function POST(request: Request) {
  try {
    const { question_id, force_regenerate } = await request.json()
    if (!question_id) return NextResponse.json({ success: false, error: 'question_id kosong' }, { status: 400 })

    // 1. Cek cache
    if (!force_regenerate) {
      const { data: existing } = await supabaseAdmin.from('pembahasan').select('text').eq('question_id', question_id).maybeSingle()
      if (existing) return NextResponse.json({ success: true, text: existing.text, source: 'cache' })
    }

    // 2. Ambil soal
    const { data: q, error: qError } = await supabaseAdmin
      .from('questions')
      .select('question, option_a, option_b, option_c, option_d, correct_option')
      .eq('id', question_id)
      .single()
      
    if (qError) {
      return NextResponse.json({ success: false, error: `Database error: ${qError.message}` }, { status: 500 })
    }
    if (!q) {
      return NextResponse.json({ success: false, error: `Soal dengan ID ${question_id} tidak ditemukan di database.` }, { status: 404 })
    }

    // 3. Ambil settings
    const { data: sett } = await supabaseAdmin.from('settings').select('ai_mode, materi_content').eq('id', 1).single()
    const aiMode = sett?.ai_mode || 'default'
    let materiContent = sett?.materi_content || ''
    if (materiContent.length > MAX_MATERI_CHARS) {
      materiContent = materiContent.substring(0, MAX_MATERI_CHARS) + '\n\n[...materi dipotong...]'
    }

    const baseSoalInfo = `Soal: ${q.question}\nA. ${q.option_a}\nB. ${q.option_b}\nC. ${q.option_c}\nD. ${q.option_d}\nKunci Jawaban: ${q.correct_option}`
    const baseInstruction = `Kamu adalah guru PAI SD. Jelaskan pembahasan menggunakan bahasa sederhana untuk anak usia 7-12 tahun sepanjang 2 paragraf. Gunakan konsep materi PAI Kelas 1-6 SD. Dilarang menggunakan istilah SMP/SMA. Penjelasan harus singkat dan langsung ke inti.`

    let prompt = ''

    if (aiMode === 'materi_strict' && materiContent) {
      prompt = `${baseInstruction}\n\n=== MATERI PAI KELAS 1-6 SD (SUMBER SATU-SATUNYA) ===\n${materiContent}\n=== AKHIR MATERI ===\n${baseSoalInfo}\n\nINSTRUKSI KETAT:\n1. Jawab HANYA berdasarkan materi di atas.\n2. DILARANG menggunakan pengetahuan umum atau sumber lain.\n3. Jika materi tidak mencukupi, tulis PERSIS: "Materi yang tersedia tidak cukup untuk membahas soal ini secara detail."\n4. Jelaskan mengapa jawaban ${q.correct_option} benar menurut materi.`
    } else if (aiMode === 'materi_expand' && materiContent) {
      prompt = `${baseInstruction}\n\n=== MATERI PAI KELAS 1-6 SD (REFERENSI UTAMA) ===\n${materiContent}\n=== AKHIR MATERI ===\n${baseSoalInfo}\n\nINSTRUKSI:\n1. Prioritaskan materi di atas.\n2. Jika kurang, boleh merujuk pada Muhammadiyah (muhammadiyah.or.id) atau NU (nu.or.id).\n3. DILARANG merujuk ke sumber lain.\n4. Jelaskan mengapa jawaban ${q.correct_option} benar.`
    } else {
      prompt = `${baseInstruction}\n${baseSoalInfo}\n\nJelaskan mengapa jawaban ${q.correct_option} benar dengan bahasa anak SD.`
    }

    // 4. Panggil AI dengan library baru dan model gemini-3.8-flash
    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash',
      contents: prompt,
    })
    
    const text = response.text

    // 5. Simpan cache
    await supabaseAdmin.from('pembahasan').upsert({ question_id, text }, { onConflict: 'question_id' })

    return NextResponse.json({ success: true, text, source: 'ai', mode: aiMode })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: `Sistem error: ${error.message}` }, { status: 500 })
  }
}