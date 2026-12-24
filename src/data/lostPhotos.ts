/**
 * 서버 보관함에 파일은 남아 있는데 어느 기록에도 붙어 있지 않은 사진.
 *
 * 기록이 잘못 덮이면 '이 기록의 사진은 이것'이라는 연결만 끊기고 파일은 남는다.
 * 여기서는 찾아서 보여 주기만 한다 — 파일을 옮기거나 지우지 않는다.
 */
import { ensureSignedIn, getSupabase } from '../lib/supabase'
import { getDB } from './db'
import { photoIdFromPath, photoPath } from './photos'
import { readHousehold } from './sync'

const BUCKET = 'photos'

/** 붙어 있지 않은 사진 id 들 (올린 순서). 못 알아보면 빈 목록 */
export async function listLostPhotos(): Promise<string[]> {
  try {
    const sb = getSupabase()
    const home = await readHousehold()
    if (!sb || !home) return []
    await ensureSignedIn()
    const used = new Set<string>()
    // 서버와 이 폰, 어느 쪽에서든 쓰고 있으면 잃은 사진이 아니다
    for (const table of ['snacks', 'cats']) {
      const { data, error } = await sb.from(table).select('*').eq('household_id', home.id)
      if (error) return []
      for (const r of data ?? []) {
        const id = photoIdFromPath((r as { photo_path?: string | null }).photo_path)
        if (id) used.add(id)
      }
    }
    const db = await getDB()
    for (const r of [...(await db.getAll('snacks')), ...(await db.getAll('cats'))]) if (r.photoId) used.add(r.photoId)

    const found: { id: string; at: string }[] = []
    for (let offset = 0; ; offset += 100) {
      const { data, error } = await sb.storage.from(BUCKET).list(home.id, { limit: 100, offset })
      if (error) return []
      for (const f of data ?? []) {
        const id = photoIdFromPath(f.name)
        if (id && !used.has(id)) found.push({ id, at: f.created_at ?? '' })
      }
      if (!data || data.length < 100) break
    }
    return found.sort((a, b) => a.at.localeCompare(b.at)).map((f) => f.id)
  } catch {
    return []
  }
}

export async function fetchLostPhoto(id: string): Promise<Blob | null> {
  try {
    const sb = getSupabase()
    const home = await readHousehold()
    if (!sb || !home) return null
    const { data } = await sb.storage.from(BUCKET).download(photoPath(home.id, id))
    return data && data.size > 0 ? data : null
  } catch {
    return null
  }
}
