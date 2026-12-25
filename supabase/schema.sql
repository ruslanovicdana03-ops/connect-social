-- CONNECT-SOCIAL: Supabase schema
-- Run this whole file in Supabase SQL Editor. Never put a service_role key in the browser.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null check (char_length(nickname) between 2 and 20),
  age_group text not null default '13-17' check (age_group = '13-17'),
  bio text not null default '' check (char_length(bio) <= 120),
  interest text not null default 'Игры',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

create table if not exists public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users(id) on delete cascade,
  receiver_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','rejected','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (sender_id <> receiver_id),
  unique (sender_id, receiver_id)
);

create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  primary key (conversation_id, user_id)
);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reported_user_id uuid not null references auth.users(id) on delete cascade,
  reason text not null check (char_length(reason) between 5 and 500),
  created_at timestamptz not null default now(),
  status text not null default 'open' check (status in ('open','reviewing','closed')),
  check (reporter_id <> reported_user_id)
);

create index if not exists friend_requests_receiver_status_idx on public.friend_requests(receiver_id,status);
create index if not exists messages_conversation_created_idx on public.messages(conversation_id,created_at);
create index if not exists reports_status_created_idx on public.reports(status,created_at);

create or replace function public.is_blocked_between(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.blocks
    where (blocker_id = a and blocked_id = b)
       or (blocker_id = b and blocked_id = a)
  );
$$;

create or replace function public.is_conversation_member(cid uuid, uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.conversation_members
    where conversation_id = cid and user_id = uid
  );
$$;

create or replace function public.are_friends(a uuid, b uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.friend_requests
    where sender_id = a and receiver_id = b and status = 'accepted'
  ) or exists (
    select 1 from public.friend_requests
    where sender_id = b and receiver_id = a and status = 'accepted'
  );
$$;

create or replace function public.conversation_is_blocked(cid uuid, uid uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.conversation_members cm
    where cm.conversation_id = cid
      and cm.user_id <> uid
      and public.is_blocked_between(uid,cm.user_id)
  );
$$;

