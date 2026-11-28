import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } }
)

export async function POST(request: Request) {
  try {
    const { users } = await request.json()
    let successCount = 0
    let errorMessages: string[] = []

    for (const user of users) {
      // 1. Coba buat akun baru
      const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
        email: user.email,
        password: user.password,
        email_confirm: true, // Paksa aktif tanpa verifikasi email
        user_metadata: { full_name: user.full_name, sekolah: user.sekolah }
      })

      if (createError) {
        // 2. Jika error karena email sudah ada, kita CARI user tersebut dan TIMPA passwordnya
        if (createError.message.includes('already registered') || createError.message.includes('already exists')) {
           const { data: listData } = await supabaseAdmin.auth.admin.listUsers()
           const existingUser = listData.users.find(u => u.email === user.email)
           
           if (existingUser) {
             const { error: updateError } = await supabaseAdmin.auth.admin.updateUserById(existingUser.id, {
               password: user.password,
               email_confirm: true,
               user_metadata: { full_name: user.full_name, sekolah: user.sekolah }
             })
             if (updateError) errorMessages.push(`Gagal update ${user.email}: ${updateError.message}`)
             else successCount++
           } else {
             errorMessages.push(`Gagal ${user.email}: User ada tapi tidak ditemukan.`)
           }
        } else {
          errorMessages.push(`Gagal ${user.email}: ${createError.message}`)
        }
      } else {
        successCount++
      }
    }

    return NextResponse.json({ success: true, successCount, errors: errorMessages })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}