import { Module } from '@nestjs/common';
import { IdeasModule } from '../ideas/ideas.module';
import { DecisionsService } from './decisions.service';
import { ReviewsController } from './reviews.controller';
import { ReviewsService } from './reviews.service';

@Module({
  imports: [IdeasModule],
  controllers: [ReviewsController],
  providers: [ReviewsService, DecisionsService],
})
export class ReviewsModule {}
