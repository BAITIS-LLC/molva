# ADR-FAMILY — parent role and age modes

Status: accepted for the child-mode work (LES-007, LES-UI-010).
Supersedes the adults-only reading of decision 246 for roster learners.
Self-registration of a minor stays closed.

## Decision

1. **Self-registration is 18+.** A missing or under-18 birth date still returns `AGE_RESTRICTED` and writes nothing. An adult may register as `student`, `teacher` (stored as `teacher_pending`) or `parent`. `school_admin` and `platform_admin` stay grant-only. Any other role is `ROLE_UNKNOWN`, not a silent student.

2. **Minors exist only on a school roster.** `ageBand` 6–120 is accepted. The age mode is `under13` (band < 13), `teen` (13–17) or `adult` (18+). A roster row's band wins over the sentinel birth year `0`.

3. **A parent is a real role.** School staff link a parent by email when that adult already has the role, or they issue a one-time code (same alphabet as a first-login code, separate from it). The parent redeems the code. The link is the only reason a parent can see a child's progress or threads.

4. **Defaults are the strict ones. A parent can tighten them and can grant, not bypass, the age ceiling.**

   | | under 13 | 13–17 | 18+ |
   |---|---|---|---|
   | messaging | off until a parent sets teacher-only | teacher ↔ student if the school flag and a messaging consent are on | existing school rules |
   | classmates | never | only if the school turns on `peerMessaging`, both parents set `class`, and both have messaging consent | not a child rule |
   | AI tutor | off until the parent turns it on, which writes an `ai_usage` consent | same | allowed |
   | avatars / social | forced off | off until a parent turns it on | on |
   | quiet hours | 19:00–08:00 UTC, a parent may only extend the window | 21:00–07:00 UTC, same rule | not enforced as a child rule |
   | screen time | 45 minutes, a parent may only lower it (floor 15) | 90 minutes, same | no cap |

5. **Consents stay the existing records.** Turning messaging or the tutor on writes `parental_consents` (`messaging`, `ai_usage`) granted by the parent, with `fileUri: "parent-control"`. Turning them off revokes the active rows. A school-uploaded consent is not enough while the age default or the parent policy is off.

6. **Parents read a minor's threads.** An adult learner's threads stay private even if a link exists.

## Assumptions Stan should review

- Quiet hours use the school's region timezone (`in` → Asia/Kolkata, `ru` → Europe/Moscow, and the same map as the school day). A region without a zone falls back to UTC.
- The youngest roster age is 6. Younger than that is `BAD_AGE_BAND`.
- Classmate messaging reuses the `ts_dm` thread kind. Both members are students. There is still no stranger messaging.
- Avatar social is a stored policy (`avatarsSocial`). Classmate messaging is the enforced social channel in this change. A future public profile must consult `socialAvatarsAllowed`.
- Guardian links and child policies are written through to Postgres (`0085_family.sql`) when the pg driver is on. A parent is not a school staff role and cannot open the teacher cabinet.
