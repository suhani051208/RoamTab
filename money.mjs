// Monetary values are integer minor units (paise/cents), never floating point totals.
export function cents(value) {
  if (!/^\d{1,8}(\.\d{1,2})?$/.test(String(value))) throw Error('Enter a positive amount with at most 2 decimal places.');
  const [whole, fraction = ''] = String(value).split('.');
  const result = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (result <= 0) throw Error('Amount must be greater than zero.');
  return result;
}
export function split(total, ids, exact) {
  if (!Number.isSafeInteger(total) || total <= 0 || !ids.length || new Set(ids).size !== ids.length) throw Error('Choose participants and a valid amount.');
  if (exact) {
    const shares = ids.map(id => ({ id, amount: cents(exact[id]) }));
    if (shares.reduce((s, x) => s + x.amount, 0) !== total) throw Error('Exact shares must add up to the expense total.');
    return shares;
  }
  const base = Math.floor(total / ids.length), remainder = total % ids.length;
  return ids.map((id, i) => ({ id, amount: base + (i < remainder ? 1 : 0) }));
}
export function eligible(member, at) {
  return at >= member.joinedAt && (!member.leftAt || at < member.leftAt);
}
export function analyze(trip) {
  const people = trip.members.map(m => ({ id: m.id, name: m.name, paid: 0, consumed: 0, net: 0 }));
  const byId = Object.fromEntries(people.map(p => [p.id, p]));
  const categories = {}, days = {};
  for (const e of trip.expenses) {
    byId[e.payer].paid += e.amount;
    for (const s of e.shares) byId[s.id].consumed += s.amount;
    categories[e.category] = (categories[e.category] || 0) + e.amount;
    const day = e.at.slice(0, 10); days[day] = (days[day] || 0) + e.amount;
  }
  people.forEach(p => { p.net = p.paid - p.consumed; });
  return { people, categories, days, total: people.reduce((s, p) => s + p.paid, 0), payments: settle(people) };
}
// Exact search: settle one nonzero balance with each possible opposite balance.
// Worst case exponential; appropriate for small student-demo groups (max 10).
export function settle(people) {
  const entries = people.filter(p => p.net).map(p => ({ id: p.id, balance: p.net }));
  function search(index) {
    while (index < entries.length && entries[index].balance === 0) index++;
    if (index === entries.length) return [];
    const a = entries[index], original = a.balance;
    let best = null;
    const seen = new Set();
    for (let j = index + 1; j < entries.length; j++) {
      const b = entries[j], before = b.balance;
      if (before * original >= 0 || seen.has(before)) continue;
      seen.add(before);
      b.balance += original;
      const payment = original < 0 ? { from: a.id, to: b.id, amount: -original } : { from: b.id, to: a.id, amount: original };
      const candidate = [payment, ...search(index + 1)];
      b.balance = before;
      if (!best || candidate.length < best.length) best = candidate;
      if (before + original === 0) break;
    }
    return best || [];
  }
  // The optimal search can route money through intermediaries. Its connected
  // zero-sum groups can be settled directly, with no additional transactions.
  const plan = search(0), parent = new Map(entries.map(e => [e.id,e.id]));
  function find(id) { return parent.get(id) === id ? id : find(parent.get(id)); }
  for (const p of plan) parent.set(find(p.from),find(p.to));
  const groups = new Map();
  for (const p of people.filter(p => p.net)) { const key = find(p.id); if (!groups.has(key)) groups.set(key,[]); groups.get(key).push({...p}); }
  const direct = [];
  for (const group of groups.values()) {
    const debtors = group.filter(p => p.net < 0), creditors = group.filter(p => p.net > 0);
    let i = 0, j = 0;
    while (i < debtors.length && j < creditors.length) {
      const amount = Math.min(-debtors[i].net,creditors[j].net);
      direct.push({ from:debtors[i].id, to:creditors[j].id, amount });
      debtors[i].net += amount; creditors[j].net -= amount;
      if (!debtors[i].net) i++; if (!creditors[j].net) j++;
    }
  }
  return direct;
}
