import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { GoogleGenerativeAI } from '@google/generative-ai'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '')
const MAX_MATERI_CHARS = 200000 // ~50k tokens, aman untuk Free Tier

export async function POST(request: Request) {
  try {
    const { question_id, force_regenerate } = await request.json()
    if (!question_id) return NextResponse.json({ error: 'question_id required' }, { status: 400 })

    // 1. Cek cache (kecuali force_regenerate)
    if (!force_regenerate) {
      const { data: existing } = await supabaseAdmin
        .from('pembahasan')
        .select('text')
        .eq('question_id', question_id)
        .maybeSingle()
      if (existing) return NextResponse.json({ success: true, text: existing.text, source: 'cache' })
    }

    // 2. Ambil soal
    const { data: q } = await supabaseAdmin
      .from('questions')
      .select('question, option_a, option_b, option_c, option_d, correct_option')
      .eq('id', question_id)
      .single()
    if (!q) throw new Error('Soal tidak ditemukan')

    // 3. Ambil settings
    const { data: sett } = await supabaseAdmin
      .from('settings')
      .select('ai_mode, materi_content')
      .eq('id', 1)
      .single()

    const aiMode = sett?.ai_mode || 'default'
    let materiContent = sett?.materi_content || ''

    // Truncate materi jika terlalu panjang
    if (materiContent.length > MAX_MATERI_CHARS) {
      materiContent = materiContent.substring(0, MAX_MATERI_CHARS) + '\n\n[...materi dipotong karena terlalu panjang...]'
    }

    // 4. Build prompt berdasarkan mode
    const baseSoalInfo = `
Soal: ${q.question}
A. ${q.option_a}
B. ${q.option_b}
C. ${q.option_c}
D. ${q.option_d}
Kunci Jawaban: ${q.correct_option}`

    const baseInstruction = `Kamu adalah guru PAI SD. Jelaskan pembahasan menggunakan bahasa sederhana untuk anak usia 7-12 tahun sepanjang 2 paragraf. Gunakan konsep materi PAI Kelas 1-6 SD. Dilarang menggunakan istilah SMP/SMA. Penjelasan harus singkat dan langsung ke inti.`

    let prompt = ''

    if (aiMode === 'materi_strict' && materiContent) {
      prompt = `${baseInstruction}

=== MATERI PAI KELAS 1-6 SD (SUMBER SATU-SATUNYA) ===
${materiContent}
=== AKHIR MATERI ===
${baseSoalInfo}

INSTRUKSI KETAT:
1. Jawab HANYA berdasarkan materi di atas.
2. DILARANG menggunakan pengetahuan umum, Wikipedia, blog, atau sumber lain di luar materi ini.
3. Jika materi tidak mencukupi untuk membahas soal, tulis PERSIS: "Materi yang tersedia tidak cukup untuk membahas soal ini secara detail. Silakan perluas rujukan materi."
4. Jangan mengarang fakta yang tidak ada di materi.
5. Jelaskan mengapa jawaban ${q.correct_option} benar menurut materi.`

    } else if (aiMode === 'materi_expand' && materiContent) {
      prompt = `${baseInstruction}

=== MATERI PAI KELAS 1-6 SD (REFERENSI UTAMA) ===
${materiContent}
=== AKHIR MATERI ===
${baseSoalInfo}

INSTRUKSI:
1. Prioritaskan materi di atas sebagai sumber utama.
2. Jika materi kurang lengkap, kamu BOLEH merujuk pada sumber terpercaya dari:
   - Muhammadiyah (situs resmi: muhammadiyah.or.id)
   - Nahdlatul Ulama / NU (situs resmi: nu.or.id)
3. DILARANG merujuk ke sumber lain (Wikipedia, blog umum, media sosial, dll).
4. Jika merujuk sumber Muhammadiyah/NU, sebutkan organisasinya secara singkat.
5. Jika materi dan rujukan Muhammadiyah/NU tidak mencukupi, tulis PERSIS: "Materi yang tersedia tidak cukup untuk membahas soal ini secara detail."
6. Jelaskan mengapa jawaban ${q.correct_option} benar.`

    } else {
      // Mode default (tanpa materi)
      prompt = `${baseInstruction}
${baseSoalInfo}

Jelaskan mengapa jawaban ${q.correct_option} benar dengan bahasa anak SD.`
    }

    // 5. Panggil AI
    const model = genAI.getGenerativeModel({ model: 'gemini-1.5-flash' })
    const result = await model.generateContent(prompt)
    const text = result.response.text()

    // 6. Simpan cache
    await supabaseAdmin.from('pembahasan').upsert(
      { question_id, text },
      { onConflict: 'question_id' }
    )

    return NextResponse.json({ success: true, text, source: 'ai', mode: aiMode })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}