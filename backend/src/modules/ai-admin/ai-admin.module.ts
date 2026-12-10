import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { AgentsAdminController, CategoriesAdminController, ConfigAdminController, ModelsAdminController } from './ai-admin.controller';
import { AgentsAdminService } from './agents-admin.service';
import { CategoriesAdminService } from './categories-admin.service';
import { ConfigAdminService } from './config-admin.service';
import { ModelsAdminService } from './models-admin.service';

/** Agent, model, category and configuration administration plus AI monitoring. */
@Module({
  imports: [AiModule],
  controllers: [AgentsAdminController, ModelsAdminController, CategoriesAdminController, ConfigAdminController],
  providers: [AgentsAdminService, ModelsAdminService, CategoriesAdminService, ConfigAdminService],
})
export class AiAdminModule {}
