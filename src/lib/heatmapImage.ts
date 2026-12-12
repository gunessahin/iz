import { HEATMAP_HEIGHT, HEATMAP_WIDTH, heatmapSvg, type HeatmapData } from './heatmap'

export async function heatmapPng(data: HeatmapData, scale = 2): Promise<Uint8Array> {
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(heatmapSvg(data))}`
  await new Promise((resolve, reject) => {
    image.onload = resolve
    image.onerror = () => reject(new Error('Isı haritası çizilemedi'))
  })

  const canvas = document.createElement('canvas')
  canvas.width = HEATMAP_WIDTH * scale
  canvas.height = HEATMAP_HEIGHT * scale
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Isı haritası çizilemedi')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)

  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('Isı haritası çizilemedi'))), 'image/png')
  )
  return new Uint8Array(await blob.arrayBuffer())
}
