import type { MaslSizing } from '@dasl/tile-lexicon';

export type { MaslSizing };

/** A tile as the directory shows it, whichever source found it. */
export interface DirectoryTile {
	uri: string;
	did: string;
	rkey: string;
	handle?: string;
	name: string;
	description?: string;
	categories: string[];
	iconUrl?: string;
	screenshots: { url: string; width?: number; height?: number }[];
	sizing?: MaslSizing;
	themeColor?: string;
	backgroundColor?: string;
	likeCount: number;
	createdAt: string;
	manifestCid?: string;
	author?: { did: string; handle?: string; displayName?: string; avatar?: string };
}

export interface DirectorySource {
	name: 'appmosphere' | 'relay';
	all(signal?: AbortSignal): Promise<DirectoryTile[]>;
	get(actor: string, rkey: string): Promise<DirectoryTile | null>;
}

export type SortKey = 'newest' | 'liked';

export interface CatalogueQuery {
	text?: string;
	category?: string;
	author?: string;
	sort: SortKey;
}
