import type { CourseContent } from '../content/types'
import { constitutionSubject } from '../subjects/constitution/config'
import { chineseLawHistorySubject } from '../subjects/chinese-law-history/config'
import { legalProfessionalEthicsSubject } from '../subjects/legal-professional-ethics/config'

export interface SubjectConfig {
  subjectId: string
  name: string
  homepage: { number: string; englishName: string }
  description: string
  enabled: boolean
  courseData: CourseContent | null
  courseDataPath: string | null
  exerciseTypes: string[]
}

const notAdded = (subjectId: string, name: string, homepage: SubjectConfig['homepage'], exerciseTypes: string[] = []): SubjectConfig => ({
  subjectId,
  name,
  homepage,
  description: '待添加课程资料。',
  enabled: false,
  courseData: null,
  courseDataPath: null,
  exerciseTypes,
})

export const subjects: SubjectConfig[] = [
  constitutionSubject,
  chineseLawHistorySubject,
  legalProfessionalEthicsSubject,
  notAdded('jurisprudence', '法理学', { number: '004', englishName: 'Jurisprudence' }),
  notAdded('criminal-law', '刑法学', { number: '005', englishName: 'Criminal Law' }, ['选择题', '判断题', '简答题', '案例分析']),
  notAdded('civil-law', '民法学', { number: '006', englishName: 'Civil Law' }),
  notAdded('administrative-law', '行政法学', { number: '007', englishName: 'Administrative Law' }),
  notAdded('civil-procedure', '民事诉讼法', { number: '008', englishName: 'Civil Procedure Law' }),
  notAdded('criminal-procedure', '刑事诉讼法', { number: '009', englishName: 'Criminal Procedure Law' }),
  notAdded('commercial-law', '商法', { number: '010', englishName: 'Commercial Law' }),
  notAdded('maritime-law', '海商法', { number: '011', englishName: 'Maritime Law' }),
  notAdded('international-law', '国际法', { number: '012', englishName: 'International Law' }),
]

export const enabledSubjects = subjects.filter((subject) => subject.enabled)
export const subjectById = (subjectId: string) => subjects.find((subject) => subject.subjectId === subjectId)
