import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import mongoose from 'mongoose';
import type { Types } from 'mongoose';
import { AMENITY_TYPE_DEFINITIONS } from '../src/constants/amenities';
import { AMENITY_SOURCE } from '../src/constants/statuses';
import { Amenity } from '../src/modules/amenities/amenity.model';
import { AmenityType } from '../src/modules/amenities/amenityType.model';

const OSM_RELATION_ID = 1_973_756;
const OVERPASS_AREA_ID = 3_600_000_000 + OSM_RELATION_ID;
const NOMINATIM_LOOKUP_URL = `https://nominatim.openstreetmap.org/lookup?osm_ids=R${OSM_RELATION_ID}&format=jsonv2&polygon_geojson=1`;
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const CACHE_DIRECTORY = resolve(process.cwd(), 'scripts', 'data', 'osm-cache');
const REQUEST_TIMEOUT_MS = 120_000;
const INTER_QUERY_DELAY_MS = 2_500;
const BATCH_SIZE = 50;
const OSM_SOURCE = AMENITY_SOURCE[0];

const OSM_AMENITY_TYPES = AMENITY_TYPE_DEFINITIONS;

type OsmElementType = 'node' | 'way' | 'relation';
type Position = [number, number];
type PolygonGeometry = { type: 'Polygon'; coordinates: Position[][] };
type MultiPolygonGeometry = { type: 'MultiPolygon'; coordinates: Position[][][] };
type BoundaryGeometry = PolygonGeometry | MultiPolygonGeometry;

interface OsmElement {
	type: OsmElementType;
	id: number;
	lat?: number;
	lon?: number;
	center?: { lat: number; lon: number };
	tags?: Record<string, string>;
}

interface OverpassResponse {
	elements: OsmElement[];
	remark?: string;
}

export interface OsmAmenityPoint {
	osmId: string;
	name: string | null;
	location: { type: 'Point'; coordinates: Position };
}

interface NominatimBoundary {
	osm_type: string;
	osm_id: number;
	name: string;
	geojson?: BoundaryGeometry;
}

interface ImportCounts {
	added: number;
	updated: number;
	skipped: number;
}

interface PreparedElements {
	points: OsmAmenityPoint[];
	outsideBoundary: string[];
	invalid: number;
}

function delay(milliseconds: number): Promise<void> {
	return new Promise((resolveDelay) => setTimeout(resolveDelay, milliseconds));
}

async function requestJson<T>(url: string, init: RequestInit = {}): Promise<T> {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
	try {
		const response = await fetch(url, {
			...init,
			signal: controller.signal,
			headers: {
				'User-Agent': 'Vinrent/0.1 (OpenStreetMap amenities import)',
				...init.headers,
			},
		});
		if (!response.ok) throw new Error(`HTTP ${response.status}`);
		return (await response.json()) as T;
	} finally {
		clearTimeout(timeout);
	}
}

async function loadBoundaryGeometry(): Promise<BoundaryGeometry> {
	await mkdir(CACHE_DIRECTORY, { recursive: true });
	const cachePath = resolve(CACHE_DIRECTORY, `boundary-${OSM_RELATION_ID}.json`);

	try {
		const cached = JSON.parse(await readFile(cachePath, 'utf8')) as NominatimBoundary;
		if (
			cached.osm_type === 'relation' &&
			cached.osm_id === OSM_RELATION_ID &&
			cached.name === 'Thành phố Hồ Chí Minh' &&
			cached.geojson
		) {
			return cached.geojson;
		}
	} catch {
		// Missing or malformed cache is refreshed from Nominatim.
	}

	const result = await requestJson<NominatimBoundary[]>(NOMINATIM_LOOKUP_URL);
	const boundary = result.find(
		(item) => item.osm_type === 'relation' && item.osm_id === OSM_RELATION_ID && item.name === 'Thành phố Hồ Chí Minh',
	);
	if (!boundary?.geojson || !['Polygon', 'MultiPolygon'].includes(boundary.geojson.type)) {
		throw new Error(`Nominatim did not return the verified Ho Chi Minh City relation ${OSM_RELATION_ID}`);
	}
	await writeFile(cachePath, JSON.stringify(boundary));
	return boundary.geojson;
}

