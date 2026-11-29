import { syncItemsCollectedAchievement } from '../../lib/inventory';
import { TradeCompletedEvent } from '../../types/trade-completed';

export default async function handleTradeCompletedAchievements(event: TradeCompletedEvent) {
  try {
    await syncItemsCollectedAchievement(event.payload.userId);
  } catch (err) {
    console.error('Failed to process trade-completed achievements', err, event);
  }
}
