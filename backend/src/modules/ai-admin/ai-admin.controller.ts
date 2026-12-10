import { Body, Controller, Delete, Get, HttpCode, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthUser, CurrentUser, Public, RequireAnyPermission, RequirePermissions } from '../../common/auth';
import {
  AgentListQueryDto, AgentTestDto, AgentVersionConfigDto, AuditQueryDto, CategoryAgentsDto, CreateAgentDto, CreateCategoryDto, CreateModelDto, CreateProviderDto,
  CredentialDto, CriteriaUpdateDto, ExecutionQueryDto, ModelAssignmentDto, PublishDto, RangeQueryDto, ReasonDto, SettingsUpdateDto, ThemeDto, ThemeUpdateDto,
  UpdateAgentDto, UpdateCategoryDto, UpdateModelDto, UpdateProviderDto, UsageQueryDto,
} from './ai-admin.dto';
import { AgentsAdminService } from './agents-admin.service';
import { CategoriesAdminService } from './categories-admin.service';
import { ConfigAdminService } from './config-admin.service';
import { ModelsAdminService } from './models-admin.service';

const uuid = new ParseUUIDPipe();

@ApiTags('AI administration — agents')
@ApiBearerAuth()
@Controller('admin/ai/agents')
export class AgentsAdminController {
  constructor(private readonly agents: AgentsAdminService) {}

  @Get() @RequireAnyPermission('admin:ai_agents', 'ai:execution_details')
  list(@Query() q: AgentListQueryDto) { return this.agents.list(q); }

  @Post() @RequirePermissions('admin:ai_agents')
  create(@Body() dto: CreateAgentDto, @CurrentUser() u: AuthUser) { return this.agents.create(dto, u); }

  @Get(':id') @RequireAnyPermission('admin:ai_agents', 'ai:execution_details')
  detail(@Param('id', uuid) id: string) { return this.agents.detail(id); }

  @Patch(':id') @RequirePermissions('admin:ai_agents')
  update(@Param('id', uuid) id: string, @Body() dto: UpdateAgentDto, @CurrentUser() u: AuthUser) { return this.agents.update(id, dto, u); }

  @Delete(':id') @RequirePermissions('admin:ai_agents') @HttpCode(204)
  remove(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.agents.remove(id, u); }

  @Get(':id/versions') @RequireAnyPermission('admin:ai_agents', 'ai:execution_details')
  versions(@Param('id', uuid) id: string) { return this.agents.versions(id); }

  @Post(':id/versions') @RequirePermissions('admin:ai_agents')
  createDraft(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.agents.createDraft(id, u); }

  @Get(':id/versions/:n') @RequireAnyPermission('admin:ai_agents', 'ai:execution_details')
  version(@Param('id', uuid) id: string, @Param('n', ParseIntPipe) n: number) { return this.agents.version(id, n); }

  @Patch(':id/versions/:n') @RequirePermissions('admin:ai_agents')
  editDraft(@Param('id', uuid) id: string, @Param('n', ParseIntPipe) n: number, @Body() dto: AgentVersionConfigDto, @CurrentUser() u: AuthUser) { return this.agents.editDraft(id, n, dto, u); }

  @Put(':id/versions/:n/model-assignment') @RequirePermissions('admin:ai_agents', 'admin:ai_models')
  assign(@Param('id', uuid) id: string, @Param('n', ParseIntPipe) n: number, @Body() dto: ModelAssignmentDto, @CurrentUser() u: AuthUser) { return this.agents.assignModels(id, n, dto, u); }

  @Post(':id/versions/:n/publish') @RequirePermissions('admin:ai_agents') @HttpCode(200)
  publish(@Param('id', uuid) id: string, @Param('n', ParseIntPipe) n: number, @Body() dto: PublishDto, @CurrentUser() u: AuthUser) { return this.agents.publish(id, n, dto, u); }

