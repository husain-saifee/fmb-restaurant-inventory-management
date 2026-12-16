import React, { useCallback, useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import { apiUrl, getApiErrorMessage } from '../utils/api';
import {
  exportCsvFile,
  formatCurrency,
  formatLocalDate,
  formatQuantity,
} from '../utils/format';

function Management() {
  const [selectedDate, setSelectedDate] = useState(formatLocalDate());
  const [menuItems, setMenuItems] = useState([]);
  const [ingredients, setIngredients] = useState([]);
  const [selectedQuantities, setSelectedQuantities] = useState({});
  const [usage, setUsage] = useState([]);
  const [ingredientUsage, setIngredientUsage] = useState([]);
  const [expenditures, setExpenditures] = useState([]);
  const [finalized, setFinalized] = useState(false);

  const [entryType, setEntryType] = useState('menu');
  const [ingredientName, setIngredientName] = useState('');
  const [ingredientQuantity, setIngredientQuantity] = useState('');
  const [expenditureName, setExpenditureName] = useState('');
  const [expenditureAmount, setExpenditureAmount] = useState('');
  const [expenditureNotes, setExpenditureNotes] = useState('');

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadDayData = useCallback(async (date) => {
    setIsLoading(true);
    setError('');
    try {
      const [menuRes, ingRes, usageRes, directRes, expRes, finRes] = await Promise.all([
        axios.get(apiUrl('/menu_items')),
        axios.get(apiUrl('/ingredients')),
        axios.get(apiUrl(`/daily_usage/${date}`)),
        axios.get(apiUrl(`/daily_ingredient_usage/${date}`)),
        axios.get(apiUrl(`/reports/daily_expenditures/${date}`)),
        axios.get(apiUrl(`/finalize_day/${date}`)),
      ]);
      setMenuItems(menuRes.data.data || []);
      setIngredients(ingRes.data.data || []);
      setUsage(usageRes.data.data || []);
      setIngredientUsage(directRes.data.data || []);
      setExpenditures(expRes.data.data || []);
      setFinalized(Boolean(finRes.data.finalized));
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to load daily management data.'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDayData(selectedDate);
  }, [selectedDate, loadDayData]);

  const toggleSelection = (id) => {
    setSelectedQuantities((prev) => {
      const next = { ...prev };
      if (next[id] !== undefined) {
        delete next[id];
      } else {
        next[id] = 1;
      }
      return next;
    });
  };

  const setItemQuantity = (id, rawVal) => {
    setSelectedQuantities((prev) => ({ ...prev, [id]: rawVal }));
  };

  const recordUsage = async () => {
    const selectedEntries = Object.entries(selectedQuantities);
    if (selectedEntries.length === 0) {
      setError('Select at least one menu item to record.');
      return;
    }

    for (const [, qty] of selectedEntries) {
      if (!Number.isFinite(Number(qty)) || Number(qty) <= 0) {
        setError('Each selected menu item must have a quantity greater than 0.');
        return;
      }
    }

    setIsLoading(true);
    setError('');
    setNotice('');
    try {
      for (const [id, qty] of selectedEntries) {
        await axios.post(apiUrl('/daily_usage'), {
          date: selectedDate,
          menu_item_id: Number(id),
          quantity_used: Number(qty),
        });
      }
      setSelectedQuantities({});
      await loadDayData(selectedDate);
      setNotice('Recorded menu item usage and updated stock.');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to record menu usage.'));
    } finally {
      setIsLoading(false);
    }
  };

  const addDirectIngredient = async () => {
    const name = ingredientName.trim();
    const qty = Number(ingredientQuantity);
    if (!name) {
      setError('Choose an ingredient.');
      return;
    }
    if (ingredientQuantity === '' || !Number.isFinite(qty) || qty <= 0) {
      setError('Enter a positive quantity.');
      return;
    }

    setIsLoading(true);
    setError('');
    setNotice('');
    try {
      await axios.post(apiUrl('/daily_ingredient_usage'), {
        date: selectedDate,
        name,
        quantity_used: qty,
      });
      setIngredientName('');
      setIngredientQuantity('');
      await loadDayData(selectedDate);
      setNotice(`Logged ${qty} of ${name}.`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to log ingredient usage.'));
    } finally {
      setIsLoading(false);
    }
  };

  const addOtherExpenditure = async () => {
    const description = expenditureName.trim();
    const amount = Number(expenditureAmount);
    if (!description) {
      setError('Expenditure description is required.');
      return;
    }
    if (expenditureAmount === '' || !Number.isFinite(amount) || amount < 0) {
      setError('Enter a valid non-negative expenditure amount.');
      return;
    }

    setIsLoading(true);
    setError('');
    setNotice('');
    try {
      const res = await axios.post(apiUrl('/expenditures'), {
        date: selectedDate,
        description,
        amount,
        notes: expenditureNotes.trim(),
      });
      const created = res.data.data || {
        id: res.data.id,
        date: selectedDate,
        description,
        amount,
        notes: expenditureNotes.trim(),
      };
      setExpenditures((prev) => [created, ...prev]);
      setExpenditureName('');
      setExpenditureAmount('');
      setExpenditureNotes('');
      setNotice(`Added expenditure "${description}".`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to add expenditure.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleFinalize = async () => {
    if (!window.confirm(`Finalize ${selectedDate}? Entries for this date will be locked.`)) {
      return;
    }
    setError('');
    setNotice('');
    try {
      await axios.post(apiUrl('/finalize_day'), { date: selectedDate });
      setFinalized(true);
      setNotice(`Finalized entries for ${selectedDate}.`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to finalize day.'));
    }
  };

  const handleReopenDay = async () => {
    setError('');
    setNotice('');
    try {
      await axios.delete(apiUrl(`/finalize_day/${selectedDate}`));
      setFinalized(false);
      setNotice(`Reopened ${selectedDate} for editing.`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to reopen day.'));
    }
  };

  const aggregatedIngredients = useMemo(() => {
    const menuById = new Map(menuItems.map((item) => [item.id, item]));
    const ingredientMap = {};

    usage.forEach((entry) => {
      const menu = menuById.get(entry.menu_item_id);
      if (!menu || !Array.isArray(menu.ingredients)) return;
      menu.ingredients.forEach((ing) => {
        const id = ing.ingredient_id ?? ing.id;
        const usedQty = Number(entry.quantity_used) * Number(ing.quantity_per_serving || 0);
        if (!ingredientMap[id]) {
          ingredientMap[id] = {
            id,
            name: ing.name,
            unit: ing.unit,
            price_per_unit: Number(ing.price_per_unit || 0),
            quantity: 0,
          };
        }
        ingredientMap[id].quantity += usedQty;
      });
    });

    ingredientUsage.forEach((entry) => {
      const id = entry.ingredient_id;
      const usedQty = Number(entry.quantity_used || 0);
      if (!ingredientMap[id]) {
        ingredientMap[id] = {
          id,
          name: entry.name,
          unit: entry.unit,
          price_per_unit: Number(entry.price_per_unit || 0),
          quantity: 0,
        };
      }
      ingredientMap[id].quantity += usedQty;
    });

    return Object.values(ingredientMap);
  }, [menuItems, usage, ingredientUsage]);

  const ingredientTotal = aggregatedIngredients.reduce(
    (sum, item) => sum + Number(item.quantity) * Number(item.price_per_unit),
    0
  );
  const expenditureTotal = expenditures.reduce((sum, exp) => sum + Number(exp.amount || 0), 0);
  const grandTotal = ingredientTotal + expenditureTotal;

  const exportDayEntries = () => {
    const rows = [
      ...usage.map((u) => ({
        section: 'menu_usage',
        date: selectedDate,
        item: u.menu_item_name,
        quantity: u.quantity_used,
        unit: 'servings',
        unit_price: '',
        total_cost: '',
        notes: '',
      })),
      ...aggregatedIngredients.map((ing) => ({
        section: 'ingredient_usage',
        date: selectedDate,
        item: ing.name,
        quantity: Number(ing.quantity.toFixed(3)),
        unit: ing.unit,
        unit_price: ing.price_per_unit,
        total_cost: Number((ing.quantity * ing.price_per_unit).toFixed(2)),
        notes: '',
      })),
      ...expenditures.map((exp) => ({
        section: 'expenditure',
        date: exp.date,
        item: exp.description,
        quantity: 1,
        unit: 'entry',
        unit_price: exp.amount,
        total_cost: exp.amount,
        notes: exp.notes || '',
      })),
    ];

    try {
      exportCsvFile(`entries_${selectedDate}.csv`, rows);
    } catch (err) {
      setError('Error exporting day entries.');
    }
  };

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>Daily Management</h1>
          <p className="page-subtitle">Log servings, direct ingredient usage, and daily expenses.</p>
        </div>
        <div className="inline-form">
          <label htmlFor="date">Date</label>
          <input
            type="date"
            id="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
          />
          <span className={`badge ${finalized ? 'badge-warn' : 'badge-ok'}`}>
            {finalized ? 'Finalized' : 'Open'}
          </span>
        </div>
      </div>

      {finalized && (
        <div className="banner banner-warn" role="status">
          This day is finalized and locked. Reopen it below to record or modify entries.
        </div>
      )}
      {error && (
        <div className="banner banner-error" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="banner banner-success" role="status">
          {notice}
        </div>
      )}

      <section className="card">
        <div className="card-header">
          <h2>Log Daily Activity</h2>
          <div className="tabs" role="tablist" aria-label="Daily entry type">
            <button
              type="button"
              role="tab"
              aria-selected={entryType === 'menu'}
              className={entryType === 'menu' ? 'tab active' : 'tab'}
              onClick={() => setEntryType('menu')}
            >
              Menu Usage
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={entryType === 'ingredient'}
              className={entryType === 'ingredient' ? 'tab active' : 'tab'}
              onClick={() => setEntryType('ingredient')}
            >
              Ingredient Usage
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={entryType === 'expenditure'}
              className={entryType === 'expenditure' ? 'tab active' : 'tab'}
              onClick={() => setEntryType('expenditure')}
            >
              Other Expenditure
            </button>
          </div>
        </div>

        {entryType === 'menu' && (
          <div className="form-stack">
            {menuItems.length === 0 ? (
              <p className="muted-text">
                No menu items available. Add menu items in Inventory &amp; Budget first.
              </p>
            ) : (
              <>
                <div className="menu-checklist">
                  {menuItems.map((item) => {
                    const checked = selectedQuantities[item.id] !== undefined;
                    return (
                      <div key={item.id} className="menu-check-row">
                        <label className="checkbox-label">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={finalized}
                            onChange={() => toggleSelection(item.id)}
                          />
                          <span>{item.name}</span>
                        </label>
                        {checked && (
                          <input
                            type="number"
                            min="1"
                            step="1"
                            className="qty-input"
                            aria-label={`${item.name} quantity`}
                            disabled={finalized}
                            value={selectedQuantities[item.id]}
                            onChange={(e) => setItemQuantity(item.id, e.target.value)}
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
                <div>
                  <button
                    type="button"
                    className="button"
                    disabled={finalized || isLoading}
                    onClick={recordUsage}
                  >
                    Record Usage
                  </button>
                </div>
              </>
            )}
          </div>
        )}

        {entryType === 'ingredient' && (
          <div className="form-grid">
            <select
              aria-label="Ingredient"
              disabled={finalized}
              value={ingredientName}
              onChange={(e) => setIngredientName(e.target.value)}
            >
              <option value="">Select Ingredient</option>
              {ingredients.map((ing) => (
                <option key={ing.id} value={ing.name}>
                  {ing.name} ({formatQuantity(ing.available_quantity)} {ing.unit} available)
                </option>
              ))}
            </select>
            <input
              type="number"
              min="0"
              step="any"
              placeholder="Quantity Used"
              disabled={finalized}
              value={ingredientQuantity}
              onChange={(e) => setIngredientQuantity(e.target.value)}
            />
            <button
              type="button"
              className="button"
              disabled={finalized || isLoading}
              onClick={addDirectIngredient}
            >
              Add Ingredient Usage
            </button>
          </div>
        )}

        {entryType === 'expenditure' && (
          <div className="form-grid">
            <input
              placeholder="Expenditure Description"
              disabled={finalized}
              value={expenditureName}
              onChange={(e) => setExpenditureName(e.target.value)}
            />
            <input
              type="number"
              min="0"
              step="any"
              placeholder="Amount"
              disabled={finalized}
              value={expenditureAmount}
              onChange={(e) => setExpenditureAmount(e.target.value)}
            />
            <input
              placeholder="Notes (Optional)"
              disabled={finalized}
              value={expenditureNotes}
              onChange={(e) => setExpenditureNotes(e.target.value)}
            />
            <button
              type="button"
              className="button"
              disabled={finalized || isLoading}
              onClick={addOtherExpenditure}
            >
              Add Expenditure
            </button>
          </div>
        )}
      </section>

      <div className="two-col">
        <section className="card">
          <h2>Recorded Menu Usage</h2>
          {usage.length === 0 ? (
            <p className="muted-text">No menu items logged for {selectedDate}.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Menu Item</th>
                    <th className="num">Servings</th>
                  </tr>
                </thead>
                <tbody>
                  {usage.map((u) => (
                    <tr key={u.id}>
                      <td>{u.menu_item_name}</td>
                      <td className="num tabular">{formatQuantity(u.quantity_used)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="card">
          <h2>Daily Expenditures</h2>
          {expenditures.length === 0 ? (
            <p className="muted-text">No other expenditures for {selectedDate}.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Description</th>
                    <th className="num">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {expenditures.map((exp) => (
                    <tr key={exp.id}>
                      <td>{exp.description}</td>
                      <td className="num tabular">{formatCurrency(exp.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      <section className="card">
        <h2>Aggregated Ingredient Usage</h2>
        {aggregatedIngredients.length === 0 ? (
          <p className="muted-text">No ingredient consumption recorded for {selectedDate}.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th className="num">Quantity</th>
                  <th>Unit</th>
                  <th className="num">Unit Price</th>
                  <th className="num">Total Cost</th>
                </tr>
              </thead>
              <tbody>
                {aggregatedIngredients.map((ing) => (
                  <tr key={ing.id}>
                    <td>{ing.name}</td>
                    <td className="num tabular">{formatQuantity(ing.quantity)}</td>
                    <td>{ing.unit}</td>
                    <td className="num tabular">{formatCurrency(ing.price_per_unit)}</td>
                    <td className="num tabular">
                      {formatCurrency(ing.quantity * ing.price_per_unit)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="card summary-footer">
        <div className="summary-stats">
          <div>
            <span className="muted-text">Ingredient Cost</span>
            <strong className="tabular">{formatCurrency(ingredientTotal)}</strong>
          </div>
          <div>
            <span className="muted-text">Other Expenditures</span>
            <strong className="tabular">{formatCurrency(expenditureTotal)}</strong>
          </div>
          <div>
            <span className="muted-text">Grand Total</span>
            <strong className="tabular text-accent">{formatCurrency(grandTotal)}</strong>
          </div>
        </div>

        <div className="button-row">
          <button type="button" className="button secondary" onClick={exportDayEntries}>
            Export Day Entries
          </button>
          {!finalized ? (
            <button type="button" className="button" onClick={handleFinalize}>
              Finalize Day
            </button>
          ) : (
            <button type="button" className="button secondary" onClick={handleReopenDay}>
              Edit Finalized Day
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

export default Management;
