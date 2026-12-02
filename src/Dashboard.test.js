import { render, screen, within } from '@testing-library/react';
import Dashboard from './Dashboard';

afterEach(() => {
  jest.restoreAllMocks();
});

test('counts people with multiple matching Emirates ID records as repeat visitors', async () => {
  jest.spyOn(global, 'fetch').mockResolvedValue({
    json: async () => ({
      success: true,
      visitors: [
        { _id: '1', emiratesId: '784-1234-1234567-1' },
        { _id: '2', emiratesId: '784123412345671' },
        { _id: '3', emiratesId: '784-9876-1234567-2' },
        { _id: '4', emiratesId: '' },
      ],
    }),
  });

  render(<Dashboard />);

  const repeatCard = (await screen.findByText('Repeat visitors')).closest('.stat-card');
  expect(await within(repeatCard).findByText('1')).toBeInTheDocument();
  expect(within(repeatCard).getByText('Visitors with multiple visits')).toBeInTheDocument();

  const uniqueCard = screen.getByText('Unique visitors', { selector: '.stat-label' }).closest('.stat-card');
  expect(within(uniqueCard).getByText('2')).toBeInTheDocument();
});

test('charts distinct and returning IDs using earlier visits, including outside the chart period', async () => {
  const now = new Date();
  const dateMonthsAgo = (months) =>
    new Date(now.getFullYear(), now.getMonth() - months, 15, 12).toISOString();
  const currentMonth = now.toLocaleDateString('en-US', { month: 'short' });
  jest.spyOn(global, 'fetch').mockResolvedValue({
    json: async () => ({
      success: true,
      visitors: [
        { _id: '1', emiratesId: '784-1234-1234567-1', createdAt: dateMonthsAgo(7) },
        { _id: '2', emiratesId: '784123412345671', createdAt: dateMonthsAgo(0) },
        { _id: '3', emiratesId: '784-9876-1234567-2', createdAt: dateMonthsAgo(0) },
        { _id: '4', emiratesId: '784-9876-1234567-2', createdAt: dateMonthsAgo(0) },
        { _id: '5', emiratesId: '', createdAt: dateMonthsAgo(0) },
      ],
    }),
  });

  render(<Dashboard />);

  expect(await screen.findByRole('img', {
    name: new RegExp(`${currentMonth}: 4 records, 2 unique IDs, 2 returning IDs`),
  })).toBeInTheDocument();
  expect(screen.getByText('Unique IDs', { selector: '.line-chart-legend span' })).toBeInTheDocument();
  expect(screen.getByText('Returning IDs', { selector: '.line-chart-legend span' })).toBeInTheDocument();
  const chartTable = screen.getByRole('table', { name: 'Monthly registration chart values' });
  const rows = within(chartTable).getAllByRole('row');
  expect(within(rows[1]).getAllByRole('cell')[5]).toHaveTextContent('4');
  expect(within(rows[2]).getAllByRole('cell')[5]).toHaveTextContent('2');
  expect(within(rows[3]).getAllByRole('cell')[5]).toHaveTextContent('2');
});
