import type { PoolClient } from 'pg';
import { query, withTransaction } from './db';
import { withDbRetry } from './achievements';

/** Active days of a streak that earn one freeze. */
export const STREAK_FREEZE_EVERY_DAYS = 20;
/** Most freezes a user can hold at once; ones earned past it are lost. */
export const MAX_STREAK_FREEZES = 4;

// One row per day of the user's run: an active day (activity_date) or a missed day a freeze
// covered ('used' in the freeze log). Frozen days keep the run unbroken but are not counted in it.
const RUN_DAYS_SQL = `
  SELECT d, MAX(active)::int AS active
  FROM (
    SELECT activity_date AS d, 1 AS active FROM user_streaks WHERE user_id = $1
    UNION ALL
    SELECT day AS d, 0 AS active FROM user_streak_freeze_log WHERE user_id = $1 AND kind = 'used'
  ) src
  GROUP BY d`;

/**
 * Records the user's activity on the day `occurredAtIso` falls on, then settles streak freezes:
 *   1. if whole days were missed since the last connected day and the freezes in hand cover all of
 *      them, they are spent (one per day), so the streak carries over. Otherwise none is spent and
 *      the streak simply breaks.
 *   2. every 20th active day of the streak the day belongs to earns a freeze (cap 4).
 * Steps are idempotent (unique log rows), so replaying an event changes nothing.
 */
export async function recordUserActivity(
  userId: number,
  occurredAtIso: string
): Promise<void> {
  await withDbRetry(`recordUserActivity`, async () => {
    await withTransaction(async (client) => {
      // The balance row doubles as the per-user lock: concurrent events of one user queue here.
      await client.query(
        `INSERT INTO user_streak_freezes (user_id)
         SELECT u.id FROM users u WHERE u.id = $1
         ON CONFLICT (user_id) DO NOTHING`,
        [userId]
      );
      const balance = await client.query(
        `SELECT available FROM user_streak_freezes WHERE user_id = $1 FOR UPDATE`,
        [userId]
      );
      if (balance.rowCount === 0) return; // no such user

      let available = Number(balance.rows[0].available);

      available -= await spendFreezesOnGap(client, userId, occurredAtIso, available);

      await client.query(
        `INSERT INTO user_streaks (user_id, activity_date)
         VALUES ($1, $2::timestamptz::date)
         ON CONFLICT (user_id, activity_date) DO NOTHING`,
        [userId, occurredAtIso]
      );

      available += await earnFreezes(client, userId, occurredAtIso, available);

      await client.query(
        `UPDATE user_streak_freezes SET available = $2, updated_at = now()
         WHERE user_id = $1 AND available <> $2`,
        [userId, available]
      );
    });
  });
}

/** Spends freezes on the whole missed days before the activity day; returns how many were spent. */
async function spendFreezesOnGap(
  client: PoolClient,
  userId: number,
  occurredAtIso: string,
  available: number
): Promise<number> {
  // Every day after the last connected (active or frozen) day up to the activity day is missed.
  // An activity on or before the last connected day (a late event) leaves no gap behind it.
  const ctx = await client.query(
    `WITH run AS (${RUN_DAYS_SQL}),
     last AS (SELECT MAX(d) AS last_connected FROM run)
     SELECT last_connected::text AS last_connected,
            GREATEST(($2::timestamptz::date) - last_connected - 1, 0)::int AS missing
     FROM last`,
    [userId, occurredAtIso]
  );
  const row = ctx.rows[0];
  const missing = Number(row?.missing ?? 0);
  if (!row?.last_connected || missing === 0 || missing > available) return 0;

  const spent = await client.query(
    `INSERT INTO user_streak_freeze_log (user_id, kind, day)
     SELECT $1::int, 'used', $2::date + s
     FROM generate_series(1, $3::int) AS s
     ON CONFLICT (user_id, kind, day) DO NOTHING`,
    [userId, row.last_connected, missing]
  );
  return spent.rowCount ?? 0;
}

/** Logs the freezes earned by the 20-day blocks of the streak the activity day is in; returns the granted ones. */
async function earnFreezes(
  client: PoolClient,
  userId: number,
  occurredAtIso: string,
  heldNow: number
): Promise<number> {
  const blocks = await client.query(
    `WITH run AS (${RUN_DAYS_SQL}),
     numbered AS (
       SELECT d, active, d - (ROW_NUMBER() OVER (ORDER BY d))::int AS grp FROM run
     ),
     this_run AS (
       SELECT d FROM numbered
       WHERE active = 1 AND grp = (SELECT grp FROM numbered WHERE d = $2::timestamptz::date)
     )
     SELECT d::text AS day, n::int AS n
     FROM (SELECT d, ROW_NUMBER() OVER (ORDER BY d)::int AS n FROM this_run) t
     WHERE n % ${STREAK_FREEZE_EVERY_DAYS} = 0
     ORDER BY d`,
    [userId, occurredAtIso]
  );

  let held = heldNow;
  let granted = 0;
  for (const block of blocks.rows) {
    const canHold = held < MAX_STREAK_FREEZES;
    const inserted = await client.query(
      `INSERT INTO user_streak_freeze_log (user_id, kind, day, streak_days, granted)
       VALUES ($1::int, 'earned', $2::date, $3::int, $4::boolean)
       ON CONFLICT (user_id, kind, day) DO NOTHING`,
      [userId, block.day, block.n, canHold]
    );
    if (inserted.rowCount && canHold) {
      held += 1;
      granted += 1;
    }
  }
  return granted;
}

/** Longest run of active days, with days a freeze covered keeping a run unbroken. */
export async function getLongestStreakDays(userId: number): Promise<number> {
  const res = await query(
    `WITH run AS (${RUN_DAYS_SQL}),
     grouped AS (
       SELECT active, d - (ROW_NUMBER() OVER (ORDER BY d))::int AS grp FROM run
     )
     SELECT COALESCE(MAX(active_days), 0)::int AS longest_streak
     FROM (
       SELECT SUM(active)::int AS active_days
       FROM grouped
       GROUP BY grp
     ) streaks`,
    [userId]
  );

  return Number(res.rows[0]?.longest_streak || 0);
}
