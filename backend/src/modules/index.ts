import { AnalyticsModule } from './analytics/analytics.module';
import { CommentsModule } from './comments/comments.module';
import { ImplementationModule } from './implementation/implementation.module';
import { NotificationsModule } from './notifications/notifications.module';
import { ReviewsModule } from './reviews/reviews.module';
import { AiAdminModule } from './ai-admin/ai-admin.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { IdeasModule } from './ideas/ideas.module';
import { AiModule } from './ai/ai.module';
import { HealthModule } from './health/health.module';

/** Feature modules in the build order of the roadmap (§4.2). */
export const FEATURE_MODULES = [
  HealthModule, AuthModule, UsersModule, IdeasModule, AiModule, AiAdminModule, ReviewsModule, CommentsModule, ImplementationModule, NotificationsModule, AnalyticsModule,
];
