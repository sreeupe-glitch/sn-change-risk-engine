/**
 * Script Include: ChangeRiskUtil (client callable: false)
 * Thin ServiceNow adapter around ChangeRiskEngine. Paste src/ChangeRiskEngine.js into a
 * Script Include named ChangeRiskEngine first, then this one.
 *
 * Representative portfolio code written for a personal developer instance.
 * Table and field names are out-of-box (change_request, cmdb_ci, blackout schedules);
 * the answer fields (u_risk_*) are illustrative and would be created in your own scope.
 */
var ChangeRiskUtil = Class.create();
ChangeRiskUtil.prototype = {
    initialize: function () {
        var cfg = gs.getProperty('x_portfolio.change_risk.config', '');
        this.engine = new ChangeRiskEngine.Engine(cfg ? JSON.parse(cfg) : null);
    },

    /** @param {GlideRecord} change change_request record */
    assess: function (change) {
        var input = {
            sysId: change.getUniqueValue(),
            number: change.getValue('number'),
            ci: change.getValue('cmdb_ci'),
            type: change.getValue('type'),
            start: change.getDisplayValue('start_date'),
            end: change.getDisplayValue('end_date'),
            answers: {
                business_impact: change.getValue('u_risk_business_impact'),
                user_count: change.getValue('u_risk_user_count'),
                backout_complexity: change.getValue('u_risk_backout'),
                tested_in_lower_env: change.getValue('u_risk_untested'),
                change_window_outside_hours: change.getValue('u_risk_business_hours'),
                prior_failures_on_ci: this._priorFailures(change.getValue('cmdb_ci'))
            }
        };
        try {
            return this.engine.assess(input, this._scheduledOnCi(input), this._blackouts());
        } catch (e) {
            gs.error('ChangeRiskUtil: ' + input.number + ' - ' + e.message);
            return { error: e.message };
        }
    },

    _scheduledOnCi: function (input) {
        var out = [], gr = new GlideRecord('change_request');
        gr.addQuery('cmdb_ci', input.ci);
        gr.addQuery('sys_id', '!=', input.sysId);
        gr.addQuery('state', 'IN', '-2,-1'); // scheduled, implement
        gr.query();
        while (gr.next()) {
            out.push({ number: gr.getValue('number'), ci: gr.getValue('cmdb_ci'),
                start: gr.getDisplayValue('start_date'), end: gr.getDisplayValue('end_date') });
        }
        return out;
    },

    _priorFailures: function (ci) {
        var ga = new GlideAggregate('change_request');
        ga.addQuery('cmdb_ci', ci);
        ga.addQuery('close_code', 'unsuccessful');
        ga.addQuery('closed_at', '>=', gs.daysAgoStart(180));
        ga.addAggregate('COUNT');
        ga.query();
        var n = ga.next() ? parseInt(ga.getAggregate('COUNT'), 10) : 0;
        return n >= 3 ? 3 : n;
    },

    _blackouts: function () {
        // Simplified: reads an illustrative table of blackout windows in the app scope.
        var out = [], gr = new GlideRecord('x_portfolio_blackout_window');
        gr.addActiveQuery();
        gr.query();
        while (gr.next()) {
            out.push({ name: gr.getValue('name'), start: gr.getDisplayValue('start'), end: gr.getDisplayValue('end') });
        }
        return out;
    },

    type: 'ChangeRiskUtil'
};
