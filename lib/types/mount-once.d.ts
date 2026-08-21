/**
 * Host single-instance guard shared by the plugin family. Without this guard
 * a second instance of the same package would re-register the same webserver
 * routes, tools, and system-prompt sections and fail the boot. mountOnce makes
 * the second host apply a no-op for the lifetime of the first instance (the
 * browser half is already deduped by package name in the client module host).
 */
/**
 * Wrap a cordis plugin apply so the package runs at most once per process.
 * @param packageName - npm package identity shared by every install source.
 * @param fn - the original plugin apply.
 * @returns an apply of the same shape.
 */
export declare function mountOnce<T extends (...args: any[]) => unknown>(packageName: string, fn: T): T;
