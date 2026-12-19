import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

let total = 0
let scripts = 0
for (const item of readdirSync('dist', { recursive: true, withFileTypes: true })) {
  if (!item.isFile()) continue
  const path = join(item.parentPath, item.name)
  const size = statSync(path).size
  if (size > 6 * 1024 * 1024) throw new Error(`Asset exceeds 6 MiB: ${path}`)
  total += size
  if (path.endsWith('.js')) scripts += gzipSync(readFileSync(path)).length
}
console.log(
  `Total ${(total / 1048576).toFixed(2)} MiB, JavaScript ${Math.ceil(scripts / 1024)} KiB gzip`,
)
if (total > 46 * 1024 * 1024 || scripts > 480 * 1024)
  throw new Error('Check the 46 MiB asset and 480 KiB script budgets')
