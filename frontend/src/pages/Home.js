import React, { useEffect, useState } from 'react';
import axios from 'axios';
//import './Home.css'; // Import the CSS file


function Home() {
  const [ingredients, setIngredients] = useState([]);
  const [budget, setBudget] = useState(0);
  const [expenditure, setExpenditure] = useState(0);
  const weekStart = new Date();
  weekStart.setDate(weekStart.getDate() - weekStart.getDay() + 1);
  const weekStartDate = weekStart.toISOString().split('T')[0];

  useEffect(() => {
    axios.get('http://localhost:5000/ingredients')
      .then(res => setIngredients(res.data.data))
      .catch(err => console.error(err));

    axios.get(`http://localhost:5000/budget/${weekStartDate}`)
      .then(res => setBudget(res.data.budget_amount || 0))
      .catch(err => console.error(err));

    axios.get(`http://localhost:5000/reports/weekly/${weekStartDate}`)
      .then(res => {
        const total = res.data.data.reduce((sum, item) => sum + item.cost, 0);
        setExpenditure(total);
      })
      .catch(err => console.error(err));
  }, [weekStartDate]);

  const formatCurrency = (amount) => `₹${amount.toFixed(2)}`;

  return (
    <div>
      <nav className="nav">
        <div>
          <a href="/home">Home</a>
          <a href="/inventory-budget">Inventory & Budget</a>
          <a href="/reports">Reports</a>
        </div>
      </nav>
      <h1>Dashboard</h1>
      <div className="card">
        <h2>Remaining Ingredient Stock</h2>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Quantity</th>
              <th>Unit</th>
            </tr>
          </thead>
          <tbody>
            {ingredients.map(ing => (
              <tr key={ing.id} className={ing.available_quantity < 5 ? 'low-stock' : 'sufficient-stock'}>
                <td>{ing.name}</td>
                <td>{ing.available_quantity}</td>
                <td>{ing.unit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h2>Weekly Budget</h2>
        <p>Budget: {formatCurrency(budget)}</p>
        <p>Spent: {formatCurrency(expenditure)}</p>
        <p>Remaining: {formatCurrency(budget - expenditure)}</p>
      </div>
    </div>
  );
}

export default Home;

