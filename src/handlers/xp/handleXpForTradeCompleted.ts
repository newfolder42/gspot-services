import { query } from '../../lib/db';
import { increaseUserXp } from '../../lib/xp';
import { TradeCompletedEvent } from '../../types/trade-completed';

const XP_ACTION = 'trade-completed';

/**
 * Pays the experience an offer promised (`terms.xp` of the trade, per exchange, times the
 * exchanges taken). Written from the stored terms, so what the offer says today changes
 * nothing. The event may be delivered more than once, hence the look at the XP log first: a
 * trade pays once.
 */
export default async function handleXpForTradeCompleted(event: TradeCompletedEvent) {
  const { userId, tradeId } = event.payload;

  try {
    const res = await query(
      `SELECT user_id, quantity, status, COALESCE((terms->>'xp')::int, 0) AS xp
       FROM trades WHERE id = $1`,
      [tradeId]
    );
    const trade = res.rows[0];
    if (!trade || trade.status !== 'completed' || Number(trade.user_id) !== userId) return;

    const xp = Number(trade.xp) * Number(trade.quantity);
    if (xp <= 0) return;

    const paid = await query(
      `SELECT 1 FROM user_xp_events WHERE action = $1 AND details->>'tradeId' = $2 LIMIT 1`,
      [XP_ACTION, String(tradeId)]
    );
    if ((paid.rowCount ?? 0) > 0) return;

    await increaseUserXp({ userId, action: XP_ACTION, xp, details: { tradeId } });
  } catch (err) {
    console.error('Failed handleXpForTradeCompleted', err, event);
  }
}
