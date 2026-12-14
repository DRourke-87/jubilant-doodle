// The phone app never calls outside services.
export const aiAvailable = () => false;
export const aiEnabled = () => false;
export async function classifyCandidates() { return new Map(); }
export async function draftLetter() { throw new Error('Not available on the phone.'); }
