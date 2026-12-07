import courseData from './course.json'
import type { CourseContent } from '../../content/types'
import type { SubjectConfig } from '../../core/subjects'

export const legalProfessionalEthicsSubject: SubjectConfig = {
  subjectId: 'legal-professional-ethics',
  name: '法律职业伦理',
  homepage: { number: '003', englishName: 'Legal Professional Ethics' },
  description: '按司法制度、职业规范、案例分析及冲刺复习组织的课程阅读。',
  enabled: true,
  courseData: courseData as CourseContent,
  courseDataPath: 'src/subjects/legal-professional-ethics/course.json',
  exerciseTypes: [],
}
