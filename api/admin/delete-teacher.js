import { createClient } from '@supabase/supabase-js'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const STORAGE_PAGE_SIZE = 100

async function collectMediaPaths(storage, prefix, paths) {
  let offset = 0
  while (true) {
    const { data, error } = await storage.from('media').list(prefix, { limit: STORAGE_PAGE_SIZE, offset })
    if (error) throw error

    for (const entry of data || []) {
      const path = `${prefix}/${entry.name}`
      if (entry.id) {
        paths.push(path)
      } else {
        await collectMediaPaths(storage, path, paths)
      }
    }

    if (!data || data.length < STORAGE_PAGE_SIZE) return
    offset += data.length
  }
}

async function removeTeacherMedia(storage, teacherId) {
  const paths = []
  await collectMediaPaths(storage, teacherId, paths)
  for (let i = 0; i < paths.length; i += STORAGE_PAGE_SIZE) {
    const { error } = await storage.from('media').remove(paths.slice(i, i + STORAGE_PAGE_SIZE))
    if (error) throw error
  }
}

export default async function handler(request, response) {
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'POST')
    return response.status(405).json({ error: 'Method not allowed' })
  }

  const accessToken = request.headers.authorization?.match(/^Bearer (.+)$/i)?.[1]
  const teacherId = request.body?.teacherId
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!accessToken) return response.status(401).json({ error: 'Authentication required' })
  if (typeof teacherId !== 'string' || !UUID_PATTERN.test(teacherId)) {
    return response.status(400).json({ error: 'Invalid teacher id' })
  }
  if (!url || !anonKey || !serviceRoleKey) {
    console.error('Teacher deletion API is missing Supabase server configuration')
    return response.status(500).json({ error: 'Teacher deletion is not configured' })
  }

  const userClient = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  })
  const serviceClient = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  try {
    const { data: authData, error: authError } = await userClient.auth.getUser(accessToken)
    if (authError || !authData.user) return response.status(401).json({ error: 'Authentication required' })

    const { data: admin, error: adminError } = await serviceClient
      .from('profiles')
      .select('role, status')
      .eq('id', authData.user.id)
      .maybeSingle()
    if (adminError) throw adminError
    if (admin?.role !== 'admin' || admin.status !== 'active') {
      return response.status(403).json({ error: 'Only active admins can delete teacher accounts' })
    }

    const { data: teacher, error: teacherError } = await serviceClient
      .from('profiles')
      .select('role')
      .eq('id', teacherId)
      .maybeSingle()
    if (teacherError) throw teacherError
    if (teacher?.role !== 'teacher') return response.status(404).json({ error: 'Teacher account not found' })

    const { error: deleteError } = await userClient.rpc('admin_delete_teacher', { p_teacher_id: teacherId })
    if (deleteError) {
      console.error('Teacher account deletion failed', deleteError)
      return response.status(400).json({ error: deleteError.message })
    }

    try {
      await removeTeacherMedia(serviceClient.storage, teacherId)
      return response.status(200).json({ deleted: true, mediaDeleted: true })
    } catch (mediaError) {
      console.error('Teacher account was deleted, but media cleanup failed', mediaError)
      return response.status(200).json({ deleted: true, mediaDeleted: false })
    }
  } catch (error) {
    console.error('Teacher deletion request failed', error)
    return response.status(500).json({ error: 'Teacher account could not be deleted' })
  }
}
