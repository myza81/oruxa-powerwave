FROM nginx:alpine

COPY index.html /usr/share/nginx/html/index.html
COPY config.js /usr/share/nginx/html/config.js

# Shared Light/Dark appearance tokens + preference logic -- used by every
# page below (see docs/project-memory/DECISIONS.md DEC-023).
COPY theme.css /usr/share/nginx/html/theme.css
COPY theme.js /usr/share/nginx/html/theme.js

# Standalone Table page (Table Page Redesign S1): the page's own logic and styles,
# referenced by relative path from index.html. Both must ship with it -- without
# them DEV/PROD would 404 and the page would have no layout.
COPY table-page.js /usr/share/nginx/html/table-page.js
COPY table-page.css /usr/share/nginx/html/table-page.css

# Table sidebar (Table Page Redesign S2a): renders the shared channel hierarchy in the Table context. Loaded by index.html
# after table-page.js; without it the Table page would have no channel sidebar on DEV / PROD.
COPY table-sidebar.js /usr/share/nginx/html/table-sidebar.js

# Table selection and workspace (Table Page Redesign S2b): the page-local channel selection and the per-recording table containers.
# Loaded by index.html after table-sidebar.js; without them the Table sidebar would select nothing and show no tables on DEV / PROD.
COPY table-selection.js /usr/share/nginx/html/table-selection.js
COPY table-workspace.js /usr/share/nginx/html/table-workspace.js
# Table column presentation state (S7): column widths and order. table-workspace.js reads it; without it DEV / PROD would 404 and the Table page would not load.
COPY table-columns.js /usr/share/nginx/html/table-columns.js
# Table column interactions (S7): resize, auto-fit, the header menu and (S7-3) reordering; loaded by index.html before table-workspace.js.
COPY table-column-interact.js /usr/share/nginx/html/table-column-interact.js
# Table cell selection (S7-4): the logical cell selection and its keyboard model; loaded by index.html before table-workspace.js.
COPY table-cell-selection.js /usr/share/nginx/html/table-cell-selection.js
# Table clipboard copy (S7-5): copy of the selected cells; loaded by index.html before table-workspace.js.
COPY table-clipboard.js /usr/share/nginx/html/table-clipboard.js

# Table data viewer (Table Page Redesign S3): value and timestamp text, the data cache / request lifecycle and the virtualised rows. Loaded by
# index.html before table-workspace.js; without them DEV / PROD would 404 and the tables would show no samples.
COPY table-format.js /usr/share/nginx/html/table-format.js
COPY table-data.js /usr/share/nginx/html/table-data.js
COPY table-grid.js /usr/share/nginx/html/table-grid.js

# Table time controls (Table Page Redesign S4): the per-table From / To / Apply / Reset and Go to Time. Loaded by index.html before
# table-workspace.js, which builds every table's toolbar from it; without it DEV / PROD would 404 and no table could be created.
COPY table-time.js /usr/share/nginx/html/table-time.js
# Per-table export (S6): table-time.js's toolbar calls it (wwTpExportButtonHtml); without it DEV / PROD would 404 and no table toolbar could be built.
COPY table-export.js /usr/share/nginx/html/table-export.js
# Synchronised tables (S5b): table-sync.js is loaded by index.html before table-workspace.js; without it DEV / PROD would 404 and Synchronise would do nothing.
COPY table-sync.js /usr/share/nginx/html/table-sync.js

# Single-channel waveform preview (isolated from the main app) and its
# vendored, no-build-step Plotly.js bundle -- see frontend/vendor/README.md.
COPY waveform-prototype.html /usr/share/nginx/html/waveform-prototype.html
COPY vendor /usr/share/nginx/html/vendor

# Owner-approved icon/branding SVG assets (DEC-143) -- WW_TOOL_ICONS in
# index.html references these by relative path at runtime, so they must
# ship alongside it; nothing else in this Dockerfile copies them.
COPY assets /usr/share/nginx/html/assets

# Calculated Channels scripts and stylesheets that index.html loads through <script src>/<link href>. A wildcard (not a per-file list) so a new
# calculated-channels-*.js/.css file can never again be missing from the image; backend/tests/test_frontend_packaging.py checks every local
# asset index.html references is covered by a COPY rule and not excluded by .dockerignore.
COPY calculated-channels-*.js calculated-channels-*.css /usr/share/nginx/html/

# Rewrites config.js from API_BASE_URL on container start.
COPY docker-entrypoint.d/10-powerwave-config.sh /docker-entrypoint.d/10-powerwave-config.sh
RUN chmod +x /docker-entrypoint.d/10-powerwave-config.sh

EXPOSE 80
