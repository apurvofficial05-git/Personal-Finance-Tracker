(() => {
  'use strict';

  const STORAGE_KEY = 'monetra-data-v1';
  const CATEGORIES = {
    expense: ['Food & Dining', 'Transport', 'Shopping', 'Bills & Utilities', 'Health', 'Entertainment', 'Home', 'Education', 'Other'],
    income: ['Salary', 'Freelance', 'Investments', 'Business', 'Gift', 'Other']
  };
  const CATEGORY_META = {
    'Food & Dining': ['utensils', '#73d6a0'],
    Transport: ['car-front', '#88b8ee'],
    Shopping: ['shopping-bag', '#c1a0ef'],
    'Bills & Utilities': ['receipt', '#e7be72'],
    Health: ['heart-pulse', '#ed8d82'],
    Entertainment: ['clapperboard', '#8dbce3'],
    Home: ['house', '#d2a47d'],
    Education: ['book-open', '#b6a5e8'],
    Other: ['circle-ellipsis', '#9ca7a0'],
    Salary: ['briefcase-business', '#73d6a0'],
    Freelance: ['laptop', '#88b8ee'],
    Investments: ['chart-no-axes-column-increasing', '#c1a0ef'],
    Business: ['building-2', '#e7be72'],
    Gift: ['gift', '#ed8d82']
  };
  const CATEGORY_COLORS = ['#73d6a0', '#88b8ee', '#c1a0ef', '#e7be72', '#ed8d82', '#8dbce3', '#d2a47d', '#b6a5e8', '#9ca7a0'];
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const todayISO = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };
  const emptyState = () => ({
    profile: { name: 'Alex Morgan', currency: 'INR', openingBalance: 0, assets: null, liabilities: null, theme: 'dark' },
    transactions: [],
    budget: { overall: 0, categories: {} },
    goals: []
  });
  let state = readState();
  let chartInstances = {};
  let currentPage = 'dashboard';
  let activeTransactionType = 'expense';
  let toastTimer;

  function readState() {
    const fallback = emptyState();
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (!saved) return fallback;
      const parsed = JSON.parse(saved);
      if (!parsed || typeof parsed !== 'object') throw new Error('Stored data is not an object.');
      return {
        profile: { ...fallback.profile, ...(parsed.profile || {}) },
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions.filter(isValidStoredTransaction) : [],
        budget: { ...fallback.budget, ...(parsed.budget || {}), categories: { ...(parsed.budget?.categories || {}) } },
        goals: Array.isArray(parsed.goals) ? parsed.goals.filter(isValidStoredGoal) : []
      };
    } catch (error) {
      console.error('Unable to read MONETRA data:', error);
      window.setTimeout(() => notify('Saved data could not be read. Starting with a fresh workspace.', 'error'), 0);
      return fallback;
    }
  }

  function isValidStoredTransaction(item) {
    return item && typeof item.id === 'string' && typeof item.name === 'string' &&
      Number.isFinite(Number(item.amount)) && Number(item.amount) > 0 &&
      (item.type === 'expense' || item.type === 'income') && isISODate(item.date);
  }

  function isValidStoredGoal(item) {
    return item && typeof item.id === 'string' && typeof item.name === 'string' &&
      Number.isFinite(Number(item.target)) && Number(item.target) > 0 &&
      Number.isFinite(Number(item.saved)) && Number(item.saved) >= 0 && isISODate(item.date);
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return true;
    } catch (error) {
      console.error('Unable to save MONETRA data:', error);
      notify('Could not save your changes. Check available browser storage.', 'error');
      return false;
    }
  }

  function isISODate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
  }

  function id() {
    return window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function dateFromISO(value) {
    const [year, month, day] = value.split('-').map(Number);
    return new Date(year, month - 1, day);
  }

  function monthKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
  }

  function monthKeyForISO(value) {
    return value.slice(0, 7);
  }

  function monthLabel(date, short = true) {
    return new Intl.DateTimeFormat(undefined, { month: short ? 'short' : 'long' }).format(date);
  }

  function formatMoney(value, options = {}) {
    const currency = state.profile.currency || 'INR';
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
      ...options
    }).format(Number(value) || 0);
  }

  function formatDate(value) {
    if (!isISODate(value)) return '—';
    return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(dateFromISO(value));
  }

  function formatPercent(value) {
    if (!Number.isFinite(value)) return '0%';
    return `${new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value)}%`;
  }

  function txForMonth(key, type) {
    return state.transactions.filter(tx => monthKeyForISO(tx.date) === key && (!type || tx.type === type));
  }

  function totalFor(transactions, type) {
    return transactions.filter(tx => !type || tx.type === type).reduce((sum, tx) => sum + Number(tx.amount), 0);
  }

  function monthTotals(key) {
    const monthTransactions = txForMonth(key);
    const income = totalFor(monthTransactions, 'income');
    const expenses = totalFor(monthTransactions, 'expense');
    return { income, expenses, savings: income - expenses, transactions: monthTransactions };
  }

  function currentMonthKey() {
    return monthKey(new Date());
  }

  function previousMonthKey() {
    const date = new Date();
    date.setDate(1);
    date.setMonth(date.getMonth() - 1);
    return monthKey(date);
  }

  function monthKeys(count) {
    const current = new Date();
    current.setDate(1);
    return Array.from({ length: count }, (_, index) => {
      const date = new Date(current.getFullYear(), current.getMonth() - (count - index - 1), 1);
      return { key: monthKey(date), label: monthLabel(date), date };
    });
  }

  function notify(message, type = 'success') {
    const region = $('#toast-region');
    if (!region) return;
    const toast = document.createElement('div');
    toast.className = `toast${type === 'error' ? ' error' : ''}`;
    toast.innerHTML = `<i data-lucide="${type === 'error' ? 'circle-alert' : 'circle-check'}"></i><span>${escapeHTML(message)}</span>`;
    region.append(toast);
    createIcons();
    window.setTimeout(() => toast.remove(), 3500);
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
  }

  function createIcons() {
    if (window.lucide?.createIcons) window.lucide.createIcons();
  }

  function init() {
    document.documentElement.dataset.theme = state.profile.theme === 'light' ? 'light' : 'dark';
    $('#today-label').textContent = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date());
    $('#transaction-date').max = todayISO();
    hydrateSettings();
    populateCategoryOptions();
    bindEvents();
    renderAll();
    setGreeting();
    createIcons();
  }

  function bindEvents() {
    $$('.nav-link[data-page]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.page)));
    $$('[data-page-link]').forEach(button => button.addEventListener('click', () => navigate(button.dataset.pageLink)));
    $$('[data-action="add-transaction"]').forEach(button => button.addEventListener('click', () => openTransactionModal()));
    $$('[data-action="edit-budget"]').forEach(button => button.addEventListener('click', openBudgetModal));
    $$('[data-action="add-goal"]').forEach(button => button.addEventListener('click', () => openGoalModal()));
    $$('[data-close-modal]').forEach(button => button.addEventListener('click', closeModals));
    $$('.modal-backdrop').forEach(backdrop => backdrop.addEventListener('click', event => {
      if (event.target === backdrop) closeModals();
    }));
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        closeModals();
        $('#notification-popover').classList.add('hidden');
        closeSidebar();
      }
    });
    $('#mobile-menu').addEventListener('click', openSidebar);
    $('#sidebar-scrim').addEventListener('click', closeSidebar);
    $('#theme-toggle').addEventListener('click', () => setTheme(state.profile.theme === 'light' ? 'dark' : 'light'));
    $$('[data-theme-choice]').forEach(button => button.addEventListener('click', () => setTheme(button.dataset.themeChoice)));
    $('#transaction-form').addEventListener('submit', saveTransaction);
    $$('.type-option').forEach(button => button.addEventListener('click', () => selectTransactionType(button.dataset.type)));
    $('#transaction-search').addEventListener('input', renderTransactions);
    ['filter-type', 'filter-category', 'sort-transactions'].forEach(idName => $(`#${idName}`).addEventListener('change', renderTransactions));
    $('#filter-date').addEventListener('change', () => {
      $('#custom-date-range').classList.toggle('hidden', $('#filter-date').value !== 'custom');
      renderTransactions();
    });
    ['date-from', 'date-to'].forEach(idName => $(`#${idName}`).addEventListener('change', renderTransactions));
    $('#clear-date-range').addEventListener('click', () => {
      $('#date-from').value = '';
      $('#date-to').value = '';
      $('#filter-date').value = 'all';
      $('#custom-date-range').classList.add('hidden');
      renderTransactions();
    });
    $('#cashflow-period').addEventListener('change', renderDashboardCharts);
    $('#budget-form').addEventListener('submit', saveBudget);
    $('#goal-form').addEventListener('submit', saveGoal);
    $('#contribute-form').addEventListener('submit', addContribution);
    $('#profile-form').addEventListener('submit', saveProfile);
    $('#finance-form').addEventListener('submit', saveFinancePreferences);
    $('#export-transactions').addEventListener('click', exportTransactions);
    $('#export-analytics').addEventListener('click', exportTransactions);
    $('#reset-data').addEventListener('click', resetData);
    $('#notification-button').addEventListener('click', toggleNotifications);
    $('#close-notifications').addEventListener('click', () => $('#notification-popover').classList.add('hidden'));
    document.addEventListener('click', event => {
      if (!event.target.closest('#notification-popover, #notification-button')) $('#notification-popover').classList.add('hidden');
    });
    $('#transaction-rows').addEventListener('click', handleTransactionAction);
    $('#budget-list').addEventListener('click', event => {
      const button = event.target.closest('[data-edit-budget]');
      if (button) openBudgetModal();
    });
    $('#goals-grid').addEventListener('click', handleGoalAction);
  }

  function navigate(page) {
    if (!$(`#page-${page}`)) return;
    currentPage = page;
    $$('.page').forEach(section => section.classList.toggle('active', section.id === `page-${page}`));
    $$('.nav-link[data-page]').forEach(button => button.classList.toggle('active', button.dataset.page === page));
    $('#breadcrumb-current').textContent = ({ dashboard: 'Overview', transactions: 'Transactions', budgets: 'Budgets', goals: 'Savings goals', analytics: 'Analytics', settings: 'Settings' })[page];
    closeSidebar();
    if (page === 'analytics') renderAnalytics();
    if (page === 'dashboard') renderDashboardCharts();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openSidebar() {
    $('#sidebar').classList.add('open');
    $('#sidebar-scrim').classList.remove('hidden');
  }

  function closeSidebar() {
    $('#sidebar').classList.remove('open');
    $('#sidebar-scrim').classList.add('hidden');
  }

  function setTheme(theme) {
    state.profile.theme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = state.profile.theme;
    persist();
    renderThemeChoices();
    renderChartsForCurrentPage();
  }

  function renderThemeChoices() {
    $$('[data-theme-choice]').forEach(button => button.classList.toggle('selected', button.dataset.themeChoice === state.profile.theme));
  }

  function openModal(idName) {
    closeModals();
    const modal = $(`#${idName}`);
    modal.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    const focusTarget = $('input:not([type="hidden"]), select, button', modal);
    if (focusTarget) window.setTimeout(() => focusTarget.focus(), 30);
  }

  function closeModals() {
    $$('.modal-backdrop').forEach(modal => modal.classList.add('hidden'));
    document.body.style.overflow = '';
  }

  function populateCategoryOptions(selected = 'Food & Dining') {
    const select = $('#transaction-category');
    const categories = CATEGORIES[activeTransactionType];
    select.innerHTML = categories.map(category => `<option value="${escapeHTML(category)}">${escapeHTML(category)}</option>`).join('');
    if (categories.includes(selected)) select.value = selected;
    const allCategories = [...new Set([...CATEGORIES.expense, ...CATEGORIES.income])];
    $('#filter-category').innerHTML = '<option value="all">All categories</option>' +
      allCategories.map(category => `<option value="${escapeHTML(category)}">${escapeHTML(category)}</option>`).join('');
  }

  function selectTransactionType(type) {
    activeTransactionType = type === 'income' ? 'income' : 'expense';
    $('#transaction-type').value = activeTransactionType;
    $$('.type-option').forEach(button => button.classList.toggle('selected', button.dataset.type === activeTransactionType));
    const existing = $('#transaction-category').value;
    populateCategoryOptions(existing);
  }

  function openTransactionModal(transaction = null) {
    $('#transaction-form').reset();
    $('#transaction-id').value = transaction?.id || '';
    $('#transaction-name').value = transaction?.name || '';
    $('#transaction-amount').value = transaction?.amount ?? '';
    $('#transaction-date').value = transaction?.date || todayISO();
    $('#transaction-date').max = todayISO();
    $('#transaction-method').value = transaction?.method || 'UPI';
    $('#transaction-description').value = transaction?.description || '';
    activeTransactionType = transaction?.type || 'expense';
    selectTransactionType(activeTransactionType);
    if (transaction) $('#transaction-category').value = transaction.category;
    $('#transaction-modal-title').textContent = transaction ? 'Edit transaction' : 'Add transaction';
    $('#save-transaction-button').textContent = transaction ? 'Save changes' : 'Save transaction';
    openModal('transaction-modal');
  }

  function saveTransaction(event) {
    event.preventDefault();
    const name = $('#transaction-name').value.trim();
    const amount = Number($('#transaction-amount').value);
    const date = $('#transaction-date').value;
    const type = $('#transaction-type').value;
    const category = $('#transaction-category').value;
    const method = $('#transaction-method').value;
    const transactionId = $('#transaction-id').value;
    if (!name || name.length > 70 || !Number.isFinite(amount) || amount <= 0 || !isISODate(date) || date > todayISO()) {
      notify('Enter a name, a positive amount, and a valid date no later than today.', 'error');
      return;
    }
    if (!CATEGORIES[type]?.includes(category) || !['UPI', 'Cash', 'Debit Card', 'Credit Card', 'Bank Transfer'].includes(method)) {
      notify('Choose a valid category and payment method.', 'error');
      return;
    }
    const duplicate = state.transactions.some(tx => tx.id !== transactionId &&
      tx.type === type && tx.date === date && tx.category === category && tx.method === method &&
      tx.name.trim().toLowerCase() === name.toLowerCase() && Number(tx.amount) === amount);
    if (duplicate) {
      notify('An identical transaction already exists. Check your records before adding it again.', 'error');
      return;
    }
    const transaction = {
      id: transactionId || id(), name, amount, date, type, category, method,
      description: $('#transaction-description').value.trim().slice(0, 180)
    };
    const oldTransactions = state.transactions;
    state.transactions = transactionId
      ? oldTransactions.map(tx => tx.id === transactionId ? transaction : tx)
      : [transaction, ...oldTransactions];
    if (!persist()) {
      state.transactions = oldTransactions;
      return;
    }
    closeModals();
    renderAll();
    notify(transactionId ? 'Transaction updated.' : `${type === 'income' ? 'Income' : 'Expense'} added.`);
  }

  function handleTransactionAction(event) {
    const button = event.target.closest('[data-tx-action]');
    if (!button) return;
    const tx = state.transactions.find(item => item.id === button.dataset.id);
    if (!tx) return;
    if (button.dataset.txAction === 'edit') openTransactionModal(tx);
    if (button.dataset.txAction === 'delete' && window.confirm(`Delete “${tx.name}” for ${formatMoney(tx.amount)}? This cannot be undone.`)) {
      const oldTransactions = state.transactions;
      state.transactions = oldTransactions.filter(item => item.id !== tx.id);
      if (!persist()) {
        state.transactions = oldTransactions;
        return;
      }
      renderAll();
      notify('Transaction deleted.');
    }
  }

  function transactionIcon(category, type) {
    return CATEGORY_META[category]?.[0] || (type === 'income' ? 'arrow-down-left' : 'circle-ellipsis');
  }

  function renderTransactions() {
    const search = $('#transaction-search').value.trim().toLowerCase();
    const type = $('#filter-type').value;
    const category = $('#filter-category').value;
    const dateFilter = $('#filter-date').value;
    let rows = state.transactions.filter(tx => {
      if (type !== 'all' && tx.type !== type) return false;
      if (category !== 'all' && tx.category !== category) return false;
      if (search && ![tx.name, tx.category, tx.method, tx.description].join(' ').toLowerCase().includes(search)) return false;
      if (dateFilter === 'month' && monthKeyForISO(tx.date) !== currentMonthKey()) return false;
      if (dateFilter === 'last-month' && monthKeyForISO(tx.date) !== previousMonthKey()) return false;
      if (dateFilter === 'custom') {
        const from = $('#date-from').value;
        const to = $('#date-to').value;
        if (from && tx.date < from) return false;
        if (to && tx.date > to) return false;
      }
      return true;
    });
    const sort = $('#sort-transactions').value;
    rows = [...rows].sort((a, b) => {
      if (sort === 'date-asc') return a.date.localeCompare(b.date) || a.name.localeCompare(b.name);
      if (sort === 'amount-desc') return b.amount - a.amount;
      if (sort === 'amount-asc') return a.amount - b.amount;
      return b.date.localeCompare(a.date) || b.id.localeCompare(a.id);
    });
    $('#transaction-rows').innerHTML = rows.map(tx => `
      <tr>
        <td><div class="table-transaction"><span class="transaction-symbol"><i data-lucide="${transactionIcon(tx.category, tx.type)}"></i></span><div><strong>${escapeHTML(tx.name)}</strong>${tx.description ? `<small>${escapeHTML(tx.description)}</small>` : ''}</div></div></td>
        <td>${escapeHTML(tx.category)}</td><td>${formatDate(tx.date)}</td><td>${escapeHTML(tx.method)}</td>
        <td class="amount-col"><span class="type-tag ${tx.type === 'income' ? 'income-tag' : ''}"><i></i>${tx.type === 'income' ? '+' : '−'}${formatMoney(tx.amount)}</span></td>
        <td><div class="row-actions"><button class="row-action" data-tx-action="edit" data-id="${escapeHTML(tx.id)}" aria-label="Edit ${escapeHTML(tx.name)}"><i data-lucide="pencil"></i></button><button class="row-action delete" data-tx-action="delete" data-id="${escapeHTML(tx.id)}" aria-label="Delete ${escapeHTML(tx.name)}"><i data-lucide="trash-2"></i></button></div></td>
      </tr>`).join('');
    $('#transaction-empty').classList.toggle('hidden', rows.length > 0);
    $('.table-wrap').classList.toggle('hidden', rows.length === 0);
    $('.table-footer').classList.toggle('hidden', rows.length === 0);
    $('#transaction-results').textContent = `Showing ${rows.length} of ${state.transactions.length} transaction${state.transactions.length === 1 ? '' : 's'}`;
    createIcons();
  }

  function renderRecentTransactions() {
    const recent = [...state.transactions].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 5);
    $('#recent-transactions').innerHTML = recent.length ? recent.map(tx => `
      <div class="recent-item"><span class="transaction-symbol"><i data-lucide="${transactionIcon(tx.category, tx.type)}"></i></span>
        <div class="transaction-copy"><strong>${escapeHTML(tx.name)}</strong><span>${escapeHTML(tx.category)} · ${formatDate(tx.date)}</span></div>
        <span class="recent-amount ${tx.type === 'income' ? 'amount-income' : 'amount-expense'}">${tx.type === 'income' ? '+' : '−'}${formatMoney(tx.amount)}</span></div>`).join('')
      : '<div class="empty-inline">Your recent activity will appear here.</div>';
  }

  function renderDashboardMetrics() {
    const current = monthTotals(currentMonthKey());
    const previous = monthTotals(previousMonthKey());
    const opening = Number(state.profile.openingBalance) || 0;
    $('#available-balance').textContent = formatMoney(opening + totalFor(state.transactions, 'income') - totalFor(state.transactions, 'expense'));
    const netWorthKnown = state.profile.assets !== null && state.profile.liabilities !== null &&
      state.profile.assets !== '' && state.profile.liabilities !== '' &&
      Number.isFinite(Number(state.profile.assets)) && Number.isFinite(Number(state.profile.liabilities));
    $('#net-worth').textContent = netWorthKnown ? formatMoney(Number(state.profile.assets) - Number(state.profile.liabilities)) : '—';
    $('#net-worth-caption').textContent = netWorthKnown ? 'Assets minus liabilities' : 'Add assets & liabilities in settings';
    $('#monthly-income').textContent = formatMoney(current.income);
    $('#monthly-expenses').textContent = formatMoney(current.expenses);
    $('#monthly-savings').textContent = formatMoney(current.savings);
    const incomeCount = txForMonth(currentMonthKey(), 'income').length;
    $('#income-transaction-count').textContent = `${incomeCount} income ${incomeCount === 1 ? 'entry' : 'entries'}`;
    if (previous.expenses > 0) {
      const change = ((current.expenses - previous.expenses) / previous.expenses) * 100;
      const label = `${change > 0 ? '+' : ''}${Math.round(change)}%`;
      $('#expense-change').textContent = label;
      $('#expense-change').className = change > 0 ? 'expense-text' : 'income-text';
    } else {
      $('#expense-change').textContent = current.expenses > 0 ? 'New activity' : 'No change';
      $('#expense-change').className = 'income-text';
    }
    const savings = current.savings;
    const rate = current.income > 0 ? (savings / current.income) * 100 : 0;
    $('#monthly-savings-rate').textContent = formatPercent(rate);
    $('#savings-rate').textContent = formatPercent(rate);
    $('#savings-progress').style.width = `${Math.max(0, Math.min(100, rate))}%`;
    $('#cashflow-total').textContent = formatMoney(savings);
  }

  function renderDashboardCharts() {
    if (!window.Chart) return;
    const colors = chartColors();
    const count = Number($('#cashflow-period').value) || 6;
    const months = monthKeys(count);
    replaceChart('cashflow-chart', {
      type: 'bar',
      data: {
        labels: months.map(item => item.label),
        datasets: [
          { label: 'Income', data: months.map(item => monthTotals(item.key).income), backgroundColor: colors.green, borderRadius: 4, maxBarThickness: 18 },
          { label: 'Expenses', data: months.map(item => monthTotals(item.key).expenses), backgroundColor: colors.orange, borderRadius: 4, maxBarThickness: 18 }
        ]
      },
      options: chartOptions(colors, { legend: false, yFormat: true })
    });
    const expenses = txForMonth(currentMonthKey(), 'expense');
    const categoryTotals = groupByCategory(expenses);
    const entries = Object.entries(categoryTotals).sort((a, b) => b[1] - a[1]);
    const top = entries.slice(0, 5);
    const otherTotal = entries.slice(5).reduce((sum, [, value]) => sum + value, 0);
    if (otherTotal) top.push(['Other categories', otherTotal]);
    const labels = top.map(([name]) => name);
    const values = top.map(([, value]) => value);
    $('#category-total').textContent = formatMoney(totalFor(expenses));
    $('#category-legend').innerHTML = top.length
      ? top.slice(0, 4).map(([name, value], index) => `<div class="legend-item"><i style="background:${CATEGORY_COLORS[index]}"></i><span>${escapeHTML(name)}</span><strong>${formatMoney(value)}</strong></div>`).join('')
      : '<div class="empty-inline" style="grid-column:1/-1;padding:8px">No expenses recorded this month.</div>';
    replaceChart('category-chart', {
      type: 'doughnut',
      data: { labels, datasets: [{ data: values, backgroundColor: CATEGORY_COLORS, borderWidth: 0, hoverOffset: 4 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: '76%', plugins: { legend: { display: false }, tooltip: tooltipOptions() } }
    });
  }

  function groupByCategory(transactions) {
    return transactions.reduce((totals, tx) => {
      totals[tx.category] = (totals[tx.category] || 0) + Number(tx.amount);
      return totals;
    }, {});
  }

  function chartColors() {
    const light = state.profile.theme === 'light';
    return {
      text: light ? '#68746b' : '#879188',
      grid: light ? 'rgba(32,39,33,.08)' : 'rgba(221,233,224,.08)',
      green: light ? 'rgba(35,137,82,.78)' : 'rgba(115,214,160,.8)',
      greenLine: light ? '#238952' : '#73d6a0',
      orange: light ? 'rgba(205,137,87,.66)' : 'rgba(227,161,111,.68)',
      purple: light ? '#805cba' : '#c1a0ef'
    };
  }

  function chartOptions(colors, options = {}) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { intersect: false, mode: 'index' },
      plugins: {
        legend: options.legend ? { display: true, position: 'bottom', labels: { color: colors.text, usePointStyle: true, boxWidth: 6, boxHeight: 6, padding: 18, font: { family: 'DM Sans', size: 9 } } } : { display: false },
        tooltip: tooltipOptions()
      },
      scales: {
        x: { grid: { display: false }, border: { display: false }, ticks: { color: colors.text, font: { family: 'DM Sans', size: 9 } } },
        y: { beginAtZero: true, grid: { color: colors.grid }, border: { display: false }, ticks: { color: colors.text, maxTicksLimit: 5, font: { family: 'DM Sans', size: 9 }, callback: value => options.yFormat ? compactMoney(value) : value } }
      }
    };
  }

  function compactMoney(value) {
    const abs = Math.abs(value);
    const currency = state.profile.currency === 'INR' ? '₹' : state.profile.currency === 'EUR' ? '€' : '$';
    if (abs >= 1000000) return `${currency}${(value / 1000000).toFixed(1)}m`;
    if (abs >= 1000) return `${currency}${(value / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`;
    return `${currency}${value}`;
  }

  function tooltipOptions() {
    return {
      backgroundColor: state.profile.theme === 'light' ? '#202721' : '#f0f3ef',
      titleColor: state.profile.theme === 'light' ? '#fff' : '#151a16',
      bodyColor: state.profile.theme === 'light' ? '#d9e3da' : '#4b554d',
      padding: 10,
      cornerRadius: 7,
      callbacks: { label: context => `${context.dataset.label ? `${context.dataset.label}: ` : ''}${formatMoney(context.parsed.y ?? context.parsed)}` }
    };
  }

  function replaceChart(canvasId, config) {
    const canvas = $(`#${canvasId}`);
    if (!canvas) return;
    if (chartInstances[canvasId]) chartInstances[canvasId].destroy();
    chartInstances[canvasId] = new Chart(canvas, config);
  }

  function renderInsights() {
    const current = monthTotals(currentMonthKey());
    const previous = monthTotals(previousMonthKey());
    const messages = [];
    const currentCategories = groupByCategory(txForMonth(currentMonthKey(), 'expense'));
    const previousCategories = groupByCategory(txForMonth(previousMonthKey(), 'expense'));
    const topCategory = Object.entries(currentCategories).sort((a, b) => b[1] - a[1])[0];
    if (topCategory) {
      const previousAmount = previousCategories[topCategory[0]] || 0;
      const change = previousAmount ? (topCategory[1] - previousAmount) / previousAmount * 100 : null;
      const detail = change !== null && change > 0 ? `, up ${Math.round(change)}% from last month` : '';
      messages.push({ icon: 'arrow-up-right', text: `${topCategory[0]} is your top spending category${detail} this month.` });
    }
    if (current.savings > 0) messages.push({ icon: 'piggy-bank', text: `You've saved ${formatMoney(current.savings)} this month. Keep that momentum going.` });
    else if (current.income || current.expenses) messages.push({ icon: 'scale', text: current.savings < 0 ? `This month’s expenses are ${formatMoney(Math.abs(current.savings))} above income.` : 'Add income to see how much you have saved this month.' });
    const budget = Number(state.budget.overall) || 0;
    if (budget > 0) {
      const ratio = current.expenses / budget;
      if (ratio >= 1) messages.push({ icon: 'triangle-alert', text: `You’ve used ${formatPercent(ratio * 100)} of your overall budget. Consider reviewing the rest of the month.` });
      else if (ratio >= .8) messages.push({ icon: 'circle-alert', text: `You’re close to your overall budget at ${formatPercent(ratio * 100)} used.` });
      const categoryBudget = Object.entries(state.budget.categories || {})
        .find(([name, limit]) => limit > 0 && (currentCategories[name] || 0) / limit >= .8);
      if (categoryBudget) messages.push({ icon: 'shopping-bag', text: `${categoryBudget[0]} is at ${formatPercent((currentCategories[categoryBudget[0]] / categoryBudget[1]) * 100)} of its budget.` });
    }
    const activeGoal = state.goals.filter(goal => goal.saved < goal.target).sort((a, b) => b.saved / b.target - a.saved / a.target)[0];
    if (activeGoal && activeGoal.saved > 0) messages.push({ icon: 'target', text: `You’re ${formatPercent((activeGoal.saved / activeGoal.target) * 100)} of the way to your ${activeGoal.name} goal.` });
    if (!messages.length) messages.push({ icon: 'sparkles', text: 'Start by adding an income or expense. Your personal insights will grow with your activity.' });
    $('#insight-list').innerHTML = messages.slice(0, 3).map(item => `<div class="insight-item"><span><i data-lucide="${item.icon}"></i></span><span>${escapeHTML(item.text)}</span></div>`).join('');
    $('#savings-caption').textContent = current.income > 0 ? `You kept ${formatMoney(Math.max(0, current.savings))} of ${formatMoney(current.income)} income` : 'Add income to see your savings rate';
    createIcons();
  }

  function renderBudgets() {
    const current = monthTotals(currentMonthKey());
    const previous = monthTotals(previousMonthKey());
    const overall = Number(state.budget.overall) || 0;
    const percent = overall ? current.expenses / overall * 100 : 0;
    $('#budget-limit').textContent = overall > 0 ? formatMoney(overall) : 'Not set';
    $('#budget-spent-stat').textContent = formatMoney(current.expenses);
    $('#budget-spent-label').textContent = `${formatMoney(current.expenses)} spent`;
    $('#budget-remaining-label').textContent = overall > 0 ? `${formatMoney(Math.max(0, overall - current.expenses))} remaining` : 'Set a monthly limit';
    $('#budget-total-progress').style.width = `${Math.min(100, percent)}%`;
    $('#budget-total-progress').className = percent >= 100 ? 'over' : percent >= 80 ? 'warn' : '';
    if (previous.expenses > 0) {
      const change = (current.expenses - previous.expenses) / previous.expenses * 100;
      $('#budget-comparison').textContent = `${change > 0 ? '+' : ''}${Math.round(change)}%`;
      $('#budget-comparison').style.color = change > 0 ? 'var(--red)' : 'var(--green)';
    } else {
      $('#budget-comparison').textContent = '—';
      $('#budget-comparison').style.color = 'var(--text)';
    }
    const categories = [...new Set([...CATEGORIES.expense, ...Object.keys(groupByCategory(txForMonth(currentMonthKey(), 'expense')))])];
    const categoryTotals = groupByCategory(txForMonth(currentMonthKey(), 'expense'));
    $('#budget-list').innerHTML = categories.map((category, index) => {
      const spent = categoryTotals[category] || 0;
      const setLimit = Number(state.budget.categories[category]) || 0;
      const limit = setLimit || (overall > 0 ? overall / CATEGORIES.expense.length : 0);
      const ratio = limit > 0 ? spent / limit : 0;
      const meta = CATEGORY_META[category] || ['circle-ellipsis', CATEGORY_COLORS[index % CATEGORY_COLORS.length]];
      const warning = ratio >= 1
        ? `<div class="budget-warning over-warning"><i data-lucide="triangle-alert"></i><span>Budget exceeded by ${formatMoney(spent - limit)}. Take a moment to review.</span></div>`
        : ratio >= .8
          ? `<div class="budget-warning"><i data-lucide="circle-alert"></i><span>${formatPercent(ratio * 100)} used — ${formatMoney(Math.max(0, limit - spent))} left in this category.</span></div>`
          : '';
      return `<article class="panel budget-card"><div class="budget-card-top"><span class="budget-category-icon"><i data-lucide="${meta[0]}"></i></span><strong>${escapeHTML(category)}</strong><span class="budget-setting">${setLimit ? 'Custom limit' : overall > 0 ? 'Suggested share' : 'No limit set'}</span></div><div class="budget-card-amounts"><strong>${formatMoney(spent)}</strong><span>of ${limit > 0 ? formatMoney(limit) : '—'}</span></div><div class="progress-track"><span class="${ratio >= 1 ? 'over' : ratio >= .8 ? 'warn' : ''}" style="width:${Math.min(100, ratio * 100)}%"></span></div><div class="budget-card-foot"><span>${formatPercent(ratio * 100)} used</span><span>${formatMoney(Math.max(0, limit - spent))} remaining</span></div>${warning}</article>`;
    }).join('');
    createIcons();
  }

  function openBudgetModal() {
    $('#overall-budget-input').value = Number(state.budget.overall) || '';
    const customCategories = [...new Set([...CATEGORIES.expense, ...Object.keys(state.budget.categories || {})])];
    $('#category-budget-inputs').innerHTML = customCategories.map(category => `<label>${escapeHTML(category)}<input type="number" min="0" step="0.01" data-budget-category="${escapeHTML(category)}" value="${Number(state.budget.categories[category]) || ''}" placeholder="Use suggested share"></label>`).join('');
    openModal('budget-modal');
  }

  function saveBudget(event) {
    event.preventDefault();
    const overall = Number($('#overall-budget-input').value);
    if (!Number.isFinite(overall) || overall < 0) {
      notify('Enter a valid overall budget amount.', 'error');
      return;
    }
    const categories = {};
    for (const input of $$('[data-budget-category]')) {
      const value = input.value === '' ? 0 : Number(input.value);
      if (!Number.isFinite(value) || value < 0) {
        notify('Category budgets must be zero or a positive amount.', 'error');
        return;
      }
      if (value > 0) categories[input.dataset.budgetCategory] = value;
    }
    const previous = state.budget;
    state.budget = { overall, categories };
    if (!persist()) {
      state.budget = previous;
      return;
    }
    closeModals();
    renderAll();
    notify('Budgets updated.');
  }

  function renderGoals() {
    const totalSaved = state.goals.reduce((sum, goal) => sum + Number(goal.saved), 0);
    $('#goals-total-saved').textContent = formatMoney(totalSaved);
    const completed = state.goals.filter(goal => goal.saved >= goal.target).length;
    $('#goal-summary').textContent = state.goals.length
      ? `${completed ? `${completed} goal${completed === 1 ? '' : 's'} completed.` : `${state.goals.length} goal${state.goals.length === 1 ? '' : 's'} in progress.`} Keep going at your own pace.`
      : 'Start with one thing you’re saving for.';
    if (!state.goals.length) {
      $('#goals-grid').innerHTML = '<div class="goal-empty panel"><span class="empty-icon"><i data-lucide="target"></i></span><h3>Your next big thing starts here</h3><p>Create a goal and turn a someday into a plan.</p><button class="primary-button" data-action="add-goal"><i data-lucide="plus"></i> Create a goal</button></div>';
      $('[data-action="add-goal"]', $('#goals-grid')).addEventListener('click', () => openGoalModal());
      createIcons();
      return;
    }
    $('#goals-grid').innerHTML = state.goals.map(goal => {
      const percent = Math.min(100, Number(goal.saved) / Number(goal.target) * 100);
      const date = dateFromISO(goal.date);
      const overdue = date < new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate()) && goal.saved < goal.target;
      const icon = ['target', 'laptop', 'shield-check', 'graduation-cap', 'smartphone', 'plane', 'home'].includes(goal.icon) ? goal.icon : 'target';
      return `<article class="panel goal-card"><div class="goal-card-header"><span class="goal-icon"><i data-lucide="${icon}"></i></span><div class="goal-card-title"><h3>${escapeHTML(goal.name)}</h3><span>${goal.saved >= goal.target ? 'Goal completed' : `${overdue ? 'Target date passed' : 'Target'} · ${formatDate(goal.date)}`}</span></div><div class="goal-actions"><button data-goal-action="edit" data-id="${escapeHTML(goal.id)}" aria-label="Edit ${escapeHTML(goal.name)}">Edit</button><button data-goal-action="delete" data-id="${escapeHTML(goal.id)}" aria-label="Delete ${escapeHTML(goal.name)}">Delete</button></div></div><div class="goal-card-values"><strong>${formatMoney(goal.saved)}</strong><span>of ${formatMoney(goal.target)}</span></div><div class="progress-track"><span style="width:${percent}%"></span></div><div class="goal-card-foot"><span>${goal.saved >= goal.target ? 'Target reached — wonderful work!' : `${formatMoney(Math.max(0, goal.target - goal.saved))} to go`}</span><span class="goal-percent">${formatPercent(percent)}</span></div><div style="margin-top:12px"><button class="secondary-button" data-goal-action="contribute" data-id="${escapeHTML(goal.id)}" ${goal.saved >= goal.target ? 'disabled' : ''}><i data-lucide="plus"></i> Add money</button></div></article>`;
    }).join('');
    createIcons();
  }

  function openGoalModal(goal = null) {
    $('#goal-form').reset();
    $('#goal-id').value = goal?.id || '';
    $('#goal-name').value = goal?.name || '';
    $('#goal-target').value = goal?.target ?? '';
    $('#goal-date').value = goal?.date || '';
    $('#goal-icon').value = goal?.icon || 'target';
    $('#goal-modal-title').textContent = goal ? 'Edit savings goal' : 'Create a savings goal';
    openModal('goal-modal');
  }

  function saveGoal(event) {
    event.preventDefault();
    const goalId = $('#goal-id').value;
    const name = $('#goal-name').value.trim();
    const target = Number($('#goal-target').value);
    const date = $('#goal-date').value;
    const icon = $('#goal-icon').value;
    if (!name || !Number.isFinite(target) || target <= 0 || !isISODate(date)) {
      notify('Enter a goal name, a positive target, and a valid target date.', 'error');
      return;
    }
    const before = state.goals;
    const existing = state.goals.find(goal => goal.id === goalId);
    const goal = { id: goalId || id(), name, target, date, icon, saved: existing ? Number(existing.saved) : 0 };
    state.goals = goalId ? state.goals.map(item => item.id === goalId ? goal : item) : [...state.goals, goal];
    if (!persist()) {
      state.goals = before;
      return;
    }
    closeModals();
    renderAll();
    notify(goalId ? 'Savings goal updated.' : 'Savings goal created.');
  }

  function handleGoalAction(event) {
    const button = event.target.closest('[data-goal-action]');
    if (!button) return;
    const goal = state.goals.find(item => item.id === button.dataset.id);
    if (!goal) return;
    if (button.dataset.goalAction === 'edit') openGoalModal(goal);
    if (button.dataset.goalAction === 'contribute') {
      $('#contribute-goal-id').value = goal.id;
      $('#contribute-goal-name').textContent = `${goal.name} · ${formatMoney(goal.saved)} of ${formatMoney(goal.target)} saved`;
      $('#contribution-amount').value = '';
      $('#contribution-amount').max = Math.max(0, goal.target - goal.saved);
      openModal('contribute-modal');
    }
    if (button.dataset.goalAction === 'delete' && window.confirm(`Delete the “${goal.name}” savings goal? This cannot be undone.`)) {
      const before = state.goals;
      state.goals = before.filter(item => item.id !== goal.id);
      if (!persist()) {
        state.goals = before;
        return;
      }
      renderAll();
      notify('Savings goal deleted.');
    }
  }

  function addContribution(event) {
    event.preventDefault();
    const goalId = $('#contribute-goal-id').value;
    const amount = Number($('#contribution-amount').value);
    const goal = state.goals.find(item => item.id === goalId);
    if (!goal || !Number.isFinite(amount) || amount <= 0 || amount > goal.target - goal.saved) {
      notify(goal && amount > goal.target - goal.saved
        ? `This goal needs only ${formatMoney(goal.target - goal.saved)} to reach its target.`
        : 'Enter a positive contribution amount.', 'error');
      return;
    }
    const before = state.goals;
    state.goals = before.map(item => item.id === goalId ? { ...item, saved: Number(item.saved) + amount } : item);
    if (!persist()) {
      state.goals = before;
      return;
    }
    closeModals();
    renderAll();
    notify('Contribution added to your goal.');
  }

  function renderAnalytics() {
    const current = monthTotals(currentMonthKey());
    const day = new Date().getDate();
    $('#analytics-savings').textContent = formatMoney(current.savings);
    $('#analytics-savings-note').textContent = current.savings < 0 ? 'Expenses are higher than income' : 'Income less expenses';
    $('#analytics-rate').textContent = formatPercent(current.income ? current.savings / current.income * 100 : 0);
    $('#analytics-daily').textContent = formatMoney(current.expenses / day);
    const months = monthKeys(12);
    const populatedMonths = months.map(item => ({ ...item, ...monthTotals(item.key) })).filter(item => item.income > 0 || item.expenses > 0);
    const spendingMonths = populatedMonths.filter(item => item.expenses > 0);
    const best = [...populatedMonths].sort((a, b) => b.savings - a.savings)[0];
    const worst = [...spendingMonths].sort((a, b) => b.expenses - a.expenses)[0];
    const lowest = [...spendingMonths].sort((a, b) => a.expenses - b.expenses)[0];
    $('#best-month').textContent = best ? best.label : '—';
    $('#best-month-value').textContent = best ? `${formatMoney(best.savings)} net savings` : 'Add transactions to see trends';
    const colors = chartColors();
    replaceChart('analytics-trend-chart', {
      type: 'line',
      data: { labels: months.map(item => item.label), datasets: [
        { label: 'Income', data: months.map(item => monthTotals(item.key).income), borderColor: colors.greenLine, backgroundColor: colors.green, fill: true, tension: .35, pointRadius: 2, pointHoverRadius: 4 },
        { label: 'Expenses', data: months.map(item => monthTotals(item.key).expenses), borderColor: colors.orange.replace('0.66', '1').replace('0.68', '1'), backgroundColor: 'transparent', fill: false, tension: .35, pointRadius: 2, pointHoverRadius: 4 }
      ] },
      options: chartOptions(colors, { legend: true, yFormat: true })
    });
    replaceChart('savings-chart', {
      type: 'bar',
      data: { labels: months.map(item => item.label), datasets: [{
        label: 'Savings',
        data: months.map(item => monthTotals(item.key).savings),
        backgroundColor: months.map(item => monthTotals(item.key).savings < 0 ? 'rgba(237,141,130,.72)' : colors.green),
        borderRadius: 4,
        maxBarThickness: 20
      }] },
      options: chartOptions(colors, { legend: false, yFormat: true })
    });
    const weekDays = Array.from({ length: 7 }, (_, index) => {
      const date = new Date();
      date.setHours(0, 0, 0, 0);
      date.setDate(date.getDate() - (6 - index));
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      const spent = totalFor(state.transactions.filter(tx => tx.type === 'expense' && tx.date === key));
      return { label: new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(date), spent };
    });
    replaceChart('weekly-spending-chart', {
      type: 'bar',
      data: { labels: weekDays.map(item => item.label), datasets: [{
        label: 'Expenses',
        data: weekDays.map(item => item.spent),
        backgroundColor: colors.green,
        borderRadius: 4,
        maxBarThickness: 24
      }] },
      options: chartOptions(colors, { legend: false, yFormat: true })
    });
    const categories = Object.entries(groupByCategory(txForMonth(currentMonthKey(), 'expense'))).sort((a, b) => b[1] - a[1]);
    const max = categories[0]?.[1] || 0;
    $('#analytics-categories').innerHTML = categories.length ? categories.map(([name, amount], index) => `
      <div class="analytics-category-row"><span><i style="display:inline-block;width:7px;height:7px;margin-right:6px;border-radius:50%;background:${CATEGORY_COLORS[index % CATEGORY_COLORS.length]}"></i>${escapeHTML(name)}</span><strong>${formatMoney(amount)}</strong><div class="progress-track"><span style="width:${max ? amount / max * 100 : 0}%;background:${CATEGORY_COLORS[index % CATEGORY_COLORS.length]}"></span></div></div>`).join('')
      : '<div class="empty-inline">No category spending recorded this month.</div>';
    const health = calculateHealth(current, populatedMonths);
    $('#health-score').textContent = `${health.score}/100`;
    $('#health-description').textContent = health.description;
    $('#health-factors').innerHTML = health.factors.map(item => `<div class="health-factor ${item.good ? '' : 'needs-attention'}"><i data-lucide="${item.good ? 'circle-check' : 'circle-alert'}"></i><span>${escapeHTML(item.text)}</span></div>`).join('');
    $('#health-factors').insertAdjacentHTML('beforeend', `<div class="health-factor"><i data-lucide="trending-down"></i><span>${worst ? `${worst.label} was your highest spending month at ${formatMoney(worst.expenses)}.` : 'Highest spending month will appear as you add activity.'}</span></div>`);
    $('#health-factors').insertAdjacentHTML('beforeend', `<div class="health-factor"><i data-lucide="arrow-down-right"></i><span>${lowest ? `${lowest.label} was your lowest spending month at ${formatMoney(lowest.expenses)}.` : 'Lowest spending month will appear as you add activity.'}</span></div>`);
    createIcons();
  }

  function calculateHealth(current, months) {
    const factors = [];
    let score = 0;
    const rate = current.income ? current.savings / current.income * 100 : null;
    if (rate === null) {
      factors.push({ good: false, text: 'Track income to calculate your savings rate.' });
    } else {
      const good = rate >= 20;
      score += Math.min(40, Math.max(0, rate) * 2);
      factors.push({ good, text: good ? `Savings rate is ${formatPercent(rate)} — a healthy amount of income retained.` : `Savings rate is ${formatPercent(rate)}. A 20% target can be a useful starting point.` });
    }
    const budget = Number(state.budget.overall) || 0;
    if (budget) {
      const good = current.expenses <= budget;
      score += good ? 30 : 8;
      factors.push({ good, text: good ? 'Monthly expenses are within your overall budget.' : 'Monthly expenses have exceeded your overall budget.' });
    } else {
      factors.push({ good: false, text: 'Set an overall budget for another helpful check-in.' });
    }
    if (state.goals.length) {
      const avg = state.goals.reduce((sum, goal) => sum + Math.min(1, goal.saved / goal.target), 0) / state.goals.length;
      score += Math.round(avg * 30);
      factors.push({ good: avg >= .25, text: `You have ${state.goals.length} savings goal${state.goals.length === 1 ? '' : 's'} with ${formatPercent(avg * 100)} average progress.` });
    } else {
      factors.push({ good: false, text: 'Create a savings goal to give your money a direction.' });
    }
    const hasData = current.income > 0 || current.expenses > 0 || months.length > 0;
    const capped = Math.round(Math.min(100, score));
    return {
      score: hasData ? capped : 0,
      factors,
      description: !hasData
        ? 'Add a few transactions to see a personalized snapshot of your financial health.'
        : capped >= 70 ? 'You’re building thoughtful money habits. Keep checking in and adjusting as life changes.'
          : capped >= 40 ? 'You have some positive foundations. A few small adjustments can help create more breathing room.'
            : 'A clear picture is the first step. Track activity, choose a budget, and build from there.'
    };
  }

  function saveProfile(event) {
    event.preventDefault();
    const name = $('#display-name').value.trim();
    if (!name || name.length > 40) {
      notify('Enter a display name up to 40 characters.', 'error');
      return;
    }
    const previous = state.profile.name;
    state.profile.name = name;
    if (!persist()) {
      state.profile.name = previous;
      return;
    }
    setGreeting();
    notify('Profile saved.');
  }

  function saveFinancePreferences(event) {
    event.preventDefault();
    const currency = $('#currency-select').value;
    const opening = Number($('#opening-balance').value);
    const assetsValue = $('#assets-value').value;
    const liabilitiesValue = $('#liabilities-value').value;
    const assets = assetsValue === '' ? null : Number(assetsValue);
    const liabilities = liabilitiesValue === '' ? null : Number(liabilitiesValue);
    if (!['INR', 'USD', 'EUR'].includes(currency) || !Number.isFinite(opening) || opening < 0 ||
      (assets !== null && (!Number.isFinite(assets) || assets < 0)) ||
      (liabilities !== null && (!Number.isFinite(liabilities) || liabilities < 0))) {
      notify('Use valid, non-negative financial amounts.', 'error');
      return;
    }
    if ((assets === null) !== (liabilities === null)) {
      notify('Enter both assets and liabilities to calculate net worth, or leave both blank.', 'error');
      return;
    }
    const previous = { ...state.profile };
    state.profile.currency = currency;
    state.profile.openingBalance = opening;
    state.profile.assets = assets;
    state.profile.liabilities = liabilities;
    if (!persist()) {
      state.profile = previous;
      return;
    }
    renderAll();
    notify('Financial preferences saved.');
  }

  function hydrateSettings() {
    $('#display-name').value = state.profile.name || '';
    $('#currency-select').value = state.profile.currency || 'INR';
    $('#opening-balance').value = Number(state.profile.openingBalance) || '';
    $('#assets-value').value = state.profile.assets ?? '';
    $('#liabilities-value').value = state.profile.liabilities ?? '';
    renderThemeChoices();
  }

  function setGreeting() {
    const hour = new Date().getHours();
    const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const firstName = (state.profile.name || 'there').trim().split(/\s+/)[0];
    $('#greeting-title').innerHTML = `${greeting}, ${escapeHTML(firstName)}<span class="heading-dot">.</span>`;
    $('#sidebar-name').textContent = state.profile.name || 'Your account';
    $('#sidebar-avatar').textContent = (state.profile.name || 'A').trim().charAt(0).toUpperCase();
  }

  function exportTransactions() {
    const headers = ['Name', 'Type', 'Amount', 'Currency', 'Category', 'Date', 'Payment method', 'Description'];
    const rows = state.transactions
      .slice()
      .sort((a, b) => a.date.localeCompare(b.date))
      .map(tx => [tx.name, tx.type, tx.amount, state.profile.currency, tx.category, tx.date, tx.method, tx.description || '']);
    const csv = [headers, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n');
    const blob = new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `monetra-transactions-${todayISO()}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    notify('Your CSV export is ready.');
  }

  function csvCell(value) {
    let safe = String(value);
    if (/^[\s]*[=+\-@\t\r]/.test(safe)) safe = `'${safe}`;
    safe = safe.replace(/"/g, '""');
    return /[",\r\n]/.test(safe) ? `"${safe}"` : safe;
  }

  function resetData() {
    if (!window.confirm('Reset all MONETRA data on this device? Your transactions, budgets, goals, and profile will be permanently deleted.')) return;
    const previous = state;
    state = emptyState();
    if (!persist()) {
      state = previous;
      return;
    }
    document.documentElement.dataset.theme = state.profile.theme;
    hydrateSettings();
    renderAll();
    setGreeting();
    notify('Your local data has been reset.');
  }

  function notifications() {
    const current = monthTotals(currentMonthKey());
    const messages = [];
    const limit = Number(state.budget.overall) || 0;
    if (limit > 0 && current.expenses >= limit) messages.push({ icon: 'triangle-alert', text: `Overall budget exceeded by ${formatMoney(current.expenses - limit)}.` });
    else if (limit > 0 && current.expenses >= limit * .8) messages.push({ icon: 'circle-alert', text: `You have used ${formatPercent(current.expenses / limit * 100)} of your monthly budget.` });
    for (const [category, categoryLimit] of Object.entries(state.budget.categories || {})) {
      const spent = groupByCategory(txForMonth(currentMonthKey(), 'expense'))[category] || 0;
      if (categoryLimit > 0 && spent >= categoryLimit * .8) {
        messages.push({ icon: 'wallet', text: `${category} budget is ${spent >= categoryLimit ? 'exceeded' : 'nearly reached'} (${formatMoney(spent)} of ${formatMoney(categoryLimit)}).` });
      }
    }
    const achieved = state.goals.filter(goal => goal.saved >= goal.target);
    achieved.forEach(goal => messages.push({ icon: 'trophy', text: `You reached your “${goal.name}” savings goal. Congratulations!` }));
    if (!messages.length) messages.push({ icon: 'sparkles', text: 'You’re all caught up. New budget and goal updates will appear here.' });
    return messages;
  }

  function toggleNotifications() {
    const popover = $('#notification-popover');
    popover.classList.toggle('hidden');
    $('#notification-content').innerHTML = notifications().map(item => `<div class="notification-item"><i data-lucide="${item.icon}"></i><span>${escapeHTML(item.text)}</span></div>`).join('');
    createIcons();
  }

  function renderAll() {
    setGreeting();
    $('#transaction-count').textContent = state.transactions.length;
    $$('.currency-code').forEach(element => element.textContent = state.profile.currency || 'INR');
    renderDashboardMetrics();
    renderDashboardCharts();
    renderRecentTransactions();
    renderTransactions();
    renderInsights();
    renderBudgets();
    renderGoals();
    renderAnalytics();
    createIcons();
  }

  function renderChartsForCurrentPage() {
    renderDashboardCharts();
    renderAnalytics();
  }

  init();
})();
