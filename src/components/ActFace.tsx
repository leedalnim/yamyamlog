// 연기하는 고양이 얼굴 — 반응을 고르는 순간 얼굴이 그 반응을 흉내 낸다.
//   잘 먹음: 츄르가 날아오고 냠냠 씹는다 / 보통: 갸우뚱하며 눈을 깜빡 / 안 먹음: 고개를 휙휙
//
// <img> 안의 그림은 CSS 로 눈·입을 따로 움직일 수 없어 여기서만 문서 안에 직접 그린다.
// 그림 파일의 path 순서(머리가 맨 앞)로 나눈다. 얼굴 그림을 바꾸면 PARTS 도 맞춘다.
import goodRaw from '../assets/faces/good.svg?raw'
import okRaw from '../assets/faces/ok.svg?raw'
import badRaw from '../assets/faces/bad.svg?raw'
import type { ReactionLevel } from '../data/types'
import { NoPhoto } from './common'

const PARTS: Record<ReactionLevel, string[]> = {
  good: ['head', 'mouth', 'mouth', 'eye', 'eye'],
  ok: ['head', 'eye', 'eye', 'mouth'],
  bad: ['head', 'eye', 'eye', 'mouth'],
}

const parse = (raw: string, parts: string[]) => ({
  viewBox: raw.match(/viewBox="([^"]+)"/)![1],
  paths: [...raw.matchAll(/<path d="([^"]+)" fill="([^"]+)"/g)].map((m, i) => ({ d: m[1], fill: m[2], part: parts[i] })),
})
const FACE = {
  good: parse(goodRaw, PARTS.good),
  ok: parse(okRaw, PARTS.ok),
  bad: parse(badRaw, PARTS.bad),
}

/** playing 이 켜져 있으면 한 번 연기한다. 다시 연기시키려면 key 를 바꾼다 */
export function ActFace({ level, size, playing }: { level: ReactionLevel; size: number; playing: boolean }) {
  const f = FACE[level]
  return (
    <span className={'act-face' + (playing ? ' play' : '')} data-level={level} aria-hidden>
      <svg width={size} viewBox={f.viewBox} fill="none">
        <path d={f.paths[0].d} fill={f.paths[0].fill} />
        <g className="af-features">
          {f.paths.slice(1).map((p, i) => (
            <path key={i} d={p.d} fill={p.fill} className={'af-' + p.part} />
          ))}
        </g>
      </svg>
      {playing && level === 'good' && (
        <>
          <NoPhoto className="af-treat" />
          <i className="af-crumb" /><i className="af-crumb" /><i className="af-crumb" />
        </>
      )}
    </span>
  )
}
