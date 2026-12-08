import type { Orientation, PrinterSheetContent } from './paper'
import html2canvas from 'html2canvas'
import { a4 } from './paper'

const pixelsPerInch = 96
const pointsPerInch = 72
const scale = 300 / pixelsPerInch

function filenamePart(value: string) {
  return Array.from(value.trim().replace(/[/\\:*?"<>|\p{Cc}]/gu, '-'))
    .slice(0, 55)
    .join('')
    .replace(/^[. ]+|[. ]+$/g, '')
}

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.hidden = true
  document.body.append(link)
  try {
    link.click()
  }
  finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
  }
}

async function renderPng(root: HTMLElement, element: HTMLElement, size: { width: number, height: number }): Promise<Blob> {
  const doc = root.ownerDocument
  const canvas = doc.createElement('canvas')
  canvas.width = Math.round(size.width * scale)
  canvas.height = Math.round(size.height * scale)
  const frames = new Set(doc.querySelectorAll('iframe.html2canvas-container'))
  try {
    const rendering = html2canvas(element, {
      canvas,
      scale,
      width: canvas.width / scale,
      height: canvas.height / scale,
      scrollX: 0,
      scrollY: 0,
      backgroundColor: root.dataset.inverted === 'true' ? '#111' : '#fff',
      logging: false,
      removeContainer: false,
      ignoreElements(node) {
        const parent = node.parentElement
        if (parent === doc.body)
          return node !== root && !node.matches('style, link[rel="stylesheet"]')
        if (parent && parent !== element && parent.contains(element) && root.contains(parent))
          return !node.contains(element)
        return false
      },
      onclone(clonedDoc, clonedElement) {
        const clonedRoot = clonedElement.closest<HTMLElement>('.printer-output')!
        clonedRoot.replaceChildren(clonedElement)
        clonedRoot.style.position = 'static'
        // The app shell uses Tailwind colors that html2canvas cannot parse.
        clonedDoc.documentElement.style.backgroundColor = 'transparent'
        clonedDoc.body.style.backgroundColor = 'transparent'
      },
    })
    // html2canvas 1.4 appends its iframe synchronously. Track only this capture's clone.
    const frame = [...doc.querySelectorAll('iframe.html2canvas-container')].find(frame => !frames.has(frame))
    await rendering.finally(() => frame?.remove())
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode the sheet')), 'image/png')
    })
  }
  finally {
    canvas.width = canvas.height = 0
  }
}

export async function exportSheets(
  format: 'png' | 'pdf',
  root: HTMLElement,
  sheets: readonly PrinterSheetContent[],
  orientation: Orientation,
  batchTitle: string,
  isCurrent: () => boolean,
) {
  if (!isCurrent())
    return
  const papers = Array.from(root.querySelectorAll<HTMLElement>('[data-printer-paper]'))
  if (!papers.length || papers.length !== sheets.length)
    throw new Error('The selected print sheets are unavailable')

  const single = papers.length === 1
  const title = single ? sheets[0].title : batchTitle
  const filename = `FMC-${filenamePart(title) || 'scramble-sheets'}`
  if (format === 'png') {
    const files = []
    for (const [index, paper] of papers.entries()) {
      if (!isCurrent())
        return
      const { number, roundNumber, title } = sheets[index]
      const label = roundNumber ? `R${roundNumber}-A${number}` : number
      const name = single ? filename : `${label}-${filenamePart(title) || 'FMC'}`
      // The PNG is a standalone slip even if its print slot scales it on A4.
      const { width, height } = getComputedStyle(paper)
      const size = { width: Number.parseFloat(width), height: Number.parseFloat(height) }
      files.push({ name, blob: await renderPng(root, paper, size) })
    }
    if (isCurrent()) {
      for (const { name, blob } of files)
        download(blob, `${name}.png`)
    }
    return
  }

  const { PDFDocument } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  pdf.setTitle(title)
  const { width, height } = a4[orientation]
  const singleSlip = single && root.dataset.mode === 'slip'
  const pages = singleSlip ? papers : Array.from(root.querySelectorAll<HTMLElement>('.printer-page'))
  for (const page of pages) {
    if (!isCurrent())
      return
    const size = page.getBoundingClientRect()
    const pageSize: [number, number] = singleSlip
      ? [size.width * pointsPerInch / pixelsPerInch, size.height * pointsPerInch / pixelsPerInch]
      : [width * pointsPerInch / 25.4, height * pointsPerInch / 25.4]
    const png = await renderPng(root, page, size)
    const image = await pdf.embedPng(await png.arrayBuffer())
    pdf.addPage(pageSize).drawImage(image, { x: 0, y: 0, width: pageSize[0], height: pageSize[1] })
    await image.embed()
  }
  if (!isCurrent())
    return
  const bytes = await pdf.save()
  if (isCurrent())
    download(new Blob([bytes.slice().buffer], { type: 'application/pdf' }), `${filename}.pdf`)
}
