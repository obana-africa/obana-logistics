const { wrapAll } = require('../middleware/asyncRoute')
const express = require('express')
const router = express.Router()
const { requireServiceSecret } = require('../helpers/webhookAuth')
const controller = wrapAll(require('../controllers/vendorShipmentController'))
const report = wrapAll(require('../controllers/logisticsReportController'))
const users = wrapAll(require('../controllers/logisticsUsersController'))

/* Server-to-server only. Tajiri holds TAJIRI_SERVICE_SECRET and forwards the
   vendor's choice; no vendor ever reaches this service with a token of their
   own, and nothing here needs or receives customer information. */
router.use(requireServiceSecret)

// The three statuses a vendor may set, so the dashboard need not hard-code them.
router.get('/statuses', controller.options)

// Current status for a page of orders, in one call rather than one per row.
router.post('/lookup', controller.lookup)

// A vendor moved a shipment along.
router.post('/status', controller.setStatus)

// Every shipment booked between two dates, for Tajiri's admin logistics dashboard.
router.get('/report', report.report)

// Who uses Obana Logistics, by role, for Tajiri's admin ecosystem view.
router.get('/users-summary', users.summary)

module.exports = router
