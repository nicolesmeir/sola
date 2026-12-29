# Data requests: a copy or deletion of a student's data

The privacy page (`/privacy`) tells students to email `solaoutfits@gmail.com` from their sign-up address for a copy of their data or to have their account deleted. SOLA has no tool for this yet (self-service deletion comes with #53), so the team follows this runbook by hand, on **live data**. Go slowly and follow every step in order.

What the page promises, and what this runbook does:

- **Deletion:** the photos are removed from SOLA's photo storage. The account, answers, outfits, messages and usage events are removed from the database. The daily AI counters stay (an internal id, a day and a number, no content).
- **No deadline** is promised. Requests are handled by the team.

## 0. Ground rules

- **Right environment.** A request from a pilot student is about **production**: the Neon `production` branch and the bucket `sola-photos-prod`. Never run these steps on `dev` for a production request, or the other way round. Test accounts on `dev` are only for practising.
- **Two people.** One team member does the steps and a second one checks the user id before anything is deleted (step 3a).
- **Nothing leaves the process.** Don't paste the student's email, user id, data or photos into the repository, GitHub, a chat, an AI tool or a shared doc. Keep everything in the email thread with her.
- **Tracking:** if you keep a list of requests, write only the date and the type ("copy" or "deletion"), never her name, email or id.
- **Credentials** (bucket keys, database passwords) are never printed, copied or saved. The steps below use them only inside Railway and Neon.

## 1. Identity check

1. Act only on a request that came **from the email address of the account**.
2. If it came from another address, don't act on it. Reply asking her to write again from her sign-up address, as the page says.
3. If Gmail shows a warning on the message (for example "This message might be suspicious" or "via …"), treat it as coming from another address.
4. Reply only to the sign-up address. Never send data anywhere else.

## Where to run things

- **Database:** use the Neon console, project `sola`, the **SQL Editor** with the branch set to **production** (check the branch selector before every query). The SQL Editor runs as the owner role, which can read `events` (the app role can't).
- **Photos:** open a shell **inside** the production backend service, which already has the bucket variables:

  ```
  railway ssh --service backend --environment production
  ```

  Run the photo commands from the app folder there (the one with the root `package.json`), and close the shell when you're done.

  Don't run them on your own computer with production credentials.

## 2. Find the account

In the SQL Editor (production branch), replace the email:

```sql
select id, name, email, "createdAt"
from "user"
where email = lower('student@example.com');
```

- **No row:** there's no account with that email. Reply that SOLA holds no account for that address. Don't search by name.
- **One row:** copy the `id` (a UUID) into your notes for this request only. Use this id in every step below.

## 3. Copy of her data

### Database (read-only)

Run this in the SQL Editor (production branch), with her id in place of `USER_ID` (two places):

```sql
begin transaction read only;

select jsonb_pretty(jsonb_build_object(
  'account',        (select jsonb_build_object('name', name, 'email', email, 'created_at', "createdAt") from "user" where id = 'USER_ID'),
  'profile',        (select to_jsonb(p) from profiles p where id = 'USER_ID'),
  'style_profile',  (select to_jsonb(s) from style_profiles s where user_id = 'USER_ID'),
  'clothing_items', (select coalesce(jsonb_agg(c order by c.created_at), '[]') from clothing_items c where user_id = 'USER_ID'),
  'outfit_requests',(select coalesce(jsonb_agg(r order by r.created_at), '[]') from outfit_requests r where user_id = 'USER_ID'),
  'outfits',        (select coalesce(jsonb_agg(o order by o.created_at), '[]') from outfits o where user_id = 'USER_ID'),
  'chat_messages',  (select coalesce(jsonb_agg(m order by m.created_at), '[]') from chat_messages m where user_id = 'USER_ID'),
  'events',         (select coalesce(jsonb_agg(e order by e.created_at), '[]') from events e where user_id = 'USER_ID')
)) as data;

commit;
```

- It reads only, and it **leaves out** the `session` and `account` tables: password hash, session tokens, IP addresses. Those are security data, not her content.
- Save the result as `sola-data.json` in a temporary folder on your computer, outside the repository.

### Photos

In the production backend shell (see "Where to run things"), list her photos and make download links that expire after 15 minutes:

```
USER_ID=<her id> ACTION=links node --input-type=module -e "$(cat <<'JS'
import { S3Client, ListObjectsV2Command, GetObjectCommand, DeleteObjectsCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
const id = process.env.USER_ID ?? "", action = process.env.ACTION ?? "list";
if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) throw new Error("USER_ID must be a full user id");
if (!["list", "links", "delete"].includes(action)) throw new Error("ACTION must be list, links or delete");
const e = process.env, Bucket = e.BUCKET_NAME;
const s3 = new S3Client({ endpoint: e.BUCKET_ENDPOINT, region: e.BUCKET_REGION, forcePathStyle: false,
  credentials: { accessKeyId: e.BUCKET_ACCESS_KEY_ID, secretAccessKey: e.BUCKET_SECRET_ACCESS_KEY } });
const keys = [];
for (const Prefix of [`wardrobe/${id}/`, `inspiration/${id}/`]) {
  let ContinuationToken;
  do {
    const r = await s3.send(new ListObjectsV2Command({ Bucket, Prefix, ContinuationToken }));
    keys.push(...(r.Contents ?? []).map((o) => o.Key));
    ContinuationToken = r.NextContinuationToken;
  } while (ContinuationToken);
}
console.log(`${keys.length} photo(s) in ${Bucket} for this user`);
if (action === "list") keys.forEach((k) => console.log(k));
if (action === "links") for (const k of keys) console.log(await getSignedUrl(s3, new GetObjectCommand({ Bucket, Key: k }), { expiresIn: 900 }));
if (action === "delete" && keys.length) {
  for (let i = 0; i < keys.length; i += 1000) {
    const r = await s3.send(new DeleteObjectsCommand({ Bucket, Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })) } }));
    if (r.Errors?.length) throw new Error(`${r.Errors.length} photo(s) could not be deleted`);
  }
  console.log(`Deleted ${keys.length} photo(s)`);
}
JS
)"
```

- The script works only inside her two folders (`wardrobe/<id>/` and `inspiration/<id>/`). It refuses to run without a full user id, so it can never touch the whole bucket.
- The links are temporary keys to her photos, so open them right away and **don't paste them anywhere**.
- Download each photo into the same temporary folder as `sola-data.json`.

### Sending it

- Zip the folder and reply to her sign-up address with it.
- The photos are already re-saved without location data.
- Then delete the folder and the zip from your computer, and empty the trash.

## 4. Deletion

Do these steps in order. The photo keys are needed before the database rows go.

### (a) Find the account and double-check it

Run step 2. Then a **second team member** checks it, without seeing the student's data. She opens the SQL Editor herself and confirms that the same email gives the same `id`. Both of you confirm the branch selector says **production**.

### (b) List her photos: database and bucket

In the SQL Editor:

```sql
select image_path as key from clothing_items where user_id = 'USER_ID'
union
select unnest(inspiration_paths) from style_profiles where user_id = 'USER_ID';
```

In the backend shell, run the script from step 3 with `ACTION=list`. It lists **everything** under `wardrobe/<id>/` and `inspiration/<id>/`. That includes photos the database no longer points to: replaced or deleted looks, and uploads that never finished. Every key from the SQL query should be in that list. The bucket list may have more; those are deleted too.

### (c) Delete the photos

Run the same script with `ACTION=delete`. It prints how many photos it deleted. If it reports errors, stop and run it again. Don't delete the database rows while photos are left.

### (d) Delete the account

In the SQL Editor (production branch):

```sql
delete from "user" where id = 'USER_ID' and email = lower('student@example.com');
```

It must say `DELETE 1`. `DELETE 0` means the id and email don't belong together, and nothing was changed: stop and go back to (a).

- Deleting the `"user"` row also deletes, through the database's `on delete cascade`, her sessions and login, profile, style profile and answers, clothing items, outfit requests, outfits, chat messages, usage events and analysis lock.
- **The daily AI counters stay**, as the privacy page says. They're `ai_usage_daily` rows whose scope contains her internal id, with no content.
- `ai_spend` holds no user ids. `rateLimit` holds short-lived sign-in limits by IP address, not by account, and expires by itself.

### (e) Verify

In the SQL Editor (every count must be 0):

```sql
select
  (select count(*) from "user" where id = 'USER_ID') as users,
  (select count(*) from session where "userId" = 'USER_ID') as sessions,
  (select count(*) from account where "userId" = 'USER_ID') as logins,
  (select count(*) from profiles where id = 'USER_ID') as profiles,
  (select count(*) from style_profiles where user_id = 'USER_ID') as style_profiles,
  (select count(*) from clothing_items where user_id = 'USER_ID') as clothing_items,
  (select count(*) from outfit_requests where user_id = 'USER_ID') as outfit_requests,
  (select count(*) from outfits where user_id = 'USER_ID') as outfits,
  (select count(*) from chat_messages where user_id = 'USER_ID') as chat_messages,
  (select count(*) from events where user_id = 'USER_ID') as events,
  (select count(*) from ai_analysis_locks where user_id = 'USER_ID') as locks;
```

Then, in the backend shell, run the script with `ACTION=list` once more. It must say `0 photo(s)`. If a photo appears (for example, an upload that was still in progress), run `ACTION=delete` and check again.

### (f) Reply

Reply to her sign-up address that her account and data were deleted. Mention that the services SOLA uses may keep copies in their own backups or logs under their own policies, as the privacy page says.

## Practising on dev

These steps were checked on 2026-12-29: the SQL on a local copy of SOLA's schema (export, deletion, the checks, and another account left untouched), and the photo script against a stand-in bucket. They haven't run on Railway or Neon yet, so before the first real request, practise once on the Neon **`dev`** branch and the **dev** backend (`--environment dev`, bucket `sola-photos`), with a **test account** you created. Never practise on a student's account.

A dry run:
1. Do the copy (step 3).
2. Delete the account (step 4).
3. Confirm that (e) shows zeros and the account can't log in.
