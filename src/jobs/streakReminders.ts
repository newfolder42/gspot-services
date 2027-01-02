import { query } from '../lib/db';
import { sendPushForNotification } from '../lib/notifications';

/** Shorter streaks are not worth a reminder. */
const MIN_STREAK_DAYS = 3;

/**
 * Pushes a reminder to everyone whose streak is still alive, is at least
 * MIN_STREAK_DAYS long and has no activity today. Push only: the reminder is
 * worthless the next day, so nothing is added to the notification list.
 *
 * "Today" and the streak itself are counted the same way as on the profile
 * (web lib/streaks.ts): days a freeze covered keep a run unbroken without adding
 * to it, and a run is alive while the freezes in hand cover the missed days.
 */
export async function sendStreakReminders(): Promise<void> {
  try {
    const res = await query(
      `WITH today AS (
         SELECT now()::date AS day
       ),
       -- only users a push can reach, who have not been active today
       candidates AS (
         SELECT DISTINCT t.user_id
         FROM mobile_push_tokens t, today
         WHERE NOT EXISTS (
           SELECT 1 FROM user_streaks s WHERE s.user_id = t.user_id AND s.activity_date = today.day
         )
       ),
       run AS (
         SELECT user_id, d, MAX(active)::int AS active
         FROM (
           SELECT user_id, activity_date AS d, 1 AS active FROM user_streaks
           WHERE user_id IN (SELECT user_id FROM candidates)
           UNION ALL
           SELECT user_id, day AS d, 0 AS active FROM user_streak_freeze_log
           WHERE kind = 'used' AND user_id IN (SELECT user_id FROM candidates)
         ) src
         GROUP BY user_id, d
       ),
       grouped AS (
         SELECT user_id, d, active,
                d - (ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY d))::int AS grp
         FROM run
       ),
       latest AS (
         SELECT DISTINCT ON (user_id) user_id, SUM(active)::int AS days, MAX(d) AS last_day
         FROM grouped
         GROUP BY user_id, grp
         ORDER BY user_id, MAX(d) DESC
       )
       SELECT l.user_id, l.days
       FROM latest l
       CROSS JOIN today
       LEFT JOIN user_streak_freezes f ON f.user_id = l.user_id
       WHERE l.days >= $1
         AND today.day - 1 - l.last_day <= COALESCE(f.available, 0)`,
      [MIN_STREAK_DAYS]
    );

    for (const row of res.rows) {
      try {
        await sendPushForNotification(Number(row.user_id), 'streak-reminder', { days: Number(row.days) }, null);
      } catch (err) {
        console.error(`Error sending streak reminder to user ${row.user_id}`, err);
      }
    }
    console.log(`Sent ${res.rows.length} streak reminders`);
  } catch (err) {
    console.error('Error sending streak reminders', err);
  }
}
