# Sehati — medicine reminders

Web app (works on phones, can be added to the home screen). Front end on GitHub Pages, data in Supabase.

- `onboard.html` — first-time setup (built from the design prototype)
- `index.html` — the app: Calendar, Medicines, Update (+), Family, Profile, alarm
- `sb.js` — Supabase connection (publishable key; data is protected by row-level security)
- `schema.sql` — run once in Supabase › SQL Editor

Reminders ring while the app is open on the phone. Push reminders while the app is closed are not built yet.
