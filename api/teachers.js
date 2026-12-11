import { createClient } from '@supabase/supabase-js'

const STUDENT_LOOKUP_BATCH_SIZE = 25

export default async function handler(request, response) {
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET')
    return response.status(405).json({ error: 'Method not allowed' })
  }

  response.setHeader('Cache-Control', 'private, no-store')

  const accessToken = request.headers.authorization?.match(/^Bearer (.+)$/i)?.[1]
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY

  if (!accessToken) return response.status(401).json({ error: 'Authentication required' })
  if (!url || !anonKey || !serviceRoleKey) {
    console.error('Teacher classes API is missing Supabase server configuration')
    return response.status(500).json({ error: 'Teacher classes are not configured' })
  }

  const authClient = createClient(url, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const serviceClient = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })

  try {
    const { data: authData, error: authError } = await authClient.auth.getUser(accessToken)
    if (authError || !authData.user) return response.status(401).json({ error: 'Authentication required' })

    const { data: profile, error: profileError } = await serviceClient
      .from('profiles')
      .select('role, status')
      .eq('id', authData.user.id)
      .maybeSingle()
    if (profileError) throw profileError
    if (!profile || profile.status !== 'active' || !['admin', 'teacher'].includes(profile.role)) {
      return response.status(403).json({ error: 'Only active teachers and admins can view class rosters' })
    }

    let coursesQuery = serviceClient
      .from('courses')
      .select('id, title, teacher_id, class_time, zoom_url, teacher:profiles!courses_teacher_id_fkey(full_name), enrollments:enrollments(student_id, student:profiles!enrollments_student_id_fkey(full_name))')
      .order('title', { ascending: true })
    if (profile.role === 'teacher') coursesQuery = coursesQuery.eq('teacher_id', authData.user.id)

    const { data: courses, error: coursesError } = await coursesQuery
    if (coursesError) throw coursesError

    const studentIds = [...new Set((courses || []).flatMap((course) => (course.enrollments || []).map((enrollment) => enrollment.student_id)))]
    const studentEmails = new Map()
    for (let index = 0; index < studentIds.length; index += STUDENT_LOOKUP_BATCH_SIZE) {
      const batch = studentIds.slice(index, index + STUDENT_LOOKUP_BATCH_SIZE)
      const users = await Promise.all(batch.map(async (studentId) => {
        const { data, error } = await serviceClient.auth.admin.getUserById(studentId)
        if (error) throw error
        return [studentId, data.user?.email || '']
      }))
      for (const [studentId, email] of users) studentEmails.set(studentId, email)
    }

    const teachers = (courses || []).map((course) => {
      let zoomUrl = null
      if (course.zoom_url) {
        const parsedUrl = new URL(course.zoom_url)
        if (parsedUrl.protocol !== 'https:') throw new Error('A class has an invalid Zoom URL')
        zoomUrl = parsedUrl.href
      }

      return {
        teacher_id: course.teacher_id,
        teacher_name: course.teacher?.full_name || '',
        course_id: course.id,
        course_title: course.title,
        class_time: course.class_time || '',
        zoom_url: zoomUrl,
        students: (course.enrollments || []).map((enrollment) => ({
          id: enrollment.student_id,
          name: enrollment.student?.full_name || '',
          email: studentEmails.get(enrollment.student_id) || '',
        })),
      }
    })

    return response.status(200).json({ teachers })
  } catch (error) {
    console.error('Teacher classes request failed', error)
    return response.status(500).json({ error: 'Teacher classes could not be loaded' })
  }
}
