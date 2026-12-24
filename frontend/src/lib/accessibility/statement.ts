/**
 * Details for the accessibility statement (/accessibility).
 *
 * Israeli accessibility regulations (Equal Rights for Persons with Disabilities,
 * Service Accessibility Adjustments, reg. 35) require the statement to name an
 * accessibility coordinator with contact details and the date it was last updated.
 * `statement.test.ts` fails if any of these are missing, so the page can't go out
 * without them. Update `lastUpdated` whenever the statement changes.
 */
export const ACCESSIBILITY_STATEMENT = {
  lastUpdated: "2026-12-24",
  coordinator: {
    name: "Aseel Odeh",
    email: "aseelodeh2004@gmail.com",
    phone: "", // optional
  },
};
