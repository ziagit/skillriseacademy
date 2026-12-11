import { PageHeader } from '../../components/ui'
import { useI18n } from '../../lib/i18n'
import TeacherClassesBoard from '../shared/TeacherClassesBoard'

export default function AdminTeachers() {
  const { t } = useI18n()
  return (
    <div className="space-y-6">
      <PageHeader title={t('admin.teacherClasses.title')} description={t('admin.teacherClasses.description')} />
      <TeacherClassesBoard mode="admin" />
    </div>
  )
}
