// 기록과 연결이 끊긴 예전 사진을 보고 골라 다시 붙이는 창 (기록 수정)
import { useEffect, useState } from 'react'
import { fetchLostPhoto } from '../data/lostPhotos'
import { useBackGuard } from '../lib/useBackGuard'
import { IconCheck } from './icons'

export function LostPhotoSheet({ ids, onPick, onClose }: { ids: string[]; onPick: (blob: Blob) => void; onClose: () => void }) {
  useBackGuard(true, onClose)
  const [got, setGot] = useState<Record<string, { blob: Blob; url: string }>>({})
  const [done, setDone] = useState(false)
  const [sel, setSel] = useState<string>()

  useEffect(() => {
    let alive = true
    const urls: string[] = []
    const queue = [...ids]
    // 네 장씩 나눠 받는다
    const worker = async () => {
      for (let id = queue.shift(); id && alive; id = queue.shift()) {
        const blob = await fetchLostPhoto(id)
        if (!blob || !alive) continue
        const url = URL.createObjectURL(blob)
        urls.push(url)
        const key = id
        setGot((g) => ({ ...g, [key]: { blob, url } }))
      }
    }
    void Promise.all([worker(), worker(), worker(), worker()]).then(() => alive && setDone(true))
    return () => {
      alive = false
      urls.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [ids])

  const shown = ids.filter((id) => got[id])
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <h2 className="sheet-title">예전 사진 고르기</h2>
        {shown.length === 0 ? (
          <div className="pk-empty">{done ? '사진을 가져오지 못했어요. 인터넷 연결을 확인해 주세요' : '불러오는 중…'}</div>
        ) : (
          <div className="pk-grid pk-cols3">
            {shown.map((id, i) => (
              <button
                type="button"
                key={id}
                className={'pk-cell' + (sel === id ? ' on' : '')}
                onClick={() => setSel(sel === id ? undefined : id)}
                aria-pressed={sel === id}
                aria-label={`예전 사진 ${i + 1}`}
              >
                <img src={got[id].url} alt="" />
                {sel === id && <span className="pk-ck"><IconCheck size={13} /></span>}
              </button>
            ))}
          </div>
        )}
        {shown.length > 0 && !done && <div className="pk-end">더 불러오는 중…</div>}
        <div className="pk-src" style={{ textAlign: 'center' }}>서버에 남아 있던 사진이에요 · 저장을 눌러야 바뀌어요</div>
        <div className="pk-actions">
          <div className="pk-actions-row">
            <button type="button" className="pk-cancel" onClick={onClose}>그만두기</button>
            <button className="nv-go" disabled={!sel} onClick={() => sel && onPick(got[sel].blob)}>
              {sel ? '이 사진 쓰기' : '사진을 골라 주세요'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
