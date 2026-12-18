const CURATED_DISH_IMAGES: Array<[RegExp, string]> = [
  [/paneer|tikka|kadai|shahi|butter masala|palak/i, 'https://images.unsplash.com/photo-1565557623262-b51c2513a641?auto=format&fit=crop&w=320&q=80'],
  [/egg|omelette|bhurji|boiled/i, 'https://images.unsplash.com/photo-1525351484163-7529414344d8?auto=format&fit=crop&w=320&q=80'],
  [/manchurian|chilli|gobi|pakoda|spring roll|crispy/i, 'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=320&q=80'],
  [/biryani|pulao|fried rice|rice/i, 'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=320&q=80'],
  [/chicken|tandoori|afghani|kebab|wings/i, 'https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?auto=format&fit=crop&w=320&q=80'],
  [/pizza|margherita|pepperoni|farmhouse/i, 'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?auto=format&fit=crop&w=320&q=80'],
  [/burger|slider/i, 'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=320&q=80'],
  [/momo|dumpling|dimsum/i, 'https://images.unsplash.com/photo-1534422298391-e4f8c172dddb?auto=format&fit=crop&w=320&q=80'],
  [/noodle|chowmein|hakka|ramen/i, 'https://images.unsplash.com/photo-1585032226651-759b368d7246?auto=format&fit=crop&w=320&q=80'],
  [/pasta|penne|alfredo|arrabbiata|spaghetti/i, 'https://images.unsplash.com/photo-1621996346565-e3dbc646d9a9?auto=format&fit=crop&w=320&q=80'],
  [/sandwich|toast|sub|panini/i, 'https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=320&q=80'],
  [/fries|peri peri|nuggets|wedges/i, 'https://images.unsplash.com/photo-1573080496219-bb080dd4f877?auto=format&fit=crop&w=320&q=80'],
  [/coffee|espresso|latte|cappuccino|americano|mocha/i, 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=320&q=80'],
  [/chai|tea|masala tea|kulhad/i, 'https://images.unsplash.com/photo-1571934811356-5cc061b6821f?auto=format&fit=crop&w=320&q=80'],
  [/shake|smoothie|cold coffee|frappe|oreo/i, 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?auto=format&fit=crop&w=320&q=80'],
  [/mojito|cooler|lemonade|soda|mocktail|juice/i, 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=320&q=80'],
  [/naan|roti|paratha|kulcha|bread/i, 'https://images.unsplash.com/photo-1601050690597-df0568f70950?auto=format&fit=crop&w=320&q=80'],
  [/dal|makhani|tadka|rajma|chole/i, 'https://images.unsplash.com/photo-1546833999-b9f581a1996d?auto=format&fit=crop&w=320&q=80'],
  [/dosa|idli|uttapam|sambar|vada/i, 'https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=320&q=80'],
  [/cake|brownie|pastry|gulab jamun|dessert|ice cream/i, 'https://images.unsplash.com/photo-1551024601-bec78aea704b?auto=format&fit=crop&w=320&q=80'],
  [/roll|wrap|frankie|kathi|shawarma/i, 'https://images.unsplash.com/photo-1626700051175-6818013e1d4f?auto=format&fit=crop&w=320&q=80'],
  [/soup|manchow|tomato/i, 'https://images.unsplash.com/photo-1547592166-23ac45744acd?auto=format&fit=crop&w=320&q=80'],
];

export function buildAiDishImageUrl(dishName: string): string {
  const clean = dishName.trim();
  for (const [pattern, url] of CURATED_DISH_IMAGES) {
    if (pattern.test(clean)) return url;
  }
  return 'https://images.unsplash.com/photo-1585937421612-70a008356fbe?auto=format&fit=crop&w=320&q=80';
}

export function getDishImageUrl(dishName: string, imageUrl?: string | null): string {
  const explicit = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  if (explicit) return explicit;
  return buildAiDishImageUrl(dishName);
}