  @Post(':id/test') @RequirePermissions('admin:ai_agents') @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60_000 } })
  test(@Param('id', uuid) id: string, @Body() dto: AgentTestDto, @CurrentUser() u: AuthUser) { return this.agents.test(id, dto, u); }

  @Post(':id/activate') @RequirePermissions('admin:ai_agents') @HttpCode(200)
  activate(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.agents.activate(id, u); }

  @Post(':id/deactivate') @RequirePermissions('admin:ai_agents') @HttpCode(200)
  deactivate(@Param('id', uuid) id: string, @Body() dto: ReasonDto, @CurrentUser() u: AuthUser) { return this.agents.deactivate(id, dto, u); }

  @Post(':id/archive') @RequirePermissions('admin:ai_agents') @HttpCode(200)
  archive(@Param('id', uuid) id: string, @Body() dto: ReasonDto, @CurrentUser() u: AuthUser) { return this.agents.archive(id, dto, u); }

  @Get(':id/executions') @RequireAnyPermission('admin:ai_agents', 'ai:execution_details')
  executions(@Param('id', uuid) id: string, @Query() q: ExecutionQueryDto) { return this.agents.executions(id, q); }
}

@ApiTags('AI administration — providers, models and monitoring')
@ApiBearerAuth()
@Controller('admin/ai')
export class ModelsAdminController {
  constructor(private readonly models: ModelsAdminService) {}

  @Get('providers') @RequirePermissions('admin:ai_models')
  providers() { return this.models.providers(); }

  @Post('providers') @RequirePermissions('admin:ai_models')
  createProvider(@Body() dto: CreateProviderDto, @CurrentUser() u: AuthUser) { return this.models.createProvider(dto, u); }

  @Patch('providers/:id') @RequirePermissions('admin:ai_models')
  updateProvider(@Param('id', uuid) id: string, @Body() dto: UpdateProviderDto, @CurrentUser() u: AuthUser) { return this.models.updateProvider(id, dto, u); }

  @Put('providers/:id/credential') @RequirePermissions('admin:ai_models') @HttpCode(204)
  setCredential(@Param('id', uuid) id: string, @Body() dto: CredentialDto, @CurrentUser() u: AuthUser) { return this.models.setCredential(id, dto, u); }

  @Delete('providers/:id/credential') @RequirePermissions('admin:ai_models') @HttpCode(204)
  deleteCredential(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.models.deleteCredential(id, u); }

  @Post('providers/:id/health-check') @RequirePermissions('admin:ai_models') @HttpCode(200) @Throttle({ default: { limit: 6, ttl: 60_000 } })
  healthCheck(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.models.healthCheck(id, u); }

  @Get('models') @RequireAnyPermission('admin:ai_models', 'ai:execution_details')
  list(@CurrentUser() u: AuthUser) { return this.models.models(u); }

  @Post('models') @RequirePermissions('admin:ai_models')
  createModel(@Body() dto: CreateModelDto, @CurrentUser() u: AuthUser) { return this.models.createModel(dto, u); }

  @Get('models/:id') @RequirePermissions('admin:ai_models')
  model(@Param('id', uuid) id: string) { return this.models.model(id); }

  @Patch('models/:id') @RequirePermissions('admin:ai_models')
  updateModel(@Param('id', uuid) id: string, @Body() dto: UpdateModelDto, @CurrentUser() u: AuthUser) { return this.models.updateModel(id, dto, u); }

  @Put('models/:id/credential') @RequirePermissions('admin:ai_models') @HttpCode(204)
  setModelCredential(@Param('id', uuid) id: string, @Body() dto: CredentialDto, @CurrentUser() u: AuthUser) { return this.models.setModelCredential(id, dto, u); }

  @Delete('models/:id/credential') @RequirePermissions('admin:ai_models') @HttpCode(204)
  deleteModelCredential(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.models.deleteModelCredential(id, u); }

