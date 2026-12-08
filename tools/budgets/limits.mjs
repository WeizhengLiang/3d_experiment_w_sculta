export function readLimits(markdown) {
  const rows = markdown.split('\n').map(line => line.split('|').map(cell => cell.trim()));
  function row(name) {
    const value = rows.find(cells => cells[1] === name)?.[2];
    if (!value) throw new Error(`Missing budget in docs/bar.md: ${name}`);
    return value;
  }
  function number(value, format) {
    const match = value.match(format);
    if (!match || !(Number(match[1]) > 0)) throw new Error(`Unrecognised budget in docs/bar.md: ${value}`);
    return Number(match[1]);
  }
  const title = row('First visit to the title');
  const case1 = row('First visit to play case 1');
  const bytes = value => number(value, /^≤\s*([\d.]+) MB transferred\b/) * 1_000_000;
  return { title: bytes(title), case1: bytes(case1), mbps: number(title, /\b([\d.]+) Mbps\b/) };
}

export function byteFailures(limits, bytes) {
  return ['title', 'case1'].filter(key => !(bytes[key] >= 0 && bytes[key] <= limits[key]));
}
