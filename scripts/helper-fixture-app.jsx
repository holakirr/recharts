export function createApp(React, api) {
  const { ComposedChart, Area, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, usePlotArea } = api;
  const data = [
    { name: 'A', uv: 12, pv: 18, amt: 25 },
    { name: 'B', uv: 23, pv: 29, amt: 32 },
    { name: 'C', uv: 17, pv: 22, amt: 27 },
  ];
  function Probe() {
    const plot = usePlotArea();
    return <text data-testid="plot-probe" data-ready={plot ? 'yes' : 'no'} x={20} y={20}>context</text>;
  }
  return function App() {
    const [hidden, setHidden] = React.useState(false);
    return (
      <ComposedChart width={640} height={360} data={data}>
        <CartesianGrid />
        <XAxis dataKey="name" />
        <YAxis />
        <Area dataKey="uv" isAnimationActive={false} />
        <Bar dataKey="pv" name="pv" hide={hidden} isAnimationActive={false} />
        <Line dataKey="amt" isAnimationActive={false} />
        <Tooltip isAnimationActive={false} />
        <Legend onClick={entry => { if (entry.dataKey === 'pv') setHidden(value => !value); }} />
        <Probe />
      </ComposedChart>
    );
  };
}
