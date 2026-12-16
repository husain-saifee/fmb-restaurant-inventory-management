import React from 'react';
import { BrowserRouter as Router, Routes, Route, NavLink, Navigate } from 'react-router-dom';
import Home from './pages/Home';
import InventoryBudget from './pages/InventoryBudget';
import Management from './pages/Management';
import Report from './pages/Report';
import './styles/global.css';

function App() {
  return (
    <Router>
      <div className="app-shell">
        <header className="topbar">
          <div className="topbar-inner">
            <div className="brand">
              <span className="brand-mark" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
                  <path d="M9 7h6" />
                  <path d="M9 11h4" />
                </svg>
              </span>
              <span className="brand-name">Kitchen Ledger</span>
            </div>
            <nav className="nav" aria-label="Primary navigation">
              <NavLink to="/" end className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>
                Home
              </NavLink>
              <NavLink to="/inventory-budget" className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>
                Inventory &amp; Budget
              </NavLink>
              <NavLink to="/management" className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>
                Management
              </NavLink>
              <NavLink to="/report" className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>
                Report
              </NavLink>
            </nav>
          </div>
        </header>
        <main className="page-container" id="main-content">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/inventory-budget" element={<InventoryBudget />} />
            <Route path="/management" element={<Management />} />
            <Route path="/report" element={<Report />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </Router>
  );
}

export default App;
