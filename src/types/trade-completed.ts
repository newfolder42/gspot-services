import { z } from 'zod';

export const TradeCompletedPayloadSchema = z.object({
  userId: z.number(),
  tradeId: z.number(),
  // null when the offer has been removed since the request was filed
  offerId: z.number().nullable(),
});

/**
 * Published by gspot-web after a trade has committed — the items and currencies have already
 * moved. Follow-ups: the items_collected achievement (a reward may be a new item) and the
 * experience an offer pays, which only this service may grant.
 */
export const TradeCompletedSchema = z.object({
  resource: z.literal('trade'),
  action: z.literal('completed'),
  createdAt: z.string(),
  payload: TradeCompletedPayloadSchema,
});

export type TradeCompletedEvent = z.infer<typeof TradeCompletedSchema>;
