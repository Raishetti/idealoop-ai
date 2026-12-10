import { Route, Routes } from 'react-router-dom';
import { AppLayout, NotFound, RequirePermission } from './components/shell/AppLayout';
import { AdminRoutes } from './features/admin/routes';
import { AnalyticsPage } from './features/analytics/AnalyticsPage';
import { ForgotPasswordPage, LoginPage, ResetPasswordPage } from './features/auth/LoginPage';
import { CommitteePage } from './features/committee/CommitteePage';
import { HomePage } from './features/home/HomePage';
import { ComparePage } from './features/ideas/ComparePage';
import { IdeaDetailPage } from './features/ideas/IdeaDetailPage';
import { IdeaFormPage } from './features/ideas/IdeaFormPage';
import { IdeasListPage } from './features/ideas/IdeasListPage';
import { CreateProjectPage } from './features/implementation/CreateProjectPage';
import { ProjectDetailPage } from './features/implementation/ProjectDetailPage';
import { ProjectsPage } from './features/implementation/ProjectsPage';
import { NotificationsPage } from './features/notifications/NotificationsPage';
import { ReviewQueuePage } from './features/reviews/ReviewQueuePage';

/** Route map (navigation-flow §3). Route guards only hide screens; the API enforces every permission. */
export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route element={<AppLayout />}>
        <Route index element={<HomePage />} />
        <Route path="ideas" element={<IdeasListPage />} />
        <Route path="ideas/new" element={<RequirePermission any={['ideas:create']}><IdeaFormPage /></RequirePermission>} />
        <Route path="ideas/compare" element={<ComparePage />} />
        <Route path="ideas/:id" element={<IdeaDetailPage />} />
        <Route path="ideas/:id/edit" element={<IdeaFormPage />} />
        <Route path="reviews" element={<RequirePermission any={['reviews:perform', 'reviews:assign']}><ReviewQueuePage /></RequirePermission>} />
        <Route path="committee" element={<RequirePermission any={['decisions:make']}><CommitteePage /></RequirePermission>} />
        <Route path="implementation" element={<RequirePermission any={['implementation:manage', 'implementation:assign', 'analytics:view']}><ProjectsPage /></RequirePermission>} />
        <Route path="implementation/new" element={<RequirePermission any={['implementation:assign']}><CreateProjectPage /></RequirePermission>} />
        <Route path="implementation/:id" element={<ProjectDetailPage />} />
        <Route path="analytics" element={<RequirePermission any={['analytics:view']}><AnalyticsPage /></RequirePermission>} />
        <Route path="notifications" element={<NotificationsPage />} />
        <Route path="admin/*" element={<AdminRoutes />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
