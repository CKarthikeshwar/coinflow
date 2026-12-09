import { fireEvent, render } from '@testing-library/react-native';

import { DailyChart } from './daily-chart';

it('shows the empty state when the series is empty', async () => {
  const { getByText } = await render(<DailyChart series={[]} yMax={1} mean={0} />);
  expect(getByText('Nothing recorded for this period.')).toBeTruthy();
});

it('shows the "avg" figure on the title line, with the previous period beside it (CR-27)', async () => {
  const series = [
    { dayStartMs: 1, amountMinor: 10000 },
    { dayStartMs: 2, amountMinor: 20000 },
  ];
  const { getByText } = await render(
    <DailyChart series={series} yMax={20000} mean={15000} previousMean={14267} previousLabel="Last month" />,
  );
  expect(getByText('avg ₹150')).toBeTruthy();
  expect(getByText(/Last month ₹142\.67/)).toBeTruthy();
});

it('leaves the comparison out when the previous period has no data', async () => {
  const series = [{ dayStartMs: 1, amountMinor: 10000 }];
  const { queryByText } = await render(<DailyChart series={series} yMax={10000} mean={10000} previousMean={null} />);
  expect(queryByText(/Last month/)).toBeNull();
});

it('shows the first and last day under the graph and an optional note', async () => {
  const series = [
    { dayStartMs: new Date(2026, 9, 1).getTime(), amountMinor: 100 },
    { dayStartMs: new Date(2026, 9, 27).getTime(), amountMinor: 100 },
  ];
  const { getByText } = await render(<DailyChart series={series} yMax={100} mean={100} note="Canara only" />);
  expect(getByText('1 Oct')).toBeTruthy();
  expect(getByText('27 Oct')).toBeTruthy();
  expect(getByText('Canara only')).toBeTruthy();
});

it('renders the "Day by day" title', async () => {
  const series = [{ dayStartMs: 1, amountMinor: 100 }];
  const { getByText } = await render(<DailyChart series={series} yMax={100} mean={100} />);
  expect(getByText('Day by day')).toBeTruthy();
});

it('labels an outlier day (above yMax) with its real amount, not the clipped one', async () => {
  const series = [
    { dayStartMs: 1, amountMinor: 100 }, // ₹1 — within range
    { dayStartMs: 2, amountMinor: 100 }, // ₹1 — within range
    { dayStartMs: 3, amountMinor: 10000 }, // ₹100 — the outlier, well above yMax (₹2)
  ];
  const { getAllByTestId } = await render(<DailyChart series={series} yMax={200} mean={3400} />);
  // Only the one outlier day gets an inline SVG label — the two in-range days get none.
  const labels = getAllByTestId(/^outlier-label-/);
  expect(labels).toHaveLength(1);
  // `<Text>` (react-native-svg) wraps its string child in an internal `<TSpan>` element.
  expect(labels[0].props.children.props.children).toBe('₹100');
});

it('does not render any outlier label when nothing exceeds yMax', async () => {
  const series = [
    { dayStartMs: 1, amountMinor: 50 },
    { dayStartMs: 2, amountMinor: 80 },
  ];
  const { queryAllByTestId } = await render(<DailyChart series={series} yMax={100} mean={65} />);
  expect(queryAllByTestId(/^outlier-label-/)).toHaveLength(0);
});

describe('tap a day to read it (CR-31)', () => {
  const day = (d: number) => new Date(2026, 9, d).getTime();
  const series = [
    { dayStartMs: day(1), amountMinor: 10_000 },
    { dayStartMs: day(2), amountMinor: 0 },
    { dayStartMs: day(3), amountMinor: 500_000 }, // above yMax
  ];

  it('swaps the average for the picked day and puts it back when the same day is tapped again', async () => {
    const { getByTestId, getByText, queryByText } = await render(<DailyChart series={series} yMax={20_000} mean={170_000} />);
    const layer = getByTestId('daily-pick');
    await fireEvent(layer, 'responderGrant', { nativeEvent: { locationX: 0 } });
    expect(getByText('Thu 1 Oct · ₹100')).toBeTruthy();
    expect(queryByText(/^avg/)).toBeNull();
    await fireEvent(layer, 'responderRelease', { nativeEvent: {} });
    await fireEvent(layer, 'responderGrant', { nativeEvent: { locationX: 0 } });
    await fireEvent(layer, 'responderRelease', { nativeEvent: {} });
    expect(getByText('avg ₹1,700')).toBeTruthy();
  });

  it('shows a clipped day’s real amount and says it is above the graph', async () => {
    const { getByTestId, getByText } = await render(<DailyChart series={series} yMax={20_000} mean={170_000} />);
    await fireEvent(getByTestId('daily-pick'), 'responderGrant', { nativeEvent: { locationX: 320 } });
    expect(getByText('Sat 3 Oct · ₹5,000')).toBeTruthy();
    expect(getByText(/above the graph/)).toBeTruthy();
  });

  it('forgets the pick when the period changes', async () => {
    const { getByTestId, getByText, rerender } = await render(<DailyChart series={series} yMax={20_000} mean={170_000} />);
    await fireEvent(getByTestId('daily-pick'), 'responderGrant', { nativeEvent: { locationX: 0 } });
    await rerender(<DailyChart series={series.slice(0, 2)} yMax={20_000} mean={5_000} />);
    expect(getByText('avg ₹50')).toBeTruthy();
  });
});
