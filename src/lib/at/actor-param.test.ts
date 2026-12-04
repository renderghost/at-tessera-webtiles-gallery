import { describe, expect, it } from 'vitest';
import { actorFromParam, matchActorParam } from './actor-param';

describe('actor route param', () => {
	it('accepts @handle and @did, unchanged', () => {
		expect(matchActorParam('@alice.test')).toBe('@alice.test');
		expect(matchActorParam('@Alice.Bsky.Social')).toBe('@Alice.Bsky.Social');
		expect(matchActorParam('@did:plc:aliceaaaaaaaaaaaaaaaaaaa')).toBe('@did:plc:aliceaaaaaaaaaaaaaaaaaaa');
	});

	it('rejects anything without the @ or that is not a handle or DID', () => {
		expect(matchActorParam('alice')).toBeUndefined();
		expect(matchActorParam('alice.test')).toBeUndefined();
		expect(matchActorParam('@')).toBeUndefined();
		expect(matchActorParam('@alice')).toBeUndefined();
		expect(matchActorParam('directory')).toBeUndefined();
		expect(matchActorParam('@bad handle.test')).toBeUndefined();
	});

	it('gives the actor without its @, lower-casing handles', () => {
		expect(actorFromParam('@Alice.Test')).toBe('alice.test');
		expect(actorFromParam('@did:plc:aliceaaaaaaaaaaaaaaaaaaa')).toBe('did:plc:aliceaaaaaaaaaaaaaaaaaaa');
	});
});
