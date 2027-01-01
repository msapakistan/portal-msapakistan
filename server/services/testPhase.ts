/** The test phase of the portal. Kept apart from the register, which stores it, so that any service can ask. */
let read = (): boolean => true;
export const readTestPhaseFrom = (source: () => boolean): void => { read = source; };
/** In the test phase only emails that someone chose to send go out; the portal sends none by itself. Notices inside the portal stay. */
export const automaticEmails = (): boolean => !read();
