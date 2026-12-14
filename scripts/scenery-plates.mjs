// Rebuild the editor's single transparent strip from the same generators used on the board.
import { writeFile } from 'node:fs/promises'
import { withRenderer } from './renderer.mjs'

const width = 160
const height = 120
const path = 'public/scenery.png'
await withRenderer('webkit', { width: 800, height: 800 }, async (page, version) => {
  const errors = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  const { png, kinds } = await page.evaluate(
    async ({ width, height }) => {
      const THREE = await import('/node_modules/three/build/three.module.js')
      const { objects } = await import('/src/world/types.ts')
      const { isTree } = await import('/src/editor/scenery.ts')
      const { forest } = await import('/src/view/forest.ts')
      const { release } = await import('/src/view/parts.ts')
      const { loadMaps } = await import('/src/view/materials.ts')
      const { createVillage } = await import('/src/village/index.ts')
      const { emptyLayout } = await import('/src/world/lichtensee.ts')
      const { Field } = await import('/src/world/field.ts')
      const { RailGraph } = await import('/src/rail/index.ts')

      // Azimuth from the front (+Z), elevation and a fixed variation for each miniature.
      const sittings = {
        pine: [22, 8, 8],
        larch: [20, 7, 2],
        birch: [26, 8, 5],
        boulder: [24, 25, 1],
        shrub: [36, 15, 11],
        station: [32, 21, 1],
        platform: [-34, 36, 1],
        chalet: [-32, 19, 4],
        church: [37, 17, 1],
        inn: [29, 18, 1],
        shed: [-32, 22, 4],
        bench: [-33, 23, 1],
        traveler: [19, 8, 8],
        luggage: [-20, 21, 1],
        lamp: [-86, 14, 1],
        fence: [42, 18, 1],
        van: [35, 18, 1],
      }
      const atlas = document.createElement('canvas')
      atlas.width = width * objects.length
      atlas.height = height
      const context = atlas.getContext('2d')
      context.imageSmoothingQuality = 'high'
      const canvas = document.querySelector('canvas')
      const size = 800
      const copy = document.createElement('canvas')
      copy.width = copy.height = size
      const pixels = copy.getContext('2d', { willReadFrequently: true })
      const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
      renderer.setSize(size, size)
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.15
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFShadowMap
      const scene = new THREE.Scene()
      const maps = await loadMaps(() => {})
      scene.environment = maps.alps
      scene.environmentIntensity = 0.51
      const key = new THREE.DirectionalLight(0xffeed7, 3.5)
      const rim = new THREE.DirectionalLight(0xffefcc, 2.2)
      key.castShadow = true
      key.shadow.mapSize.set(1024, 1024)
      key.shadow.bias = -0.00015
      scene.add(key, key.target, rim, rim.target, new THREE.HemisphereLight(0xddeeff, 0xf0cfad, 1.42))
      const camera = new THREE.OrthographicCamera()
      const layout = emptyLayout()
      const field = new Field(layout, new RailGraph(layout.network))
      const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

      function pose(root, bearing, elevation) {
        const bounds = new THREE.Box3().setFromObject(root)
        const centre = bounds.getCenter(new THREE.Vector3())
        const r = bounds.getSize(new THREE.Vector3()).length() * 0.52
        const angle = (bearing * Math.PI) / 180
        camera.position
          .setFromSphericalCoords(4 * r, Math.PI / 2 - (elevation * Math.PI) / 180, angle)
          .add(centre)
        camera.lookAt(centre)
        Object.assign(camera, { left: -r, right: r, bottom: -r, top: r, near: 0.01, far: 8 * r })
        camera.updateProjectionMatrix()
        key.target.position.copy(centre)
        rim.target.position.copy(centre)
        key.position.setFromSphericalCoords(4 * r, 0.78, angle - 0.88).add(centre)
        rim.position.setFromSphericalCoords(4 * r, 1.04, angle + 2.45).add(centre)
        Object.assign(key.shadow.camera, {
          left: -r,
          right: r,
          bottom: -r,
          top: r,
          near: 0.01,
          far: 8 * r,
        })
        key.shadow.camera.updateProjectionMatrix()
        key.shadow.normalBias = 0.003 * r
      }

      // Fit the visible silhouette. Empty tree instances, station footings and
      // the contact shadow plane should never determine the thumbnail scale.
      function frame(kind, index) {
        pixels.clearRect(0, 0, size, size)
        pixels.drawImage(canvas, 0, 0)
        const data = pixels.getImageData(0, 0, size, size).data
        let left = size,
          right = -1,
          top = size,
          bottom = -1
        for (let y = 0; y < size; y++) {
          for (let x = 0; x < size; x++) {
            if (data[4 * (y * size + x) + 3] < 8) continue
            left = Math.min(left, x)
            right = Math.max(right, x)
            top = Math.min(top, y)
            bottom = Math.max(bottom, y)
          }
        }
        if (
          left >= right ||
          top >= bottom ||
          !left ||
          !top ||
          right >= size - 1 ||
          bottom >= size - 1
        )
          throw Error(`Empty or clipped model: ${kind}`)
        const w = right - left + 1
        const h = bottom - top + 1
        const fit = Math.min((width - 8) / w, (height - 8) / h)
        context.drawImage(
          copy,
          left,
          top,
          w,
          h,
          index * width + (width - w * fit) / 2,
          (height - h * fit) / 2,
          w * fit,
          h * fit,
        )
      }
      try {
        for (const [index, kind] of objects.entries()) {
          const [bearing, elevation, seed] = sittings[kind]
          const piece = { kind, seed, id: kind, x: 0, y: 0, z: 0, lift: 0, yaw: 0, scale: 1 }
          const grove = isTree(kind)
          layout.pieces = [piece]
          const building = grove ? undefined : createVillage([piece])
          await building?.ready
          building?.setNight(kind === 'lamp' ? 1 : 0.22)
          const root = building?.root ?? forest(field, maps)
          if (grove) root.position.y = -field.at(0, 0)
          root.traverse((node) => {
            if (node.material?.transparent) node.visible = false
          })
          renderer.clippingPlanes = grove ? [floor] : []
          scene.add(root)
          pose(root, bearing, elevation)
          renderer.render(scene, camera)
          frame(kind, index)
          if (building) building.dispose()
          else release(root)
        }
        return { png: atlas.toDataURL('image/png'), kinds: objects }
      } finally {
        for (const map of Object.values(maps)) map.dispose()
        key.shadow.dispose()
        renderer.dispose()
      }
    },
    { width, height },
  )
  if (errors.length) throw Error(errors.join('\n'))
  const data = Buffer.from(png.split(',')[1], 'base64')
  await writeFile(path, data)
  console.log(
    `WebKit ${version} • ${path} • ${width * kinds.length} × ${height} • ${data.length} bytes`,
  )
})
