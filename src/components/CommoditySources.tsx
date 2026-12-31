import React from "react";
import { commodities } from "../data";
import type { MapTrackOwner } from "../map/MapTrack";
import { formatCommodity } from "../rules/playerBoard";
import { CommodityIcon } from "./CommodityIcon";
import { CommodityMapButton } from "./CommodityMap";

/**
 * A sheet section listing the cities that supply a contract's commodity, with the map icon in
 * its right margin, centered on the heading and the list.
 */
export function CommoditySources({ commodity, mine }: { commodity: string; mine?: MapTrackOwner }): React.ReactElement {
  const cities = commodities.get(commodity)?.cities ?? [];
  const heading = `${formatCommodity(commodity)} · Available in:`;
  const headingId = React.useId();
  return (
    <div className="commoditySources" role="group" aria-labelledby={headingId}>
      <h3 className="sheet__subhead commoditySources__heading" id={headingId}>
        <CommodityIcon commodity={commodity} />
        <span>{heading}</span>
      </h3>
      <p className="commoditySources__cities">{cities.length > 0 ? cities.join(", ") : "No city supplies it."}</p>
      {cities.length > 0 && <CommodityMapButton commodity={commodity} mine={mine} className="commoditySources__map" />}
    </div>
  );
}
