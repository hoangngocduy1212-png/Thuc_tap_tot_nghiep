import hcmBoundaryFeature from '../data/hcm-boundary.json';

type Position = [number, number];
type PolygonGeometry = { type: 'Polygon'; coordinates: Position[][] };
type MultiPolygonGeometry = { type: 'MultiPolygon'; coordinates: Position[][][] };
type BoundaryGeometry = PolygonGeometry | MultiPolygonGeometry;

const cachedBoundary = (hcmBoundaryFeature as unknown as { geometry: BoundaryGeometry }).geometry;

function getHcmBoundary(): BoundaryGeometry {
	return cachedBoundary;
}

function pointOnSegment(point: Position, start: Position, end: Position): boolean {
	const lengthSquared = (end[0] - start[0]) ** 2 + (end[1] - start[1]) ** 2;
	if (lengthSquared === 0) {
		return Math.abs(point[0] - start[0]) <= 1e-10 && Math.abs(point[1] - start[1]) <= 1e-10;
	}
	const cross = (point[1] - start[1]) * (end[0] - start[0]) - (point[0] - start[0]) * (end[1] - start[1]);
	if (Math.abs(cross) > 1e-10) return false;
	const dot = (point[0] - start[0]) * (end[0] - start[0]) + (point[1] - start[1]) * (end[1] - start[1]);
	return dot >= 0 && dot <= lengthSquared;
}

function pointInRing(point: Position, ring: Position[]): boolean {
	let inside = false;
	for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
		const start = ring[previous];
		const end = ring[index];
		if (pointOnSegment(point, start, end)) return true;
		if ((start[1] > point[1]) !== (end[1] > point[1])) {
			const crossingLongitude = ((end[0] - start[0]) * (point[1] - start[1])) / (end[1] - start[1]) + start[0];
			if (point[0] < crossingLongitude) inside = !inside;
		}
	}
	return inside;
}

function pointInPolygon(point: Position, rings: Position[][]): boolean {
	return rings.length > 0 && pointInRing(point, rings[0]) && !rings.slice(1).some((hole) => pointInRing(point, hole));
}

function pointInBoundary(point: Position, boundary: BoundaryGeometry): boolean {
	if (boundary.type === 'Polygon') return pointInPolygon(point, boundary.coordinates);
	return boundary.coordinates.some((polygon) => pointInPolygon(point, polygon));
}

/** Checks a WGS84 [longitude, latitude] coordinate against the committed OSM HCMC relation polygon. */
export function isInsideHcm(lng: number, lat: number): boolean {
	if (!Number.isFinite(lng) || !Number.isFinite(lat) || lng < -180 || lng > 180 || lat < -90 || lat > 90) {
		return false;
	}
	return pointInBoundary([lng, lat], getHcmBoundary());
}
