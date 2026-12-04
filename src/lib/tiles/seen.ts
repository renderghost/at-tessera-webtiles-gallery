/**
 * Which version of each tile this device has seen (§5.6), so a tile its author has changed can say
 * so once. Kept per device: on a new device the first sighting is silent.
 */
import { get as idbGet, set as idbSet } from 'idb-keyval';

export interface SeenKv {
	get<T>(key: string): Promise<T | undefined>;
	set(key: string, value: unknown): Promise<void>;
}

const idbKv: SeenKv = { get: (k) => idbGet(k), set: (k, v) => idbSet(k, v) };
const key = (uri: string) => `tessera:seen:${uri}`;

/** The manifest last seen, and whether it changed since the person last looked at the tile. */
interface Seen {
	manifestCid: string;
	changed?: boolean;
}

export class SeenStore {
	constructor(private readonly kv: SeenKv = idbKv) {}

	/** Records this version; true while it's a change the person hasn't yet looked at. */
	async observe(uri: string, manifestCid: string): Promise<boolean> {
		const was = await this.kv.get<Seen>(key(uri));
		if (!was) {
			await this.kv.set(key(uri), { manifestCid } satisfies Seen);
			return false;
		}
		if (was.manifestCid === manifestCid) return was.changed === true;
		await this.kv.set(key(uri), { manifestCid, changed: true } satisfies Seen);
		return true;
	}

	/** They've looked at it: the change is no longer news. */
	async acknowledge(uri: string): Promise<void> {
		const was = await this.kv.get<Seen>(key(uri));
		if (was?.changed) await this.kv.set(key(uri), { manifestCid: was.manifestCid } satisfies Seen);
	}
}
