import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

export async function DELETE(request: Request) {
  try {
    // 1. Cek token login dari header
    const authHeader = request.headers.get('Authorization')
    const token = authHeader?.replace('Bearer ', '')
    if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

    // 2. Inisialisasi Supabase Admin (Kunci Master)
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!
    )

    // 3. Verifikasi apakah yang login benar-benar admin@admin.com
    const { data: { user }, error: authError } = await supabaseAdmin.auth.getUser(token)
    
    if (authError || !user || user.email !== 'admin@admin.com') {
      return NextResponse.json({ error: 'Akses ditolak. Hanya Super Admin yang bisa menghapus.' }, { status: 403 })
    }

    // 4. Ambil ID log yang mau dihapus
    const { id } = await request.json()
    if (!id) return NextResponse.json({ error: 'ID log tidak ditemukan' }, { status: 400 })

    // 5. Hapus dari database
    const { error: deleteError } = await supabaseAdmin.from('download_logs').delete().eq('id', id)
    
    if (deleteError) throw deleteError

    return NextResponse.json({ success: true, message: 'Log berhasil dihapus' }, { status: 200 })
    
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}