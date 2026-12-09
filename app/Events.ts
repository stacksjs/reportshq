import type { Events } from '@stacksjs/types'

/**
 * **Events Configuration**
 *
 * This configuration defines all of your events. Because Stacks is fully-typed, you may
 * hover any of the options below and the definitions will be provided. In case you
 * have any questions, feel free to reach out via Discord or GitHub Discussions.
 */
const events: Events = {
  // eventName: ['Listener1', 'Listener2'] -> listeners default to ./app/actions/*
  // Only the framework's own event names are valid here: 0.74 closed the
  // `Events` type, which is what surfaced a second entry for 'user:created'.
  // No such framework event exists and nothing in this app dispatched it, so
  // that listener had never once run. Removed rather than re-pointed —
  // NotifyUser stays, callable directly, and wiring it to a real event is a
  // decision rather than a rename.
  //
  // 'user:registered' is deliberately not listed. The framework's
  // RegisterAction dispatches it, and this file used to map it to
  // SendWelcomeEmail, but the app's own RegisterAction never dispatched
  // anything, so no welcome email has gone out since it was written. Now that
  // registering is the framework's action the mapping would start one, and
  // app/Actions/SendWelcomeEmail.ts is the scaffold's: it reads a request where
  // the event hands it a payload, and its subject is "Welcome to Stacks!".
  // Sending a welcome email is a product decision with its own copy. To make
  // it: delete that file so the framework's SendWelcomeEmail is the one that
  // resolves, then add `'user:registered': ['SendWelcomeEmail']` here.
}

// Annotated, not `satisfies`: with no entries `satisfies` leaves the type as
// `{}`, and app/Listener.ts, which indexes this by event name, stops compiling.
export default events
