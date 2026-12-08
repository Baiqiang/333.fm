import min2phase from 'min2phase.js'

globalThis.onmessage = () => {
  try {
    min2phase.initFull()
    // With inverse output these filters keep the middle moves on a different
    // axis from the adjacent F and R' in the standard FMC wrapper.
    const moves = new min2phase.Search().solution(min2phase.randomCube(), 21, 1e9, 0, min2phase.INVERSE_SOLUTION, 1, 2).trim()
    if (!moves || moves.startsWith('Error')) {
      globalThis.postMessage(null)
      return
    }
    globalThis.postMessage(`R' U' F ${moves} R' U' F`)
  }
  catch {
    globalThis.postMessage(null)
  }
}
