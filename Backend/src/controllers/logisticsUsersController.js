const { Op } = require('sequelize')
const db = require('../models/db')

const DAY_MS = 86400000

const tally = (values) => {
    const counts = {}
    for (const v of values) counts[v] = (counts[v] || 0) + 1
    return counts
}

const roleOf = (value, roleNames) => {
    const raw = String(value ?? '').trim()
    if (!raw) return 'unassigned'
    if (!isNaN(Number(raw))) return String(roleNames.get(Number(raw)) || 'unassigned').toLowerCase()
    return raw.toLowerCase()
}

const summary = async (req, res) => {
    const since = (days) => ({ createdAt: { [Op.gte]: new Date(Date.now() - days * DAY_MS) } })

    try {
        const roleAttributes = await db.attributes.findAll({ where: { slug: 'role' }, attributes: ['id'] })
        const [total, week, month, roleRows, roles, drivers, agents, stores, shippers] = await Promise.all([
            db.users.count(),
            db.users.count({ where: since(7) }),
            db.users.count({ where: since(30) }),
            roleAttributes.length
                ? db.user_attributes.findAll({
                      where: { attribute_id: { [Op.in]: roleAttributes.map((a) => a.id) } },
                      attributes: ['user_id', 'value'],
                      order: [['updatedAt', 'ASC']],
                      raw: true
                  })
                : [],
            db.roles.findAll({ attributes: ['id', 'role'], raw: true }),
            db.drivers.findAll({ attributes: ['status'], raw: true }),
            db.agents.findAll({ attributes: ['verification_status', 'status'], raw: true }),
            db.stores.findAll({ attributes: ['status'], raw: true }),
            db.shippings.count({ distinct: true, col: 'user_id', where: { user_id: { [Op.ne]: null } } })
        ])

        const roleNames = new Map(roles.map((r) => [Number(r.id), r.role]))
        const userRole = new Map()
        for (const row of roleRows) userRole.set(row.user_id, roleOf(row.value, roleNames))
        const byRole = tally(userRole.values())
        const unassigned = Math.max(0, total - userRole.size)
        if (unassigned) byRole.unassigned = (byRole.unassigned || 0) + unassigned

        const storeStatus = tally(stores.map((s) => String(s.status || 'active').toLowerCase()))

        return res.json({
            success: true,
            data: {
                users: {
                    total,
                    new_7d: week,
                    new_30d: month,
                    by_role: Object.entries(byRole)
                        .map(([role, count]) => ({ role, count }))
                        .sort((a, b) => b.count - a.count)
                },
                drivers: { total: drivers.length, by_status: tally(drivers.map((d) => d.status || 'active')) },
                agents: {
                    total: agents.length,
                    by_verification: tally(agents.map((a) => a.verification_status || 'pending'))
                },
                stores: { total: stores.length, active: storeStatus.active || 0, by_status: storeStatus },
                shippers: { total: shippers }
            }
        })
    } catch (error) {
        console.error('[logisticsUsers] summary', error)
        return res.status(500).json({ success: false, message: error.message || 'Could not count users' })
    }
}

module.exports = { summary }
