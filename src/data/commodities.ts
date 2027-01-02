/**
 * Commodity record: regions and cities that supply the commodity.
 */
export interface Commodity {
  regions: string[];
  cities: string[];
  /**
   * Chance (0–1) that a Commodities Exchange holder's private contract offer uses this commodity
   * when it could: 0.4 for up to 4 supplying cities, 0.5 for 5, 0.6 for 6. Undefined for a commodity
   * that can't have an Exchange (the ones not in MONOPOLY_TIES, src/rules/rulesData.ts).
   */
  monopolyChance?: number;
  /** What the app calls its Commodities Exchange on the Buy button. Given for every commodity, even those that can't have one now. */
  exchangeName: string;
}

export const commodities = new Map<string, Commodity>([
  [ "aluminum", { "regions": ["NE"], "cities": ["Portland ME"], "exchangeName": "Aluminum Exchange" } ],
  [ "bauxite", { "regions": ["SC"], "cities": ["Memphis"], "exchangeName": "Bauxite Exchange" } ],
  [ "cattle", { "regions": ["NC", "NW", "SC"], "cities": ["Kansas City", "Omaha", "Thunder Bay", "Winnipeg"], "monopolyChance": 0.4, "exchangeName": "Cattle Exchange" } ],
  [ "coal", { "regions": ["NC", "NE", "NW", "SC", "SE"], "cities": ["Atlanta", "Butte", "Calgary", "Chicago", "Cincinnati", "Pittsburgh"], "monopolyChance": 0.6, "exchangeName": "Coal Exchange" } ],
  [ "copper", { "regions": ["NW", "SW"], "cities": ["Boise", "Calgary", "Flagstaff", "Phoenix"], "monopolyChance": 0.4, "exchangeName": "Copper Exchange" } ],
  [ "cotton", { "regions": ["SC", "SE"], "cities": ["Atlanta", "Charleston", "Dallas"], "monopolyChance": 0.4, "exchangeName": "Cotton Exchange" } ],
  [ "fish", { "regions": ["NW", "SC"], "cities": ["New Orleans", "Seattle", "Vancouver"], "monopolyChance": 0.4, "exchangeName": "Fish Exchange" } ],
  [ "fruit", { "regions": ["SE", "SW"], "cities": ["Los Angeles", "San Diego", "Tampa"], "monopolyChance": 0.4, "exchangeName": "Fruit Exchange" } ],
  [ "grain", { "regions": ["NC", "NW", "SC"], "cities": ["Des Moines", "Kansas City", "Minneapolis", "Omaha", "Winnipeg"], "monopolyChance": 0.5, "exchangeName": "Grain Exchange" } ],
  [ "imports", { "regions": ["NE", "SW"], "cities": ["Los Angeles", "New York", "Philadelphia", "Quebec City", "San Francisco"], "monopolyChance": 0.5, "exchangeName": "Import Exchange" } ],
  [ "iron ore", { "regions": ["NC", "SW"], "cities": ["Duluth", "Minneapolis", "Salt Lake City", "Thunder Bay"], "monopolyChance": 0.4, "exchangeName": "Iron Ore Exchange" } ],
  [ "lead", { "regions": ["NW", "SW"], "cities": ["Butte", "Calgary", "Denver", "Regina"], "monopolyChance": 0.4, "exchangeName": "Lead Exchange" } ],
  [ "machinery", { "regions": ["NC", "NE"], "cities": ["Boston", "Chicago", "Detroit", "Milwaukee", "Syracuse", "Toronto"], "monopolyChance": 0.6, "exchangeName": "Machinery Exchange" } ],
  [ "nickel", { "regions": ["NC", "NW"], "cities": ["Regina", "Sudbury"], "monopolyChance": 0.4, "exchangeName": "Nickel Exchange" } ],
  [ "oil", { "regions": ["SC"], "cities": ["Dallas", "Houston", "Oklahoma City"], "exchangeName": "Oil Exchange" } ],
  [ "pork", { "regions": ["NC", "SC"], "cities": ["Des Moines", "Fargo", "Minneapolis"], "exchangeName": "Pork Exchange" } ],
  [ "precious metals", { "regions": ["NW", "SW"], "cities": ["San Francisco", "Vancouver"], "exchangeName": "Precious Metal Exchange" } ],
  [ "rice", { "regions": ["SC"], "cities": ["Houston", "New Orleans"], "exchangeName": "Rice Exchange" } ],
  [ "sheep", { "regions": ["NW", "SW"], "cities": ["Butte", "Denver", "Salt Lake City"], "monopolyChance": 0.4, "exchangeName": "Sheep Exchange" } ],
  [ "steel", { "regions": ["NE", "SE"], "cities": ["Birmingham", "Pittsburgh"], "exchangeName": "Steel Exchange" } ],
  [ "textiles", { "regions": ["SE"], "cities": ["Atlanta", "Raleigh", "Savannah", "Tallahassee"], "monopolyChance": 0.4, "exchangeName": "Textile Exchange" } ],
  [ "tobacco", { "regions": ["SE"], "cities": ["Charleston", "Norfolk", "Raleigh"], "exchangeName": "Tobacco Exchange" } ],
  [ "tourists", { "regions": ["NC", "NE"], "cities": ["Chicago", "New York", "Philadelphia"], "monopolyChance": 0.4, "exchangeName": "Tourism Exchange" } ],
  [ "wine", { "regions": ["NW", "SW"], "cities": ["Los Angeles", "San Francisco", "Spokane"], "monopolyChance": 0.4, "exchangeName": "Wine Exchange" } ],
  [ "wood", { "regions": ["NE", "NW"], "cities": ["Ottawa", "Portland ME", "Portland OR", "Quebec City", "Seattle", "Vancouver"], "monopolyChance": 0.6, "exchangeName": "Wood Exchange" } ]
]);
