/** Reads an image file into a resized data URL, so user-supplied figures fit into a bank row. */
export async function fileToDataUrl(file: File, maxSide = 1400): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error('图片读取失败'))
    reader.readAsDataURL(file)
  })
  if (file.type === 'image/svg+xml' || file.size <= 350 * 1024) return dataUrl
  try {
    const img = new Image()
    img.src = dataUrl
    await img.decode()
    const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round((img.width || 1) * scale))
    canvas.height = Math.max(1, Math.round((img.height || 1) * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) return dataUrl
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.82)
  } catch {
    return dataUrl
  }
}
