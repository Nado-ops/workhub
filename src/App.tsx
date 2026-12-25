import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, isTeam, useAuth } from './auth/AuthProvider'
import { setPasswordFlow } from './lib/supabase'
import { FullScreenMessage, RequireRole } from './auth/RequireRole'
import AdminLayout from './layouts/AdminLayout'
import ClientLayout from './layouts/ClientLayout'
import Login from './pages/Login'
import ResetPassword from './pages/ResetPassword'
import Overview from './pages/admin/Overview'
import Tickets from './pages/admin/Tickets'
import TicketDetail from './pages/admin/TicketDetail'
import Clients from './pages/admin/Clients'
import ClientPage from './pages/admin/ClientPage'
import ProjectPage from './pages/admin/ProjectPage'
import Team from './pages/admin/Team'
import Projects from './pages/admin/Projects'
import Finance from './pages/admin/Finance'
import Pipeline from './pages/admin/Pipeline'
import Reports from './pages/admin/Reports'
import HR from './pages/admin/HR'
import Requests from './pages/admin/Requests'
import Tools from './pages/admin/Tools'
import IvrPrompts from './pages/admin/tools/IvrPrompts'
import NetworkConfig from './pages/admin/tools/NetworkConfig'
import DesignStyles from './pages/admin/tools/DesignStyles'
import CourseDesign from './pages/admin/CourseDesign'
import LeaveRules from './pages/admin/LeaveRules'
import Grievances from './pages/admin/Grievances'
import Study from './pages/admin/Study'
import StudyLibrary from './pages/admin/StudyLibrary'
import Vendors from './pages/admin/Vendors'
import MyWork from './pages/admin/MyWork'
import Tasks from './pages/admin/Tasks'
import Knowledge from './pages/admin/Knowledge'
import Compliance from './pages/admin/Compliance'
import Announcements from './pages/admin/Announcements'
import Calendar from './pages/admin/Calendar'
import Websites from './pages/admin/Websites'
import MyWebsite from './pages/client/MyWebsite'
import ActivityLog from './pages/admin/ActivityLog'
import PrintDocument from './pages/PrintDocument'
import MonthlyReport from './pages/MonthlyReport'
import WorkReport from './pages/WorkReport'
import ProjectReport from './pages/ProjectReport'
import CoursePreviewPage from './pages/CoursePreviewPage'
import Logins from './pages/admin/Logins'
import ClientDashboard from './pages/client/ClientDashboard'
import MyTickets from './pages/client/MyTickets'
import ClientTicket from './pages/client/ClientTicket'
import ClientProjects from './pages/client/ClientProjects'
import ClientInvoices from './pages/client/ClientInvoices'
import PreviewBar from './components/PreviewBar'

/** Sends each person to the right home page for their role. */
function Home() {
  const { session, profile, loading } = useAuth()
  if (loading) return <FullScreenMessage title="Loading…" />
  if (!session) return <Navigate to="/login" replace />
  if (setPasswordFlow.pending) return <Navigate to="/reset-password" replace />
  return <Navigate to={isTeam(profile) ? '/app' : '/portal'} replace />
}

export default function App() {
  return (
    <AuthProvider>
      <PreviewBar />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/login" element={<Login />} />
          <Route path="/reset-password" element={<ResetPassword />} />

          {/* Admin & staff */}
          <Route path="/print/doc/:id" element={<RequireRole roles={['admin', 'client']}><PrintDocument /></RequireRole>} />
          <Route path="/app/report" element={<RequireRole roles={['admin', 'staff']}><MonthlyReport /></RequireRole>} />
          <Route path="/portal/report" element={<RequireRole roles={['client']}><MonthlyReport /></RequireRole>} />
          <Route path="/app/work-report" element={<RequireRole roles={['admin', 'staff']}><WorkReport /></RequireRole>} />
          <Route path="/app/project-report/:id" element={<RequireRole roles={['admin', 'staff']}><ProjectReport /></RequireRole>} />
          <Route path="/app/course-preview/:key" element={<RequireRole roles={['admin', 'staff']}><CoursePreviewPage /></RequireRole>} />
          <Route path="/portal/work-report" element={<RequireRole roles={['client']}><WorkReport /></RequireRole>} />
          <Route path="/app" element={<RequireRole roles={['admin', 'staff']}><AdminLayout /></RequireRole>}>
            <Route index element={<Overview />} />
            <Route path="my-work" element={<MyWork />} />
            <Route path="tasks" element={<Tasks />} />
            <Route path="knowledge" element={<Knowledge />} />
            <Route path="compliance" element={<Compliance />} />
            <Route path="announcements" element={<Announcements />} />
            <Route path="calendar" element={<Calendar />} />
            <Route path="websites" element={<Websites />} />
            <Route path="logins" element={<Logins />} />
            <Route path="activity" element={<RequireRole roles={['admin']}><ActivityLog /></RequireRole>} />
            <Route path="tickets" element={<Tickets />} />
            <Route path="tickets/:id" element={<TicketDetail />} />
            <Route path="clients" element={<Clients />} />
            <Route path="clients/:id" element={<ClientPage />} />
            <Route path="projects" element={<Projects />} />
            <Route path="projects/:id" element={<ProjectPage />} />
            <Route path="pipeline" element={<Pipeline />} />
            <Route path="reports" element={<Reports />} />
            <Route path="hr" element={<HR />} />
            <Route path="requests" element={<Requests />} />
            <Route path="course-design" element={<CourseDesign />} />
            <Route path="tools" element={<Tools />} />
            <Route path="tools/ivr-prompts" element={<IvrPrompts />} />
            <Route path="tools/network-config" element={<NetworkConfig />} />
            <Route path="tools/design-styles" element={<DesignStyles />} />
            <Route path="leave-rules" element={<LeaveRules />} />
            <Route path="grievances" element={<Grievances />} />
            <Route path="finance" element={<RequireRole roles={['admin', 'staff']} perm="finance"><Finance /></RequireRole>} />
            <Route path="study" element={<RequireRole roles={['admin']}><Study /></RequireRole>} />
            <Route path="study/library" element={<RequireRole roles={['admin']}><StudyLibrary /></RequireRole>} />
            <Route path="vendors" element={<RequireRole roles={['admin', 'staff']} perm="finance"><Vendors /></RequireRole>} />
            <Route path="team" element={<RequireRole roles={['admin']}><Team /></RequireRole>} />
          </Route>

          {/* Clients */}
          <Route path="/portal" element={<RequireRole roles={['client']}><ClientLayout /></RequireRole>}>
            <Route index element={<ClientDashboard />} />
            <Route path="tickets" element={<MyTickets />} />
            <Route path="tickets/:id" element={<ClientTicket />} />
            <Route path="projects" element={<ClientProjects />} />
            <Route path="invoices" element={<ClientInvoices />} />
            <Route path="website" element={<MyWebsite />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
