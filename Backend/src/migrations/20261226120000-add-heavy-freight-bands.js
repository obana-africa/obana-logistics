'use strict';

/**
 * Give every Nigerian lane a freight tariff, so half a tonne stops costing
 * ten times what it should.
 *
 * The parcel ladder stops at 50 kg, and priceTemplate used to stretch its top
 * band pro rata for anything heavier. Pro rata freezes the rate: the 20–50 kg
 * band implies ₦600/kg on Lagos → Abuja, so every weight above 50 kg paid
 * ₦600/kg no matter how heavy it got. Measured on production before this ran:
 *
 *      50 kg  ₦33,000    ₦660/kg
 *     500 kg  ₦330,000   ₦660/kg
 *
 * ABC Transport's published cargo tariff puts Abuja at ₦100/kg, and a 10–20
 * tonne truck on that lane runs ₦550,000–900,000 — ₦55–90/kg at full load.
 * ₦330,000 for half a tonne was near the price of the whole truck.
 *
 * seeds/pricing2026.js carries the weight breaks and the arithmetic behind
 * them. The same lane now quotes ₦88,000 at 500 kg and ₦132,000 at a tonne,
 * both still above the published cargo rate, so margin is kept.
 *
 * ── What it touches ────────────────────────────────────────────────────────
 *
 * Adds freight bands to Nigerian lanes this table recognises. It does NOT
 * change any parcel price: every bracket up to 50 kg is written back exactly
 * as it was, which the preview script shows and the seed tests hold.
 *
 * A lane carrying a negotiated bracket from 50 kg — Lagos → Port Harcourt at
 * ₦585,000 — gets no freight bands at all. Dropping a ₦240/kg band beside a
 * figure somebody agreed for a job would quietly undercut it.
 *
 * International lanes, and any state this table does not recognise, are left
 * alone.
 *
 * updated_at is deliberately not stamped, for the reason the 2026 reprice
 * gives: the dedupe migration and removeUneditedRoutes both read it as "an
 * admin decided this", and stamping every row would disarm both.
 *
 * down() is a no-op. Re-running up() is safe: a lane already carrying these
 * bands produces no write.
 */

const { repriceTable } = require('../seeds/repriceNigeria');

const CHUNK = 200;

module.exports = {
    async up(queryInterface) {
        const [rows] = await queryInterface.sequelize.query(
            `SELECT id, transport_mode, service_level, metadata, weight_brackets
               FROM route_templates
              WHERE jsonb_typeof(weight_brackets) = 'array'
                AND jsonb_array_length(weight_brackets) > 0`
        );

        const { edits, skipped } = repriceTable(rows);

        if (!edits.length) {
            console.log(
                `heavy-freight-bands: nothing to change (${rows.length} routes read, ${skipped.length} not covered).`
            );
            return;
        }

        /* One transaction: half a price list is worse than an old one. */
        await queryInterface.sequelize.transaction(async (transaction) => {
            for (let i = 0; i < edits.length; i += CHUNK) {
                const slice = edits.slice(i, i + CHUNK);
                const values = slice.map((_, n) => `(:id${n}::int, :brackets${n}::jsonb)`).join(', ');
                const replacements = {};
                slice.forEach((edit, n) => {
                    replacements[`id${n}`] = edit.id;
                    replacements[`brackets${n}`] = JSON.stringify(edit.brackets);
                });

                await queryInterface.sequelize.query(
                    `UPDATE route_templates AS t
                        SET weight_brackets = v.brackets
                       FROM (VALUES ${values}) AS v(id, brackets)
                      WHERE t.id = v.id`,
                    { replacements, transaction }
                );
            }
        });

        console.log(
            `heavy-freight-bands: gave ${edits.length} of ${rows.length} routes a freight tariff` +
                (skipped.length ? `, ${skipped.length} left alone (international, negotiated or unrecognised).` : '.')
        );
    },

    async down() {
        /* Nothing to undo to. The bands are additive and the parcel prices
           beside them were never changed, so removing them would only put
           back the pro-rata behaviour this exists to end. */
    },
};
