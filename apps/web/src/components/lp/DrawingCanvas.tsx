import { useEffect, useRef } from 'react'

interface Stroke {
  /** 紙（ページ）の座標 */
  points: { x: number; y: number }[]
  life: number
  isDrawing: boolean
}

const STROKE_WIDTH = 32
const FADE_MS = 1700
const POINT_STEP = 6
// 文章や操作の上では描かない（文章の選択や入力を邪魔しない）
const NOT_PAPER = 'a,button,input,textarea,select,label,summary,[role="button"],[data-no-ink]'

const isBackground = (target: EventTarget | null) =>
  target instanceof Element &&
  !target.closest(NOT_PAPER) &&
  !Array.from(target.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())

/**
 * 余白を押して動かすと、薄い筆あとが残って消える。マウスのある端末だけ。
 * 線が残っている間しか描画せず、画面ぶんの大きさしか持たないので、
 * スクロールや指の操作には一切かからない。
 */
export function DrawingCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context || !window.matchMedia('(pointer: fine)').matches) return

    let strokes: Stroke[] = []
    let current: Stroke | null = null
    let frame = 0
    let previousTime = 0

    const resize = () => {
      const scale = Math.min(window.devicePixelRatio, 1.5)
      canvas.width = window.innerWidth * scale
      canvas.height = window.innerHeight * scale
      context.setTransform(scale, 0, 0, scale, 0, 0)
    }

    const paint = (time: number) => {
      const elapsed = previousTime ? time - previousTime : 0
      previousTime = time
      context.clearRect(0, 0, window.innerWidth, window.innerHeight)
      context.lineCap = 'round'
      context.lineJoin = 'round'
      context.lineWidth = STROKE_WIDTH

      strokes = strokes.filter((stroke) => {
        if (!stroke.isDrawing) stroke.life -= elapsed / FADE_MS
        return stroke.life > 0
      })

      for (const { points, life } of strokes) {
        const color = `rgba(148, 163, 184, ${life * 0.3})`
        context.beginPath()
        if (points.length < 2) {
          context.fillStyle = color
          context.arc(points[0].x - window.scrollX, points[0].y - window.scrollY, STROKE_WIDTH / 2, 0, Math.PI * 2)
          context.fill()
          continue
        }
        context.strokeStyle = color
        context.moveTo(points[0].x - window.scrollX, points[0].y - window.scrollY)
        for (const point of points) context.lineTo(point.x - window.scrollX, point.y - window.scrollY)
        context.stroke()
      }

      if (strokes.length > 0) {
        frame = requestAnimationFrame(paint)
      } else {
        frame = 0
        canvas.style.visibility = 'hidden'
      }
    }

    const wake = () => {
      if (frame) return
      canvas.style.visibility = 'visible'
      previousTime = 0
      frame = requestAnimationFrame(paint)
    }

    const start = (event: MouseEvent) => {
      if (event.button !== 0 || !isBackground(event.target)) return
      // 引いている間に、まわりの文章が選択されないようにする
      event.preventDefault()
      window.getSelection()?.removeAllRanges()
      if (!frame) resize()
      current = { points: [{ x: event.pageX, y: event.pageY }], life: 1, isDrawing: true }
      strokes.push(current)
      wake()
    }

    // 点の間を埋めて、速く動かしても滑らかな線にする
    const extend = (event: MouseEvent) => {
      if (!current) return
      const last = current.points[current.points.length - 1]
      const dx = event.pageX - last.x
      const dy = event.pageY - last.y
      const count = Math.floor(Math.hypot(dx, dy) / POINT_STEP)
      for (let i = 1; i <= count; i++) {
        current.points.push({ x: last.x + (dx * i) / count, y: last.y + (dy * i) / count })
      }
    }

    const stop = () => {
      if (current) current.isDrawing = false
      current = null
    }

    window.addEventListener('resize', resize)
    window.addEventListener('mousedown', start)
    window.addEventListener('mousemove', extend, { passive: true })
    window.addEventListener('mouseup', stop)
    window.addEventListener('blur', stop)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      window.removeEventListener('mousedown', start)
      window.removeEventListener('mousemove', extend)
      window.removeEventListener('mouseup', stop)
      window.removeEventListener('blur', stop)
    }
  }, [])

  // カードや挿絵の上にも筆あとが残るよう前面に重ねる。クリックやスクロールは素通しする
  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className="pointer-events-none fixed inset-0 z-20 h-full w-full mix-blend-multiply"
      style={{ visibility: 'hidden' }}
    />
  )
}
