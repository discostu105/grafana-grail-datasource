# Changelog

All notable changes to this plugin are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.14.0] - 2026-06-14

### Added

- Visual Query Builder backtick-quotes field, dimension, and metric-key names
  that aren't plain dotted identifiers (e.g. hyphenated names) so the generated
  DQL parses instead of failing silently.
- The builder's operator dropdown shows a description for each operator,
  clarifying that `matchesValue` targets array/wildcard fields and is not a
  substring search (use `contains` for that).
- The derived-fields config editor validates each rule live: an uncompilable
  regex or an unsafe URL scheme (`javascript:` / `data:` / `vbscript:`) is
  flagged inline instead of being dropped silently when logs render.
- Query failures are now classified the same way as the health check —
  authentication, missing token scopes, rate limiting, and transport/TLS
  errors get actionable messages and the closest Grafana status code instead
  of the raw API error string.
- Unit tests for `DataSource.applyTemplateVariables`, ad-hoc filter collection,
  and `metricFindQuery`, plus backend tests for query-error classification,
  status mapping, and the autocomplete response cap.

### Changed

- Pinned `@grafana/runtime` to 12.4.2 so all `@grafana/*` packages share one
  version (was 13.0.1).
- Replaced the deprecated `Select` component in the Visual Query Builder with
  `Combobox`.
- Added an author URL to `plugin.json` for catalog contact.
- Deferred plugin signing until the plugin is approved for the Grafana catalog.
  Signing before a signature level is granted returns HTTP 409, so the release
  workflow publishes an unsigned `.zip` + `.sha1` for the first submission and
  keeps the signing token out of the job scope; re-enable `policy_token` after
  approval. (Supersedes the signing note in 1.13.0.)

### Fixed

- Pinned the release build to Go 1.26.3 — the mage backend build runs with
  `GOTOOLCHAIN=local` and can't auto-download a newer toolchain.
- Bounded the autocomplete proxy's response read (5 MiB cap) so a misbehaving
  or compromised endpoint can't exhaust plugin memory.
- The `/resources/data-objects` endpoint returns HTTP 500 on a JSON marshal
  failure instead of shipping an empty body to the frontend.
- Forced `serialize-javascript` to `>=7.0.5` to clear a HIGH-severity RCE
  advisory pulled in transitively.

## [1.13.0] - 2026-05-31

### Added

- Trademark / affiliation disclaimer in the README and catalog page
  (community plugin, not affiliated with or endorsed by Dynatrace LLC),
  ahead of Grafana plugin catalog submission.
- **Format DQL** action in the query editor — a toolbar button and the
  standard `Shift + Alt + F` binding lay out one top-level pipe command per
  line via a pure, idempotent `formatDql` formatter (also registered as a
  Monaco document-formatting provider).
- Catalog-ready `src/README.md` (shown on Grafana.com), a custom plugin logo,
  `CONTRIBUTING.md`, `SECURITY.md`, GitHub issue forms, and a pull-request
  template.
- Backend coverage gate in CI and `gofmt` enforcement via golangci-lint
  formatters.
- Plugin signing wired into the release workflow (via the
  `GRAFANA_ACCESS_POLICY_TOKEN` secret).

### Changed

- README: corrected the status matrix (traces, visual builder, and Prometheus
  metrics are shipped), aligned the documented token scopes with what each
  query type needs, and added a PromQL/SQL primer plus alerting, annotations,
  and troubleshooting sections.

### Fixed

- Resolved all Prettier and `gofmt` formatting drift so CI formatting checks
  pass.
- Migrated the frontend off deprecated `MutableDataFrame` / `Vector.get()`
  APIs (`derivedFields`, trace post-processing) to standard `DataFrame` and
  array access.

## [1.12.2] - 2026-05-25

### Added

