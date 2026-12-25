# CONNECT

A mobile-friendly social platform prototype for finding friends through shared interests.

## Current prototype

- Responsive home page and navigation
- Demo profiles separated into age spaces (10–12, 13–17, and 18+)
- Search by nickname and interests
- Demo friend requests stored in the current browser only
- Profile editor
- Chat screen placeholder

## Safety and technical limits

This is a front-end demo, not a live social network. Profiles are fictional. Demo profile and request data are stored locally in the browser and are not shared with other visitors. There is no real authentication, server database, or messaging.

Before launch, add secure authentication, age-appropriate separation, child safety protections, reporting and blocking, moderation, privacy controls, and appropriate legal review. Do not enable direct messaging across age groups.

## Publish

The included GitHub Actions workflow deploys the repository root to GitHub Pages. In GitHub, open **Settings → Pages** and select **GitHub Actions** as the build and deployment source.


## Supabase setup

1. Create a Supabase project.
2. Open **SQL Editor** and run the complete `supabase/schema.sql` file.
3. Copy the project's **Project URL** and **anon/public key** from Project Settings → API.
4. Put those two public values into `supabase-config.js`.
5. Never put a `service_role` key or database password in this repository or browser code.
6. Enable email authentication in Supabase Authentication settings and configure the allowed site URL / redirect URL for your deployed GitHub Pages site.
7. In Database → Replication, confirm `public.messages` is enabled for Realtime if live message updates do not appear.

The browser client uses only the anon/public key. Row Level Security is enabled on every application table. Accounts in this version are restricted to the 13–17 age group; the age group is self-declared and is not identity or age verification. Reports are stored for moderator review; an authorized adult moderator/admin workflow still needs to be established before opening the service to real users.

The frontend is static and cannot securely perform moderator/admin actions. Do not expose a service-role key in `supabase-config.js`.
