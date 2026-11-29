import { query } from './db';
import { updateProgressiveAchievement } from './achievements';

/** Mirrors the web `items` catalog row that the grant returns. */
export type GrantedItem = {
  alias: string;
  name: string;
  quality: string;
  iconUrl: string | null;
  stackable: boolean;
  count: number;
};

export type ItemGrantSource = 'found' | 'quest' | 'achievement' | 'manual';

/**
 * Puts an item in a user's bag, returning it with the resulting count when something
 * actually changed.
 *
 * A stackable item raises the count on the row the user already has — never a second row,
 * so the bag never shows the same item twice. A unique item the user already holds updates
 * nothing and returns null, and so does either kind once the user has received
 * `items.lifetime_limit` of it in total, counting those no longer held. A row emptied to 0 is
 * brought back by the next allowed grant and reads as newly acquired. The lifetime total is
 * kept by a database trigger. Disabled catalog rows are never granted.
 * Mirrors gspot-web src/lib/inventory.ts#grantItemToUser.
 */
export async function grantItemToUser(
  userId: number,
  alias: string,
  source: ItemGrantSource,
  sourceDetails: Record<string, unknown> = {}
): Promise<GrantedItem | null> {
  const defRes = await query(
    `SELECT id, alias, name, quality, icon_url, stackable, lifetime_limit
     FROM items WHERE alias = $1 AND status = 'active' LIMIT 1`,
    [alias]
  );
  if ((defRes.rowCount ?? 0) === 0) return null;

  const row = defRes.rows[0];
  const stackable = Boolean(row.stackable);

  // One statement for both kinds: the WHERE is what refuses a held unique item and anything
  // at its lifetime limit. The limit never blocks the first row, being at least 1.
  const res = await query(
    `INSERT INTO user_items (user_id, item_id, count, source, source_details)
     VALUES ($1, $2, 1, $3, $4::jsonb)
     ON CONFLICT (user_id, item_id) DO UPDATE
       SET count = user_items.count + 1,
           source = CASE WHEN user_items.count = 0 THEN excluded.source ELSE user_items.source END,
           source_details = CASE WHEN user_items.count = 0
                                 THEN excluded.source_details ELSE user_items.source_details END,
           created_at = CASE WHEN user_items.count = 0 THEN now() ELSE user_items.created_at END
       WHERE ($5::boolean OR user_items.count = 0)
         AND ($6::int IS NULL OR user_items.lifetime_count < $6::int)
     RETURNING count`,
    [userId, Number(row.id), source, JSON.stringify(sourceDetails), stackable, row.lifetime_limit]
  );

  if ((res.rowCount ?? 0) === 0) return null;

  return {
    alias: row.alias,
    name: row.name,
    quality: row.quality,
    iconUrl: row.icon_url ?? null,
    stackable,
    count: Number(res.rows[0].count ?? 1),
  };
}

/**
 * Distinct items ever collected, not the sum of stack counts — items_collected rewards
 * collecting different ნივთები, so holding five of one stackable item is still one item
 * collected. A row since emptied to 0 still counts: the track never goes backwards.
 */
export async function getUserItemsCount(userId: number): Promise<number> {
  const res = await query(
    `SELECT COUNT(*)::int AS total FROM user_items WHERE user_id = $1`,
    [userId]
  );
  return Number(res.rows[0]?.total || 0);
}

/**
 * Recomputes the items_collected track from the bag, so every grant source — finds,
 * quests, achievements, a manual INSERT — feeds the same milestones.
 */
export async function syncItemsCollectedAchievement(userId: number): Promise<void> {
  const total = await getUserItemsCount(userId);
  await updateProgressiveAchievement({
    userId,
    achievementKey: 'items_collected',
    currentValue: total,
  });
}
