import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

// ==========================================
// 1. FUNGSI UNTUK MEMBUAT USER (POST)
// ==========================================
export async function POST(request: Request) {
  try {
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const body = await request.json();
    const { users } = body;

    if (!users || !Array.isArray(users) || users.length === 0) {
      return NextResponse.json({ error: 'Data users kosong atau format salah' }, { status: 400 });
    }

    let successCount = 0;
    let errors = [];

    // Looping untuk membuat user satu per satu
    for (const u of users) {
      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email: u.email,
        password: u.password,
        email_confirm: true,
        user_metadata: {
          full_name: u.full_name || '',
          sekolah: u.sekolah || '',
          role: u.role || 'siswa',
        },
      });

      if (error) {
        errors.push(`${u.email}: ${error.message}`);
      } else {
        successCount++;
        // Simpan juga ke tabel profiles jika diperlukan
        if (data.user) {
          await supabaseAdmin.from('profiles').upsert({
            id: data.user.id,
            full_name: u.full_name,
            sekolah: u.sekolah,
            role: u.role
          });
        }
      }
    }

    return NextResponse.json({ 
      success: true, 
      message: `Berhasil membuat ${successCount} akun.`,
      successCount,
      errors 
    }, { status: 201 });

  } catch (err: any) {
    return NextResponse.json({ error: 'Terjadi kesalahan pada server: ' + err.message }, { status: 500 });
  }
}

// ==========================================
// 2. FUNGSI UNTUK MENGHAPUS USER (DELETE)
// ==========================================
export async function DELETE(request: Request) {
  try {
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    const body = await request.json();
    const { userId } = body;

    if (!userId) {
      return NextResponse.json({ success: false, error: 'User ID tidak ditemukan' }, { status: 400 });
    }

    // Hapus dari sistem Auth Supabase
    const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(userId);
    
    if (authError) {
      return NextResponse.json({ success: false, error: authError.message }, { status: 400 });
    }

    // Hapus dari tabel profiles (jika tidak menggunakan CASCADE)
    await supabaseAdmin.from('profiles').delete().eq('id', userId);

    return NextResponse.json({ success: true, message: 'User berhasil dihapus' }, { status: 200 });

  } catch (err: any) {
    return NextResponse.json({ success: false, error: 'Gagal menghapus: ' + err.message }, { status: 500 });
  }
}