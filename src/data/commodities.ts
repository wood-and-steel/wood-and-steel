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
}

export const commodities = new Map<string, Commodity>([
  [ "aluminum", { "regions": ["NE"], "cities": ["Portland ME"] } ],
  [ "bauxite", { "regions": ["SC"], "cities": ["Memphis"] } ],
  [ "cattle", { "regions": ["NC", "NW", "SC"], "cities": ["Kansas City", "Omaha", "Thunder Bay", "Winnipeg"], "monopolyChance": 0.4 } ],
  [ "coal", { "regions": ["NC", "NE", "NW", "SC", "SE"], "cities": ["Atlanta", "Butte", "Calgary", "Chicago", "Cincinnati", "Pittsburgh"], "monopolyChance": 0.6 } ],
  [ "copper", { "regions": ["NW", "SW"], "cities": ["Boise", "Calgary", "Flagstaff", "Phoenix"], "monopolyChance": 0.4 } ],
  [ "cotton", { "regions": ["SC", "SE"], "cities": ["Atlanta", "Charleston", "Dallas"], "monopolyChance": 0.4 } ],
  [ "fish", { "regions": ["NW", "SC"], "cities": ["New Orleans", "Seattle", "Vancouver"], "monopolyChance": 0.4 } ],
  [ "fruit", { "regions": ["SE", "SW"], "cities": ["Los Angeles", "San Diego", "Tampa"], "monopolyChance": 0.4 } ],
  [ "grain", { "regions": ["NC", "NW", "SC"], "cities": ["Des Moines", "Kansas City", "Minneapolis", "Omaha", "Winnipeg"], "monopolyChance": 0.5 } ],
  [ "imports", { "regions": ["NE", "SW"], "cities": ["Los Angeles", "New York", "Philadelphia", "Quebec City", "San Francisco"], "monopolyChance": 0.5 } ],
  [ "iron ore", { "regions": ["NC", "SW"], "cities": ["Duluth", "Minneapolis", "Salt Lake City", "Thunder Bay"], "monopolyChance": 0.4 } ],
  [ "lead", { "regions": ["NW", "SW"], "cities": ["Butte", "Calgary", "Denver", "Regina"], "monopolyChance": 0.4 } ],
  [ "machinery", { "regions": ["NC", "NE"], "cities": ["Boston", "Chicago", "Detroit", "Milwaukee", "Syracuse", "Toronto"], "monopolyChance": 0.6 } ],
  [ "nickel", { "regions": ["NC", "NW"], "cities": ["Regina", "Sudbury"], "monopolyChance": 0.4 } ],
  [ "oil", { "regions": ["SC"], "cities": ["Dallas", "Houston", "Oklahoma City"] } ],
  [ "pork", { "regions": ["NC", "SC"], "cities": ["Des Moines", "Fargo", "Minneapolis"] } ],
  [ "precious metals", { "regions": ["NW", "SW"], "cities": ["San Francisco", "Vancouver"] } ],
  [ "rice", { "regions": ["SC"], "cities": ["Houston", "New Orleans"] } ],
  [ "sheep", { "regions": ["NW", "SW"], "cities": ["Butte", "Denver", "Salt Lake City"], "monopolyChance": 0.4 } ],
  [ "steel", { "regions": ["NE", "SE"], "cities": ["Birmingham", "Pittsburgh"] } ],
  [ "textiles", { "regions": ["SE"], "cities": ["Atlanta", "Raleigh", "Savannah", "Tallahassee"], "monopolyChance": 0.4 } ],
  [ "tobacco", { "regions": ["SE"], "cities": ["Charleston", "Norfolk", "Raleigh"] } ],
  [ "tourists", { "regions": ["NC", "NE"], "cities": ["Chicago", "New York", "Philadelphia"], "monopolyChance": 0.4 } ],
  [ "wine", { "regions": ["NW", "SW"], "cities": ["Los Angeles", "San Francisco", "Spokane"], "monopolyChance": 0.4 } ],
  [ "wood", { "regions": ["NE", "NW"], "cities": ["Ottawa", "Portland ME", "Portland OR", "Quebec City", "Seattle", "Vancouver"], "monopolyChance": 0.6 } ]
]);
