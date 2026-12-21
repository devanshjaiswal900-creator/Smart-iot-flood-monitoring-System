import { Route, Routes, Navigate } from 'react-router-dom';
import Layout from './components/layout/Layout.jsx';
import Dashboard from './pages/Dashboard.jsx';
import LiveSensors from './pages/LiveSensors.jsx';
import FloodSimulation from './pages/FloodSimulation.jsx';
import Analytics from './pages/Analytics.jsx';
import AlertHistory from './pages/AlertHistory.jsx';
import SystemArchitecture from './pages/SystemArchitecture.jsx';
import About from './pages/About.jsx';
import HistoricalData from './pages/HistoricalData.jsx';
import Notifications from './pages/Notifications.jsx';
import CloudSettings from './pages/CloudSettings.jsx';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="sensors" element={<LiveSensors />} />
        <Route path="simulation" element={<FloodSimulation />} />
        <Route path="analytics" element={<Analytics />} />
        <Route path="history" element={<HistoricalData />} />
        <Route path="alerts" element={<AlertHistory />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="cloud" element={<CloudSettings />} />
        <Route path="architecture" element={<SystemArchitecture />} />
        <Route path="about" element={<About />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
