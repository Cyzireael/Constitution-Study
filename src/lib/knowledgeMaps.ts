import { constitutionLectures } from '../subjects/constitution/lectures'

export type MapFormat = 'svg' | 'png'

export interface KnowledgeMap {
  subjectId: string
  lectureId: string
  lectureNumber: number
  title: string
  filePath?: string
  format?: MapFormat
  generated: boolean
  resources: Partial<Record<MapFormat, string>>
}

interface MapCourseSource {
  subjectId: string
  name: string
  /** Relative to the existing mindmaps directory. No source files are copied. */
  directory: string
  lectures: readonly { lectureId: string; lectureTitle: string }[]
}

// Add a course here and place its files under mindmaps/<directory>/lecture-NN/.
const courseSources: readonly MapCourseSource[] = [{
  subjectId: 'constitution', name: '宪法学', directory: '', lectures: constitutionLectures,
}]

// Vite discovers actual files in development/build and emits them with base-aware URLs.
// Eager URL imports do not download these images until the reader requests one.
const files = import.meta.glob<string>('../../mindmaps/**/*.{svg,png}', {
  eager: true, query: '?url', import: 'default',
})

export const knowledgeMapCourses = courseSources.map((course) => ({
  subjectId: course.subjectId,
  name: course.name,
  maps: course.lectures.map((lecture, index): KnowledgeMap => {
    const number = index + 1
    const slug = `lecture-${String(number).padStart(2, '0')}`
    const directory = course.directory ? `${course.directory}/` : ''
    const stem = `../../mindmaps/${directory}${slug}/${slug}-mindmap`
    const resources = { svg: files[`${stem}.svg`], png: files[`${stem}.png`] }
    const format = resources.svg ? 'svg' : resources.png ? 'png' : undefined
    return {
      subjectId: course.subjectId,
      lectureId: lecture.lectureId,
      lectureNumber: number,
      title: lecture.lectureTitle,
      resources,
      format,
      filePath: format ? resources[format] : undefined,
      generated: Boolean(format),
    }
  }),
}))

export function knowledgeMapUrl(map: Pick<KnowledgeMap, 'subjectId' | 'lectureId'>) {
  return `/mindmaps/${encodeURIComponent(map.subjectId)}/${encodeURIComponent(map.lectureId)}`
}
