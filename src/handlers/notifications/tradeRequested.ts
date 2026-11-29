import { notifyTradeRequested } from '../../lib/trades';
import { TradeRequestedEvent } from '../../types/trade-requests';

export default async function handleTradeRequested(event: TradeRequestedEvent) {
  await notifyTradeRequested(event.payload.tradeId);
}
