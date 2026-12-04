/**
 * Where the browser may be sent for a repo a DID document names. The document's author chooses the
 * endpoint, and it is the visitor's browser that goes there: public https names only, no ports, no
 * addresses (the loader's own rule), plus the mock PDS in test builds.
 */
import { publicEndpoint } from '@dasl/tile-loader/at';

export function pdsDestination(endpoint: string): string | false {
	if (import.meta.env.PUBLIC_E2E === '1' && endpoint.replace(/\/$/, '') === 'https://pds.test') return 'https://pds.test';
	return publicEndpoint(endpoint);
}
