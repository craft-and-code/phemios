import { geoArea, geoCentroid, geoOrthographic } from "d3-geo";
import type { Country, Point } from "./projection";

type Geometry = { type: "MultiPolygon"; coordinates: number[][][][] };
const geometries = new WeakMap<Country, Geometry>();

/** Normalize the bundled small-country rings to D3's spherical winding, preserving holes and source bytes. */
export function countryGeometry(country: Country): Geometry {
  const cached = geometries.get(country);
  if (cached) return cached;
  const coordinates = country.polygons.map((polygon) =>
    polygon.map((ring, index) => {
      const points = ring.map(([longitude, latitude]) => [longitude, latitude]);
      const small = geoArea({ type: "Polygon", coordinates: [points] }) <= 2 * Math.PI;
      return small === (index === 0) ? points : points.reverse();
    }),
  );
  const geometry: Geometry = { type: "MultiPolygon", coordinates };
  geometries.set(country, geometry);
  return geometry;
}

/** Match the manual inverse/picking convention while clipping complete polygons at the visible horizon. */
export function globeProjection(center: Point, radius: number, offset: Point) {
  return geoOrthographic()
    .rotate([-center[0], -center[1]])
    .scale(radius)
    .translate([offset[0], offset[1]])
    .clipAngle(90)
    .precision(0.25);
}

/** Focus the largest connected territory, rather than the sea between distant islands. */
export function countryFocus(country: Country): Point {
  const polygons = countryGeometry(country).coordinates.map((coordinates) => ({
    type: "Polygon" as const,
    coordinates,
  }));
  const largest = polygons.reduce<(typeof polygons)[number] | undefined>(
    (current, polygon) => (!current || geoArea(polygon) > geoArea(current) ? polygon : current),
    undefined,
  );
  return geoCentroid(largest ?? countryGeometry(country));
}

const outlines = new WeakMap<Country, { type: "MultiLineString"; coordinates: number[][][] }>();
/** Polar closing edges belong to the filled polygon, not to its visible coastline. */
export function countryOutline(country: Country) {
  const cached = outlines.get(country);
  if (cached) return cached;
  const coordinates: number[][][] = [];
  for (const ring of countryGeometry(country).coordinates.flat()) {
    let line: number[][] = [];
    for (const point of ring) {
      if (Math.abs(point[1]!) === 90) {
        if (line.length > 1) coordinates.push(line);
        line = [];
      } else line.push(point);
    }
    if (line.length > 1) coordinates.push(line);
  }
  const outline = { type: "MultiLineString" as const, coordinates };
  outlines.set(country, outline);
  return outline;
}
