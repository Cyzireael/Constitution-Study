import type { Attribution, BlockPayload, RelationType } from '../src/content/knowledge/model.ts'

export type Span = number | readonly [first: number, last: number]

export interface MappedNode {
  kind: 'node'
  key: string
  line: number
  entries: MappedEntry[]
  pages?: number[]
}

export interface MappedBlock {
  kind: Exclude<BlockPayload['kind'], 'reference'>
  key: string
  span: Span
  attribution: Attribution
  pages: number[]
  labelLine?: number
  verification?: string
}

export interface MappedReference {
  kind: 'reference'
  key: string
  target: string
  line: number
  display: 'link' | 'expandable'
  labelFromLine?: true
  pages?: number[]
}

export type MappedEntry = MappedNode | MappedBlock | MappedReference

const n = (key: string, line: number, entries: MappedEntry[], pages?: number[]): MappedNode =>
  ({ kind: 'node', key, line, entries, pages })
const b = (
  key: string, span: Span, kind: MappedBlock['kind'], attribution: Attribution, pages: number[], labelLine?: number,
  verification?: string,
): MappedBlock => ({ kind, key, span, attribution, pages, labelLine, verification })
const r = (
  key: string, line: number, target: string, display: MappedReference['display'] = 'link',
  labelFromLine?: true, pages?: number[],
): MappedReference => ({ kind: 'reference', key, line, target, display, labelFromLine, pages })