create or replace function public.start_private_chat(target_user uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
begin
  if auth.uid() is null or target_user = auth.uid() then
    raise exception 'Недопустимый пользователь';
  end if;

  if not exists (select 1 from public.profiles where id = auth.uid() and age_group = '13-17')
     or not exists (select 1 from public.profiles where id = target_user and age_group = '13-17') then
    raise exception 'Чаты доступны только внутри одной возрастной группы 13–17';
  end if;

  if public.is_blocked_between(auth.uid(), target_user) then
    raise exception 'Этот чат недоступен';
  end if;

  if not public.are_friends(auth.uid(), target_user) then
    raise exception 'Сначала нужно принять заявку в друзья';
  end if;

  select cm1.conversation_id into new_id
  from public.conversation_members cm1
  join public.conversation_members cm2 on cm1.conversation_id = cm2.conversation_id
  where cm1.user_id = auth.uid() and cm2.user_id = target_user
  limit 1;

  if new_id is null then
    insert into public.conversations default values returning id into new_id;
    insert into public.conversation_members(conversation_id,user_id)
      values (new_id,auth.uid()),(new_id,target_user);
  end if;

  return new_id;
end;
$$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public
as $$
declare
  chosen_name text;
begin
  chosen_name := coalesce(nullif(trim(new.raw_user_meta_data->>'nickname'),''),'Участник');
  if char_length(chosen_name) < 2 or char_length(chosen_name) > 20 then
    chosen_name := 'Участник';
  end if;
  insert into public.profiles(id,nickname,age_group)
  values (new.id, chosen_name, '13-17')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_connect on auth.users;
create trigger on_auth_user_created_connect
after insert on auth.users
for each row execute procedure public.handle_new_user();

alter table public.profiles enable row level security;
alter table public.blocks enable row level security;
alter table public.friend_requests enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
alter table public.reports enable row level security;

drop policy if exists "profiles same age group read" on public.profiles;
create policy "profiles same age group read" on public.profiles for select to authenticated
using (age_group = '13-17' and not public.is_blocked_between(auth.uid(),id));

drop policy if exists "profile owner insert" on public.profiles;
create policy "profile owner insert" on public.profiles for insert to authenticated
with check (id = auth.uid() and age_group = '13-17');

drop policy if exists "profile owner update" on public.profiles;
create policy "profile owner update" on public.profiles for update to authenticated
using (id = auth.uid()) with check (id = auth.uid() and age_group = '13-17');

drop policy if exists "blocks owner read" on public.blocks;
create policy "blocks owner read" on public.blocks for select to authenticated using (blocker_id = auth.uid());

drop policy if exists "blocks owner insert" on public.blocks;
create policy "blocks owner insert" on public.blocks for insert to authenticated with check (blocker_id = auth.uid());

drop policy if exists "blocks owner delete" on public.blocks;
create policy "blocks owner delete" on public.blocks for delete to authenticated using (blocker_id = auth.uid());

drop policy if exists "requests participants read" on public.friend_requests;
create policy "requests participants read" on public.friend_requests for select to authenticated
using ((sender_id = auth.uid() or receiver_id = auth.uid())
  and not public.is_blocked_between(sender_id,receiver_id));

drop policy if exists "request sender create" on public.friend_requests;
create policy "request sender create" on public.friend_requests for insert to authenticated
with check (sender_id = auth.uid() and receiver_id <> auth.uid() and status = 'pending'
  and exists(select 1 from public.profiles p1, public.profiles p2
    where p1.id = sender_id and p2.id = receiver_id
      and p1.age_group = '13-17' and p2.age_group = '13-17')
  and not public.is_blocked_between(sender_id,receiver_id));

drop policy if exists "request participants update" on public.friend_requests;
create policy "request participants update" on public.friend_requests for update to authenticated
using ((receiver_id = auth.uid() and status = 'pending') or (sender_id = auth.uid() and status = 'pending'))
with check (
  (receiver_id = auth.uid() and status in ('accepted','rejected'))
  or (sender_id = auth.uid() and status = 'cancelled')
);

drop policy if exists "conversation members read" on public.conversations;
create policy "conversation members read" on public.conversations for select to authenticated
using (public.is_conversation_member(id));

drop policy if exists "members read membership" on public.conversation_members;
create policy "members read membership" on public.conversation_members for select to authenticated
using (public.is_conversation_member(conversation_id));

drop policy if exists "members read messages" on public.messages;
create policy "members read messages" on public.messages for select to authenticated
using (public.is_conversation_member(conversation_id) and not public.conversation_is_blocked(conversation_id,auth.uid()));

drop policy if exists "members send messages" on public.messages;
create policy "members send messages" on public.messages for insert to authenticated
with check (sender_id = auth.uid() and public.is_conversation_member(conversation_id)
  and not public.conversation_is_blocked(conversation_id,auth.uid()));

drop policy if exists "reporter create report" on public.reports;
create policy "reporter create report" on public.reports for insert to authenticated
with check (reporter_id = auth.uid() and reported_user_id <> auth.uid() and status = 'open');

-- Reports are intentionally not readable by regular users. Review them only from a trusted admin workflow.
revoke all on public.reports from anon, authenticated;
grant insert on public.reports to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.blocks to authenticated;
grant select, insert, update on public.friend_requests to authenticated;
grant select on public.conversations to authenticated;
grant select on public.conversation_members to authenticated;
grant select, insert on public.messages to authenticated;
revoke all on function public.start_private_chat(uuid) from public, anon;
grant execute on function public.start_private_chat(uuid) to authenticated;

-- Enable realtime delivery for new chat messages.
do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
end $$;
alter table public.messages replica identity full;

revoke all on function public.is_blocked_between(uuid,uuid) from public, anon;
revoke all on function public.is_conversation_member(uuid,uuid) from public, anon;
revoke all on function public.are_friends(uuid,uuid) from public, anon;
grant execute on function public.is_blocked_between(uuid,uuid) to authenticated;
grant execute on function public.is_conversation_member(uuid,uuid) to authenticated;
grant execute on function public.are_friends(uuid,uuid) to authenticated;

revoke all on function public.conversation_is_blocked(uuid,uuid) from public, anon;
grant execute on function public.conversation_is_blocked(uuid,uuid) to authenticated;
