import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App.jsx';
import { MonitoringProvider } from './context/MonitoringContext.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <HashRouter>
      <MonitoringProvider>
        <App />
      </MonitoringProvider>
    </HashRouter>
  </React.StrictMode>,
);
