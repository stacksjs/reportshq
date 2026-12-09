import { reportRoutes } from '@reportshq/stacks'
import { route } from '@stacksjs/router'
import { reportRouteAction } from '../app/Actions/Reports/ReportRouteAction'
import { reportHandlers } from '../app/Support/reports'

/**
 * JSON report endpoints (schema, download, draft). Pages are served as STX
 * views under `resources/views/reports/`.
 */
for (const description of reportRoutes(reportHandlers)) {
  if (description.name === 'reportshq.index' || description.name === 'reportshq.show')
    continue

  route[description.method](description.path, reportRouteAction(description))
}
