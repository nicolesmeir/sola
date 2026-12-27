# Pilot metrics: how we measure them

The pilot (10–20 students) has six targets (`CLAUDE.md`, "Pilot metrics to support"). Five come from events the backend logs; satisfaction comes from the post-test survey. This page lists what is logged, where, and the query for each target.

## What gets logged

The backend writes one row to `events` (`backend/db/migrations/0002_app_schema.sql`) through `recordEvent` (`backend/src/db/repos/events.ts`). The user id always comes from the session.

| Event | When | `props` |
|---|---|---|
| `item_uploaded` | each clothing photo saved (one per photo, also in a multi-photo upload) | `count` (items she owns now), `tagging` (`tagged`, `unrecognized`, `limit`, `unavailable`, `off`) |
| `onboarding_completed` | she finishes the review step for the first time | none |
| `outfit_request_success` | the stylist returned at least one outfit built from her own items | `request_id`, `outfits` |
| `outfit_request_failure` | the request was accepted but ended without an outfit (a request refused by the daily limit is not logged) | `request_id`, `reason` (for example `wardrobe` when her pieces can't form an outfit) |
| `outfit_selected` | she presses **Select outfit** | `outfit_id`, `request_id`, `seconds_since_request` |

No photos, request text or answers go into `events`.

## Who can read it

- The app role `sola_app` can **insert** events but cannot read them or the metric views (`backend/db/grants.sql`).
- The results are read with the owner role in the **Neon SQL editor**, on the `production` branch, after the pilot. The SQL editor only reads. Nothing is copied out of production into `dev`, tests or the repository (`CLAUDE.md`, Database). Share only the totals (percentages, averages), never per-student rows or emails.
- The three views in `0003_metric_views.sql` (`metric_onboarding`, `metric_outfit_generation`, `metric_weekly_selection_days`) do the per-student grouping. The queries below turn them into the pilot numbers. Students with no events at all are counted through the `"user"` table, so they lower the rate instead of disappearing.

## The six targets

### 1. Wardrobe onboarding: ≥80% upload 10 items
```sql
select round(100.0 * count(*) filter (where coalesce(m.items_uploaded, 0) >= 10) / nullif(count(*), 0), 1) as pct_10_items
from "user" u left join metric_onboarding m on m.user_id = u.id;
```

### 2. Setup time: ≥70% finish 10 items in ≤15 minutes
From her first upload to her tenth.
```sql
select round(100.0 * count(*) filter (where m.tenth_upload_at - m.first_upload_at <= interval '15 minutes') / nullif(count(*), 0), 1) as pct_10_in_15_min
from "user" u left join metric_onboarding m on m.user_id = u.id;
```

### 3. Outfit generation: ≥90% successfully generate an outfit
The share of students who got at least one outfit, and, for context, the success rate of all requests.
```sql
select
  round(100.0 * count(*) filter (where coalesce(g.successes, 0) > 0) / nullif(count(*), 0), 1) as pct_students_with_outfit,
  round(100.0 * sum(g.successes) / nullif(sum(g.successes + g.failures), 0), 1)           as pct_requests_successful
from "user" u left join metric_outfit_generation g on g.user_id = u.id;
```
To see why requests failed: `select props->>'reason' as reason, count(*) from events where name = 'outfit_request_failure' group by 1;`

### 4. Weekly engagement: ≥50% select an outfit on 3+ days in a week
```sql
select round(100.0 * count(distinct w.user_id) filter (where w.days_with_selection >= 3)
             / nullif((select count(*) from "user"), 0), 1) as pct_3_days_a_week
from metric_weekly_selection_days w;
```
Weeks and days are in UTC and start on Monday (`date_trunc('week', …)`). A pilot that runs Sunday to Thursday in Israel can split one study week in two, so check the pilot dates before reading this number.

### 5. Time savings: average ≥3 minutes saved per decision
The logs give the time from her request to **Select outfit**:
```sql
select round(avg((props->>'seconds_since_request')::numeric) / 60, 1) as avg_minutes_request_to_selection
from events where name = 'outfit_selected';
```
Time saved = how long she usually takes to choose an outfit (asked in the survey) minus this number. Report the average of that difference per student.

### 6. Satisfaction: ≥80% rate 4/5 or higher
From the post-test survey (external form). Count the answers of 4 or 5 out of all answers.

## Reporting

For the final report, give each target as one number next to its goal, with how many students it covers (for example "9 of 12 students, 75%, goal 80%"). If a student asks for her data to be deleted, her events go with her account (`on delete cascade`), so run the queries after the pilot ends and before deleting accounts.
