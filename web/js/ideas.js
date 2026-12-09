// Gift ideas, picked from the person's likes, within the budget, skipping what they avoid.
// Prices are rough, in the event's currency.
export const IDEAS = {
  Books: [['A bestselling thriller', 399], ['Personalised bookmark set', 249], ['Clip-on book light', 450]],
  Coffee: [['Cold brew coffee kit', 480], ['Single-origin coffee beans', 450], ['Pour-over filter set', 399]],
  Tea: [['Assorted green tea box', 349], ['Glass tea infuser bottle', 449], ['Masala chai gift tin', 299]],
  Plants: [['Succulent in a ceramic pot', 349], ['Money plant with stand', 399], ['Mini herb garden kit', 450]],
  Candles: [['Soy candle in a jar', 399], ['Set of tea-light holders', 299], ['Reed diffuser', 449]],
  Stationery: [['Hardbound dotted journal', 349], ['Set of brush pens', 299], ['Desk sticky-note kit', 199]],
  Cricket: [['Leather cricket ball', 399], ['Batting grip and tape set', 249], ['Cricket-themed keychain', 149]],
  'Board games': [['Pocket card game', 299], ['Travel chess set', 449], ['Word puzzle game', 399]],
  Music: [['Wired earphones', 449], ['Mini Bluetooth speaker', 499], ['Ukulele chord book', 249]],
  'Desk gadgets': [['Wireless mouse', 499], ['Cable organiser kit', 199], ['Phone stand', 249]],
  Chocolate: [['Dark chocolate sampler', 349], ['Hot chocolate mix tin', 299]],
  Fitness: [['Steel water bottle', 399], ['Resistance band set', 349], ['Yoga strap', 249]],
  Art: [['Watercolour pocket set', 399], ['Sketchbook and pencils', 349]]
};
const GENERIC = [['Personalised name mug', 299], ['Desk organiser', 399], ['Fridge magnet set', 199], ['Pocket diary', 249], ['Scented hand cream', 299]];
const SKIP = {
  Sweets: x => x.tag === 'Chocolate', 'More mugs': x => /mug/i.test(x.name), Caffeine: x => x.tag === 'Coffee' || /chai|tea box/i.test(x.name),
  'Strong scents': x => x.tag === 'Candles' || /scented/i.test(x.name), Plastic: x => /organiser kit|sticky-note/i.test(x.name)
};

export function ideasFor(wish, budget) {
  const likes = wish?.likes || [], avoid = wish?.avoid || [], bud = Number(budget) || Infinity;
  let pool = [];
  likes.forEach(l => (IDEAS[l] || []).forEach(([name, price]) => pool.push({ name, price, tag: l })));
  if (pool.length < 3) GENERIC.forEach(([name, price]) => pool.push({ name, price, tag: 'Everyone' }));
  return pool.filter(x => x.price <= bud && !avoid.some(a => SKIP[a] && SKIP[a](x)));
}
export const IDEA_COLORS = ['#d23a5a', '#1f7a4d', '#3b82c4', '#b7791f', '#7c3aed'];