// Source locations are for the pinned draft only. Keys look up persistent IDs and are never runtime identifiers.
export const roots = [
  n('intro', 7, [
    n('basic', 9, [
      b('basic-definition', 13, 'text', 'course', [3], 11),
      b('constitution-outline-heading', 15, 'heading', 'editorial', [4]),
      b('constitution-outline', [19, 31], 'list', 'norm', [4], 17),
    ]),
    n('roles', 35, [
      b('roles-overview', 39, 'text', 'course', [5, 19], 37),
      n('state', 41, [
        b('rush', 45, 'quote', 'history', [6, 7], 43, '引语出处及生效日期待核对。'),
        b('aristotle-identity', 49, 'theory', 'scholar', [9, 26], 47),
        r('preamble-state-reference', 51, 'preamble', 'expandable', true, [8]),
      ]),
      n('system', 55, [
        b('hierarchy-diagram', [59, 65], 'diagram', 'course', [8, 10], 57, '位阶图适用范围见审核附录 B。'),
        b('hierarchy-caveat', 67, 'explanation', 'editorial', [10]),
        r('preamble-system-reference', 67, 'preamble', 'expandable', undefined, [8]),
        b('system-reading-guide', 69, 'text', 'editorial', [8, 10]),
        r('system-fundamental-reference', 69, 'fundamental'),
        r('system-supremacy-reference', 69, 'supremacy'),
      ]),
      n('citizens', 71, [
        n('dignity', 73, [
          b('dignity-aspects', [77, 80], 'text', 'course', [13], 75),
          b('dignity-provisions', [84, 86], 'table', 'norm', [11, 12], 82),
          b('stamp', 88, 'text', 'history', [11]),
          b('dignity-comparison-note', 90, 'explanation', 'editorial', [11, 12]),
        ]),
        n('aviation', 94, [
          b('aviation-background', 98, 'case', 'case', [14], 96, '立法时间待核验。'),
          b('aviation-judgment', 100, 'case', 'case', [15], 96, '裁判原文待核验。'),
          b('aviation-reasoning', [102, 106], 'case', 'case', [16, 17], 96),
          b('aviation-limitation', 107, 'case', 'case', [16, 17], 96, '条件性区分及引语待核验。'),
          b('aviation-editor-note', 109, 'explanation', 'editorial', [14, 15, 16, 17]),
        ]),
        n('majority', 113, [
          b('majority-case', 117, 'case', 'case', [18], 115),
          b('majority-editor-note', 119, 'explanation', 'editorial', [18]),
        ]),
      ]),
    ]),
    n('study-method', 123, [
      b('study-diagram', [127, 131], 'diagram', 'course', [20], 125),
      b('study-diagram-note', 133, 'explanation', 'editorial', [20]),
    ]),
  ], [1, 2]),
  n('general', 137, [
    n('concepts', 139, [
      n('origins', 141, [
        b('east-heading', 143, 'heading', 'editorial', [22, 23]),
        b('east-origins', [147, 152], 'text', 'history', [22, 23], 145),
        b('west-heading', 154, 'heading', 'editorial', [24, 25, 26]),
        b('western-etymology', 158, 'text', 'history', [24, 25, 26], 156),
        b('western-usage', [160, 166], 'table', 'history', [24, 25, 26], 156),
        b('aristotle-polity', 168, 'theory', 'scholar', [26], 156),
        r('aristotle-state-reference', 168, 'aristotle-identity'),
        b('period-heading', 170, 'heading', 'editorial', [27]),
        b('period-comparison', [174, 178], 'table', 'course', [27], 172, '适用范围见审核附录 B。'),
        b('period-dates', [182, 183], 'list', 'course', [28], 180),
        b('period-dates-note', 185, 'explanation', 'editorial', [28]),
      ]),
      n('original', 189, [
        b('original-definition', [193, 195], 'text', 'course', [29], 191),
        b('finer', 199, 'quote', 'scholar', [30], 197),
        b('original-note', 201, 'explanation', 'editorial', [29, 30]),
      ]),
      n('constitutionalism', 205, [
        b('constitutionalism-definition', 209, 'text', 'course', [31], 207),
        b('france-declaration', 213, 'norm', 'norm', [31], 211),
      ]),
      n('branch', 217, [
        b('branch-definition', 221, 'text', 'course', [32], 219),
        b('branch-grouping-note', 225, 'explanation', 'editorial', [32], 223),
        b('branch-laws', [227, 230], 'list', 'norm', [32], 223),
        b('branch-note', 232, 'explanation', 'editorial', [32]),
      ]),
      n('fundamental', 236, [
        b('fundamental-definition', [240, 242], 'text', 'course', [33], 238),
        n('highest-provisions', 244, [
          b('preamble', [248, 250], 'norm', 'norm', [8, 34], 246),
          b('article-five', [252, 254], 'norm', 'norm', [34], 246),
          b('us-supremacy', [256, 258], 'norm', 'norm', [35], 246),
          b('japan-supremacy', [260, 262], 'norm', 'norm', [35], 246),
          b('highest-provisions-note', 264, 'explanation', 'editorial', [8, 34, 35]),
        ]),
      ]),
      n('concept-compare', 268, [
        b('concept-self-check', 270, 'question', 'course', [36]),
        b('concept-table', [274, 279], 'table', 'editorial', [29, 30, 31, 32, 33, 34, 35, 36], 272),
        b('concept-compare-note', 281, 'explanation', 'editorial', [36]),
        r('compare-original-reference', 283, 'original-definition', 'expandable', undefined, [29]),
        r('compare-constitutionalism-reference', 283, 'constitutionalism-definition', 'expandable', undefined, [31]),
        r('compare-branch-reference', 283, 'branch-definition', 'expandable', undefined, [32]),
        r('compare-fundamental-reference', 283, 'fundamental-definition', 'expandable', undefined, [33]),
      ]),
    ]),
    n('legal-status', 285, [
      n('common', 287, [
        b('law-definition', 291, 'text', 'course', [37, 38], 289),
        b('law-dimensions-diagram', [293, 296], 'diagram', 'course', [38], 289),
        b('law-questions', 298, 'question', 'editorial', [37, 38], 289),
        n('informer', 300, [
          b('informer-facts', 304, 'case', 'case', [39], 302, '法律名称、案情和历史资料待核验。'),
          b('informer-note', 306, 'explanation', 'editorial', [39]),
        ]),
        n('berlin', 308, [
          b('berlin-facts', [312, 314], 'case', 'case', [40, 41], 310, '判决、引语和历史细节待核验。'),
        ]),
        n('radbruch', 318, [
          b('radbruch-formula', [322, 326], 'formula', 'scholar', [42], 320),
          b('radbruch-threshold', 328, 'explanation', 'editorial', [42]),
        ]),
        n('norm-examples', 332, [
          b('norm-context', 336, 'explanation', 'editorial', [43, 44, 45], 334),
          b('criminal-age', [338, 346], 'norm', 'norm', [43], 334),
          b('family-duties', [348, 352], 'norm', 'norm', [44], 334),
          b('natural-resources', [354, 356], 'norm', 'norm', [45], 334),
        ]),
      ]),
      n('not-fundamental', 360, [
        b('exception-course', 364, 'text', 'course', [27, 46], 362, '概括的适用范围待审核。'),
        b('exception-note', 366, 'explanation', 'editorial', [27, 46]),
        r('exception-fundamental-reference', 366, 'fundamental'),
      ]),
      n('distinctions', 370, [
        b('distinctions-overview', 374, 'text', 'course', [47, 58], 372),
        n('root-content', 376, [
          b('root-content-definition', 380, 'text', 'course', [47], 378),
          b('prohibition-example', 382, 'text', 'history', [47], undefined, '条文内容和例外待核验。'),
        ]),
        n('strictness', 386, [
          n('enactment', 388, [
            b('enactment-requirements', [392, 393], 'list', 'course', [47], 390),
            b('enactment-caveat', 395, 'explanation', 'editorial', [47]),
          ]),
          n('amendment', 397, [
            b('amendment-intro', 401, 'text', 'course', [48, 49], 399),
            b('amendment-table', [405, 409], 'table', 'norm', [48, 49], 403),
            b('amendment-note', 411, 'explanation', 'editorial', [48, 49]),
            b('japan-news', [417, 424], 'currentAffairs', 'currentAffairs', [50], 415, '日期、来源及各方立场待独立核验。'),
            b('japan-news-note', 426, 'explanation', 'editorial', [50]),
          ]),
          n('amendment-limits', 428, [
            b('amendment-limits-intro', 432, 'text', 'course', [51, 52], 430),
            b('amendment-limits-table', [436, 440], 'table', 'norm', [51, 52], 434),
            b('amendment-limits-note', 442, 'explanation', 'editorial', [51, 52]),
          ]),
        ]),
        n('supremacy', 446, [
          b('supremacy-definition', 450, 'text', 'course', [53, 54, 55, 56, 57], 448),
          n('enabling-basis', 452, [
            b('mother-child', 456, 'quote', 'course', [53], 454),
            b('criminal-basis', [460, 462], 'norm', 'norm', [54], 458),
            b('civil-basis', [464, 466], 'norm', 'norm', [55], 458),
            b('compensation-basis', [468, 470], 'norm', 'norm', [56], 458),
            b('enabling-summary', 472, 'explanation', 'editorial', [54, 55, 56]),
            r('enabling-preamble-reference', 474, 'preamble', 'link', undefined, [8, 34]),
            r('enabling-article-five-reference', 474, 'article-five', 'link', undefined, [34]),
          ]),
          n('invalidity', 476, [
            b('invalidity-principle', 480, 'text', 'course', [57], 478),
            b('japan-equality-case', 484, 'case', 'case', [57], 482),
            b('japan-equality-note', 486, 'explanation', 'editorial', [57]),
          ]),
        ]),
      ]),
    ]),
    n('essence', 490, [
      n('textbook-essence', 492, [
        b('textbook-propositions', [496, 497], 'list', 'textbook', [59], 494, '教材名称及版本未载。'),
        b('textbook-origin-note', 499, 'explanation', 'editorial', [59]),
      ]),
      n('dual-basis', 503, [
        b('limited-government-diagram', [507, 511], 'diagram', 'course', [60], 505, '课件讲解未署名。'),
        b('dual-basis-propositions', [513, 516], 'theory', 'course', [61], 505, '课件讲解未署名。'),
        b('dual-basis-note', 518, 'explanation', 'editorial', [60, 61]),
      ]),
    ]),
  ], [21]),
]

