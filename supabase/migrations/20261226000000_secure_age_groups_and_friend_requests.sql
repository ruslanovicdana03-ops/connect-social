-- Applied to the connected Friendspace project on 2026-12-26.
-- Keep this file in sync with the production database.

create or replace function private.can_interact_with(target_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select
    (select auth.uid()) is not null
    and target_user is not null
    and target_user <> (select auth.uid())
    and exists (
      select 1
      from public.profiles me
      join public.profiles them
        on them.id = target_user
       and them.age_group = me.age_group
      where me.id = (select auth.uid())
        and me.age_group in ('13-15', '16-17')
    )
    and not private.is_blocked_between((select auth.uid()), target_user);
$function$;

create or replace function public.prevent_profile_age_group_change()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if new.age_group is distinct from old.age_group then
    raise exception 'Age group cannot be changed after registration.';
  end if;
  return new;
end;
$function$;

drop trigger if exists profiles_age_group_immutable on public.profiles;
create trigger profiles_age_group_immutable
before update of age_group on public.profiles
for each row execute function public.prevent_profile_age_group_change();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
declare
  requested_nickname text;
  requested_age_group text;
begin
  requested_nickname := coalesce(new.raw_user_meta_data ->> 'nickname', split_part(coalesce(new.email, 'user'), '@', 1));
  requested_age_group := coalesce(new.raw_user_meta_data ->> 'age_group', '');

  if requested_age_group not in ('13-15', '16-17') then
    raise exception 'CONNECT registration is available only for ages 13 to 17.';
  end if;

  requested_nickname := trim(requested_nickname);
  if char_length(requested_nickname) < 2 then
    requested_nickname := 'User' || left(new.id::text, 6);
  end if;

  insert into public.profiles (id, nickname, age_group)
  values (new.id, left(requested_nickname, 20), requested_age_group)
  on conflict (id) do nothing;

  return new;
end;
$function$;

drop policy if exists "Recipients can respond to requests" on public.friend_requests;
drop policy if exists "Users can cancel their pending requests" on public.friend_requests;
create policy "Participants can update pending friend requests"
on public.friend_requests
for update
to authenticated
using (
  (
    recipient_id = (select auth.uid())
    and status = 'pending'
    and private.can_interact_with(sender_id)
  )
  or
  (
    sender_id = (select auth.uid())
    and status = 'pending'
    and private.can_interact_with(recipient_id)
  )
)
with check (
  (
    recipient_id = (select auth.uid())
    and status in ('accepted', 'rejected')
    and private.can_interact_with(sender_id)
  )
  or
  (
    sender_id = (select auth.uid())
    and status = 'cancelled'
    and private.can_interact_with(recipient_id)
  )
);
