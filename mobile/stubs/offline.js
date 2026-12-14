// Server-only features (email scanning, Microsoft sign-in, SMTP, server-side secrets) are not part of the phone app.
const off = () => { throw new Error('Not available in the phone app.'); };
export const IMAP_PRESETS = {};
export const scanMailbox = off, createTally = off, analyseSenders = off;
export const microsoftAvailable = () => false, microsoftStatus = () => null, scanMicrosoft = off;
export const encrypt = off, decrypt = off;
export default { createTransport: off };
