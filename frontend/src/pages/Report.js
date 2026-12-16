import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { apiUrl, getApiErrorMessage } from '../utils/api';
import {
  addDaysLocal,
  formatCurrency,
  formatQuantity,
  getWeekStartDate,
} from '../utils/format';

function Report() {
  const [weekStart, setWeekStart] = useState(getWeekStartDate());
  const [weeklyIngredients, setWeeklyIngredients] = useState([]);
  const [weeklyExpenditures, setWeeklyExpenditures] = useState([]);
  const [summary, setSummary] = useState({
    ingredientCost: 0,
    otherExpendituresCost: 0,
    totalSpent: 0,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function loadReport() {
      setIsLoading(true);
      setError('');
      try {
        const res = await axios.get(apiUrl(`/reports/weekly/${weekStart}`));
        if (cancelled) return;
        const rows = res.data.data || [];
        const exps = res.data.expenditures || [];
        const ingredientCost =
          res.data.summary?.ingredientCost ??
          rows.reduce((sum, item) => sum + Number(item.cost || 0), 0);
        const otherExpendituresCost =
          res.data.summary?.otherExpendituresCost ??
          exps.reduce((sum, exp) => sum + Number(exp.amount || 0), 0);

        setWeeklyIngredients(rows);
        setWeeklyExpenditures(exps);
        setSummary({
          ingredientCost,
          otherExpendituresCost,
          totalSpent: res.data.summary?.totalSpent ?? ingredientCost + otherExpendituresCost,
        });
      } catch (err) {
        if (!cancelled) {
          setError(getApiErrorMessage(err, 'Failed to load weekly report.'));
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    loadReport();
    return () => {
      cancelled = true;
    };
  }, [weekStart]);

  const weekEnd = addDaysLocal(weekStart, 6);

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>Weekly Report</h1>
          <p className="page-subtitle">
            7-day breakdown from {weekStart} to {weekEnd}
          </p>
        </div>
        <div className="inline-form">
          <label htmlFor="week-start">Week starting</label>
          <input
            id="week-start"
            type="date"
            value={weekStart}
            onChange={(e) => setWeekStart(e.target.value)}
          />
        </div>
      </div>

      {error && (
        <div className="banner banner-error" role="alert">
          {error}
        </div>
      )}

      <section className="metrics-grid" aria-label="Weekly spending summary">
        <div className="metric-card">
          <span className="metric-label">Ingredient Usage Cost</span>
          <strong className="metric-value tabular">{formatCurrency(summary.ingredientCost)}</strong>
        </div>
        <div className="metric-card">
          <span className="metric-label">Other Expenditures</span>
          <strong className="metric-value tabular">
            {formatCurrency(summary.otherExpendituresCost)}
          </strong>
        </div>
        <div className="metric-card">
          <span className="metric-label">Weekly Total</span>
          <strong className="metric-value tabular text-accent">
            {formatCurrency(summary.totalSpent)}
          </strong>
        </div>
      </section>

      <section className="card">
        <h2>Ingredient Usage Breakdown</h2>
        {isLoading ? (
          <p className="muted-text">Loading report...</p>
        ) : weeklyIngredients.length === 0 ? (
          <p className="muted-text">No ingredient usage recorded during this week.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Ingredient</th>
                  <th className="num">Usage</th>
                  <th className="num">Cost</th>
                </tr>
              </thead>
              <tbody>
                {weeklyIngredients.map((item, index) => (
                  <tr key={`${item.date}-${item.ingredient_name}-${index}`}>
                    <td className="tabular">{item.date}</td>
                    <td>{item.ingredient_name}</td>
                    <td className="num tabular">
                      {formatQuantity(item.quantity_used)} {item.unit}
                    </td>
                    <td className="num tabular">{formatCurrency(item.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card">
        <h2>Other Expenditures</h2>
        {weeklyExpenditures.length === 0 ? (
          <p className="muted-text">No other expenditures recorded during this week.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Description</th>
                  <th>Notes</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {weeklyExpenditures.map((exp) => (
                  <tr key={exp.id}>
                    <td className="tabular">{exp.date}</td>
                    <td>{exp.description}</td>
                    <td className="muted-text">{exp.notes || '—'}</td>
                    <td className="num tabular">{formatCurrency(exp.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default Report;
