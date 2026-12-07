/**
 * ChangeRiskEngine
 *
 * Representative portfolio project (clean-room, synthetic data). Not production code from any employer or client.
 *
 * Calculates a change risk level from risk-assessment answers, detects schedule conflicts
 * with other changes on the same CI, and checks blackout windows.
 *
 * Written in ES5 so the same file can be pasted into a ServiceNow Script Include
 * (see servicenow/ChangeRiskUtil.js) and unit tested in Node.
 */
var ChangeRiskEngine = (function () {
    'use strict';

    var DEFAULT_CONFIG = {
        // weight per question; answer values are 0 (low) .. 3 (high)
        weights: {
            business_impact: 3,
            user_count: 2,
            backout_complexity: 2,
            tested_in_lower_env: 2,
            change_window_outside_hours: 1,
            prior_failures_on_ci: 2
        },
        // thresholds on a 0..100 normalized score
        thresholds: { moderate: 35, high: 60, very_high: 80 },
        // emergency changes always land at least at this level
        emergencyFloor: 'high'
    };

    var LEVELS = ['low', 'moderate', 'high', 'very_high'];

    function merge(base, override) {
        var out = {}, k;
        for (k in base) { if (base.hasOwnProperty(k)) { out[k] = base[k]; } }
        for (k in (override || {})) { if (override.hasOwnProperty(k)) { out[k] = override[k]; } }
        return out;
    }

    function toTime(value, fieldName) {
        var t = (value instanceof Date) ? value.getTime() : Date.parse(value);
        if (isNaN(t)) { throw new Error('Invalid date for ' + fieldName + ': ' + value); }
        return t;
    }

    function Engine(config) {
        this.config = merge(DEFAULT_CONFIG, config);
        this.config.weights = merge(DEFAULT_CONFIG.weights, config && config.weights);
        this.config.thresholds = merge(DEFAULT_CONFIG.thresholds, config && config.thresholds);
    }

    /**
     * @param {Object} answers map of question -> 0..3
     * @param {Object} [opts] { type: 'normal'|'standard'|'emergency' }
     * @returns {{score:number, level:string, drivers:string[]}}
     */
    Engine.prototype.score = function (answers, opts) {
        var w = this.config.weights, total = 0, max = 0, drivers = [], q, v;
        answers = answers || {};
        for (q in w) {
            if (!w.hasOwnProperty(q)) { continue; }
            v = answers[q];
            if (v === undefined || v === null || v === '') {
                throw new Error('Missing risk answer: ' + q);
            }
            v = Number(v);
            if (isNaN(v) || v < 0 || v > 3) { throw new Error('Answer out of range (0-3) for ' + q + ': ' + answers[q]); }
            total += v * w[q];
            max += 3 * w[q];
            if (v >= 2) { drivers.push(q); }
        }
        var score = max === 0 ? 0 : Math.round((total / max) * 100);
        var level = this.levelFor(score);
        if (opts && opts.type === 'emergency' && LEVELS.indexOf(level) < LEVELS.indexOf(this.config.emergencyFloor)) {
            level = this.config.emergencyFloor;
            drivers.push('emergency_change');
        }
        return { score: score, level: level, drivers: drivers };
    };

    Engine.prototype.levelFor = function (score) {
        var t = this.config.thresholds;
        if (score >= t.very_high) { return 'very_high'; }
        if (score >= t.high) { return 'high'; }
        if (score >= t.moderate) { return 'moderate'; }
        return 'low';
    };

    /**
     * Changes that touch the same CI and overlap in time.
     * @param {{number:string, ci:string, start:*, end:*}} change
     * @param {Array} scheduled other changes
     */
    Engine.prototype.findConflicts = function (change, scheduled) {
        var s = toTime(change.start, 'start'), e = toTime(change.end, 'end'), out = [];
        if (e <= s) { throw new Error('Planned end must be after planned start for ' + change.number); }
        (scheduled || []).forEach(function (other) {
            if (other.number === change.number || other.ci !== change.ci) { return; }
            var os = toTime(other.start, 'start'), oe = toTime(other.end, 'end');
            if (s < oe && os < e) { out.push(other.number); }
        });
        return out;
    };

    /**
     * @param {Array<{name:string,start:*,end:*}>} windows blackout windows
     * @returns {string[]} names of windows the change overlaps
     */
    Engine.prototype.blackoutHits = function (change, windows) {
        var s = toTime(change.start, 'start'), e = toTime(change.end, 'end');
        return (windows || []).filter(function (w) {
            return s < toTime(w.end, 'end') && toTime(w.start, 'start') < e;
        }).map(function (w) { return w.name; });
    };

    /** One call for the change form / CAB view. */
    Engine.prototype.assess = function (change, scheduled, windows) {
        var r = this.score(change.answers, { type: change.type });
        r.conflicts = this.findConflicts(change, scheduled);
        r.blackouts = this.blackoutHits(change, windows);
        r.cabRequired = r.level !== 'low' || r.conflicts.length > 0 || r.blackouts.length > 0;
        return r;
    };

    return { Engine: Engine, DEFAULT_CONFIG: DEFAULT_CONFIG, LEVELS: LEVELS };
})();

if (typeof module !== 'undefined' && module.exports) { module.exports = ChangeRiskEngine; }
