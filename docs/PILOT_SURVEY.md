# Pilot survey

Two of the six pilot targets (`CLAUDE.md`, "Pilot metrics") can't be logged by the app, so they come from a short post-test survey:

| Target | Goal | From the survey |
|---|---|---|
| Satisfaction | at least 80% rate SOLA 4 or 5 out of 5 | question 1 |
| Time savings | on average at least 3 minutes saved per decision | questions 5 and 6 |

## The form

- **Google Form** "SOLA pilot feedback", owned by the team account `solaoutfits@gmail.com`.
- **Editors:** the team account plus Nicole, Jinan and Aseel. Each of them can change the form and see, download and delete responses (Responses tab). That means at least two people always have access.
- **Anonymous:** "Collect email addresses" is set to **Do not collect**, and **Limit to 1 response is off**, so students don't sign in to Google.
- Students open it from the app in a new tab, after they select an outfit or from the account menu, **Give feedback** (`frontend/src/lib/feedback/survey.ts`).

| # | Question | Answer |
|---|---|---|
| 1 | Overall, how satisfied are you with SOLA? | 1–5 (required) |
| 2 | How well did the outfits match your style? | 1–5 (required) |
| 3 | How easy was it to add your clothes? | 1–5 (required) |
| 4 | Would you recommend SOLA to a friend? | 1–5 (required) |
| 5 | Before SOLA, about how many minutes did it usually take you to choose an outfit? | number of minutes, 0–120 (required) |
| 6 | With SOLA, about how many minutes did it take you to choose an outfit? | number of minutes, 0–120 (required) |
| 7 | Did the weather help you choose? | Yes / No / I didn't notice (required) |
| 8 | What should we improve? | free text (optional). It asks students not to include their name, email, phone number or other personal details. |

Questions 5 and 6 take numbers, not ranges, so the time saved can be averaged.

## Calculating the two targets

Download the responses as CSV (Responses tab, then **Download responses**). Keep the file outside the repository: answers to question 8 are personal opinions.

- **Satisfaction:** the share of responses with 4 or 5 on question 1.
- **Reported time saved per student:** question 5 minus question 6. The target is the average of these differences, at least 3 minutes. Report it with the number of responses, for example "average 6.5 minutes saved, 14 responses".
- **Check against the app:** the app logs the real time from an outfit request to **Select outfit** (`outfit_selected` events, `seconds_since_request`). Compare that average with question 6. A large gap suggests the reported times are rough estimates.

## Limitations of anonymous responses

- **Duplicates are possible.** Without sign-in or emails, one student can submit more than once, and nothing in the form can tell. The form asks students to answer once. If two responses are identical and arrive within minutes, mention them in the report, and remove one only if the team agrees.
- **No link to app data.** A response can't be matched with a student's account or events, so per-student comparisons (for example, how a student's survey time compares with her own logs) aren't possible. Only group totals can be compared.
- **Self-reported and estimated.** The minutes in questions 5 and 6 are students' estimates, not measurements.
- **Anyone with the link can answer.** The link is only shown inside the app, but a forwarded link would let others answer too. That's another reason to report the number of responses next to each result.
- **Small sample.** With 10–20 students, one or two responses change a percentage a lot. Always give the count, for example "12 of 14 rated 4 or 5 (86%)".
- **Free text can still identify someone.** Despite the note, a student might write personal details. Don't quote identifying text in reports, and delete it from the downloaded file.

## Privacy

Responses are processed by Google (Google Forms) and kept in the team's Google account. The privacy page (`/privacy`) says this.
