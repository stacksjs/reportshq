import { route } from '@stacksjs/router'

/**
 * HQ connect endpoints (`@stacksjs/hq/service`), mounted under `/api/cli`.
 * Licence-only service: no usage route.
 */
route.post('/connect', 'Actions/Hq/StartConnectAction').skipCsrf()
route.get('/connect/{code}', 'Actions/Hq/PollConnectAction')
route.post('/connect/{code}/approve', 'Actions/Hq/ApproveConnectAction').middleware('auth').middleware('same-origin').skipCsrf()
