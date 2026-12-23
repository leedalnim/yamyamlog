// 목록의 사진이 그대로 커지며 상세 화면으로 (View Transitions, iOS 18+).
//
// 화면이 바뀌기 전과 뒤에 같은 이름(snack-photo)을 단 두 사진을 브라우저가 이어 준다.
// 지원하지 않는 기기나 '동작 줄이기'에서는 그냥 바로 바뀐다.
// 상세를 열면 맨 위로, 돌아오면 보던 자리로 스크롤도 맞춘다.
import { useCallback, useRef } from 'react'
import { flushSync } from 'react-dom'

type VT = { finished: Promise<void> }
type DocVT = Document & { startViewTransition?: (cb: () => Promise<void>) => VT }

const NAME = 'snack-photo'
const html = () => document.documentElement
const scroller = () => document.getElementById('root')

const canMorph = () =>
  typeof (document as DocVT).startViewTransition === 'function' &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** 사진은 저장소에서 조금 늦게 온다. 전환이 빈 칸을 찍지 않게 잠깐 기다린다 (길어야 0.3초).
 *  전환 중에는 화면이 멈춰 requestAnimationFrame 이 오지 않으므로 setTimeout 으로 본다 */
async function photoReady(selector: string) {
  for (let i = 0; i < 30; i++) {
    const img = document.querySelector<HTMLImageElement>(selector)
    if (img?.complete && img.naturalWidth) return
    await new Promise((r) => setTimeout(r, 10))
  }
}

export function useDetailMorph() {
  /** 상세에서 돌아온 목록인지 — 그때는 목록이 차례로 떠오르지 않고 제자리에 있어야 이어져 보인다 */
  const quiet = useRef(false)
  const from = useRef({ key: '', top: 0, hasPhoto: false })

  /** thumb: 커질 사진 칸. 없으면(사진 칸이 없는 줄) 화면만 부드럽게 바뀐다 */
  const open = useCallback((thumb: HTMLElement | null, hasPhoto: boolean, apply: () => void) => {
    const root = scroller()
    from.current = { key: thumb?.dataset.morph ?? '', top: root?.scrollTop ?? 0, hasPhoto }
    const change = () => {
      flushSync(apply)
      if (root) root.scrollTop = 0
    }
    if (!canMorph()) return change()
    // vt-on 은 계속 남는다: 상세 화면 자체의 등장 움직임을 끈다 (전환이 대신한다)
    html().classList.add('vt', 'vt-on')
    if (thumb) thumb.style.setProperty('view-transition-name', NAME)
    const t = (document as DocVT).startViewTransition!(async () => {
      change()
      if (hasPhoto) await photoReady('.detail-hero > img')
    })
    void t.finished.finally(() => html().classList.remove('vt'))
  }, [])

  /** animate: 화면 안 버튼으로 닫을 때만. 옆으로 쓸어 넘기기는 아이폰이 이미 움직여 준다 */
  const close = useCallback((animate: boolean, apply: () => void) => {
    quiet.current = true
    const change = () => {
      flushSync(apply)
      const root = scroller()
      if (root) root.scrollTop = from.current.top
    }
    if (!animate || !canMorph()) return change()
    html().classList.add('vt')
    let thumb: HTMLElement | null = null
    const t = (document as DocVT).startViewTransition!(async () => {
      change()
      const sel = `[data-morph="${CSS.escape(from.current.key)}"]`
      thumb = document.querySelector<HTMLElement>(sel)
      if (thumb && from.current.hasPhoto) await photoReady(sel + ' img')
      thumb?.style.setProperty('view-transition-name', NAME)
    })
    void t.finished.finally(() => {
      thumb?.style.removeProperty('view-transition-name')
      html().classList.remove('vt')
    })
  }, [])

  return { open, close, quiet }
}
