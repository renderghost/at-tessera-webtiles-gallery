/** Confirmation copy that depends on counts and names (spec §5.2, §5.3). */

export function deletePageTitle(name: string, tiles: number): string {
	if (tiles === 0) return `Delete ‘${name}’?`;
	return `Delete ‘${name}’ and its ${tiles} ${tiles === 1 ? 'tile' : 'tiles'}?`;
}

export function removeTileTitle(tile: string, page: string): string {
	return `Remove ‘${tile}’ from ${page}?`;
}
