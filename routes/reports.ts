import { reportRoutes } from '@reportshq/stacks'
import { route } from '@stacksjs/router'
import { reportRouteAction } from '../app/Actions/Reports/ReportRouteAction'
import { reportHandlers } from '../app/Support/reports'

/**
 * JSON report endpoints (schema, download, draft). Pages are served as STX
 * views under `resources/views/reports/`. Mutating endpoints are skipped when
 * the report store is read-only.
 */
for (const description of reportRoutes(reportHandlers)) {
  if (description.name === 'reportshq.index' || description.name === 'reportshq.show')
    continue
  if (!reportHandlers.editable && description.method !== 'get')
    continue

  route[description.method](description.path, reportRouteAction(description)).rateLimit(60, 'minute')
}