  @Get('models/:id/usage') @RequirePermissions('admin:ai_models')
  modelUsage(@Param('id', uuid) id: string, @Query() q: UsageQueryDto) { return this.models.modelUsage(id, q); }

  @Get('dashboard') @RequirePermissions('admin:ai_agents')
  dashboard(@Query() q: RangeQueryDto) { return this.models.dashboard(q); }

  @Get('usage') @RequirePermissions('admin:ai_models')
  usage(@Query() q: UsageQueryDto) { return this.models.usage(q); }

  @Get('health') @RequireAnyPermission('admin:ai_models', 'admin:config')
  health() { return this.models.health(); }
}

@ApiTags('AI administration — categories')
@ApiBearerAuth()
@Controller()
export class CategoriesAdminController {
  constructor(private readonly categories: CategoriesAdminService) {}

  @Get('categories')
  publicList() { return this.categories.publicList(); }

  @Get('admin/ai/categories') @RequirePermissions('admin:ai_categories')
  list() { return this.categories.list(); }

  @Post('admin/ai/categories') @RequirePermissions('admin:ai_categories')
  create(@Body() dto: CreateCategoryDto, @CurrentUser() u: AuthUser) { return this.categories.create(dto, u); }

  @Patch('admin/ai/categories/:id') @RequirePermissions('admin:ai_categories')
  update(@Param('id', uuid) id: string, @Body() dto: UpdateCategoryDto, @CurrentUser() u: AuthUser) { return this.categories.update(id, dto, u); }

  @Delete('admin/ai/categories/:id') @RequirePermissions('admin:ai_categories') @HttpCode(204)
  remove(@Param('id', uuid) id: string, @CurrentUser() u: AuthUser) { return this.categories.remove(id, u); }

  @Put('admin/ai/categories/:id/agents') @RequirePermissions('admin:ai_categories')
  setAgents(@Param('id', uuid) id: string, @Body() dto: CategoryAgentsDto, @CurrentUser() u: AuthUser) { return this.categories.setAgents(id, dto, u); }

  @Get('admin/ai/category-mappings') @RequireAnyPermission('admin:ai_categories', 'ai:execution_details')
  matrix() { return this.categories.matrix(); }
}

@ApiTags('Administration — configuration')
@ApiBearerAuth()
@Controller()
export class ConfigAdminController {
  constructor(private readonly config: ConfigAdminService) {}

  @Public() @Get('health')
  health() { return this.config.systemHealth(); }

  @Get('admin/evaluation-criteria') @RequireAnyPermission('admin:config', 'analytics:view')
  criteria() { return this.config.criteria(); }

  @Put('admin/evaluation-criteria') @RequirePermissions('admin:config')
  updateCriteria(@Body() dto: CriteriaUpdateDto, @CurrentUser() u: AuthUser) { return this.config.updateCriteria(dto, u); }

  @Get('admin/strategic-themes') @RequirePermissions('admin:config')
  themes() { return this.config.themes(); }

  @Post('admin/strategic-themes') @RequirePermissions('admin:config')
  createTheme(@Body() dto: ThemeDto, @CurrentUser() u: AuthUser) { return this.config.createTheme(dto, u); }

  @Patch('admin/strategic-themes/:id') @RequirePermissions('admin:config')
  updateTheme(@Param('id', uuid) id: string, @Body() dto: ThemeUpdateDto, @CurrentUser() u: AuthUser) { return this.config.updateTheme(id, dto, u); }

  @Get('admin/settings') @RequirePermissions('admin:config')
  settings() { return this.config.allSettings(); }

  @Patch('admin/settings') @RequirePermissions('admin:config')
  updateSettings(@Body() dto: SettingsUpdateDto, @CurrentUser() u: AuthUser) { return this.config.updateSettings(dto.values, u); }

  @Get('admin/audit-logs') @RequirePermissions('audit:read')
  audit(@Query() q: AuditQueryDto) { return this.config.auditLogs(q); }
}
