import cron from "node-cron";
import dotenv from 'dotenv';
import { dbclose } from './lib/db';
import { initializeRedis } from './lib/redis';
import { createHealthServer } from './lib/healthServer';
import { withSchema } from './lib/validation';
import { runEmailSenderForUnseenNotifications } from './jobs/emailSenderForUnseenNotifications';
import { runDeletePendingRegistrations } from './jobs/deletePendingRegistrations';
import { deleteOldNotifications } from './jobs/deleteOldNotifications';
import { reorderZoneTagsByUsage } from './jobs/reorderZoneTagsByUsage';
import { PostGuessedSchema } from './types/post-guessed';
import { PostPublishedSchema } from './types/post-published';
import { Mediator } from './mediator';
import handlePostGuessedLeaderboard from './handlers/handlePostGuessedLeaderboard';
import postGuessedHandler from './handlers/notifications/postGuessed';
import { PostProcessingSchema } from "./types/post-processing";
import handlePostProcessing from "./handlers/postProcessing";
import { PostFailedSchema } from "./types/post-failed";
import handlePostFailed from "./handlers/notifications/postFailed";
import handleNewConnection from "./handlers/notifications/userConnectionCreated";
import { UserConnectionCreatedSchema } from "./types/user-connection-created";
import handlePostPublished from "./handlers/notifications/postPublished";
import handleXpForPostGuessed from "./handlers/xp/handleXpForPostGuessed";
import handleXpForPostPublished from "./handlers/xp/handleXpForPostPublished";
import { PostDeletedSchema } from "./types/post-deleted";
import handleXpForPostDeleted from "./handlers/xp/handleXpForPostDeleted";
import handleUserConnectionAchievements from "./handlers/achievements/handleUserConnectionAchievements";
import handleProfilePhotoAchievement from "./handlers/achievements/handleProfilePhotoAchievement";
import handlePostPublishedAchievements from "./handlers/achievements/handlePostPublishedAchievements";
import handlePostGuessedAchievements from "./handlers/achievements/handlePostGuessedAchievements";
import { UserProfilePhotoChangedSchema } from "./types/user-profile-photo-changed";
import { UserLevelChangedSchema } from "./types/user-level-changed";
import handleUserLevelChangedAchievements from "./handlers/achievements/handleUserLevelChangedAchievements";
import handleZoneQuestCompletedAchievements from "./handlers/achievements/handleZoneQuestCompletedAchievements";
import { UserAchievementAchievedSchema } from "./types/user-achievement-achieved";
import handleUserAchievementAchieved from "./handlers/notifications/userAchievementAchieved";
import { PostCommentCreatedSchema } from './types/post-comment-created';
import handlePostCommentCreated from './handlers/notifications/postCommentCreated';
import { PostVoteCreatedSchema } from './types/post-vote-created';
import handlePostVoteCreated from './handlers/notifications/postVoteCreated';
import { PostRewardCreatedSchema, PostRewardCreatedEvent } from './types/post-reward-created';
import handlePostRewardCreated from './handlers/notifications/postRewardCreated';
import { FeedEventReactedSchema } from './types/feed-event-reacted';
import handleFeedEventReacted from './handlers/notifications/feedEventReacted';
import { ZoneMemberAddedSchema } from "./types/zone-member-added";
import handlezoneMemberCreated from "./handlers/notifications/zoneMemberCreated";
import { ZoneQuestObjectiveSubmittedSchema } from "./types/zone-quest-objective-submitted";
import handleZoneQuestObjectiveSubmitted from "./handlers/notifications/zoneQuestObjectiveSubmitted";
import { ZoneQuestObjectiveAcceptedSchema } from "./types/zone-quest-objective-accepted";
import handleZoneQuestObjectiveAccepted from "./handlers/notifications/zoneQuestObjectiveAccepted";
import { ZoneQuestObjectiveRejectedSchema } from "./types/zone-quest-objective-rejected";
import handleZoneQuestObjectiveRejected from "./handlers/notifications/zoneQuestObjectiveRejected";
import { ZoneQuestCompletedSchema } from "./types/zone-quest-completed";
import handleZoneQuestCompleted from "./handlers/notifications/zoneQuestCompleted";
import handleRewardsForZoneQuestCompleted from "./handlers/rewards/handleRewardsForZoneQuestCompleted";
import handleRewardsForUserAchievementAchieved from "./handlers/rewards/handleRewardsForUserAchievementAchieved";
import handleZoneQuestCompletedConnections from "./handlers/notifications/zoneQuestCompletedConnections";
import { ZoneQuestCreatedSchema } from "./types/zone-quest-created";
import handleZoneQuestCreated from "./handlers/notifications/zoneQuestCreated";
import handleQuestCompletedFeedEvent from "./handlers/feed/questCompletedFeedEvent";
import handleAchievementUnlockedFeedEvent from "./handlers/feed/achievementUnlockedFeedEvent";
import handleQuestCreatedFeedEvent from "./handlers/feed/questCreatedFeedEvent";
import { deleteOldFeedEvents } from "./jobs/deleteOldFeedEvents";
import { announceMonthlyZoneLeaderboards, announceWeeklyZoneLeaderboards } from "./jobs/zoneLeaderboardFeedEvents";
import handleUserActivityStreak from "./handlers/streaks/handleUserActivityStreak";
import { PostPublishedEvent } from "./types/post-published";
import { PostGuessedEvent } from "./types/post-guessed";
import {
  HideAndSeekCheckedEvent,
  HideAndSeekCheckedSchema,
  HideAndSeekCreatedEvent,
  HideAndSeekCreatedSchema,
  HideAndSeekEndedSchema,
  HideAndSeekFoundSchema,
  HideAndSeekJoinedSchema,
} from "./types/hide-and-seek";
import handleHideAndSeekCreated from "./handlers/notifications/hideAndSeekCreated";
import handleHideAndSeekJoined from "./handlers/notifications/hideAndSeekJoined";
import handleHideAndSeekChecked from "./handlers/notifications/hideAndSeekChecked";
import handleHideAndSeekFound from "./handlers/notifications/hideAndSeekFound";
import handleHideAndSeekEnded from "./handlers/notifications/hideAndSeekEnded";
import handleXpForHideAndSeekFound from "./handlers/xp/handleXpForHideAndSeekFound";
import handleHideAndSeekAchievements from "./handlers/achievements/handleHideAndSeekAchievements";
import { endExpiredHideAndSeekGames } from "./jobs/endExpiredHideAndSeekGames";
import { PostVoteCreatedEvent } from "./types/post-vote-created";
import { PostCommentCreatedEvent } from "./types/post-comment-created";
import { ItemFoundSchema } from "./types/item-found";
import handleItemFound from "./handlers/notifications/itemFound";
import handleItemFoundAchievements from "./handlers/achievements/handleItemFoundAchievements";
import { TradeCompletedSchema } from "./types/trade-completed";
import handleTradeCompletedAchievements from "./handlers/achievements/handleTradeCompletedAchievements";
import handleXpForTradeCompleted from "./handlers/xp/handleXpForTradeCompleted";
import { TradeRequestedSchema, TradeReviewedSchema } from "./types/trade-requests";
import handleTradeRequested from "./handlers/notifications/tradeRequested";
import handleTradeReviewed from "./handlers/notifications/tradeReviewed";
import { expireTradeRequests } from "./jobs/expireTradeRequests";
import { sendStreakReminders } from "./jobs/streakReminders";
import { PostLocationDisputedSchema } from "./types/post-location-disputed";
import handlePostLocationDisputed from "./handlers/notifications/postLocationDisputed";
import { PostSuspendedSchema } from "./types/post-suspended";
import handlePostSuspended from "./handlers/notifications/postSuspended";
import { PostDiscardedSchema } from "./types/post-discarded";
import handlePostDiscarded from "./handlers/notifications/postDiscarded";
import { PostLocationCorrectedSchema } from "./types/post-location-corrected";
import handlePostLocationCorrected from "./handlers/notifications/postLocationCorrected";
import handlePostLocationCorrectedLeaderboard from "./handlers/handlePostLocationCorrectedLeaderboard";
import handlePostLocationCorrectedAchievements from "./handlers/achievements/handlePostLocationCorrectedAchievements";

