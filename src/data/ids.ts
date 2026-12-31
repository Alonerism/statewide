// Hyphens would confuse the addresses in lib/route.ts, so ids have none.
export const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(16).padStart(2, '0')).join('');
