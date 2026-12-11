import { useParams } from 'react-router-dom'
import { ArrowRight, BookOpen, GraduationCap } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { unwrap, useQuery } from '../../lib/useQuery'
import { useI18n } from '../../lib/i18n'
import { COURSE_CARD_SELECT, CourseCard } from '../../components/shared'
import { Avatar, Button, EmptyState, PageLoader } from '../../components/ui'
import NotFound from './NotFound'

export default function TeacherProfile() {
  const { id } = useParams()
  const { t } = useI18n()
  const { data, error, loading } = useQuery(async () => {
    const teacher = unwrap(
      await supabase
        .from('profiles')
        .select('id, full_name, avatar_url, headline, bio')
        .eq('id', id)
        .eq('role', 'teacher')
        .eq('show_on_home', true)
        .maybeSingle(),
    )
    if (!teacher) return null

    const [courses, enrollmentCounts] = await Promise.all([
      supabase
        .from('courses')
        .select(COURSE_CARD_SELECT)
        .eq('teacher_id', id)
        .eq('status', 'published')
        .order('published_at', { ascending: false }),
      supabase.rpc('course_enrollment_counts'),
    ])
    return {
      teacher,
      courses: unwrap(courses) || [],
      counts: Object.fromEntries((unwrap(enrollmentCounts) || []).map((course) => [course.course_id, course.students])),
    }
  }, [id])

  if (loading) return <PageLoader />
  if (error) {
    return (
      <div className="container-page py-16">
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">{t('teacherProfile.loadError')}</p>
        <Button to="/" variant="outline" className="mt-5">{t('notFound.home')}</Button>
      </div>
    )
  }
  if (!data) return <NotFound />

  const { teacher, courses, counts } = data
  return (
    <>
      <section className="border-b border-slate-200 bg-brand-50/60">
        <div className="container-page py-10 sm:py-14">
          <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
            <Avatar src={teacher.avatar_url} name={teacher.full_name} size="xl" className="h-24 w-24 text-2xl" />
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-sm font-semibold text-brand-700">
                <GraduationCap className="h-4 w-4" /> {t('teacherProfile.eyebrow')}
              </p>
              <h1 dir="auto" className="mt-2 text-3xl font-bold sm:text-4xl">{teacher.full_name}</h1>
              {teacher.headline && <p dir="auto" className="mt-2 text-lg text-slate-700">{teacher.headline}</p>}
            </div>
          </div>
          {teacher.bio && <p dir="auto" className="mt-6 max-w-3xl whitespace-pre-line leading-relaxed text-slate-700">{teacher.bio}</p>}
          <p className="mt-5 flex items-center gap-2 text-sm text-slate-600">
            <BookOpen className="h-4 w-4 shrink-0 text-brand-600" />
            {t('courseDetail.flexible')}
          </p>
        </div>
      </section>

      <section className="container-page py-10 sm:py-14">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold">{t('teacherProfile.courses')}</h2>
            <p className="mt-1 text-sm text-slate-600">{t('teacherProfile.courseCount', { count: courses.length })}</p>
          </div>
          <Button to="/courses" variant="outline">
            {t('teacherProfile.allCourses')} <ArrowRight className="h-4 w-4 rtl:-scale-x-100" />
          </Button>
        </div>
        {courses.length ? (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
            {courses.map((course) => (
              <CourseCard key={course.id} course={course} students={counts[course.id]} className="h-full" />
            ))}
          </div>
        ) : (
          <EmptyState icon={BookOpen} title={t('teacherProfile.noCourses')} />
        )}
      </section>
    </>
  )
}
