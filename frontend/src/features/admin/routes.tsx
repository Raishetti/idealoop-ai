import { Route, Routes } from 'react-router-dom';
import { NotFound, RequirePermission } from '@/components/shell/AppLayout';
import { AuditPage, DepartmentsPage, EvaluationSettingsPage, UsersPage } from './AdminPages';
import { AgentConfigPage, AiDashboardPage, CategoriesPage, ModelsPage, UsagePage } from './AiAdminPages';

export function AdminRoutes() {
  return (
    <Routes>
      <Route path="users" element={<RequirePermission any={['admin:users']}><UsersPage /></RequirePermission>} />
      <Route path="departments" element={<RequirePermission any={['admin:departments']}><DepartmentsPage /></RequirePermission>} />
      <Route path="evaluation" element={<RequirePermission any={['admin:config']}><EvaluationSettingsPage /></RequirePermission>} />
      <Route path="audit" element={<RequirePermission any={['audit:read']}><AuditPage /></RequirePermission>} />
      <Route path="ai" element={<RequirePermission any={['admin:ai_agents', 'ai:execution_details']}><AiDashboardPage /></RequirePermission>} />
      <Route path="ai/agents/:id" element={<RequirePermission any={['admin:ai_agents', 'ai:execution_details']}><AgentConfigPage /></RequirePermission>} />
      <Route path="ai/models" element={<RequirePermission any={['admin:ai_models']}><ModelsPage /></RequirePermission>} />
      <Route path="ai/categories" element={<RequirePermission any={['admin:ai_categories']}><CategoriesPage /></RequirePermission>} />
      <Route path="ai/usage" element={<RequirePermission any={['admin:ai_models']}><UsagePage /></RequirePermission>} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