const edge = (key: string, from: string, to: string, type: RelationType, ...lines: number[]) =>
  ({ key, from, to, type, lines })

// Directed edges follow the contract; multiple draft statements can support one canonical edge.
export const mappedRelations = [
  edge('basic-before-original', 'basic', 'original', 'prerequisite', 33),
  edge('basic-related-essence', 'basic', 'dual-basis', 'related', 33),
  edge('state-related-origins', 'state', 'origins', 'related', 53),
  edge('dignity-applies-aviation', 'dignity', 'aviation', 'application', 92, 111),
  edge('dignity-related-limits', 'dignity', 'amendment-limits', 'related', 92),
  edge('dignity-before-essence', 'dignity', 'dual-basis', 'prerequisite', 92),
  edge('aviation-related-invalidity', 'aviation', 'invalidity', 'related', 111),
  edge('aviation-compared-invalidity', 'aviation', 'invalidity', 'comparison', 488),
  edge('aviation-related-essence', 'aviation', 'dual-basis', 'related', 111),
  edge('constitutionalism-applies-majority', 'constitutionalism', 'majority', 'application', 121),
  edge('majority-compared-textbook', 'majority', 'textbook-essence', 'comparison', 121),
  edge('majority-related-essence', 'majority', 'dual-basis', 'related', 121),
  edge('original-related-basic', 'original', 'basic', 'related', 203),
  edge('original-compared-constitutionalism', 'original', 'constitutionalism', 'comparison', 203, 215, 283),
  edge('original-compared-branch', 'original', 'branch', 'comparison', 283),
  edge('original-compared-fundamental', 'original', 'fundamental', 'comparison', 283),
  edge('constitutionalism-compared-branch', 'constitutionalism', 'branch', 'comparison', 283),
  edge('constitutionalism-compared-fundamental', 'constitutionalism', 'fundamental', 'comparison', 215, 283),
  edge('branch-compared-fundamental', 'branch', 'fundamental', 'comparison', 234, 283),
  edge('constitutionalism-related-citizens', 'constitutionalism', 'citizens', 'related', 215),
  edge('constitutionalism-related-essence', 'constitutionalism', 'dual-basis', 'related', 215, 520),
  edge('branch-related-basic', 'branch', 'basic', 'related', 234),
  edge('provisions-basis-supremacy', 'highest-provisions', 'supremacy', 'basis', 266),
  edge('provisions-related-state', 'highest-provisions', 'state', 'related', 266),
  edge('provisions-related-system', 'highest-provisions', 'system', 'related', 266),
  edge('berlin-compared-informer', 'berlin', 'informer', 'comparison', 316),
  edge('radbruch-applies-berlin', 'radbruch', 'berlin', 'application', 316, 330),
  edge('radbruch-related-informer', 'radbruch', 'informer', 'related', 330),
  edge('radbruch-related-common', 'radbruch', 'common', 'related', 330),
  edge('radbruch-compared-invalidity', 'radbruch', 'invalidity', 'comparison', 330, 488),
  edge('norms-compared-roots', 'norm-examples', 'root-content', 'comparison', 358, 384),
  edge('exception-compared-constitutionalism', 'not-fundamental', 'constitutionalism', 'comparison', 368),
  edge('exception-to-distinctions', 'not-fundamental', 'distinctions', 'exception', 368),
  edge('root-related-fundamental', 'root-content', 'fundamental', 'related', 384),
  edge('amendment-compared-enactment', 'amendment', 'enactment', 'comparison', 413),
  edge('amendment-related-limits', 'amendment', 'amendment-limits', 'related', 413),
  edge('amendment-compared-limits', 'amendment', 'amendment-limits', 'comparison', 444),
  edge('provisions-basis-enabling', 'highest-provisions', 'enabling-basis', 'basis', 474),
  edge('enabling-related-system', 'enabling-basis', 'system', 'related', 474),
  edge('provisions-basis-invalidity', 'highest-provisions', 'invalidity', 'basis', 488),
  edge('textbook-compared-essence', 'textbook-essence', 'dual-basis', 'comparison', 501, 520),
  edge('textbook-related-common', 'textbook-essence', 'common', 'related', 501),
  edge('original-related-essence', 'original', 'dual-basis', 'related', 520),
]

