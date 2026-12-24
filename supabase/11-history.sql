-- 11단계: 고치기 전 내용을 서버에 남긴다
--
-- 기록이 바뀌거나 덮일 때마다 '바뀌기 전 모습'을 따로 적어 둔다. 앱에 문제가
-- 생겨 기록이 잘못 덮여도 여기서 되찾을 수 있다. (2026-12 에 노션 기록이 덮였는데
-- 서버에 옛 내용이 없어 되살리지 못했다)
-- 지금 있는 기록은 건드리지 않는다. 앱도 이 표를 읽거나 지울 수 없다.

create table if not exists record_history (
  seq bigint generated always as identity primary key,
  saved_at timestamptz not null default now(),
  kind text not null,          -- snacks / cats
  record_id text not null,
  household_id uuid,
  before jsonb not null        -- 바뀌기 전 내용 전부
);
create index if not exists record_history_record on record_history (kind, record_id, saved_at desc);
alter table record_history enable row level security;
revoke all on record_history from anon, authenticated;

create or replace function public.keep_history()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- 수정 시각만 바뀐 것은 남기지 않는다
  if tg_op = 'DELETE' or (to_jsonb(old) - 'updated_at') is distinct from (to_jsonb(new) - 'updated_at') then
    insert into record_history (kind, record_id, household_id, before)
    values (tg_table_name, old.id, old.household_id, to_jsonb(old));
  end if;
  return null;
end;
$$;

drop trigger if exists snacks_history on snacks;
create trigger snacks_history after update or delete on snacks
  for each row execute function keep_history();
drop trigger if exists cats_history on cats;
create trigger cats_history after update or delete on cats
  for each row execute function keep_history();

-- 확인 — 2 가 나오면 된다
select count(*) as 켜진_장치 from pg_trigger where tgname in ('snacks_history', 'cats_history');
