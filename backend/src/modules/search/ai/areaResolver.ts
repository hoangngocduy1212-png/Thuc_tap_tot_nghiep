import { resolveAreaNames } from '../../areas/areas.service';

export async function resolveAreaQuery(query: string) {
	return resolveAreaNames(query);
}