dotenv.config({ quiet: true });

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const PORT = Number(process.env.PORT) || 3001;

async function start() {
  console.log('Starting gspot-services...');

  // Initialize connections
  const { redis, redisHealth, redisPublisher } = await initializeRedis(REDIS_URL);

  // Setup event mediator
  const mediator = new Mediator();
  mediator.register('gspot:post:published', withSchema(PostPublishedSchema, handlePostPublished));
  mediator.register('gspot:post:guessed', withSchema(PostGuessedSchema, handlePostGuessedLeaderboard));
  mediator.register('gspot:post:guessed', withSchema(PostGuessedSchema, postGuessedHandler));
  mediator.register('gspot:post:processing', withSchema(PostProcessingSchema, handlePostProcessing));
  mediator.register('gspot:post:failed', withSchema(PostFailedSchema, handlePostFailed));
  mediator.register('gspot:user_connection:created', withSchema(UserConnectionCreatedSchema, handleNewConnection));
  mediator.register('gspot:user_achievement:achieved', withSchema(UserAchievementAchievedSchema, handleUserAchievementAchieved));
  mediator.register('gspot:post:comment-created', withSchema(PostCommentCreatedSchema, handlePostCommentCreated));
  mediator.register('gspot:post:vote-created', withSchema(PostVoteCreatedSchema, handlePostVoteCreated));
  mediator.register('gspot:post:reward-created', withSchema(PostRewardCreatedSchema, handlePostRewardCreated));
  mediator.register('gspot:feed_event:reacted', withSchema(FeedEventReactedSchema, handleFeedEventReacted));
  mediator.register('gspot:zone_member:added', withSchema(ZoneMemberAddedSchema, handlezoneMemberCreated));
  mediator.register('gspot:zone_quest_objective:submitted', withSchema(ZoneQuestObjectiveSubmittedSchema, handleZoneQuestObjectiveSubmitted));
  mediator.register('gspot:zone_quest_objective:accepted', withSchema(ZoneQuestObjectiveAcceptedSchema, handleZoneQuestObjectiveAccepted));
  mediator.register('gspot:zone_quest_objective:rejected', withSchema(ZoneQuestObjectiveRejectedSchema, handleZoneQuestObjectiveRejected));
  mediator.register('gspot:zone_quest:completed', withSchema(ZoneQuestCompletedSchema, handleZoneQuestCompleted));
  mediator.register('gspot:zone_quest:completed', withSchema(ZoneQuestCompletedSchema, handleZoneQuestCompletedConnections));
  mediator.register('gspot:zone_quest:created', withSchema(ZoneQuestCreatedSchema, handleZoneQuestCreated));
  mediator.register('gspot:item:found', withSchema(ItemFoundSchema, handleItemFound));
  mediator.register('gspot:trade:requested', withSchema(TradeRequestedSchema, handleTradeRequested));
  mediator.register('gspot:trade:reviewed', withSchema(TradeReviewedSchema, handleTradeReviewed));

  // location disputes: a guesser contests a post's location, staff suspend it, the author corrects it
  mediator.register('gspot:post:location-disputed', withSchema(PostLocationDisputedSchema, handlePostLocationDisputed));
  mediator.register('gspot:post:suspended', withSchema(PostSuspendedSchema, handlePostSuspended));
  mediator.register('gspot:post:discarded', withSchema(PostDiscardedSchema, handlePostDiscarded));
  mediator.register('gspot:post:location-corrected', withSchema(PostLocationCorrectedSchema, handlePostLocationCorrected));
  mediator.register('gspot:post:location-corrected', withSchema(PostLocationCorrectedSchema, handlePostLocationCorrectedLeaderboard));
  mediator.register('gspot:post:location-corrected', withSchema(PostLocationCorrectedSchema, handlePostLocationCorrectedAchievements));

  // hide and seek
  mediator.register('gspot:hide_and_seek:created', withSchema(HideAndSeekCreatedSchema, handleHideAndSeekCreated));
  mediator.register('gspot:hide_and_seek:joined', withSchema(HideAndSeekJoinedSchema, handleHideAndSeekJoined));
  mediator.register('gspot:hide_and_seek:checked', withSchema(HideAndSeekCheckedSchema, handleHideAndSeekChecked));
  mediator.register('gspot:hide_and_seek:found', withSchema(HideAndSeekFoundSchema, handleHideAndSeekFound));
  mediator.register('gspot:hide_and_seek:ended', withSchema(HideAndSeekEndedSchema, handleHideAndSeekEnded));

  // feed events
  mediator.register('gspot:zone_quest:completed', withSchema(ZoneQuestCompletedSchema, handleQuestCompletedFeedEvent));
  mediator.register('gspot:user_achievement:achieved', withSchema(UserAchievementAchievedSchema, handleAchievementUnlockedFeedEvent));
  mediator.register('gspot:zone_quest:created', withSchema(ZoneQuestCreatedSchema, handleQuestCreatedFeedEvent));

  //xp handlers
  mediator.register('gspot:post:guessed', withSchema(PostGuessedSchema, handleXpForPostGuessed));
  mediator.register('gspot:post:published', withSchema(PostPublishedSchema, handleXpForPostPublished));
  mediator.register('gspot:post:deleted', withSchema(PostDeletedSchema, handleXpForPostDeleted));
  mediator.register('gspot:hide_and_seek:found', withSchema(HideAndSeekFoundSchema, handleXpForHideAndSeekFound));

  // reward handlers
  mediator.register('gspot:zone_quest:completed', withSchema(ZoneQuestCompletedSchema, handleRewardsForZoneQuestCompleted));
  mediator.register('gspot:user_achievement:achieved', withSchema(UserAchievementAchievedSchema, handleRewardsForUserAchievementAchieved));

  // streak handlers
  mediator.register('gspot:post:published', withSchema(PostPublishedSchema, handleUserActivityStreak<PostPublishedEvent>((e) => e.payload.authorId)));
  mediator.register('gspot:post:guessed', withSchema(PostGuessedSchema, handleUserActivityStreak<PostGuessedEvent>((e) => e.payload.userId)));
  mediator.register('gspot:post:vote-created', withSchema(PostVoteCreatedSchema, handleUserActivityStreak<PostVoteCreatedEvent>((e) => (e.payload.value === 1 ? e.payload.voterId : null))));
  mediator.register('gspot:post:comment-created', withSchema(PostCommentCreatedSchema, handleUserActivityStreak<PostCommentCreatedEvent>((e) => e.payload.commenterId)));
  mediator.register('gspot:post:reward-created', withSchema(PostRewardCreatedSchema, handleUserActivityStreak<PostRewardCreatedEvent>((e) => e.payload.giverId)));
  mediator.register('gspot:hide_and_seek:created', withSchema(HideAndSeekCreatedSchema, handleUserActivityStreak<HideAndSeekCreatedEvent>((e) => e.payload.hostId)));
  mediator.register('gspot:hide_and_seek:checked', withSchema(HideAndSeekCheckedSchema, handleUserActivityStreak<HideAndSeekCheckedEvent>((e) => e.payload.userId)));

  // achievement handlers
  mediator.register('gspot:user_connection:created', withSchema(UserConnectionCreatedSchema, handleUserConnectionAchievements));
  mediator.register('gspot:user_profile_photo:changed', withSchema(UserProfilePhotoChangedSchema, handleProfilePhotoAchievement));
  mediator.register('gspot:post:published', withSchema(PostPublishedSchema, handlePostPublishedAchievements));
  mediator.register('gspot:post:guessed', withSchema(PostGuessedSchema, handlePostGuessedAchievements));
  mediator.register('gspot:user:level-up', withSchema(UserLevelChangedSchema, handleUserLevelChangedAchievements));
  mediator.register('gspot:user:level-down', withSchema(UserLevelChangedSchema, handleUserLevelChangedAchievements));
  mediator.register('gspot:zone_quest:completed', withSchema(ZoneQuestCompletedSchema, handleZoneQuestCompletedAchievements));
  mediator.register('gspot:hide_and_seek:found', withSchema(HideAndSeekFoundSchema, handleHideAndSeekAchievements));
  mediator.register('gspot:item:found', withSchema(ItemFoundSchema, handleItemFoundAchievements));
  mediator.register('gspot:trade:completed', withSchema(TradeCompletedSchema, handleTradeCompletedAchievements));
  mediator.register('gspot:trade:completed', withSchema(TradeCompletedSchema, handleXpForTradeCompleted));

  // Subscribe to Redis events
  await redis.pSubscribe('gspot:*', async (message, channel) => {
    console.log('Received message from Redis channel:', channel, message);
    try {
      await mediator.dispatch(channel, JSON.parse(message));
    } catch (err) {
      console.error('Processing error', err);
    }
  });

  // Start HTTP health server
  const server = createHealthServer(redisHealth);
  server.listen(PORT, () => {
    console.log(`Health endpoint listening on http://0.0.0.0:${PORT}/health`);
  });

  // Schedule cron jobs (every 5 minute between 10:00 and 22:59)
  cron.schedule("*/5 10-22 * * *", runEmailSenderForUnseenNotifications);

  // Schedule deletion of stale pending registrations (every minute)
  cron.schedule('* * * * *', runDeletePendingRegistrations);

  // Close hide-and-seek games past their end time and release their player rows (every minute)
  cron.schedule('* * * * *', endExpiredHideAndSeekGames);

  // Settle trade requests past their 48 hours and tell their owners (every 5 minutes)
  cron.schedule('*/5 * * * *', expireTradeRequests, { timezone: 'Asia/Tbilisi' });

  // Schedule deletion of old notifications (daily at midnight)
  cron.schedule('0 0 * * *', deleteOldNotifications);

  // Schedule deletion of expired feed events (daily at midnight)
  cron.schedule('0 0 * * *', deleteOldFeedEvents);

  // Post last week's (Mondays) and last month's (the 1st) zone top 3 to the feed, at 10:00 Tbilisi
  cron.schedule('0 10 * * 1', announceWeeklyZoneLeaderboards, { timezone: 'Asia/Tbilisi' });
  cron.schedule('0 10 1 * *', announceMonthlyZoneLeaderboards, { timezone: 'Asia/Tbilisi' });

  // Remind users with a running streak who have not been active today, at 23:00 Tbilisi
  cron.schedule('0 23 * * *', sendStreakReminders, { timezone: 'Asia/Tbilisi' });

  // Recalculate zone tag ordering by usage every 30 minutes during daytime
  cron.schedule('*/30 10-22 * * *', reorderZoneTagsByUsage);

  // Graceful shutdown
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);

  async function shutdown() {
    console.log('Shutting down...');
    try {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    } catch (e) {
      console.error('Error closing http server', e);
    }
    try {
      // unsubscribe then disconnect
      await redis.pUnsubscribe('gspot:*');
    } catch (e) {
      console.warn('Error unsubscribing', e);
    }
    try {
      await redis.disconnect();
    } catch (e) {
      console.error('Error disconnecting redis', e);
    }
    try {
      await redisHealth.disconnect();
    } catch (e) {
      console.error('Error disconnecting redis health client', e);
    }
    try {
      await dbclose();
    } catch (e) {
      console.error('Error disconnecting redis publisher client', e);
    }
    try {
      await redisPublisher.disconnect();
    }
    catch (e) {
      console.error('Error closing pool', e);
    }
    process.exit(0);
  }
}

start().catch((err) => {
  console.error('Fatal error on startup', err);
  process.exit(1);
});