import { query } from './db';
import { createNotification } from './notifications';

// What gspot-services says about trade requests. The trades themselves are made and reviewed
// by gspot-web (src/lib/trades.ts); this side only reads them and tells people.

type TradeRow = {
  id: number;
  userId: number;
  userAlias: string;
  zoneId: number | null;
  characterId: number | null;
  characterName: string | null;
  zoneSlug: string | null;
  status: string;
  rejectReason: string | null;
};

async function getTrade(tradeId: number): Promise<TradeRow | null> {
  const res = await query(
    `SELECT t.id, t.user_id, u.alias AS user_alias, t.zone_id, t.character_id,
            zc.name AS character_name, z.slug AS zone_slug, t.status, t.reject_reason
     FROM trades t
     JOIN users u ON u.id = t.user_id
     LEFT JOIN zone_quest_characters zc ON zc.id = t.character_id
     LEFT JOIN zones z ON z.id = t.zone_id
     WHERE t.id = $1`,
    [tradeId]
  );
  const row = res.rows[0];
  if (!row) return null;

  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    userAlias: row.user_alias,
    zoneId: row.zone_id === null ? null : Number(row.zone_id),
    characterId: row.character_id === null ? null : Number(row.character_id),
    characterName: row.character_name ?? null,
    zoneSlug: row.zone_slug ?? null,
    status: row.status,
    rejectReason: row.reject_reason ?? null,
  };
}

/**
 * Who may decide on a request: the zone's owner and admins and the character's listed
 * approvers, all active members, never the asker. Mirrors `canReviewSql` in gspot-web.
 */
async function getApproverIds(trade: TradeRow): Promise<number[]> {
  const res = await query(
    `SELECT m.user_id FROM zone_members m
     WHERE m.zone_id = $1 AND m.status = 'active' AND m.user_id <> $3
       AND (m.role IN ('owner', 'admin') OR EXISTS (
         SELECT 1 FROM character_approvers a
         WHERE a.character_id = $2 AND a.user_id = m.user_id
       ))`,
    [trade.zoneId, trade.characterId, trade.userId]
  );
  return res.rows.map((r) => Number(r.user_id));
}

/** What every trade notification carries. */
function details(trade: TradeRow) {
  return {
    tradeId: trade.id,
    characterName: trade.characterName ?? '',
    zoneSlug: trade.zoneSlug ?? '',
  };
}

export async function notifyTradeRequested(tradeId: number): Promise<void> {
  const trade = await getTrade(tradeId);
  // already decided or withdrawn by the time the event arrived: nobody needs asking
  if (!trade || trade.status !== 'pending') return;

  for (const approverId of await getApproverIds(trade)) {
    await createNotification(approverId, 'trade-requested', {
      ...details(trade),
      userAlias: trade.userAlias,
    });
  }
}

/** The types a request that stopped waiting is announced as, to the one who asked. */
const OUTCOME_NOTIFICATIONS: Record<string, string> = {
  completed: 'trade-approved',
  rejected: 'trade-rejected',
  expired: 'trade-expired',
};

export async function notifyTradeOutcome(tradeId: number): Promise<void> {
  const trade = await getTrade(tradeId);
  const type = trade ? OUTCOME_NOTIFICATIONS[trade.status] : undefined;
  if (!trade || !type) return;

  await createNotification(trade.userId, type, {
    ...details(trade),
    ...(trade.status === 'rejected' && trade.rejectReason ? { reason: trade.rejectReason } : {}),
  });
}

/**
 * Marks requests past their deadline as expired and returns their ids. What they had set
 * aside was free from the moment of the deadline; this only settles the record.
 */
export async function expireOverdueTrades(): Promise<number[]> {
  const res = await query(
    `UPDATE trades SET status = 'expired', reviewed_at = now()
     WHERE status = 'pending' AND expires_at <= now()
     RETURNING id`
  );
  return res.rows.map((r) => Number(r.id));
}
