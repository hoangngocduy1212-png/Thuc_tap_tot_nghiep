export function scorePrice(price: number, maxPrice: number): number {
	if (price <= maxPrice * 0.8) return 1;
	if (price >= maxPrice) return 0.5;
	return 1 - ((price - maxPrice * 0.8) / (maxPrice * 0.2)) * 0.5;
}