import type { PrinterScramble } from './scramble'

export const sheetModes = ['a4', 'slip', 'exam'] as const
export const orientations = ['landscape', 'portrait'] as const
export const corners = ['top-left', 'top-right', 'bottom-left', 'bottom-right'] as const
export const notationPositions = ['above-image', 'below-image'] as const
export const writingBoxOptions = [0, 3, 4] as const
export const writingBoxPositions = ['below-notation', 'beside-image', 'beside-image-centered', 'below-image'] as const
export type SheetMode = (typeof sheetModes)[number]
export type Orientation = (typeof orientations)[number]
export type Corner = (typeof corners)[number]
export type NotationPosition = (typeof notationPositions)[number]
export type WritingBoxes = (typeof writingBoxOptions)[number]
export type WritingBoxPosition = (typeof writingBoxPositions)[number]

export const a4 = {
  landscape: { width: 297, height: 210 },
  portrait: { width: 210, height: 297 },
} as const

export interface SheetSettings {
  mode: SheetMode
  orientation: Orientation
  corner: Corner
  margin: number
  inverted: boolean
  sixSlipsPerPage: boolean
  writingBoxes: WritingBoxes
  writingBoxSize: number
  writingBoxPosition: WritingBoxPosition
  notationPosition: NotationPosition
  notationFontSize: number
  notationBold: boolean
  showTitle: boolean
  titleFontSize: number
  diagramWidth: number
}

export const SHEET_SETTINGS_KEY = 'tools.printer.paper'
export const defaultSheetSettings: SheetSettings = {
  mode: 'a4',
  orientation: 'landscape',
  corner: 'top-left',
  margin: 4,
  inverted: false,
  sixSlipsPerPage: true,
  writingBoxes: 0,
  writingBoxSize: 5,
  writingBoxPosition: 'below-image',
  notationPosition: 'above-image',
  notationFontSize: 8,
  notationBold: false,
  showTitle: true,
  titleFontSize: 8,
  diagramWidth: 30,
}

export const examSheetLayout = {
  orientation: 'portrait',
  corner: 'top-left',
  margin: 12,
  inverted: false,
} as const

export const sheetSizeLimits = {
  margin: { min: 0, max: 25, step: 1 },
  notationFontSize: { min: 7, max: 18, step: 0.5 },
  titleFontSize: { min: 6, max: 20, step: 0.5 },
  diagramWidth: { min: 24, max: 70, step: 1 },
  writingBoxSize: { min: 3, max: 15, step: 0.5 },
}

function sizeInRange(value: unknown, limits: { min: number, max: number }, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(limits.max, Math.max(limits.min, value))
    : fallback
}

export function normalizeSheetSettings(value: unknown): SheetSettings {
  if (!value || typeof value !== 'object')
    return { ...defaultSheetSettings }

  const stored = value as Partial<SheetSettings>
  return {
    mode: sheetModes.find(value => value === stored.mode) ?? defaultSheetSettings.mode,
    orientation: orientations.find(value => value === stored.orientation) ?? defaultSheetSettings.orientation,
    corner: corners.find(value => value === stored.corner) ?? defaultSheetSettings.corner,
    margin: sizeInRange(stored.margin, sheetSizeLimits.margin, defaultSheetSettings.margin),
    inverted: typeof stored.inverted === 'boolean' ? stored.inverted : defaultSheetSettings.inverted,
    sixSlipsPerPage: typeof stored.sixSlipsPerPage === 'boolean' ? stored.sixSlipsPerPage : defaultSheetSettings.sixSlipsPerPage,
    writingBoxes: writingBoxOptions.find(value => value === stored.writingBoxes) ?? defaultSheetSettings.writingBoxes,
    writingBoxSize: sizeInRange(stored.writingBoxSize, sheetSizeLimits.writingBoxSize, defaultSheetSettings.writingBoxSize),
    writingBoxPosition: writingBoxPositions.find(value => value === stored.writingBoxPosition) ?? defaultSheetSettings.writingBoxPosition,
    notationPosition: notationPositions.find(value => value === stored.notationPosition) ?? defaultSheetSettings.notationPosition,
    notationFontSize: sizeInRange(stored.notationFontSize, sheetSizeLimits.notationFontSize, defaultSheetSettings.notationFontSize),
    notationBold: typeof stored.notationBold === 'boolean' ? stored.notationBold : defaultSheetSettings.notationBold,
    showTitle: typeof stored.showTitle === 'boolean' ? stored.showTitle : defaultSheetSettings.showTitle,
    titleFontSize: sizeInRange(stored.titleFontSize, sheetSizeLimits.titleFontSize, defaultSheetSettings.titleFontSize),
    diagramWidth: sizeInRange(stored.diagramWidth, sheetSizeLimits.diagramWidth, defaultSheetSettings.diagramWidth),
  }
}

export const pixelsPerMm = 96 / 25.4
export const slipSeparatorMm = 4
export const maxExamMoves = 80

let textContext: CanvasRenderingContext2D | null = null

export function measurePaperText(text: string, font: string): number {
  textContext ??= document.createElement('canvas').getContext('2d')
  if (!textContext)
    return 0

  textContext.font = font
  return textContext.measureText(text).width
}

export function slipPageCounts(heights: readonly number[], pageHeight: number, separatorHeight: number): number[] {
  const counts: number[] = []
  let used = 0
  let count = 0
  for (const height of heights) {
    if (count && used + separatorHeight + height > pageHeight) {
      counts.push(count)
      used = 0
      count = 0
    }
    used += count ? height + separatorHeight : height
    count++
  }
  if (count)
    counts.push(count)
  return counts
}

export interface PrinterSheetContent extends PrinterScramble {
  title: string
}

export function paperDimensions(settings: SheetSettings) {
  const { width, height } = a4[settings.orientation]
  return {
    '--printer-width': `${width}mm`,
    '--printer-height': `${height}mm`,
    '--printer-margin': `${settings.margin}mm`,
  }
}