function pointOnSegment(point: Position, start: Position, end: Position): boolean {
	const lengthSquared = (end[0] - start[0]) ** 2 + (end[1] - start[1]) ** 2;
	if (lengthSquared === 0) {
		return Math.abs(point[0] - start[0]) <= 1e-10 && Math.abs(point[1] - start[1]) <= 1e-10;
	}
	const cross = (point[1] - start[1]) * (end[0] - start[0]) - (point[0] - start[0]) * (end[1] - start[1]);
	if (Math.abs(cross) > 1e-10) return false;
	const dot = (point[0] - start[0]) * (end[0] - start[0]) + (point[1] - start[1]) * (end[1] - start[1]);
	if (dot < 0) return false;
	return dot <= lengthSquared;
}

function pointInRing(point: Position, ring: Position[]): boolean {
	let inside = false;
	for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
		const start = ring[previous];
		const end = ring[index];
		if (pointOnSegment(point, start, end)) return true;

		const crossesLatitude = (start[1] > point[1]) !== (end[1] > point[1]);
		if (crossesLatitude) {
			const crossingLongitude = ((end[0] - start[0]) * (point[1] - start[1])) / (end[1] - start[1]) + start[0];
			if (point[0] < crossingLongitude) inside = !inside;
		}
	}
	return inside;
}

function pointInPolygon(point: Position, rings: Position[][]): boolean {
	if (!rings.length || !pointInRing(point, rings[0])) return false;
	return !rings.slice(1).some((hole) => pointInRing(point, hole));
}

function pointInBoundary(point: Position, geometry: BoundaryGeometry): boolean {
	if (geometry.type === 'Polygon') return pointInPolygon(point, geometry.coordinates);
	return geometry.coordinates.some((polygon) => pointInPolygon(point, polygon));
}

export function prepareOsmElements(elements: OsmElement[], boundary: BoundaryGeometry): PreparedElements {
	const points: OsmAmenityPoint[] = [];
	const outsideBoundary: string[] = [];
	const seen = new Set<string>();
	let invalid = 0;

	for (const element of elements) {
		const osmId = `${element.type}/${element.id}`;
		if (seen.has(osmId)) continue;
		seen.add(osmId);

		const latitude = element.type === 'node' ? element.lat : element.center?.lat;
		const longitude = element.type === 'node' ? element.lon : element.center?.lon;
		if (latitude === undefined || longitude === undefined || !Number.isFinite(latitude) || !Number.isFinite(longitude)) {
			invalid += 1;
			continue;
		}
		const position: Position = [longitude, latitude];
		if (position[0] < -180 || position[0] > 180 || position[1] < -90 || position[1] > 90) {
			invalid += 1;
			continue;
		}
		if (!pointInBoundary(position, boundary)) {
			outsideBoundary.push(osmId);
			continue;
		}

		const rawName = element.tags?.name?.trim();
		points.push({
			osmId,
			name: rawName || null,
			location: { type: 'Point', coordinates: position },
		});
	}

	return { points, outsideBoundary, invalid };
}

function buildOverpassQuery(type: (typeof OSM_AMENITY_TYPES)[number]): string {
	const tag = `[${JSON.stringify(type.tagKey)}=${JSON.stringify(type.tagValue)}]`;
	const selectors = (['node', 'way', 'relation'] as const)
		.map((elementType) => `  ${elementType}(area.hcm)${tag};`)
		.join('\n');
	return `[out:json][timeout:120];\narea(${OVERPASS_AREA_ID})->.hcm;\n(\n${selectors}\n);\nout center;`;
}

async function fetchOverpass(query: string): Promise<OverpassResponse> {
	let lastError: unknown;
	for (let attempt = 1; attempt <= 3; attempt += 1) {
		try {
			const result = await requestJson<OverpassResponse>(OVERPASS_URL, {
				method: 'POST',
				headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
				body: `data=${encodeURIComponent(query)}`,
			});
			if (!Array.isArray(result.elements) || result.remark) {
				throw new Error('Overpass returned an incomplete response');
			}
			return result;
		} catch (error) {
			lastError = error;
			if (attempt < 3) await delay(1_500 * 2 ** (attempt - 1));
		}
	}
	throw new Error(`Overpass failed after 3 attempts: ${String(lastError)}`);
}

