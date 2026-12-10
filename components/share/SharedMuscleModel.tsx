'use client'

import { useEffect, useRef } from 'react'

/** The app's 3D muscle model in an iframe, lit up with one workout's sets per muscle group. */
export default function SharedMuscleModel({ sets }: { sets: Record<string, number> }) {
  const frame = useRef<HTMLIFrameElement>(null)

  useEffect(() => {
    const post = () => frame.current?.contentWindow?.postMessage(JSON.stringify({ type: 'muscles', sets }), '*')
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return
      try { if (JSON.parse(String(e.data)).type === 'ready') post() } catch { /* not ours */ }
    }
    window.addEventListener('message', onMessage)
    post() // in case the model loaded before this effect ran
    return () => window.removeEventListener('message', onMessage)
  }, [sets])

  return (
    <iframe ref={frame} src="/muscle-map/index.html" title="Model 3D mięśni trenowanych w tym treningu"
      className="block w-full h-[360px] border-0 bg-transparent" />
  )
}
