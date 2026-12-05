import { BookOpen, ChartNoAxesCombined, CircleAlert, House, Network, NotebookPen, PenLine, Columns2, PanelsTopLeft } from 'lucide-react'

export const navigation = [
  { path: '/', label: '学习主页', english: 'Dashboard', icon: House },
  { path: '/lecture-01', label: '课程阅读', english: 'Course Reading', icon: BookOpen },
  { path: '/graph', label: '知识图谱', english: 'Knowledge Graph', icon: Network },
  { path: '/compare', label: '知识对比', english: 'Comparison', icon: Columns2 },
  { path: '/topics', label: '专题画布', english: 'Topic Canvas', icon: PanelsTopLeft },
  { path: '/exercises', label: '章节练习', english: 'Chapter Exercises', icon: PenLine },
  { path: '/subjective', label: '主观题训练', english: 'Subjective Question Training', icon: NotebookPen },
  { path: '/wrong-questions', label: '错题本', english: 'Wrong Questions', icon: CircleAlert },
  { path: '/progress', label: '学习进度', english: 'Progress', icon: ChartNoAxesCombined },
] as const
