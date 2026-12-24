// 데이터 접근 계층 (Repository)
// 화면에서는 이 함수들만 씁니다. 나중에 Supabase로 바꿀 때
// 이 파일 구현만 교체하면 화면 코드는 그대로 둘 수 있습니다.

import { toNewKind } from '../lib/kind'
import { getDB } from './db'
import { placeBeforeOwn } from './seedOrder'
import {
  RETIRED_SEED_IDS,
  SEED_CATS,
  SEED_GROUPS,
  SEED_PHOTO_ID,
  SEED_SNACKS,
  SEED_VERSION,
} from './seed'
import { CHURU_PHOTO_B64 } from './seed-photo'
import type { Cat, Group, ReactionLevel, Snack } from './types'

function b64ToBlob(b64: string, type = 'image/jpeg'): Blob {
  const bin = atob(b64)
  const arr = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i)
  return new Blob([arr], { type })
}

/** 예시 기록의 수정 시각 — 사람이 고친 어떤 기록에도 지도록 1970년으로 */
const SEED_UPDATED_AT = 1

/**
 * 앱이 스스로 값을 옮길 때의 수정 시각. '지금'이 아니라 1ms 만 올린다:
 * 옮기기 전의 같은 판본은 이기고(가족 폰에 전해짐), 그 뒤에 사람이 고친 판본에는 진다.
 */
const nudge = (s: Snack) => (s.updatedAt ?? 0) + 1

/** 사람이 기록을 바꿨다고 알린다 — App 이 듣고 곧바로 서버에 올린다 */
export const CHANGED_EVENT = 'yamyam-changed'
const changed = () => {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(CHANGED_EVENT))
}

