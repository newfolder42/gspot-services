import { z } from 'zod';

/**
 * Published by gspot-web after a request on a manual offer has been filed. Only the id
 * travels: the row has everything, and its approvers are looked up here.
 */
export const TradeRequestedSchema = z.object({
  resource: z.literal('trade'),
  action: z.literal('requested'),
  createdAt: z.string(),
  payload: z.object({ userId: z.number(), tradeId: z.number() }),
});

/** Published by gspot-web after an approver has accepted or rejected a request. */
export const TradeReviewedSchema = z.object({
  resource: z.literal('trade'),
  action: z.literal('reviewed'),
  createdAt: z.string(),
  payload: z.object({ tradeId: z.number() }),
});

export type TradeRequestedEvent = z.infer<typeof TradeRequestedSchema>;
export type TradeReviewedEvent = z.infer<typeof TradeReviewedSchema>;
