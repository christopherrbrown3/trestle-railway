/**
 * A measured length or height as every part of the app writes it: one decimal, always, so the same
 * train never reads 110.97 m in one place and 111 m in another. Settings that only come in whole
 * steps, such as a brush size or the size of the board, are written as they are.
 */
export function metres(n: number) {
  const text = n.toFixed(1)
  return `${text === '-0.0' ? '0.0' : text} m`
}
