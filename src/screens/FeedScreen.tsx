import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BaseChooser,
  BaseTag,
  KindChooser,
  KindTag,
  NoPhoto,
  ReactionEditor,
  ReactionFaces,
  useCatsAndGroups,
  usePhotoURL,
} from '../components/common'
import type { Cat, ReactionLevel, Snack } from '../data/types'
import { REACTION_META } from '../data/types'
import { deleteSnack, listSnacks, savePhoto, toggleFavorite, updateSnack } from '../data/repo'
import { LostPhotoGrid } from '../components/LostPhotoGrid'
import { PhotoFindSheet } from '../components/photoPick'
import { listLostPhotos } from '../data/lostPhotos'
import { PhotoEditSheet } from '../components/PhotoEditSheet'
import { photoSearchState } from '../lib/photoSearch'
import { compressImage } from '../lib/image'
import { IconClose, IconCamera, IconChevronLeft, IconChevronRight, IconPencil, IconSearch, IconSliders, IconStar, IconTrash } from '../components/icons'
import bannerCatUrl from '../assets/cat-bowl.png'
// 손그림 고양이(CatDoodle)는 앱의 다른 일러스트와 결이 안 맞아 어설퍼 보였다.
// '아직 없음'은 자는 고양이, '검색해도 안 나옴'은 찾다 갸웃하는 고양이로
// 상황에 맞춰 나눠 쓴다.
import emptyCatUrl from '../assets/cat-cushion.png'
import noResultCatUrl from '../assets/no-result.png'
// 로고 안의 '흰색' 부분은 사실 배경이 비쳐 보이는 구멍이라, 다크 모드에서
// 흰 덩어리로 남지 않으려면 페이지 배경색을 따라가야 한다. 그러려면
// <img> 가 아니라 문서 안에 직접 그려야 CSS 변수가 닿는다.
import logoRaw from '../assets/logo.svg?raw'

// 로고 구멍(배경색)을 모드별 배경색으로 채운 그림 두 장 — styles.css 의 --bg 와 같은 값
const logoUrl = (ink: string) =>
  'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(logoRaw.split('var(--ink)').join(ink))
const LOGO_LIGHT = logoUrl('#33292a')
const LOGO_DARK = logoUrl('#f2ead9')
import { matches } from '../lib/hangul'
import { splitBase } from '../lib/base'
import { fullLongDate } from '../lib/date'
import { useBackGuard } from '../lib/useBackGuard'
import { useSticky } from '../lib/useSticky'
import { useDetailMorph } from '../lib/morph'
import { allGood, celebrate } from '../components/Celebration'



/** 홈 최근 기록을 처음에 몇 개까지 보여줄지 (통계 기록 목록과 같게) */
const FEED_PAGE = 10

