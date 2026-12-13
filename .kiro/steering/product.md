# Product: Pill & Cap

A drug reference website for medical professionals. It helps clinicians look up substances (pharmaceuticals, plants, fungi), see how they are classified, what they are used for, how they are regulated by country, their effects, and how they interact.

## Principles
- Specs in `.kiro/specs/` are the source of truth. Code changes follow spec changes.
- Every medical or legal claim must trace to a row in `sources`. Unsourced claims are not shown as fact.
- Clinician-first UX: dense but scannable, fast search, neutral clinical tone, no decorative clutter.
- Responsive on desktop, tablet, and phone.
- Dark mode follows the operating system theme automatically. There is no theme toggle.
- The app is informational. It shows a visible "not medical advice" notice.

## Out of scope (until a spec says otherwise)
Accounts, user-generated content, dosing calculators, and any server-side database.