- Visual Query Builder source dropdown is now populated live from
  `fetch dt.system.data_objects | filter type == "table"`. New
  `GET /resources/data-objects` endpoint (cached for an hour) returns
  the real set of fetchable tables on the connected tenant — no more
  hard-coded six-item list. Synthetic entries `metrics (timeseries)` and
  `smartscapeNodes "HOST"` / `"SERVICE"` (#16) stay pinned at the top
  because they use top-level DQL commands, not `fetch`. Falls back to a
  built-in list if the lookup fails.
- New prometheus counter `grafana_dql_data_objects_requests_total{status}`
  for tracking the new resource endpoint.

### Changed

- Pulled in #16: builder no longer suggests deprecated `dt.entity.*`
  sources; emits `smartscapeNodes "HOST"` / `"SERVICE"` verbatim.

## [1.12.1] - 2026-05-25

### Fixed

- Visual Query Builder: produce DQL that actually parses. The 1.12.0
  generator emitted `summarize ... by:{bin(timestamp, …)}` — that's
  SQL-flavoured, not DQL. Time-bucketed series now use `makeTimeseries`
  (events/logs/spans) or `timeseries` (metrics), with `bin()` removed
  from the `by:` clauses.
- Source list aligned with DQL data objects: drop `metric.series` /
  `dt.entity.*` (deprecated), add `bizevents`, `dt.davis.problems`,
  `dt.davis.events`, and `metrics` (which switches the generator to
  the `timeseries` command).
- Operators: rename `matches` → `matchesValue` to match DQL; add hint
  that it's for array fields / wildcard patterns, not substring search
  (use `contains` for that).
- Aggregation: add `percentile` (auto-includes `, 95, rollup: avg` for
  metrics, since percentile/median silently return empty without rollup).
- Filters joined with lowercase `and` (DQL convention).

## [1.12.0] - 2026-05-25

### Added

- Trace status enrichment: `mapStatusCode` now considers `request.is_failed`
  alongside `dt.failure_detection.verdict` / `status.code`, and falls back to
  `endpoint.name` for the trace `operationName` when `span.name` is empty.
- Curated trace-list mode: when the result has a `trace.id` column the
  frontend renames it to `traceID` and stamps an internal `DataLink` that
  re-runs the source query as a span fetch — clickable trace IDs in tables.
- R3.4 trace correlation: `tracesToLogs` / `tracesToMetrics` config sections
  in ConfigEditor stamp `Meta.Custom.tracesToLogs[V2]` / `tracesToMetrics` on
  trace frames so Grafana's TraceView renders Span → Logs / Span → Metrics
  buttons (substitutes `${__span.traceId}` / `${__span.spanId}` at click).
- R3.5 Visual Query Builder: Builder/Code toggle in the QueryEditor with a
  form-driven UI (source, repeatable filters, group-by, aggregation, time
  bucket). A one-way pure-function generator `dqlFromBuilder` produces the
  DQL; switching code → builder confirms before overwriting hand-written DQL.

### Changed

- Lifted shared test selectors into `src/selectors.ts` so Playwright specs and
  components agree on a single source of truth for label/aria text.
- Consolidated the Grail autocomplete proxy call onto the `DataSource` class;
  the Monaco language registration calls `datasource.autocomplete(...)` instead
  of constructing the resource URL itself.
- Replaced the deprecated `HorizontalGroup` in `QueryEditor` with `Stack`.
- Tightened `applyTemplateVariables` / ad-hoc collection to use typed Grafana
  variable models instead of `any` casts.
- Expanded the Go lint set (govet, staticcheck, ineffassign, unused, gocritic,
  misspell, unconvert) and added a drift check that fails the backend tests if
  `pluginVersion` falls out of sync with `package.json`.

## [1.0.0] - Initial release

- Per-instance config (tenant URL + SecureJSON token, query timeout, default
  timeframe).
- Server-side macro expansion: `$__timeFrom/To/from/to/interval/timeFilter`.
- Timeseries + table + logs result shapes; unit + display-name field config
  derived from Grail labels.
- Alerting and annotations support.
- Variable queries (`metricFindQuery`) and dashboard ad-hoc filters with
  Grail-backed key/value discovery.
- Monaco DQL editor with autocomplete proxied through the plugin backend.
- Backend retry with concurrency cap.
