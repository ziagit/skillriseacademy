import { useEffect, useMemo, useState } from 'react'
import { ExternalLink, RotateCcw } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useI18n } from '../../lib/i18n'

const SAMPLE_CLASSES = [
  {
    teacher_id: 'sample-teacher-1',
    teacher_name: 'فرید احمدی',
    course_id: 'sample-course-1',
    course_title: 'هوش مصنوعی برای همه',
    class_time: 'شنبه و دوشنبه، ۱۸:۰۰',
    zoom_url: 'https://zoom.us/j/55501001',
    students: [
      { id: 'sample-student-1', name: 'مریم حسینی', email: 'maryam@example.org' },
      { id: 'sample-student-2', name: 'احمد نوری', email: 'ahmad@example.org' },
    ],
  },
  {
    teacher_id: 'sample-teacher-1',
    teacher_name: 'فرید احمدی',
    course_id: 'sample-course-2',
    course_title: 'مهارت‌های دیجیتال',
    class_time: 'یک‌شنبه، ۱۶:۳۰',
    zoom_url: 'https://zoom.us/j/55501002',
    students: [{ id: 'sample-student-3', name: 'لیلا رحمانی', email: 'leila@example.org' }],
  },
  {
    teacher_id: 'sample-teacher-2',
    teacher_name: 'سارا کریمی',
    course_id: 'sample-course-3',
    course_title: 'طراحی گرافیک با کانوا',
    class_time: 'سه‌شنبه، ۱۷:۰۰',
    zoom_url: 'https://zoom.us/j/55501003',
    students: [{ id: 'sample-student-4', name: 'حامد صدیقی', email: 'hamed@example.org' }],
  },
  {
    teacher_id: 'sample-teacher-3',
    teacher_name: 'وحید رحیمی',
    course_id: 'sample-course-4',
    course_title: 'بازاریابی دیجیتال',
    class_time: 'چهارشنبه، ۱۹:۰۰',
    zoom_url: 'https://zoom.us/j/55501004',
    students: [],
  },
]

function sampleClasses(role, user, profile) {
  if (role !== 'teacher') return SAMPLE_CLASSES
  return SAMPLE_CLASSES
    .filter((item) => item.teacher_id === 'sample-teacher-1')
    .map((item) => ({
      ...item,
      teacher_id: user?.id || item.teacher_id,
      teacher_name: profile?.full_name || item.teacher_name,
    }))
}

function comparePersian(a, b) {
  return String(a || '').localeCompare(String(b || ''), 'fa')
}

function safeZoomUrl(value) {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value)
    return url.protocol === 'https:' ? url.href : null
  } catch {
    return null
  }
}

