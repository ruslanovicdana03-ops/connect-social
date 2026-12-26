# CONNECT

A mobile-friendly social platform prototype for finding friends through shared interests.

## Current features

- Responsive interface and navigation
- Supabase email registration and sign-in
- Profiles stored in Supabase
- Age-group separated profile discovery (13–15 and 16–17)
- Friend requests with accept, reject, and cancel actions
- Friend-only private chats with message history and Realtime updates
- Blocking and user reports
- Local demo games and demo community content

## Safety and limitations

- Age groups are self-declared. CONNECT does not verify a person's age or identity.
- New registrations are restricted to the 13–15 and 16–17 groups. The database rejects other age groups, and a profile's age group cannot be changed after registration.
- Discovery, friend requests, and private chat are restricted to the same declared age group. Chats require an accepted friend request.
- Blocking prevents new interactions and prevents access to messages in an existing conversation.
- Reports can be submitted, but a trusted adult moderation/admin workflow is not yet implemented. Do not open the service to the public or treat it as a fully moderated social network until that exists.
- Never ask users to share real names, school names, addresses, phone numbers, passwords, or other private information.

## Supabase connection

The live project is already connected through `supabase-config.js`. That file must contain only the project URL and a publishable/anon key. Never add a service-role or secret key to browser code or this repository.

The live database is maintained through incremental SQL migrations in `supabase/migrations/`. The old `supabase/schema.sql` was an earlier draft and does not match the live database. Do not run that old file against the connected project.

## Publish

GitHub Actions deploys the repository root to GitHub Pages. The deployment job uses the `github-pages` environment. In GitHub, keep **Settings → Pages → Build and deployment → Source** set to **GitHub Actions**.
