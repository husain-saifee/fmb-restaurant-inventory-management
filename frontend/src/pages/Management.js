import React, { useEffect, useState, useCallback } from 'react';
import axios from 'axios';
import Papa from 'papaparse';

function Management() {
  // Existing state declarations
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [menuItems, setMenuItems] = useState([]);
  const [selectedItems, setSelectedItems] = useState([]);
  const [usage, setUsage] = useState([]);
  const [entryType, setEntryType] = useState('menu');
  const [menuItemName, setMenuItemName] = useState('');
  const [ingredientName, setIngredientName] = useState('');
  const [ingredientQuantity, setIngredientQuantity] = useState(0);
  const [expenditureName, setExpenditureName] = useState('');
  const [expenditureAmount, setExpenditureAmount] = useState(0);
  const [error, setError] = useState('');

  const [expenditures, setExpenditures] = useState([]);
  const [finalized, setFinalized] = useState(false);

  // Fetching data
  useEffect(() => {
    axios.get('http://localhost:5000/menu_items')
      .then(res => setMenuItems(res.data.data))
      .catch(err => console.error(err));
    axios.get(`http://localhost:5000/daily_usage/${selectedDate}`)
      .then(res => setUsage(res.data.data))
      .catch(err => console.error(err));
  }, [selectedDate]);

  // NEW: Fetch daily expenditures for the selected day
  useEffect(() => {
    axios.get(`http://localhost:5000/reports/daily_expenditures/${selectedDate}`)
      .then(res => setExpenditures(res.data.data))
      .catch(err => console.error(err));
  }, [selectedDate]);

  const toggleSelection = (id) => {
    setSelectedItems(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const recordUsage = () => {
    Promise.all(selectedItems.map(id =>
      axios.post('http://localhost:5000/daily_usage', { date: selectedDate, menu_item_id: id, quantity_used: 1 })
    ))
      .then(() => axios.get(`http://localhost:5000/daily_usage/${selectedDate}`))
      .then(res => setUsage(res.data.data))
      .catch(err => console.error(err));
  };

  const handleAddMenuItem = async () => {
    try {
      const res = await axios.get(`http://localhost:5000/menu_items?name=${menuItemName}`);
      if (res.data.data.length === 0) {
        setError('Menu item not found. Add it in the Inventory & Budget page.');
        return;
      }
      // Add menu item logic here
      setError('');
    } catch (err) {
      setError('Error fetching menu item.');
    }
  };

  // Add Menu Item function:
  // eslint-disable-next-line no-unused-vars
  const addMenuItem = async (name) => {
    try {
      const res = await axios.get(`http://localhost:5000/menu_items/check/${name}`);
      if (res.data.exists) {
        // Fetch details for the menu item if needed and update state accordingly
        await axios.post('http://localhost:5000/daily_usage', {
          menu_item_id: res.data.id,
          date: selectedDate,
          quantity_used: 1
        });
        if (res.data.error) {
          alert(res.data.error);
        } else {
          // Update state as needed (e.g. refresh ingredient usage)
        }
      }
    } catch (err) {
      setError('Error adding ingredient usage.');
    }
  };

  // Add Other Expenditure function:
  const addOtherExpenditure = async (name, amount) => {
    try {
      const res = await axios.post('http://localhost:5000/daily_expenditures', {
        date: selectedDate,
        description: name,
        amount
      });
      if (res.data.error) {
        alert(res.data.error);
      } else {
        // Update state as needed (e.g. refresh expenditures)
      }
    } catch (err) {
      setError('Error adding expenditure.');
    }
  };
  
  const addIngredient = async (name, quantity) => {
    try {
      const res = await axios.post('http://localhost:5000/daily_ingredient_usage', {
        date: selectedDate,
        ingredient_name: name,
        quantity_used: quantity
      });
      if (res.data.error) {
        alert(res.data.error);
      } else {
        axios.get(`http://localhost:5000/daily_ingredient_usage/${selectedDate}`)
          .then(response => setIngredientUsage(response.data.data))
          .catch(err => console.error(err));
      }
    } catch (err) {
      setError('Error adding ingredient usage.');
    }
  };
  
  // Derive selected menu items from menuItems and selectedItems
  const selectedMenuItems = menuItems.filter(item => selectedItems.includes(item.id));

  // Aggregation state and effect for ingredients from selected menu items
  const [aggregatedIngredients, setAggregatedIngredients] = useState([]);
  const [ingredientUsage, setIngredientUsage] = useState([]); // NEW state

  // Fetch daily individual ingredient usage from backend
  useEffect(() => {
    axios.get(`http://localhost:5000/daily_ingredient_usage/${selectedDate}`)
      .then(res => setIngredientUsage(res.data.data))
      .catch(err => console.error(err));
  }, [selectedDate]);

  // Helper function to aggregate ingredients
  const aggregateIngredients = useCallback(() => {
    const ingredientMap = {};
    // Combine ingredients from selected menu items
    selectedMenuItems.forEach(menuItem => {
      // Assuming menuItem.ingredients is an array of ingredient objects
      menuItem.ingredients.forEach(ing => {
        if (ingredientMap[ing.id]) {
          ingredientMap[ing.id].quantity += ing.quantity;
        } else {
          ingredientMap[ing.id] = { ...ing };
        }
      });
    });
    // Combine with individual usage entries
    ingredientUsage.forEach(usageEntry => {
      const id = usageEntry.ingredient_id;
      const quantity = usageEntry.quantity_used;
      if (ingredientMap[id]) {
        ingredientMap[id].quantity += quantity;
      } else {
        ingredientMap[id] = {
          id,
          name: usageEntry.name,
          unit: usageEntry.unit,
          // For cost calculation, assume price_per_unit is available
          price_per_unit: usageEntry.price_per_unit,
          quantity: quantity
        };
      }
    });
    // Calculate cost for each ingredient: quantity * unit price
    return Object.values(ingredientMap);
  }, [selectedMenuItems, ingredientUsage]);

  // useEffect to update aggregated ingredients when selectedMenuItems or ingredientUsage change:
  useEffect(() => {
    setAggregatedIngredients(aggregateIngredients());
  }, [aggregateIngredients]);

  // NEW: Calculate totals
  const ingredientTotal = aggregatedIngredients.reduce(
    (sum, item) => sum + item.quantity * item.price_per_unit, 0
  );
  const expenditureTotal = expenditures.reduce(
    (sum, exp) => sum + exp.amount, 0
  );
  const grandTotal = ingredientTotal + expenditureTotal;

  // Helper to format currency
  const formatCurrency = (amount) => `₹${amount.toFixed(2)}`;

  // Finalize day handler
  const handleFinalize = () => {
    if (window.confirm('Are you sure you want to finalize the day? This will lock the entries.')) {
      setFinalized(true);
      // Save finalized state logic here
    }
  };

  // Calculate totals
  const totalIngredients = aggregatedIngredients.reduce(
    (sum, item) => sum + item.quantity * item.price_per_unit, 0
  );
  const totalExpenditures = expenditures.reduce(
    (sum, exp) => sum + exp.amount, 0
  );
  // eslint-disable-next-line no-unused-vars
  const totalAmount = totalIngredients + totalExpenditures;

  const exportDayEntries = () => {
    const data = {
      usage,
      expenditures,
      aggregatedIngredients
    };
    
    let csv;
    try {
      csv = Papa.unparse(data);
	} catch (error) {
		console.error('Error parsing CSV:', error);
		setError('Error exporting day entries.');
		return;
	}
	const blob = new Blob([csv], { type: 'text/csv' });
	const url = URL.createObjectURL(blob);
	const a = document.createElement('a');
	a.href = url;
	a.download = `entries_${selectedDate}.csv`;
	a.click();
};

  return (
    <div>
      <h1>Menu & Ingredients</h1>
      <div className="date-picker">
        <label htmlFor="date">Select Date: </label>
        <input 
          type="date" 
          id="date" 
          value={selectedDate} 
          onChange={e => setSelectedDate(e.target.value)} 
        />
      </div>

      {/* Entry Options Section */}
      <div className="entry-options">
        <div className="tabs">
          <button className={entryType === 'menu' ? 'active' : ''} onClick={() => setEntryType('menu')}>
            Add Menu Item
          </button>
          <button className={entryType === 'ingredient' ? 'active' : ''} onClick={() => setEntryType('ingredient')}>
            Add Ingredient
          </button>
          <button className={entryType === 'expenditure' ? 'active' : ''} onClick={() => setEntryType('expenditure')}>
            Add Other Expenditure
          </button>
        </div>
        {entryType === 'menu' && (
          <div className="form">
            <input 
              placeholder="Menu Item Name" 
              value={menuItemName} 
              onChange={e => setMenuItemName(e.target.value)} 
            />
            <button className="button golden" onClick={handleAddMenuItem}>Add</button>
          </div>
        )}
        {entryType === 'ingredient' && (
          <div className="form">
            <input 
              placeholder="Ingredient Name" 
              value={ingredientName} 
              onChange={e => setIngredientName(e.target.value)} 
            />
            <input 
              type="number" 
              placeholder="Quantity" 
              value={ingredientQuantity} 
              onChange={e => setIngredientQuantity(Number(e.target.value))} 
            />
            <button className="button golden" onClick={() => addIngredient(ingredientName, ingredientQuantity)}>
              Add Ingredient Usage
            </button>
          </div>
        )}
        {entryType === 'expenditure' && (
          <div className="form">
            <input 
              placeholder="Expenditure Description" 
              value={expenditureName} 
              onChange={e => setExpenditureName(e.target.value)} 
            />
            <input 
              type="number" 
              placeholder="Amount" 
              value={expenditureAmount} 
              onChange={e => setExpenditureAmount(Number(e.target.value))} 
            />
            <button className="button golden" onClick={() => addOtherExpenditure(expenditureName, expenditureAmount)}>
              Add Expenditure
            </button>
          </div>
        )}
        {error && <p className="error">{error}</p>}
      </div>

      <div className="card">
        <h2>Select Menu Items</h2>
        {menuItems.map(item => (
          <div key={item.id}>
            <input 
              type="checkbox" 
              checked={selectedItems.includes(item.id)} 
              onChange={() => toggleSelection(item.id)} 
            />
            {item.name}
          </div>
        ))}
        <button className="button" onClick={recordUsage}>Record Usage</button>
      </div>
      <div className="card">
        <h2>Daily Usage</h2>
        <table>
          <thead>
            <tr>
              <th>Menu Item</th>
              <th>Quantity Used</th>
            </tr>
          </thead>
          <tbody>
            {usage.map(u => (
              <tr key={u.id}>
                <td>{u.menu_item_name}</td>
                <td>{u.quantity_used}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Aggregated Ingredient List */}
      <div className="aggregated-list">
        <h2>Aggregated Ingredient List</h2>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Quantity</th>
              <th>Unit</th>
              <th>Unit Price</th>
              <th>Total Cost</th>
            </tr>
          </thead>
          <tbody>
            {aggregatedIngredients.map(ing => (
              <tr key={ing.id}>
                <td>{ing.name}</td>
                <td>{ing.quantity}</td>
                <td>{ing.unit}</td>
                <td>{formatCurrency(ing.price_per_unit)}</td>
                <td>{formatCurrency(ing.quantity * ing.price_per_unit)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="summary">
        <h2>Daily Expenditure Summary</h2>
        <p>Ingredient Expenditure: {formatCurrency(ingredientTotal)}</p>
        <p>Other Expenditures: {formatCurrency(expenditureTotal)}</p>
        <p><strong>Grand Total: {formatCurrency(grandTotal)}</strong></p>
        {!finalized && <button className="button golden" onClick={handleFinalize}>Finalize Day</button>}
        {finalized && <button className="button" onClick={() => setFinalized(false)}>Edit Finalized Day</button>}
      </div>

      {/* NEW: Export Button */}
      <div className="export">
        <button className="button golden" onClick={exportDayEntries}>Export Day Entries</button>
      </div>
    </div>
  );
}

export default Management;
