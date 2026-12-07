# sn-change-risk-engine

ServiceNow change risk scoring, CI conflict detection and blackout-window checks as a testable Script Include.

> **Representative portfolio project.** Written independently on a personal developer instance using synthetic data. It is not, and does not contain, code, data, configuration or documents from any employer, client or vendor.

## Business problem
CABs lose time when every normal change gets the same scrutiny, and conflicts on the same CI or changes inside a freeze window are often caught late. This engine turns a short risk questionnaire into a consistent score and level, flags overlapping changes on the same CI and blackout-window hits, and says whether CAB review is required.

## What this demonstrates
Script Include design, GlideRecord/GlideAggregate, defensive input validation, configuration via system properties, unit-testable ServiceNow code.

## Tech stack
ServiceNow (Script Includes, GlideRecord/GlideAggregate, Flow Designer / IntegrationHub, Scripted REST where relevant), JavaScript (ES5 for platform compatibility), Node.js 20+ built-in test runner, GitHub Actions.

## Architecture
```mermaid
flowchart LR
  F[Change form / Flow] --> U[ChangeRiskUtil<br/>Script Include]
  U -->|GlideRecord| CR[(change_request)]
  U -->|GlideAggregate| H[(failed changes, 180 days)]
  U --> B[(blackout windows)]
  U --> E[ChangeRiskEngine<br/>pure logic]
  E --> R{{score, level, conflicts,<br/>blackouts, cabRequired}}
```

## Repository layout
| Path | What it is |
|---|---|
| `src/ChangeRiskEngine.js` | Core logic (ES5). Paste into a Script Include named `ChangeRiskEngine`. |
| `servicenow/ChangeRiskUtil.js` | Thin Script Include adapter that reads `change_request`, prior failed changes (GlideAggregate) and blackout windows. |
| `config.example.json` | Weights and thresholds; store as system property `x_portfolio.change_risk.config`. |
| `data/sample_changes.json` | Synthetic changes and a holiday freeze. |
| `test/engine.test.js` | 8 unit tests (Node built-in test runner). |

## Run locally
```bash
git clone https://github.com/sreeupe-glitch/sn-change-risk-engine.git
cd sn-change-risk-engine
npm test        # no dependencies to install
npm run check   # syntax check, including the ServiceNow scripts
```

## Use on a ServiceNow developer instance
1. Create a scoped app (or use Studio) on a personal developer instance.
2. Create a Script Include from the file in `src/`, keeping the same name.
3. Add the script(s) in `servicenow/` as described in each file's header.
4. Try it with the synthetic data in `data/`.

## Sample output
```json
{ "score": 58, "level": "moderate", "drivers": ["business_impact", "user_count", "backout_complexity"],
  "conflicts": ["CHG9000103"], "blackouts": [], "cabRequired": true }
```
(CHG9000102 from `data/sample_changes.json`)

## Security considerations
- No credentials or instance URLs in the repo; configuration is read from a system property.
- Engine validates every answer (0-3) and date and throws a clear error instead of silently scoring.
- Adapter catches errors and logs with `gs.error` so a bad record never blocks the form.

## Limitations and next steps
- Answer field names (`u_risk_*`) are illustrative.
- Blackout windows are read from a simple custom table rather than the out-of-box schedule model.
- Next: expose as a Flow Designer action and add an ATF test that submits a change and checks the risk level.

## License
MIT. See [LICENSE](LICENSE).
