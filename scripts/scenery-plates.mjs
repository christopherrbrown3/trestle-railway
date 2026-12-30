// Rebuild the editor's transparent strips from the models used on the board: scenery.png, and
// scenery-summer.png for the kinds that grow green off Appalachian land.
import { writeFile } from 'node:fs/promises'
import sharp from 'sharp'
import { withRenderer } from './renderer.mjs'

const width = 160
const height = 120
const inset = 4
const size = 800
const path = 'public/scenery.png'
const summerPath = 'public/scenery-summer.png'
await withRenderer('webkit', { width: size, height: size }, async (page, version) => {
  const errors = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  const { plates, summer } = await page.evaluate(
    async ({ size }) => {
      const THREE = await import('/node_modules/three/build/three.module.js')
      const { objects } = await import('/src/world/types.ts')
      const { isTree, RAIL_TOP, SCENERY } = await import('/src/editor/scenery.ts')
      const { gltf, useRenderer } = await import('/src/stock/loader.ts')
      const { forest } = await import('/src/view/forest.ts')
      const { woodlandKind } = await import('/src/view/planting.ts')
      const { fetchKit, fetchDetail } = await import('/src/view/kit.ts')
      const { woodland } = await import('/src/view/woodland.ts')
      const { release } = await import('/src/view/parts.ts')
      const { loadMaps } = await import('/src/view/materials.ts')
      const { ridgePanorama } = await import('/src/view/sky.ts')
      const { createVillage } = await import('/src/village/index.ts')
      const { isTown } = await import('/src/village/appalachian/town.ts')
      const { isTrackside } = await import('/src/village/appalachian/trackside.ts')
      const { emptyLayout } = await import('/src/world/lichtensee.ts')
      const { SUMMER } = await import('/src/ui/tray-model.ts')
      const { Field } = await import('/src/world/field.ts')
      const { RailGraph } = await import('/src/rail/index.ts')

      // Azimuth from the front (+Z), elevation, seed and an optional exposure for dark finishes.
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
        oak: [39, 1, 6],
        maple: [9, 2, 6],
        poplar: [32, 6, 1],
        laurel: [-42, 5, 4],
        outcrop: [28, 17, 4],
        coalpile: [94, 13, 3],
        depot: [-47, 6, 1, 1.5],
        tipple: [26, 9, 1, 1.85],
        camphouse: [-26, 11, 4, 1.35],
        store: [24, 10, 1, 1.55],
        chapel: [29, 12, 1],
        tank: [55, 10, 2, 1.85],
        signal: [62, 5, 3],
        mailcart: [-24, 16, 1, 1.35],
        crossbuck: [9, 6, 1],
      }
      const canvas = document.querySelector('canvas')
      const copy = document.createElement('canvas')
      const pixels = copy.getContext('2d', { willReadFrequently: true })
      const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true })
      useRenderer(renderer)
      renderer.toneMapping = THREE.ACESFilmicToneMapping
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = THREE.PCFShadowMap
      const scene = new THREE.Scene()
      const maps = await loadMaps(() => {})
      const ridges = ridgePanorama()
      scene.environmentIntensity = 0.51
      const key = new THREE.DirectionalLight(0xffeed7, 3.5)
      const rim = new THREE.DirectionalLight(0xffefcc, 2.2)
      key.castShadow = true
      key.shadow.mapSize.set(1024, 1024)
      key.shadow.bias = -0.00015
      scene.add(key, key.target, rim, rim.target, new THREE.HemisphereLight(0xddeeff, 0xf0cfad, 1.42))
      const layout = emptyLayout()
      const field = new Field(layout, new RailGraph(layout.network))
      const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)

      // A level patch in the red maple drift. A plain board would give the trees summer leaves.
      const bench = { ...emptyLayout('Plates', 'standard'), land: 'appalachian' }
      const bank = new Field(bench, new RailGraph(bench.network))
      bank.heights.fill(0)
      // The same patch on plain land, where the leaves have not turned.
      const lawn = emptyLayout('Plates', 'standard')
      const meadow = new Field(lawn, new RailGraph(lawn.network))
      meadow.heights.fill(0)
      const kit = fetchKit(gltf)
      await fetchDetail(gltf, kit, await kit.base)

      function pose(root, piece, bearing, elevation, perspective) {
        // The woods and village kits choose detail through a perspective lens and share
        // geometry across models. Frame the editor footprint until we have a silhouette to fit.
        const { half, height } = SCENERY[piece.kind]
        const bounds = perspective
          ? new THREE.Box3().setFromCenterAndSize(
              new THREE.Vector3(piece.x, height / 2, piece.z),
              new THREE.Vector3(2 * half[0], height, 2 * half[1]),
            )
          : new THREE.Box3().setFromObject(root)
        const centre = bounds.getCenter(new THREE.Vector3())
        const r = bounds.getSize(new THREE.Vector3()).length() * 0.52
        const angle = (bearing * Math.PI) / 180
        const camera = perspective
          ? new THREE.PerspectiveCamera(20, 1, 0.01, 10 * r)
          : new THREE.OrthographicCamera(-r, r, r, -r, 0.01, 8 * r)
        camera.position
          .setFromSphericalCoords(
            (perspective ? 6 : 4) * r,
            Math.PI / 2 - (elevation * Math.PI) / 180,
            angle,
          )
          .add(centre)
        camera.lookAt(centre)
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
        return camera
      }

      // Fit the visible silhouette. Empty tree instances, station footings and
      // the contact shadow plane should never determine the thumbnail scale.
      function frame(kind, size) {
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
        return {
          png: copy.toDataURL(),
          box: { left, top, width: right - left + 1, height: bottom - top + 1 },
        }
      }

      async function model(piece, patch = bank) {
        const { kind } = piece
        // Coal is in Details on the shelf but comes from the same kit as sandstone.
        if (woodlandKind(kind, false)) {
          piece.x = -36
          piece.z = 48
          const woods = woodland(patch, [piece], gltf, maps)
          await woods.ready
          const [subject] = [...woods.plants, ...woods.stones]
          return { root: woods.root, detail: `${subject.model}-near`, dispose: woods.dispose }
        }
        if (isTree(kind)) {
          layout.pieces = [piece]
          const root = forest(field, maps)
          root.position.y = -field.at(0, 0)
          return { root }
        }
        // The village mounts the middle and far tipples. Photograph the full Blender file.
        if (kind === 'tipple') {
          const { scene: root } = await gltf.loadAsync('/village/tipple-detail.glb')
          root.traverse((node) => {
            if (!node.isMesh) return
            node.castShadow = node.receiveShadow = true
            if (node.material.name === 'Glow') node.material.emissiveIntensity = 0
          })
          return { root }
        }
        // Shared slots, including Traveller, keep the Alpine models.
        const village = createVillage([piece], false, gltf)
        await Promise.all([village.ready, village.arrived])
        village.setNight(kind === 'lamp' ? 1 : 0.22, false)
        const detail = isTown(piece) || isTrackside(piece) ? '_Satin_full' : undefined
        return { ...village, detail }
      }

      try {
        const frames = []
        const green = []
        const shots = [
          ...objects.map((kind) => [kind, bank, frames]),
          ...SUMMER.map((kind) => [kind, meadow, green]),
        ]
        for (const [kind, patch, strip] of shots) {
          // The 36 m depot needs twice the pixels to show close detail from end to end.
          const resolution = kind === 'depot' ? 2 * size : size
          if (copy.width !== resolution) {
            renderer.setSize(resolution, resolution)
            copy.width = copy.height = resolution
          }
          const [bearing, elevation, seed, exposure = 1.15] = sittings[kind]
          const piece = { kind, seed, id: kind, x: 0, y: 0, z: 0, lift: 0, yaw: 0, scale: 1 }
          const subject = await model(piece, patch)
          const { root, detail } = subject
          root.traverse((node) => {
            if (node.material?.transparent) node.visible = false
          })
          const autumn = SCENERY[kind].theme === 'appalachian'
          scene.environment = autumn && patch === bank ? ridges : maps.alps
          // The unturned leaves are pale enough to wash out under the exposure of the autumn ones.
          renderer.toneMappingExposure = patch === meadow ? 0.82 : exposure
          // The tipple's origin is at rail top, the depot's on its paving.
          floor.constant =
            kind === 'tipple' ? RAIL_TOP : kind === 'depot' ? RAIL_TOP + SCENERY.platform.height : 0
          renderer.clippingPlanes = isTree(kind) || autumn ? [floor] : []
          scene.add(root)
          const camera = pose(root, piece, bearing, elevation, !!detail)
          if (detail && subject.setDetail) {
            // The village requests the close file on the second picture, as on the board.
            for (let i = 0; i < 2; i++) {
              subject.setDetail(resolution, true)
              renderer.render(scene, camera)
            }
            await subject.settled()
          }
          renderer.render(scene, camera)
          if (
            detail &&
            !root.getObjectsByProperty('visible', true).some((m) => m.name.endsWith(detail))
          )
            throw Error(`Missing close detail: ${kind}`)
          strip.push(frame(kind, resolution))
          subject.dispose?.()
          if (root.parent) release(root)
        }
        return { plates: frames, summer: green }
      } finally {
        ridges.dispose()
        for (const map of Object.values(maps)) map.dispose()
        key.shadow.dispose()
        renderer.dispose()
      }
    },
    { size },
  )
  if (errors.length) throw Error(errors.join('\n'))
  // Reduce each silhouette once, with the same Lanczos filter even on the smallest lettering.
  const background = '#0000'
  const cell = { width: width - 2 * inset, height: height - 2 * inset, channels: 4 }
  async function write(to, pictures) {
    const cells = []
    for (const [i, { png, box }] of pictures.entries()) {
      const input = await sharp(Buffer.from(png.split(',')[1], 'base64'))
        .extract(box)
        .resize(cell.width, cell.height, { fit: 'contain', background })
        .raw()
        .toBuffer()
      cells.push({ input, raw: cell, left: i * width + inset, top: inset })
    }
    const raw = { width: width * pictures.length, height, channels: 4 }
    const rgba = await sharp({ create: { ...raw, background } })
      .composite(cells)
      .raw()
      .toBuffer()
    // Rounding RGB to multiples of five costs at most two steps in eight bits. Keep the
    // full alpha of fine edges, especially spokes and foliage.
    for (let i = 0; i < rgba.length; i += 4)
      for (let c = i; c < i + 3; c++) rgba[c] = Math.round(rgba[c] / 5) * 5
    const data = await sharp(rgba, { raw })
      .png({ compressionLevel: 9, adaptiveFiltering: true })
      .toBuffer()
    if (data.length > 512 * 1024) throw Error(`Scenery strip exceeds 512 KiB: ${data.length} bytes`)
    await writeFile(to, data)
    console.log(`WebKit ${version} • ${to} • ${raw.width} × ${height} • ${data.length} bytes`)
  }
  await write(path, plates)
  await write(summerPath, summer)
})
