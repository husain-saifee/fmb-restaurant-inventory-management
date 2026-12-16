import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { apiUrl, getApiErrorMessage } from '../utils/api';
import { addDaysLocal, formatCurrency, formatQuantity, getWeekStartDate } from '../utils/format';

function Home() {
  const [ingredients, setIngredients] = useState([]);
  const [budget, setBudget] = useState(0);
  const [expenditure, setExpenditure] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const weekStartDate = getWeekStartDate();
  const weekEndDate = addDaysLocal(weekStartDate, 6);

  useEffect(() => {
    let cancelled = false;
    async function loadDashboard() {
      setIsLoading(true);
      setError('');
      try {
        const [ingredientsRes, budgetRes, weeklyRes] = await Promise.all([
          axios.get(apiUrl('/ingredients')),
          axios.get(apiUrl(`/budget/${weekStartDate}`)),
          axios.get(apiUrl(`/reports/weekly/${weekStartDate}`)),
        ]);

        if (cancelled) return;
        setIngredients(ingredientsRes.data.data || []);
        setBudget(Number(budgetRes.data.budget_amount || 0));

        const summarySpent = weeklyRes.data.summary?.totalSpent;
        const fallbackSpent = (weeklyRes.data.data || []).reduce(
          (sum, item) => sum + Number(item.cost || 0),
          0
        );
        setExpenditure(Number(summarySpent ?? fallbackSpent));
      } catch (err) {
        if (!cancelled) {
          setError(getApiErrorMessage(err, 'Unable to load dashboard data.'));
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    loadDashboard();
    return () => {
      cancelled = true;
    };
  }, [weekStartDate]);

  const remaining = budget - expenditure;
  const utilization = budget > 0 ? Math.min(100, Math.max(0, (expenditure / budget) * 100)) : 0;
  const lowStockCount = ingredients.filter(
    (ing) => Number(ing.available_quantity) <= Number(ing.critical_threshold ?? 0)
  ).length;

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>Dashboard</h1>
          <p className="page-subtitle">
            Week of {weekStartDate} to {weekEndDate}
          </p>
        </div>
        <Link className="button secondary" to="/management">
          Open Daily Log
        </Link>
      </div>

      {error && (
        <div className="banner banner-error" role="alert">
          {error}
        </div>
      )}

      <section className="metrics-grid" aria-label="Weekly budget overview">
        <div className="metric-card">
          <span className="metric-label">Weekly Budget</span>
          <strong className="metric-value tabular">{formatCurrency(budget)}</strong>
        </div>
        <div className="metric-card">
          <span className="metric-label">Spent This Week</span>
          <strong className="metric-value tabular">{formatCurrency(expenditure)}</strong>
        </div>
        <div className="metric-card">
          <span className="metric-label">Remaining</span>
          <strong className={`metric-value tabular ${remaining < 0 ? 'text-danger' : 'text-accent'}`}>
            {formatCurrency(remaining)}
          </strong>
        </div>
      </section>

      {budget > 0 && (
        <div className="card compact-card">
          <div className="progress-header">
            <span className="muted-text">Budget utilization</span>
            <span className="tabular">{utilization.toFixed(0)}%</span>
          </div>
          <div className="progress-track" aria-hidden="true">
            <div
              className={`progress-fill ${remaining < 0 ? 'over-budget' : ''}`}
              style={{ width: `${utilization}%` }}
            />
          </div>
        </div>
      )}

      <section className="card">
        <div className="card-header">
          <div>
            <h2>Remaining Ingredient Stock</h2>
            <p className="muted-text">
              {ingredients.length} tracked items
              {lowStockCount > 0 ? ` · ${lowStockCount} at or below threshold` : ''}
            </p>
          </div>
          <Link className="text-link" to="/inventory-budget">
            Manage Inventory
          </Link>
        </div>

        {isLoading ? (
          <p className="muted-text">Loading inventory...</p>
        ) : ingredients.length === 0 ? (
          <div className="empty-state">
            <p>No ingredients added yet.</p>
            <Link className="button" to="/inventory-budget">
              Add First Ingredient
            </Link>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th className="num">Quantity</th>
                  <th>Unit</th>
                  <th className="num">Threshold</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {ingredients.map((ing) => {
                  const threshold = Number(ing.critical_threshold ?? 0);
                  const isLow = Number(ing.available_quantity) <= threshold;
                  return (
                    <tr
                      key={ing.id}
                      className={isLow ? 'low-stock' : 'sufficient-stock'}
                    >
                      <td>{ing.name}</td>
                      <td className="num tabular">{formatQuantity(ing.available_quantity)}</td>
                      <td>{ing.unit}</td>
                      <td className="num tabular">{formatQuantity(threshold)}</td>
                      <td>
                        <span className={`badge ${isLow ? 'badge-danger' : 'badge-ok'}`}>
                          {isLow ? 'Low stock' : 'Healthy'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default Home;
