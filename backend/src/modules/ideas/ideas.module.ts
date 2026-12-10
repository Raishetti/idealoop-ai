import { Module } from '@nestjs/common';
import { IdeaAccessPolicy } from './access-policy.service';
import { IdeasController } from './ideas.controller';
import { IdeasService } from './ideas.service';
import { ReviewAssignmentService } from './review-assignment.service';
import { IdeaTransitionService } from './transitions.service';

@Module({
  controllers: [IdeasController],
  providers: [IdeasService, IdeaAccessPolicy, IdeaTransitionService, ReviewAssignmentService],
  exports: [IdeasService, IdeaAccessPolicy, IdeaTransitionService, ReviewAssignmentService],
})
export class IdeasModule {}
