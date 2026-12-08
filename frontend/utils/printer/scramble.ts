import { replaceQuote } from '@333fm/utils'
import { Algorithm, Cube, InvalidAlgorithmStringError } from 'insertionfinder'
import { printerAttemptAnchor, PrinterError } from './source'

const commonNotation = /(?:2?[URFDLB]w|[URFDLBurfdlbMESxyz])(?:2'?|'2?|3)?/y
// Expand slice turns into outer turns and rotations for insertionfinder.
const sliceTurns: Record<string, string> = {
  'M': 'R L\' x\'',
  'M\'': 'R\' L x',
  'M2': 'R2 L2 x2',
  'E': 'U D\' y\'',
  'E\'': 'U\' D y',
  'E2': 'U2 D2 y2',
  'S': 'F\' B z',
  'S\'': 'F B\' z\'',
  'S2': 'F2 B2 z2',
}

function diagramNotation(notation: string): string {
  return notation.split(' ').map((part) => {
    const moves = []
    commonNotation.lastIndex = 0
    while (commonNotation.lastIndex < part.length) {
      const match = commonNotation.exec(part)
      if (!match)
        throw new InvalidAlgorithmStringError(part)
      let move = match[0].replace(/3$/, '\'').replace(/2'$|'2$/, '2')
      if (/^[urfdlb]/.test(move))
        move = `${move[0].toUpperCase()}w${move.slice(1)}`
      moves.push(sliceTurns[move] ?? move)
    }
    return moves.join(' ')
  }).join(' ')
}

export interface PrinterScramble {
  key: string
  number: number
  roundNumber?: number
  notation: string
  facelets: string
}

export function toPrinterScramble(scramble: string, number = 1, roundNumber?: number): PrinterScramble {
  const notation = scramble.split('\n').map(line => line.split('//')[0]).join(' ').trim().replace(/\s+/g, ' ')
  if (!notation)
    throw new PrinterError('unpublished')

  const cube = new Cube()
  try {
    const normalized = replaceQuote(notation)
    let algorithm: Algorithm
    try {
      algorithm = new Algorithm(normalized)
    }
    catch {
      algorithm = new Algorithm(diagramNotation(normalized))
    }
    if (!(algorithm.twists.length || algorithm.inverseTwists.length || algorithm.rotation || algorithm.inverseRotation))
      throw new PrinterError('invalidData')
    cube.twist(algorithm)
  }
  catch {
    throw new PrinterError('invalidData')
  }

  return { key: printerAttemptAnchor(number, roundNumber), number, roundNumber, notation, facelets: cube.toFaceletString() }
}

export function generatePrinterScramble(signal: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    let worker: Worker
    try {
      worker = new Worker(new URL('./scramble.worker.ts', import.meta.url), { type: 'module' })
    }
    catch {
      reject(new PrinterError('generation'))
      return
    }

    let timeout: number
    function dispose() {
      window.clearTimeout(timeout)
      signal.removeEventListener('abort', abort)
      worker.terminate()
    }
    function abort() {
      dispose()
      reject(signal.reason)
    }
    function fail() {
      dispose()
      reject(new PrinterError('generation'))
    }
    timeout = window.setTimeout(fail, 30_000)
    signal.addEventListener('abort', abort, { once: true })
    worker.onerror = fail
    worker.onmessageerror = fail
    worker.onmessage = ({ data }: MessageEvent<string | null>) => {
      if (!data) {
        fail()
        return
      }
      dispose()
      resolve(data)
    }
    try {
      worker.postMessage('generate')
    }
    catch {
      fail()
    }
  })
}