export function FeedScreen({
  onAdd,
  onChanged,
  syncStuck,
  onSyncStuck,
  unsaved,
  backup,
  onBackup,
  onBackupLater,
}: {
  onAdd: () => void
  onChanged: () => void
  /** 서버에 며칠째 못 닿고 있으면 채워진다 (days: 마지막으로 맞춘 뒤 지난 날) */
  syncStuck?: { days: number | null; hint: string } | null
  onSyncStuck?: () => void
  /** 방금 바꾼 것이 아직 서버에 못 올라갔다 */
  unsaved?: boolean
  /** 백업할 때가 됐으면 채워진다 (days: 지난 날, 한 번도 안 했으면 null) */
  backup?: { days: number | null }
  onBackup?: () => void
  onBackupLater?: () => void
}) {
  const { cats } = useCatsAndGroups()
  const [snacks, setSnacks] = useState<Snack[]>([])
  const [filter, setFilter] = useSticky<string>('filter', 'all') // 'all' | 종류(kind) | '기타'
  const [viewing, setViewing] = useState<Snack | null>(null)
  const [filterOpen, setFilterOpen] = useState(false)
  // 필터는 다른 화면에 다녀와도 남는다 (앱을 켜 둔 동안). useSticky 참고
  const [catId, setCatId] = useSticky<string>('catId', '') // '' = 전체 냥이
  const [level, setLevel] = useSticky<'' | ReactionLevel>('level', '') // '' = 반응 무관
  const [sort, setSort] = useSticky<'recent' | 'name' | 'good'>('sort', 'recent')
  // 잘 먹는 냥이가 몇 마리 이상인 것만 (0 = 상관없음, -1 = 모두)
  const [minGood, setMinGood] = useSticky('minGood', 0)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  // 기록이 쌓이면 홈이 끝없이 길어진다 — 처음엔 몇 개만
  // 처음 10개, '더 보기'마다 10개씩 더
  const [shown, setShown] = useState(FEED_PAGE)

  // 뒤로 제스처로 한 단계씩 닫히게 한다
  const morph = useDetailMorph()
  useBackGuard(!!viewing, () => morph.close(false, () => setViewing(null)))
  useBackGuard(filterOpen, () => setFilterOpen(false))
  useBackGuard(searchOpen, () => { setQuery(''); setSearchOpen(false) })

  async function reload() {
    setSnacks(await listSnacks())
  }
  useEffect(() => {
    void reload()
  }, [])

  // 기록에 실제로 있는 종류들로 필터 칩 구성
  const kinds = useMemo(() => {
    const seen = new Map<string, number>()
    let etc = 0
    for (const s of snacks) {
      if (s.kind) seen.set(s.kind, (seen.get(s.kind) ?? 0) + 1)
      else etc++
    }
    const list = [...seen.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k)
    if (etc > 0) list.push('기타')
    return list
  }, [snacks])

  // 반응은 화면에 칩으로 보이므로 시트 배지에서는 빼고 센다
  const activeCount = (catId ? 1 : 0) + (level ? 1 : 0) + (sort !== 'recent' ? 1 : 0) + (minGood ? 1 : 0)
  /** '최근 기록' 오른쪽에 보일 고른 조건 (종류는 빼고) */
  const filterSummary = [
    catId ? cats.find((c) => c.id === catId)?.name : '',
    level ? REACTION_META[level].label : '',
    minGood === -1 ? '모두 잘 먹음' : minGood ? `${minGood}마리 이상` : '',
    sort === 'good' ? '잘 먹는 순' : sort === 'name' ? '이름순' : '',
  ]
    .filter(Boolean)
    .join(' · ')
  /** 이 기록을 잘 먹은 냥이 수 */
  const goodCount = (s: Snack) => Object.values(s.reactions).filter((v) => v === 'good').length
  /** '잘 먹는 냥이 수' 조건에 맞는지 (-1 = 모든 냥이) */
  const enoughGood = (s: Snack) => !minGood || goodCount(s) >= (minGood === -1 ? Math.max(cats.length, 1) : minGood)

  const filtered = useMemo(() => {
    let list = snacks
    if (filter === 'fav') list = list.filter((s) => s.favorite)
    else if (filter === '기타') list = list.filter((s) => !s.kind)
    else if (filter !== 'all') list = list.filter((s) => s.kind === filter)

    // 이름뿐 아니라 재료·메모까지 훑는다 — '닭가슴살'로 여러 제품이 잡히게.
    // 'ㅈㄱㅎㅋ' 처럼 초성만 치면 초성으로 비교한다.
    const q = query.trim()
    if (q) {
      list = list.filter((s) =>
        [s.name, s.kind, s.base, s.memo]
          .filter(Boolean)
          .some((v) => matches(v as string, q)),
      )
    }

    if (catId) list = list.filter((s) => !!s.reactions[catId])
    if (minGood) list = list.filter(enoughGood)
    if (level) {
      list = list.filter((s) =>
        catId
          ? s.reactions[catId] === level
          : Object.values(s.reactions).some((lv) => lv === level),
      )
    }

    const sorted = [...list]
    if (sort === 'name') sorted.sort((a, b) => a.name.localeCompare(b.name, 'ko'))
    else if (sort === 'good') sorted.sort((a, b) => goodCount(b) - goodCount(a) || b.createdAt - a.createdAt)
    else sorted.sort((a, b) => b.createdAt - a.createdAt)
    return sorted
  }, [snacks, filter, catId, level, sort, query, minGood, cats.length])

  // 보는 조건이 바뀌면 다시 처음 몇 개부터
  useEffect(() => {
    setShown(FEED_PAGE)
  }, [filter, catId, level, sort, query, minGood])

  // 목록 끝이 화면 가까이 오면 더 보여준다 (스크롤은 #root 가 한다 — redesign.css)
  const moreRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = moreRef.current
    if (!el) return
    const io = new IntersectionObserver(
      (es) => { if (es.some((e) => e.isIntersecting)) setShown((n) => n + FEED_PAGE) },
      { root: document.getElementById('root'), rootMargin: '0px 0px 500px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [shown, filtered.length, viewing])

  // ---- 상세 페이지 ----
  if (viewing) {
    return (
      <SnackDetail
        snack={viewing}
        cats={cats}
        onBack={() => morph.close(true, () => setViewing(null))}
        onSaved={async (updated) => {
          setViewing(updated)
          await reload()
          onChanged()
        }}
        onDeleted={async () => {
          setViewing(null)
          await reload()
          onChanged()
        }}
      />
    )
  }

  // ---- 피드 ----
  return (
    <div className={'screen' + (morph.quiet.current ? ' quiet' : '')}>
      <div className="topbar">
        {searchOpen ? (
          <div className="search-bar">
            <IconSearch size={18} />
            <input
              className="search-input"
              autoFocus
              placeholder="이름 · 재료 · 메모 (초성도 가능)"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <button
              className="search-close"
              aria-label="검색 닫기"
              onClick={() => {
                setQuery('')
                setSearchOpen(false)
              }}
            >
              <IconClose size={14} />
            </button>
          </div>
        ) : (
          <>
            <h1 className="logo" aria-label="얌얌로그">
              {/* 글자 안으로 그려 넣으면(inline SVG) 아이폰에서 로고만 뿌옇게 보였다.
                  그림(img)으로 넣으면 기기 해상도대로 그린다. 구멍 색(배경색)은 그림
                  안에서 CSS 변수를 못 읽으므로 밝게·어둡게 두 장을 두고 갈아 끼운다 */}
              <img className="logo-img logo-light" src={LOGO_LIGHT} width={148} height={29} alt="" />
              <img className="logo-img logo-dark" src={LOGO_DARK} width={148} height={29} alt="" />
            </h1>
            <button className="bell-btn" aria-label="검색" onClick={() => setSearchOpen(true)}>
              <IconSearch size={22} />
            </button>
          </>
        )}
      </div>

      {/* 거의 없는 일이지만, 생기면 앱은 멀쩡해 보이는데 다른 폰과만 조용히
          어긋난다. 그래서 그때만 알린다. */}
      {syncStuck && (
        <div className="sync-stuck">
          <span className="sync-stuck-ico" aria-hidden>☁️</span>
          <div className="sync-stuck-text">
            <b>
              {syncStuck.days === null
                ? '다른 폰과 아직 맞춰지지 않았어요'
                : `${syncStuck.days}일째 다른 폰과 맞춰지지 않았어요`}
            </b>
            <span>{syncStuck.hint}</span>
          </div>
          <button onClick={onSyncStuck}>확인</button>
        </div>
      )}
      {/* 알림은 한 번에 하나만 — 서버 문제가 먼저다 */}
      {!syncStuck && unsaved && (
        <div className="sync-stuck">
          <span className="sync-stuck-ico" aria-hidden>☁️</span>
          <div className="sync-stuck-text">
            <b>아직 서버에 저장되지 않았어요</b>
            <span>이 폰에는 있어요. 앱을 지우지 마세요</span>
          </div>
          <button onClick={onSyncStuck}>확인</button>
        </div>
      )}
      {!syncStuck && !unsaved && backup && (
        <div className="sync-stuck">
          <span className="sync-stuck-ico" aria-hidden>💾</span>
          <div className="sync-stuck-text">
            <b>백업할 때가 됐어요</b>
            <span>{backup.days === null ? '아직 백업한 적이 없어요' : `마지막 백업이 ${backup.days}일 전이에요`}</span>
          </div>
          <button className="later" onClick={onBackupLater}>나중에</button>
          <button onClick={onBackup}>백업</button>
        </div>
      )}

      {/*
        줄을 화면 양끝까지 늘린다. 화면 여백(16px) 앞에서 잘리면 배너 폭에
        맞춰 잘린 것처럼 어색한데, 화면 끝에서 잘리면 '옆에 더 있다'로 읽힌다.
      */}
      <div className="tabs">
        <button className={'chip-tab' + (filter === 'all' ? ' active' : '')} onClick={() => setFilter('all')}>
          전체
        </button>
        <button
          className={'chip-tab chip-fav' + (filter === 'fav' ? ' active' : '')}
          onClick={() => setFilter('fav')}
          aria-label="즐겨찾기만 보기"
        >
          <IconStar size={17} filled={filter === 'fav'} />
        </button>
        {kinds.map((k) => (
          <button
            key={k}
            className={'chip-tab' + (filter === k ? ' active' : '')}
            onClick={() => setFilter(k)}
          >
            {k}
          </button>
        ))}
        <button
          className={'chip-tab filter-chip' + (activeCount > 0 ? ' on' : '')}
          onClick={() => setFilterOpen(true)}
          aria-label="필터"
        >
          <IconSliders size={16} />
          {activeCount > 0 && <span className="filter-dot">{activeCount}</span>}
        </button>
      </div>

      {/* 오늘의 기록 유도 배너 — 한 줄. 매일 여는 화면에서 큰 카드가 최근 기록을
          아래로 밀어냈다. 글자는 왼쪽, 일러스트는 지금처럼 오른쪽 */}
      <button className="promo-banner promo2 promo-line" onClick={onAdd}>
        <span className="promo-title">오늘 먹은 <b className="promo-mamma">맘마</b> 기록하기</span>
        <span className="promo-arrow-dot"><IconChevronRight size={12} /></span>
        <img src={bannerCatUrl} alt="" className="promo-cat" />
      </button>

      {/* 통계의 기록 목록과 같은 자리·같은 모양 — 두 화면에서 다르게 생기면
          같은 기능인 줄 모른다 */}
      {/* 개수는 제목 옆 뱃지로. 필터(냥이·반응·잘 먹는 냥이·정렬)를 켜면 고른 조건을
          오른쪽에 글자로 보여 준다 — 누르면 필터 창, ✕ 는 한 번에 풀기.
          종류는 위 칩에 이미 진하게 보이므로 넣지 않는다 */}
      <div className="stat-title-row feed-title-row" style={{ marginTop: 4 }}>
        <h2 className="stat-title">최근 기록</h2>
        <span key={filtered.length} className={'count-badge' + (activeCount ? ' on' : '')}>{filtered.length}</span>
        {filterSummary && (
          <div className="filter-summary">
            <button className="filter-summary-text" onClick={() => setFilterOpen(true)}>{filterSummary}</button>
            <button
              className="filter-summary-x"
              aria-label="필터 풀기"
              onClick={() => { setCatId(''); setLevel(''); setSort('recent'); setMinGood(0) }}
            >
              <IconClose size={11} />
            </button>
          </div>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="empty">
          <img
            src={query.trim() ? noResultCatUrl : emptyCatUrl}
            alt=""
            className={'empty-cat' + (query.trim() ? ' wide' : '')}
          />
          {query.trim() ? (
            <>
              <b>{query.trim()}</b> 와(과) 맞는 기록이 없어요.
            </>
          ) : filter === 'fav' ? (
            <>아직 즐겨찾기한 게 없어요.<br />카드 오른쪽 위 별을 눌러보세요.</>
          ) : (
            <>아직 기록이 없어요.
          <br />
          <br />
          아래 <b>추가</b>에서 첫 기록을 남겨보세요!
          <br />
          <button className="btn btn-primary" style={{ marginTop: 20 }} onClick={onAdd}>
            기록하기
          </button>
            </>
          )}
        </div>
      ) : (
        <div className="feed-list">
          {filtered.slice(0, shown).map((s) => (
            <SnackCard
            key={s.id}
            snack={s}
            cats={cats}
            onOpen={(thumb) => morph.open(thumb, !!s.photoId, () => setViewing(s))}
            onToggleFav={async () => {
              await toggleFavorite(s.id)
              await reload()
              onChanged()
            }}
          />
          ))}
          {/* 끝이 가까워지면 다음 기록을 이어 붙인다 */}
          {shown < filtered.length && <div ref={moreRef} className="feed-more" aria-hidden />}
        </div>
      )}

      {filterOpen && (
        <div className="sheet-backdrop" onClick={() => setFilterOpen(false)}>
          <div className="sheet" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-handle" />
            <h2 className="sheet-title">필터</h2>

            <div className="filter-sec">
              <div className="filter-label">냥이</div>
              <div className="chip-row">
                <button className={'sel-chip' + (catId === '' ? ' on' : '')} data-accent="kind" onClick={() => setCatId('')}>전체</button>
                {cats.map((c) => (
                  <button
                    key={c.id}
                    className={'sel-chip' + (catId === c.id ? ' on' : '')}
                    data-accent="kind"
                    onClick={() => setCatId(c.id)}
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="filter-sec">
              <div className="filter-label">반응</div>
              <div className="chip-row">
                {(['', 'good', 'ok', 'bad'] as const).map((lv) => (
                  <button key={lv || 'all'} className={'sel-chip' + (level === lv ? ' on' : '')} data-accent="kind" onClick={() => setLevel(lv)}>
                    {lv ? REACTION_META[lv].label : '전체'}
                  </button>
                ))}
              </div>
            </div>

            {/* 여러 냥이가 같이 잘 먹는 것 — 한 번에 여럿 먹일 간식 고를 때 */}
            {cats.length >= 2 && (
              <div className="filter-sec">
                <div className="filter-label">잘 먹는 냥이</div>
                <div className="chip-row">
                  <button className={'sel-chip' + (minGood === 0 ? ' on' : '')} data-accent="kind" onClick={() => setMinGood(0)}>상관없음</button>
                  {Array.from({ length: Math.max(0, cats.length - 2) }, (_, i) => i + 2).map((n) => (
                    <button key={n} className={'sel-chip' + (minGood === n ? ' on' : '')} data-accent="kind" onClick={() => setMinGood(n)}>
                      {n}마리 이상
                    </button>
                  ))}
                  <button className={'sel-chip' + (minGood === -1 ? ' on' : '')} data-accent="kind" onClick={() => setMinGood(-1)}>모두</button>
                </div>
              </div>
            )}

            <div className="filter-sec">
              <div className="filter-label">정렬</div>
              <div className="chip-row">
                <button className={'sel-chip' + (sort === 'recent' ? ' on' : '')} data-accent="kind" onClick={() => setSort('recent')}>최신순</button>
                <button className={'sel-chip' + (sort === 'good' ? ' on' : '')} data-accent="kind" onClick={() => setSort('good')}>잘 먹는 순</button>
                <button className={'sel-chip' + (sort === 'name' ? ' on' : '')} data-accent="kind" onClick={() => setSort('name')}>이름순</button>
              </div>
            </div>

            <div className="sheet-actions">
              <button
                className="btn"
                style={{ flex: 1 }}
                onClick={() => { setCatId(''); setLevel(''); setSort('recent'); setFilter('all'); setMinGood(0) }}
              >
                초기화
              </button>
              <button className="btn btn-primary" style={{ flex: 2 }} onClick={() => setFilterOpen(false)}>
                {filtered.length}개 보기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function SnackCard({
  snack,
  cats,
  onOpen,
  onToggleFav,
}: {
  snack: Snack
  cats: Cat[]
  onOpen: (thumb: HTMLElement | null) => void
  onToggleFav: () => void
}) {
  const url = usePhotoURL(snack.photoId)
  return (
    <div className={'card snack-card' + (snack.discontinued ? ' is-discontinued' : '')}>
      <button
        className={'fav-btn' + (snack.favorite ? ' on' : '')}
        aria-label={snack.favorite ? '즐겨찾기 해제' : '즐겨찾기'}
        onClick={onToggleFav}
      >
        <IconStar size={20} filled={!!snack.favorite} />
      </button>
      {/*
        한 줄짜리 목록 형태. 예전에는 썸네일/태그/이름 윗줄 + 얼굴 아랫줄로
        카드가 두 단이라 한 화면에 서너 개밖에 안 들어왔다. 통계의 기록
        목록처럼 한 줄로 눕히고, 반응은 오른쪽에 얼굴 + 이름 칩으로 세운다.
      */}
      <button className="snack-btn" onClick={(e) => onOpen(e.currentTarget.querySelector<HTMLElement>('.snack-thumb'))}>
        {/* 사진이 없어도 자리를 비우지 않는다 — 츄르 일러스트로 채워
            카드마다 왼쪽 정렬이 달라지는 것도 막는다 */}
        <div className={'snack-thumb' + (url ? '' : ' no-photo-thumb')} data-morph={snack.id}>
          {url ? (
            <img src={url} alt={snack.name} loading="lazy" />
          ) : (
            <NoPhoto />
          )}
        </div>
        <div className="snack-body">
          <div className="snack-name-row">
            <span className="snack-name">{snack.name}</span>
            {/* 종류·재료는 칩 대신 옅은 글자로 — 알약이 두 줄로 겹치면 시끄럽다 */}
            {/* 원료는 뺐다 — 별 옆에 붙어 이름과 시선을 다퉜다. 상세에서 본다 */}
            {snack.discontinued && (
              <span className="snack-meta">
                <b className="meta-retired">단종</b>
              </span>
            )}
          </div>
          <ReactionFaces cats={cats} reactions={snack.reactions} variant="pill" />
        </div>
      </button>
    </div>
  )
}

/** 상세 페이지 — 카드를 누르면 이동. 정보는 보기 전용, 수정 폼은 아코디언으로 접힘 */
export function SnackDetail({
  snack,
  cats,
  onBack,
  onSaved,
  onDeleted,
}: {
  snack: Snack
  cats: Cat[]
  onBack: () => void
  onSaved: (updated: Snack) => void
  onDeleted: () => void
}) {
  const url = usePhotoURL(snack.photoId)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(snack.name)
  const [kind, setKind] = useState(snack.kind ?? '')
  const [base, setBase] = useState(snack.base ?? '')
  const [memo, setMemo] = useState(snack.memo ?? '')
  const [reactions, setReactions] = useState<Record<string, ReactionLevel>>(snack.reactions)
  const [discontinued, setDiscontinued] = useState(!!snack.discontinued)
  const [saving, setSaving] = useState(false)
  useBackGuard(editing, () => setEditing(false))
  // 사진 교체 — 저장을 눌러야 실제로 반영된다
  const fileRef = useRef<HTMLInputElement>(null)
  const [newPhoto, setNewPhoto] = useState<Blob | null>(null)
  const [newPreview, setNewPreview] = useState<string>()
  const [removePhoto, setRemovePhoto] = useState(false)
  const shownPhoto = removePhoto ? undefined : (newPreview ?? url)
  // 이름으로 사진 찾기 — 사진만 바꾸고, 저장은 '저장'을 눌러야 된다
  const [findOpen, setFindOpen] = useState(false)
  // 기록과 연결이 끊긴 예전 사진 — 사진 없는 기록을 고칠 때, 남은 게 있을 때만 보인다
  const [lost, setLost] = useState<string[]>([])
  const [lostId, setLostId] = useState<string>()
  useEffect(() => {
    if (!editing || snack.photoId) return
    let alive = true
    void listLostPhotos().then((ids) => alive && setLost(ids))
    return () => {
      alive = false
    }
  }, [editing, snack.photoId])
  // 사진 다듬기 — 다듬은 사진도 '저장'을 눌러야 반영된다
  const [trimOpen, setTrimOpen] = useState(false)
  function applyTrimmed(blob: Blob) {
    applyFound(blob)
    setTrimOpen(false)
  }
  const canFind = photoSearchState() !== 'off'
  function applyFound(blob: Blob) {
    if (newPreview) URL.revokeObjectURL(newPreview)
    setNewPhoto(blob)
    setNewPreview(URL.createObjectURL(blob))
    setRemovePhoto(false)
    setLostId(undefined)
    setFindOpen(false)
  }

  function resetPhoto() {
    if (newPreview) URL.revokeObjectURL(newPreview)
    setNewPhoto(null)
    setNewPreview(undefined)
    setRemovePhoto(false)
    setLostId(undefined)
  }

  async function pickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // 같은 파일 다시 고를 수 있게
    if (!file) return
    const blob = await compressImage(file)
    if (newPreview) URL.revokeObjectURL(newPreview)
    setNewPhoto(blob)
    setNewPreview(URL.createObjectURL(blob))
    setRemovePhoto(false)
    setLostId(undefined)
  }

  async function save() {
    setSaving(true)
    try {
      let photoId = snack.photoId
      if (removePhoto) photoId = undefined
      // 추천 사진은 서버에 있던 그 파일에 다시 잇는다 (복사본을 만들지 않는다)
      else if (newPhoto) photoId = await savePhoto(newPhoto, lostId)

      const updated: Snack = {
        ...snack,
        photoId,
        name: name.trim() || snack.name,
        kind: kind.trim() || undefined,
        base: base.trim() || undefined,
        memo: memo.trim() || undefined,
        discontinued,
        reactions,
        updatedAt: Date.now(),
      }
      await updateSnack(updated)
      onSaved(updated)
      setEditing(false)
      if (allGood(cats, reactions) && !allGood(cats, snack.reactions)) celebrate(cats)
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!confirm('이 기록을 삭제할까요?')) return
    await deleteSnack(snack.id)
    onDeleted()
  }

  // ---- 수정 페이지 (별도 화면) ----
  if (editing) {
    return (
      <div className="screen">
        <div className="topbar page-top sticky-top">
          <button className="back-inline" onClick={() => setEditing(false)} aria-label="뒤로">
            <IconChevronLeft size={22} />
          </button>
          <h1 style={{ fontSize: 19 }}>기록 수정</h1>
          {/* 저장은 오른쪽 위에 — 아래까지 내려가지 않아도 되도록 */}
          <button className="save-top" disabled={saving} onClick={save}>
            {saving ? '저장중…' : '저장'}
          </button>
        </div>

        <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickPhoto} />

        <div className="field">
          <label>사진</label>
          {shownPhoto ? (
            <div className="photo-box">
              <img src={shownPhoto} alt="제품 사진" />
              <div className="photo-actions">
                <button className="mini-btn mini-primary" onClick={() => fileRef.current?.click()}>
                  <IconCamera size={16} />바꾸기
                </button>
                <button className="mini-btn mini-primary" onClick={() => setTrimOpen(true)}>
                  <IconSliders size={16} />다듬기
                </button>
                <button
                  className="mini-btn mini-danger"
                  onClick={() => {
                    setRemovePhoto(true)
                    setLostId(undefined)
                    setNewPhoto(null)
                    if (newPreview) URL.revokeObjectURL(newPreview)
                    setNewPreview(undefined)
                  }}
                >
                  <IconTrash size={16} />빼기
                </button>
              </div>
            </div>
          ) : (
            <div className="nv-btns">
              <button className="photo-drop slim" onClick={() => fileRef.current?.click()}>
                <IconCamera size={20} />
                사진 추가하기
              </button>
              {canFind && (
                <button className="nv-naver" onClick={() => setFindOpen(true)}>
                  <IconSearch size={18} />이름으로 사진 찾기
                </button>
              )}
            </div>
          )}
          {shownPhoto && canFind && (
            <button className="nv-naver nv-naver-line" onClick={() => setFindOpen(true)}>
              <IconSearch size={16} />이름으로 다른 사진 찾기
            </button>
          )}
          {!snack.photoId && lost.length > 0 && (
            <LostPhotoGrid
              ids={lost}
              selected={lostId}
              onPick={(id, blob) => {
                applyFound(blob)
                setLostId(id)
              }}
              onClear={resetPhoto}
            />
          )}
          {/* 바꾸거나 뺐다가 마음이 바뀌면 원래 사진으로 */}
          {url && (newPhoto || removePhoto) && (
            <button className="pk-undo" onClick={resetPhoto}>
              원래 사진으로 되돌리기
            </button>
          )}
        </div>

        <div className="field">
          <label>제품 이름</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label>반응</label>
          <ReactionEditor cats={cats} value={reactions} onChange={setReactions} />
        </div>
        <div className="field">
          <label>종류</label>
          <KindChooser value={kind} onChange={setKind} />
        </div>
        <div className="field">
          <label>원료</label>
          <BaseChooser value={base} onChange={setBase} />
        </div>
        <div className="field">
          <label>상태</label>
          <div className="chip-row">
            <button
              type="button"
              className={'sel-chip' + (discontinued ? ' on' : '')}
              data-accent="kind"
              onClick={() => setDiscontinued((v) => !v)}
            >
              단종된 제품
            </button>
          </div>
        </div>
        <div className="field">
          <label>메모</label>
          <textarea className="textarea" value={memo} onChange={(e) => setMemo(e.target.value)} />
        </div>

        <button className="btn btn-icon btn-block" onClick={remove} style={{ color: 'var(--muted)', marginTop: 4 }}>
          <IconTrash size={18} />이 기록 삭제
        </button>

        {trimOpen && shownPhoto && (
          <PhotoEditSheet src={shownPhoto} onDone={applyTrimmed} onClose={() => setTrimOpen(false)} />
        )}
        {findOpen && (
          <PhotoFindSheet initialQuery={name} onPick={applyFound} onClose={() => setFindOpen(false)} />
        )}
      </div>
    )
  }

  return (
    <div className="detail-page">
      {/* ---- 사진 풀블리드 히어로 ---- */}
      <div className={'detail-hero' + (snack.discontinued ? ' is-discontinued' : '')}>
        {url ? (
          <img src={url} alt={snack.name} />
        ) : (
          <div className="detail-hero-fallback">
            <ReactionPillFallback />
          </div>
        )}
        <button className="detail-back" onClick={onBack} aria-label="뒤로"><IconChevronLeft size={20} /></button>
        <button
          className={'detail-fav' + (snack.favorite ? ' on' : '')}
          aria-label={snack.favorite ? '즐겨찾기 해제' : '즐겨찾기'}
          aria-pressed={!!snack.favorite}
          onClick={async () => {
            await toggleFavorite(snack.id)
            onSaved({ ...snack, favorite: !snack.favorite })
          }}
        >
          <IconStar size={20} filled={!!snack.favorite} />
        </button>
      </div>

      {/* ---- 아래에서 올라오는 흰 시트 ---- */}
      <div className="detail-sheet">
        <div className="sheet-handle" />
        <h2 className="detail-name">{snack.name}</h2>
        <div className="detail-tags">
          {snack.kind && <KindTag v={snack.kind} />}
          {/* 원료는 여러 개일 수 있다 — 하나씩 따로 붙인다 */}
          {splitBase(snack.base).map((b) => (
            <BaseTag key={b} v={b} />
          ))}
          {snack.discontinued && <span className="tag-discontinued">단종</span>}
          <span className="snack-date">{fullLongDate(snack.createdAt)}</span>
        </div>
        {/* 점선으로 위쪽 제품 정보와 갈라 놓는다 — 여기부터가 '누가 잘 먹었나' */}
        <div className="detail-reactions">
          <ReactionFaces cats={cats} reactions={snack.reactions} variant="large" />
        </div>

        {/*
          메모는 반응 아래에 둔다. 이 화면에서 제일 궁금한 건 '누가 잘 먹었나'라
          그게 먼저 오고, 그람수 같은 부연은 그 다음이다.
        */}
        {snack.memo && (
          <div className="detail-memo-box">
            <div className="detail-memo-label muted">메모</div>
            <p className="detail-memo">{snack.memo}</p>
          </div>
        )}

        <div className="detail-edit">
          <button className="btn btn-outline btn-block detail-edit-btn" onClick={() => setEditing(true)}>
            <IconPencil size={17} />
            수정하기
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * 사진이 없는 기록의 히어로 대체 — 츄르 일러스트.
 * 반응 얼굴을 크게 띄우면 아래 반응 영역과 겹쳐 보이고,
 * '사진이 없다'는 사실도 전달되지 않는다.
 */
function ReactionPillFallback() {
  return <NoPhoto className="detail-no-photo" />
}