export type PendingReason = 'missing-target' | 'block-endpoint' | 'ambiguous-type' | 'ambiguous-direction'

interface PendingMapping {
  line: number
  origin: string
  target: string
  targetKey?: string
  reason: PendingReason
  note?: string
}

export const pendingRelations: PendingMapping[] = [
  { line: 33, origin: 'basic', target: '后续讲次的基本权利', reason: 'missing-target' },
  { line: 33, origin: 'basic', target: '后续讲次的国家机构', reason: 'missing-target' },
  { line: 53, origin: 'state', target: '宪法的双重基础作用', targetKey: 'dual-basis', reason: 'ambiguous-direction' },
  { line: 187, origin: 'origins', target: '原始意义的宪法', targetKey: 'original', reason: 'ambiguous-type', note: '原稿合列“前置及对比”，未逐一指定。' },
  { line: 187, origin: 'origins', target: '立宪主义意义的宪法', targetKey: 'constitutionalism', reason: 'ambiguous-type', note: '原稿合列“前置及对比”，未逐一指定。' },
  { line: 187, origin: 'origins', target: '根本法意义的宪法', targetKey: 'fundamental', reason: 'ambiguous-type', note: '原稿合列“前置及对比”，未逐一指定。' },
  { line: 187, origin: 'period-comparison', target: '不是所有宪法都是根本法', targetKey: 'not-fundamental', reason: 'block-endpoint', note: '建议从表格中的英国例外出发。' },
  { line: 266, origin: 'highest-provisions', target: '不是所有宪法都是根本法', targetKey: 'not-fundamental', reason: 'ambiguous-direction' },
  { line: 358, origin: 'criminal-age', target: '刑法学的刑事责任年龄', reason: 'missing-target' },
  { line: 358, origin: 'family-duties', target: '民法学的家庭关系', reason: 'missing-target' },
  { line: 358, origin: 'natural-resources', target: '宪法学后续讲次的国家经济制度', reason: 'missing-target' },
  { line: 413, origin: 'amendment', target: '日本时事材料', targetKey: 'japan-news', reason: 'block-endpoint', note: '时事保留为修宪程序内部的材料块。' },
  { line: 444, origin: 'amendment-limits', target: '人的尊严', targetKey: 'dignity', reason: 'ambiguous-type', note: '原稿给出“依据或关联”两种选择。' },
  { line: 520, origin: 'dual-basis', target: '对于国家', targetKey: 'state', reason: 'ambiguous-direction' },
  { line: 520, origin: 'dual-basis', target: '对于公民', targetKey: 'citizens', reason: 'ambiguous-direction' },
]

export const identityKeys = ['subject', 'draft-source', 'slides-source']
