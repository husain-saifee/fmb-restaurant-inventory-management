import React from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import Papa from 'papaparse';
import App from './App';
import { formatLocalDate, getWeekStartDate } from './utils/format';

jest.mock('axios', () => ({
  get: jest.fn(),
  post: jest.fn(),
  put: jest.fn(),
  delete: jest.fn(),
}));

function setupApiMock(overrides = {}) {
  const state = {
    ingredients: overrides.ingredients || [
      { id: 1, name: 'Basmati Rice', price_per_unit: 90, available_quantity: 4, unit: 'kg', critical_threshold: 2 },
      { id: 2, name: 'Paneer', price_per_unit: 380, available_quantity: 3, unit: 'kg', critical_threshold: 5 },
    ],
    menuItems: overrides.menuItems || [
      {
        id: 10,
        name: 'Paneer Bowl',
        description: 'Rice and paneer',
        base_cost: 20,
        ingredients: [
          { id: 2, ingredient_id: 2, name: 'Paneer', unit: 'kg', price_per_unit: 380, quantity_per_serving: 0.2 },
        ],
      },
    ],
    expenditures: overrides.expenditures || [
      { id: 100, date: '2026-12-16', description: 'LPG Gas', amount: 1100, notes: 'Main stove' },
    ],
    dailyUsage: overrides.dailyUsage || [],
    dailyIngredientUsage: overrides.dailyIngredientUsage || [],
    budget: overrides.budget ?? 15000,
    finalized: overrides.finalized ?? false,
  };

  axios.get.mockImplementation((url) => {
    if (url.endsWith('/ingredients')) return Promise.resolve({ data: { data: state.ingredients } });
    if (url.includes('/menu_items')) return Promise.resolve({ data: { data: state.menuItems } });
    if (url.endsWith('/expenditures')) return Promise.resolve({ data: { data: state.expenditures } });
    if (url.includes('/budget/')) return Promise.resolve({ data: { budget_amount: state.budget } });
    if (url.includes('/reports/weekly/')) {
      return Promise.resolve({
        data: {
          data: [
            { date: '2026-12-16', ingredient_name: 'Paneer', quantity_used: 2, unit: 'kg', cost: 760 },
          ],
          expenditures: state.expenditures,
          summary: { ingredientCost: 760, otherExpendituresCost: 1100, totalSpent: 1860 },
        },
      });
    }
    if (url.includes('/reports/daily_expenditures/')) {
      return Promise.resolve({ data: { data: state.expenditures } });
    }
    if (url.includes('/daily_usage/')) {
      return Promise.resolve({ data: { data: state.dailyUsage } });
    }
    if (url.includes('/daily_ingredient_usage/')) {
      return Promise.resolve({ data: { data: state.dailyIngredientUsage } });
    }
    if (url.includes('/finalize_day/')) {
      return Promise.resolve({ data: { finalized: state.finalized } });
    }
    return Promise.reject(new Error(`Unexpected GET ${url}`));
  });

  axios.post.mockImplementation((url, body) => {
    if (url.endsWith('/ingredients')) {
      const created = {
        id: 99,
        ...body,
        price_per_unit: Number(body.price_per_unit),
        available_quantity: Number(body.available_quantity),
        critical_threshold: Number(body.critical_threshold || 0),
      };
      state.ingredients = [...state.ingredients, created];
      return Promise.resolve({ data: { id: created.id, data: created } });
    }
    if (url.endsWith('/expenditures')) {
      const created = { id: 101, ...body, amount: Number(body.amount) };
      state.expenditures = [created, ...state.expenditures];
      return Promise.resolve({ data: { id: created.id, data: created } });
    }
    if (url.endsWith('/daily_usage')) {
      const menu = state.menuItems.find((m) => m.id === Number(body.menu_item_id));
      const created = {
        id: 201,
        date: body.date,
        menu_item_id: Number(body.menu_item_id),
        quantity_used: Number(body.quantity_used),
        menu_item_name: menu?.name || 'Item',
      };
      state.dailyUsage = [created, ...state.dailyUsage];
      return Promise.resolve({ data: { success: true, id: created.id, data: created } });
    }
    if (url.endsWith('/daily_ingredient_usage')) {
      const created = {
        id: 301,
        date: body.date,
        ingredient_id: 1,
        name: body.name || body.ingredient_name,
        unit: 'kg',
        price_per_unit: 90,
        quantity_used: Number(body.quantity_used),
      };
      state.dailyIngredientUsage = [created, ...state.dailyIngredientUsage];
      return Promise.resolve({ data: { id: created.id, data: created } });
    }
    if (url.endsWith('/finalize_day')) {
      state.finalized = true;
      return Promise.resolve({ data: { finalized: true } });
    }
    if (url.endsWith('/budget')) {
      state.budget = Number(body.budget_amount);
      return Promise.resolve({ data: { budget_amount: state.budget } });
    }
    return Promise.resolve({ data: { id: 1 } });
  });

  axios.put.mockImplementation((url, body) => {
    if (url.includes('/expenditures/')) {
      const id = Number(url.split('/').pop());
      const updated = { ...body, id, amount: Number(body.amount) };
      state.expenditures = state.expenditures.map((e) => (e.id === id ? updated : e));
      return Promise.resolve({ data: { changes: 1, data: updated } });
    }
    return Promise.resolve({ data: { changes: 1 } });
  });

  axios.delete.mockImplementation((url) => {
    if (url.includes('/finalize_day/')) {
      state.finalized = false;
      return Promise.resolve({ data: { finalized: false } });
    }
    if (url.includes('/expenditures/')) {
      const id = Number(url.split('/').pop());
      state.expenditures = state.expenditures.filter((e) => e.id !== id);
      return Promise.resolve({ data: { changes: 1 } });
    }
    return Promise.resolve({ data: { changes: 1 } });
  });

  return state;
}