async function loadTypeResponse(type: (typeof OSM_AMENITY_TYPES)[number]): Promise<OverpassResponse> {
	const query = buildOverpassQuery(type);
	const cachePath = resolve(CACHE_DIRECTORY, `${type.code}.json`);
	try {
		const cached = JSON.parse(await readFile(cachePath, 'utf8')) as {
			relationId: number;
			query: string;
			response: OverpassResponse;
		};
		if (cached.relationId === OSM_RELATION_ID && cached.query === query && Array.isArray(cached.response.elements)) {
			return cached.response;
		}
	} catch {
		// Missing or malformed cache is fetched again.
	}

	const response = await fetchOverpass(query);
	await writeFile(cachePath, JSON.stringify({ relationId: OSM_RELATION_ID, query, response }));
	return response;
}

function samePoint(existing: {
	typeId: Types.ObjectId;
	name?: string | null;
	location: { coordinates: number[] };
}, typeId: Types.ObjectId | undefined, point: OsmAmenityPoint): boolean {
	return (
		(!typeId || String(existing.typeId) === String(typeId)) &&
		(existing.name ?? null) === point.name &&
		existing.location.coordinates[0] === point.location.coordinates[0] &&
		existing.location.coordinates[1] === point.location.coordinates[1]
	);
}

export async function previewOsmAmenities(typeId: Types.ObjectId | undefined, points: OsmAmenityPoint[]): Promise<ImportCounts> {
	const counts: ImportCounts = { added: 0, updated: 0, skipped: 0 };
	for (let offset = 0; offset < points.length; offset += BATCH_SIZE) {
		const batch = points.slice(offset, offset + BATCH_SIZE);
		const existing = await Amenity.find({ osmId: { $in: batch.map((point) => point.osmId) } })
			.select('osmId typeId name location source')
			.lean();
		const byOsmId = new Map(existing.map((amenity) => [amenity.osmId, amenity]));

		for (const point of batch) {
			const current = byOsmId.get(point.osmId);
			if (!current) counts.added += 1;
			else if (current.source !== OSM_SOURCE) counts.skipped += 1;
			else if (samePoint(current, typeId, point)) counts.skipped += 1;
			else counts.updated += 1;
		}
	}
	return counts;
}

async function upsertOne(typeId: Types.ObjectId, point: OsmAmenityPoint): Promise<keyof ImportCounts> {
	const update = {
		$set: { typeId, name: point.name, location: point.location },
		$setOnInsert: { osmId: point.osmId, source: OSM_SOURCE, hidden: false },
	};

	try {
		const result = await Amenity.updateOne({ osmId: point.osmId, source: OSM_SOURCE }, update, { upsert: true });
		if (result.upsertedCount) return 'added';
		return result.modifiedCount ? 'updated' : 'skipped';
	} catch (error) {
		if (typeof error !== 'object' || error === null || !('code' in error) || error.code !== 11000) throw error;
		const existing = await Amenity.findOne({ osmId: point.osmId }).select('source').lean();
		if (existing?.source !== OSM_SOURCE) return 'skipped';
		const result = await Amenity.updateOne({ osmId: point.osmId, source: OSM_SOURCE }, { $set: update.$set });
		return result.modifiedCount ? 'updated' : 'skipped';
	}
}

export async function upsertOsmAmenities(typeId: Types.ObjectId, points: OsmAmenityPoint[]): Promise<ImportCounts> {
	const counts: ImportCounts = { added: 0, updated: 0, skipped: 0 };
	for (let offset = 0; offset < points.length; offset += BATCH_SIZE) {
		const batch = points.slice(offset, offset + BATCH_SIZE);
		const outcomes = await Promise.all(batch.map((point) => upsertOne(typeId, point)));
		for (const outcome of outcomes) counts[outcome] += 1;
	}
	return counts;
}