function SortHeader({ children, active, direction, onClick, label }) {
  return (
    <button
      type="button"
      className="teacher-board-sort"
      onClick={onClick}
      aria-label={label}
      aria-sort={active ? (direction === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <span>{children}</span>
      <span className="teacher-board-sort-indicator" aria-hidden="true">
        {active ? (direction === 'asc' ? '▲' : '▼') : '↕'}
      </span>
    </button>
  )
}

export default function TeacherClassesBoard({ mode = 'teacher' }) {
  const { profile, role, session, user } = useAuth()
  const { t } = useI18n()
  const [demoMode, setDemoMode] = useState(import.meta.env.DEV)
  const [classes, setClasses] = useState(() => (import.meta.env.DEV ? sampleClasses(role, user, profile) : []))
  const [selectedTeacher, setSelectedTeacher] = useState(null)
  const [sort, setSort] = useState({ column: null, direction: 'asc' })
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (demoMode) {
      setClasses(sampleClasses(role, user, profile))
      setError('')
      setLoading(false)
      return undefined
    }

    let cancelled = false
    setClasses([])
    setLoading(true)
    setError('')
    fetch('/api/teachers', {
      headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
    })
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok) throw new Error(result.error || t('teacher.scheduleBoard.loadErrorFallback'))
        if (!Array.isArray(result.teachers)) throw new Error(t('teacher.scheduleBoard.invalidResponse'))
        return result.teachers
      })
      .then((result) => {
        if (!cancelled) setClasses(result)
      })
      .catch((cause) => {
        if (!cancelled) setError(cause.message || t('teacher.scheduleBoard.loadErrorFallback'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [demoMode, profile, role, session?.access_token, t, user])

  const teachers = useMemo(() => {
    const uniqueTeachers = new Map()
    for (const item of classes) {
      if (!uniqueTeachers.has(item.teacher_id)) uniqueTeachers.set(item.teacher_id, item.teacher_name)
    }
    const result = [...uniqueTeachers].map(([id, name]) => ({ id, name }))
    if (sort.column === 'teacher') {
      result.sort((a, b) => comparePersian(a.name, b.name) * (sort.direction === 'asc' ? 1 : -1))
    }
    return result
  }, [classes, sort])

  const visibleClasses = selectedTeacher
    ? classes.filter((item) => item.teacher_id === selectedTeacher)
    : classes

  const students = visibleClasses.flatMap((item) =>
    (item.students || []).map((student) => ({
      ...student,
      course_id: item.course_id,
      course_title: item.course_title,
    })),
  )
  if (sort.column === 'student') {
    students.sort((a, b) => {
      const byName = comparePersian(a.name, b.name)
      const byEmail = comparePersian(a.email, b.email)
      return (byName || byEmail) * (sort.direction === 'asc' ? 1 : -1)
    })
  }

  const toggleSort = (column) => {
    setSort((current) => ({
      column,
      direction: current.column === column && current.direction === 'asc' ? 'desc' : 'asc',
    }))
  }

  const columns = [
    {
      key: 'teacher',
      header: (
        <SortHeader
          active={sort.column === 'teacher'}
          direction={sort.direction}
          label={t('teacher.scheduleBoard.sortTeachers')}
          onClick={() => toggleSort('teacher')}
        >
          {t('teacher.scheduleBoard.teacher')}
        </SortHeader>
      ),
      count: teachers.length,
      content: teachers.length ? teachers.map((teacher) => {
        const teacherClasses = classes.filter((item) => item.teacher_id === teacher.id)
        return (
          <div className="teacher-board-teacher-group" key={teacher.id}>
            {teacherClasses.map((item) => (
              <button
                type="button"
                key={item.course_id}
                className={`teacher-board-teacher${selectedTeacher === teacher.id ? ' is-selected' : ''}`}
                onClick={() => setSelectedTeacher((current) => (current === teacher.id ? null : teacher.id))}
                aria-pressed={selectedTeacher === teacher.id}
              >
                <span className="teacher-board-primary">{teacher.name || t('teacher.scheduleBoard.unnamedTeacher')}</span>
                <span className="teacher-board-secondary">{item.course_title}</span>
              </button>
            ))}
          </div>
        )
      }) : <p className="teacher-board-empty">{t('teacher.scheduleBoard.noTeachers')}</p>,
    },
    {
      key: 'time',
      header: <span>{t('teacher.scheduleBoard.time')}</span>,
      count: visibleClasses.length,
      content: visibleClasses.length ? visibleClasses.map((item) => (
        <div className="teacher-board-entry" key={item.course_id}>
          <span className="teacher-board-primary">{item.class_time || t('teacher.scheduleBoard.timeNotSet')}</span>
          <span className="teacher-board-secondary">{item.course_title}</span>
        </div>
      )) : <p className="teacher-board-empty">{t('teacher.scheduleBoard.noClasses')}</p>,
    },
    {
      key: 'zoom',
      header: <span>{t('teacher.scheduleBoard.zoom')}</span>,
      count: visibleClasses.length,
      content: visibleClasses.length ? visibleClasses.map((item) => {
        const href = safeZoomUrl(item.zoom_url)
        return (
          <div className="teacher-board-entry" key={item.course_id}>
            {href ? (
              <a className="teacher-board-link" href={href} target="_blank" rel="noopener noreferrer" dir="ltr">
                {t('teacher.scheduleBoard.openZoom')} <ExternalLink size={14} aria-hidden="true" />
              </a>
            ) : <span className="teacher-board-muted">{t('teacher.scheduleBoard.noZoom')}</span>}
            <span className="teacher-board-secondary">{item.course_title}</span>
          </div>
        )
      }) : <p className="teacher-board-empty">{t('teacher.scheduleBoard.noClasses')}</p>,
    },
    {
      key: 'students',
      header: (
        <SortHeader
          active={sort.column === 'student'}
          direction={sort.direction}
          label={t('teacher.scheduleBoard.sortStudents')}
          onClick={() => toggleSort('student')}
        >
          {t('teacher.scheduleBoard.student')}
        </SortHeader>
      ),
      count: students.length,
      content: students.length ? students.map((student, index) => (
        <div className="teacher-board-entry" key={`${student.course_id}-${student.id}-${index}`}>
          <span className="teacher-board-primary">{student.name || t('teacher.scheduleBoard.unnamedStudent')}</span>
          <span className="teacher-board-secondary teacher-board-email" dir="ltr">{student.email || t('teacher.scheduleBoard.noEmail')}</span>
          <span className="teacher-board-course">{student.course_title}</span>
        </div>
      )) : <p className="teacher-board-empty">{t('teacher.scheduleBoard.noStudents')}</p>,
    },
  ]

  return (
    <section className="teacher-board" dir="rtl" aria-label={t('teacher.scheduleBoard.title')}>
      <div className="teacher-board-toolbar">
        <div>
          <h2 className="teacher-board-title">{t('teacher.scheduleBoard.title')}</h2>
          <p className="teacher-board-description">
            {mode === 'admin' ? t('teacher.scheduleBoard.adminDescription') : t('teacher.scheduleBoard.teacherDescription')}
          </p>
        </div>
        <div className="teacher-board-actions">
          {demoMode && <span className="teacher-board-badge">{t('teacher.scheduleBoard.sampleData')}</span>}
          {import.meta.env.DEV && (
            <button type="button" className="teacher-board-mode" onClick={() => setDemoMode((current) => !current)}>
              {demoMode ? t('teacher.scheduleBoard.showLiveData') : t('teacher.scheduleBoard.showSampleData')}
            </button>
          )}
          {selectedTeacher && (
            <button type="button" className="teacher-board-mode" onClick={() => setSelectedTeacher(null)}>
              <RotateCcw size={14} aria-hidden="true" />
              {t('teacher.scheduleBoard.clearFilter')}
            </button>
          )}
        </div>
      </div>

      {error && <p className="teacher-board-error" role="alert">{t('teacher.scheduleBoard.loadError', { message: error })}</p>}
      {loading && <p className="teacher-board-status" role="status">{t('teacher.scheduleBoard.loading')}</p>}

      <div className="teacher-board-scroll">
        <div className="teacher-board-grid">
          {columns.map((column) => (
            <section className="teacher-board-column" key={column.key} aria-label={column.key}>
              <div className="teacher-board-column-heading">
                {column.header}
                <span className="teacher-board-count">{column.count}</span>
              </div>
              <div className="teacher-board-column-content">{column.content}</div>
            </section>
          ))}
        </div>
      </div>
    </section>
  )
}
