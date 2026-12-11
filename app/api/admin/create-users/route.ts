import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';

export async function POST(request: Request) {
  try {
    // 1. Inisialisasi Supabase di dalam fungsi (Mencegah error saat build Vercel)
    const supabaseAdmin = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.SUPABASE_SERVICE_ROLE_KEY!,
      { auth: { autoRefreshToken: false, persistSession: false } }
    );

    // 2. Ambil data yang dikirim dari form/frontend
    const body = await request.json();
    const { email, password, full_name, role } = body;

    // 3. Validasi input dasar
    if (!email || !password) {
      return NextResponse.json(
        { error: 'Email dan password wajib diisi' },
        { status: 400 }
      );
    }

    // 4. Buat user baru menggunakan Supabase Admin
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email: email,
      password: password,
      email_confirm: true, // Otomatis terkonfirmasi tanpa perlu klik link email
      user_metadata: {
        full_name: full_name || '',
        role: role || 'siswa', // Default role jika tidak diisi
      },
    });

    // 5. Jika Supabase mengembalikan error (misal: email sudah terdaftar)
    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 400 }
      );
    }

    // 6. Jika berhasil, kembalikan response sukses
    return NextResponse.json(
      { 
        message: 'User berhasil dibuat', 
        user: data.user 
      },
      { status: 201 }
    );

  } catch (err: any) {
    // 7. Tangkap error tak terduga (misal: server mati)
    console.error('Error creating user:', err);
    return NextResponse.json(
      { error: 'Terjadi kesalahan pada server', details: err.message },
      { status: 500 }
    );
  }
}