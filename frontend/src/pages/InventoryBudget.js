import React, { useEffect, useState } from 'react';
import axios from 'axios';
import { apiUrl, getApiErrorMessage } from '../utils/api';
import {
  exportCsvFile,
  formatCurrency,
  formatLocalDate,
  formatQuantity,
  getWeekStartDate,
} from '../utils/format';

function InventoryBudget() {
  const [ingredients, setIngredients] = useState([]);
  const [expenditures, setExpenditures] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [stockFilter, setStockFilter] = useState('all');
  const [selectedEntryType, setSelectedEntryType] = useState('ingredient');

  const [newIngredient, setNewIngredient] = useState({
    name: '',
    price_per_unit: '',
    available_quantity: '',
    unit: '',
    critical_threshold: '',
  });
  const [newExpenditure, setNewExpenditure] = useState({
    description: '',
    amount: '',
    date: formatLocalDate(),
    notes: '',
  });
  const [newMenuItem, setNewMenuItem] = useState({
    name: '',
    description: '',
    base_cost: '',
    ingredients: [],
  });

  const [currentBudget, setCurrentBudget] = useState(0);
  const [budgetInput, setBudgetInput] = useState('');
  const [editingExpenditure, setEditingExpenditure] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const weekStartDate = getWeekStartDate();

  useEffect(() => {
    let cancelled = false;
    async function fetchData() {
      setIsLoading(true);
      setError('');
      try {
        const [ingredientsRes, expendituresRes, budgetRes, menuRes] = await Promise.all([
          axios.get(apiUrl('/ingredients')),
          axios.get(apiUrl('/expenditures')),
          axios.get(apiUrl(`/budget/${weekStartDate}`)),
          axios.get(apiUrl('/menu_items')),
        ]);
        if (cancelled) return;
        setIngredients(ingredientsRes.data.data || []);
        setExpenditures(expendituresRes.data.data || []);
        setCurrentBudget(Number(budgetRes.data.budget_amount || 0));
        setMenuItems(menuRes.data.data || []);
      } catch (err) {
        if (!cancelled) {
          setError(getApiErrorMessage(err, 'Failed to load inventory and budget data.'));
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }
    fetchData();
    return () => {
      cancelled = true;
    };
  }, [weekStartDate]);

  const validateIngredient = (ing) => {
    if (!ing.name.trim()) return 'Ingredient name is required.';
    const price = Number(ing.price_per_unit);
    if (ing.price_per_unit === '' || !Number.isFinite(price) || price <= 0) {
      return 'Valid positive price per unit is required.';
    }
    const qty = Number(ing.available_quantity);
    if (ing.available_quantity === '' || !Number.isFinite(qty) || qty < 0) {
      return 'Valid non-negative quantity is required.';
    }
    if (!ing.unit.trim()) return 'Unit is required.';
    if (ing.critical_threshold !== '') {
      const thresh = Number(ing.critical_threshold);
      if (!Number.isFinite(thresh) || thresh < 0) {
        return 'Critical threshold must be 0 or greater.';
      }
    }
    return '';
  };

  const addIngredient = async () => {
    const errMsg = validateIngredient(newIngredient);
    if (errMsg) {
      setError(errMsg);
      return;
    }
    setIsLoading(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        name: newIngredient.name.trim(),
        price_per_unit: Number(newIngredient.price_per_unit),
        available_quantity: Number(newIngredient.available_quantity),
        unit: newIngredient.unit.trim(),
        critical_threshold:
          newIngredient.critical_threshold === '' ? 0 : Number(newIngredient.critical_threshold),
      };
      const response = await axios.post(apiUrl('/ingredients'), payload);
      const created = response.data.data || { id: response.data.id, ...payload };
      setIngredients((prev) => [...prev, created]);
      setNewIngredient({
        name: '',
        price_per_unit: '',
        available_quantity: '',
        unit: '',
        critical_threshold: '',
      });
      setNotice(`Added ingredient "${created.name}".`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to add ingredient.'));
    } finally {
      setIsLoading(false);
    }
  };

  const addExpenditure = async () => {
    const description = newExpenditure.description.trim();
    const amount = Number(newExpenditure.amount);
    if (!description) {
      setError('Expense description is required.');
      return;
    }
    if (newExpenditure.amount === '' || !Number.isFinite(amount) || amount < 0) {
      setError('Valid non-negative amount is required.');
      return;
    }
    if (!newExpenditure.date) {
      setError('Expense date is required.');
      return;
    }

    setIsLoading(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        description,
        amount,
        date: newExpenditure.date,
        notes: newExpenditure.notes.trim(),
      };
      const response = await axios.post(apiUrl('/expenditures'), payload);
      const created = response.data.data || { id: response.data.id, ...payload };
      setExpenditures((prev) => [created, ...prev]);
      setNewExpenditure({
        description: '',
        amount: '',
        date: formatLocalDate(),
        notes: '',
      });
      setNotice(`Recorded expenditure "${created.description}".`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to add expenditure.'));
    } finally {
      setIsLoading(false);
    }
  };

  const deleteExpenditure = async (id) => {
    setError('');
    setNotice('');
    try {
      await axios.delete(apiUrl(`/expenditures/${id}`));
      setExpenditures((prev) => prev.filter((exp) => exp.id !== id));
      setNotice('Expenditure deleted.');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to delete expenditure.'));
    }
  };

  const saveExpenditure = async () => {
    if (!editingExpenditure) return;
    const description = editingExpenditure.description.trim();
    const amount = Number(editingExpenditure.amount);
    if (!description || !Number.isFinite(amount) || amount < 0 || !editingExpenditure.date) {
      setError('Please enter valid expenditure details before saving.');
      return;
    }
    setError('');
    setNotice('');
    try {
      const payload = {
        description,
        amount,
        date: editingExpenditure.date,
        notes: (editingExpenditure.notes || '').trim(),
      };
      const res = await axios.put(apiUrl(`/expenditures/${editingExpenditure.id}`), payload);
      const updated = res.data.data || { ...editingExpenditure, ...payload };
      setExpenditures((prev) =>
        prev.map((exp) => (exp.id === editingExpenditure.id ? updated : exp))
      );
      setEditingExpenditure(null);
      setNotice('Expenditure updated.');
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to update expenditure.'));
    }
  };

  const setWeeklyBudget = async () => {
    const parsed = Number(budgetInput);
    if (budgetInput === '' || !Number.isFinite(parsed) || parsed < 0) {
      setError('Please enter a valid non-negative number for the weekly budget.');
      return;
    }
    setIsLoading(true);
    setError('');
    setNotice('');
    try {
      await axios.post(apiUrl('/budget'), {
        week_start_date: weekStartDate,
        budget_amount: parsed,
      });
      setCurrentBudget(parsed);
      setBudgetInput('');
      setNotice(`Weekly budget updated to ${formatCurrency(parsed)}.`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to save weekly budget.'));
    } finally {
      setIsLoading(false);
    }
  };

  const addMenuIngredientRow = () => {
    setNewMenuItem((prev) => ({
      ...prev,
      ingredients: [...prev.ingredients, { ingredient_id: '', quantity: '' }],
    }));
  };

  const updateMenuIngredientRow = (index, field, value) => {
    setNewMenuItem((prev) => ({
      ...prev,
      ingredients: prev.ingredients.map((ing, i) =>
        i === index ? { ...ing, [field]: value } : ing
      ),
    }));
  };

  const removeMenuIngredientRow = (index) => {
    setNewMenuItem((prev) => ({
      ...prev,
      ingredients: prev.ingredients.filter((_, i) => i !== index),
    }));
  };

  const addMenuItem = async () => {
    const name = newMenuItem.name.trim();
    if (!name) {
      setError('Menu item name is required.');
      return;
    }
    const baseCost = newMenuItem.base_cost === '' ? 0 : Number(newMenuItem.base_cost);
    if (!Number.isFinite(baseCost) || baseCost < 0) {
      setError('Base cost must be 0 or greater.');
      return;
    }
    const validIngredients = newMenuItem.ingredients.filter(
      (ing) => ing.ingredient_id && Number(ing.quantity) > 0
    );
    if (newMenuItem.ingredients.length !== validIngredients.length) {
      setError('Select an ingredient and positive quantity for every recipe row.');
      return;
    }

    setIsLoading(true);
    setError('');
    setNotice('');
    try {
      const res = await axios.post(apiUrl('/menu_items'), {
        name,
        description: newMenuItem.description.trim(),
        base_cost: baseCost,
      });
      const menuItemId = res.data.id;
      await Promise.all(
        validIngredients.map((ing) =>
          axios.post(apiUrl(`/menu_items/${menuItemId}/ingredients`), {
            ingredient_id: Number(ing.ingredient_id),
            quantity_per_serving: Number(ing.quantity),
          })
        )
      );
      const refreshed = await axios.get(apiUrl('/menu_items'));
      setMenuItems(refreshed.data.data || []);
      setNewMenuItem({ name: '', description: '', base_cost: '', ingredients: [] });
      setNotice(`Added menu item "${name}".`);
    } catch (err) {
      setError(getApiErrorMessage(err, 'Failed to add menu item.'));
    } finally {
      setIsLoading(false);
    }
  };

  const filteredIngredients = ingredients
    .filter((ing) => {
      if (stockFilter === 'low') {
        return Number(ing.available_quantity) <= Number(ing.critical_threshold ?? 0);
      }
      return true;
    })
    .filter((ing) => ing.name.toLowerCase().includes(searchTerm.toLowerCase()));

  return (
    <div className="page-stack">
      <div className="page-header">
        <div>
          <h1>Inventory &amp; Budget</h1>
          <p className="page-subtitle">Manage stock, recipes, expenses, and your weekly allowance.</p>
        </div>
        <div className="button-row">
          <button
            type="button"
            className="button secondary"
            onClick={() => exportCsvFile('ingredients.csv', ingredients)}
          >
            Export Ingredients
          </button>
          <button
            type="button"
            className="button secondary"
            onClick={() => exportCsvFile('expenditures.csv', expenditures)}
          >
            Export Expenditures
          </button>
        </div>
      </div>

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

      <section className="card budget-strip">
        <div>
          <h2>Weekly Budget</h2>
          <p className="muted-text">
            Week starting {weekStartDate} · Current target:{' '}
            <strong className="tabular">{formatCurrency(currentBudget)}</strong>
          </p>
        </div>
        <div className="inline-form">
          <input
            type="number"
            min="0"
            step="any"
            aria-label="Weekly budget amount"
            placeholder="Budget Amount"
            value={budgetInput}
            onChange={(e) => setBudgetInput(e.target.value)}
          />
          <button type="button" className="button" onClick={setWeeklyBudget} disabled={isLoading}>
            Set Budget
          </button>
        </div>
      </section>

      <section className="card">
        <div className="card-header">
          <h2>Add Entry</h2>
          <div className="tabs" role="tablist" aria-label="Entry type">
            <button
              type="button"
              role="tab"
              aria-selected={selectedEntryType === 'ingredient'}
              className={selectedEntryType === 'ingredient' ? 'tab active' : 'tab'}
              onClick={() => setSelectedEntryType('ingredient')}
            >
              Ingredient
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectedEntryType === 'expenditure'}
              className={selectedEntryType === 'expenditure' ? 'tab active' : 'tab'}
              onClick={() => setSelectedEntryType('expenditure')}
            >
              Expenditure
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={selectedEntryType === 'menu'}
              className={selectedEntryType === 'menu' ? 'tab active' : 'tab'}
              onClick={() => setSelectedEntryType('menu')}
            >
              Menu Item
            </button>
          </div>
        </div>

        {selectedEntryType === 'ingredient' && (
          <div className="form-grid">
            <input
              placeholder="Name"
              value={newIngredient.name}
              onChange={(e) => setNewIngredient({ ...newIngredient, name: e.target.value })}
            />
            <input
              type="number"
              min="0"
              step="any"
              placeholder="Price per Unit"
              value={newIngredient.price_per_unit}
              onChange={(e) =>
                setNewIngredient({ ...newIngredient, price_per_unit: e.target.value })
              }
            />
            <input
              type="number"
              min="0"
              step="any"
              placeholder="Quantity"
              value={newIngredient.available_quantity}
              onChange={(e) =>
                setNewIngredient({ ...newIngredient, available_quantity: e.target.value })
              }
            />
            <input
              placeholder="Unit"
              value={newIngredient.unit}
              onChange={(e) => setNewIngredient({ ...newIngredient, unit: e.target.value })}
            />
            <input
              type="number"
              min="0"
              step="any"
              placeholder="Critical Threshold"
              value={newIngredient.critical_threshold}
              onChange={(e) =>
                setNewIngredient({ ...newIngredient, critical_threshold: e.target.value })
              }
            />
            <button type="button" className="button" onClick={addIngredient} disabled={isLoading}>
              Add Ingredient
            </button>
          </div>
        )}

        {selectedEntryType === 'expenditure' && (
          <div className="form-grid">
            <input
              placeholder="Expense Name"
              value={newExpenditure.description}
              onChange={(e) =>
                setNewExpenditure({ ...newExpenditure, description: e.target.value })
              }
            />
            <input
              type="number"
              min="0"
              step="any"
              placeholder="Amount"
              value={newExpenditure.amount}
              onChange={(e) => setNewExpenditure({ ...newExpenditure, amount: e.target.value })}
            />
            <input
              type="date"
              aria-label="Expenditure date"
              value={newExpenditure.date}
              onChange={(e) => setNewExpenditure({ ...newExpenditure, date: e.target.value })}
            />
            <input
              placeholder="Notes (Optional)"
              value={newExpenditure.notes}
              onChange={(e) => setNewExpenditure({ ...newExpenditure, notes: e.target.value })}
            />
            <button type="button" className="button" onClick={addExpenditure} disabled={isLoading}>
              Add Expenditure
            </button>
          </div>
        )}

        {selectedEntryType === 'menu' && (
          <div className="form-stack">
            <div className="form-grid">
              <input
                placeholder="Menu Item Name"
                value={newMenuItem.name}
                onChange={(e) => setNewMenuItem({ ...newMenuItem, name: e.target.value })}
              />
              <input
                placeholder="Description"
                value={newMenuItem.description}
                onChange={(e) => setNewMenuItem({ ...newMenuItem, description: e.target.value })}
              />
              <input
                type="number"
                min="0"
                step="any"
                placeholder="Base Cost (₹)"
                value={newMenuItem.base_cost}
                onChange={(e) => setNewMenuItem({ ...newMenuItem, base_cost: e.target.value })}
              />
            </div>

            {newMenuItem.ingredients.length > 0 && (
              <div className="recipe-rows">
                {newMenuItem.ingredients.map((ing, index) => (
                  <div key={index} className="inline-form">
                    <select
                      aria-label={`Recipe ingredient ${index + 1}`}
                      value={ing.ingredient_id}
                      onChange={(e) =>
                        updateMenuIngredientRow(index, 'ingredient_id', e.target.value)
                      }
                    >
                      <option value="">Select Ingredient</option>
                      {ingredients.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} ({item.unit})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="Qty per serving"
                      value={ing.quantity}
                      onChange={(e) =>
                        updateMenuIngredientRow(index, 'quantity', e.target.value)
                      }
                    />
                    <button
                      type="button"
                      className="button secondary"
                      onClick={() => removeMenuIngredientRow(index)}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="button-row">
              <button type="button" className="button secondary" onClick={addMenuIngredientRow}>
                Add Recipe Ingredient
              </button>
              <button type="button" className="button" onClick={addMenuItem} disabled={isLoading}>
                Save Menu Item
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="card">
        <div className="card-header">
          <h2>Ingredients</h2>
          <div className="inline-form">
            <input
              type="text"
              placeholder="Search ingredients"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            <select
              aria-label="Filter ingredients by stock"
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value)}
            >
              <option value="all">All</option>
              <option value="low">Low Stock</option>
            </select>
          </div>
        </div>

        {filteredIngredients.length === 0 ? (
          <p className="muted-text">No matching ingredients found.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th className="num">Price/Unit</th>
                  <th className="num">Quantity</th>
                  <th>Unit</th>
                  <th className="num">Critical Threshold</th>
                </tr>
              </thead>
              <tbody>
                {filteredIngredients.map((ing) => {
                  const threshold = Number(ing.critical_threshold ?? 0);
                  const isCritical = Number(ing.available_quantity) <= threshold;
                  return (
                    <tr key={ing.id} className={isCritical ? 'critical-stock' : ''}>
                      <td>{ing.name}</td>
                      <td className="num tabular">{formatCurrency(ing.price_per_unit)}</td>
                      <td className="num tabular">{formatQuantity(ing.available_quantity)}</td>
                      <td>{ing.unit}</td>
                      <td className="num tabular">{formatQuantity(threshold)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {menuItems.length > 0 && (
        <section className="card">
          <h2>Menu Items ({menuItems.length})</h2>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Dish</th>
                  <th>Description</th>
                  <th>Recipe</th>
                </tr>
              </thead>
              <tbody>
                {menuItems.map((item) => (
                  <tr key={item.id}>
                    <td>{item.name}</td>
                    <td className="muted-text">{item.description || '—'}</td>
                    <td>
                      {item.ingredients && item.ingredients.length > 0
                        ? item.ingredients
                            .map(
                              (ing) =>
                                `${ing.name} (${formatQuantity(ing.quantity_per_serving)} ${ing.unit})`
                            )
                            .join(', ')
                        : 'No recipe linked'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="card">
        <h2>Expenditures</h2>
        {expenditures.length === 0 ? (
          <p className="muted-text">No expenditures recorded yet.</p>
        ) : (
          <div className="expenditure-list">
            {expenditures.map((exp) => (
              <div key={exp.id} className="expenditure-row">
                {editingExpenditure && editingExpenditure.id === exp.id ? (
                  <div className="form-grid full-width">
                    <input
                      aria-label="Edit description"
                      value={editingExpenditure.description}
                      onChange={(e) =>
                        setEditingExpenditure({
                          ...editingExpenditure,
                          description: e.target.value,
                        })
                      }
                    />
                    <input
                      type="number"
                      aria-label="Edit amount"
                      value={editingExpenditure.amount}
                      onChange={(e) =>
                        setEditingExpenditure({ ...editingExpenditure, amount: e.target.value })
                      }
                    />
                    <input
                      type="date"
                      aria-label="Edit date"
                      value={editingExpenditure.date}
                      onChange={(e) =>
                        setEditingExpenditure({ ...editingExpenditure, date: e.target.value })
                      }
                    />
                    <input
                      aria-label="Edit notes"
                      placeholder="Notes"
                      value={editingExpenditure.notes || ''}
                      onChange={(e) =>
                        setEditingExpenditure({ ...editingExpenditure, notes: e.target.value })
                      }
                    />
                    <div className="button-row">
                      <button type="button" className="button" onClick={saveExpenditure}>
                        Save
                      </button>
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => setEditingExpenditure(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="expenditure-meta">
                      <strong>{exp.description}</strong>
                      <span className="muted-text">
                        {exp.date}
                        {exp.notes ? ` · ${exp.notes}` : ''}
                      </span>
                    </div>
                    <div className="expenditure-actions">
                      <span className="tabular amount-pill">{formatCurrency(exp.amount)}</span>
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => setEditingExpenditure(exp)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="button danger-ghost"
                        onClick={() => deleteExpenditure(exp.id)}
                      >
                        Delete
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export default InventoryBudget;
