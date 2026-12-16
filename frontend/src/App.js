import React from 'react';
import { BrowserRouter as Router, Routes, Route, Link } from 'react-router-dom';
import Home from './pages/Home';
import InventoryBudget from './pages/InventoryBudget';
import Management from './pages/Management';
import Report from './pages/Report';
import './styles/global.css';

function App() {
  return (
    <Router>
      <div>
        <nav className="nav">
          <Link to="/">Home</Link>
          <Link to="/inventory-budget">Inventory & Budget</Link>
          <Link to="/management">Management</Link>
          <Link to="/report">Report</Link>
        </nav>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/inventory-budget" element={<InventoryBudget />} />
          <Route path="/management" element={<Management />} />
          <Route path="/report" element={<Report />} />
        </Routes>
      </div>
    </Router>
  );
}

export default App;