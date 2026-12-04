/** The app's one catalogue: hydrated from the device cache, then refreshed once per session. */
import { resolveActor } from '../at/identity';
import { appmosphereSource } from './appmosphere';
import { Catalogue } from './catalogue.svelte';
import { relaySource } from './relay';

let instance: Catalogue | undefined;
let started: Promise<void> | undefined;

export function sharedCatalogue(): Catalogue {
	instance ??= new Catalogue(appmosphereSource(), relaySource(undefined, (actor) => resolveActor(actor)));
	started ??= instance.hydrate().then(
		() => instance!.refresh(),
		() => instance!.refresh()
	);
	return instance;
}

/** Resolves once the shared catalogue has tried its sources (whether or not they answered). */
export function catalogueSettled(): Promise<void> {
	sharedCatalogue();
	return started!.catch(() => {});
}
