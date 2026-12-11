import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } }
)

// FUNGSI KEAMANAN: Cek siapa yang memanggil API ini
async function getCallerRole(request: Request): Promise<string | null> {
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
    const callerRole = await getCallerRole(request)
    if (callerRole !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'Akses ditolak: hanya Super Admin.' },
        { status: 403 }
      )
    }

    const { users } = await request.json()
    let successCount = 0
    const errorMessages: string[] = []

    for (const user of users) {
      const { error: createError } = await supabaseAdmin.auth.admin.createUser({
        email: user.email,
        password: user.password,
        email_confirm: true,
        user_metadata: { full_name: user.full_name, sekolah: user.sekolah, role: user.role }
      })

      if (createError) {
        const msg = createError.message ?? ''
        if (msg.includes('already registered') || msg.includes('already exists')) {
          let allUsers: any[] = []
          let page = 1
          while (true) {
            const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 1000 })
            if (error || !data?.users?.length) break
            allUsers = [...allUsers, ...data.users]
            if (data.users.length < 1000) break
            page++
          }
          const existingUser = allUsers.find(u => u.email === user.email)
          if (existingUser) {
            await supabaseAdmin.auth.admin.updateUserById(existingUser.id, {
              password: user.password,
              email_confirm: true,
              user_metadata: { full_name: user.full_name, sekolah: user.sekolah, role: user.role }
            })
            await supabaseAdmin.from('profiles').update({
              role: user.role, full_name: user.full_name, sekolah: user.sekolah
            }).eq('id', existingUser.id)
            successCount++
          } else {
            errorMessages.push(`Gagal update ${user.email}`)
          }
        } else {
          errorMessages.push(msg)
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

export async function DELETE(request: Request) {
  try {
    const callerRole = await getCallerRole(request)
    if (callerRole !== 'admin') {
      return NextResponse.json(
        { success: false, error: 'Akses ditolak: hanya Super Admin.' },
        { status: 403 }
      )
    }

    const { userId, type } = await request.json()
    if (type === 'reset') {
      const { error } = await supabaseAdmin.from('sessions').delete().eq('user_id', userId)
      if (error) throw error
    } else {
      const { error } = await supabaseAdmin.auth.admin.deleteUser(userId)
      if (error) throw error
    }
    return NextResponse.json({ success: true })
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 })
  }
}