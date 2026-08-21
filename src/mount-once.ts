// Generated copy of the dsh-web-ui shared host/mount-once.ts. Do not edit; the source lives in the dsh-web-ui family repo.
/**
 * Host single-instance guard shared by the plugin family. Without this guard
 * a second instance of the same package would re-register the same webserver
 * routes, tools, and system-prompt sections and fail the boot. mountOnce makes
 * the second host apply a no-op for the lifetime of the first instance (the
 * browser half is already deduped by package name in the client module host).
 */

const MOUNTED = Symbol.for('dsh-web-ui.mounted-plugins')

interface MountRegistry {
  [MOUNTED]?: Set<string>
}

function mountedSet(): Set<string> {
  const registry = globalThis as MountRegistry
  return (registry[MOUNTED] ??= new Set())
}

/**
 * Wrap a cordis plugin apply so the package runs at most once per process.
 * @param packageName - npm package identity shared by every install source.
 * @param fn - the original plugin apply.
 * @returns an apply of the same shape.
 */
export function mountOnce<T extends (...args: any[]) => unknown>(packageName: string, fn: T): T {
  return ((...args: unknown[]) => {
    const mounted = mountedSet()
    if (mounted.has(packageName)) return
    mounted.add(packageName)
    const ctx = args[0] as { effect?: (effect: () => unknown) => unknown } | undefined
    ctx?.effect?.(() => () => {
      mounted.delete(packageName)
    })
    return fn(...args)
  }) as T
}
