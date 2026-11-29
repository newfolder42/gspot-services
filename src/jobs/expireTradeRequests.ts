import { expireOverdueTrades, notifyTradeOutcome } from '../lib/trades';

/** Settles trade requests nobody decided on in time and tells the people who asked. */
export async function expireTradeRequests() {
  try {
    const expired = await expireOverdueTrades();
    if (expired.length === 0) return;

    console.log(`Expired ${expired.length} trade request(s)`);

    for (const tradeId of expired) {
      try {
        await notifyTradeOutcome(tradeId);
      } catch (err) {
        console.error('Error announcing expired trade request', tradeId, err);
      }
    }
  } catch (err) {
    console.error('Error running expireTradeRequests', err);
  }
}
