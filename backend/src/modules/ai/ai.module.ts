import { Module } from '@nestjs/common';
import { IdeasModule } from '../ideas/ideas.module';
import { AiActionsService } from './ai-actions.service';
import { AiController } from './ai.controller';
import { AiQueryService } from './ai-query.service';
import { ClassificationService } from './classification.service';
import { DuplicatesService } from './duplicates.service';
import { EmbeddingsService } from './embeddings.service';
import { ModelGatewayService } from './models/model-gateway.service';
import { EvaluationOrchestrator } from './orchestrator.service';
import { AiPipelineService } from './pipeline.service';
import { AiRegistryService } from './registry.service';
import { SuggestionsService } from './suggestions.service';

@Module({
  imports: [IdeasModule],
  controllers: [AiController],
  providers: [
    ModelGatewayService, AiRegistryService, EmbeddingsService, ClassificationService, EvaluationOrchestrator,
    DuplicatesService, SuggestionsService, AiPipelineService, AiQueryService, AiActionsService,
  ],
  exports: [ModelGatewayService, AiRegistryService, EvaluationOrchestrator, EmbeddingsService, AiQueryService, AiPipelineService, ClassificationService],
})
export class AiModule {}