function parseArguments(args: string[]) {
	const typeArgument = args.find((argument) => argument.startsWith('--type='));
	const typeCode = typeArgument?.slice('--type='.length);
	const selectedTypes = typeCode ? OSM_AMENITY_TYPES.filter((type) => type.code === typeCode) : OSM_AMENITY_TYPES;
	if (typeCode && !selectedTypes.length) {
		throw new Error(`Unknown type '${typeCode}'. Supported types: ${OSM_AMENITY_TYPES.map((type) => type.code).join(', ')}`);
	}
	return { selectedTypes, dryRun: args.includes('--dry-run') };
}

async function main(): Promise<void> {
	if (process.env.NODE_ENV === 'production' && process.env.SEED_ALLOW_PRODUCTION !== 'true') {
		throw new Error('OSM amenity import is disabled in production without SEED_ALLOW_PRODUCTION=true');
	}
	const { selectedTypes, dryRun } = parseArguments(process.argv.slice(2));
	if (dryRun) {
		mongoose.set('autoCreate', false);
		mongoose.set('autoIndex', false);
	}
	await mkdir(CACHE_DIRECTORY, { recursive: true });
	const boundary = await loadBoundaryGeometry();
	const prepared = [] as Array<{
		code: string;
		total: number;
		points: OsmAmenityPoint[];
		outsideBoundary: string[];
		invalid: number;
	}>;

	for (let index = 0; index < selectedTypes.length; index += 1) {
		const type = selectedTypes[index];
		const cachePath = resolve(CACHE_DIRECTORY, `${type.code}.json`);
		let hasCache = false;
		try {
			const cache = JSON.parse(await readFile(cachePath, 'utf8')) as { relationId: number; query: string };
			hasCache = cache.relationId === OSM_RELATION_ID && cache.query === buildOverpassQuery(type);
		} catch {
			hasCache = false;
		}
		if (index > 0 && !hasCache) await delay(INTER_QUERY_DELAY_MS);

		const response = await loadTypeResponse(type);
		const parsed = prepareOsmElements(response.elements, boundary);
		prepared.push({ code: type.code, total: response.elements.length, ...parsed });
	}

	const { connectDB, disconnectDB } = await import('../src/config/db.js');
	await connectDB();
	try {
		const rows = [];
		const outsideReport: string[] = [];
		for (const result of prepared) {
			const type = await AmenityType.findOne({ code: result.code }).select('_id').lean();
			if (!type && !dryRun) throw new Error(`Missing amenity type '${result.code}'. Run seed:amenity-types first.`);

			const counts = dryRun
				? await previewOsmAmenities(type?._id, result.points)
				: await upsertOsmAmenities(type!._id, result.points);
			const skipped = counts.skipped + result.outsideBoundary.length + result.invalid;
			rows.push({
				type: result.code,
				elements: result.total,
				inBoundary: result.points.length,
				added: counts.added,
				updated: counts.updated,
				skipped,
				outsideBoundary: result.outsideBoundary.length,
			});
			outsideReport.push(...result.outsideBoundary.map((osmId) => `${result.code}: ${osmId}`));
		}

		console.log(dryRun ? '[osm-amenities] DRY RUN: database was not modified.' : '[osm-amenities] Import completed.');
		console.table(rows);
		console.log(`[osm-amenities] Relation ${OSM_RELATION_ID}; outside boundary: ${outsideReport.length}`);
		for (const item of outsideReport) console.log(`[osm-amenities] excluded ${item}`);
		if (prepared.some((result) => result.invalid > 0)) {
			console.log(`[osm-amenities] Elements without usable coordinates skipped: ${prepared.reduce((sum, item) => sum + item.invalid, 0)}`);
		}
	} finally {
		await disconnectDB();
	}
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('/importOsmAmenities.ts')) {
	main().catch((error: unknown) => {
		console.error(`[osm-amenities] Import failed: ${error instanceof Error ? error.message : 'unknown error'}`);
		process.exitCode = 1;
	});
}
