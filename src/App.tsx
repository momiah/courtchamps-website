import React, { useEffect } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  useLocation,
} from "react-router-dom";

import { TERMS_PATH } from "courtchamps-shared";

import { AuthProvider } from "./context/AuthContext";
import Header from "./components/Header";
import RequireRole from "./components/auth/RequireRole";

import HomePage from "./pages/home/HomePage";
import Players from "./pages/players/Players";
import PlayerProfile from "./pages/players/PlayerProfile";
import DeleteAccount from "./pages/accounts/DeleteAccount";
import JoinPage from "./pages/join/JoinPage";
import LadderPreRegistrationJoinPage from "./pages/join/LadderPreRegistrationJoinPage";
import LadderJoinPage from "./pages/join/LadderJoinPage";
import ClubJoinPage from "./pages/join/ClubJoinPage";
import VideoPage from "pages/gameVideos/VideoPage";
import Login from "./pages/Login";
import TermsPage from "./pages/legal/TermsPage";
import Courts from "./pages/admin/Courts";
import LadderList from "./pages/admin/LadderList";
import LadderEdit from "./pages/admin/LadderEdit";
import LadderPreRegistrationList from "./pages/admin/LadderPreRegistrationList";
import LadderPreRegistrationEdit from "./pages/admin/LadderPreRegistrationEdit";
import LadderPrizePayouts from "./pages/admin/LadderPrizePayouts";
import SupportTickets from "./pages/admin/SupportTickets";
import Feedback from "./pages/admin/Feedback";
import GameDisputes from "./pages/admin/GameDisputes";
import GameDisputeDetail from "./pages/admin/GameDisputeDetail";
import Reports from "./pages/admin/Reports";
import Notifications from "./pages/admin/Notifications";

export default function App() {
  return (
    <AuthProvider>
      <Router>
        <AppShell />
      </Router>
    </AuthProvider>
  );
}

function AppShell() {
  const location = useLocation();
  const isAdminRoute = location.pathname.startsWith("/admin");

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <>
      {isAdminRoute ? null : <Header />}
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/players" element={<Players />} />
        <Route path="/players/:userId" element={<PlayerProfile />} />
        <Route path="/accounts/delete-account" element={<DeleteAccount />} />
        {/* e.g. https://courtchamps.com/join/league/abc123 */}
        <Route
          path="/join/ladder-pre-registration/:preRegistrationId"
          element={<LadderPreRegistrationJoinPage />}
        />
        <Route path="/join/ladder/:ladderId" element={<LadderJoinPage />} />
        <Route path="/join/club/:clubId" element={<ClubJoinPage />} />
        <Route
          path="/join/:competitionType/:competitionId"
          element={<JoinPage />}
        />
        <Route path={TERMS_PATH} element={<TermsPage />} />
        <Route path="/videos" element={<VideoPage />} />
        <Route path="/login" element={<Login />} />
        <Route
          path="/admin"
          element={
            <RequireRole>
              <Navigate to="/admin/ladders" replace />
            </RequireRole>
          }
        />
        <Route
          path="/admin/ladders"
          element={
            <RequireRole>
              <LadderList />
            </RequireRole>
          }
        />
        <Route
          path="/admin/ladders/new"
          element={
            <RequireRole>
              <LadderEdit />
            </RequireRole>
          }
        />
        <Route
          path="/admin/ladders/:ladderId"
          element={
            <RequireRole>
              <LadderEdit />
            </RequireRole>
          }
        />
        <Route
          path="/admin/ladders/:ladderId/payouts"
          element={
            <RequireRole>
              <LadderPrizePayouts />
            </RequireRole>
          }
        />
        <Route
          path="/admin/pre-registrations"
          element={
            <RequireRole>
              <LadderPreRegistrationList />
            </RequireRole>
          }
        />
        <Route
          path="/admin/pre-registrations/new"
          element={
            <RequireRole>
              <LadderPreRegistrationEdit />
            </RequireRole>
          }
        />
        <Route
          path="/admin/pre-registrations/:preRegistrationId"
          element={
            <RequireRole>
              <LadderPreRegistrationEdit />
            </RequireRole>
          }
        />
        <Route
          path="/admin/courts"
          element={
            <RequireRole>
              <Courts />
            </RequireRole>
          }
        />
        <Route
          path="/admin/support"
          element={
            <RequireRole>
              <SupportTickets />
            </RequireRole>
          }
        />
        <Route
          path="/admin/feedback"
          element={
            <RequireRole>
              <Feedback />
            </RequireRole>
          }
        />
        <Route
          path="/admin/disputes"
          element={
            <RequireRole>
              <GameDisputes />
            </RequireRole>
          }
        />
        <Route
          path="/admin/disputes/:disputeId"
          element={
            <RequireRole>
              <GameDisputeDetail />
            </RequireRole>
          }
        />
        <Route
          path="/admin/reports"
          element={
            <RequireRole>
              <Reports />
            </RequireRole>
          }
        />
        <Route
          path="/admin/notifications"
          element={
            <RequireRole>
              <Notifications />
            </RequireRole>
          }
        />
      </Routes>
    </>
  );
}
