import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { GoogleGenAI } from '@google/genai'

const MAX_MATERI_CHARS = 200000

// FUNGSI KEAMANAN: Cek siapa yang memanggil API ini
// (Tambahkan parameter supabaseAdmin agar bisa digunakan di dalam fungsi ini)
async function getCallerRole(request: Request, supabaseAdmin: any): Promise<string | null> {
  const authHeader = request.headers.get('Authorization') || ''
  const token = authHeader.replace('Bearer ', '')
  if (!token) return null
  
  const { data: { user }, error } = await supabaseAdmin.auth.getUser(token)
  if (error || !user) return null
  
  const { data: prof } = await supabaseAdmin
    .from('profiles').select('role').eq('id', user.id).single()
  
  return prof?.role ?? null
}

export async function POST(request: Request) {
  try {
    // ✅ 1. PINDAHKAN INISIALISASI KE DALAM FUNGSI POST
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || '' })

    // 2. Cek Keamanan (Hanya Admin/Guru/Pengawas)
    // Panggil getCallerRole dengan menyertakan supabaseAdmin
    const callerRole = await getCallerRole(request, supabaseAdmin)
    const allowedRoles = ['admin', 'panitia', 'pengawas', 'guru']
    if (!callerRole || !allowedRoles.includes(callerRole)) {
      return NextResponse.json(
        { success: false, error: 'Akses ditolak. Hanya guru/admin yang bisa generate.' },
        { status: 403 }
      )
    }

    const { question_id, force_regenerate } = await request.json()
    if (!question_id) {
      return NextResponse.json({ success: false, error: 'question_id kosong' }, { status: 400 })
    }

    // 3. Cek cache
    if (!force_regenerate) {
      const { data: existing } = await supabaseAdmin
        .from('pembahasan').select('text').eq('question_id', question_id).maybeSingle()
      if (existing) return NextResponse.json({ success: true, text: existing.text, source: 'cache' })
    }

    // 4. Ambil soal
    const { data: q, error: qError } = await supabaseAdmin
      .from('questions')
      .select('question, option_a, option_b, option_c, option_d, correct_option')
      .eq('id', question_id)
      .single()

    if (qError) {
      return NextResponse.json({ success: false, error: `Database error: ${qError.message}` }, { status: 500 })
    }
    if (!q) {
      return NextResponse.json({ success: false, error: `Soal ID ${question_id} tidak ditemukan.` }, { status: 404 })
    }

    // 5. Ambil settings
    const { data: sett } = await supabaseAdmin
      .from('settings').select('ai_mode, materi_content').eq('id', 1).single()
    const aiMode = sett?.ai_mode || 'default'
    let materiContent = sett?.materi_content || ''
    if (materiContent.length > MAX_MATERI_CHARS) {
      materiContent = materiContent.substring(0, MAX_MATERI_CHARS) + '\n\n[...materi dipotong...]'
    }

    // 6. Build Prompt
    const baseSoalInfo = `Soal: ${q.question}\nA. ${q.option_a}\nB. ${q.option_b}\nC. ${q.option_c}\nD. ${q.option_d}\nKunci Jawaban: ${q.correct_option}`
    const baseInstruction = `Kamu adalah guru PAI SD. Jelaskan pembahasan menggunakan bahasa sederhana untuk anak usia 7-12 tahun sepanjang 2 paragraf. Gunakan konsep materi PAI Kelas 1-6 SD. Dilarang menggunakan istilah SMP/SMA. Penjelasan harus singkat dan langsung ke inti.`

    let prompt = ''

    if (aiMode === 'materi_strict' && materiContent) {
      prompt = `${baseInstruction}\n\n=== MATERI PAI KELAS 1-6 SD (SUMBER SATU-SATUNYA) ===\n${materiContent}\n=== AKHIR MATERI ===\n${baseSoalInfo}\n\nINSTRUKSI KETAT:\n1. Jawab HANYA berdasarkan materi di atas.\n2. DILARANG menggunakan pengetahuan umum atau sumber lain.\n3. Jika materi tidak mencukupi, tulis PERSIS: "Materi yang tersedia tidak cukup untuk membahas soal ini secara detail."\n4. Jangan mengarang fakta.\n5. Jelaskan mengapa jawaban ${q.correct_option} benar menurut materi.`
    } else if (aiMode === 'materi_expand' && materiContent) {
      prompt = `${baseInstruction}\n\n=== MATERI PAI KELAS 1-6 SD (REFERENSI UTAMA) ===\n${materiContent}\n=== AKHIR MATERI ===\n${baseSoalInfo}\n\nINSTRUKSI:\n1. Prioritaskan materi di atas.\n2. Jika kurang, boleh merujuk pada Muhammadiyah (muhammadiyah.or.id) atau NU (nu.or.id).\n3. DILARANG merujuk ke sumber lain.\n4. Jelaskan mengapa jawaban ${q.correct_option} benar.`
    } else {
      prompt = `${baseInstruction}\n${baseSoalInfo}\n\nJelaskan mengapa jawaban ${q.correct_option} benar dengan bahasa anak SD.`
    }

    // 7. Panggil AI
    const response = await ai.models.generateContent({
      model: 'gemini-3.8-flash', // Catatan: Pastikan nama model ini valid di API Google Gemini Anda
      contents: prompt,
    })

    const text = response.text
    if (!text || text.trim().length < 20) {
      return NextResponse.json({ success: false, error: 'AI tidak menghasilkan teks. Coba lagi.' }, { status: 502 })
    }

    // 8. Simpan cache
    const { error: cacheError } = await supabaseAdmin.from('pembahasan').upsert(
      { question_id, text }, { onConflict: 'question_id' }
    )
    if (cacheError) console.warn('Gagal simpan cache:', cacheError.message)

    return NextResponse.json({ success: true, text, source: 'ai', mode: aiMode })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: `Sistem error: ${error.message}` }, { status: 500 })
  }
}