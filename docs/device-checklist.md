
## Task 4: AI draft
- [ ] After the user deploys draft-card and sets env vars: save a card with screenshots online and confirm fields are drafted (isDraft false).
- [ ] In airplane mode, save a card with screenshots and confirm an empty draft is created with screenshots kept.

## Task 4: deploy steps (user)
- [ ] Supabase dashboard: enable anonymous sign-ins (Auth > Providers).
- [ ] Enable captcha (Auth > Attack Protection) and/or lower the anonymous sign-in rate limit, since the cap is per anonymous identity plus a global cap.
- [ ] Apply migrations 0001_usage.sql and 0002_usage_atomic.sql.
- [ ] `supabase secrets set ANTHROPIC_API_KEY=...`, then `supabase functions deploy draft-card`.
- [ ] Optional: `supabase secrets set DAILY_GLOBAL_LIMIT=...` (default 100 drafts/day across all users).
