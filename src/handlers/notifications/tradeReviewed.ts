import { notifyTradeOutcome } from '../../lib/trades';
import { TradeReviewedEvent } from '../../types/trade-requests';

export default async function handleTradeReviewed(event: TradeReviewedEvent) {
  await notifyTradeOutcome(event.payload.tradeId);
}
