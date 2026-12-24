// 추천 사진 — 예전에 넣었지만 기록과 연결이 끊긴 사진을 바로 보여 주고 눌러서 다시 붙인다 (기록 수정)
import { useEffect, useRef, useState } from 'react'
import { fetchLostPhoto } from '../data/lostPhotos'
import { IconCheck } from './icons'

const STEP = 8

export function LostPhotoGrid({
  ids,
  selected,
  onPick,
  onClear,
}: {
  ids: string[]
  selected?: string
  onPick: (id: string, blob: Blob) => void
  onClear: () => void
}) {
  const [shown, setShown] = useState(STEP)
  // null = 받지 못함
  const [got, setGot] = useState<Record<string, { blob: Blob; url: string } | null>>({})
  const asked = useRef(new Set<string>())
  const urls = useRef<string[]>([])
  const alive = useRef(true)

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      urls.current.forEach((u) => URL.revokeObjectURL(u))
      urls.current = []
      asked.current.clear()
    }
  }, [])

  // 보이는 것만 받는다
  useEffect(() => {
    for (const id of ids.slice(0, shown)) {
      if (asked.current.has(id)) continue
      asked.current.add(id)
      void fetchLostPhoto(id).then((blob) => {
        if (!alive.current) return
        const url = blob ? URL.createObjectURL(blob) : ''
        if (url) urls.current.push(url)
        setGot((g) => ({ ...g, [id]: blob ? { blob, url } : null }))
      })
    }
  }, [ids, shown])

  const cells = ids.slice(0, shown).filter((id) => got[id] !== null)
  return (
    <div className="pk-wrap" style={{ marginTop: 20 }}>
      <div className="pk-head">
        <b>추천 사진</b>
        <span>{selected ? '다시 누르면 취소돼요' : '예전에 넣었던 사진이에요'}</span>
      </div>
      {cells.length === 0 ? (
        <div className="pk-empty">사진을 가져오지 못했어요. 인터넷 연결을 확인해 주세요</div>
      ) : (
        <div className="pk-grid pk-cols4">
          {cells.map((id, i) => {
            const p = got[id]
            return (
              <button
                type="button"
                key={id}
                className={'pk-cell' + (selected === id ? ' on' : '') + (p ? '' : ' busy')}
                disabled={!p}
                onClick={() => p && (selected === id ? onClear() : onPick(id, p.blob))}
                aria-pressed={selected === id}
                aria-label={`추천 사진 ${i + 1}`}
              >
                {p && <img src={p.url} alt="" />}
                {selected === id && <span className="pk-ck"><IconCheck size={13} /></span>}
              </button>
            )
          })}
        </div>
      )}
      {ids.length > shown && (
        <div className="pk-more">
          <button type="button" onClick={() => setShown((n) => n + STEP)}>사진 더 보기</button>
        </div>
      )}
    </div>
  )
}