describe('Kitchen Ledger App', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.history.pushState({}, '', '/');
    window.confirm = jest.fn(() => true);
  });

  test('computes local Monday week start accurately including Sundays', () => {
    expect(formatLocalDate(new Date(2026, 11, 20, 0, 15))).toBe('2026-12-20');
    expect(getWeekStartDate(new Date(2026, 11, 20))).toBe('2026-12-14');
    expect(getWeekStartDate(new Date(2026, 11, 14))).toBe('2026-12-14');
  });

  test('renders a single navigation bar without broken links and evaluates stock via critical_threshold', async () => {
    setupApiMock();
    render(<App />);

    expect(screen.getAllByRole('navigation')).toHaveLength(1);
    expect(document.querySelector('a[href="/home"]')).toBeNull();
    expect(document.querySelector('a[href="/reports"]')).toBeNull();

    await waitFor(() => {
      expect(screen.getByText('Basmati Rice')).toBeInTheDocument();
      expect(screen.queryByText('Loading inventory...')).not.toBeInTheDocument();
    });

    const riceRow = screen.getByText('Basmati Rice').closest('tr');
    const paneerRow = screen.getByText('Paneer').closest('tr');
    expect(riceRow).toHaveClass('sufficient-stock');
    expect(paneerRow).toHaveClass('low-stock');

    expect(screen.getByText(/₹15,000\.00/)).toBeInTheDocument();
    expect(screen.getByText(/₹1,860\.00/)).toBeInTheDocument();
  });

  test('adds zero-quantity ingredient and edits/deletes expenditure in Inventory & Budget', async () => {
    setupApiMock();
    render(<App />);
    await userEvent.click(screen.getByRole('link', { name: /Inventory & Budget/i }));

    await waitFor(() => expect(screen.getByText('Basmati Rice')).toBeInTheDocument());

    await userEvent.type(screen.getByPlaceholderText('Name'), 'Cardamom');
    await userEvent.type(screen.getByPlaceholderText('Price per Unit'), '1200');
    await userEvent.type(screen.getByPlaceholderText('Quantity'), '0');
    await userEvent.type(screen.getByPlaceholderText('Unit'), 'kg');
    await userEvent.type(screen.getByPlaceholderText('Critical Threshold'), '0.5');
    await userEvent.click(screen.getByRole('button', { name: /^Add Ingredient$/i }));

    await waitFor(() => {
      expect(screen.getByText('Added ingredient "Cardamom".')).toBeInTheDocument();
    });
    expect(screen.getByText('Cardamom')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /^Edit$/i }));
    const descInput = screen.getByLabelText('Edit description');
    await userEvent.clear(descInput);
    await userEvent.type(descInput, 'LPG Cylinder Refill');
    await userEvent.click(screen.getByRole('button', { name: /^Save$/i }));

    await waitFor(() => {
      expect(screen.getByText('Expenditure updated.')).toBeInTheDocument();
    });
    expect(screen.getByText('LPG Cylinder Refill')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: /^Delete$/i }));
    await waitFor(() => {
      expect(screen.getByText('Expenditure deleted.')).toBeInTheDocument();
    });
    expect(screen.queryByText('LPG Cylinder Refill')).not.toBeInTheDocument();
  });

  test('logs menu, ingredient, expenditure, persists finalize lock, and exports CSV in Management', async () => {
    setupApiMock();
    const unparseSpy = jest.spyOn(Papa, 'unparse');
    const anchorClickSpy = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    try {
      render(<App />);
      await userEvent.click(screen.getByRole('link', { name: /Management/i }));

      await waitFor(() => expect(screen.getByText('Paneer Bowl')).toBeInTheDocument());

      await userEvent.click(screen.getByRole('checkbox', { name: /Paneer Bowl/i }));
      await userEvent.click(screen.getByRole('button', { name: /Record Usage/i }));

      await waitFor(() => {
        expect(screen.getByText('Recorded menu item usage and updated stock.')).toBeInTheDocument();
      });
      expect(axios.post).toHaveBeenCalledWith(
        expect.stringMatching(/\/daily_usage$/),
        expect.objectContaining({ menu_item_id: 10, quantity_used: 1 })
      );

      await userEvent.click(screen.getByRole('tab', { name: /Ingredient Usage/i }));
      await userEvent.selectOptions(screen.getByLabelText('Ingredient'), 'Basmati Rice');
      await userEvent.type(screen.getByPlaceholderText('Quantity Used'), '2');
      await userEvent.click(screen.getByRole('button', { name: /Add Ingredient Usage/i }));

      await waitFor(() => {
        expect(screen.getByText('Logged 2 of Basmati Rice.')).toBeInTheDocument();
      });

      await userEvent.click(screen.getByRole('tab', { name: /Other Expenditure/i }));
      await userEvent.type(screen.getByPlaceholderText('Expenditure Description'), 'Ice Blocks');
      await userEvent.type(screen.getByPlaceholderText('Amount'), '150');
      await userEvent.click(screen.getByRole('button', { name: /Add Expenditure/i }));

      await waitFor(() => {
        expect(screen.getByText('Added expenditure "Ice Blocks".')).toBeInTheDocument();
      });

      await userEvent.click(screen.getByRole('button', { name: /Finalize Day/i }));
      await waitFor(() => {
        expect(screen.getByText(/This day is finalized and locked/i)).toBeInTheDocument();
      });
      expect(screen.getByRole('button', { name: /Add Expenditure/i })).toBeDisabled();

      await userEvent.click(screen.getByRole('button', { name: /Export Day Entries/i }));
      expect(unparseSpy).toHaveBeenCalled();
      expect(Array.isArray(unparseSpy.mock.calls[0][0])).toBe(true);
      expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    } finally {
      unparseSpy.mockRestore();
      anchorClickSpy.mockRestore();
    }
  });

  test('renders weekly ingredient usage and other expenditures on Report page', async () => {
    setupApiMock();
    render(<App />);
    await userEvent.click(screen.getByRole('link', { name: /Report/i }));

    await waitFor(() => {
      expect(screen.getByText('Paneer')).toBeInTheDocument();
      expect(screen.getByText('LPG Gas')).toBeInTheDocument();
      expect(screen.queryByText('Loading report...')).not.toBeInTheDocument();
    });
    const reportMain = screen.getByRole('heading', { name: /Weekly Report/i }).closest('main');
    expect(within(reportMain).getByText(/₹1,860\.00/)).toBeInTheDocument();
  });
});
