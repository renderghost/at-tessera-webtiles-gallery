import { defineParams } from '@sveltejs/kit/params';
import { matchActorParam } from './lib/at/actor-param.ts';

export const params = defineParams({
	actor: matchActorParam
});
