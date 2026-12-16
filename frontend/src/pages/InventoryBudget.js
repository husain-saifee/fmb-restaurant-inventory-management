import React, { useEffect, useState } from 'react';
import axios from 'axios';
import Papa from 'papaparse';

function InventoryBudget() {
  const [ingredients, setIngredients] = useState([]);
  const [expenditures, setExpenditures] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [stockFilter, setStockFilter] = useState('all');
  const [selectedEntryType, setSelectedEntryType] = useState('ingredient');
  const [newExpenditure, setNewExpenditure] = useState({
    description: '',
    amount: '',
    date: new Date().toISOString().split('T')[0],
    notes: ''
  });
  const [budget, setBudget] = useState('');
  const [newIngredient, setNewIngredient] = useState({
    name: '',
    price_per_unit: '',
    available_quantity: '',
    unit: '',
    critical_threshold: ''
  });
  const [newMenuItem, setNewMenuItem] = useState({ name: '', description: '', ingredients: [] });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [editingExpenditure, setEditingExpenditure] = useState(null); // New state for editing

  const formatCurrency = (amount) => {
    if (typeof amount !== 'number') {
      console.error(`Invalid amount: ${amount}`);
      return '₹0.00';
    }
    return `₹${amount.toFixed(2)}`;
  };

  useEffect(() => {
    const source = axios.CancelToken.source();
    const fetchData = async () => {
      try {
        const [ingredientsRes, expendituresRes] = await Promise.all([
          axios.get('http://localhost:5000/ingredients', { cancelToken: source.token }),
          axios.get('http://localhost:5000/expenditures', { cancelToken: source.token })
        ]);
        setIngredients(ingredientsRes.data.data);
        setExpenditures(expendituresRes.data.data);
      } catch (err) {
        if (axios.isCancel(err)) {
          console.log('Request canceled', err.message);
        } else {
          setError('Failed to fetch data');
          console.error(err);
        }
      }
    };
    fetchData();
    return () => source.cancel('Component unmounted');
  }, []);

  const validateIngredient = (ingredient) => {
    if (!ingredient.name) return 'Name is required';
    if (!ingredient.price_per_unit || ingredient.price_per_unit <= 0) return 'Valid price is required';
    if (!ingredient.available_quantity || ingredient.available_quantity < 0) return 'Valid quantity is required';
    if (!ingredient.unit) return 'Unit is required';
    return null;
  };

  const addIngredient = async () => {
    const errMsg = validateIngredient(newIngredient);
    if (errMsg) {
      alert(errMsg);
      return;
    }
    setIsLoading(true);
    try {
      const response = await axios.post('http://localhost:5000/ingredients', newIngredient);
      setIngredients(prevIngredients => [...prevIngredients, response.data.data]);
      setNewIngredient({ name: '', price_per_unit: '', available_quantity: '', unit: '', critical_threshold: '' });
    } catch (err) {
      console.error(err);
      setError('Failed to add ingredient');
    } finally {
      setIsLoading(false);
    }
  };

  const addExpenditure = async () => {
    setIsLoading(true);
    try {
      const response = await axios.post('http://localhost:5000/expenditures', newExpenditure);
      setExpenditures([...expenditures, response.data.data]);
      setNewExpenditure({
        description: '',
        amount: '',
        date: new Date().toISOString().split('T')[0],
        notes: ''
      });
    } catch (err) {
      console.error(err);
      setError('Failed to add expenditure');
    } finally {
      setIsLoading(false);
    }
  };

  const deleteExpenditure = async (id) => {
    try {
      await axios.delete(`http://localhost:5000/expenditures/${id}`);
      setExpenditures(expenditures.filter(exp => exp.id !== id));
    } catch (err) {
      setError('Failed to delete expenditure');
      console.error(err);
    }
  };

  const startEditingExpenditure = (expenditure) => {
    setEditingExpenditure(expenditure);
  };

  const saveExpenditure = async () => {
    if (!editingExpenditure) return;
    try {
      await axios.put(`http://localhost:5000/expenditures/${editingExpenditure.id}`, editingExpenditure);
      const updatedExpenditures = expenditures.map(exp => exp.id === editingExpenditure.id ? editingExpenditure : exp);
      setExpenditures(updatedExpenditures);
      setEditingExpenditure(null);
    } catch (err) {
      setError('Failed to update expenditure');
      console.error(err);
    }
  };

  const setWeeklyBudget = () => {
    if (isNaN(budget) || budget <= 0) {
      alert('Please enter a valid positive number for the budget.');
      return;
    }
    setIsLoading(true);
    const weekStart = new Date();
    weekStart.setDate(weekStart.getDate() - weekStart.getDay() + 1);
    const weekStartDate = weekStart.toISOString().split('T')[0];
    axios.post('http://localhost:5000/budget', { week_start_date: weekStartDate, budget_amount: parseFloat(budget) })
      .then(() => setBudget(''))
      .catch(err => {
        setError('Failed to set weekly budget');
        console.error(err);
      })
      .finally(() => setIsLoading(false));
  };

  const exportIngredients = () => {
    const csv = Papa.unparse(ingredients);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ingredients.csv';
    a.click();
  };

  const exportExpenditures = () => {
    const csv = Papa.unparse(expenditures);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'expenditures.csv';
    a.click();
  };

  const addMenuItem = () => {
    axios.post('http://localhost:5000/menu_items', {
      name: newMenuItem.name,
      description: newMenuItem.description,
      base_cost: 0
    })
      .then(res => {
        const menuItemId = res.data.id;
        Promise.all(newMenuItem.ingredients.map(ing =>
          axios.post(`http://localhost:5000/menu_items/${menuItemId}/ingredients`, {
            ingredient_id: ing.ingredient_id,
            quantity_per_serving: ing.quantity
          })
        ))
          .then(() => setNewMenuItem({ name: '', description: '', ingredients: [] }));
      })
      .catch(err => console.error(err));
  };

  const addMenuIngredient = () => {
    setNewMenuItem({
      ...newMenuItem,
      ingredients: [...newMenuItem.ingredients, { ingredient_id: '', quantity: '' }]
    });
  };

  const updateMenuIngredient = (index, field, value) => {
    const updatedIngredients = newMenuItem.ingredients.map((ing, i) =>
      i === index ? { ...ing, [field]: value } : ing
    );
    setNewMenuItem({ ...newMenuItem, ingredients: updatedIngredients });
  };

  const filteredIngredients = ingredients.filter(ing => {
    if (stockFilter === 'low') return ing.available_quantity <= ing.critical_threshold;
    return true;
  }).filter(ing => ing.name.toLowerCase().includes(searchTerm.toLowerCase()));

  return (
    <div>
      {error && <div className="error-message">{error}</div>}
      {isLoading && <div className="loading">Loading...</div>}
      <nav className="nav">
        <div>
          <a href="/home">Home</a>
          <a href="/inventory-budget">Inventory & Budget</a>
          <a href="/reports">Reports</a>
        </div>
      </nav>
      <h1>Inventory & Budget</h1>
      <div className="import-export">
        <button className="button golden" onClick={exportIngredients}>Export Ingredients</button>
        <button className="button golden" onClick={exportExpenditures}>Export Expenditures</button>
      </div>
      <div className="add-entry-bar">
        <div className="tabs">
          <button className={selectedEntryType === 'ingredient' ? 'active' : ''} onClick={() => setSelectedEntryType('ingredient')}>Ingredient</button>
          <button className={selectedEntryType === 'expenditure' ? 'active' : ''} onClick={() => setSelectedEntryType('expenditure')}>Expenditure</button>
          <button className={selectedEntryType === 'menu' ? 'active' : ''} onClick={() => setSelectedEntryType('menu')}>Menu</button>
        </div>
        {selectedEntryType === 'ingredient' && (
          <div className="form">
            <input placeholder="Name" value={newIngredient.name} onChange={e => setNewIngredient({ ...newIngredient, name: e.target.value })} />
            <input type="number" placeholder="Price per Unit" value={newIngredient.price_per_unit} onChange={e => setNewIngredient({ ...newIngredient, price_per_unit: e.target.value })} />
            <input type="number" placeholder="Quantity" value={newIngredient.available_quantity} onChange={e => setNewIngredient({ ...newIngredient, available_quantity: e.target.value })} />
            <input placeholder="Unit" value={newIngredient.unit} onChange={e => setNewIngredient({ ...newIngredient, unit: e.target.value })} />
            <input type="number" placeholder="Critical Threshold" value={newIngredient.critical_threshold} onChange={e => setNewIngredient({ ...newIngredient, critical_threshold: e.target.value })} />
            <button className="button golden" onClick={addIngredient}>Add</button>
          </div>
        )}
        {selectedEntryType === 'expenditure' && (
          <div className="form">
            <input placeholder="Expense Name" value={newExpenditure.description} onChange={e => setNewExpenditure({ ...newExpenditure, description: e.target.value })} />
            <input type="number" placeholder="Amount" value={newExpenditure.amount} onChange={e => setNewExpenditure({ ...newExpenditure, amount: e.target.value })} />
            <input type="date" value={newExpenditure.date} onChange={e => setNewExpenditure({ ...newExpenditure, date: e.target.value })} />
            <textarea placeholder="Notes (Optional)" value={newExpenditure.notes} onChange={e => setNewExpenditure({ ...newExpenditure, notes: e.target.value })} />
            <button className="button golden" onClick={addExpenditure}>Add</button>
          </div>
        )}
        {selectedEntryType === 'menu' && (
          <div className="form">
            <input placeholder="Menu Item Name" value={newMenuItem.name} onChange={e => setNewMenuItem({ ...newMenuItem, name: e.target.value })} />
            <textarea placeholder="Description" value={newMenuItem.description} onChange={e => setNewMenuItem({ ...newMenuItem, description: e.target.value })} />
            <div>
              {newMenuItem.ingredients.map((ing, index) => (
                <div key={index}>
                  <select value={ing.ingredient_id} onChange={e => updateMenuIngredient(index, 'ingredient_id', e.target.value)}>
                    <option value="">Select Ingredient</option>
                    {ingredients.map(i => <option key={i.id} value={i.id}>{i.name}</option>)}
                  </select>
                  <input type="number" placeholder="Quantity" value={ing.quantity} onChange={e => updateMenuIngredient(index, 'quantity', e.target.value)} />
                </div>
              ))}
              <button className="button" onClick={addMenuIngredient}>Add Ingredient</button>
            </div>
            <button className="button golden" onClick={addMenuItem}>Add Menu Item</button>
          </div>
        )}
      </div>
      <div className="card">
        <h2>Ingredients</h2>
        <div className="search-bar">
          <input
            type="text"
            placeholder="Search ingredients"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
          />
          <select value={stockFilter} onChange={e => setStockFilter(e.target.value)}>
            <option value="all">All</option>
            <option value="low">Low Stock</option>
          </select>
        </div>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Price/Unit</th>
              <th>Quantity</th>
              <th>Unit</th>
              <th>Critical Threshold</th>
            </tr>
          </thead>
          <tbody>
            {filteredIngredients.map(ing => (
              <tr key={ing.id} className={ing.available_quantity <= ing.critical_threshold ? 'critical-stock' : ''}>
                <td>{ing.name}</td>
                <td>{formatCurrency(ing.price_per_unit)}</td>
                <td>{ing.available_quantity}</td>
                <td>{ing.unit}</td>
                <td>{ing.critical_threshold}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h2>Expenditures</h2>
        <div className="expenditure-list">
          {expenditures.map(exp => (
            <div key={exp.id} className="expenditure-card">
              {editingExpenditure && editingExpenditure.id === exp.id ? (
                <>
                  <input
                    value={editingExpenditure.description}
                    onChange={e => setEditingExpenditure({ ...editingExpenditure, description: e.target.value })}
                  />
                  <input
                    type="number"
                    value={editingExpenditure.amount}
                    onChange={e => setEditingExpenditure({ ...editingExpenditure, amount: e.target.value })}
                  />
                  <input
                    type="date"
                    value={editingExpenditure.date}
                    onChange={e => setEditingExpenditure({ ...editingExpenditure, date: e.target.value })}
                  />
                  <textarea
                    value={editingExpenditure.notes}
                    onChange={e => setEditingExpenditure({ ...editingExpenditure, notes: e.target.value })}
                  />
                  <button className="button" onClick={saveExpenditure}>Save</button>
                  <button className="button" onClick={() => setEditingExpenditure(null)}>Cancel</button>
                </>
              ) : (
                <>
                  <p><strong>{exp.description}</strong></p>
                  <p>Amount: {formatCurrency(exp.amount)}</p>
                  <p>Date: {exp.date}</p>
                  {exp.notes && <p>Notes: {exp.notes}</p>}
                  <button className="button" onClick={() => startEditingExpenditure(exp)}>Edit</button>
                  <button className="button" onClick={() => deleteExpenditure(exp.id)}>Delete</button>
                </>
              )}
            </div>
          ))}
        </div>
      </div>
      <div className="card">
        <h2>Set Weekly Budget</h2>
        <input type="number" placeholder="Budget Amount" value={budget} onChange={e => setBudget(e.target.value)} />
        <button className="button" onClick={setWeeklyBudget}>Set Budget</button>
      </div>
    </div>
  );
}

export default InventoryBudget;