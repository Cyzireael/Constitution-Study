import { lazy, Suspense, type ReactNode } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AppLayout } from '../components/AppLayout'
import { DashboardPage } from '../pages/DashboardPage'
import { ExercisesPage } from '../pages/ExercisesPage'
import { SubjectivePage } from '../pages/SubjectivePage'
import { WrongQuestionsPage } from '../pages/WrongQuestionsPage'
import { ProgressPage } from '../pages/ProgressPage'
import { NotFoundPage } from '../pages/NotFoundPage'
import { useSubject } from '../core/SubjectContext'
import { SubjectUnavailablePage } from '../components/SubjectUnavailablePage'

import { LectureReadingPage } from '../pages/LectureReadingPage'
import { KnowledgeGraphPage } from '../pages/KnowledgeGraphPage'
import { ComparisonPage } from '../pages/ComparisonPage'
import { TopicCanvasPage } from '../pages/TopicCanvasPage'

const LocalMaps = import.meta.env.DEV ? lazy(() => import('../pages/KnowledgeMapsPage').then(module => ({default:module.KnowledgeMapsPage}))) : null
const LocalMapReader = import.meta.env.DEV ? lazy(() => import('../pages/KnowledgeMapReaderPage').then(module => ({default:module.KnowledgeMapReaderPage}))) : null

function SubjectPage({ children }: { children: ReactNode }) {
  const { subject } = useSubject()
  return subject.enabled && subject.courseData ? <div key={subject.subjectId}>{children}</div> : <SubjectUnavailablePage />
}

export function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route index element={<SubjectPage><DashboardPage /></SubjectPage>} />
        <Route path="lecture-01" element={<LectureReadingPage />} />
        <Route path="course/:lectureId" element={<LectureReadingPage />} />
        <Route path="graph" element={<KnowledgeGraphPage />} />
        <Route path="compare" element={<ComparisonPage />} />
        <Route path="topics" element={<TopicCanvasPage />} />
        <Route path="knowledge/*" element={<Navigate to="/lecture-01" replace />} />
        {LocalMaps && LocalMapReader ? <>
          <Route path="mindmaps" element={<Suspense><LocalMaps /></Suspense>} />
          <Route path="mindmaps/:subjectId/:lectureId" element={<Suspense><LocalMapReader /></Suspense>} />
        </> : <Route path="mindmaps/*" element={<Navigate to="/lecture-01" replace />} />}
        <Route path="exercises" element={<SubjectPage><ExercisesPage /></SubjectPage>} />
        <Route path="subjective" element={<SubjectPage><SubjectivePage /></SubjectPage>} />
        <Route path="wrong-questions" element={<SubjectPage><WrongQuestionsPage /></SubjectPage>} />
        <Route path="progress" element={<SubjectPage><ProgressPage /></SubjectPage>} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
