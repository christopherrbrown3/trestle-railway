import {
  EquirectangularReflectionMapping,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
} from 'three'

const sources = [
  'grass',
  'scrub',
  'rock',
  'rock-n',
  'oak',
  'ballast',
  'ballast-n',
  'masonry',
  'masonry-n',
  'alps',
] as const
type Source = (typeof sources)[number]
export type Maps = Record<Source, Texture>

export async function loadMaps(progress: (count: number, total: number) => void) {
  const loader = new TextureLoader()
  const maps = {} as Maps
  let count = 0
  await Promise.all(
    sources.map(async (name) => {
      const tex = await loader.loadAsync(`./materials/${name}.jpg`)
      tex.name = name
      if (name === 'alps') tex.mapping = EquirectangularReflectionMapping
      else {
        tex.wrapS = tex.wrapT = RepeatWrapping
        tex.anisotropy = 4
      }
      if (!name.endsWith('-n')) tex.colorSpace = SRGBColorSpace
      maps[name] = tex
      progress(++count, sources.length)
    }),
  )
  return maps
}