function uid(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

// ---------- 초기 시드 ----------
export async function ensureSeeded(): Promise<void> {
  await seedOnce()
  await fixSeedOrder()
  await migrateKinds()
}

/**
 * 종류를 새 분류(건식·습식·간식·트릿·츄르·기타)로 옮긴다 — lib/kind.ts.
 * 예전 값이 남은 기록만 바꾸고 수정 시각을 올려 가족 폰에도 넘어가게 한다.
 * 가족 폰에서 예전 값이 다시 넘어와도 켤 때마다 다시 옮긴다(같은 결과).
 */
async function migrateKinds(): Promise<void> {
  const db = await getDB()
  const all = (await db.getAll('snacks')) as Snack[]
  for (const s of all) {
    const k = toNewKind(s.kind, s.name)
    if (k !== s.kind) await db.put('snacks', { ...s, kind: k, updatedAt: nudge(s) })
  }
}

/**
 * 노션에서 옮겨 온 기록을 직접 넣은 가장 오래된 기록보다 앞 날짜로 옮긴다.
 * 이미 맞으면 아무것도 안 바뀐다(가족 폰에서 기록이 넘어와도 다시 맞춘다).
 * 바뀐 기록은 수정 시각을 올려 가족 폰에도 넘어가게 한다. 자세한 이유는 seedOrder.ts.
 */
async function fixSeedOrder(): Promise<void> {
  const db = await getDB()
  const all = (await db.getAll('snacks')) as Snack[]
  for (const s of placeBeforeOwn(all, SEED_SNACKS.map((x) => x.id))) {
    await db.put('snacks', { ...s, updatedAt: nudge(s) })
  }
}

async function seedOnce(): Promise<void> {
  const db = await getDB()
  const ver = Number(await db.get('meta', 'seedVersion')) || 0
  if (ver >= SEED_VERSION) return

  // 모든 시드 데이터를 한 트랜잭션으로 커밋 → 첫 조회에서 확실히 보이게
  // put은 id 기준이라 이미 있으면 덮어쓸 뿐 중복되지 않음
  const have = new Set(((await db.getAll('snacks')) as Snack[]).map((x) => x.id))
  const tx = db.transaction(['groups', 'cats', 'photos', 'snacks', 'meta'], 'readwrite')
  for (const g of SEED_GROUPS) tx.objectStore('groups').put(g)
  for (const c of SEED_CATS) tx.objectStore('cats').put(c)
  tx.objectStore('photos').put({ id: SEED_PHOTO_ID, blob: b64ToBlob(CHURU_PHOTO_B64) })

  // 이미 있는 기록은 건드리지 않는다 — 덮으면 날짜가 '오늘'로 바뀌고 고친 내용도 사라진다
  const now = Date.now()
  const store = tx.objectStore('snacks')
  for (const s of SEED_SNACKS) {
    if (have.has(s.id)) continue
    const { agoMs, ...rest } = s
    const t = now - agoMs
    // 수정 시각은 아주 옛날로 둔다. '지금'으로 찍으면 새로 설치한 폰이 코드로 연결할 때
    // 예시 기록이 '방금 고친 것'으로 이겨서, 서버에 있던 진짜 기록을 덮어쓴다 (2026-12 실제 사고)
    const snack: Snack = { ...rest, kind: toNewKind(rest.kind, rest.name), createdAt: t, updatedAt: SEED_UPDATED_AT }
    store.put(snack)
  }
  tx.objectStore('meta').put(SEED_VERSION, 'seedVersion')
  await tx.done

  // 예전 시드에서 id가 바뀐 기록 정리 — 안 하면 같은 간식이 두 벌 남는다
  await retireOldSeedRecords()
}

/**
 * 옛 시드 기록에 '지움 표시'를 남긴다.
 * 사용자가 직접 만든 기록은 건드리지 않는다(정해진 id 목록만 본다).
 */
async function retireOldSeedRecords(): Promise<void> {
  const db = await getDB()
  const now = Date.now()
  for (const id of RETIRED_SEED_IDS) {
    const old = (await db.get('snacks', id)) as Snack | undefined
    if (!old || old.deletedAt) continue
    await db.put('snacks', { ...old, deletedAt: now, updatedAt: now })
  }
}

// ---------- 그룹 / 고양이 ----------
export async function listGroups(): Promise<Group[]> {
  const db = await getDB()
  const all = await db.getAll('groups')
  return all.sort((a, b) => a.order - b.order)
}

export async function listCats(): Promise<Cat[]> {
  const db = await getDB()
  const all = (await db.getAll('cats')) as Cat[]
  return all.filter((c) => !c.deletedAt).sort((a, b) => a.order - b.order)
}

/** 냥이 추가 — 순서는 맨 뒤로 */
export async function addCat(input: {
  name: string
  weightKg?: number
  ageYears?: number
  birthday?: string
  photoId?: string
}): Promise<Cat> {
  const db = await getDB()
  const all = (await db.getAll('cats')) as Cat[]
  const maxOrder = all.reduce((m, c) => Math.max(m, c.order ?? 0), -1)
  const cat: Cat = {
    id: 'c-' + uid(),
    name: input.name.trim() || '이름 없는 냥이',
    groupId: 'g-a',
    color: '#E1873F',
    order: maxOrder + 1,
    weightKg: input.weightKg,
    ageYears: input.ageYears,
    birthday: input.birthday,
    photoId: input.photoId,
    updatedAt: Date.now(),
  }
  await db.put('cats', cat)
  changed()
  return cat
}

/**
 * 냥이 삭제 — 지움 표시만 남긴다(툼스톤).
 * 기존 간식 기록의 반응은 건드리지 않는다. 실수로 지웠을 때
 * 그 냥이의 반응 기록까지 날아가면 되돌릴 수 없기 때문이다.
 */
export async function deleteCat(id: string): Promise<void> {
  const db = await getDB()
  const cat = (await db.get('cats', id)) as Cat | undefined
  if (!cat) return
  const now = Date.now()
  await db.put('cats', { ...cat, deletedAt: now, updatedAt: now })
  changed()
}

export async function updateCat(cat: Cat): Promise<void> {
  const db = await getDB()
  await db.put('cats', { ...cat, updatedAt: Date.now() })
  changed()
}

// ---------- 사진 ----------
/** id 를 주면 서버에 이미 있는 그 사진으로 저장한다 */
export async function savePhoto(blob: Blob, id = uid()): Promise<string> {
  const db = await getDB()
  await db.put('photos', { id, blob })
  return id
}

export async function getPhotoURL(photoId?: string): Promise<string | undefined> {
  if (!photoId) return undefined
  const db = await getDB()
  const rec = await db.get('photos', photoId)
  if (!rec) return undefined
  return URL.createObjectURL(rec.blob)
}

// ---------- 간식 ----------
export interface SnackInput {
  name: string
  kind?: string
  base?: string
  memo?: string
  photoId?: string
  reactions: Record<string, ReactionLevel>
}

export async function addSnack(input: SnackInput): Promise<Snack> {
  const db = await getDB()
  const now = Date.now()
  const snack: Snack = {
    id: uid(),
    name: input.name.trim() || '이름 없는 간식',
    kind: input.kind?.trim() || undefined,
    base: input.base?.trim() || undefined,
    memo: input.memo?.trim() || undefined,
    photoId: input.photoId,
    reactions: input.reactions,
    createdAt: now,
    updatedAt: now,
  }
  await db.put('snacks', snack)
  changed()
  return snack
}

export async function updateSnack(snack: Snack): Promise<void> {
  const db = await getDB()
  await db.put('snacks', { ...snack, updatedAt: Date.now() })
  changed()
}

/**
 * 삭제는 '지움 표시'로 남긴다(툼스톤).
 * 실제로 지워버리면 다른 기기와 맞출 때 그쪽에 남아 있는 기록이
 * 다시 넘어와 되살아난다. 사진 실물은 용량이 크므로 바로 정리한다.
 *
 * 사진 id 는 지움 표시에 그대로 남겨둔다 — 다음 동기화 때 이걸 보고
 * 서버에 올라가 있던 사진까지 같이 치우기 때문이다.
 */
export async function deleteSnack(id: string): Promise<void> {
  const db = await getDB()
  const snack = (await db.get('snacks', id)) as Snack | undefined
  if (!snack) return
  const now = Date.now()
  await db.put('snacks', { ...snack, deletedAt: now, updatedAt: now })
  if (snack.photoId) await db.delete('photos', snack.photoId)
  changed()
}

/** 즐겨찾기 켜고 끄기 */
export async function toggleFavorite(id: string): Promise<void> {
  const db = await getDB()
  const s = (await db.get('snacks', id)) as Snack | undefined
  if (!s) return
  await db.put('snacks', { ...s, favorite: !s.favorite, updatedAt: Date.now() })
  changed()
}

export async function listSnacks(): Promise<Snack[]> {
  const db = await getDB()
  const all = (await db.getAll('snacks')) as Snack[]
  return all.filter((s) => !s.deletedAt).sort((a, b) => b.createdAt - a.createdAt)
}

export async function getSnack(id: string): Promise<Snack | undefined> {
  const db = await getDB()
  return db.get('snacks', id)
}
