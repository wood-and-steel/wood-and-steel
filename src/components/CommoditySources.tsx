import React from "react";
import { commodities } from "../data";
import { formatCommodity } from "../rules/playerBoard";
import { CommodityIcon } from "./CommodityIcon";
import { CommodityMapButton } from "./CommodityMap";

/**
 * A sheet section listing the cities that supply a contract's commodity, with the map icon in
 * its right margin, centered on the heading and the list. `onClose` closes the sheet it's in,
 * for the map's Close button.
 */
export function CommoditySources({ commodity, onClose }: { commodity: string; onClose?: () => void }): React.ReactElement {
  const cities = commodities.get(commodity)?.cities ?? [];
  const heading = `${formatCommodity(commodity)} · Available in:`;
  return (
    <section className="commoditySources" aria-label={heading}>
      <div className="sheet__subhead commoditySources__heading">
        <CommodityIcon commodity={commodity} />
        <span>{heading}</span>
      </div>
      <p className="commoditySources__cities">{cities.length > 0 ? cities.join(", ") : "No city supplies it."}</p>
      {cities.length > 0 && <CommodityMapButton commodity={commodity} onClose={onClose} className="commoditySources__map" />}
    </section>
  );
}
