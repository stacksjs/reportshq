/**
 * `prefix` on a library package, taught to `@stacksjs/types`.
 *
 * `include` and `exclude` are now declared upstream in `@stacksjs/types`;
 * `prefix` has landed upstream (stacksjs/stacks#2426) and this file can be
 * deleted once the installed `@stacksjs/types` release includes it.
 */

declare module '@stacksjs/types' {
  interface LibraryBuildOptions {
    /** The custom-element prefix. Defaults to the unscoped package name. */
    prefix?: string
  }
}

export {}
