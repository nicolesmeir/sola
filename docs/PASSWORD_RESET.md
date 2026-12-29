# Resetting a student's password (pilot)

SOLA sends no email during the pilot, so there's no automatic reset link. Instead:

1. On the log-in page, the student taps **Forgot your password?** (`/forgot-password`). The page asks her to email `solaoutfits@gmail.com` **from the address she signed up with** (the button opens an email with the subject "Reset my SOLA password").
2. A team member checks the request and runs the reset script (below). It sets a temporary password, signs her out on every device and prints the password once.
3. The team member **replies to the same email**, to the account's own address, with the temporary password.

The page promises a reply "as soon as we can", with no deadline: like other requests to the inbox, a deadline waits until the team agrees an operational process.

## Before running the script

- **Is the sender the account owner?** Only reset an account whose email is the address the request came from. If someone asks from a different address (e.g. "I signed up with my old email"), don't reset it. Ask her to write from that address, or to make a new account.
- **Look out for forged mail.** Gmail shows a warning on messages it couldn't verify ("This message might be suspicious" / "via …"). Don't act on those; reply to the address instead and ask her to confirm.
- Never ask for, or accept, the student's old password.

## Running it

**Dev** (Railway `dev` and local development share the Neon `dev` branch), from the repo root, with `backend/.env` set up:

```
npm run db:reset-password -w backend -- student@example.com
```

**Production** (after the release): never point local tools at the `production` database. Run it **inside** the production `backend` service, which already has the right variables:

```
railway ssh --service backend --environment production
npm run reset-password -w backend -- student@example.com
```

The script:

- runs as the restricted `sola_app` role with the same startup guard as the backend (it refuses the owner role);
- prints the database host, so you can see which branch you changed;
- changes **only** that account: new password (hashed by Better Auth), all of her sessions ended. Her wardrobe, style profile and outfits stay;
- says "No SOLA account uses …" and changes nothing if the email isn't registered.

Temporary passwords look like `sola-k7mq-3xtd-wp9e`: easy to type on a phone, no look-alike characters.

## Afterwards

- Delete the temporary password from anywhere you copied it. Keep only the email thread.
- Don't put the student's email or the password in GitHub, Slack or the repository.
- Once the Account page (#53) is live, suggest she chooses her own password there.

## Later (after the pilot)

An automatic reset link would need an email service (for example Resend) with its key as a Railway variable, and Better Auth's `sendResetPassword`. It's a bigger change, so it waits for a team decision.
