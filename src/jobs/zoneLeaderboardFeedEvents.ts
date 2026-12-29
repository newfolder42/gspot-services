import { query } from '../lib/db';
import { createNotification } from '../lib/notifications';
import { monthKey, weekKey } from '../handlers/handlePostGuessedLeaderboard';

type Period = 'weekly' | 'monthly';

const DAY_MS = 86_400_000;

/**
 * Writes one "ამბები" event per active zone with that period's top 3. The actor
 * is the #1 player, and each of the three is told their place. Idempotent: a zone
 * already announced for the period is skipped, notifications included.
 */
async function announceZoneLeaderboards(period: Period, periodKey: string): Promise<void> {
  console.log(`Announcing ${period} zone leaderboards for ${periodKey}`);
  try {
    const res = await query(
      `WITH ranked AS (
         SELECT l.zone_id, l.user_id, l.rating,
                ROW_NUMBER() OVER (PARTITION BY l.zone_id ORDER BY l.rating DESC, l.last_modified_at DESC) AS rank,
                COUNT(*) OVER (PARTITION BY l.zone_id) AS players,
                SUM(l.rating) OVER (PARTITION BY l.zone_id) AS total_rating
         FROM leaderboards l
         WHERE l.type = 'gps-guessers' AND l.period_key = $2 AND l.rating > 0
       ),
       standings AS (
         SELECT r.zone_id,
                MAX(r.user_id) FILTER (WHERE r.rank = 1) AS winner_id,
                MAX(r.players) AS players,
                MAX(r.total_rating) AS total_rating,
                jsonb_agg(
                  jsonb_build_object(
                    'rank', r.rank,
                    'userId', r.user_id,
                    'alias', u.alias,
                    'level', ux.level,
                    'rating', r.rating
                  ) ORDER BY r.rank
                ) AS top
         FROM ranked r
         JOIN users u ON u.id = r.user_id
         LEFT JOIN user_xp ux ON ux.user_id = r.user_id
         WHERE r.rank <= 3
         GROUP BY r.zone_id
       )
       INSERT INTO feed_events (actor_id, type, group_key, ref_id, details)
       SELECT s.winner_id,
              'zone_leaderboard',
              'leaderboard:' || z.id || ':' || $2::text,
              z.id,
              jsonb_build_object(
                'zoneId', z.id,
                'zoneSlug', z.slug,
                'zoneName', z.name,
                'period', $1::text,
                'periodKey', $2::text,
                'players', s.players,
                'totalRating', s.total_rating,
                'top', s.top
              )
       FROM standings s
       JOIN zones z ON z.id = s.zone_id AND z.state = 'active'
       WHERE NOT EXISTS (
         SELECT 1 FROM feed_events fe
         WHERE fe.group_key = 'leaderboard:' || z.id || ':' || $2::text
           AND fe.type = 'zone_leaderboard'
       )
       ON CONFLICT (actor_id, type, group_key) DO NOTHING
       RETURNING details`,
      [period, periodKey]
    );
    console.log(`Created ${res.rowCount || 0} ${period} leaderboard feed_events`);

    for (const row of res.rows) {
      await notifyPlacedPlayers(row.details);
    }
  } catch (err) {
    console.error(`Error announcing ${period} zone leaderboards`, err);
  }
}

/** Tells the top 3 where they finished, unless they muted the zone's notifications. */
async function notifyPlacedPlayers(standings: {
  zoneId: number;
  zoneSlug: string;
  zoneName: string;
  period: Period;
  periodKey: string;
  top: { rank: number; userId: number; rating: number }[];
}): Promise<void> {
  const { zoneId, zoneSlug, zoneName, period, periodKey, top } = standings;

  const muted = await query(
    `SELECT user_id FROM zone_members
     WHERE zone_id = $1 AND user_id = ANY($2::bigint[]) AND notifications->>'enabled' = 'false'`,
    [zoneId, top.map((p) => p.userId)]
  );
  const mutedIds = new Set(muted.rows.map((r: { user_id: string }) => Number(r.user_id)));

  for (const player of top) {
    if (mutedIds.has(player.userId)) continue;
    await createNotification(player.userId, 'zone-leaderboard-placed', {
      zoneId,
      zoneSlug,
      zoneName,
      period,
      periodKey,
      rank: player.rank,
      rating: player.rating,
    });
  }
}

// Period keys are cut in UTC by the leaderboard writer, so these must run after
// 04:00 Tbilisi (00:00 UTC) for the finished period to be closed.

/** Run on Mondays: the week that just ended. */
export async function announceWeeklyZoneLeaderboards(): Promise<void> {
  await announceZoneLeaderboards('weekly', weekKey(new Date(Date.now() - 7 * DAY_MS)));
}

/** Run on the 1st: the month that just ended. */
export async function announceMonthlyZoneLeaderboards(): Promise<void> {
  await announceZoneLeaderboards('monthly', monthKey(new Date(Date.now() - DAY_MS)));
}
