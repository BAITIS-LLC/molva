-- V-11 хвост: review_done знает курс карточки — домашка «повторить N карточек» считается по своему курсу
ALTER TABLE xp_events ADD COLUMN ref text;

-- Backfill legacy review_done events where the user's review_cards unambiguously belong to one course
UPDATE xp_events e
SET ref = u.course_id
FROM (
  SELECT user_id, MIN(course_id::text) AS course_id
  FROM review_cards
  GROUP BY user_id
  HAVING COUNT(DISTINCT course_id) = 1
) u
WHERE e.kind = 'review_done' AND e.ref IS NULL AND e.user_id = u.user_id;

