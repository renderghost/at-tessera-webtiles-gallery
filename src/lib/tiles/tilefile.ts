/**
 * Reading a `.tile` file (§5.5): a CAR whose header is the tile's MASL manifest and whose blocks are
 * its resources. Every block is checked against its CID as it's read, so what's reviewed and
 * published is exactly what the file says.
 */
import { CarBlockMismatchError, fromUint8Array } from '@atcute/car';
import { decode } from '@atcute/cbor';
import { CODEC_DCBOR, createSync, toString as cidToString, type Cid } from '@atcute/cid';
import type { Masl, MaslHeaders } from '@dasl/tile-lexicon';

export type TileFileErrorKind = 'not-car' | 'no-root' | 'missing-block' | 'integrity' | 'no-name';

export class TileFileError extends Error {
	override name = 'TileFileError';
	constructor(
		readonly kind: TileFileErrorKind,
		message: string,
		options?: ErrorOptions
	) {
		super(message, options);
	}
}

export interface TileResource {
	bytes: Uint8Array;
	/** The CID of the bytes, as a raw-codec CID string. */
	cid: string;
	headers: MaslHeaders;
}

export interface ParsedTile {
	/** The header, less the CAR's own `version` and `roots`. */
	manifest: Masl;
	/** The DRISL CID of the header as the file has it. */
	headerCid: string;
	/** By path; two paths with the same bytes share a CID. */
	resources: Map<string, TileResource>;
	/** Bytes across distinct resources. */
	totalSize: number;
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/** The `$link` of a resource's `src`, whether a CID link or a blob ref. */
function srcLink(src: unknown): string | undefined {
	if (!isRecord(src)) return undefined;
	if (typeof src.$link === 'string') return src.$link;
	const ref = src.ref;
	if (isRecord(ref) && typeof ref.$link === 'string') return ref.$link;
	return undefined;
}

export function parseTileFile(bytes: Uint8Array): ParsedTile {
	let reader: ReturnType<typeof fromUint8Array>;
	try {
		reader = fromUint8Array(bytes);
	} catch (err) {
		throw new TileFileError('not-car', 'That isn’t a .tile file.', { cause: err });
	}
	const { header } = reader;
	const headerBytes = bytes.subarray(header.dataStart, header.dataEnd);
	const head = decode(headerBytes) as unknown;
	if (!isRecord(head) || !isRecord(head.resources)) throw new TileFileError('not-car', 'That .tile file has no manifest.');

	const blocks = new Map<string, Uint8Array>();
	try {
		for (const entry of reader) blocks.set(cidToString(entry.cid as Cid), entry.bytes);
	} catch (err) {
		if (err instanceof CarBlockMismatchError) throw new TileFileError('integrity', 'That .tile file is damaged: a file in it doesn’t match its fingerprint.', { cause: err });
		throw new TileFileError('not-car', 'That .tile file is damaged.', { cause: err });
	}

	const { version: _v, roots: _r, ...manifest } = head as Record<string, unknown> & Masl;
	if (typeof manifest.name !== 'string' || !manifest.name.trim()) throw new TileFileError('no-name', 'That tile has no name.');
	if (!isRecord(manifest.resources['/'])) throw new TileFileError('no-root', 'That tile has no page to open (no “/”).');

	const resources = new Map<string, TileResource>();
	const counted = new Set<string>();
	let totalSize = 0;
	for (const [path, entry] of Object.entries(manifest.resources)) {
		const cid = srcLink(entry?.src);
		const block = cid ? blocks.get(cid) : undefined;
		if (!cid || !block) throw new TileFileError('missing-block', `That .tile file is missing ${path}.`);
		const { src: _src, ...headers } = entry;
		resources.set(path, { bytes: block, cid, headers });
		if (!counted.has(cid)) {
			counted.add(cid);
			totalSize += block.length;
		}
	}

	return {
		manifest: manifest as Masl,
		headerCid: cidToString(createSync(CODEC_DCBOR, headerBytes)),
		resources,
		totalSize
	};
}
