type Course = {
  id: string; subjectId: string; title: string
  lectures: readonly { id: string; title: string; path: string }[]
}

export const courseRegistry = [
  {
    id: 'constitution',
    subjectId: 'b0eeef83-eb3b-45b1-a855-8d0b33edc668',
    title: '宪法学',
    lectures: [
      { id: 'lecture-01', title: '第一讲', path: '/lecture-01' },
      { id: 'lecture-02', title: '第二讲', path: '/course/lecture-02' },
      ...['第三讲', '第四讲', '第五讲', '第六讲', '第七讲', '第八讲', '第九讲', '第十讲'].map((title, index) => {
        const id = 'lecture-' + String(index + 3).padStart(2, '0')
        return { id, title, path: '/course/' + id }
      }),
    ],
  },
  {
    id: 'legal-professional-ethics',
    subjectId: 'legal-professional-ethics',
    title: '法律职业伦理',
    lectures: [{ id: 'ethics-review', title: '｜整合复习稿', path: '/course/ethics-review' }],
  },
] as const satisfies readonly Course[]

export type Lecture = Course['lectures'][number] & { courseId: string; courseTitle: string; subjectId: string }

export const registeredLectures: Lecture[] = courseRegistry.flatMap((course) => course.lectures.map((lecture) => ({
  ...lecture, courseId: course.id, courseTitle: course.title, subjectId: course.subjectId,
})))
export const firstLecture = registeredLectures[0]
export const constitutionReadingLectures = registeredLectures.filter(({ courseId }) => courseId === firstLecture.courseId)
export const ethicsReviewLecture = registeredLectures.find(({ id }) => id === 'ethics-review')!

export const lectureSnapshot = (id: string) => 'source-materials/' + id + '-generated/knowledge.json'
export const crossLectureEndpoint = 'local-knowledge/cross-lecture-relations.json'
export const batchLectureEndpoint = 'local-knowledge/constitution-03-10-relations.json'

export const crossLectureRelations = {
  endpoint: crossLectureEndpoint,
  snapshot: 'source-materials/lecture-02-generated/cross-lecture-relations.json',
}

export const batchLectureRelations = {
  endpoint: batchLectureEndpoint,
  snapshot: 'source-materials/constitution-03-10-generated/relations.json',
}

export function lectureFromPath(path: string) {
  return registeredLectures.find((lecture) => lecture.path === path || `/course/${lecture.id}` === path)
}

export function readingHref(lecture: Lecture, location: { at?: string; unit?: string; newTab?: boolean } = {}) {
  const params = new URLSearchParams()
  if (location.unit) params.set('unit', location.unit)
  if (location.at) params.set('at', location.at)
  if (location.newTab) params.set('new', '1')
  return lecture.path + (params.size ? '?' + params.toString() : '')
}
