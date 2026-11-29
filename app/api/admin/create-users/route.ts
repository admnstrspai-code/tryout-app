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
      const { data: newUser, error: createError } = await supabaseAdmin.auth.admin.createUser({
        email: user.email,
        password: user.password,
        email_confirm: true,
        user_metadata: { full_name: user.full_name, sekolah: user.sekolah, role: user.role } // Set Role
      })

      if (createError) {
        if (createError.message.includes('already registered') || createError.message.includes('already exists')) {
           const { data: listData } = await supabaseAdmin.auth.admin.listUsers()
           const existingUser = listData.users.find(u => u.email === user.email)
           if (existingUser) {
             await supabaseAdmin.auth.admin.updateUserById(existingUser.id, {
               password: user.password,
               email_confirm: true,
               user_metadata: { full_name: user.full_name, sekolah: user.sekolah, role: user.role }
             })
             // Pastikan role di profil terupdate
             await supabaseAdmin.from('profiles').update({ role: user.role, full_name: user.full_name, sekolah: user.sekolah }).eq('id', existingUser.id)
             successCount++
           } else { errorMessages.push(`Gagal update ${user.email}`) }
        } else { errorMessages.push(createError.message) }
      } else { successCount++ }
    }
    return NextResponse.json({ success: true, successCount, errors: errorMessages })
  } catch (error: any) { return NextResponse.json({ success: false, error: error.message }, { status: 500 }) }
}

export async function DELETE(request: Request) {
  try {
    const { userId, type } = await request.json()
    if (type === 'reset') {
       const { error } = await supabaseAdmin.from('sessions').delete().eq('user_id', userId)
       if (error) throw error
    } else {
       const { error } = await supabaseAdmin.auth.admin.deleteUser(userId)
       if (error) throw error
    }
    return NextResponse.json({ success: true })
  } catch (error: any) { return NextResponse.json({ success: false, error: error.message }, { status: 500 }) }
}