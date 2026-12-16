import React, { useEffect, useState } from 'react';
import axios from 'axios';

function Report() {
  const [weekStart, setWeekStart] = useState(new Date().toISOString().split('T')[0]);
  const [weeklyReport, setWeeklyReport] = useState([]);

  useEffect(() => {
    axios.get(`http://localhost:5000/reports/weekly/${weekStart}`)
      .then(res => setWeeklyReport(res.data.data))
      .catch(err => console.error(err));
  }, [weekStart]);

  const formatCurrency = (amount) => `₹${amount.toFixed(2)}`;

  return (
    <div>
      <h1>Reports</h1>
      <div className="card">
        <h2>Weekly Report</h2>
        <input type="date" value={weekStart} onChange={e => setWeekStart(e.target.value)} />
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Ingredient</th>
              <th>Usage</th>
              <th>Cost</th>
            </tr>
          </thead>
          <tbody>
            {weeklyReport.map((item, index) => (
              <tr key={index}>
                <td>{item.date}</td>
                <td>{item.ingredient_name}</td>
                <td>{item.quantity_used} {item.unit}</td>
                <td>{formatCurrency(item.cost)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default Report;