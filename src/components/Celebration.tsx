// 전원 잘 먹음 축하 — 모든 냥이가 '잘 먹음'인 기록을 저장하면 얼굴들이 차례로 뛰고
// 츄르와 하트가 쏟아진다. 저장하면 화면이 홈으로 바뀌므로 화면 밖(App)에 하나만 둔다.
import { useEffect, useState } from 'react'
import type { Cat, ReactionLevel } from '../data/types'
import { ActFace } from './ActFace'
import { HEART_D, NoPhoto } from './common'

const SHOW_MS = 2600
let show: ((cats: Cat[]) => void) | null = null

/** 모든 냥이가 잘 먹었는지. 한 마리뿐이면 '전원'이라 하기 어색해 빼 둔다 */
export const allGood = (cats: Cat[], reactions: Record<string, ReactionLevel>) =>
  cats.length >= 2 && cats.every((c) => reactions[c.id] === 'good')

export const celebrate = (cats: Cat[]) => show?.(cats)

/** 떨어지는 조각들. 자리와 때를 흩어 놓되 매번 같게 */
const BITS = Array.from({ length: 26 }, (_, i) => ({
  heart: i % 2 === 0,
  left: (i * 37 + 6) % 100,
  delay: ((i * 53) % 90) / 100,
  dur: 1.3 + ((i * 29) % 60) / 100,
  spin: ((i * 71) % 360) - 180,
  size: 16 + ((i * 13) % 12),
}))

export function Celebration() {
  const [now, setNow] = useState<{ cats: Cat[]; n: number } | null>(null)
  useEffect(() => {
    show = (cats) => setNow((p) => ({ cats, n: (p?.n ?? 0) + 1 }))
    return () => { show = null }
  }, [])
  useEffect(() => {
    if (!now) return
    const t = setTimeout(() => setNow(null), SHOW_MS)
    return () => clearTimeout(t)
  }, [now])
  if (!now) return null

  return (
    <div className="celebrate" key={now.n} role="status">
      {BITS.map((b, i) => (
        <span
          key={i}
          className="cb-bit"
          style={{ left: b.left + '%', width: b.size, animationDelay: b.delay + 's', animationDuration: b.dur + 's', ['--spin' as string]: b.spin + 'deg' }}
        >
          {b.heart ? <svg viewBox="0 0 14 14"><path d={HEART_D} /></svg> : <NoPhoto />}
        </span>
      ))}
      <div className="cb-card">
        <div className="cb-faces">
          {now.cats.map((c, i) => (
            <span key={c.id} style={{ animationDelay: 0.15 + i * 0.12 + 's' }}>
              <ActFace level="good" size={now.cats.length > 4 ? 40 : 54} playing={false} />
            </span>
          ))}
        </div>
        <b>모두 잘 먹었어요!</b>
      </div>
    </div>
  )
}
