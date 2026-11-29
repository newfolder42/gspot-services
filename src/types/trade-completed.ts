import { z } from 'zod';

export const TradeCompletedPayloadSchema = z.object({
  userId: z.number(),
  tradeId: z.number(),
  // null when the offer has been removed since the request was filed
  offerId: z.number().nullable(),
});

/**
 * Published by gspot-web after a trade has committed — the items have already moved. The only
 * follow-up is the items_collected achievement, since a reward may be a new item.
 */
export const TradeCompletedSchema = z.object({
  resource: z.literal('trade'),
  action: z.literal('completed'),
  createdAt: z.string(),
  payload: TradeCompletedPayloadSchema,
});

export type TradeCompletedEvent = z.infer<typeof TradeCompletedSchema>;
